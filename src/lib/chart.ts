/** Wertebereich eines Diagramms; at() liefert 0 (oben) bis 1 (unten). */
export function valueScale(values: number[], { invert = false, include = [] }: { invert?: boolean; include?: number[] } = {}) {
  const all = [...values, ...include];
  let lo = Math.min(...all), hi = Math.max(...all);
  if (lo === hi) { lo -= 1; hi += 1; }
  const [top, bottom] = invert ? [lo, hi] : [hi, lo];
  return { top, bottom, at: (v: number) => Math.abs((v - top) / (bottom - top)) };
}

export function nearestIndex(xs: number[], x: number): number {
  let best = 0;
  xs.forEach((v, i) => { if (Math.abs(v - x) < Math.abs(xs[best] - x)) best = i; });
  return best;
}
