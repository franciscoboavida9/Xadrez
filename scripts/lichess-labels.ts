/**
 * Labels the moves of a Lichess arena twice, holding Lichess's own evals fixed: (a) with Lichess's
 * rules (lila modules/tree/src/main/Advice.scala, scalachess core/src/main/scala/eval.scala) and
 * (b) with our classifyMove. Checks (a) against the judgments Lichess stored, then compares (a) and
 * (b). Reads scripts/.cache/lichess.ndjson only (written by scripts/lichess.ts).
 * Usage: npx tsx scripts/lichess-labels.ts
 *
 * The file has one eval per move and the engine's best move only where Lichess judged the move.
 * Lichess judges a move only if it differs from the engine's best (lila fishnet AnalysisBuilder
 * drops the variation otherwise). So where our copy of Lichess's rules gives a judgment and the
 * file has none, the move must have been the engine's best, and classifyMove is told so; anywhere
 * else without a stored best move, classifyMove is told the move was not the engine's choice.
 * classifyMove gets no second line (no Great), no opening book, and the previous move's loss.
 */
import { readFileSync } from 'node:fs';
import {
  classifyMove,
  parsePgn,
  type Classification,
  type Color,
  type ParsedMove,
  type PositionEval,
  type Score,
} from '../packages/core/src';
import { CACHE } from './calibration';

type Judgment = 'Inaccuracy' | 'Mistake' | 'Blunder';
type Label = Judgment | 'none';
const LABELS: Label[] = ['none', 'Inaccuracy', 'Mistake', 'Blunder'];

interface Entry {
  eval?: number;
  mate?: number;
  best?: string;
  judgment?: { name: Judgment; comment: string };
}
interface LichessGame {
  id: string;
  moves: string;
  winner?: Color;
  analysis?: Entry[];
  players: Record<Color, { analysis?: Record<'inaccuracy' | 'mistake' | 'blunder', number> }>;
}

/** White-POV score as Lichess stores it: cp, mate n (n > 0: White mates), or mate 0 (on the board). */
type LScore = { cp: number } | { mate: number };
const lscore = (e: Entry): LScore => (e.mate !== undefined ? { mate: e.mate } : { cp: e.eval! });

// ---- (a) Lichess's rules -------------------------------------------------------------------

/** scalachess WinPercent.winningChances, in [-1, 1]. CpAdvice passes the cp without ceiling. */
const winningChances = (cp: number, ceil: boolean) => {
  const c = ceil ? Math.max(-1000, Math.min(1000, cp)) : cp;
  return Math.max(-1, Math.min(1, 2 / (1 + Math.exp(-0.00368208 * c)) - 1));
};

/** Score from the mover's point of view. Mate 0 after a move means the mover gave mate. */
type Pov = { cp: number } | { mate: number } | { mateGiven: true };
function pov(score: LScore, mover: Color, isAfter: boolean): Pov {
  const sign = mover === 'white' ? 1 : -1;
  if ('cp' in score) return { cp: sign * score.cp };
  if (score.mate === 0) return isAfter ? { mateGiven: true } : { mate: 0 };
  return { mate: sign * score.mate };
}

function lichessJudgment(prev: LScore, next: LScore, mover: Color, ceil = false): Label {
  // CpAdvice
  if ('cp' in prev && 'cp' in next) {
    const d = winningChances(next.cp, ceil) - winningChances(prev.cp, ceil);
    const delta = mover === 'white' ? -d : d;
    if (delta >= 0.3) return 'Blunder';
    if (delta >= 0.2) return 'Mistake';
    if (delta >= 0.1) return 'Inaccuracy';
    return 'none';
  }
  // MateAdvice
  const p = pov(prev, mover, false);
  const n = pov(next, mover, true);
  const prevCp = 'cp' in p ? p.cp : 0;
  const nextCp = 'cp' in n ? n.cp : 0;
  const created = 'cp' in p && 'mate' in n && n.mate <= 0;
  const lost = 'mate' in p && p.mate > 0 && ('cp' in n || ('mate' in n && n.mate <= 0));
  if (created) return prevCp < -999 ? 'Inaccuracy' : prevCp < -700 ? 'Mistake' : 'Blunder';
  if (lost) return nextCp > 999 ? 'Inaccuracy' : nextCp > 700 ? 'Mistake' : 'Blunder';
  return 'none';
}

