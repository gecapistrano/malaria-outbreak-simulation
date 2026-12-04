// The night village set: terrain, paths, pond, nipa huts on stilts, coconut palms, banana plants,
// props (Poly Haven, CC0), lamps, fog, puddles, rain and fireflies. Units are metres.
//
// Layout: plaza with a fire pit at the origin, a ring of huts around it, a pond (mosquito breeding
// site) to the west. The "intro hut" sits between the overview camera and the plaza and is built
// separately with a real interior and a back window, because the intro camera starts inside it.

import * as THREE from "three";
import { canvasTexture, glowTexture, rng } from "./assets.js";
import { createRain } from "../village-classic/swarm.js";

export const CAMERA_AZ = 0.75;                 // overview camera direction (radians from +z)
export const POND = { x: -24, z: 9, r: 6.5 };
const HUT_COUNT = 24;

const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(1, 1, 1), tmpP = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);
function compose(x, y, z, ry = 0, s = 1) { tmpQ.setFromAxisAngle(Y, ry); tmpS.set(s, s, s); return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), tmpQ, tmpS); }

/** Wind sway for vegetation: bends vertices by height, phase from the instance position. */
function addWind(material, uniforms, { height = 8, amount = 0.25, flutter = 0 } = {}) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uWind = uniforms.uWind;
    shader.vertexShader = "uniform float uTime; uniform float uWind;\n" + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 ip = vec3(instanceMatrix[3][0], 0.0, instanceMatrix[3][2]);
      #else
        vec3 ip = vec3(0.0);
      #endif
      float hh = clamp(position.y / ${height.toFixed(2)}, 0.0, 1.0);
      float ph = ip.x * 0.31 + ip.z * 0.17;
      float sway = (sin(uTime * 0.9 + ph) * 0.6 + sin(uTime * 1.7 + ph * 1.3) * 0.25) * uWind;
      transformed.x += sway * ${amount.toFixed(3)} * hh * hh;
      transformed.z += sway * ${amount.toFixed(3)} * 0.6 * hh * hh;
      ${flutter ? `transformed.y += sin(uTime * 6.0 + ph * 5.0 + position.x * 3.0) * ${flutter.toFixed(3)} * hh;` : ""}
    `);
  };
  material.customProgramCacheKey = () => "wind" + height + amount + flutter;
}

/** Thatched gable roof: two slopes and two gable triangles, ridge along x. */
function roofGeometry(w = 3.9, d = 3.9, h = 1.7) {
  const hw = w / 2, hd = d / 2;
  const P = [
    // left slope (z<0), right slope (z>0)
    [-hw, 0, -hd], [hw, 0, -hd], [hw, h, 0], [-hw, h, 0],
    [hw, 0, hd], [-hw, 0, hd], [-hw, h, 0], [hw, h, 0],
  ];
  const pos = [], uv = [], idx = [];
  const sl = Math.hypot(hd, h);
  P.forEach((p, i) => { pos.push(...p); const k = i % 4; uv.push(k === 0 || k === 3 ? 0 : w / 1.3, k < 2 ? 0 : sl / 1.3); });
  idx.push(0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6);
  // gables
  const base = pos.length / 3;
  pos.push(-hw, 0, -hd, -hw, 0, hd, -hw, h, 0, hw, 0, hd, hw, 0, -hd, hw, h, 0);
  uv.push(0, 0, d / 1.3, 0, d / 2.6, h / 1.3, 0, 0, d / 1.3, 0, d / 2.6, h / 1.3);
  idx.push(base, base + 1, base + 2, base + 3, base + 4, base + 5);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Coconut palm: curved tapering trunk + drooping feathered fronds (two geometries). */
function palmGeometries(r) {
  const H = 8.5;
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.5, 3, 0.1), new THREE.Vector3(1.4, 6, 0.3), new THREE.Vector3(2.2, H, 0.5)]);
  const trunk = new THREE.TubeGeometry(curve, 24, 0.2, 8, false);
  const p = trunk.attributes.position;
  for (let i = 0; i < p.count; i++) { // taper towards the crown
    const t = p.getY(i) / H, c = curve.getPoint(Math.min(1, Math.max(0, t)));
    const k = 1.25 - 0.5 * t;
    p.setX(i, c.x + (p.getX(i) - c.x) * k); p.setZ(i, c.z + (p.getZ(i) - c.z) * k);
  }
  trunk.computeVertexNormals();
  // fronds: bent, V-folded strips around the crown
  const top = curve.getPoint(1);
  const fronds = [];
  const N = 12;
  for (let f = 0; f < N; f++) {
    const len = 3.6 + r() * 1.2, seg = 12;
    const g = new THREE.PlaneGeometry(1.3, len, 2, seg);
    const q = g.attributes.position;
    for (let i = 0; i < q.count; i++) {
      const y = q.getY(i) + len / 2, t = y / len, x = q.getX(i);
      q.setXYZ(i, x * (0.4 + 0.6 * Math.sin(Math.PI * Math.min(1, t * 1.15))), -Math.abs(x) * 0.35, y);
      // droop: bend down along the frond
      const droop = t * t * (1.6 + r() * 0.2);
      q.setY(i, q.getY(i) + 0.6 * t - droop * 1.4);
    }
    g.computeVertexNormals();
    const tilt = -0.15 + r() * 0.3;
    g.applyMatrix4(new THREE.Matrix4().makeRotationX(tilt));
    g.applyMatrix4(new THREE.Matrix4().makeRotationY((f / N) * Math.PI * 2 + r() * 0.3));
    g.translate(top.x, top.y, top.z);
    fronds.push(g);
  }
  // a few coconuts under the crown (merged into the trunk so they use the opaque bark material)
  const nuts = [trunk];
  for (let c = 0; c < 4; c++) {
    const s = new THREE.SphereGeometry(0.17, 8, 6);
    const a = (c / 4) * Math.PI * 2;
    s.translate(top.x + Math.cos(a) * 0.25, top.y - 0.35, top.z + Math.sin(a) * 0.25);
    nuts.push(s);
  }
  return { trunk: mergeGeoms(nuts), fronds: mergeGeoms(fronds), height: H + 1 };
}

function bananaGeometries(r) {
  const stem = new THREE.CylinderGeometry(0.12, 0.18, 1.6, 7);
  stem.translate(0, 0.8, 0);
  const leaves = [];
  for (let k = 0; k < 7; k++) {
    const len = 1.8 + r() * 0.6, seg = 8;
    const g = new THREE.PlaneGeometry(0.6, len, 2, seg);
    const q = g.attributes.position;
    for (let i = 0; i < q.count; i++) {
      const t = (q.getY(i) + len / 2) / len, x = q.getX(i);
      q.setXYZ(i, x * Math.sin(Math.PI * Math.min(1, t * 1.05 + 0.08)), -Math.abs(x) * 0.15 - t * t * 0.9, t * len);
    }
    g.computeVertexNormals();
    g.applyMatrix4(new THREE.Matrix4().makeRotationX(-0.9 + r() * 0.4));
    g.applyMatrix4(new THREE.Matrix4().makeRotationY((k / 7) * Math.PI * 2 + r()));
    g.translate(0, 1.45 + r() * 0.3, 0);
    leaves.push(g);
  }
  return { stem, leaves: mergeGeoms(leaves) };
}

function mergeGeoms(list) {
  // minimal merge (position, normal, uv), enough for static vegetation
  const parts = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const total = parts.reduce((n, g) => n + g.attributes.position.count, 0);
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    o += g.attributes.position.count;
  }
  const m = new THREE.BufferGeometry();
  m.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  m.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  m.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return m;
}

function frondTexture() {
  return canvasTexture(256, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = "#3e5a25"; g.lineWidth = 5;
    g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w / 2, 0); g.stroke();
    for (let y = 8; y < h; y += 9) { // leaflets
      const L = (w / 2) * (0.55 + 0.45 * Math.sin((Math.PI * (h - y)) / h));
      g.strokeStyle = y % 2 ? "#456b2a" : "#3a5f24"; g.lineWidth = 5;
      g.beginPath(); g.moveTo(w / 2, y); g.quadraticCurveTo(w / 2 - L * 0.5, y - 6, w / 2 - L, y + 10); g.stroke();
      g.beginPath(); g.moveTo(w / 2, y); g.quadraticCurveTo(w / 2 + L * 0.5, y - 6, w / 2 + L, y + 10); g.stroke();
    }
  });
}
function bananaLeafTexture() {
  return canvasTexture(128, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, "#41692b"); grad.addColorStop(0.5, "#5a8a35"); grad.addColorStop(1, "#41692b");
    g.fillStyle = grad;
    g.beginPath(); g.ellipse(w / 2, h / 2, w / 2 - 2, h / 2 - 2, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#cfd88a"; g.lineWidth = 3; g.beginPath(); g.moveTo(w / 2, 4); g.lineTo(w / 2, h - 4); g.stroke();
    g.globalCompositeOperation = "destination-out"; // wind tears
    for (let k = 0; k < 9; k++) { const y = 40 + k * 50; g.fillRect(k % 2 ? w / 2 + 3 : 0, y, w / 2 - 3, 2); }
  });
}
function grassTexture() {
  return canvasTexture(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let k = 0; k < 26; k++) {
      const x = 10 + Math.random() * (w - 20), lean = (Math.random() - 0.5) * 30;
      g.strokeStyle = `hsl(${85 + Math.random() * 25}, 40%, ${18 + Math.random() * 14}%)`; g.lineWidth = 2 + Math.random() * 2;
      g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + lean * 0.3, h * 0.5, x + lean, h * (0.1 + Math.random() * 0.4)); g.stroke();
    }
  });
}
function netTexture() {
  return canvasTexture(64, 64, (g, w) => {
    g.clearRect(0, 0, w, w);
    g.strokeStyle = "rgba(255,255,255,.95)"; g.lineWidth = 1.4;
    for (let k = 0; k <= w; k += 8) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, w); g.stroke(); g.beginPath(); g.moveTo(0, k); g.lineTo(w, k); g.stroke(); }
  }, { repeat: true });
}
function matTexture() {
  return canvasTexture(128, 256, (g, w, h) => { // woven banig mat
    g.fillStyle = "#b08a52"; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) {
      g.fillStyle = (x + y) % 16 ? "rgba(90,60,25,.35)" : "rgba(255,230,170,.18)"; g.fillRect(x, y, 8, 8);
    }
    g.strokeStyle = "#7d2f22"; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12);
  });
}

export function buildWorld(scene, A, { quality }) {
  const r = rng(2026);
  const uniforms = { uTime: { value: 0 }, uWind: { value: 1 } };
  const group = new THREE.Group();
  scene.add(group);
  const envInt = 0.75;
  const std = (opts) => new THREE.MeshStandardMaterial({ envMapIntensity: envInt, ...opts });
  const pbr = (id, repeat, extra = {}) => {
    const t = A.tex[id];
    const clone = (tx) => { const c = tx.clone(); c.repeat.set(repeat[0], repeat[1]); c.needsUpdate = true; return c; };
    return std({ map: clone(t.map), normalMap: clone(t.normalMap), roughnessMap: clone(t.roughnessMap), ...extra });
  };

  // ---------------- ground, plaza, paths ----------------
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), pbr("brown_mud_leaves_01", [70, 70], { color: "#4f4836" }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; group.add(ground);
  const dirtMat = pbr("dirt", [6, 6], { color: "#6e6150", polygonOffset: true, polygonOffsetFactor: -2 });
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(9.5, 48), dirtMat);
  plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.01; plaza.receiveShadow = true; group.add(plaza);

  // ---------------- hut placement ----------------
  const huts = [];
  const introPos = { x: Math.sin(CAMERA_AZ) * 22, z: Math.cos(CAMERA_AZ) * 22 };
  const clearOf = (x, z, d) => huts.every((h) => (h.x - x) ** 2 + (h.z - z) ** 2 > d * d) && (introPos.x - x) ** 2 + (introPos.z - z) ** 2 > d * d;
  let tries = 0;
  while (huts.length < HUT_COUNT && tries++ < 5000) {
    const rad = 15 + r() * 14, a = r() * Math.PI * 2;
    const x = Math.sin(a) * rad, z = Math.cos(a) * rad;
    if ((x - POND.x) ** 2 + (z - POND.z) ** 2 < (POND.r + 5) ** 2) continue;
    if (!clearOf(x, z, 7.2)) continue;
    huts.push({ x, z, rot: Math.atan2(x, z), lit: r() < 0.65 });
  }
  const intro = { x: introPos.x, z: introPos.z, rot: Math.atan2(introPos.x, introPos.z), lit: true, intro: true };
  huts.push(intro);
  for (const h of huts) {
    h.m = compose(h.x, 0, h.z, h.rot);
    const at = (lx, ly, lz) => new THREE.Vector3(lx, ly, lz).applyMatrix4(h.m);
    h.door = at(0, 0, -3.2);
    h.mat = at(-1.1, 0.02, -2.7);
    h.local = at;
  }

  // paths: plaza edge -> hut steps, plaza -> pond, plaza -> well
  const pathGeo = [];
  const addPath = (x0, z0, x1, z1, w = 1.25) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const g = new THREE.PlaneGeometry(w, len, 1, Math.max(1, Math.round(len / 2)));
    const q = g.attributes.position;
    for (let i = 0; i < q.count; i++) q.setX(i, q.getX(i) + Math.sin(q.getY(i) * 0.35) * 0.25); // gentle wiggle
    g.rotateX(-Math.PI / 2);
    g.rotateY(Math.atan2(x1 - x0, z1 - z0));
    g.translate((x0 + x1) / 2, 0.015, (z0 + z1) / 2);
    pathGeo.push(g);
  };
  for (const h of huts) {
    const d = Math.hypot(h.door.x, h.door.z), ex = (h.door.x / d) * 9, ez = (h.door.z / d) * 9;
    addPath(ex, ez, h.door.x, h.door.z);
  }
  addPath(-8, 4, POND.x + POND.r * 0.9, POND.z - 1.5, 1.4);
  const paths = new THREE.Mesh(mergeGeoms(pathGeo), dirtMat);
  paths.receiveShadow = true; group.add(paths);

  // ---------------- huts (instanced) ----------------
  const plain = huts.filter((h) => !h.intro);
  const inst = (geo, mat, list, locals, { cast = true, receive = true } = {}) => {
    const n = list.length * locals.length;
    const m = new THREE.InstancedMesh(geo, mat, n);
    let k = 0;
    for (const h of list) for (const L of locals) m.setMatrixAt(k++, tmpM.multiplyMatrices(h.m, L));
    m.castShadow = cast; m.receiveShadow = receive;
    group.add(m);
    return m;
  };
  const wallMat = pbr("bamboo_wall_02", [2.2, 1.4], { color: "#c9b48c" });
  const roofMat = pbr("thatch_roof_angled", [1, 1], { color: "#b59b72" });
  const plankMat = pbr("weathered_planks", [2, 2], { color: "#8d7458" });
  const stiltMat = std({ color: "#4b3a28", roughness: 0.9 });
  const doorMat = std({ color: "#120d09", roughness: 1 });
  const winLitMat = new THREE.MeshStandardMaterial({ color: "#2a1a0a", emissive: "#ffb565", emissiveIntensity: 2.6 });
  const winDarkMat = std({ color: "#0d0b09", roughness: 1 });
  const stilts = [[-1.35, -1.35], [1.35, -1.35], [-1.35, 1.35], [1.35, 1.35]].map(([x, z]) => compose(x, 0.5, z));
  inst(new THREE.CylinderGeometry(0.09, 0.11, 1, 6), stiltMat, plain, stilts);
  inst(new THREE.BoxGeometry(3.4, 0.14, 3.4), plankMat, plain, [compose(0, 0.97, 0)]);
  const walls = inst(new THREE.BoxGeometry(3, 2, 3), wallMat, plain, [compose(0, 2.04, 0)]);
  inst(roofGeometry(), roofMat, plain, [compose(0, 3.02, 0)]);
  inst(new THREE.PlaneGeometry(0.8, 1.55), doorMat, plain, [compose(0, 1.83, -1.505, Math.PI)], { cast: false });
  inst(new THREE.BoxGeometry(0.8, 0.07, 0.34), plankMat, plain, [compose(0, 0.68, -1.85), compose(0, 0.36, -2.15), compose(0, 0.06, -2.45)]);
  const winGeo = new THREE.PlaneGeometry(0.7, 0.55);
  const winLocal = [compose(0.9, 2.3, -1.506, Math.PI), compose(1.506, 2.3, 0.4, Math.PI / 2)];
  inst(winGeo, winLitMat, plain.filter((h) => h.lit), winLocal, { cast: false, receive: false });
  inst(winGeo, winDarkMat, plain.filter((h) => !h.lit), winLocal, { cast: false });

  // ---------------- the intro hut: real interior with a back window ----------------
  const introGroup = new THREE.Group();
  introGroup.applyMatrix4(intro.m);
  group.add(introGroup);
  const dWall = wallMat.clone(); dWall.side = THREE.DoubleSide;
  const dRoof = roofMat.clone(); dRoof.side = THREE.DoubleSide;
  const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; introGroup.add(m); return m; };
  stilts.forEach((L) => { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1, 6), stiltMat); s.applyMatrix4(L); s.castShadow = true; introGroup.add(s); });
  box(3.4, 0.14, 3.4, plankMat, 0, 0.97, 0);
  const T = 0.08, wy = 2.04;
  box(3, 2, T, dWall, 0, wy, -1.5);                           // front (door painted on)
  box(T, 2, 3, dWall, -1.5, wy, 0); box(T, 2, 3, dWall, 1.5, wy, 0); // sides
  // back wall with a window opening (x -0.45..0.45, y 1.9..2.55 world)
  box(1.05, 2, T, dWall, -0.975, wy, 1.5); box(1.05, 2, T, dWall, 0.975, wy, 1.5);
  box(0.9, 0.86, T, dWall, 0, 1.47, 1.5); box(0.9, 0.49, T, dWall, 0, 2.795, 1.5);
  const roof = new THREE.Mesh(roofGeometry(), dRoof); roof.position.y = 3.02; roof.castShadow = roof.receiveShadow = true; introGroup.add(roof);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), std({ color: "#2a2016", side: THREE.DoubleSide })); ceiling.rotation.x = Math.PI / 2; ceiling.position.y = 3.03; introGroup.add(ceiling);
  const idoor = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.55), doorMat); idoor.position.set(0, 1.83, -1.55); idoor.rotation.y = Math.PI; introGroup.add(idoor);
  [[0, 0.68, -1.85], [0, 0.36, -2.15], [0, 0.06, -2.45]].forEach(([x, y, z]) => box(0.8, 0.07, 0.34, plankMat, x, y, z));
  // sleeping mat inside
  const matMat = std({ map: matTexture(), roughness: 0.95 });
  const innerMat = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.95), matMat);
  innerMat.rotation.x = -Math.PI / 2; innerMat.position.set(-0.1, 1.045, 0.35); innerMat.receiveShadow = true; introGroup.add(innerMat);
  intro.group = introGroup;
  intro.sleepSpot = new THREE.Vector3(-0.1, 1.05, 0.35);  // local
  intro.windowLocal = new THREE.Vector3(0, 2.2, 1.5);

  // ---------------- mats + bed nets outside every hut ----------------
  const matsOut = inst(new THREE.PlaneGeometry(0.95, 1.95), matMat, plain, [new THREE.Matrix4().makeRotationX(-Math.PI / 2).premultiply(compose(-1.1, 0.025, -2.7, Math.PI / 2))], { cast: false });
  matsOut.material = matMat;
  const netTex = netTexture(); netTex.repeat.set(6, 6);
  const netMat = new THREE.MeshStandardMaterial({ color: "#eef4ff", alphaMap: netTex, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, roughness: 0.9, envMapIntensity: 0.2 });
  const netGeo = new THREE.BoxGeometry(1.15, 1.1, 2.15); netGeo.translate(0, 0.55, 0);
  const netsMesh = new THREE.InstancedMesh(netGeo, netMat, huts.length);
  huts.forEach((h, i) => { netsMesh.setMatrixAt(i, tmpM.multiplyMatrices(h.m, compose(-1.1, 0.02, -2.7, Math.PI / 2))); });
  // the intro hut's net covers the mat inside
  netsMesh.setMatrixAt(huts.length - 1, tmpM.multiplyMatrices(intro.m, compose(-0.1, 1.04, 0.35, Math.PI / 2)));
  netsMesh.count = 0; group.add(netsMesh);
  // nets are handed out in a fixed random order so they appear one by one as coverage grows
  const netOrder = huts.map((_, i) => i).sort(() => r() - 0.5);

  // ---------------- lamps ----------------
  const glow = glowTexture();
  const lamps = [];
  const lampModel = A.models.vintage_oil_lamp.scene;
  const postMat = std({ color: "#3a2b1d", roughness: 0.95 });
  const addLamp = (x, z, h = 1.6) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, h, 6), postMat);
    post.position.set(x, h / 2, z); post.castShadow = true; group.add(post);
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.3), postMat);
    shelf.position.set(x, h, z); group.add(shelf);
    const lamp = lampModel.clone(true);
    lamp.scale.setScalar(1.3); lamp.position.set(x, h + 0.02, z); group.add(lamp);
    const bb = new THREE.Box3().setFromObject(lamp), c = bb.getCenter(new THREE.Vector3());
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.72, 0.38).multiplyScalar(4) }));
    bulb.position.copy(c); group.add(bulb);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: "#ffb566", transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.position.copy(c); halo.scale.setScalar(1.6); group.add(halo);
    lamps.push({ pos: c, halo, phase: r() * 10 });
  };
  for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2 + 0.3; addLamp(Math.sin(a) * 10.2, Math.cos(a) * 10.2); }
  addLamp(POND.x + POND.r + 1.8, POND.z - 2.5);
  addLamp(intro.door.x + 1.2, intro.door.z + 0.4);

  // ---------------- fire pit ----------------
  const fire = A.models.stone_fire_pit.scene.clone(true);
  group.add(fire);
  const flames = [];
  const flameTex = glowTexture("255,150,60");
  for (let k = 0; k < 4; k++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: k ? "#ff9a3d" : "#ffd27a" }));
    s.position.set((r() - 0.5) * 0.25, 0.45 + k * 0.12, (r() - 0.5) * 0.25); s.scale.set(0.9, 1.3, 1); group.add(s); flames.push(s);
  }
  lamps.unshift({ pos: new THREE.Vector3(0, 0.9, 0), halo: null, phase: 0, fire: true });

  // ---------------- well ----------------
  const well = new THREE.Group(); well.position.set(5.5, 0, -4); group.add(well);
  const ring = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0.75, 0), new THREE.Vector2(0.78, 0.8), new THREE.Vector2(0.62, 0.82), new THREE.Vector2(0.6, 0)], 24), std({ color: "#6d6a63", roughness: 0.95, side: THREE.DoubleSide }));
  ring.castShadow = ring.receiveShadow = true; well.add(ring);
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.6, 20), std({ color: "#05080c", roughness: 0.05 })); water.rotation.x = -Math.PI / 2; water.position.y = 0.45; well.add(water);
  [[-0.85, 0], [0.85, 0]].forEach(([x]) => { const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.9, 0.1), postMat); p.position.set(x, 0.95, 0); p.castShadow = true; well.add(p); });
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.9, 6), postMat); bar.rotation.z = Math.PI / 2; bar.position.y = 1.8; well.add(bar);
  const bucket = A.models.wooden_bucket_01.scene.clone(true); bucket.position.set(0.95, 0, 0.4); well.add(bucket);

  // ---------------- pond (breeding site) ----------------
  const waterMat = new THREE.MeshStandardMaterial({ color: "#07121c", roughness: 0.04, metalness: 0.0, envMapIntensity: 1.1 });
  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = "varying vec3 vWp;\n" + shader.vertexShader.replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\n vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = "uniform float uTime; varying vec3 vWp;\n" + shader.fragmentShader.replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      vec2 q = vWp.xz;
      vec3 rip = vec3(sin(q.x * 3.1 + uTime * 1.3) + sin(q.y * 2.3 - uTime * 0.9), 0.0, cos(q.y * 3.7 + uTime * 1.1) + sin(q.x * 1.7 + uTime * 0.7));
      normal = normalize(normal + (viewMatrix * vec4(rip * 0.035, 0.0)).xyz);`);
  };
  const pond = new THREE.Mesh(new THREE.CircleGeometry(POND.r, 64), waterMat);
  pond.rotation.x = -Math.PI / 2; pond.position.set(POND.x, 0.03, POND.z); group.add(pond);
  const bank = new THREE.Mesh(new THREE.RingGeometry(POND.r - 0.2, POND.r + 1.6, 64), pbr("brown_mud_leaves_01", [6, 6], { color: "#5a4f40", polygonOffset: true, polygonOffsetFactor: -1 }));
  bank.rotation.x = -Math.PI / 2; bank.position.set(POND.x, 0.02, POND.z); bank.receiveShadow = true; group.add(bank);
  const REEDS = 220;
  const reedMat = std({ color: "#3d4a25", roughness: 0.9 });
  addWind(reedMat, uniforms, { height: 1.6, amount: 0.25 });
  const reeds = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.012, 0.02, 1.6, 4).translate(0, 0.8, 0), reedMat, REEDS);
  for (let k = 0; k < REEDS; k++) { const a = r() * Math.PI * 2, d = POND.r + (r() - 0.3) * 1.4; reeds.setMatrixAt(k, compose(POND.x + Math.cos(a) * d, 0, POND.z + Math.sin(a) * d, r() * 6, 0.6 + r() * 0.8)); }
  group.add(reeds);

  // puddles that appear in the wet season
  const puddleMat = new THREE.MeshStandardMaterial({ color: "#05090e", roughness: 0.05, transparent: true, opacity: 0, envMapIntensity: 1, polygonOffset: true, polygonOffsetFactor: -3 });
  const puddles = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 20), puddleMat, 18);
  for (let k = 0; k < 18; k++) {
    const h = huts[k % huts.length], t = 0.3 + r() * 0.5;
    const m = compose(h.door.x * t, 0.02, h.door.z * t, r() * 6, 0.6 + r() * 1.1);
    m.multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2)).multiply(new THREE.Matrix4().makeScale(1, 0.6 + r() * 0.4, 1));
    puddles.setMatrixAt(k, m);
  }
  group.add(puddles);

  // ---------------- palms, banana plants, grass ----------------
  const palm = palmGeometries(r);
  const trunkTex = canvasTexture(64, 256, (g, w, h) => { g.fillStyle = "#5b4a37"; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 10) { g.fillStyle = "rgba(25,18,10,.55)"; g.fillRect(0, y, w, 3); } });
  trunkTex.wrapS = trunkTex.wrapT = THREE.RepeatWrapping; trunkTex.repeat.set(1, 6);
  const trunkMat = std({ map: trunkTex, roughness: 0.95 });
  const frondMat = std({ map: frondTexture(), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.85, color: "#8aa46a" });
  addWind(trunkMat, uniforms, { height: palm.height, amount: 0.5 });
  addWind(frondMat, uniforms, { height: palm.height, amount: 0.5, flutter: 0.06 });
  const palmSpots = [];
  for (let k = 0; k < 60 && palmSpots.length < 30; k++) {
    const a = r() * Math.PI * 2, d = k < 40 ? 30 + r() * 14 : 12 + r() * 16;
    const x = Math.sin(a) * d, z = Math.cos(a) * d;
    if (huts.some((h) => (h.x - x) ** 2 + (h.z - z) ** 2 < 25) || (x - POND.x) ** 2 + (z - POND.z) ** 2 < (POND.r + 1) ** 2) continue;
    if (Math.abs(Math.atan2(x, z) - CAMERA_AZ) < 0.18 && d < 34) continue; // keep the intro flight path clear
    palmSpots.push(compose(x, 0, z, r() * 6, 0.8 + r() * 0.45));
  }
  const trunks = new THREE.InstancedMesh(palm.trunk, trunkMat, palmSpots.length);
  const fronds = new THREE.InstancedMesh(palm.fronds, frondMat, palmSpots.length);
  palmSpots.forEach((m, i) => { trunks.setMatrixAt(i, m); fronds.setMatrixAt(i, m); });
  trunks.castShadow = true; group.add(trunks, fronds);

  const ban = bananaGeometries(r);
  const leafMat = std({ map: bananaLeafTexture(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8 });
  addWind(leafMat, uniforms, { height: 2.6, amount: 0.18, flutter: 0.04 });
  const stemMat = std({ color: "#4f5f2e", roughness: 0.9 });
  const banSpots = plain.slice(0, 18).map((h) => { const q = h.local(2.4 + r() * 0.8, 0, 1.5 + r() * 0.8); return compose(q.x, 0, q.z, r() * 6, 0.9 + r() * 0.4); });
  const stems = new THREE.InstancedMesh(ban.stem, stemMat, banSpots.length);
  const leaves = new THREE.InstancedMesh(ban.leaves, leafMat, banSpots.length);
  banSpots.forEach((m, i) => { stems.setMatrixAt(i, m); leaves.setMatrixAt(i, m); });
  stems.castShadow = true; leaves.castShadow = true; group.add(stems, leaves);

  const GRASS = quality === "low" ? 900 : 2200;
  const grassMat = std({ map: grassTexture(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1, color: "#9aa58a" });
  addWind(grassMat, uniforms, { height: 0.6, amount: 0.12 });
  const tuft = new THREE.PlaneGeometry(0.7, 0.6); tuft.translate(0, 0.3, 0);
  const tuft2 = tuft.clone().rotateY(Math.PI / 2);
  const grass = new THREE.InstancedMesh(mergeGeoms([tuft, tuft2]), grassMat, GRASS);
  let gk = 0;
  for (let k = 0; k < GRASS * 3 && gk < GRASS; k++) {
    const a = r() * Math.PI * 2, d = 9.5 + Math.sqrt(r()) * 45;
    const x = Math.sin(a) * d, z = Math.cos(a) * d;
    if (huts.some((h) => (h.x - x) ** 2 + (h.z - z) ** 2 < 9)) continue;
    if ((x - POND.x) ** 2 + (z - POND.z) ** 2 < POND.r ** 2) continue;
    grass.setMatrixAt(gk++, compose(x, 0, z, r() * 6, 0.6 + r() * 0.9));
  }
  grass.count = gk; group.add(grass);

  // ---------------- props around the huts ----------------
  const place = (id, x, z, ry = 0, s = 1) => { const o = A.models[id].scene.clone(true); o.position.set(x, 0, z); o.rotation.y = ry; o.scale.setScalar(s); group.add(o); return o; };
  plain.forEach((h, i) => {
    const p = (lx, lz) => h.local(lx, 0, lz);
    if (i % 2 === 0) { const q = p(1.9, -1.9); place(i % 4 ? "ceramic_pot" : "planter_pot_clay", q.x, q.z, r() * 6, 1.4); }
    if (i % 3 === 0) { const q = p(-2.1, 0.6); place("wicker_basket_01", q.x, q.z, r() * 6, 1.2); }
    if (i % 4 === 1) { const q = p(0.9, -3.4); place("wooden_stool_01", q.x, q.z, r() * 6); }
    if (i % 5 === 2) { const q = p(2.0, 1.8); place("wooden_crate_01", q.x, q.z, r() * 6); }
    if (i % 6 === 3) { const q = p(-2.3, 2.0); place("tree_stump_01", q.x, q.z, r() * 6); }
  });
  for (let k = 0; k < 34; k++) { // ferns, mostly around the pond and the outer ring
    const near = k < 14, a = r() * Math.PI * 2, d = near ? POND.r + 1.5 + r() * 2 : 30 + r() * 10;
    const x = near ? POND.x + Math.cos(a) * d : Math.sin(a) * d, z = near ? POND.z + Math.sin(a) * d : Math.cos(a) * d;
    place("fern_02", x, z, r() * 6, 1.6 + r());
  }
  // firewood piles
  const logMat = std({ color: "#5a432c", roughness: 0.95 });
  [plain[2], plain[7], plain[13]].filter(Boolean).forEach((h) => {
    const c = h.local(-2.4, 0, -0.8);
    for (let k = 0; k < 7; k++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1, 6), logMat); l.rotation.z = Math.PI / 2; l.rotation.y = h.rot; l.position.set(c.x + (k % 3) * 0.05, 0.07 + Math.floor(k / 3) * 0.13, c.z + (k % 3) * 0.14); l.castShadow = true; group.add(l); }
  });
  // laundry lines that move in the breeze
  const clothes = [];
  const lineMat = new THREE.LineBasicMaterial({ color: "#2a241c" });
  [plain[1], plain[5], plain[10], plain[16]].filter(Boolean).forEach((h, j) => {
    const a = h.local(2.2, 0, -1.6), b = h.local(2.2, 0, 1.8);
    [a, b].forEach((q) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.9, 5), postMat); p.position.set(q.x, 0.95, q.z); group.add(p); });
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a.x, 1.85, a.z), new THREE.Vector3(b.x, 1.85, b.z)]), lineMat));
    ["#9c3a2c", "#2f5f8f", "#d8cfb8"].forEach((c, k) => {
      const t = 0.22 + k * 0.28, cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.75).translate(0, -0.375, 0), std({ color: c, side: THREE.DoubleSide, roughness: 0.9 }));
      cloth.position.set(a.x + (b.x - a.x) * t, 1.85, a.z + (b.z - a.z) * t); cloth.rotation.y = h.rot + Math.PI / 2; cloth.castShadow = true;
      group.add(cloth); clothes.push({ cloth, phase: j * 2 + k });
    });
  });

  // ---------------- atmosphere: ground fog, rain, fireflies ----------------
  const fogMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uTime: uniforms.uTime, uOpacity: { value: 0.08 } },
    vertexShader: "varying vec2 vUv; varying vec3 vW; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }",
    fragmentShader: `uniform float uTime, uOpacity; varying vec2 vUv; varying vec3 vW;
      float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      void main(){ vec2 p = vW.xz * 0.08 + vec2(uTime * 0.02, uTime * 0.013);
        float f = n(p) * 0.6 + n(p * 2.3 - uTime * 0.03) * 0.4;
        float edge = smoothstep(1.0, 0.55, length(vUv - 0.5) * 2.0);
        gl_FragColor = vec4(vec3(0.3, 0.36, 0.48), f * edge * uOpacity); }`,
  });
  const fogLayers = [0.35, 0.9].map((y) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(130, 130), fogMat); m.rotation.x = -Math.PI / 2; m.position.y = y; m.renderOrder = 2; group.add(m); return m; });
  const rain = createRain(quality === "low" ? 1200 : 2600, 45);
  rain.object.position.y = 0; group.add(rain.object);

  const FF = 140, ffPos = new Float32Array(FF * 3), ffSeed = new Float32Array(FF);
  for (let k = 0; k < FF; k++) { const a = r() * Math.PI * 2, d = 6 + r() * 40; ffPos.set([Math.sin(a) * d, 0.4 + r() * 2.2, Math.cos(a) * d], k * 3); ffSeed[k] = r() * 100; }
  const ffGeo = new THREE.BufferGeometry(); ffGeo.setAttribute("position", new THREE.BufferAttribute(ffPos, 3)); ffGeo.setAttribute("aSeed", new THREE.BufferAttribute(ffSeed, 1));
  const fireflies = new THREE.Points(ffGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: uniforms.uTime },
    vertexShader: `uniform float uTime; attribute float aSeed; varying float vA; void main(){ vec3 p = position;
      p += vec3(sin(uTime*0.4+aSeed), sin(uTime*0.6+aSeed*1.3)*0.4, cos(uTime*0.35+aSeed*0.7)) * 0.8;
      vA = pow(max(0.0, sin(uTime * 1.3 + aSeed * 7.0)), 6.0);
      vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = 5.0 * (20.0 / -mv.z); }`,
    fragmentShader: "varying float vA; void main(){ float d=length(gl_PointCoord-.5); if(d>.5) discard; gl_FragColor=vec4(0.85,1.0,0.45, smoothstep(.5,0.,d)*vA); }",
  }));
  group.add(fireflies);

  // ---------------- shadows ----------------
  group.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material && "envMapIntensity" in o.material && o.material !== waterMat && o.material !== puddleMat) o.material.envMapIntensity = envInt;
    if (o.castShadow === false && !o.isInstancedMesh && o.material && !o.material.transparent) { o.castShadow = true; o.receiveShadow = true; }
  });

  // ---------------- API ----------------
  let wetNow = 0.3, netCount = -1;
  // each hut's net placement, captured once; the visible nets are packed to the front
  const baseNetMatrices = huts.map((_, i) => { const m = new THREE.Matrix4(); netsMesh.getMatrixAt(i, m); return m; });
  /** Nets appear hut by hut (fixed random order) as coverage grows; treated nets are tinted. */
  function setNets(coverage, type) {
    const n = Math.round(coverage * huts.length);
    if (n !== netCount) {
      netCount = n;
      const chosen = new Set(netOrder.slice(0, n));
      let k = 0;
      huts.forEach((h, i) => { h.hasNet = chosen.has(i); if (h.hasNet) netsMesh.setMatrixAt(k++, baseNetMatrices[i]); });
      netsMesh.count = k;
      netsMesh.instanceMatrix.needsUpdate = true;
    }
    netMat.color.set(type === "treated" ? "#cfe3ff" : "#f2efe6");
  }
  function setSeason(wet, seasonal) {
    wetNow = wet;
    scene.fog.density = 0.014 + wet * 0.02;
    fogMat.uniforms.uOpacity.value = 0.06 + wet * 0.12;
    pond.scale.setScalar(1 + wet * 0.22); bank.scale.setScalar(1 + wet * 0.18);
    puddleMat.opacity = seasonal ? Math.max(0, (wet - 0.45) / 0.55) * 0.85 : 0;
    rain.uniforms.uOpacity.value = seasonal ? Math.max(0, (wet - 0.6) / 0.4) * 0.3 : 0;
    uniforms.uWind.value = 0.7 + wet * 0.8;
  }
  function update(t, dt) {
    uniforms.uTime.value = t;
    rain.uniforms.uTime.value = t;
    fogLayers[1].position.x = Math.sin(t * 0.05) * 3;
    flames.forEach((f, k) => { const s = 0.85 + Math.sin(t * (9 + k) + k) * 0.12 + Math.sin(t * 17.3 + k * 2) * 0.06; f.scale.set(0.8 * s, 1.25 * s, 1); });
    lamps.forEach((l) => { if (l.halo) l.halo.material.opacity = 0.5 + Math.sin(t * 7 + l.phase) * 0.04 + Math.sin(t * 13 + l.phase) * 0.03; });
    clothes.forEach(({ cloth, phase }) => { cloth.rotation.x = Math.sin(t * 1.4 + phase) * 0.18 * uniforms.uWind.value; });
  }
  const pickables = [walls, ...introGroup.children.filter((c) => c.isMesh)];
  return { group, huts, intro, lamps, uniforms, setNets, setSeason, update, pickables, wallsMesh: walls, plainHuts: plain, get wet() { return wetNow; } };
}
