// "Classic" style of the 3D village (Style menu): a light, low-poly dusk scene whose villagers
// and mosquitoes follow the simulated time series day by day. It needs no downloaded assets,
// so it is also the quick option for slow computers. The default style is ../village-night/.
//
// Both styles share the same contract, used by sim/main.js:
//   setData(result) / setDay(day) / resize() / dispose()
//
// Mapping to the model:
//   villagers   1 figure = 1 person; visible = round(N(t)); states from H,S,I,R rounded by
//               largest remainder. Agents keep fixed bands [immune | remission | sick | healthy]
//               by index, so they change state steadily (sick -> immune, healthy -> sick).
//               Healthy: upright blue. Sick: red, lying down, pulsing ring. Immune: gold, halo.
//               Remission: purple, purple halo.
//   mosquitoes  1 dot = 1 mosquito (scaled if more than MAX_MOSQ); first round(Im) dots infected.
//   bed nets    first ceil(coverage * huts) huts get a net dome (treated = blue shimmer).
//   seasons     sky/ground/rain follow cos(2*pi*t/365 + phase), the model's own phase.

import * as THREE from "three";
import { createSky } from "./sky.js";
import { createSwarm, createRain, rng } from "./swarm.js";
import { stateAt, roundParts, seasonAt, fmt } from "../common/format.js";
import { reducedMotion } from "../common/motion.js";

const MAX_PEOPLE = 720;
const MAX_MOSQ = 3000;
const HUTS = 100;
const RADIUS = 19;

// Same group colours as the page (read from the CSS tokens), lifted a little so they stay
// readable at dusk. Figures use an unlit material so the colour is exactly the legend's.
const css = getComputedStyle(document.body);
const tok = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
const lift = (hex, k) => new THREE.Color(hex).lerp(new THREE.Color("#ffffff"), k);
const COL = {
  H: lift(tok("--c-h", "#56b4e9"), 0.22), S: lift(tok("--c-s", "#ff5a4e"), 0.12),
  I: lift(tok("--c-i", "#f0b429"), 0.25), R: lift(tok("--c-r", "#cc79a7"), 0.22),
};
const GROUND_DRY = new THREE.Color("#3a3524"), GROUND_WET = new THREE.Color("#22402a");
const FOG_DRY = new THREE.Color("#5b3f4a"), FOG_WET = new THREE.Color("#334751");

function layoutHuts(rand) {
  const huts = [];
  let tries = 0;
  while (huts.length < HUTS && tries++ < 20000) {
    const r = 4.2 + Math.sqrt(rand()) * (RADIUS - 5.2), a = rand() * Math.PI * 2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (huts.every((h) => (h.x - x) ** 2 + (h.z - z) ** 2 > 2.75 ** 2)) {
      huts.push({ x, z, rot: Math.atan2(-x, -z) + (rand() - 0.5) * 0.8, s: 0.68 + rand() * 0.24 });
    }
  }
  return huts;
}

