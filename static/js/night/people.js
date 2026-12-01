// Villagers: a representative crowd of animated Quaternius characters (CC0).
// 1 figure stands for N/F villagers; exact counts are shown in the HUD.
//   healthy   walks between huts, the plaza, the well and the pond, idles now and then
//   sick      walks to their hut's mat, lies down and breathes slowly; red marker above
//   immune    normal life with a gold ring at the feet; remission: a plum ring
// State changes cross-fade animations and markers, so nothing pops.

import * as THREE from "three";
import { clone as cloneSkinned } from "../../vendor/three/addons/utils/SkeletonUtils.js";
import { CHARACTERS, rng, glowTexture, fitCharacter } from "./assets.js";
import { POND } from "./world.js";
import { roundParts } from "../common/format.js";

const findClip = (clips, re, avoid = /gun|sword|shoot|punch|kick|attack|dagger|roll|jump|clap|run/i) =>
  clips.filter((c) => re.test(c.name) && !avoid.test(c.name)).sort((a, b) => a.name.length - b.name.length)[0];

export function buildPeople(scene, A, world, { count = 36 } = {}) {
  const r = rng(77);
  const group = new THREE.Group();
  scene.add(group);
  const homes = world.plainHuts;
  // condition circle under every person (same colours as the charts and legend)
  const COL = {
    H: new THREE.Color("#4f9bea"), S: new THREE.Color("#ff3b2f"), I: new THREE.Color("#f0b429"), R: new THREE.Color("#c07ad0"),
  };
  const discGeo = new THREE.CircleGeometry(0.5, 32); discGeo.rotateX(-Math.PI / 2);
  const ringGeo = new THREE.RingGeometry(0.46, 0.56, 40); ringGeo.rotateX(-Math.PI / 2);
  const markerGeo = new THREE.OctahedronGeometry(0.11);
  const halo = glowTexture("255,80,60");

  // waypoints people walk between
  const spots = [];
  for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; spots.push(new THREE.Vector3(Math.sin(a) * (3 + r() * 5), 0, Math.cos(a) * (3 + r() * 5))); }
  homes.forEach((h) => spots.push(h.door.clone().setY(0)));
  spots.push(new THREE.Vector3(5.5, 0, -2.8), new THREE.Vector3(POND.x + POND.r + 1.2, 0, POND.z), new THREE.Vector3(POND.x + 2, 0, POND.z - POND.r - 1.2));

  const figures = [];
  for (let i = 0; i < count; i++) {
    const id = CHARACTERS[i % CHARACTERS.length], g = A.chars[id];
    const obj = cloneSkinned(g.scene);
    obj.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false; o.receiveShadow = true; o.frustumCulled = false; // the circle grounds them
      if (o.material) {
        // own material copy with a faint self-glow in its own colour, so people read clearly at night
        o.material = o.material.clone();
        o.material.envMapIntensity = 1.6;
        if (o.material.emissive && o.material.color) { o.material.emissive.copy(o.material.color).multiplyScalar(0.32); }
      }
    });
    const body = fitCharacter(obj, 1.6 + r() * 0.18);   // wrapper: our scale, model's own scales intact
    const s = body.scale.x;
    const root = new THREE.Group(); root.add(body); group.add(root);
    const mixer = new THREE.AnimationMixer(obj);
    const clips = g.animations;
    const walk = mixer.clipAction(findClip(clips, /walk$/i) || clips[0]);
    const idle = mixer.clipAction(findClip(clips, /idle$/i) || findClip(clips, /idle/i) || findClip(clips, /stand/i) || clips[0]);
    const lie = mixer.clipAction(findClip(clips, /death$/i, /xx/) || clips[0]);
    lie.setLoop(THREE.LoopOnce, 1); lie.clampWhenFinished = true;
    idle.play();
    // markers: a condition circle (soft disc + crisp outline) under the feet, always visible
    // lifted and depth-offset so the plaza/path surfaces (which use their own offset) never hide it
    const ring = new THREE.Group(); ring.position.y = 0.07; root.add(ring);
    const circleMat = (opacity) => new THREE.MeshBasicMaterial({ color: COL.H.clone(), transparent: true, opacity, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 });
    const disc = new THREE.Mesh(discGeo, circleMat(0.42));
    const edge = new THREE.Mesh(ringGeo, circleMat(0.95));
    disc.renderOrder = edge.renderOrder = 3;
    ring.add(disc, edge);
    ring.userData = { disc, edge };
    const marker = new THREE.Mesh(markerGeo, new THREE.MeshBasicMaterial({ color: COL.S.clone().multiplyScalar(2.2), transparent: true, opacity: 0 }));
    const mHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    mHalo.scale.setScalar(0.7);
    marker.add(mHalo); root.add(marker);
    const start = spots[Math.floor(r() * spots.length)];
    root.position.set(start.x + (r() - 0.5) * 3, 0, start.z + (r() - 0.5) * 3);
    root.rotation.y = r() * Math.PI * 2;
    figures.push({
      root, obj: body, mixer, walk, idle, lie, ring, marker, mHalo, baseScale: s,
      home: homes[i % homes.length], slot: Math.floor(i / homes.length),
      state: "H", mode: "rest", wait: r() * 4, target: null, current: idle,
      speed: 1.0 + r() * 0.3, seed: r() * 10,
    });
  }
  // fixed random order: who becomes immune / sick first (stable bands, no flicker)
  const order = figures.map((_, i) => i).sort(() => r() - 0.5);

  function fadeTo(f, action, dur = 0.5) {
    if (f.current === action) return;
    action.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(dur).play();
    if (action === f.lie) action.setEffectiveTimeScale(2.4); // lie down quickly, then hold
    f.current.fadeOut(dur);
    f.current = action;
  }

  function matSpot(f) {
    const h = f.home;
    return f.slot === 0 ? h.mat.clone() : h.local(-1.1 + 1.25 * f.slot, 0.02, -2.7);
  }

  /** counts: { H, S, I, R } in people; N: village size. */
  function assign(c) {
    const total = c.H + c.S + c.I + c.R || 1;
    const [nI, nR, nS] = roundParts([c.I, c.R, c.S, c.H].map((v) => (v / total) * figures.length));
    order.forEach((fi, rank) => {
      const f = figures[fi];
      const s = rank < nI ? "I" : rank < nI + nR ? "R" : rank < nI + nR + nS ? "S" : "H";
      if (!f.colourSet) { // first assignment: show the right colour at once (later changes blend)
        f.colourSet = true;
        f.ring.userData.disc.material.color.copy(COL[s]); f.ring.userData.edge.material.color.copy(COL[s]);
      }
      if (s === f.state) return;
      const wasSick = f.state === "S";
      f.state = s;
      if (s === "S") { f.mode = "toMat"; f.target = matSpot(f); fadeTo(f, f.walk, 0.4); }
      else if (wasSick) { f.mode = "rest"; f.wait = 1.5 + r() * 2; fadeTo(f, f.idle, 0.9); }
    });
    return figures.length;
  }

  const tmp = new THREE.Vector3();
  function update(dt, t) {
    for (const f of figures) {
      f.mixer.update(dt);
      // condition circle: colour blends to the new state (no popping); bigger under a lying body
      const k = Math.min(1, dt * 3);
      const stateCol = COL[f.state] || COL.H;
      f.ring.userData.disc.material.color.lerp(stateCol, k);
      f.ring.userData.edge.material.color.lerp(stateCol, k);
      const size = f.mode === "lying" ? 1.9 : 1;
      f.ring.scale.x += (size - f.ring.scale.x) * k; f.ring.scale.z += (size - f.ring.scale.z) * k;
      f.ring.userData.edge.material.opacity = 0.85 + Math.sin(t * 3 + f.seed) * 0.1 * (f.state === "S" ? 1 : 0);
      const sickOn = f.state === "S" ? 1 : 0;
      f.marker.material.opacity += (sickOn - f.marker.material.opacity) * Math.min(1, dt * 3);
      f.mHalo.material.opacity = f.marker.material.opacity * 0.7;
      const lying = f.mode === "lying";
      f.marker.position.set(0, (lying ? 1.0 : 2.05) + Math.sin(t * 2 + f.seed) * 0.06, 0);
      f.marker.rotation.y = t * 1.5;

      if (f.mode === "lying") { // slow breathing
        f.obj.scale.set(f.baseScale, f.baseScale * (1 + Math.sin(t * 1.3 + f.seed) * 0.025), f.baseScale);
        continue;
      }
      f.obj.scale.setScalar(f.baseScale);
      if (f.mode === "rest") {
        f.wait -= dt;
        if (f.wait <= 0 && f.state !== "S") {
          const s = spots[Math.floor(r() * spots.length)];
          f.target = new THREE.Vector3(s.x + (r() - 0.5) * 2, 0, s.z + (r() - 0.5) * 2);
          f.mode = "walk"; fadeTo(f, f.walk);
        }
        continue;
      }
      // walking (to a spot, or to the sick mat)
      tmp.subVectors(f.target, f.root.position); tmp.y = 0;
      const d = tmp.length();
      if (d < 0.25) {
        if (f.mode === "toMat") {
          f.root.position.copy(f.target).setY(0.02);
          f.root.rotation.y = f.home.rot + Math.PI / 2;
          f.mode = "lying"; fadeTo(f, f.lie, 0.35);
        } else {
          f.mode = "rest"; f.wait = 2 + r() * 6; fadeTo(f, f.idle);
        }
        continue;
      }
      const step = Math.min(d, f.speed * dt);
      f.root.position.addScaledVector(tmp.normalize(), step);
      const want = Math.atan2(tmp.x, tmp.z);
      let dr = want - f.root.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr));
      f.root.rotation.y += dr * Math.min(1, dt * 6);
    }
  }
  return { group, figures, assign, update, perFigure: (N) => N / figures.length };
}
