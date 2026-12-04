// Cinematic macro intro (first Play in the Night style, skippable):
// inside the intro hut at night a villager sleeps by lantern light; dust drifts in the light;
// a mosquito flies in slow motion with shallow depth of field and lands on the sleeper's arm
// (abdomen swells and reddens), or, if bed-net coverage > 0, bumps against the net instead.
// Then the camera pulls back on an eased spline through the back window and rises over the village.

import * as THREE from "three";
import { clone as cloneSkinned } from "../../vendor/three/addons/utils/SkeletonUtils.js";
import { canvasTexture, glowTexture, rng, fitCharacter } from "./assets.js";

const gsap = window.gsap;

/** Detailed procedural Anopheles (about 2 cm: exaggerated for the macro shot). */
export function buildMosquito() {
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: "#4a3b2c", roughness: 0.55, metalness: 0.05 });
  const dark = new THREE.MeshStandardMaterial({ color: "#1b1510", roughness: 0.4 });
  const abdomenMat = new THREE.MeshStandardMaterial({ color: "#5b4836", roughness: 0.45, transparent: true, opacity: 0.97, emissive: "#000000" });
  // abdomen: tapered, segmented
  const abd = new THREE.Group(); abd.position.set(-0.0055, 0, 0); g.add(abd);
  for (let k = 0; k < 7; k++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.0017 * (1 - k * 0.06), 12, 8), abdomenMat);
    s.scale.set(1.15, 1, 1); s.position.x = -k * 0.0021; abd.add(s);
  }
  abd.rotation.z = 0.12; // tail raised (the Anopheles pose)
  const thorax = new THREE.Mesh(new THREE.SphereGeometry(0.0026, 14, 10), body); thorax.scale.set(1.3, 1.05, 1); g.add(thorax);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.0014, 12, 8), dark); head.position.set(0.0037, -0.0004, 0); g.add(head);
  const eyeMat = new THREE.MeshStandardMaterial({ color: "#2b0d0b", roughness: 0.2, metalness: 0.2 });
  [-1, 1].forEach((s) => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.0008, 10, 8), eyeMat); e.position.set(0.0042, -0.0002, s * 0.0008); g.add(e); });
  // proboscis and palps, pointing forward and down
  const thin = (len, rad, mat) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.6, rad, len, 5), mat); c.geometry.translate(0, len / 2, 0); return c; };
  const prob = thin(0.0095, 0.00022, dark); prob.position.set(0.0047, -0.0008, 0); prob.rotation.z = -Math.PI / 2 - 0.55; g.add(prob);
  [-1, 1].forEach((s) => { const p = thin(0.0085, 0.00016, dark); p.position.set(0.0046, -0.0006, s * 0.00035); p.rotation.z = -Math.PI / 2 - 0.5; g.add(p); });
  // feathery antennae
  [-1, 1].forEach((s) => {
    const a = thin(0.004, 0.00012, dark); a.position.set(0.0045, 0.0003, s * 0.0005); a.rotation.set(s * 0.35, 0, -0.5); g.add(a);
    for (let k = 1; k < 6; k++) { const hair = thin(0.0009, 0.00004, dark); hair.position.set(0, k * 0.0007, 0); hair.rotation.x = Math.PI / 2; a.add(hair); }
  });
  // wings: translucent, veined, with dark spots on the leading edge (Anopheles)
  const wingTex = canvasTexture(256, 64, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = "rgba(200,215,230,.35)"; c.beginPath(); c.ellipse(w / 2, h / 2, w / 2 - 2, h / 2 - 4, 0, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "rgba(60,45,30,.85)"; c.lineWidth = 1.2;
    for (const y of [0.3, 0.45, 0.55, 0.7]) { c.beginPath(); c.moveTo(6, h / 2); c.quadraticCurveTo(w / 2, h * y, w - 6, h * y); c.stroke(); }
    c.fillStyle = "rgba(30,22,15,.8)"; for (const x of [0.3, 0.5, 0.7, 0.85]) { c.fillRect(w * x, h * 0.18, 9, 5); }
  });
  const wingMat = new THREE.MeshPhysicalMaterial({ map: wingTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.2, iridescence: 1, iridescenceIOR: 1.4, opacity: 0.9 });
  const wings = [-1, 1].map((s) => {
    const pivot = new THREE.Group(); pivot.position.set(0.0004, 0.0018, s * 0.0008); g.add(pivot);
    const w = new THREE.Mesh(new THREE.PlaneGeometry(0.0125, 0.0034), wingMat);
    w.rotation.x = Math.PI / 2; w.position.set(-0.0062, 0, s * 0.0005); pivot.add(w);
    pivot.userData.side = s; return pivot;
  });
  // six long jointed legs
  const legs = [];
  [[0.0018, 0.9, -0.5], [0.0002, 1.6, 0.1], [-0.0014, 2.3, 0.6]].forEach(([x, splay, back]) => {
    [-1, 1].forEach((s) => {
      const hip = new THREE.Group(); hip.position.set(x, -0.0014, s * 0.0011); g.add(hip);
      const femur = thin(0.0065, 0.00018, body); femur.rotation.set(s * (Math.PI / 2 - 0.5), splay * s * 0.15, back); hip.add(femur);
      const knee = new THREE.Group(); knee.position.y = 0.0065; femur.add(knee);
      const tibia = thin(0.008, 0.00014, body); tibia.rotation.x = s * -1.7; knee.add(tibia);
      const ankle = new THREE.Group(); ankle.position.y = 0.008; tibia.add(ankle);
      const tarsus = thin(0.0075, 0.0001, dark); tarsus.rotation.x = s * -0.35; ankle.add(tarsus);
      legs.push({ hip, knee, s });
    });
  });
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return {
    group: g,
    flap(t, rate = 60) { const a = Math.sin(t * rate) * 0.9; wings.forEach((w) => { w.rotation.x = w.userData.side * (0.25 + a); w.rotation.y = 0.15 * a; }); },
    fold() { wings.forEach((w) => { w.rotation.set(0, w.userData.side * 0.12, 0); }); },
    feed(k) { // 0..1: abdomen swells and turns red with blood
      abd.scale.set(1 + k * 0.25, 1 + k * 0.7, 1 + k * 0.7);
      abdomenMat.color.set("#5b4836").lerp(new THREE.Color("#a1141b"), k);
      abdomenMat.emissive.set("#000000").lerp(new THREE.Color("#3a0204"), k);
    },
    legsLanded(k) { legs.forEach((l, i) => { l.hip.rotation.x = l.s * k * 0.15; l.knee.rotation.x = l.s * k * -0.25 * (i % 2 ? 1 : 0.6); }); },
  };
}