// ---- (b) ours ------------------------------------------------------------------------------

function toScore(score: LScore, mover: Color): Score {
  if ('cp' in score) return { kind: 'cp', cp: score.cp };
  if (score.mate === 0) return { kind: 'mate', moves: 0, winner: mover };
  return { kind: 'mate', moves: Math.abs(score.mate), winner: score.mate > 0 ? 'white' : 'black' };
}
const position = (fen: string, score: Score, pv: string[]): PositionEval => ({
  fen,
  lines: [{ score, pv, depth: 0 }],
});
type Ours = 'other' | 'inaccuracy' | 'mistake' | 'miss' | 'blunder';
const OURS: Ours[] = ['other', 'inaccuracy', 'mistake', 'miss', 'blunder'];
const ours = (c: Classification): Ours =>
  c === 'inaccuracy' || c === 'mistake' || c === 'miss' || c === 'blunder' ? c : 'other';

// ---- run -----------------------------------------------------------------------------------

const games = readFileSync(`${CACHE}/lichess.ndjson`, 'utf8')
  .split('\n')
  .flatMap((line) => {
    try {
      return [JSON.parse(line) as LichessGame];
    } catch {
      return [];
    }
  })
  .filter((g) => g.analysis);

interface Row {
  id: string;
  move: ParsedMove;
  prev: LScore;
  next: LScore;
  stored: Label;
  lichess: Label;
  lichessCeiled: Label;
  ours: Ours;
  winBefore: number;
  winAfter: number;
  loss: number;
  inferredBest: boolean;
}
const rows: Row[] = [];
let summaryOk = 0;
for (const g of games) {
  const sans = g.moves.split(' ');
  const pgn = sans.map((s, i) => (i % 2 ? s : `${i / 2 + 1}. ${s}`)).join(' ');
  const parsed = parsePgn(pgn).moves;
  const analysis = g.analysis!;
  let previousLoss = 0;
  const counts = { white: { I: 0, M: 0, B: 0 }, black: { I: 0, M: 0, B: 0 } };
  analysis.forEach((entry, i) => {
    const move = parsed[i]!;
    // Lichess's legacy initial eval: +0.15 (lila modules/tree/src/main/eval.scala).
    const prev: LScore = i === 0 ? { cp: 15 } : lscore(analysis[i - 1]!);
    const next = lscore(entry);
    const stored: Label = entry.judgment?.name ?? 'none';
    if (stored !== 'none') counts[move.color][stored[0] as 'I' | 'M' | 'B']++;
    const lichess = lichessJudgment(prev, next, move.color);
    const inferredBest = stored === 'none' && lichess !== 'none';
    const pv = entry.best ? [entry.best] : inferredBest ? [move.uci] : ['?'];
    const verdict = classifyMove({
      move,
      previous: parsed[i - 1] ?? null,
      previousLoss,
      before: position(move.fenBefore, toScore(prev, move.color), pv),
      after: position(move.fenAfter, toScore(next, move.color), []),
      isBook: false,
    });
    previousLoss = verdict.loss;
    rows.push({
      id: g.id,
      move,
      prev,
      next,
      stored,
      lichess,
      lichessCeiled: lichessJudgment(prev, next, move.color, true),
      ours: ours(verdict.classification),
      winBefore: verdict.winBefore,
      winAfter: verdict.winAfter,
      loss: verdict.loss,
      inferredBest,
    });
  });
  for (const c of ['white', 'black'] as const) {
    const a = g.players[c].analysis;
    if (a && a.inaccuracy === counts[c].I && a.mistake === counts[c].M && a.blunder === counts[c].B)
      summaryOk++;
  }
}

