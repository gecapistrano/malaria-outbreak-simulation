// Dusk sky dome: vertical gradient, low warm sun glow and faint stars.
// uWet (0..1) shifts it from a dry orange dusk to a cloudy wet-season dusk.

import * as THREE from "three";

export function createSky() {
  const uniforms = {
    uZenithDry: { value: new THREE.Color("#141d3f") },
    uHorizonDry: { value: new THREE.Color("#e7835a") },
    uZenithWet: { value: new THREE.Color("#0c1626") },
    uHorizonWet: { value: new THREE.Color("#5f7f8c") },
    uSunDir: { value: new THREE.Vector3(-0.85, 0.12, -0.5).normalize() },
    uWet: { value: 0.3 },
    uTime: { value: 0 },
    uFog: { value: new THREE.Color("#4a3346") },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenithDry, uHorizonDry, uZenithWet, uHorizonWet, uSunDir, uFog;
      uniform float uWet, uTime;
      varying vec3 vDir;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      void main() {
        float h = clamp(vDir.y, -0.2, 1.0);
        vec3 zen = mix(uZenithDry, uZenithWet, uWet);
        vec3 hor = mix(uHorizonDry, uHorizonWet, uWet);
        vec3 col = mix(hor, zen, pow(smoothstep(-0.05, 0.75, h), 0.65));
        // warm glow around the setting sun
        float s = max(dot(vDir, uSunDir), 0.0);
        col += vec3(1.0, 0.55, 0.3) * (pow(s, 24.0) * 0.9 + pow(s, 4.0) * 0.18) * (1.0 - 0.75 * uWet);
        // faint twinkling stars high up (hidden by clouds in the wet season)
        vec3 g = floor(vDir * 180.0);
        float star = step(0.9965, hash(g)) * smoothstep(0.25, 0.7, h) * (1.0 - uWet);
        star *= 0.6 + 0.4 * sin(uTime * 2.0 + hash(g + 1.0) * 30.0);
        col += vec3(star) * 0.8;
        // soft cloud banding when wet
        float band = sin(vDir.x * 9.0 + vDir.z * 5.0 + uTime * 0.05) * sin(vDir.y * 23.0 - uTime * 0.03);
        col = mix(col, col * 0.82, uWet * smoothstep(0.0, 0.5, h) * (0.5 + 0.5 * band));
        // melt into the scene fog at the horizon so the ground has no visible edge
        col = mix(col, uFog, smoothstep(0.09, -0.01, vDir.y));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return { mesh, uniforms };
}
