// Hero "the bite": draws the vintage-print plate (skin + Anopheles mosquito) from geometry,
// runs the idle feeding loop, and ties the fly-away to scroll (GSAP ScrollTrigger, scrubbed,
// fully reversible). Drawn after a reference photo; nothing from the photo is shipped.
//
// Coordinates: plate viewBox 0 0 1600 680. The mosquito group is translated by (250, 0), so
// mosquito parts below use "mosquito coordinates"; the skin surface is y = surf(x - 250).

const gsap = window.gsap;
const ScrollTrigger = window.ScrollTrigger;
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const NS = "http://www.w3.org/2000/svg";
const INK = "#1e1a14", SEPIA = "#6b5536", PAPER = "#efe6d2", BODY = "#d6c29b", BLOOD = "#b3121b";
const $ = (s) => document.querySelector(s);
const f = (n) => (Math.round(n * 10) / 10).toString();
function add(parent, tag, attrs = {}) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  parent.appendChild(n);
  return n;
}
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(44);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const OX = 250;
const surf = (xm) => 240 + 0.22 * xm + 0.00012 * xm * xm;     // skin surface, mosquito coords
const surfP = (x) => surf(x - OX);                              // same, plate coords

/** Smooth path through points (Catmull-Rom -> cubic Bezier). */
function smooth(pts, closed = false) {
  const n = pts.length, P = (i) => pts[closed ? (i + n) % n : clamp(i, 0, n - 1)];
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d + (closed ? "Z" : "");
}