export function createVillage(container, { onReady } = {}) {
  // ---------- renderer ----------
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  } catch (err) {
    console.warn("WebGL not available, village hidden", err);
    return null;
  }
  let pixelRatio = Math.min(window.devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(pixelRatio);
  container.prepend(renderer.domElement);
  renderer.domElement.setAttribute("role", "img");
  renderer.domElement.setAttribute("aria-label", "3D village: villagers and mosquitoes following the simulation");

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 2, 0.5, 1000);
  scene.fog = new THREE.Fog(FOG_DRY.clone(), 34, 78);

  const sky = createSky();
  scene.add(sky.mesh);

  scene.add(new THREE.HemisphereLight("#8fa0d8", "#2a1d12", 1.1));
  const sun = new THREE.DirectionalLight("#ffb07a", 2.2);
  sun.position.set(-30, 9, -18);
  scene.add(sun);

  const rand = rng(2026);

  // ---------- ground ----------
  const groundMat = new THREE.MeshLambertMaterial({ color: GROUND_DRY.clone() });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(160, 64), groundMat);
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const clearing = new THREE.Mesh(new THREE.CircleGeometry(RADIUS + 1.5, 64),
    new THREE.MeshLambertMaterial({ color: "#5a4a33" }));
  clearing.rotation.x = -Math.PI / 2; clearing.position.y = 0.01;
  scene.add(clearing);

  // ---------- huts (walls, roofs, glowing doors) ----------
  const huts = layoutHuts(rand);
  const dummy = new THREE.Object3D();
  const walls = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1.08, 1.15, 9), new THREE.MeshLambertMaterial({ color: "#7a5438" }), huts.length);
  const roofs = new THREE.InstancedMesh(new THREE.ConeGeometry(1.42, 1.15, 9), new THREE.MeshLambertMaterial({ color: "#a07c45" }), huts.length);
  const doors = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.36, 0.6), new THREE.MeshBasicMaterial({ color: "#ffb35c" }), huts.length);
  huts.forEach((h, i) => {
    dummy.position.set(h.x, 0.575 * h.s, h.z); dummy.rotation.set(0, h.rot, 0); dummy.scale.setScalar(h.s);
    dummy.updateMatrix(); walls.setMatrixAt(i, dummy.matrix);
    dummy.position.y = 1.72 * h.s; dummy.updateMatrix(); roofs.setMatrixAt(i, dummy.matrix);
    const dx = Math.sin(h.rot) * 1.06 * h.s, dz = Math.cos(h.rot) * 1.06 * h.s;
    dummy.position.set(h.x + dx, 0.32 * h.s, h.z + dz); dummy.updateMatrix(); doors.setMatrixAt(i, dummy.matrix);
  });
  scene.add(walls, roofs, doors);

  // ---------- bed nets ----------
  const netMat = new THREE.MeshBasicMaterial({ color: "#7cc8f2", transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });
  const netGeo = new THREE.SphereGeometry(1.75, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  const nets = new THREE.InstancedMesh(netGeo, netMat, huts.length);
  const netWire = new THREE.InstancedMesh(netGeo, new THREE.MeshBasicMaterial({ color: "#cfe9fb", wireframe: true, transparent: true, opacity: 0.16, depthWrite: false }), huts.length);
  huts.forEach((h, i) => {
    dummy.position.set(h.x, 0, h.z); dummy.rotation.set(0, h.rot, 0); dummy.scale.set(h.s, h.s * 1.25, h.s);
    dummy.updateMatrix(); nets.setMatrixAt(i, dummy.matrix); netWire.setMatrixAt(i, dummy.matrix);
  });
  nets.count = netWire.count = 0;
  scene.add(nets, netWire);

  // ---------- trees around the edge ----------
  const TREES = 70;
  const trees = new THREE.InstancedMesh(new THREE.ConeGeometry(1.1, 3.6, 7), new THREE.MeshLambertMaterial({ color: "#2c4a2c" }), TREES);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.2, 1, 6), new THREE.MeshLambertMaterial({ color: "#3d2b1c" }), TREES);
  for (let i = 0; i < TREES; i++) {
    const a = rand() * Math.PI * 2, r = RADIUS + 2.5 + rand() * 9, s = 0.7 + rand() * 0.9;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    dummy.rotation.set(0, rand() * 6, 0); dummy.scale.set(s, s, s);
    dummy.position.set(x, 0.5 * s + 1.8 * s, z); dummy.updateMatrix(); trees.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x, 0.5 * s, z); dummy.updateMatrix(); trunks.setMatrixAt(i, dummy.matrix);
  }
  scene.add(trees, trunks);

  // ---------- campfire ----------
  const fire = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.9, 7), new THREE.MeshBasicMaterial({ color: "#ffa340" }));
  fire.position.set(0, 0.45, 0);
  const fireLight = new THREE.PointLight("#ff9a3c", 40, 22, 1.6);
  fireLight.position.set(0, 1.4, 0);
  scene.add(fire, fireLight);

  // ---------- villagers ----------
  const body = new THREE.CapsuleGeometry(0.17, 0.38, 3, 8);
  body.translate(0, 0.36, 0);
  const people = new THREE.InstancedMesh(body, new THREE.MeshBasicMaterial({ color: "#ffffff" }), MAX_PEOPLE);
  const halos = new THREE.InstancedMesh(new THREE.TorusGeometry(0.17, 0.035, 6, 18), new THREE.MeshBasicMaterial({ color: "#ffffff" }), MAX_PEOPLE);
  const ringMat = new THREE.MeshBasicMaterial({ color: COL.S, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });
  const rings = new THREE.InstancedMesh(new THREE.RingGeometry(0.34, 0.46, 24), ringMat, MAX_PEOPLE);
  // create the per-instance colour buffers before the first render so the shaders include them
  for (let i = 0; i < MAX_PEOPLE; i++) { people.setColorAt(i, COL.H); halos.setColorAt(i, COL.I); }
  people.count = halos.count = rings.count = 0;
  for (const m of [people, halos, rings]) m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(people, halos, rings);

  const agents = [];
  for (let i = 0; i < MAX_PEOPLE; i++) {
    const h = huts[Math.floor(rand() * huts.length)];
    const a = rand() * Math.PI * 2, r = 1.6 + rand() * 1.4;
    agents.push({
      x: h.x + Math.cos(a) * r, z: h.z + Math.sin(a) * r,
      phase: rand() * Math.PI * 2, speed: 0.25 + rand() * 0.45, wander: 0.35 + rand() * 0.6,
      lie: rand() * Math.PI * 2, state: "H",
    });
  }
  // shuffle once so the immune/sick bands are spread over the whole village
  for (let i = agents.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [agents[i], agents[j]] = [agents[j], agents[i]]; }

  // ---------- mosquitoes and rain ----------
  const swarm = createSwarm(MAX_MOSQ, RADIUS + 2);
  const rain = createRain(1600, RADIUS + 10);
  scene.add(swarm.object, rain.object);

  // ---------- overlays ----------
  const badge = document.createElement("div");
  badge.className = "stage-badge";
  badge.setAttribute("aria-hidden", "true");
  const legend = document.createElement("div");
  legend.className = "stage-legend";
  legend.setAttribute("aria-hidden", "true");
  legend.innerHTML = `
    <span><i class="lg-h"></i>Healthy</span>
    <span><i class="lg-s"></i>Sick · lying down, red ring</span>
    <span><i class="lg-i"></i>Immune · gold halo</span>
    <span class="lg-r-wrap" hidden><i class="lg-r"></i>May fall sick again</span>
    <span><i class="lg-m"></i>Mosquito</span>
    <span><i class="lg-mi"></i>Carrying malaria</span>
    <span class="lg-scale" hidden></span>`;
  const hint = document.createElement("div");
  hint.className = "stage-hint";
  hint.textContent = "Drag to turn the village";
  container.append(badge, legend, hint);

  // ---------- camera control (drag to orbit; vertical scroll still scrolls the page) ----------
  let az = 0.55, el = 0.34, dist = 40, drag = null, autoSpin = !reducedMotion();
  const canvas = renderer.domElement;
  canvas.style.touchAction = "pan-y";
  canvas.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, az, el }; canvas.setPointerCapture(e.pointerId); hint.classList.add("gone"); });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) return;
    az = drag.az - (e.clientX - drag.x) * 0.006;
    el = Math.max(0.16, Math.min(1.15, drag.el + (e.clientY - drag.y) * 0.004));
    autoSpin = false; requestRender();
  });
  const endDrag = () => { drag = null; };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  function placeCamera() {
    camera.position.set(Math.sin(az) * Math.cos(el) * dist, Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist);
    camera.lookAt(0, 2.2, 0);
  }

  // ---------- sizing ----------
  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    dist = w / h < 1.3 ? 52 : 40;
    camera.updateProjectionMatrix();
    swarm.uniforms.uPixelRatio.value = renderer.getPixelRatio();
    swarm.uniforms.uSize.value = Math.max(1, h / 420);
    requestRender();
  }
  const ro = new ResizeObserver(resize); ro.observe(container);

  // ---------- state from the simulation ----------
  let data = null, counts = null, wet = 0.3;

  function setData(d) {
    if (!d) { // no run yet: an empty, quiet village
      data = null; counts = null;
      people.count = halos.count = rings.count = 0;
      nets.count = netWire.count = 0;
      swarm.set(0, 0);
      badge.innerHTML = "";
      requestRender();
      return;
    }
    data = d;
    const p = d.params;
    const lit = p.net_coverage > 0 ? Math.ceil(p.net_coverage * huts.length) : 0;
    nets.count = netWire.count = lit;
    netMat.color.set(p.net_type === "treated" ? "#7cc8f2" : "#e8eef7");
    legend.querySelector(".lg-r-wrap").hidden = !p.relapse;
    counts = null;
  }

  function setDay(day) {
    if (!data) return;
    const st = stateAt(data.series, day);
    const p = data.params;
    // villagers
    const N = Math.min(MAX_PEOPLE, Math.round(st.N));
    const scale = st.N > MAX_PEOPLE ? MAX_PEOPLE / st.N : 1;
    const [nI, nR, nS] = roundParts([st.I * scale, (p.relapse ? st.R : 0) * scale, st.S * scale, st.H * scale]);
    const key = `${N}|${nI}|${nR}|${nS}`;
    if (key !== (counts && counts.key)) {
      counts = { key, N, nI, nR, nS };
      for (let i = 0; i < N; i++) {
        const s = i < nI ? "I" : i < nI + nR ? "R" : i < nI + nR + nS ? "S" : "H";
        agents[i].state = s;
        people.setColorAt(i, COL[s]);
      }
      people.count = N;
      if (people.instanceColor) people.instanceColor.needsUpdate = true;
      placeAgents(lastT);
    }
    // mosquitoes
    const dots = Math.min(MAX_MOSQ, Math.round(st.M));
    const k = st.M > 0 ? Math.round((dots * st.Im) / st.M) : 0;
    swarm.set(dots, k);
    const sc = legend.querySelector(".lg-scale");
    sc.hidden = st.M <= MAX_MOSQ;
    if (!sc.hidden) sc.textContent = `each dot ≈ ${fmt(st.M / MAX_MOSQ, 0)} mosquitoes`;
    // season
    wet = p.seasonal ? (1 + Math.cos((2 * Math.PI * day) / 365 + 1)) / 2 : 0.3;
    sky.uniforms.uWet.value = wet;
    groundMat.color.copy(GROUND_DRY).lerp(GROUND_WET, wet);
    scene.fog.color.copy(FOG_DRY).lerp(FOG_WET, wet);
    sky.uniforms.uFog.value.copy(scene.fog.color);
    rain.uniforms.uOpacity.value = p.seasonal ? Math.max(0, (wet - 0.6) / 0.4) * 0.28 : 0;
    badge.innerHTML = `<b>Day ${Math.round(day).toLocaleString()}</b>${p.seasonal ? `<span>${seasonAt(day)}</span>` : ""}`;
    requestRender();
  }

  // positions of villagers, halos and rings (gentle wandering; sick villagers lie still)
  let lastT = 0;
  function placeAgents(t) {
    if (!counts) return;
    let nh = 0, nr = 0;
    const moving = !reducedMotion();
    for (let i = 0; i < counts.N; i++) {
      const a = agents[i];
      let x = a.x, z = a.z;
      if (a.state !== "S" && moving) {
        const w = a.phase + t * a.speed;
        x += Math.cos(w) * a.wander; z += Math.sin(w * 1.3) * a.wander;
      }
      if (a.state === "S") {
        dummy.position.set(x, 0.17, z); dummy.rotation.set(Math.PI / 2, 0, a.lie); dummy.scale.setScalar(1);
        dummy.updateMatrix(); people.setMatrixAt(i, dummy.matrix);
        dummy.position.set(x, 0.03, z); dummy.rotation.set(-Math.PI / 2, 0, 0); dummy.updateMatrix();
        rings.setMatrixAt(nr++, dummy.matrix);
      } else {
        dummy.position.set(x, 0, z); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(1);
        dummy.updateMatrix(); people.setMatrixAt(i, dummy.matrix);
        if (a.state === "I" || a.state === "R") {
          dummy.position.set(x, 1.02, z); dummy.rotation.set(Math.PI / 2, 0, 0); dummy.updateMatrix();
          halos.setMatrixAt(nh, dummy.matrix); halos.setColorAt(nh, COL[a.state]); nh++;
        }
      }
    }
    halos.count = nh; rings.count = nr;
    people.instanceMatrix.needsUpdate = true;
    halos.instanceMatrix.needsUpdate = true;
    rings.instanceMatrix.needsUpdate = true;
    if (halos.instanceColor) halos.instanceColor.needsUpdate = true;
  }

  // ---------- render loop (paused off screen / hidden tab; adaptive pixel ratio) ----------
  let visible = true, dirty = true, frames = 0, slow = 0, prev = performance.now();
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) requestRender(); }); io.observe(container);
  function requestRender() { dirty = true; }

  let raf = 0, disposed = false;
  function loop(now) {
    if (disposed) return;
    raf = requestAnimationFrame(loop);
    const dt = now - prev; prev = now;
    if (!visible || document.hidden) return;
    const animate = !reducedMotion();
    if (!animate && !dirty) return;
    const t = now / 1000;
    if (animate) {
      if (autoSpin) az += dt * 0.00004;
      swarm.uniforms.uTime.value = t;
      rain.uniforms.uTime.value = t;
      sky.uniforms.uTime.value = t;
      ringMat.opacity = 0.45 + 0.4 * (0.5 + 0.5 * Math.sin(t * 3.2));
      netMat.opacity = data && data.params.net_type === "treated" ? 0.24 + 0.08 * Math.sin(t * 1.4) : 0.22;
      fireLight.intensity = 34 + 8 * Math.sin(t * 11) + 5 * Math.sin(t * 17.3);
      fire.scale.y = 1 + 0.12 * Math.sin(t * 9.1);
      lastT = t;
      placeAgents(t);
    }
    placeCamera();
    renderer.render(scene, camera);
    dirty = false;
    // adaptive quality: drop the pixel ratio if frames are consistently slow
    if (++frames > 30 && dt > 22) slow++; else if (slow > 0) slow--;
    if (slow > 60 && pixelRatio > 1) { pixelRatio = 1; renderer.setPixelRatio(1); resize(); slow = 0; }
  }
  resize();
  placeCamera();
  requestAnimationFrame(loop);
  if (onReady) onReady();

  function dispose() {
    disposed = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
    renderer.dispose(); renderer.forceContextLoss();
    [renderer.domElement, badge, legend, hint].forEach((n) => n.remove());
  }

  return { setData, setDay, resize, dispose, hasIntro: false };
}
