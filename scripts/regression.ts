/** Small fitting tools for the calibration scripts. */
import { TIME_CLASSES, type LinearModel, type TimeClass } from '../packages/core/src';
import { mean } from './calibration';

export interface Sample {
  timeClass: TimeClass;
  target: number;
  features: number[];
}

/** Solves a * x = b by elimination. `a` is symmetric and positive definite. */
function solve(a: number[][], b: number[]): number[] {
  const rows = a.map((row, i) => [...row, b[i]!]);
  const n = rows.length;
  for (let i = 0; i < n; i++)
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const factor = rows[r]![i]! / rows[i]![i]!;
      for (let c = i; c <= n; c++) rows[r]![c]! -= factor * rows[i]![c]!;
    }
  return rows.map((row, i) => row[n]! / row[i]!);
}

/** Linear regression with a light penalty on the weights, on standardised features. */
export function fitLinear(samples: Sample[], penalty = 3): LinearModel {
  const size = samples[0]!.features.length;
  const column = (i: number) => samples.map((s) => s.features[i]!);
  const means = Array.from({ length: size }, (_, i) => mean(column(i)));
  const spreads = means.map((m, i) => Math.sqrt(mean(column(i).map((v) => (v - m) ** 2))) || 1);
  const rows = samples.map((s) => [
    ...TIME_CLASSES.map((t) => Number(t === s.timeClass)),
    ...s.features.map((v, i) => (v - means[i]!) / spreads[i]!),
  ]);
  const width = TIME_CLASSES.length + size;
  const a = Array.from({ length: width }, (_, i) =>
    Array.from({ length: width }, (_, j) => {
      const sum = rows.reduce((total, row) => total + row[i]! * row[j]!, 0);
      return i === j ? sum + (i < TIME_CLASSES.length ? 1e-6 : penalty) : sum;
    }),
  );
  const b = Array.from({ length: width }, (_, i) =>
    rows.reduce((total, row, r) => total + row[i]! * samples[r]!.target, 0),
  );
  const solution = solve(a, b);
  const weights = solution.slice(TIME_CLASSES.length).map((w, i) => w / spreads[i]!);
  const offset = weights.reduce((sum, w, i) => sum + w * means[i]!, 0);
  const [bullet, blitz, rapid] = solution.map((base) => base - offset) as [number, number, number];
  return { base: { bullet, blitz, rapid }, weights };
}

/** Nelder-Mead: finds the values with the smallest error without needing derivatives. */
export function minimise(
  error: (values: number[]) => number,
  start: number[],
  rounds = 2000,
): number[] {
  const size = start.length;
  let points = [
    start,
    ...start.map((v, i) => start.map((x, j) => (i === j ? (v ? v * 1.2 : 0.1) : x))),
  ].map((x) => ({ x, e: error(x) }));
  const along = (from: number[], to: number[], t: number) => {
    const x = from.map((v, i) => v + t * (to[i]! - v));
    return { x, e: error(x) };
  };
  for (let round = 0; round < rounds; round++) {
    points.sort((p, q) => p.e - q.e);
    const worst = points[size]!;
    if (worst.e - points[0]!.e < 1e-9) break;
    const centre = start.map((_, i) => mean(points.slice(0, size).map((p) => p.x[i]!)));
    const mirrored = along(centre, worst.x, -1);
    if (mirrored.e < points[0]!.e) {
      const further = along(centre, worst.x, -2);
      points[size] = further.e < mirrored.e ? further : mirrored;
    } else if (mirrored.e < points[size - 1]!.e) points[size] = mirrored;
    else {
      const closer = along(centre, worst.x, mirrored.e < worst.e ? -0.5 : 0.5);
      if (closer.e < Math.min(worst.e, mirrored.e)) points[size] = closer;
      else points = points.map((p) => (p === points[0] ? p : along(points[0]!.x, p.x, 0.5)));
    }
  }
  return points.sort((p, q) => p.e - q.e)[0]!.x;
}