const pct = (a: number, b: number) => `${((100 * a) / b).toFixed(1)}%`;
const show = (s: LScore) =>
  'cp' in s ? (s.cp / 100).toFixed(2) : s.mate === 0 ? '#' : `M${s.mate}`;
const table = (
  title: string,
  rowsOf: string[],
  cols: string[],
  cell: (r: string, c: string) => number,
) => {
  console.log(`\n${title}`);
  console.log(['', ...cols].map((s) => s.padStart(11)).join(''));
  for (const r of rowsOf)
    console.log([r, ...cols.map((c) => String(cell(r, c)))].map((s) => s.padStart(11)).join(''));
};

console.log(`${games.length} analysed games, ${rows.length} moves`);
console.log(`Per-player summary counts equal stored judgments: ${summaryOk}/${games.length * 2}`);

// (a) reproduction
const judged = rows.filter((r) => r.stored !== 'none');
const unjudged = rows.filter((r) => r.stored === 'none');
for (const [name, key] of [
  ['raw cp (as lila)', 'lichess'],
  ['cp ceiled at 1000', 'lichessCeiled'],
] as const) {
  const exactJudged = judged.filter((r) => r[key] === r.stored).length;
  const quietUnjudged = unjudged.filter((r) => r[key] === 'none').length;
  console.log(
    `\nLichess rules, ${name}: stored judgment reproduced ${exactJudged}/${judged.length} (${pct(exactJudged, judged.length)}); ` +
      `no judgment where none stored ${quietUnjudged}/${unjudged.length} (${pct(quietUnjudged, unjudged.length)}); ` +
      `all moves ${exactJudged + quietUnjudged}/${rows.length} (${pct(exactJudged + quietUnjudged, rows.length)})`,
  );
}
table(
  'Stored (rows) vs our copy of Lichess rules (cols)',
  LABELS,
  LABELS,
  (r, c) => rows.filter((x) => x.stored === r && x.lichess === c).length,
);
const extra = unjudged.filter((r) => r.lichess !== 'none');
console.log(
  `Rule fires but nothing stored: ${extra.length} moves (explained if the move was the engine's best: lila judges only moves with a variation). ` +
    `Treated as engine's best for classifyMove.`,
);

// (b) comparison. Lichess = stored judgment; ours = classifyMove.
console.log('\nCounts (stored Lichess judgment vs classifyMove):');
for (const l of ['Inaccuracy', 'Mistake', 'Blunder'] as const)
  console.log(`  Lichess ${l}: ${rows.filter((r) => r.stored === l).length}`);
for (const o of OURS.slice(1))
  console.log(`  ours ${o}: ${rows.filter((r) => r.ours === o).length}`);
table(
  'Confusion: Lichess stored (rows) vs ours (cols)',
  LABELS,
  OURS,
  (r, c) => rows.filter((x) => x.stored === r && x.ours === c).length,
);

const describe = (r: Row) =>
  `${r.id} ply ${r.move.ply} ${r.move.color} ${r.move.san}: ${show(r.prev)} -> ${show(r.next)}, ` +
  `win ${r.winBefore.toFixed(1)} -> ${r.winAfter.toFixed(1)}, our loss ${r.loss.toFixed(3)}, ` +
  `Lichess ${r.stored}${r.inferredBest ? ' (best move, gated)' : ''}`;
const ourOnly = rows.filter((r) => r.ours === 'blunder' && r.stored !== 'Blunder');
const reason = (r: Row) => {
  const n = r.next;
  const intoMate =
    'mate' in n &&
    n.mate !== 0 &&
    n.mate > 0 === (r.move.color === 'black') &&
    Math.abs(n.mate) <= 3;
  return intoMate ? 'allowsMate rule (opponent mates in <=3)' : `loss ${r.loss.toFixed(3)} > 0.20`;
};
console.log(`\nOur Blunder, Lichess not Blunder: ${ourOnly.length}`);
for (const r of ourOnly.slice(0, 10)) console.log(`  ${describe(r)} | ${reason(r)}`);
const theirOnly = rows.filter((r) => r.stored === 'Blunder' && r.ours !== 'blunder');
console.log(`\nLichess Blunder, ours not Blunder: ${theirOnly.length} (first 10)`);
for (const r of theirOnly.slice(0, 10)) console.log(`  ${describe(r)} -> ours ${r.ours}`);

