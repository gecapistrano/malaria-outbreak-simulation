// Pointer swarm: a few ink-dot mosquitoes (one red "carrier") buzz around the pointer and leave
// a short fading trail. Landing hero only, by MASKING rather than fading: the canvas lives
// inside the hero, which is layered beneath the simulator sheet and the nav. The swarm keeps
// following the pointer everywhere, so when the pointer moves onto the simulator the mosquitoes
// fly behind its edge and disappear exactly at the border.
// Never blocks clicks, pauses when idle or when the hero is off screen. Off on touch screens
// and with prefers-reduced-motion.
(() => {
  const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const hero = document.getElementById("hero");
  const pin = hero && hero.querySelector(".hero-pin");
  if (!pin || !fine.matches || calm.matches) return;

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, { position: "absolute", inset: "0", width: "100%", height: "100%", pointerEvents: "none", zIndex: "5" });
  pin.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  let W = 0, H = 0, dpr = 1, heroVisible = true;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = pin.clientWidth; H = pin.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  }
  resize();
  new ResizeObserver(resize).observe(pin);
  new IntersectionObserver(([e]) => {
    heroVisible = e.isIntersecting;
    if (!heroVisible && raf) { cancelAnimationFrame(raf); raf = 0; ctx.clearRect(0, 0, canvas.width, canvas.height); }
  }).observe(hero);

  const INK = "rgba(30, 26, 20, ", RED = "rgba(179, 18, 27, ";
  const TRAIL = 7;
  const S = 2.1; // drawing scale of each mosquito (about 18 px from proboscis to tail)
  const LEASH = 50; // max distance (px) a mosquito may stray from the cursor
  const bugs = Array.from({ length: 7 }, (_, i) => ({
    x: -100, y: -100, vx: 0, vy: 0,
    ang: Math.random() * Math.PI * 2,
    spin: (0.9 + Math.random() * 1.1) * (Math.random() < 0.5 ? -1 : 1), // lively circling
    rad: 14 + Math.random() * 20,            // wide, varied orbits: a scattered cloud
    squash: 0.45 + Math.random() * 0.9,      // each orbit is a differently shaped oval
    tilt: Math.random() * Math.PI,           // ...pointing in its own direction
    stiff: 0.15 + Math.random() * 0.07,      // firm pull: responsive to the cursor
    head: 0,                                 // facing direction, turned smoothly
    side: (Math.random() - 0.5) * 2,         // which side of the line it prefers (-1..1)
    gap: 0.7 + Math.random() * 0.7,          // its own spacing factor in the line
    seed: Math.random() * 1000,
    red: i === 0,
    trail: [],
  }));

  let mx = -100, my = -100, inside = false, lastMove = 0, raf = 0, prev = 0;

  // Recent cursor path, newest last. While the cursor moves, mosquito i flies to the point
  // (i + 1) * SPACING px back along this path, so the swarm strings out into a line that
  // follows the cursor's curves. When the cursor slows down they gather back into a cloud.
  const SPACING = 11;
  const path = [];
  let speed = 0, lastX = null, lastY = null;
  function pointBehind(dist) {
    let px = mx, py = my, left = dist;
    for (let k = path.length - 1; k >= 0; k--) {
      const qx = path[k][0], qy = path[k][1], seg = Math.hypot(px - qx, py - qy);
      if (seg >= left && seg > 0) { const f = left / seg; return [px + (qx - px) * f, py + (qy - py) * f]; }
      left -= seg; px = qx; py = qy;
    }
    return [px, py];
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - prev) / 1000 || 0.016);
    prev = now;
    // swarm positions are in viewport coordinates; draw them relative to the hero
    const rect = pin.getBoundingClientRect();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, -rect.left * dpr, -rect.top * dpr);
    const idle = now - lastMove;
    const t = now / 1000;
    // smoothed cursor speed (px per frame) -> how much the swarm lines up (0 = cloud, 1 = line)
    if (lastX !== null) speed = speed * 0.82 + Math.hypot(mx - lastX, my - lastY) * 0.18;
    lastX = mx; lastY = my;
    const line = Math.min(1, Math.max(0, (speed - 1.2) / 7));
    const lineEase = 0.72 * line * line * (3 - 2 * line); // never fully rigid: keep some swirl
    let active = false;
    bugs.forEach((b, i) => {
      // orbit point around the cursor, wobbling; the orbit widens a little when the mouse rests
      b.ang += b.spin * dt;
      const r = b.rad * (idle > 600 ? 1.2 : 1) * (0.85 + 0.15 * Math.sin(t * 0.9 + b.seed)); // slow breathing radius
      const ox = Math.cos(b.ang) * r, oy = Math.sin(b.ang * 1.3) * r * b.squash;
      // slow, smooth wandering instead of per-frame jitter (this is what made them look like lice)
      // (plus a quicker smooth wobble for buzz; still no random kicks)
      const wx = Math.sin(t * 1.3 + b.seed) * 8 + Math.sin(t * 2.7 + b.seed * 1.7) * 4 + Math.sin(t * 6.3 + b.seed * 3.1) * 2;
      const wy = Math.cos(t * 1.1 + b.seed * 0.7) * 8 + Math.sin(t * 2.3 + b.seed * 2.3) * 4 + Math.cos(t * 5.7 + b.seed * 2.9) * 2;
      const cx = mx + ox * Math.cos(b.tilt) - oy * Math.sin(b.tilt) + wx;
      const cy = my + ox * Math.sin(b.tilt) + oy * Math.cos(b.tilt) + wy;
      // line target: a spot behind the cursor on its path (uneven spacing), pushed sideways
      // off the path by this mosquito's own drifting offset, so the line is a loose stream
      const back = (i + 1) * SPACING * b.gap + Math.sin(t * 1.2 + b.seed) * 4;
      const [lx, ly] = pointBehind(back);
      const [ax, ay] = pointBehind(back + 6);
      let nx = -(ly - ay), ny = lx - ax;
      const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;          // perpendicular to the path
      const off = (b.side * 13 + Math.sin(t * 1.9 + b.seed) * 7) * (0.6 + 0.4 * (i + 1) / bugs.length);
      const tx = cx + (lx + nx * off - cx) * lineEase;
      const ty = cy + (ly + ny * off - cy) * lineEase;
      // firm spring (responsive) with smooth motion: no random kicks, so it flies instead of crawling
      b.vx = (b.vx + (tx - b.x) * b.stiff) * 0.76;
      b.vy = (b.vy + (ty - b.y) * b.stiff) * 0.76;
      const sp = Math.hypot(b.vx, b.vy), MAXV = 16;                     // fast enough to keep up
      if (sp > MAXV) { b.vx *= MAXV / sp; b.vy *= MAXV / sp; }
      b.x += b.vx; b.y += b.vy;
      // turn smoothly towards the flight direction (no flipping back and forth)
      if (sp > 0.05) {
        let d = Math.atan2(b.vy, b.vx) - b.head;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        b.head += d * 0.3; // turns quickly but smoothly
      }
      // leash: never further than its place in the line (or the cloud size) from the cursor
      const leash = LEASH + back * lineEase;
      const dx = b.x - mx, dy = b.y - my, dist = Math.hypot(dx, dy);
      if (inside && dist > leash) { b.x = mx + (dx / dist) * leash; b.y = my + (dy / dist) * leash; b.vx *= 0.8; b.vy *= 0.8; }
      b.trail.push(b.x, b.y);
      if (b.trail.length > TRAIL * 2) b.trail.splice(0, 2);
      if (Math.abs(b.vx) + Math.abs(b.vy) > 0.15) active = true;

      const fade = inside ? 1 : Math.max(0, 1 - (idle - 200) / 600);
      if (fade <= 0) return;
      const col = b.red ? RED : INK;
      // fading trail of dots
      for (let k = 0, n = b.trail.length / 2; k < n - 1; k++) {
        const a = ((k + 1) / n) * 0.35 * fade;
        ctx.fillStyle = col + a + ")";
        ctx.beginPath();
        ctx.arc(b.trail[k * 2], b.trail[k * 2 + 1], 0.8 + (k / n) * 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
      // mosquito silhouette (pointing along its flight direction): slim body, proboscis,
      // trailing legs and translucent flickering wings
      const head = b.head;
      const flap = Math.sin(t * 60 + b.seed) * 0.5 + 0.5;
      ctx.save();
      ctx.translate(b.x, b.y); ctx.rotate(head); ctx.scale(S, S);
      ctx.lineCap = "round";
      // six legs: three per side, each bent at a knee (front reaches forward, middle sideways,
      // hind stretches back), all starting from the thorax
      ctx.strokeStyle = col + 0.6 * fade + ")";
      ctx.lineWidth = 0.3;
      ctx.beginPath();
      for (const s of [-1, 1]) {
        //            hip           knee              foot
        for (const [hx, kx, ky, fx, fy] of [[1.0, 2.2, 1.6, 3.4, 2.6], [0.6, 0.6, 2.0, -0.4, 3.3], [0.2, -1.4, 1.8, -3.6, 2.9]]) {
          ctx.moveTo(hx, s * 0.5); ctx.lineTo(kx, s * ky); ctx.lineTo(fx, s * fy);
        }
      }
      ctx.stroke();
      // one pair of wings: two translucent blades from the thorax, swept back, beating
      const sweep = 0.42 + flap * 0.4;
      for (const s of [-1, 1]) {
        ctx.save();
        ctx.translate(0.4, s * 0.4); ctx.rotate(Math.PI + s * -sweep);
        ctx.beginPath(); ctx.ellipse(2.4, 0, 2.5, 0.8, 0, 0, Math.PI * 2);
        ctx.fillStyle = col + (0.14 + 0.14 * flap) * fade + ")"; ctx.fill();
        ctx.strokeStyle = col + 0.45 * fade + ")"; ctx.lineWidth = 0.18; ctx.stroke();
        ctx.restore();
      }
      // body: thorax + long abdomen
      ctx.fillStyle = col + 0.92 * fade + ")";
      ctx.beginPath(); ctx.ellipse(0.6, 0, 1.15, 0.8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(-2.1, 0, 2.2, 0.6, 0, 0, Math.PI * 2); ctx.fill();
      // head and proboscis
      ctx.beginPath(); ctx.arc(1.9, 0, 0.55, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = col + 0.85 * fade + ")";
      ctx.lineWidth = 0.3;
      ctx.beginPath(); ctx.moveTo(2.3, 0); ctx.lineTo(4.4, 0.15); ctx.stroke();
      ctx.restore();
    });
    // keep animating while moving, settling, or for a few seconds of hovering; then rest
    if (heroVisible && (active || idle < 4000)) raf = requestAnimationFrame(frame);
    else { raf = 0; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); }
  }

  function wake() { if (!raf && heroVisible) { prev = performance.now(); raf = requestAnimationFrame(frame); } }
  addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const now = performance.now();
    // follow the pointer everywhere; the simulator sheet and nav simply cover the swarm
    if (!inside) {
      bugs.forEach((b) => { b.x = e.clientX; b.y = e.clientY; b.vx = b.vy = 0; b.trail.length = 0; });
      path.length = 0; speed = 0; lastX = lastY = null;
    }
    mx = e.clientX; my = e.clientY; inside = true; lastMove = now;
    // remember where the cursor has been (enough length for the whole line)
    const last = path[path.length - 1];
    if (!last || Math.hypot(mx - last[0], my - last[1]) > 2) { path.push([mx, my]); if (path.length > 80) path.shift(); }
    wake();
  }, { passive: true });
  document.addEventListener("mouseleave", () => { inside = false; lastMove = performance.now(); wake(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden && raf) { cancelAnimationFrame(raf); raf = 0; } });
})();
