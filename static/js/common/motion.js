// Motion helpers. Everything respects prefers-reduced-motion.

const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
export const reducedMotion = () => mq.matches;

export const DUR = { fast: 150, base: 300, chart: 600 };

export const ease = {
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
};

/**
 * Run onFrame(e) with eased progress e in [0, 1] over `ms` milliseconds.
 * Returns a cancel function. With reduced motion it jumps straight to the end.
 */
export function tween(ms, onFrame, easing = ease.inOutCubic) {
  if (reducedMotion() || ms <= 0) { onFrame(1); return () => {}; }
  let raf = 0, start = 0, live = true;
  const step = (now) => {
    if (!live) return;
    if (!start) start = now;
    const p = Math.min(1, (now - start) / ms);
    onFrame(easing(p));
    if (p < 1) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => { live = false; cancelAnimationFrame(raf); };
}

/** Animate the number shown in `el` from its current value to `to`. */
export function countTo(el, to, format, ms = DUR.chart) {
  const from = Number.isFinite(el._value) ? el._value : to;
  if (el._cancel) el._cancel();
  el._value = to;
  if (!Number.isFinite(to)) { el.textContent = format(to); return; }
  el._cancel = tween(ms, (e) => { el.textContent = format(from + (to - from) * e); }, ease.outCubic);
}
