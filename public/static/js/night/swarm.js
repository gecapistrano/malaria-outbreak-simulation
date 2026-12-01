// Night mosquito swarm: fine specks that cluster over the pond (breeding site) and around lamps
// and lit windows, with erratic flight and a faint wing shimmer. Infected mosquitoes glow red.
// The CPU only changes how many are alive and which are infected when the simulated day changes.

import * as THREE from "three";
import { rng } from "./assets.js";
import { POND } from "./world.js";

export function createNightSwarm(world, max = 3000) {
  const r = rng(11);
  const homes = new Float32Array(max * 3), seeds = new Float32Array(max * 3), inf = new Float32Array(max);
  const lampPos = world.lamps.map((l) => l.pos);
  const windows = world.huts.filter((h) => h.lit).map((h) => h.local(0.9, 2.3, -1.8));
  for (let i = 0; i < max; i++) {
    const u = r();
    let x, y, z;
    if (u < 0.45) { // over the pond
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * (POND.r + 2.5);
      x = POND.x + Math.cos(a) * d; z = POND.z + Math.sin(a) * d; y = 0.3 + r() * 2.4;
    } else if (u < 0.75) { // around lamps and lit windows
      const src = r() < 0.55 ? lampPos[Math.floor(r() * lampPos.length)] : windows[Math.floor(r() * windows.length)];
      const a = r() * Math.PI * 2, d = 0.3 + r() * 2.2;
      x = src.x + Math.cos(a) * d; z = src.z + Math.sin(a) * d; y = src.y + (r() - 0.4) * 1.6;
    } else { // drifting around the village
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 32;
      x = Math.sin(a) * d; z = Math.cos(a) * d; y = 0.4 + r() * 3.5;
    }
    homes.set([x, Math.max(0.15, y), z], i * 3);
    seeds.set([r(), r(), r()], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(homes, 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 3));
  geo.setAttribute("aInf", new THREE.BufferAttribute(inf, 1));
  geo.setDrawRange(0, 0);
  const uniforms = { uTime: { value: 0 }, uPixelRatio: { value: 1 }, uScale: { value: 1 } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec3 aSeed; attribute float aInf;
      uniform float uTime, uPixelRatio, uScale;
      varying float vInf; varying float vShim;
      void main() {
        vec3 s = aSeed, p = position;
        float t = uTime * (0.6 + s.x * 0.8);
        // erratic flight: a lazy loop plus quick darting wobbles
        p += vec3(sin(t * 1.3 + s.y * 40.0), sin(t * 2.1 + s.z * 30.0) * 0.5, cos(t * 1.1 + s.x * 50.0)) * 0.9;
        p += vec3(sin(uTime * 9.0 + s.z * 90.0), sin(uTime * 11.0 + s.x * 70.0), cos(uTime * 8.0 + s.y * 80.0)) * 0.12;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uScale * (aInf > 0.5 ? 2.6 : 1.8) * uPixelRatio * (18.0 / -mv.z);
        vInf = aInf;
        vShim = 0.65 + 0.35 * sin(uTime * 45.0 + s.x * 200.0);   // wing shimmer
      }`,
    fragmentShader: /* glsl */ `
      varying float vInf; varying float vShim;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        vec3 healthy = vec3(0.78, 0.82, 0.9), infected = vec3(1.0, 0.22, 0.16);
        vec3 col = mix(healthy, infected * 1.6, vInf);
        float a = smoothstep(0.5, 0.1, d) * (vInf > 0.5 ? 0.95 : 0.7) * vShim;
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  let shown = -1, infShown = -1;
  return {
    object: points, uniforms, max,
    set(n, k) {
      n = Math.max(0, Math.min(max, n)); k = Math.max(0, Math.min(n, k));
      if (n !== shown) { geo.setDrawRange(0, n); shown = n; }
      if (k !== infShown) { for (let i = 0; i < max; i++) inf[i] = i < k ? 1 : 0; geo.attributes.aInf.needsUpdate = true; infShown = k; }
    },
  };
}
