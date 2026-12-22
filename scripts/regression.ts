/** Finds the constants of a formula, for the calibration scripts. */
import { mean } from './calibration';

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
