/**
 * Analyses a spread of real games with the same engine, budget and model as the app, and keeps the
 * results in scripts/.cache. Can be stopped and resumed. Usage: npm run calibrate:analyse -- 300
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { InferenceSession, Tensor } from 'onnxruntime-node';
import {
  EnginePool,
  evaluateGame,
  findOpening,
  maiaCurves,
  parsePgn,
  reviewGame,
  type ChessComGame,
  type OpeningBook,
} from '../packages/core/src';
import openings from '../packages/core/src/openings-data.json';
import { nodeTransport } from './engine';
import { allGames } from './games';

const OUT = 'scripts/.cache/analysed.jsonl';
/** The Fast budget in apps/web/src/engine/stockfish.ts. */
const NODES = 150_000;
const book = openings as unknown as OpeningBook;
const target = Number(process.argv[2] ?? 300);
const workers = Number(process.argv[3] ?? 6);

/** Same order on every run, so a longer run extends a shorter one. */
function hash(text: string): number {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** Takes turns between time class x rating band, so rare groups are not drowned out. */
function spreadOut(games: ChessComGame[]): ChessComGame[] {
  const groups = new Map<string, ChessComGame[]>();
  for (const game of [...games].sort((a, b) => hash(a.uuid) - hash(b.uuid))) {
    if (!['bullet', 'blitz', 'rapid'].includes(game.time_class) || !game.rated) continue;
    const key = `${game.time_class}-${Math.floor(game.white.rating / 200)}`;
    groups.set(key, [...(groups.get(key) ?? []), game]);
  }
  const order: ChessComGame[] = [];
  for (let i = 0; order.length < games.length && i < 2000; i++)
    for (const group of groups.values()) if (group[i]) order.push(group[i]!);
  return order;
}

const done = new Set(
  existsSync(OUT)
    ? readFileSync(OUT, 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => (JSON.parse(line) as { uuid: string }).uuid)
    : [],
);
// Ten moves each at least; some games end before the first move and have no moves to parse.
const games = spreadOut((await allGames()).filter((g) => /\b10\. .*\b10\.\.\. /s.test(g.pgn!)));
const pool = new EnginePool(nodeTransport, workers);
const session = await InferenceSession.create('apps/web/public/models/maia3-5m.fp16.onnx', {
  intraOpNumThreads: 4,
});

for (const game of games.slice(0, target)) {
  if (done.has(game.uuid)) continue;
  const started = Date.now();
  const parsed = parsePgn(game.pgn!);
  const evals = await evaluateGame(parsed, (request) => pool.search(request), {
    nodes: NODES,
    bookPlies: findOpening(parsed, book).bookPlies,
    parallel: workers,
  });
  const engineSeconds = (Date.now() - started) / 1000;
  const review = reviewGame(parsed, evals, book);
  const maia = await maiaCurves(parsed, async (tokens, elos, size) => {
    const elo = new Tensor('float32', elos, [size]);
    const out = await session.run({
      tokens: new Tensor('float32', tokens, [size, 64, 96]),
      elo_self: elo,
      elo_oppo: elo,
    });
    return out['logits']!.data as Float32Array;
  });
  appendFileSync(
    OUT,
    `${JSON.stringify({
      uuid: game.uuid,
      url: game.url,
      timeClass: game.time_class,
      endTime: game.end_time,
      ratings: { white: game.white.rating, black: game.black.rating },
      names: { white: game.white.username, black: game.black.username },
      chesscom: game.accuracies ?? null,
      stats: review.stats,
      classes: review.moves.map((m) => m.classification),
      maia,
    })}\n`,
  );
  done.add(game.uuid);
  console.log(
    `${done.size}/${target} ${game.time_class} ${parsed.moves.length} plies: engine ${engineSeconds.toFixed(0)}s, maia ${((Date.now() - started) / 1000 - engineSeconds).toFixed(0)}s`,
  );
}
pool.terminate();
process.exit(0);