export function createIntro({ scene, camera, world, A, controls, overview, setDOF, setNear, stage }) {
  const intro = world.intro, hut = intro.group;
  const r = rng(5);
  const toWorld = (v) => hut.localToWorld(v.clone());
  hut.updateMatrixWorld(true);

  // lantern on the floor: a warm light. It never casts shadows and is never added/removed at
  // runtime, because changing the scene's light setup forces every material to recompile (a
  // multi-second freeze). Only its brightness changes.
  const lamp = A.models.vintage_oil_lamp.scene.clone(true);
  lamp.position.set(1.0, 1.04, -0.95); hut.add(lamp);
  const lampLight = new THREE.PointLight("#ffb062", 2.2, 8, 1.8);
  lampLight.position.set(1.0, 1.35, -0.95); lampLight.castShadow = false; hut.add(lampLight);
  const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture("255,170,80"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 }));
  flame.position.set(1.0, 1.3, -0.95); flame.scale.setScalar(0.35); hut.add(flame);

  // the sleeper: lying pose taken from the character's "Death" clip (held at its end)
  const g = A.chars.woman_casual || Object.values(A.chars)[0];
  const sleeper = cloneSkinned(g.scene);
  sleeper.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } });
  const sleeperBody = fitCharacter(sleeper, 1.62);
  sleeperBody.position.y = 0; // lying pose: the clip lays the body on the floor
  const sm = new THREE.AnimationMixer(sleeper);
  const death = g.animations.find((c) => /death$/i.test(c.name));
  if (death) { const a = sm.clipAction(death); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.play(); sm.setTime(death.duration - 0.01); }
  const sleepRoot = new THREE.Group(); sleepRoot.add(sleeperBody);
  sleepRoot.position.copy(intro.sleepSpot); sleepRoot.rotation.y = Math.PI / 2; hut.add(sleepRoot);
  hut.updateMatrixWorld(true);
  // landing spot: a forearm / hand bone if the rig has one
  let armBone = null;
  sleeper.traverse((o) => { if (!armBone && o.isBone && /(lowerarm|forearm|hand|wrist).*?(r|right)|^(r|right).*(lowerarm|forearm|hand|wrist)/i.test(o.name)) armBone = o; });
  if (!armBone) sleeper.traverse((o) => { if (!armBone && o.isBone && /(lowerarm|forearm|hand|wrist)/i.test(o.name)) armBone = o; });
  const armWorld = new THREE.Vector3();
  if (armBone) armBone.getWorldPosition(armWorld); else new THREE.Box3().setFromObject(sleepRoot).getCenter(armWorld);
  const armLocal = hut.worldToLocal(armWorld.clone());
  armLocal.y = Math.max(armLocal.y, intro.sleepSpot.y + 0.06) + 0.02; // on top of the skin, not inside it

  // intro-only net over the sleeper (shown when coverage > 0)
  const netTex = canvasTexture(64, 64, (c, w) => { c.clearRect(0, 0, w, w); c.strokeStyle = "rgba(255,255,255,.95)"; c.lineWidth = 1.3; for (let k = 0; k <= w; k += 8) { c.beginPath(); c.moveTo(k, 0); c.lineTo(k, w); c.stroke(); c.beginPath(); c.moveTo(0, k); c.lineTo(w, k); c.stroke(); } }, { repeat: true });
  netTex.repeat.set(10, 10);
  const net = new THREE.Mesh(new THREE.BoxGeometry(2.15, 1.1, 1.15), new THREE.MeshStandardMaterial({ color: "#eef4ff", alphaMap: netTex, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
  net.position.set(intro.sleepSpot.x, intro.sleepSpot.y + 0.55, intro.sleepSpot.z); net.visible = false; hut.add(net);
  const netFaceZ = intro.sleepSpot.z + 0.575;

  // dust motes drifting in the lamplight
  const DUST = 260, dp = new Float32Array(DUST * 3);
  for (let k = 0; k < DUST; k++) dp.set([(r() - 0.5) * 2.6, 1.1 + r() * 1.8, (r() - 0.5) * 2.6], k * 3);
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute("position", new THREE.BufferAttribute(dp, 3));
  const dustMat = new THREE.PointsMaterial({ color: "#ffd9a0", size: 0.006, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const dust = new THREE.Points(dustGeo, dustMat); hut.add(dust);

  const mos = buildMosquito();
  mos.group.visible = false; hut.add(mos.group);

  // overlay: letterbox, caption, skip button
  const veil = document.createElement("div"); veil.className = "intro-veil"; veil.hidden = true;
  veil.innerHTML = `<div class="lb top"></div><div class="lb bottom"></div><p class="intro-cap"></p><button type="button" class="intro-skip">Skip intro ›</button>`;
  stage.append(veil);
  const cap = veil.querySelector(".intro-cap");

  let tl = null, running = false, resolveFn = null;

  function finish() {
    if (!running) return;
    running = false;
    if (tl) tl.kill();
    mos.group.visible = false; net.visible = false; dustMat.opacity = 0;
    lampLight.intensity = 2.2;
    setDOF(false); setNear(0.1);
    camera.position.copy(overview.pos); controls.target.copy(overview.target); camera.lookAt(overview.target);
    controls.enabled = true; controls.update();
    stage.classList.remove("intro-on");
    veil.classList.add("out"); setTimeout(() => { veil.hidden = true; veil.classList.remove("out"); }, 600);
    if (resolveFn) resolveFn();
  }
  veil.querySelector(".intro-skip").addEventListener("click", finish);

  /** Plays the intro; resolves when it ends (or is skipped). */
  function play({ nets }) {
    if (!gsap || running) return Promise.resolve();
    running = true;
    return new Promise((resolve) => {
      resolveFn = resolve;
      controls.enabled = false;
      stage.classList.add("intro-on"); // hide counts, legend and buttons during the cinematic
      setNear(0.004);
      lampLight.intensity = 3.2;
      net.visible = nets > 0;
      mos.group.visible = true; mos.feed(0); mos.legsLanded(0);
      veil.hidden = false; cap.textContent = "Night. Somewhere in the village, a mosquito is looking for blood.";

      // ---- paths (hut-local coordinates) ----
      const landed = nets > 0
        ? new THREE.Vector3(armLocal.x, armLocal.y + 0.22, netFaceZ + 0.012)    // stopped by the net
        : armLocal.clone();
      const flight = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.25, 2.05, 1.25), new THREE.Vector3(0.45, 1.7, 0.95),
        new THREE.Vector3(armLocal.x + 0.12, landed.y + 0.18, landed.z + 0.25), landed.clone(),
      ]);
      const camStart = nets > 0
        ? new THREE.Vector3(landed.x + 0.07, landed.y + 0.03, landed.z + 0.15)
        : new THREE.Vector3(armLocal.x + 0.06, armLocal.y + 0.06, armLocal.z + 0.13);
      const pullPos = new THREE.CatmullRomCurve3([
        toWorld(camStart), toWorld(new THREE.Vector3(camStart.x * 0.5, 1.75, 0.95)),
        toWorld(new THREE.Vector3(0, 2.2, 1.45)), toWorld(new THREE.Vector3(0, 2.4, 2.6)),
        toWorld(new THREE.Vector3(0, 5.5, 8)), overview.pos.clone(),
      ], false, "centripetal");
      const pullTarget = new THREE.CatmullRomCurve3([
        toWorld(landed), toWorld(new THREE.Vector3(0, 1.6, 0.3)), toWorld(new THREE.Vector3(0, 1.8, -1.0)),
        toWorld(new THREE.Vector3(0, 2.5, -3)), overview.target.clone(),
      ], false, "centripetal");

      const st = { fly: 0, feed: 0, pull: 0, dust: 0, aperture: 0.03 };
      const P = new THREE.Vector3(), Pn = new THREE.Vector3(), look = new THREE.Vector3();
      const placeMosquito = (u) => {
        flight.getPoint(Math.min(1, u), P); flight.getPoint(Math.min(1, u + 0.02), Pn);
        mos.group.position.copy(P);
        if (u < 0.99) { const dir = Pn.sub(P); mos.group.rotation.set(0, Math.atan2(-dir.z, dir.x), Math.atan2(dir.y, Math.hypot(dir.x, dir.z)) * 0.6); }
      };
      placeMosquito(0);
      camera.position.copy(toWorld(camStart)); camera.lookAt(toWorld(flight.getPoint(0.6)));

      tl = gsap.timeline({ onComplete: finish });
      tl.to(st, { dust: 1, duration: 1.2, ease: "sine.out" }, 0)
        .to(st, { fly: 1, duration: 3.4, ease: "sine.inOut" }, 0.2)
        .call(() => { cap.textContent = nets > 0 ? "The net stops it." : "It lands. It feeds."; }, null, 3.6);
      if (nets > 0) { // bump, back off, try again
        tl.to(st, { fly: 0.9, duration: 0.35, ease: "power2.out" }, 3.6).to(st, { fly: 1, duration: 0.45, ease: "power2.in" }, 4.05)
          .to(st, { fly: 0.88, duration: 0.5, ease: "power2.out" }, 4.55);
      } else {
        tl.to(st, { feed: 1, duration: 2.0, ease: "sine.inOut" }, 3.8);
      }
      tl.call(() => { cap.textContent = "One bite at a time, malaria moves through a village."; }, null, 5.6)
        .to(st, { pull: 1, duration: 5.2, ease: "power2.inOut" }, 5.8)
        .to(st, { aperture: 0, dust: 0, duration: 2.4, ease: "sine.in" }, 5.8);

      const clock = new THREE.Clock();
      gsap.ticker.add(function tick() {
        if (!running) { gsap.ticker.remove(tick); return; }
        const t = clock.getElapsedTime();
        placeMosquito(st.fly);
        if (st.fly < 0.999 || nets > 0) { mos.flap(t, 22); mos.legsLanded(0); } else { mos.fold(); mos.legsLanded(1); }
        mos.feed(st.feed);
        dustMat.opacity = 0.75 * st.dust;
        const pos = dust.geometry.attributes.position;
        for (let k = 0; k < DUST; k++) pos.setY(k, 1.1 + ((pos.getY(k) - 1.1 + 0.0006) % 1.8));
        pos.needsUpdate = true;
        flame.scale.setScalar(0.33 + Math.sin(t * 13) * 0.02);
        lampLight.intensity = 3.0 + Math.sin(t * 11) * 0.25;
        mos.group.updateMatrixWorld();
        const mW = mos.group.getWorldPosition(new THREE.Vector3());
        if (st.pull <= 0) {
          camera.position.copy(toWorld(camStart));
          look.copy(mW); camera.lookAt(look);
        } else {
          pullPos.getPoint(st.pull, camera.position);
          pullTarget.getPoint(st.pull, look); camera.lookAt(look);
          if (st.pull > 0.15) setNear(0.1);
        }
        setDOF(st.aperture > 0.0005, camera.position.distanceTo(st.pull > 0 ? look : mW), st.aperture);
      });
    });
  }

  /** Make the intro-only objects visible (or hide them again) so their shaders can be compiled
   *  up front, during the loading screen, instead of stalling the first Play. */
  function prepare(on) { mos.group.visible = on; net.visible = on; dust.visible = true; }

  return { play, skip: finish, prepare, get running() { return running; } };
}
