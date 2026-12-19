/** Small fitting tools for the calibration scripts. */
import { TIME_CLASSES, type LinearModel, type TimeClass } from '../packages/core/src';
import { mean } from './calibration';

export interface Sample {
  timeClass: TimeClass;
  target: number;
  features: number[];
  /** How much the sample counts; 1 by default. */
  weight?: number;
}

/** Solves a * x = b by elimination, taking the largest pivot in each column. */
function solve(a: number[][], b: number[]): number[] {
  const rows = a.map((row, i) => [...row, b[i]!]);
  const n = rows.length;
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let r = i + 1; r < n; r++)
      if (Math.abs(rows[r]![i]!) > Math.abs(rows[pivot]![i]!)) pivot = r;
    [rows[i], rows[pivot]] = [rows[pivot]!, rows[i]!];
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const factor = rows[r]![i]! / rows[i]![i]!;
      if (factor) for (let c = i; c <= n; c++) rows[r]![c]! -= factor * rows[i]![c]!;
    }
  }
  return rows.map((row, i) => row[n]! / row[i]!);
}

export interface FitOptions {
  /** Pull of every weight toward 0, on standardised features. */
  penalty?: number;
  /**
   * Fit the median instead of the mean (least absolute deviations, by reweighting): a few players
   * far from their rating then pull the formula less.
   */
  absolute?: boolean;
}

/**
 * Linear regression with a light penalty on the weights, on standardised features, and one
 * starting point per time class.
 */
export function fitLinear(
  samples: Sample[],
  { penalty = 3, absolute = false }: FitOptions = {},
): LinearModel {
  const size = samples[0]!.features.length;
  const column = (i: number) => samples.map((s) => s.features[i]!);
  const means = Array.from({ length: size }, (_, i) => mean(column(i)));
  const spreads = means.map((m, i) => Math.sqrt(mean(column(i).map((v) => (v - m) ** 2))) || 1);
  const rows = samples.map((s) => [
    ...TIME_CLASSES.map((t) => Number(t === s.timeClass)),
    ...s.features.map((v, i) => (v - means[i]!) / spreads[i]!),
  ]);
  const width = TIME_CLASSES.length + size;
  const given = samples.map((s) => s.weight ?? 1);
  let weights = given;
  let solution: number[] = [];
  for (let round = 0; round < (absolute ? 30 : 1); round++) {
    // The penalty scales with the weights, so that reweighting does not change its strength.
    const scale = mean(weights);
    // Symmetric, so only one half is added up.
    const a = Array.from({ length: width }, () => new Array<number>(width).fill(0));
    rows.forEach((row, r) => {
      for (let i = 0; i < width; i++) {
        const weighted = weights[r]! * row[i]!;
        for (let j = i; j < width; j++) a[i]![j]! += weighted * row[j]!;
      }
    });
    for (let i = 0; i < width; i++) {
      a[i]![i]! += i < TIME_CLASSES.length ? 1e-6 : penalty * scale;
      for (let j = 0; j < i; j++) a[i]![j] = a[j]![i]!;
    }
    const b = Array.from({ length: width }, (_, i) =>
      rows.reduce((total, row, r) => total + weights[r]! * row[i]! * samples[r]!.target, 0),
    );
    solution = solve(a, b);
    const fitted = rows.map((row) => row.reduce((sum, v, i) => sum + v * solution[i]!, 0));
    weights = given.map((w, r) => w / Math.max(20, Math.abs(samples[r]!.target - fitted[r]!)));
  }
  const scaled = solution.slice(TIME_CLASSES.length).map((w, i) => w / spreads[i]!);
  const offset = scaled.reduce((sum, w, i) => sum + w * means[i]!, 0);
  const [bullet, blitz, rapid] = solution.map((base) => base - offset) as [number, number, number];
  return { base: { bullet, blitz, rapid }, weights: scaled };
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
