// SVG line chart that MORPHS between results:
// old and new series are resampled onto the new x grid and tweened, together with the
// axis ranges. Also draws a day cursor (driven by the simulator timeline) and a hover tooltip.
//
// Usage: const chart = createChart(figureElement, { onSeek, digits, height });
//        chart.setData(...) then chart.setReveal(day) / chart.setCursor(day) as the clock moves.
// Line colours and dash styles come from palette.js (which reads them from css/tokens.css).

import { fmt, interp } from "./format.js";
import { tween, DUR } from "./motion.js";
import { COLORS, STYLE } from "./palette.js";

const NS = "http://www.w3.org/2000/svg";
const el = (tag, attrs = {}) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};

function niceMax(v) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

export function createChart(host, opts = {}) {
  const { markers = false, onSeek = null, height = 280, digits = 1 } = opts;
  let xlabel = opts.xlabel || "Day";
  let xfmt = opts.xfmt || ((v) => fmt(v, 0));
  const svg = host.querySelector("svg");
  const tip = host.querySelector(".tip");
  const legend = host.querySelector(".legend");
  const H = height, m = { l: 52, r: 16, t: 12, b: 38 };
  let W = svg.clientWidth || 600;

  const gAxes = el("g"), gAreas = el("g"), gPaths = el("g"), gMarks = el("g");
  const defs = el("defs");
  const uid = Math.random().toString(36).slice(2, 8);
  svg.append(defs, gAreas);
  const areas = new Map();
  // progressive drawing: lines and fills are clipped at the current day (null = everything)
  const clipRect = el("rect", { x: 0, y: 0, width: 0, height: 0 });
  const clip = el("clipPath", { id: `clip-${uid}` });
  clip.append(clipRect); defs.append(clip);
  gAreas.setAttribute("clip-path", `url(#clip-${uid})`);
  let revealDay = null;
  /** A diagonal hatch pattern in the series colour (printed-chart look). */
  function hatch(color) {
    const id = `hatch-${uid}-${color.replace(/[^\w]/g, "")}`;
    if (!defs.querySelector("#" + id)) {
      const p = el("pattern", { id, width: 6, height: 6, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" });
      p.append(el("line", { x1: 0, y1: 0, x2: 0, y2: 6, stroke: color, "stroke-width": 1.4, opacity: 0.55 }));
      defs.append(p);
    }
    return `url(#${id})`;
  }
  const cursor = el("line", { stroke: COLORS.text, "stroke-width": 1, "stroke-dasharray": "3 4", visibility: "hidden" });
  const gDots = el("g");
  const hover = el("line", { stroke: COLORS.axis, "stroke-width": 1, visibility: "hidden" });
  const hit = el("rect", { fill: "transparent" });
  svg.append(gAxes, gPaths, gMarks, hover, cursor, gDots, hit);
  gPaths.setAttribute("clip-path", `url(#clip-${uid})`);
  svg.insertBefore(gAxes, gAreas); // axes under the curves
  function applyReveal() {
    if (!shown) return;
    const xEnd = revealDay === null ? W : X(revealDay, shown) + 1;
    clipRect.setAttribute("width", Math.max(0, xEnd));
    clipRect.setAttribute("height", H);
  }
  svg.setAttribute("preserveAspectRatio", "none");

  let styles = [];            // [{key,label,color,width,dash}]
  let target = null;          // {x, ys:{key:[]}, xmin, xmax, ymax}
  let shown = null;           // what is on screen right now (mid-tween values)
  let cursorDay = null;
  let cancel = () => {};
  const paths = new Map();

  const X = (v, d) => m.l + ((v - d.xmin) / (d.xmax - d.xmin || 1)) * (W - m.l - m.r);
  const Y = (v, d) => H - m.b - (v / d.ymax) * (H - m.t - m.b);

  function drawAxes(d) {
    let g = "";
    // light vertical rules: printed graph paper
    for (let i = 0; i <= 12; i++) {
      const x = m.l + ((W - m.l - m.r) * i) / 12;
      g += `<line x1="${x}" x2="${x}" y1="${m.t}" y2="${H - m.b}" stroke="${COLORS.grid}" stroke-width="0.6"/>`;
    }
    for (let i = 0; i <= 5; i++) {
      const v = (d.ymax * i) / 5, y = Y(v, d);
      g += `<line x1="${m.l}" x2="${W - m.r}" y1="${y}" y2="${y}" stroke="${COLORS.grid}"/>`;
      g += `<text x="${m.l - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="${COLORS.text}">${fmt(v, d.ymax < 5 ? 2 : 0)}</text>`;
    }
    const xt = W < 420 ? 4 : 6;
    for (let i = 0; i <= xt; i++) {
      const v = d.xmin + ((d.xmax - d.xmin) * i) / xt;
      g += `<text x="${X(v, d)}" y="${H - m.b + 18}" text-anchor="middle" font-size="11" fill="${COLORS.text}">${xfmt(v)}</text>`;
    }
    g += `<line x1="${m.l}" x2="${W - m.r}" y1="${H - m.b}" y2="${H - m.b}" stroke="${COLORS.axis}"/>`;
    g += `<text x="${(W + m.l) / 2}" y="${H - 3}" text-anchor="middle" font-size="11.5" fill="${COLORS.text}">${xlabel}</text>`;
    gAxes.innerHTML = g;
  }

  function draw(d) {
    shown = d;
    drawAxes(d);
    let marks = "";
    for (const s of styles) {
      const ys = d.ys[s.key];
      let p = "";
      for (let i = 0; i < d.x.length; i++) p += (i ? "L" : "M") + X(d.x[i], d).toFixed(1) + "," + Y(ys[i], d).toFixed(1);
      paths.get(s.key).setAttribute("d", p);
      const a = areas.get(s.key);
      if (a && d.x.length) a.setAttribute("d", p + `L${X(d.x[d.x.length - 1], d).toFixed(1)},${H - m.b}L${X(d.x[0], d).toFixed(1)},${H - m.b}Z`);
      if (markers) for (let i = 0; i < d.x.length; i++)
        marks += `<circle cx="${X(d.x[i], d)}" cy="${Y(ys[i], d)}" r="4" fill="${s.color}" stroke="${COLORS.surface}" stroke-width="2"/>`;
    }
    gMarks.innerHTML = marks;
    applyReveal();
    drawCursor();
  }

  function drawCursor() {
    if (cursorDay === null || !shown) { cursor.setAttribute("visibility", "hidden"); gDots.innerHTML = ""; return; }
    const x = X(cursorDay, shown);
    cursor.setAttribute("x1", x); cursor.setAttribute("x2", x);
    cursor.setAttribute("y1", m.t); cursor.setAttribute("y2", H - m.b);
    cursor.setAttribute("visibility", "visible");
    gDots.innerHTML = styles.map((s) => {
      const y = Y(interp(shown.x, shown.ys[s.key], cursorDay), shown);
      return `<circle cx="${x}" cy="${y}" r="4" fill="${s.color}" stroke="${COLORS.surface}" stroke-width="2"/>`;
    }).join("");
  }

  function setStyles(series) {
    styles = series.map((s) => ({ ...(STYLE[s.key] || {}), ...s }));
    for (const [k, p] of paths) if (!styles.find((s) => s.key === k)) { p.remove(); paths.delete(k); }
    for (const [k, a] of areas) if (!styles.find((s) => s.key === k && s.fill)) { a.remove(); areas.delete(k); }
    for (const s of styles) {
      if (!s.fill || areas.has(s.key)) continue;
      const a = el("path", { fill: hatch(s.color), stroke: "none" });
      areas.set(s.key, a); gAreas.append(a);
    }
    for (const s of styles) {
      let p = paths.get(s.key);
      if (!p) { p = el("path", { fill: "none", "stroke-linejoin": "round", "stroke-linecap": "round" }); paths.set(s.key, p); gPaths.append(p); }
      p.setAttribute("stroke", s.color);
      p.setAttribute("stroke-width", s.width || 2);
      if (s.dash) p.setAttribute("stroke-dasharray", s.dash); else p.removeAttribute("stroke-dasharray");
    }
    if (legend) legend.innerHTML = styles.length > 1 ? styles.map((s) =>
      `<span class="lg"><svg width="26" height="10" aria-hidden="true"><line x1="1" y1="5" x2="25" y2="5" stroke="${s.color}" stroke-width="${s.width || 2}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ""} stroke-linecap="round"/></svg>${s.label}</span>`).join("") : "";
  }

  function update(x, series, { animate = true, xlabel: xl, xfmt: xf } = {}) {
    cancel();
    if (xl) xlabel = xl;
    if (xf) xfmt = xf;
    W = svg.clientWidth || W;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    hit.setAttribute("x", m.l); hit.setAttribute("y", m.t);
    hit.setAttribute("width", Math.max(0, W - m.l - m.r)); hit.setAttribute("height", H - m.t - m.b);
    setStyles(series);
    const ys = {};
    for (const s of series) ys[s.key] = s.values;
    const ymax = niceMax(Math.max(1e-9, ...series.flatMap((s) => s.values)) * 1.05);
    const next = { x, ys, xmin: Math.min(...x), xmax: Math.max(...x), ymax };
    const prev = shown;
    target = next;
    if (!animate || !prev) { draw(next); return; }
    // resample what is on screen now onto the new x grid, then tween towards the new values
    const from = {};
    for (const s of series) {
      const old = prev.ys[s.key];
      from[s.key] = old ? x.map((xi) => interp(prev.x, old, xi)) : x.map(() => 0);
    }
    cancel = tween(DUR.chart, (e) => {
      const ysNow = {};
      for (const s of series) {
        const a = from[s.key], b = ys[s.key], out = new Array(b.length);
        for (let i = 0; i < b.length; i++) out[i] = a[i] + (b[i] - a[i]) * e;
        ysNow[s.key] = out;
      }
      draw({
        x, ys: ysNow,
        xmin: prev.xmin + (next.xmin - prev.xmin) * e,
        xmax: prev.xmax + (next.xmax - prev.xmax) * e,
        ymax: prev.ymax + (next.ymax - prev.ymax) * e,
      });
    });
  }

  function setCursor(day) { cursorDay = day; drawCursor(); }
  /** Draw the curves only up to `day` (null shows the whole run). */
  function setReveal(day) { revealDay = day; applyReveal(); }

  // hover tooltip + click to seek
  hit.addEventListener("mousemove", (e) => {
    if (!target) return;
    const d = target, r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) * W) / r.width;
    const xv = d.xmin + ((px - m.l) / (W - m.l - m.r)) * (d.xmax - d.xmin);
    let i = 0, best = Infinity;
    d.x.forEach((v, k) => { const dd = Math.abs(v - xv); if (dd < best) { best = dd; i = k; } });
    const hx = X(d.x[i], d);
    hover.setAttribute("x1", hx); hover.setAttribute("x2", hx);
    hover.setAttribute("y1", m.t); hover.setAttribute("y2", H - m.b);
    hover.setAttribute("visibility", "visible");
    tip.innerHTML = `<b>${xlabel} ${xfmt(d.x[i])}</b>` + styles.map((s) =>
      `<div><i style="background:${s.color}"></i>${s.label}: ${fmt(d.ys[s.key][i], digits)}</div>`).join("");
    tip.style.display = "block";
    const hr = host.getBoundingClientRect();
    tip.style.left = Math.min(e.clientX - hr.left + 14, hr.width - tip.offsetWidth - 8) + "px";
    tip.style.top = e.clientY - hr.top - 10 + "px";
  });
  hit.addEventListener("mouseleave", () => { tip.style.display = "none"; hover.setAttribute("visibility", "hidden"); });
  if (onSeek) {
    hit.style.cursor = "pointer";
    hit.addEventListener("click", (e) => {
      if (!target) return;
      const r = svg.getBoundingClientRect();
      const px = ((e.clientX - r.left) * W) / r.width;
      onSeek(target.xmin + ((px - m.l) / (W - m.l - m.r)) * (target.xmax - target.xmin));
    });
  }

  // redraw (without animation) when the card is resized
  let rz = 0;
  new ResizeObserver(() => {
    clearTimeout(rz);
    rz = setTimeout(() => {
      if (!target) return;
      W = svg.clientWidth || W;
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      hit.setAttribute("width", Math.max(0, W - m.l - m.r));
      cancel();
      draw(target);
    }, 120);
  }).observe(host);

  return { update, setCursor, setReveal };
}
