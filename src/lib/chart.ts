/** Wertebereich eines Diagramms; at() liefert 0 (oben) bis 1 (unten). */
export function valueScale(values: number[], { invert = false, include = [] }: { invert?: boolean; include?: number[] } = {}) {
  const all = [...values, ...include];
  let lo = Math.min(...all), hi = Math.max(...all);
  if (lo === hi) { lo -= 1; hi += 1; }
  const [top, bottom] = invert ? [lo, hi] : [hi, lo];
  return { top, bottom, at: (v: number) => Math.abs((v - top) / (bottom - top)) };
}

/** Nächster Punkt nach Datum; bei gleichem Tag entscheidet die Höhe. */
export function nearestPoint(points: { x: number; y: number }[], x: number, y: number): number {
  let best = 0;
  points.forEach((p, i) => {
    const dx = Math.abs(p.x - x), bx = Math.abs(points[best].x - x);
    if (dx < bx || (dx === bx && Math.abs(p.y - y) < Math.abs(points[best].y - y))) best = i;
  });
  return best;
}

/** SVG-Linie durch alle vorhandenen Werte; Einträge ohne Wert (z. B. ohne Puls) werden übersprungen. */
export function linePath(xs: number[], ys: (number | null)[]): string {
  return xs.flatMap((x, i) => (ys[i] === null ? [] : [`${x.toFixed(1)},${ys[i]!.toFixed(1)}`])).map((p, i) => (i ? "L" : "M") + p).join(" ");
}