/** Real halftone: dots on a rotated grid whose AREA follows the tone (0..1). One <path>. */
function halftone({ box: [x0, y0, x1, y1], step = 7, angle = 30, rmax = 3.2, tone, inside }) {
  const a = (angle * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = Math.hypot(x1 - x0, y1 - y0) / 2;
  let d = "";
  for (let i = -R; i <= R; i += step) {
    for (let j = -R; j <= R; j += step) {
      const x = cx + i * ca - j * sa, y = cy + i * sa + j * ca;
      if (x < x0 || x > x1 || y < y0 || y > y1 || !inside(x, y)) continue;
      const t = tone(x, y);
      if (t <= 0.015) continue;
      const r = rmax * Math.sqrt(Math.min(1, t));
      if (r < 0.35) continue;
      d += `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
    }
  }
  return d;
}

/** Local frame along an axis A->B: returns helpers for u (along) / v (across, + = "below"). */
function frame(A, B) {
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const ux = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], vx = [-ux[1], ux[0]];
  return {
    L, ux, vx,
    at: (u, v) => [A[0] + u * ux[0] + v * vx[0], A[1] + u * ux[1] + v * vx[1]],
    local: (x, y) => { const dx = x - A[0], dy = y - A[1]; return [dx * ux[0] + dy * ux[1], dx * vx[0] + dy * vx[1]]; },
  };
}

// ---------------------------------------------------------------- skin
function drawSkin(g) {
  const top = [];
  for (let x = -60; x <= 1660; x += 40) top.push([x, surfP(x)]);
  // flesh tone shape
  add(g, "path", { d: smooth(top) + "L1660 720L-60 720Z", fill: "#e3cfae" });
  // halftone: darker with depth and towards the lower right (light from the upper left)
  const r1 = rng(7);
  add(g, "path", {
    fill: SEPIA, opacity: 0.85,
    d: halftone({
      box: [-60, 150, 1660, 700], step: 7.5, angle: 30, rmax: 3.3,
      inside: (x, y) => y > surfP(x) + 3,
      tone: (x, y) => { const dpt = y - surfP(x); return 0.04 + dpt / 760 + (x / 1600) * 0.12 + (r1() - 0.5) * 0.06 - Math.exp(-dpt / 18) * 0.05; },
    }),
  });
  // engraved contour lines following the surface
  [9, 21, 37, 58, 86, 122].forEach((d, i) => {
    const pts = [];
    for (let x = -60; x <= 1660; x += 40) pts.push([x, surfP(x) + d + Math.sin(x / 90 + i) * 1.5]);
    add(g, "path", { d: smooth(pts), fill: "none", stroke: SEPIA, "stroke-width": 1.1 - i * 0.1, opacity: 0.55 - i * 0.06, "stroke-dasharray": `${60 + i * 25} ${6 + i * 5}` });
  });
  // skin creases and pores
  let crease = "", pores = "";
  for (let i = 0; i < 220; i++) {
    const x = rand() * 1700 - 50, y = surfP(x) + 8 + Math.pow(rand(), 1.6) * 330;
    if (rand() < 0.45) {
      const w = 5 + rand() * 9, a = (rand() - 0.5) * 0.6;
      crease += `M${f(x - w)} ${f(y + a * w)}q${f(w)} ${f(-3 - rand() * 2)} ${f(2 * w)} ${f(-2 * a * w)}`;
    } else {
      const r = 0.6 + rand() * 0.9;
      pores += `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
    }
  }
  add(g, "path", { d: crease, fill: "none", stroke: SEPIA, "stroke-width": 0.9, opacity: 0.6, "stroke-linecap": "round" });
  add(g, "path", { d: pores, fill: INK, opacity: 0.45 });
  // fine hairs lying on the skin
  let hairs = "";
  for (let i = 0; i < 46; i++) {
    const x = rand() * 1650, y = surfP(x) + 2 + rand() * 120, len = 16 + rand() * 26, dir = rand() < 0.5 ? 1 : -1;
    hairs += `M${f(x)} ${f(y)}q${f(dir * len * 0.5)} ${f(-6 - rand() * 6)} ${f(dir * len)} ${f(-2 + rand() * 4)}`;
  }
  add(g, "path", { d: hairs, fill: "none", stroke: INK, "stroke-width": 0.9, opacity: 0.55, "stroke-linecap": "round" });
  // surface outline
  add(g, "path", { d: smooth(top), fill: "none", stroke: INK, "stroke-width": 2.6, "stroke-linecap": "round" });
  // bite site: small swelling ring and a speck of blood where the proboscis enters
  const bx = 300 + OX, by = surf(300) + 4;
  add(g, "ellipse", { cx: bx, cy: by + 5, rx: 22, ry: 6, fill: "none", stroke: SEPIA, "stroke-width": 1.2, opacity: 0.7 });
  add(g, "ellipse", { cx: bx, cy: by + 2, rx: 3, ry: 1.6, fill: BLOOD });
}

// ---------------------------------------------------------------- mosquito parts
function drawShadow(g) {
  // soft cast shadow: an ellipse lying along the skin slope, darker in the middle
  const c = [560, 452], rx = 240, ry = 24, ang = Math.atan(0.22 + 0.00024 * 560);
  const e2 = (x, y) => {
    const q = ((x - c[0]) * Math.cos(ang) + (y - c[1]) * Math.sin(ang)) / rx;
    const w = (-(x - c[0]) * Math.sin(ang) + (y - c[1]) * Math.cos(ang)) / ry;
    return q * q + w * w;
  };
  add(g, "path", {
    fill: INK, opacity: 0.55,
    d: halftone({
      box: [c[0] - rx - 10, c[1] - 120, c[0] + rx + 10, c[1] + 120], step: 6, angle: 30, rmax: 2.6,
      inside: (x, y) => e2(x, y) < 1,
      tone: (x, y) => 0.42 * (1 - e2(x, y)),
    }),
  });
}

const LEGS = {
  // coxa, knee, ankle, foot (mosquito coords); far legs behind the body, near legs in front
  fl: { far: true, pts: [[428, 266], [384, 230], [300, 258], [226, 295]] },
  mf: { far: true, pts: [[450, 274], [518, 234], [568, 320], [590, 414]] },
  hf: { far: true, pts: [[468, 272], [604, 294], [718, 410], [794, 522]] },
  fn: { far: false, pts: [[434, 272], [404, 306], [322, 322], [254, 356]] },
  mn: { far: false, pts: [[454, 280], [500, 332], [524, 422], [512, 476]] },
  hn: { far: false, pts: [[472, 280], [566, 352], [702, 472], [860, 632]] },
};

function drawLeg(parent, id, { far, pts }) {
  const outer = add(parent, "g", { id: "leg-" + id });
  const g = add(outer, "g", { class: "leg-i" });
  const widths = [3.2, 2.3, 1.6];
  const col = far ? "#3a3026" : INK;
  for (let s = 0; s < 3; s++) {
    const [a, b] = [pts[s], pts[s + 1]];
    // slight bow on each segment so legs read as drawn, not ruled
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, nx = -(b[1] - a[1]), ny = b[0] - a[0], nl = Math.hypot(nx, ny);
    const bow = (s === 0 ? -6 : 3) * (far ? 0.8 : 1);
    add(g, "path", { d: `M${f(a[0])} ${f(a[1])}Q${f(mx + (nx / nl) * bow)} ${f(my + (ny / nl) * bow)} ${f(b[0])} ${f(b[1])}`, fill: "none", stroke: col, "stroke-width": widths[s], "stroke-linecap": "round" });
    // pale bands (Anopheles legs are speckled) on tibia and tarsus
    if (s > 0) {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(L / 15);
      let bands = "";
      for (let k = 1; k < n; k++) {
        const t = k / n, x = a[0] + (b[0] - a[0]) * t + (nx / nl) * bow * 2 * t * (1 - t), y = a[1] + (b[1] - a[1]) * t + (ny / nl) * bow * 2 * t * (1 - t);
        const w = widths[s] * 0.75;
        bands += `M${f(x - (nx / nl) * w)} ${f(y - (ny / nl) * w)}L${f(x + (nx / nl) * w)} ${f(y + (ny / nl) * w)}`;
      }
      add(g, "path", { d: bands, stroke: PAPER, "stroke-width": 1.3, opacity: 0.85 });
    }
    // setae on the femur
    if (s === 0) {
      let hs = "";
      for (let k = 1; k < 6; k++) {
        const t = k / 6, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
        hs += `M${f(x)} ${f(y)}l${f((nx / nl) * 5 + (b[0] - a[0]) / 40)} ${f((ny / nl) * 5 + (b[1] - a[1]) / 40)}`;
      }
      add(g, "path", { d: hs, stroke: col, "stroke-width": 0.8 });
    }
  }
  pts.slice(1, 3).forEach(([x, y]) => add(g, "circle", { cx: x, cy: y, r: 2.1, fill: col }));
  // claws
  const [ex, ey] = pts[3];
  add(g, "path", { d: `M${ex} ${ey}l-4 3M${ex} ${ey}l3 4`, stroke: col, "stroke-width": 1, "stroke-linecap": "round" });
  return { outer, coxa: pts[0] };
}

function drawAbdomen(g) {
  const B = [482, 258], T = [772, 398];
  const fr = frame(B, T);
  const w = (u) => { const t = clamp(u / fr.L); return 4 + 42 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.78); };
  const top = [], bot = [];
  for (let i = 0; i <= 40; i++) { const u = (i / 40) * fr.L; top.push(fr.at(u, -w(u) * 0.92)); bot.push(fr.at(u, w(u))); }
  const outline = smooth(top.concat(bot.reverse()), true);
  add(g, "path", { d: outline, fill: BLOOD });
  // darker blood mass showing through the underside
  const core = [];
  for (let i = 3; i <= 37; i++) { const u = (i / 40) * fr.L; core.push(fr.at(u, w(u) * 0.15)); }
  for (let i = 37; i >= 3; i--) { const u = (i / 40) * fr.L; core.push(fr.at(u, w(u) * 0.92)); }
  add(g, "path", { d: smooth(core, true), fill: "#7d0b12", opacity: 0.55 });
  // tergite plates (sepia, translucent) on the upper side, red visible between them
  const bandsT = [0.13, 0.25, 0.37, 0.49, 0.61, 0.73, 0.84, 0.93];
  for (let k = 0; k < bandsT.length - 1; k++) {
    const u0 = bandsT[k] * fr.L + 3, u1 = bandsT[k + 1] * fr.L - 3, pts = [];
    for (let i = 0; i <= 6; i++) { const u = u0 + ((u1 - u0) * i) / 6; pts.push(fr.at(u, -w(u) * 0.9)); }
    for (let i = 6; i >= 0; i--) { const u = u0 + ((u1 - u0) * i) / 6; pts.push(fr.at(u + 3, -w(u) * 0.18)); }
    add(g, "path", { d: smooth(pts, true), fill: SEPIA, opacity: 0.62 });
  }
  // segment lines, bowed towards the tip
  let seg = "";
  bandsT.forEach((t) => {
    const u = t * fr.L, a = fr.at(u, -w(u) * 0.92), b = fr.at(u, w(u)), c = fr.at(u + 9, 0);
    seg += `M${f(a[0])} ${f(a[1])}Q${f(c[0])} ${f(c[1])} ${f(b[0])} ${f(b[1])}`;
  });
  add(g, "path", { d: seg, fill: "none", stroke: INK, "stroke-width": 1.3, opacity: 0.85 });
  // halftone shading on the underside
  add(g, "path", {
    fill: INK, opacity: 0.6,
    d: halftone({
      box: [470, 200, 800, 460], step: 5.5, angle: 45, rmax: 2.3,
      inside: (x, y) => { const [u, v] = fr.local(x, y); return u > 0 && u < fr.L && v > -w(u) * 0.9 && v < w(u) - 1; },
      tone: (x, y) => { const [u, v] = fr.local(x, y); return clamp(((v / w(u)) - 0.05) * 0.75) + clamp((u / fr.L - 0.8) * 1.5) * 0.3; },
    }),
  });
  // engraved highlights on the swollen back
  const hl = (t0, t1, k) => { const p = []; for (let i = 0; i <= 8; i++) { const u = (t0 + ((t1 - t0) * i) / 8) * fr.L; p.push(fr.at(u, -w(u) * k)); } return smooth(p); };
  add(g, "path", { d: hl(0.24, 0.7, 0.56), fill: "none", stroke: PAPER, "stroke-width": 2.4, "stroke-linecap": "round", opacity: 0.75 });
  add(g, "path", { d: hl(0.75, 0.86, 0.5), fill: "none", stroke: PAPER, "stroke-width": 1.6, "stroke-linecap": "round", opacity: 0.6 });
  // hairs along the outline
  let hairs = "";
  for (let i = 2; i < 38; i += 2) {
    const u = (i / 40) * fr.L, s = i % 4 ? 1 : -1, p = fr.at(u, s * w(u) * (s < 0 ? 0.92 : 1)), q = fr.at(u + 4, s * (w(u) + 5));
    hairs += `M${f(p[0])} ${f(p[1])}L${f(q[0])} ${f(q[1])}`;
  }
  add(g, "path", { d: hairs, stroke: INK, "stroke-width": 0.8, opacity: 0.7 });
  add(g, "path", { d: outline, fill: "none", stroke: INK, "stroke-width": 2.3, "stroke-linejoin": "round" });
  // cerci at the tip
  const tp = fr.at(fr.L, 0), tq = fr.at(fr.L + 9, -3), tr = fr.at(fr.L + 8, 4);
  add(g, "path", { d: `M${f(tp[0])} ${f(tp[1])}L${f(tq[0])} ${f(tq[1])}M${f(tp[0])} ${f(tp[1])}L${f(tr[0])} ${f(tr[1])}`, stroke: INK, "stroke-width": 1.6, "stroke-linecap": "round" });
}

