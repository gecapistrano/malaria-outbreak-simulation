// Mosquito swarm and rain, both animated entirely in the vertex shader (no per-frame CPU work).
// Swarm: one point per mosquito; the CPU only changes the draw range (how many are alive)
// and the "infected" flag when the simulated day changes.

import * as THREE from "three";

function rng(seed) { // mulberry32
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createSwarm(max, radius) {
  const rand = rng(7);
  const seeds = new Float32Array(max * 3);
  for (let i = 0; i < max * 3; i++) seeds[i] = rand();
  const inf = new Float32Array(max);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(max * 3), 3)); // unused, required
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 3));
  geo.setAttribute("aInf", new THREE.BufferAttribute(inf, 1));
  geo.setDrawRange(0, 0);

  const uniforms = {
    uTime: { value: 0 },
    uRadius: { value: radius },
    uPixelRatio: { value: 1 },
    uSize: { value: 1 },
    uHealthy: { value: new THREE.Color("#c3cfdf") },
    uInfected: { value: new THREE.Color("#ff5a4e") },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      attribute float aInf;
      uniform float uTime, uRadius, uPixelRatio, uSize;
      varying float vInf;
      void main() {
        vec3 s = aSeed;
        float r = 1.5 + sqrt(s.x) * uRadius;
        float a = s.y * 6.2831853;
        vec3 p = vec3(cos(a) * r, 0.6 + s.z * s.z * 5.0, sin(a) * r);
        float t = uTime * (0.35 + s.x * 0.5);
        p += vec3(sin(t * 1.7 + s.y * 40.0) * 1.1, sin(t * 2.3 + s.z * 30.0) * 0.45, cos(t * 1.3 + s.x * 50.0) * 1.1);
        p += vec3(sin(uTime * 23.0 + s.z * 90.0), sin(uTime * 29.0 + s.x * 70.0), cos(uTime * 19.0 + s.y * 80.0)) * 0.05;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * (aInf > 0.5 ? 4.2 : 2.6) * uPixelRatio * (34.0 / -mv.z);
        vInf = aInf;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uHealthy, uInfected;
      varying float vInf;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float core = smoothstep(0.5, 0.15, d);
        vec3 col = mix(uHealthy, uInfected, vInf);
        float a = vInf > 0.5 ? core * 0.95 + smoothstep(0.5, 0.0, d) * 0.35 : core * 0.85;
        gl_FragColor = vec4(col * (1.0 + vInf * 0.35), a);
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  let shown = -1, infShown = -1;
  return {
    object: points,
    uniforms,
    /** n mosquitoes visible, the first k of them infected. */
    set(n, k) {
      n = Math.max(0, Math.min(max, n));
      k = Math.max(0, Math.min(n, k));
      if (n !== shown) { geo.setDrawRange(0, n); shown = n; }
      if (k !== infShown) {
        for (let i = 0; i < max; i++) inf[i] = i < k ? 1 : 0;
        geo.attributes.aInf.needsUpdate = true;
        infShown = k;
      }
    },
  };
}

export function createRain(count, radius) {
  const rand = rng(99);
  const pos = new Float32Array(count * 2 * 3);
  const seed = new Float32Array(count * 2);
  const end = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const r = Math.sqrt(rand()) * radius, a = rand() * Math.PI * 2, y = rand() * 14;
    for (let k = 0; k < 2; k++) {
      pos.set([Math.cos(a) * r, y, Math.sin(a) * r], (i * 2 + k) * 3);
      seed[i * 2 + k] = y;
      end[i * 2 + k] = k;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aY", new THREE.BufferAttribute(seed, 1));
  geo.setAttribute("aEnd", new THREE.BufferAttribute(end, 1));
  const uniforms = { uTime: { value: 0 }, uOpacity: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float aY, aEnd;
      uniform float uTime;
      void main() {
        vec3 p = position;
        p.y = mod(aY - uTime * 9.0, 14.0) - aEnd * 0.45;
        p.x -= aEnd * 0.08;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      void main() { gl_FragColor = vec4(0.72, 0.82, 0.95, uOpacity); }`,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  return { object: lines, uniforms };
}

export { rng };
