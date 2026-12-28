import { InferenceSession, Tensor } from 'onnxruntime-node';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  MAIA_GRID,
  MAIA_INPUT_SIZE,
  MAIA_MODEL_FILE,
  MAIA_MOVES,
  MAIA_POLICY_SIZE,
  logProbability,
  maiaCurves,
  maiaMoveIndex,
  maiaPositions,
  parsePgn,
} from '../src';
import reference from './maia-reference.json';

const MODEL = `apps/web/public/models/${MAIA_MODEL_FILE}`;

describe('Maia-3', () => {
  let session: InferenceSession;
  beforeAll(async () => {
    // With a thread per core it gets very slow when other programs use some of them.
    session = await InferenceSession.create(MODEL, { intraOpNumThreads: 4 });
  });
  const run = async (tokens: Float32Array, elos: Float32Array, size: number) => {
    const elo = new Tensor('float32', elos, [size]);
    const out = await session.run({
      tokens: new Tensor('float32', tokens, [size, 64, 96]),
      elo_self: elo,
      elo_oppo: elo,
    });
    return out['logits']!.data as Float32Array;
  };

  // Not exactly, as its weights are stored as int8. How far off depends on the processor: at most 0.033
  // on a laptop with VNNI instructions, 0.044 without them, and over 0.05 on one of GitHub's machines.
  it('stays close to the official PyTorch model move by move', async () => {
    const errors: number[] = [];
    const game = parsePgn(`${reference.moves.map((m) => m.san).join(' ')} *`);
    const positions = maiaPositions(game, Infinity);
    expect(positions).toHaveLength(reference.moves.length);
    for (const [i, position] of positions.entries()) {
      const size = reference.elos.length;
      const tokens = new Float32Array(size * MAIA_INPUT_SIZE);
      reference.elos.forEach((_, e) => tokens.set(position.tokens, e * MAIA_INPUT_SIZE));
      const logits = await run(tokens, Float32Array.from(reference.elos), size);
      reference.elos.forEach((_, e) => {
        const p = Math.exp(logProbability(logits, e * MAIA_POLICY_SIZE, position));
        errors.push(Math.abs(p - reference.moves[i]!.probs[e]!));
      });
    }
    expect(Math.max(...errors)).toBeLessThan(0.1);
    expect(errors.reduce((a, b) => a + b, 0) / errors.length).toBeLessThan(0.02);
  });

  // A wrong move index would give these moves next to no chance, so this checks the indexing of
  // castling, of promotions and of Black's mirrored moves, which the reference game lacks.
  it('rates castling and queening highly where nearly everyone plays them', async () => {
    const rankOfPlayed = async (pgn: string) => {
      const positions = maiaPositions(parsePgn(pgn), Infinity);
      const last = positions.at(-1)!;
      const logits = await run(last.tokens, Float32Array.from([1500]), 1);
      const played = logits[last.played]!;
      return last.legal.filter((index) => logits[index]! > played).length + 1;
    };
    expect(await rankOfPlayed('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O *')).toBeLessThanOrEqual(3);
    expect(
      await rankOfPlayed('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O Nf6 5. d3 O-O *'),
    ).toBeLessThanOrEqual(3);
    expect(
      await rankOfPlayed('[SetUp "1"]\n[FEN "8/4P3/8/8/8/1k6/8/4K3 w - - 0 1"]\n\n1. e8=Q *'),
    ).toBe(1);
    expect(
      await rankOfPlayed('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/3p4/6K1 b - - 0 1"]\n\n1... d1=Q *'),
    ).toBe(1);
  });

  it('produces a curve per player', async () => {
    const game = parsePgn('1. e4 e5 2. Qh5 Nc6 3. Bc4 g6 4. Qf3 Nd4 5. Qxf7# *');
    const result = await maiaCurves(game, run);
    expect(result.moves).toEqual({ white: 5, black: 4 });
    expect(result.curves.white).toHaveLength(MAIA_GRID.length);
    for (const value of result.curves.white!) {
      expect(value).toBeLessThan(0);
      expect(Number.isFinite(value)).toBe(true);
    }
  });

  it('looks at a limited number of moves per player', () => {
    const shuffle = Array.from({ length: 40 }, (_, i) =>
      i % 2 ? `${i + 1}. Ng1 Ng8` : `${i + 1}. Nf3 Nf6`,
    );
    const positions = maiaPositions(parsePgn(`${shuffle.join(' ')} *`));
    expect(positions.filter((p) => p.white)).toHaveLength(MAIA_MOVES);
    expect(positions).toHaveLength(2 * MAIA_MOVES);
  });

  it('indexes promotions and mirrors Black', () => {
    expect(maiaMoveIndex('e2e4', true)).toBe(12 * 64 + 28);
    expect(maiaMoveIndex('e7e5', false)).toBe(12 * 64 + 28);
    expect(maiaMoveIndex('a7b8n', true)).toBe(4096 + 4 + 3);
    expect(maiaMoveIndex('h2h1q', false)).toBe(4096 + 7 * 32 + 7 * 4);
  });
});