function drawDrop(g) {
  // hangs from the abdomen tip; scaled from its top point by the idle loop
  add(g, "path", { d: "M776 404C771 412 764 417 765 427A11.5 11.5 0 1 0 788 426C788 417 781 412 776 404Z", fill: BLOOD, stroke: INK, "stroke-width": 1.6 });
  add(g, "path", { d: "M771 421q1-6 5-8", fill: "none", stroke: PAPER, "stroke-width": 2, "stroke-linecap": "round", opacity: 0.85 });
  add(g, "circle", { cx: 783, cy: 431, r: 1.4, fill: PAPER, opacity: 0.6 });
}

function drawThorax(g) {
  const c = [440, 240], rx = 54, ry = 37, a = (-18 * Math.PI) / 180;
  const inE = (x, y, k = 1) => { const dx = x - c[0], dy = y - c[1]; const q = (dx * Math.cos(a) + dy * Math.sin(a)) / (rx * k), w = (-dx * Math.sin(a) + dy * Math.cos(a)) / (ry * k); return q * q + w * w < 1; };
  const pts = [];
  for (let i = 0; i < 36; i++) {
    const t = (i / 36) * Math.PI * 2, hump = 1 + 0.1 * Math.max(0, -Math.sin(t)) * Math.max(0, Math.cos(t + 0.6));
    const x = rx * Math.cos(t) * hump, y = ry * Math.sin(t) * hump;
    pts.push([c[0] + x * Math.cos(a) - y * Math.sin(a), c[1] + x * Math.sin(a) + y * Math.cos(a)]);
  }
  const d = smooth(pts, true);
  add(g, "path", { d, fill: BODY });
  add(g, "path", {
    fill: INK, opacity: 0.75,
    d: halftone({
      box: [380, 190, 500, 290], step: 5, angle: 45, rmax: 2.2, inside: (x, y) => inE(x, y, 0.97),
      tone: (x, y) => { const nx = (x - c[0]) / rx, ny = (y - c[1]) / ry; return clamp(0.32 + 0.45 * (nx * 0.45 + ny * 0.9)); },
    }),
  });
  // pale median stripe of scales on the scutum
  add(g, "path", { d: "M404 224Q440 206 482 222", fill: "none", stroke: PAPER, "stroke-width": 2.6, "stroke-linecap": "round", opacity: 0.8 });
  // bristles on the dorsal edge
  let br = "";
  for (let i = 0; i < 11; i++) { const t = Math.PI * 1.15 + (i / 10) * Math.PI * 0.75, x = c[0] + rx * Math.cos(t) * Math.cos(a) - ry * Math.sin(t) * Math.sin(a), y = c[1] + rx * Math.cos(t) * Math.sin(a) + ry * Math.sin(t) * Math.cos(a); br += `M${f(x)} ${f(y)}l${f(Math.cos(t) * 6)} ${f(Math.sin(t) * 7 - 1)}`; }
  add(g, "path", { d: br, stroke: INK, "stroke-width": 0.9 });
  add(g, "path", { d, fill: "none", stroke: INK, "stroke-width": 2.4 });
  // halteres
  add(g, "path", { d: "M484 252L503 240", stroke: INK, "stroke-width": 1.4 });
  add(g, "circle", { cx: 504, cy: 239, r: 3.4, fill: BODY, stroke: INK, "stroke-width": 1.3 });
}

