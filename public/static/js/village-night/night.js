// Night village: realistic moonlit scene for the simulation output (default style).
// Same contract as the classic village: setData(d), setDay(day), resize(), dispose(),
// plus playIntro(nets) for the cinematic macro intro on the first Play.
//
// Rendering: ACES filmic tone mapping, PBR materials with a night HDRI (CC0), soft moon shadows,
// a few real lamp/fire lights (others are emissive + halos), and post-processing:
// GTAO (High only), bloom on lamps, depth of field in the intro, vignette and film grain.

import * as THREE from "three";
import { OrbitControls } from "../../vendor/three/addons/controls/OrbitControls.js";
import { EffectComposer } from "../../vendor/three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "../../vendor/three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "../../vendor/three/addons/postprocessing/UnrealBloomPass.js";
import { BokehPass } from "../../vendor/three/addons/postprocessing/BokehPass.js";
import { GTAOPass } from "../../vendor/three/addons/postprocessing/GTAOPass.js";
import { ShaderPass } from "../../vendor/three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "../../vendor/three/addons/postprocessing/OutputPass.js";
import { loadAll } from "./assets.js";
import { buildWorld, CAMERA_AZ } from "./world.js";
import { buildPeople } from "./people.js";
import { createNightSwarm } from "./swarm.js";
import { createIntro } from "./intro.js";
import { stateAt, roundParts, seasonAt, fmt } from "../common/format.js";
import { reducedMotion } from "../common/motion.js";

