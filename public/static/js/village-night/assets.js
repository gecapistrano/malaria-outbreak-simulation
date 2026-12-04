// Loads every asset of the night village (all CC0, listed in docs/CREDITS.md) with one progress bar.

import * as THREE from "three";
import { GLTFLoader } from "../../vendor/three/addons/loaders/GLTFLoader.js";
import { RGBELoader } from "../../vendor/three/addons/loaders/RGBELoader.js";

const BASE = "/static/assets/";

export const CHARACTERS = ["man", "woman", "woman_casual", "woman_in_dress", "farmer"];
// Only models the scene actually uses. To add one: put it in public/static/assets/models/<id>/<id>.gltf,
// add the id here, place it in world.js, and credit it in docs/CREDITS.md.
const MODELS = ["vintage_oil_lamp", "wooden_bucket_01", "ceramic_pot", "planter_pot_clay",
  "wicker_basket_01", "wooden_stool_01", "stone_fire_pit", "wooden_crate_01", "tree_stump_01", "fern_02"];
const TEXTURES = ["thatch_roof_angled", "bamboo_wall_02", "brown_mud_leaves_01", "dirt", "weathered_planks"];

/**
 * Resolves to { hdr, tex: {id: {map, normalMap, roughnessMap}}, models: {id: gltf}, chars: {id: gltf} }.
 * onProgress(fraction 0..1) drives the loading screen.
 */
export function loadAll(renderer, onProgress) {
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_url, loaded, total) => onProgress(total ? loaded / total : 0);
  const texLoader = new THREE.TextureLoader(manager);
  const gltf = new GLTFLoader(manager);
  const rgbe = new RGBELoader(manager);
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const texture = (path, srgb) => texLoader.loadAsync(path).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
  const pbr = (id) => Promise.all([
    texture(`${BASE}textures/${id}/diff.jpg`, true),
    texture(`${BASE}textures/${id}/nor.jpg`, false),
    texture(`${BASE}textures/${id}/rough.jpg`, false),
  ]).then(([map, normalMap, roughnessMap]) => ({ map, normalMap, roughnessMap }));

  const jobs = {
    hdr: rgbe.loadAsync(`${BASE}hdri/dikhololo_night_1k.hdr`),
    tex: Promise.all(TEXTURES.map((id) => pbr(id).then((v) => [id, v]))).then(Object.fromEntries),
    models: Promise.all(MODELS.map((id) => gltf.loadAsync(`${BASE}models/${id}/${id}.gltf`).then((g) => [id, g]))).then(Object.fromEntries),
    chars: Promise.all(CHARACTERS.map((id) => gltf.loadAsync(`${BASE}characters/${id}.glb`).then((g) => [id, g]))).then(Object.fromEntries),
  };
  return Promise.all(Object.values(jobs)).then((vals) => Object.fromEntries(Object.keys(jobs).map((k, i) => [k, vals[i]])));
}

/**
 * Wrap a skinned character so it stands `height` metres tall. Measures the skeleton (bone world
 * positions) because a skinned mesh's bounding box is unreliable, and scales a wrapper group so
 * the model's own node scales (e.g. 0.02 root x 100 armature in the Quaternius files) stay intact.
 */
export function fitCharacter(obj, height) {
  obj.updateMatrixWorld(true);
  let lo = Infinity, hi = -Infinity;
  const p = new THREE.Vector3();
  obj.traverse((o) => { if (o.isBone) { o.getWorldPosition(p); lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); } });
  const span = hi > lo ? hi - lo : 1;
  const k = height / (span * 1.08); // the head extends a little above the top bone
  const body = new THREE.Group();
  body.add(obj);
  body.scale.setScalar(k);
  body.position.y = -lo * k;          // feet on the ground
  body.userData.k = k;
  return body;
}

/** Small canvas textures generated in code (no download). */
export function canvasTexture(w, h, draw, { srgb = true, repeat = false } = {}) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Soft round glow used for lamp halos and fire. */
export function glowTexture(rgb = "255,190,110") {
  return canvasTexture(128, 128, (g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    r.addColorStop(0, `rgba(${rgb},1)`);
    r.addColorStop(0.25, `rgba(${rgb},.55)`);
    r.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = r; g.fillRect(0, 0, w, w);
  });
}

export function rng(seed) { // mulberry32
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