function drawHead(g) {
  // proboscis and palps (long, straight down into the skin: the Anopheles feeding pose)
  add(g, "path", { d: "M356 262Q331 289 300 321", fill: "none", stroke: INK, "stroke-width": 3.2, "stroke-linecap": "round" });
  add(g, "path", { d: "M359 259Q335 284 311 307", fill: "none", stroke: "#3a3026", "stroke-width": 1.8, "stroke-linecap": "round" });
  add(g, "path", { d: "M362 264Q339 289 316 313", fill: "none", stroke: "#3a3026", "stroke-width": 1.6, "stroke-linecap": "round" });
  // neck
  add(g, "path", { d: "M384 246Q394 238 400 236L404 252Q394 256 384 258Z", fill: BODY, stroke: INK, "stroke-width": 1.6 });
  // head and compound eye
  add(g, "ellipse", { cx: 372, cy: 250, rx: 20, ry: 17, transform: "rotate(-20 372 250)", fill: BODY, stroke: INK, "stroke-width": 2.2 });
  add(g, "path", { d: "M356 246A15 15 0 0 0 374 268Q362 266 356 246Z", fill: INK });
  add(g, "path", { d: "M354 252A14 14 0 0 0 370 266", fill: "none", stroke: "#3a3026", "stroke-width": 7, opacity: 0.9 });
  add(g, "circle", { cx: 360, cy: 251, r: 2, fill: PAPER, opacity: 0.85 });
  // feathery antennae
  const ant = add(g, "g", { id: "antennae" });
  [[[372, 236], [346, 206], [318, 182]], [[378, 234], [362, 200], [344, 176]]].forEach(([a, c, b], k) => {
    add(ant, "path", { d: `M${a[0]} ${a[1]}Q${c[0]} ${c[1]} ${b[0]} ${b[1]}`, fill: "none", stroke: INK, "stroke-width": 1.4, "stroke-linecap": "round" });
    let whorl = "";
    for (let i = 1; i < 9; i++) {
      const t = i / 9, x = (1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], y = (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1];
      const len = 6 - t * 3.5;
      whorl += `M${f(x - len)} ${f(y - len * 0.4)}L${f(x + len)} ${f(y + len * 0.4)}`;
    }
    add(ant, "path", { d: whorl, stroke: INK, "stroke-width": 0.7, opacity: 0.85 - k * 0.15 });
  });
}