const gsap = window.gsap;
const GrainVignette = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVig: { value: 0.28 }, uGrain: { value: 0.035 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uVig, uGrain; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + uTime*7.0) * 43758.5453); }
    void main(){ vec4 c = texture2D(tDiffuse, vUv);
      float v = smoothstep(0.85, 0.25, length(vUv - 0.5) * 1.25);
      c.rgb *= mix(1.0 - uVig, 1.0, v);
      c.rgb += (h(vUv * 800.0) - 0.5) * uGrain;
      gl_FragColor = c; }`,
};

export function createNightVillage(container, { onReady } = {}) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" }); }
  catch (err) { console.warn("WebGL not available", err); return null; }
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.55;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // shadows are refreshed every few frames in the loop
  container.prepend(renderer.domElement);
  renderer.domElement.setAttribute("role", "img");
  renderer.domElement.setAttribute("aria-label", "Night village: villagers and mosquitoes following the simulation");

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2("#131d33", 0.011);
  const camera = new THREE.PerspectiveCamera(42, 2, 0.1, 600);
  const overview = {
    pos: new THREE.Vector3(Math.sin(CAMERA_AZ) * 44, 21, Math.cos(CAMERA_AZ) * 44),
    target: new THREE.Vector3(0, 1.2, 0),
  };
  camera.position.copy(overview.pos);
  const controls = new OrbitControls(camera, renderer.domElement);
  // drag = turn, right-drag / shift+drag / two fingers = move across the ground, wheel = zoom.
  // The point looked at stays within PAN_LIMIT metres of the village centre (see clampView).
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.06, autoRotate: !reducedMotion(), autoRotateSpeed: 0.25,
    minDistance: 8, maxDistance: 60, maxPolarAngle: 1.36, minPolarAngle: 0.2,
    enablePan: true, screenSpacePanning: false, panSpeed: 0.8, zoomSpeed: 0.9 });
  const PAN_LIMIT = 24;
  const tmpV = new THREE.Vector3();
  /** Keep the view near the village: clamp the target, carrying the camera along with it. */
  function clampView() {
    const t = controls.target;
    tmpV.copy(t);
    const d = Math.hypot(t.x, t.z);
    if (d > PAN_LIMIT) { t.x *= PAN_LIMIT / d; t.z *= PAN_LIMIT / d; }
    t.y = Math.min(4, Math.max(0.5, t.y));
    camera.position.add(tmpV.subVectors(t, tmpV)); // move the camera by the same correction
  }
  controls.addEventListener("change", clampView);
  /** Zoom buttons (handy on trackpads): move towards / away from the target within the limits. */
  function zoomBy(f) {
    const off = tmpV.subVectors(camera.position, controls.target);
    const len = Math.min(controls.maxDistance, Math.max(controls.minDistance, off.length() * f));
    off.setLength(len);
    const goal = controls.target.clone().add(off);
    controls.autoRotate = false;
    if (gsap && !reducedMotion()) gsap.to(camera.position, { x: goal.x, y: goal.y, z: goal.z, duration: 0.45, ease: "power2.out" });
    else camera.position.copy(goal);
  }
  controls.target.copy(overview.target);
  let resumeSpin = 0;
  controls.addEventListener("start", () => { controls.autoRotate = false; clearTimeout(resumeSpin); });
  controls.addEventListener("end", () => { clearTimeout(resumeSpin); resumeSpin = setTimeout(() => { if (!card.hidden) return; controls.autoRotate = !reducedMotion(); }, 9000); });

  // lights: cool moon key light, faint sky fill; lamps and fire added after the world loads
  const moon = new THREE.DirectionalLight("#c3d2ff", 2.3);
  moon.position.set(26, 44, 34); // on the camera's side so faces the viewer sees are moonlit
  moon.castShadow = true;
  Object.assign(moon.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 5, far: 140 });
  moon.shadow.bias = -0.0004; moon.shadow.normalBias = 0.03;
  scene.add(moon, moon.target);
  scene.add(new THREE.HemisphereLight("#7d90c4", "#3a2c1e", 1.6));

  // ---------- overlays ----------
  const loader = el("div", "night-loading", `<div class="nl-box"><p class="nl-k">Developing the photograph</p><div class="nl-bar"><i></i></div><p class="nl-p">0%</p></div>`);
  const hud = el("div", "night-hud", "");
  const tools = el("div", "night-tools", `<span>Quality</span><button data-q="auto" aria-pressed="true">Auto</button><button data-q="low">Low</button><button data-q="high">High</button>`);
  const nav = el("div", "night-nav", `<button type="button" data-z="in" aria-label="Zoom in">+</button><button type="button" data-z="out" aria-label="Zoom out">−</button><button type="button" data-z="home" aria-label="Back to the whole village" title="Whole village">⌂</button>`);
  const navHint = el("div", "stage-hint night-hint", "Drag to turn · right-drag to move · scroll or +/− to zoom");
  const card = el("div", "hut-card", "");
  const legend = el("div", "stage-legend night-legend", `
    <span><i class="lg-h"></i>Healthy · blue circle</span><span><i class="lg-s"></i>Sick · red circle, on a mat</span>
    <span><i class="lg-i"></i>Immune · gold circle</span><span class="lg-r-wrap" hidden><i class="lg-r"></i>May fall sick again · plum circle</span>
    <span><i class="lg-m"></i>Mosquito</span><span><i class="lg-mi"></i>Carrying malaria</span>`);
  const badge = el("div", "stage-badge", "");
  card.hidden = true;
  container.append(loader, hud, tools, nav, navHint, card, legend, badge);
  // The mouse wheel over the 3D view zooms the camera instead of scrolling the page:
  // tell the smooth-scroll library (Lenis) to leave wheel/touch events here alone, and stop
  // the browser's own scroll too (OrbitControls handles the zoom).
  container.setAttribute("data-lenis-prevent", "");
  const stopScroll = (e) => e.preventDefault();
  container.addEventListener("wheel", stopScroll, { passive: false });
  nav.addEventListener("click", (e) => {
    const z = e.target.closest("button")?.dataset.z;
    if (z === "in") zoomBy(0.75);
    else if (z === "out") zoomBy(1 / 0.75);
    else if (z === "home") { card.hidden = true; flyTo(overview.pos, overview.target); controls.autoRotate = !reducedMotion(); }
  });
  renderer.domElement.addEventListener("pointerdown", () => navHint.classList.add("gone"), { once: true });
  function el(tag, cls, html) { const n = document.createElement(tag); n.className = cls; n.innerHTML = html; return n; }

  // ---------- quality ----------
  // "auto" starts on High and drops to Low if the frame rate stays poor. The choice is saved in
  // localStorage, and ?quality=low|high in the URL overrides it (handy for testing).
  let qMode = "auto", quality = "high";
  try { qMode = localStorage.getItem("malaria.quality") || "auto"; } catch (_) { /* storage blocked */ }
  const qUrl = new URLSearchParams(location.search).get("quality");
  if (qUrl === "low" || qUrl === "high" || qUrl === "auto") qMode = qUrl;
  quality = qMode === "low" ? "low" : "high";
  tools.querySelectorAll("button").forEach((b) => {
    b.setAttribute("aria-pressed", b.dataset.q === qMode ? "true" : "false");
    b.addEventListener("click", () => {
      qMode = b.dataset.q;
      try { localStorage.setItem("malaria.quality", qMode); } catch (_) { /* ignore */ }
      tools.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
      applyQuality(qMode === "low" ? "low" : "high");
    });
  });

  // ---------- post-processing ----------
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const gtao = new GTAOPass(scene, camera, 1, 1);
  gtao.output = GTAOPass.OUTPUT.Default;
  // GTAO draws every object into its depth/normal prepass with an override material, which turns
  // see-through things (glow sprites, nets, fog, specks) into dark quads. Hide them for that pass;
  // the beauty image they belong to was already rendered by the RenderPass.
  const gtaoRender = gtao.render.bind(gtao);
  gtao.render = (...args) => {
    const hidden = [];
    scene.traverse((o) => {
      if (!o.visible) return;
      const m = o.material;
      if (o.isSprite || o.isPoints || o.isLine || o.isLineSegments || (m && (m.transparent || m.alphaTest > 0 || m.isShaderMaterial))) { o.visible = false; hidden.push(o); }
    });
    gtaoRender(...args);
    hidden.forEach((o) => { o.visible = true; });
  };
  composer.addPass(gtao);
  const bokeh = new BokehPass(scene, camera, { focus: 0.1, aperture: 0.02, maxblur: 0.012 });
  bokeh.enabled = false;
  composer.addPass(bokeh);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.85, 0.55, 0.92);
  composer.addPass(bloom);
  const grain = new ShaderPass(GrainVignette);
  composer.addPass(grain);
  composer.addPass(new OutputPass());

  const pointLights = [];
  function applyQuality(q) {
    quality = q;
    const pr = q === "low" ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(pr); composer.setPixelRatio(pr);
    gtao.enabled = q === "high";
    const size = q === "low" ? 1024 : 2048;
    if (moon.shadow.mapSize.x !== size) { moon.shadow.mapSize.set(size, size); if (moon.shadow.map) { moon.shadow.map.dispose(); moon.shadow.map = null; } }
    // dim (never remove) extra lights on Low: removing lights would recompile every material
    pointLights.forEach((l, i) => { l.userData.on = q === "high" || i === 0 ? 1 : 0; });
    renderer.shadowMap.needsUpdate = true;
    resize();
  }

  // ---------- sizing ----------
  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); composer.setSize(w, h);
    gtao.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    if (swarm) { swarm.uniforms.uPixelRatio.value = renderer.getPixelRatio(); swarm.uniforms.uScale.value = Math.max(1, h / 480); }
  }
  const ro = new ResizeObserver(resize); ro.observe(container);

  // ---------- load and build ----------
  let world = null, people = null, swarm = null, intro = null, data = null, pendingDay = null, ready = false;
  loadAll(renderer, (p) => { loader.querySelector("i").style.width = Math.round(p * 100) + "%"; loader.querySelector(".nl-p").textContent = Math.round(p * 100) + "%"; })
    .then((A) => {
      A.hdr.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromEquirectangular(A.hdr).texture;
      scene.background = A.hdr; scene.backgroundIntensity = 0.85; scene.backgroundBlurriness = 0.015;
      world = buildWorld(scene, A, { quality });
      // real lights: the fire plus the lamps nearest the plaza (others are emissive + halos)
      world.lamps.slice(0, 4).forEach((l, i) => {
        const pl = new THREE.PointLight(i === 0 ? "#ff8f3a" : "#ffb062", i === 0 ? 14 : 7, i === 0 ? 16 : 12, 2);
        pl.position.copy(l.pos).add(new THREE.Vector3(0, i === 0 ? 0.3 : 0, 0));
        scene.add(pl); pointLights.push(pl);
      });
      people = buildPeople(scene, A, world, { count: quality === "low" ? 30 : 60 });
      swarm = createNightSwarm(world, 3000);
      scene.add(swarm.object);
      intro = createIntro({ scene, camera, world, A, controls, overview, stage: container,
        setDOF: (on, focus, aperture) => { bokeh.enabled = on; if (on) { bokeh.uniforms.focus.value = focus; bokeh.uniforms.aperture.value = aperture; } },
        setNear: (n) => { if (camera.near !== n) { camera.near = n; camera.updateProjectionMatrix(); } } });
      applyQuality(quality);
      // Pre-compile every shader now, behind the loading screen (including the intro's
      // mosquito, net and depth-of-field pass), so pressing Play starts without a freeze.
      loader.querySelector(".nl-k").textContent = "Preparing the scene";
      const warm = async () => {
        intro.prepare(true);
        try { if (renderer.compileAsync) await renderer.compileAsync(scene, camera); else renderer.compile(scene, camera); } catch (_) { /* compile on first use instead */ }
        renderer.shadowMap.needsUpdate = true;
        bokeh.enabled = true; composer.render(0.016); bokeh.enabled = false;
        composer.render(0.016);
        intro.prepare(false);
      };
      return warm().then(() => {
        ready = true;
        loader.classList.add("done"); setTimeout(() => loader.remove(), 700);
        if (data) { setData(data); if (pendingDay !== null) setDay(pendingDay); }
        if (onReady) onReady();
      });
    })
    .catch((err) => { console.error(err); loader.querySelector(".nl-k").textContent = "Could not load the night village. Try the Classic style."; });

  // ---------- data binding ----------
  let lastWhole = -1;
  function setData(d) {
    data = d;
    if (!d) { hud.innerHTML = ""; badge.innerHTML = ""; if (ready) { swarm.set(0, 0); people.assign({ H: 1, S: 0, I: 0, R: 0 }); } return; }
    legend.querySelector(".lg-r-wrap").hidden = !d.params.relapse;
    if (!ready) return;
    world.setNets(d.params.net_coverage, d.params.net_type);
    lastWhole = -1;
  }
  function setDay(day) {
    if (!data) return;
    if (!ready) { pendingDay = day; return; }
    const st = stateAt(data.series, day), p = data.params;
    const rel = p.relapse ? st.R : 0;
    people.assign({ H: st.H, S: st.S, I: st.I, R: rel });
    const dots = Math.min(swarm.max, Math.round(st.M));
    swarm.set(dots, st.M > 0 ? Math.round((dots * st.Im) / st.M) : 0);
    const wet = p.seasonal ? (1 + Math.cos((2 * Math.PI * day) / 365 + 1)) / 2 : 0.3;
    world.setSeason(wet, p.seasonal);
    const whole = Math.round(day);
    if (whole !== lastWhole) {
      lastWhole = whole;
      const [h, s, i, r] = roundParts([st.H, st.S, st.I, rel]);
      const per = st.N / people.figures.length;
      hud.innerHTML =
        `<b class="h">${fmt(h, 0)}</b> healthy · <b class="s">${fmt(s, 0)}</b> sick · <b class="i">${fmt(i, 0)}</b> immune` +
        (p.relapse ? ` · <b class="r">${fmt(r, 0)}</b> may relapse` : "") +
        `<br><span>Counts are exact · ${people.figures.length} figures shown, each ≈ ${fmt(per, 0)} people · ${fmt(Math.round(st.Im), 0)} of ${fmt(Math.round(st.M), 0)} mosquitoes carry malaria` +
        (st.M > swarm.max ? ` · each speck ≈ ${fmt(st.M / swarm.max, 0)} mosquitoes` : "") +
        (p.net_coverage > 0 ? ` · nets $${fmt(data.net_cost, 0)}` : "") + "</span>";
      badge.innerHTML = `<b>Day ${whole.toLocaleString()}</b>${p.seasonal ? `<span>${seasonAt(day)}</span>` : ""}`;
    }
  }

  // ---------- click a hut: fly there, show a small card ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let down = null;
  renderer.domElement.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY }; });
  renderer.domElement.addEventListener("pointerup", (e) => {
    if (!down || !ready || (intro && intro.running)) return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(world.pickables, false)[0];
    if (!hit) return;
    const h = hit.object === world.wallsMesh ? world.plainHuts[hit.instanceId] : world.intro;
    if (h) focusHut(h);
  });
  function flyTo(pos, target, dur = 1.6) {
    if (!gsap || reducedMotion()) { camera.position.copy(pos); controls.target.copy(target); return; }
    gsap.to(camera.position, { x: pos.x, y: pos.y, z: pos.z, duration: dur, ease: "power2.inOut" });
    gsap.to(controls.target, { x: target.x, y: target.y, z: target.z, duration: dur, ease: "power2.inOut" });
  }
  function focusHut(h) {
    controls.autoRotate = false;
    const out = new THREE.Vector3(h.x, 0, h.z).normalize();
    flyTo(new THREE.Vector3(h.x + out.x * 9 + 3, 5.5, h.z + out.z * 9 + 3), new THREE.Vector3(h.x, 1.6, h.z));
    const homeOf = people.figures.filter((f) => f.home === h);
    const per = data ? stateAt(data.series, lastWhole).N / people.figures.length : 0;
    const sick = homeOf.filter((f) => f.state === "S").length;
    const idx = h.intro ? "the lantern hut" : `Hut ${world.plainHuts.indexOf(h) + 1}`;
    card.innerHTML = `<p class="hc-k">${idx}</p>
      <p>${homeOf.length ? `${homeOf.length} figure${homeOf.length > 1 ? "s" : ""} live here (≈ ${fmt(homeOf.length * per, 0)} people)` : "A family home"}.</p>
      <p>${sick ? `<b class="red">${sick} sick</b> right now.` : "No one here is sick right now."}</p>
      <p>Bed net: <b>${h.hasNet ? (data && data.params.net_type === "treated" ? "yes, treated" : "yes, plain") : "none"}</b>.</p>
      <button type="button" class="hc-back">← Back to the village</button>`;
    card.hidden = false;
    card.querySelector(".hc-back").addEventListener("click", () => { card.hidden = true; flyTo(overview.pos, overview.target); controls.autoRotate = !reducedMotion(); });
  }

  // ---------- render loop ----------
  let raf = 0, prev = performance.now(), visible = true, slow = 0, frames = 0, frameNo = 0;
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }); io.observe(container);
  function loop(now) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    if (!ready || ((!visible || document.hidden) && !(intro && intro.running))) return;
    const t = now / 1000;
    world.update(t, dt);
    people.update(dt, t);
    swarm.uniforms.uTime.value = t;
    pointLights.forEach((l, i) => { l.intensity = (l.userData.on ?? 1) * (i === 0 ? 16 : 9) * (0.9 + Math.sin(t * (i ? 7 : 11) + i) * 0.05 + Math.sin(t * 17.3 + i * 3) * 0.04); });
    grain.uniforms.uTime.value = t;
    const inIntro = !!(intro && intro.running);
    if (!inIntro) controls.update();
    // shadows: refresh every 2nd frame (every 3rd during the intro) instead of every frame
    frameNo++;
    if (frameNo % (inIntro ? 3 : 2) === 0) renderer.shadowMap.needsUpdate = true;
    // ambient occlusion pauses during the intro (the camera is inside a dark hut anyway)
    const ao = gtao.enabled;
    if (inIntro) gtao.enabled = false;
    composer.render(dt);
    gtao.enabled = ao;
    // automatic quality: drop to Low if frames stay slow (never mid-intro: it would cause a hitch)
    if (!inIntro && qMode === "auto" && quality === "high" && ++frames > 90) { if (dt > 0.034) slow++; else slow = Math.max(0, slow - 1); if (slow > 75) applyQuality("low"); }
  }
  raf = requestAnimationFrame(loop);

  function dispose() {
    cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); controls.dispose();
    container.removeAttribute("data-lenis-prevent"); container.removeEventListener("wheel", stopScroll);
    if (intro && intro.running) intro.skip();
    renderer.dispose(); renderer.forceContextLoss();
    [renderer.domElement, loader, hud, tools, nav, navHint, card, legend, badge].forEach((n) => n.remove());
    container.querySelectorAll(".intro-veil").forEach((n) => n.remove());
  }

  return {
    setData, setDay, resize, dispose,
    hasIntro: true,
    playIntro: (nets) => (ready && intro && !reducedMotion() ? intro.play({ nets }) : Promise.resolve()),
  };
}
