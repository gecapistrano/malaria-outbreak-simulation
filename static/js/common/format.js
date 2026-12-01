// Number formatting and time-series helpers shared by every page.

export const fmt = (v, d = 1) =>
  v === null || v === undefined || Number.isNaN(+v)
    ? "–"
    : Number(v).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });

export const pct = (v, d = 1) => fmt(100 * v, d) + "%";

/** Index of the last element of sorted array xs that is <= x (binary search). */
export function bracket(xs, x) {
  let lo = 0, hi = xs.length - 1;
  if (x <= xs[0]) return 0;
  if (x >= xs[hi]) return hi;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= x) lo = mid; else hi = mid;
  }
  return lo;
}

/** Linear interpolation of ys(xs) at x (clamped to the ends). */
export function interp(xs, ys, x) {
  const i = bracket(xs, x);
  if (i >= xs.length - 1) return ys[xs.length - 1];
  const x0 = xs[i], x1 = xs[i + 1];
  const f = x1 === x0 ? 0 : (x - x0) / (x1 - x0);
  return ys[i] + (ys[i + 1] - ys[i]) * Math.max(0, Math.min(1, f));
}

/** Values of every compartment of an /api/simulate "series" object at day t. */
export function stateAt(series, t) {
  const out = {};
  for (const k of ["H", "S", "I", "R", "N", "Hm", "Im", "M", "cum_infections", "cum_malaria_deaths"]) {
    if (series[k]) out[k] = interp(series.t, series[k], t);
  }
  out.t = t;
  return out;
}

/** Round parts so they add up exactly to round(total) (largest-remainder method). */
export function roundParts(parts) {
  const total = Math.round(parts.reduce((a, b) => a + b, 0));
  const floors = parts.map(Math.floor);
  let rest = total - floors.reduce((a, b) => a + b, 0);
  const order = parts.map((p, i) => [p - Math.floor(p), i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; k < order.length && rest > 0; k++, rest--) floors[order[k][1]]++;
  return floors;
}

/** Wet/dry season label for the seasonal extension (same phase as the model). */
export function seasonAt(t, phase = 1) {
  const c = Math.cos((2 * Math.PI * t) / 365 + phase); // +1 = peak mosquito birth rate
  return c > 0.35 ? "Wet season" : c < -0.35 ? "Dry season" : "Between seasons";
}