function drawWing(g, tip, { far }) {
  const W = [468, 214];
  const fr = frame(W, tip);
  const ww = (u) => { const t = clamp(u / fr.L); return 2.5 + 24 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.9); };
  const lead = [], trail = [];
  for (let i = 0; i <= 30; i++) { const u = (i / 30) * fr.L; lead.push(fr.at(u, -ww(u) * 0.68)); trail.push(fr.at(u, ww(u))); }
  const d = smooth(lead.concat(trail.reverse()), true);
  add(g, "path", { d, fill: PAPER, opacity: far ? 0.5 : 0.62 });
  // veins
  let veins = "";
  [-0.5, -0.2, 0.12, 0.42, 0.72].forEach((k) => {
    const p = [];
    for (let i = 2; i <= 29; i++) { const u = (i / 30) * fr.L; p.push(fr.at(u, ww(u) * k)); }
    veins += smooth(p);
  });
  [0.46, 0.6].forEach((t) => { const u = t * fr.L, a = fr.at(u, -ww(u) * 0.2), b = fr.at(u + 6, ww(u) * 0.42); veins += `M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}`; });
  add(g, "path", { d: veins, fill: "none", stroke: SEPIA, "stroke-width": 0.9, opacity: 0.9 });
  // the dark costal spots that identify Anopheles wings
  [0.3, 0.48, 0.66, 0.83].forEach((t) => { const u = t * fr.L, p = fr.at(u, -ww(u) * 0.55); add(g, "ellipse", { cx: f(p[0]), cy: f(p[1]), rx: 7 - t * 2, ry: 2.6, transform: `rotate(${f((Math.atan2(fr.ux[1], fr.ux[0]) * 180) / Math.PI)} ${f(p[0])} ${f(p[1])})`, fill: INK, opacity: 0.85 }); });
  // fringe on the trailing edge
  let fringe = "";
  for (let i = 4; i < 30; i++) { const u = (i / 30) * fr.L, p = fr.at(u, ww(u)), q = fr.at(u + 2, ww(u) + 5); fringe += `M${f(p[0])} ${f(p[1])}L${f(q[0])} ${f(q[1])}`; }
  add(g, "path", { d: fringe, stroke: SEPIA, "stroke-width": 0.7, opacity: 0.7 });
  add(g, "path", { d, fill: "none", stroke: INK, "stroke-width": far ? 1.2 : 1.5, opacity: far ? 0.75 : 1 });
}

