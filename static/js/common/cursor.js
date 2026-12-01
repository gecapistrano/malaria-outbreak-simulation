// Cursor swarm: a few ink-dot mosquitoes (one red "carrier") buzz around the pointer and leave
// a short fading trail. Landing hero only: the swarm follows while the pointer is over #hero
// and fades away anywhere else (including the simulator sheet sliding over the hero).
// One fixed canvas, never blocks clicks, pauses when idle. Off on touch screens and with
// prefers-reduced-motion.
(() => {
  const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const hero = document.getElementById("hero");
  if (!hero || !fine.matches || calm.matches) return;
  const overHero = (el) => !!el && hero.contains(el) && getComputedStyle(hero).display !== "none";

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, { position: "fixed", inset: "0", width: "100vw", height: "100vh", pointerEvents: "none", zIndex: "90" });
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  let W = 0, H = 0, dpr = 1;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  addEventListener("resize", resize);

  const INK = "rgba(30, 26, 20, ", RED = "rgba(179, 18, 27, ";
  const TRAIL = 7;
  const LEASH = 42; // max distance (px) a mosquito may stray from the cursor
  const bugs = Array.from({ length: 7 }, (_, i) => ({
    x: -100, y: -100, vx: 0, vy: 0,
    ang: Math.random() * Math.PI * 2,
    spin: (0.9 + Math.random() * 1.6) * (Math.random() < 0.5 ? -1 : 1),
    rad: 12 + Math.random() * 16,            // wider orbits: a looser cloud around the pointer
    squash: 0.45 + Math.random() * 0.9,      // each orbit is a differently shaped oval
    tilt: Math.random() * Math.PI,           // ...pointing in its own direction
    stiff: 0.16 + Math.random() * 0.08,      // how eagerly it follows (firm)
    seed: Math.random() * 1000,
    red: i === 0,
    trail: [],
  }));

  let mx = -100, my = -100, inside = false, lastMove = 0, raf = 0, prev = 0;

  function frame(now) {
    const dt = Math.min(0.05, (now - prev) / 1000 || 0.016);
    prev = now;
    ctx.clearRect(0, 0, W, H);
    const idle = now - lastMove;
    const t = now / 1000;
    let active = false;
    for (const b of bugs) {
      // orbit point around the cursor, wobbling; the orbit widens a little when the mouse rests
      b.ang += b.spin * dt * (idle > 600 ? 0.6 : 1.4);
      const r = b.rad * (idle > 600 ? 1.2 : 1) * (0.85 + 0.15 * Math.sin(t * 1.7 + b.seed)); // breathing radius
      const ox = Math.cos(b.ang) * r, oy = Math.sin(b.ang * 1.3) * r * b.squash;
      const tx = mx + ox * Math.cos(b.tilt) - oy * Math.sin(b.tilt) + Math.sin(t * 7 + b.seed) * 3;
      const ty = my + ox * Math.sin(b.tilt) + oy * Math.cos(b.tilt) + Math.cos(t * 9 + b.seed) * 3;
      // firm spring towards the orbit point + buzzing jitter
      b.vx = (b.vx + (tx - b.x) * b.stiff) * 0.74 + (Math.random() - 0.5) * 1.1;
      b.vy = (b.vy + (ty - b.y) * b.stiff) * 0.74 + (Math.random() - 0.5) * 1.1;
      b.x += b.vx; b.y += b.vy;
      // leash: never further than LEASH px from the cursor, even on fast drags
      const dx = b.x - mx, dy = b.y - my, dist = Math.hypot(dx, dy);
      if (inside && dist > LEASH) { b.x = mx + (dx / dist) * LEASH; b.y = my + (dy / dist) * LEASH; b.vx *= 0.5; b.vy *= 0.5; }
      b.trail.push(b.x, b.y);
      if (b.trail.length > TRAIL * 2) b.trail.splice(0, 2);
      if (Math.abs(b.vx) + Math.abs(b.vy) > 0.15) active = true;

      const fade = inside ? 1 : Math.max(0, 1 - (idle - 200) / 600);
      if (fade <= 0) continue;
      const col = b.red ? RED : INK;
      // fading trail of dots
      for (let i = 0, n = b.trail.length / 2; i < n - 1; i++) {
        const a = ((i + 1) / n) * 0.35 * fade;
        ctx.fillStyle = col + a + ")";
        ctx.beginPath();
        ctx.arc(b.trail[i * 2], b.trail[i * 2 + 1], 0.6 + (i / n) * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      // body + flickering wings
      const head = Math.atan2(b.vy, b.vx);
      ctx.save();
      ctx.translate(b.x, b.y); ctx.rotate(head);
      ctx.fillStyle = col + 0.9 * fade + ")";
      ctx.beginPath(); ctx.ellipse(0, 0, 2.6, 1.1, 0, 0, Math.PI * 2); ctx.fill();
      const flap = Math.sin(t * 60 + b.seed) * 0.5 + 0.5;
      ctx.strokeStyle = col + (0.25 + 0.35 * flap) * fade + ")";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-0.5, 0); ctx.lineTo(-2.5, -2.5 - flap * 1.5);
      ctx.moveTo(-0.5, 0); ctx.lineTo(-2.5, 2.5 + flap * 1.5);
      ctx.stroke();
      ctx.restore();
    }
    // keep animating while moving, settling, or for a few seconds of hovering; then rest
    if (active || idle < 4000) raf = requestAnimationFrame(frame);
    else { raf = 0; ctx.clearRect(0, 0, W, H); }
  }

  function wake() { if (!raf) { prev = performance.now(); raf = requestAnimationFrame(frame); } }
  addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const now = performance.now();
    if (!overHero(e.target)) {
      // left the landing section: let the swarm fade out where it is
      if (inside) { inside = false; lastMove = now; wake(); }
      return;
    }
    if (!inside) bugs.forEach((b) => { b.x = e.clientX; b.y = e.clientY; b.vx = b.vy = 0; b.trail.length = 0; });
    mx = e.clientX; my = e.clientY; inside = true; lastMove = now;
    wake();
  }, { passive: true });
  // scrolling the simulator over a resting cursor also counts as leaving the hero
  addEventListener("scroll", () => {
    if (!inside) return;
    if (!overHero(document.elementFromPoint(mx, my))) { inside = false; lastMove = performance.now(); wake(); }
  }, { passive: true });
  document.addEventListener("mouseleave", () => { inside = false; lastMove = performance.now(); wake(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden && raf) { cancelAnimationFrame(raf); raf = 0; } });
})();