// Where the borders differ, by the mover's eval before the move.
const moverCp = (r: Row): number => {
  const p = pov(r.prev, r.move.color, false);
  return 'cp' in p ? p.cp : 'mate' in p && p.mate > 0 ? 99999 : -99999;
};
const BUCKETS: [string, number, number][] = [
  ['mated', -Infinity, -99999],
  ['< -7', -99998, -701],
  ['-7..-3', -700, -301],
  ['-3..-1', -300, -101],
  ['-1..+1', -100, 100],
  ['+1..+3', 101, 300],
  ['+3..+7', 301, 700],
  ['> +7', 701, 99998],
  ['mating', 99999, Infinity],
];
console.log(
  '\nBlunders by mover eval before (pawns): n, Lichess B, ours B, both, ours only, Lichess only',
);
for (const [name, lo, hi] of BUCKETS) {
  const b = rows.filter((r) => moverCp(r) >= lo && moverCp(r) <= hi);
  const L = (r: Row) => r.stored === 'Blunder';
  const O = (r: Row) => r.ours === 'blunder';
  console.log(
    [
      name,
      b.length,
      b.filter(L).length,
      b.filter(O).length,
      b.filter((r) => L(r) && O(r)).length,
      b.filter((r) => O(r) && !L(r)).length,
      b.filter((r) => L(r) && !O(r)).length,
    ]
      .map((s) => String(s).padStart(9))
      .join(''),
  );
}

// The curves themselves: win-chance drop (ours, 0-100, capped) of moves on both cp paths.
const cpRows = rows.filter((r) => 'cp' in r.prev && 'cp' in r.next && !r.inferredBest);
const drops = [
  [0, 10],
  [10, 15],
  [15, 20],
  [20, 30],
  [30, 101],
];
console.log('\nCp->cp moves by our win-chance drop: n, Lichess B, ours B');
for (const [lo, hi] of drops) {
  const b = cpRows.filter((r) => r.loss * 100 >= lo! && r.loss * 100 < hi!);
  console.log(
    `  [${lo},${hi}) n=${b.length} LichessB=${b.filter((r) => r.stored === 'Blunder').length} oursB=${b.filter((r) => r.ours === 'blunder').length}`,
  );
}

// Which of Lichess's two rules applied (CpAdvice or MateAdvice), stored vs ours.
const path = (r: Row): string => {
  if ('cp' in r.prev && 'cp' in r.next) return 'cp->cp';
  const p = pov(r.prev, r.move.color, false);
  const n = pov(r.next, r.move.color, true);
  if ('cp' in p && 'mate' in n && n.mate <= 0) return 'mateCreated';
  if ('mate' in p && p.mate > 0 && !('mateGiven' in n) && !('mate' in n && n.mate > 0))
    return 'mateLost';
  return 'mate other';
};
for (const name of ['cp->cp', 'mateCreated', 'mateLost', 'mate other'])
  table(
    `Path ${name}: Lichess stored (rows) vs ours (cols)`,
    LABELS,
    OURS,
    (r, c) => rows.filter((x) => path(x) === name && x.stored === r && x.ours === c).length,
  );
const missOrMistake = rows.filter((r) => r.stored === 'Blunder' && r.ours !== 'blunder');
console.log(
  `\nLichess Blunders we call Mistake with our loss in [0.15, 0.20]: ` +
    `${missOrMistake.filter((r) => r.ours === 'mistake' && r.loss >= 0.15).length} of ${missOrMistake.filter((r) => r.ours === 'mistake').length}; ` +
    `we call Miss: ${missOrMistake.filter((r) => r.ours === 'miss').length}`,
);