function inkBlob() {
  const r2 = rng(3), pts = [];
  for (let i = 0; i < 28; i++) {
    const t = (i / 28) * Math.PI * 2, r = 92 + (r2() - 0.5) * 18 + (i % 5 === 0 ? 10 : 0);
    pts.push([Math.cos(t) * r, Math.sin(t) * r]);
  }
  $("#ink-blob").setAttribute("d", smooth(pts, true));
}

// ---------------------------------------------------------------- build
function build() {
  drawSkin($("#skin"));
  drawShadow($("#mq-shadow"));
  const legs = {};
  for (const [id, spec] of Object.entries(LEGS)) legs[id] = drawLeg($(spec.far ? "#legs-far" : "#legs-near"), id, spec);
  drawWing($("#wing-far"), [838, 262], { far: true });
  drawAbdomen($("#abdomen"));
  drawDrop($("#drop-idle"));
  drawThorax($("#thorax"));
  drawHead($("#head"));
  drawWing($("#wing-near"), [812, 300], { far: false });
  inkBlob();
  return legs;
}

// ---------------------------------------------------------------- text effects
function decode(el, text, ms = 850) {
  const glyphs = "▓▒░#%&@$01<>/\\";
  const start = performance.now();
  const tick = (now) => {
    const p = Math.min(1, (now - start) / ms);
    let out = "";
    for (let i = 0; i < text.length; i++) out += i < p * text.length ? text[i] : glyphs[Math.floor(Math.random() * glyphs.length)];
    el.textContent = out;
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// ---------------------------------------------------------------- animation
function idleLoops(legs) {
  const loops = [];
  // wings: slow, slight shiver around the hinge
  const wing = gsap.fromTo(["#wings", "#wing-far"], { rotation: -0.9 }, { rotation: 0.9, svgOrigin: "468 214", duration: 0.24, ease: "sine.inOut", yoyo: true, repeat: -1 });
  loops.push(wing);
  // abdomen gently fills and relaxes
  loops.push(gsap.to("#abd-pulse", { scale: 1.045, svgOrigin: "482 258", duration: 2.9, ease: "sine.inOut", yoyo: true, repeat: -1 }));
  // tiny staggered leg shifts
  Object.values(legs).forEach(({ outer, coxa }, i) => {
    loops.push(gsap.fromTo(outer.querySelector(".leg-i"), { rotation: -0.7 }, { rotation: 0.7, svgOrigin: `${coxa[0]} ${coxa[1]}`, duration: 1.7 + (i % 3) * 0.6, ease: "sine.inOut", yoyo: true, repeat: -1, delay: i * 0.37 }));
  });
  loops.push(gsap.fromTo("#antennae", { rotation: -1.5 }, { rotation: 1.5, svgOrigin: "375 235", duration: 2.3, ease: "sine.inOut", yoyo: true, repeat: -1 }));
  // the drop forms slowly, falls away, and a new one begins (no visible seam)
  const drop = gsap.timeline({ repeat: -1 });
  drop.set("#drop-idle", { scale: 0.06, y: 0, opacity: 1, svgOrigin: "776 404" })
    .to("#drop-idle", { scale: 1, duration: 5.6, ease: "sine.inOut" })
    .to("#drop-idle", { y: 30, scaleY: 1.25, opacity: 0, duration: 0.85, ease: "power2.in" });
  loops.push(drop);
  return { loops, wing };
}

function scrollStory(legs, wing) {
  gsap.set("#mosquito", { svgOrigin: "440 240" });
  gsap.set(".ink", { xPercent: -50, yPercent: 50, scale: 0 });
  const body = document.body;
  const tl = gsap.timeline({
    defaults: { ease: "none" },
    scrollTrigger: {
      // No pin spacer: the simulator sheet scrolls up over the pinned hero while the
      // mosquito flies away, so there is no empty stretch of paper afterwards.
      trigger: "#hero", start: "top top", end: "+=100%", pin: true, pinSpacing: false, scrub: 0.6,
      onUpdate: (st) => {
        wing.timeScale(1 + 3 * clamp(st.progress * 2)); // wings speed up moderately, no flicker
        body.classList.toggle("on-paper", st.progress < 0.8);
      },
      onLeave: () => idle.loops.forEach((l) => l.pause()),
      onEnterBack: () => idle.loops.forEach((l) => l.resume()),
    },
  });
  // Copy fades out gradually with the scroll. The fade runs on the .headline wrapper because
  // the title's CSS flicker animation owns the title's own opacity (CSS animations beat inline
  // styles, which made the old fade look like a sudden cut).
  tl.to(".masthead", { opacity: 0, y: -24, duration: 0.2, ease: "sine.inOut" }, 0)
    .to(".hero-foot", { opacity: 0, y: 24, duration: 0.18, ease: "sine.inOut" }, 0)
    .fromTo(".headline",
      { opacity: 1, filter: "blur(0px)" },
      { opacity: 0, filter: "blur(6px)", duration: 0.5, ease: "sine.inOut" }, 0.02)
    .to(".hl-title", { y: -70, scale: 0.97, duration: 0.5, ease: "sine.inOut" }, 0.02)
    .to(".hl-sub", { y: -40, duration: 0.5, ease: "sine.inOut" }, 0.02)
    .set(".headline", { visibility: "hidden" }, 0.52);
  // lift-off: the shadow fades, legs tuck, the drop falls onto the skin
  tl.to("#mq-shadow", { opacity: 0, duration: 0.18 }, 0)
    .to("#drop-scroll", { y: 140, scaleY: 1.4, opacity: 0, svgOrigin: "776 404", duration: 0.2, ease: "power2.in" }, 0.03)
    .to("#leg-fl, #leg-fn", { rotation: 16, svgOrigin: "430 268", duration: 0.2, ease: "power2.out" }, 0.03)
    .to("#leg-mf, #leg-mn", { rotation: -10, svgOrigin: "452 278", duration: 0.2, ease: "power2.out" }, 0.03)
    .to("#leg-hf, #leg-hn", { rotation: -22, svgOrigin: "470 276", duration: 0.22, ease: "power2.out" }, 0.03)
    .to("#mosquito", { y: -22, rotation: -4, duration: 0.16, ease: "sine.out" }, 0.02);
  // flight: a smooth climbing arc to the upper right, covering a clear distance; the
  // simulator sheet covers it before it needs to leave the screen. Sine easing keeps the
  // scrubbed motion calm in both directions.
  tl.to("#mosquito", {
    motionPath: { path: [{ x: 0, y: -22 }, { x: 150, y: -95 }, { x: 320, y: -200 }, { x: 480, y: -300 }], curviness: 1.1 },
    duration: 0.66, ease: "sine.inOut",
  }, 0.16)
    .to("#mosquito", { rotation: -14, scale: 0.75, duration: 0.66, ease: "sine.inOut" }, 0.16)
    .to(["#wings", "#wing-far-wrap"], { opacity: 0.7, duration: 0.3, ease: "sine.inOut" }, 0.12);
  // the skin slides off to the left
  tl.to("#skin", { x: -1900, rotation: -7, svgOrigin: "0 680", duration: 0.6, ease: "power2.inOut" }, 0.22);
  body.classList.add("on-paper");
}

function smoothScroll() {
  if (reduced || !window.Lenis) return null;
  const lenis = new window.Lenis({ lerp: 0.1, smoothWheel: true });
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
  return lenis;
}

let idle = { loops: [] };
function init() {
  // ?skiphero=1 opens straight on the simulator (handy for presenting)
  if (/[?&]skiphero=1/.test(location.search)) { document.body.classList.add("no-hero"); return; }
  if (!gsap || !ScrollTrigger) { document.body.classList.remove("on-paper"); return; }
  gsap.registerPlugin(ScrollTrigger, window.MotionPathPlugin);
  const legs = build();
  const lenis = smoothScroll();

  $("#hero-cta").addEventListener("click", (e) => {
    e.preventDefault();
    const target = $("#sim");
    if (lenis) lenis.scrollTo(target, { offset: -8, duration: 2.2 });
    else target.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
  });

  if (reduced) {
    // still frame; scrolling only cross-fades the copy and the plate
    document.body.classList.add("on-paper");
    gsap.to([".hero-copy", ".plate", ".hero-foot"], {
      opacity: 0,
      scrollTrigger: { trigger: "#hero", start: "top top", end: "bottom top", scrub: true,
        onUpdate: (st) => document.body.classList.toggle("on-paper", st.progress < 0.85) },
    });
    return;
  }
  idle = idleLoops(legs);
  // Deep links (#sim, ?preset=...) open straight on the simulator: the pinned fly-away would
  // fight the browser's anchor jump, so the hero stays a still, living plate in that case.
  const deep = location.hash.length > 1 || /[?&](preset|day)=/.test(location.search);
  if (deep) {
    const t = location.hash ? document.querySelector(location.hash) : $("#sim");
    if (t) requestAnimationFrame(() => t.scrollIntoView());
  } else {
    scrollStory(legs, idle.wing);
  }
  const sub = $(".hl-sub-text");
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => decode(sub, "SIMULATION"));
  window.addEventListener("load", () => ScrollTrigger.refresh());
}

init();
