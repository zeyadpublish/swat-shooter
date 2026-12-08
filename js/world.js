import { asset, HQ_ASSETS, TIER } from './assets.js';
// Procedural urban/industrial arena with PBR (Poly Haven CC0) materials and box colliders.
import * as THREE from 'three';
import { Box, NavGrid } from './physics.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { enterable } from './buildings.js';
import { buildDesert, buildBase } from './maps.js';
import { normCar } from './cars.js';
import { Dress } from './dress.js';
import { Arch } from './arch.js';

export const ARENA = 46;
// dequantize (meshopt / KHR_mesh_quantization) attributes so baked geometries share Float32 layouts and can be merged
function f32(a) { if (a.array instanceof Float32Array && !a.normalized && !a.isInterleavedBufferAttribute) return a; const n = a.count, s = a.itemSize, out = new Float32Array(n * s), get = ['getX', 'getY', 'getZ', 'getW'];
  for (let i = 0; i < n; i++) for (let k = 0; k < s; k++) out[i * s + k] = a[get[k]](i); return new THREE.Float32BufferAttribute(out, s); }
function f32geo(g0) { const g = g0.clone(); for (const k of Object.keys(g.attributes)) { if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k); else g.setAttribute(k, f32(g.attributes[k])); } return g; } // v1.8 fix: dequantise BEFORE applyMatrix4 (int16 / int8 normalised meshopt attributes clamp to [-1, 1] when transformed in place)
// v1.8 breakable classes by kit file
export function brkClass(f) {
  if (/street_lamp/.test(f)) return 'pole'; if (/fire_hydrant|metal_trash_can|old_tyre|trashbag|utility_box|portable_generator|propane_tank|wooden_military_crate/.test(f)) return 'small';
  if (/concrete_road_barrier|^mil_/.test(f)) return 'heavy'; if (/sack_trench/.test(f)) return 'sand';
  if (/_burnt$/.test(f)) return 'wreck'; if (/^sedan|covered_car|police|suv_|^pickup|^van|^ambulance/.test(f)) return 'car'; return null;
}
export const BRK_HP = { pole: 160, small: 40, heavy: 9999, sand: 260, wreck: 9999, car: 380, crate: 45, barrel: 40, container: 9999, stall: 80, palm: 220, tank: 320 };

function scaleBoxUV(geo, w, h, d, tile) {
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0] / tile, uv.getY(i) * dims[f][1] / tile);
  }
  return geo;
}

export class World {
  constructor(scene, renderer, manager) {
    this.scene = scene; this.renderer = renderer; this.manager = manager;
    this.boxes = []; this.meshes = []; this.group = new THREE.Group(); scene.add(this.group);
    this.texLoader = new THREE.TextureLoader(manager);
    this.texCache = {}; this.mats = {};
    this.aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  tex(name, srgb) {
    if (this.texCache[name]) return this.texCache[name];
    const t = this.texLoader.load(asset('assets/tex/' + name + '.webp'));
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = this.aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return (this.texCache[name] = t);
  }
  pbr(set, opts = {}) {
    const key = set + JSON.stringify(opts);
    if (this.mats[key]) return this.mats[key];
    const arm = this.tex(set + '_arm');
    const m = new THREE.MeshStandardMaterial({
      map: this.tex(set + '_diff', true), normalMap: this.tex(set + '_nor_gl'),
      aoMap: arm, roughnessMap: arm, metalnessMap: arm, metalness: opts.metalness ?? 1, roughness: opts.roughness ?? 1,
      color: opts.color ?? 0xffffff, envMapIntensity: opts.env ?? 1,
    });
    m.normalScale.setScalar(opts.normal ?? 1);
    return (this.mats[key] = m);
  }
  addBox(x, z, w, h, d, mat, { y = 0, tile = 2, collide = true, shadow = true, kind = 'concrete' } = {}) {
    const geo = scaleBoxUV(new THREE.BoxGeometry(w, h, d), w, h, d, tile);
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y + h / 2, z);
    m.castShadow = shadow; m.receiveShadow = true; this.group.add(m); this.meshes.push(m);
    if (collide) this.boxes.push(new Box(new THREE.Vector3(x - w / 2, y, z - d / 2), new THREE.Vector3(x + w / 2, y + h, z + d / 2), kind));
    return m;
  }
  container(x, z, rot90, color, y = 0) {
    const L = 6.06, W = 2.44, H = 2.59;
    const w = rot90 ? W : L, d = rot90 ? L : W;
    const mat = this.pbr('corrugated_iron', { color, roughness: 1, normal: 1.4 });
    const shell = this.addBox(x, z, w, H, d, mat, { y, tile: 2.2, kind: 'metal' }); this.addBrk({ cls: 'container', meshes: [shell], box: this.boxes[this.boxes.length - 1], x, y, z, rot: 0, hw: w / 2, hd: d / 2, h: H, kind: 'metal' });
    // dark steel corner posts and rails
    const steel = this.pbr('rusty_metal_02', { color: 0x4a4a4a });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.addBox(x + sx * (w / 2 - 0.08), z + sz * (d / 2 - 0.08), 0.18, H + 0.02, 0.18, steel, { y: y - 0.01, collide: false, tile: 1 });
    for (const yy of [y - 0.01, y + H - 0.14]) for (const s of [-1, 1]) {
      if (rot90) this.addBox(x + s * (w / 2 - 0.05), z, 0.12, 0.16, d + 0.02, steel, { y: yy, collide: false, tile: 1 });
      else this.addBox(x, z + s * (d / 2 - 0.05), w + 0.02, 0.16, 0.12, steel, { y: yy, collide: false, tile: 1 });
    }
  }
  crate(x, z, s = 1.2, y = 0, rot = 0) {
    const m = this.addBox(x, z, s, s, s, this.pbr('plywood', { color: 0xd8c8a8 }), { y, tile: 1.2, kind: 'wood' });
    m.rotation.y = rot; this.addBrk({ cls: 'crate', meshes: [m], box: this.boxes[this.boxes.length - 1], x, y, z, rot, hw: s / 2, hd: s / 2, h: s, kind: 'wood' }); return m;
  }
  barrel(x, z, color, y0 = 0) {
    const geo = new THREE.CylinderGeometry(0.29, 0.29, 0.88, 24);
    const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.82 / 1.4, uv.getY(i) * 0.88 / 1.4);
    const m = new THREE.Mesh(geo, this.pbr('rusty_metal_02', { color })); m.position.set(x, y0 + 0.44, z);
    m.castShadow = m.receiveShadow = true; this.group.add(m); this.meshes.push(m);
    const box = new Box(new THREE.Vector3(x - 0.29, y0, z - 0.29), new THREE.Vector3(x + 0.29, y0 + 0.88, z + 0.29), 'metal'); this.boxes.push(box);
    // v1.8: red barrels are explosive
    this.addBrk({ cls: 'barrel', explosive: color === 0x9e3b2c, meshes: [m], box, x, y: y0, z, rot: 0, hw: 0.29, hd: 0.29, h: 0.88, kind: 'metal' });
    if (color === 0x9e3b2c) { m.material = m.material.clone(); m.material.emissive = new THREE.Color(0x200400); }
  }
  jersey(x, z, rot90, y0 = 0.15) {
    const s = new THREE.Shape();
    s.moveTo(-0.3, 0); s.lineTo(0.3, 0); s.lineTo(0.3, 0.08); s.lineTo(0.12, 0.3); s.lineTo(0.08, 0.81); s.lineTo(-0.08, 0.81); s.lineTo(-0.12, 0.3); s.lineTo(-0.3, 0.08); s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: 3, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1 });
    geo.translate(0, 0, -1.5);
    const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 2, uv.getY(i) / 2);
    const m = new THREE.Mesh(geo, this.pbr('concrete_floor_worn_001', { color: 0xc9c5bd }));
    m.position.set(x, y0, z); if (!rot90) m.rotation.y = Math.PI / 2;
    m.castShadow = m.receiveShadow = true; this.group.add(m); this.meshes.push(m);
    const w = rot90 ? 0.6 : 3, d = rot90 ? 3 : 0.6;
    const box = new Box(new THREE.Vector3(x - w / 2, y0, z - d / 2), new THREE.Vector3(x + w / 2, y0 + 0.81, z + d / 2), 'concrete'); this.boxes.push(box);
    this.addBrk({ cls: 'heavy', meshes: [m], box, x, y: y0, z, rot: rot90 ? 0 : Math.PI / 2, hw: 0.3, hd: 1.5, h: 0.81, kind: 'concrete' });
  }
  // v1.8 destruction: every non-building prop is registered here (see destruct.js for how each class breaks)
  addBrk(r) { r.hp = BRK_HP[r.cls] ?? 100; r.hp0 = r.hp; r.state = 0; (this.breakables = this.breakables || []).push(r); if (r.box) r.box.brk = r; for (const m of r.meshes || []) { if (this.lowShadow && r.cls !== 'container' && r.cls !== 'tank') m.castShadow = false; m.updateMatrix(); r.m0 = r.m0 || []; r.m0.push(m.matrix.clone()); m.matrixAutoUpdate = false; } return r; }
  // ---------------------------------------------------------------- city assets
  async loadCity(gltfLoader) {
    const files = ['street_lamp_01', 'street_lamp_02', 'fire_hydrant', 'metal_trash_can', 'concrete_road_barrier', 'concrete_road_barrier_02', 'covered_car', 'rollershutter_door', 'exterior_aircon_unit', 'trashbag', 'old_tyre', 'utility_box_01', 'utility_box_02', 'propane_tank', 'portable_generator', 'wooden_military_crate', 'fort_tower'];
    const res = await Promise.all(files.map(f => gltfLoader.loadAsync(asset('assets/city/' + f + '.glb'))));
    this.kits = {}; files.forEach((f, i) => { const sc = res[i].scene; sc.updateMatrixWorld(true); this.kits[f] = sc; });
    // v1.4 CC0 props (Quaternius via Poly Pizza): sandbag trenches, burnt-out car, armoured vehicles
    const props = ['sack_trench', 'sack_trench_small'];
    const pr = await Promise.all(props.map(f => gltfLoader.loadAsync(asset('assets/props/' + f + '.glb'))));
    props.forEach((f, i) => { const sc = pr[i].scene; sc.updateMatrixWorld(true); this.kits[f] = sc; sc.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (o.material.metalness > 0.5) o.material.metalness = 0.3; if (f === 'broken_car') { o.material.color.multiply(new THREE.Color(0x5e5650)); o.material.roughness = 0.95; } } }); }); // scorched wrecks
    // v2.0 realistic cars (vinish.dev, CC BY 4.0): PBR clearcoat paint, tinted glass, modelled wheels / lamps / cabins. HQ kits from assets/props, the far LOD
    // from assets/props/lo (lite tiers only have the lite set, which is used everywhere)
    const CAR_FILES = ['police_car', 'police_suv', 'pickup', 'van', 'suv_civ', 'ambulance', 'car_exec', 'car_sport', 'car_hatch', 'car_retro', 'car_muscle', 'mil_mrap', 'mil_truck'];
    const hq = HQ_ASSETS && TIER !== 'low' && TIER !== 'med'; // light tiers (and phones on assets-mobile) take the lite set everywhere
    const NEU = typeof window.Neutralino !== 'undefined'; // the exe ships one car set (the lite one, as assets/props/<f>.glb) to stay under 24 MB
    const sub = HQ_ASSETS && !hq && !NEU ? 'lo/' : '', hiRes = await Promise.all(CAR_FILES.map(f => gltfLoader.loadAsync(asset('assets/props/' + sub + f + '.glb'))));
    // v2.2.1: the phone set (assets-mobile/props, rebuilt textured mid-detail cars) also takes the far LOD; the exe ships one car set (no lo/)
    const loRes = !NEU && (hq || (!HQ_ASSETS && !sub)) ? await Promise.all(CAR_FILES.map(f => gltfLoader.loadAsync(asset('assets/props/lo/' + f + '.glb')))) : null;
    const S = {}; CAR_FILES.forEach((f, i) => { S[f] = hiRes[i].scene; });
    const L = {}; CAR_FILES.forEach((f, i) => { if (loRes) L[f] = loRes[i].scene; });
    const mkKit = (name, f, o = {}) => { this.kits[name] = normCar(S[f].clone(true), o); if (loRes) this.kits[name + '@lo'] = normCar(L[f].clone(true), o); };
    mkKit('police_car', 'police_car'); mkKit('police_suv', 'police_suv');
    mkKit('suv_olive', 'suv_civ', { paint: 0x5d6446, matte: true }); mkKit('suv_tan', 'suv_civ', { paint: 0xb9a27a, matte: true });
    for (const [c, hex] of [['red', 0x8c1b17], ['blue', 0x1f3d63], ['white', 0xd8d6cf], ['tan', 0xb9a27a], ['olive', 0x5d6446], ['black', 0x1c1d20]]) mkKit('pickup_' + c, 'pickup', { paint: hex, matte: c === 'olive' || c === 'tan' });
    for (const [c, hex] of [['white', 0xe2e0da], ['blue', 0x274a73], ['grey', 0x8b9096]]) mkKit('van_' + c, 'van', { paint: hex });
    for (const [c, hex] of [['green', 0x1d4a2e], ['silver', 0xa5a9ae], ['black', 0x1b1c1e], ['red', 0x7a1a1a]]) mkKit('suv_civ_' + c, 'suv_civ', { paint: hex });
    mkKit('ambulance', 'ambulance');
    // civilian sedans / coupes: six paint jobs over five bodies
    [['car_exec', 0x1d3550], ['car_sport', 0x7e1416], ['car_hatch', 0xa9adb2], ['car_retro', 0x3a4a3a], ['car_muscle', 0x1b1c1e], ['car_exec', 0xdcdad4]].forEach(([f, hex], i) => mkKit('sedan_' + i, f, { paint: hex }));
    mkKit('mil_mrap', 'mil_mrap'); mkKit('mil_truck', 'mil_truck');
    const burnt = (src) => { const v = src.clone(true); const dark = new Map(); const gl = []; v.traverse(o => { if (o.isMesh && o.userData.glass) gl.push(o); }); gl.forEach(o => o.parent.remove(o)); v.traverse(o => { if (!o.isMesh) return; let m = dark.get(o.material); if (!m) { m = o.material.clone(); m.color = new THREE.Color(0.07, 0.06, 0.055); m.map = null; m.roughness = 1; m.metalness = 0.1; if ('clearcoat' in m) m.clearcoat = 0; if (m.emissive) m.emissive.set(0); dark.set(o.material, m); } o.material = m; }); v.updateMatrixWorld(true); return v; };
    this.kits.sedan_burnt = burnt(this.kits.sedan_0); this.kits.suv_burnt = burnt(this.kits.suv_olive); this.kits.pickup_burnt = burnt(this.kits.pickup_black); this.kits.van_burnt = burnt(this.kits.van_grey);
    for (const k of Object.keys(this.kits)) if (/^(police|suv_|pickup|van|ambulance|sedan|mil_)/.test(k)) this.kits[k].traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    this.carN = 0;
    this.inst = new Map();
    // v1.5: preload the Desert Town / Military Base texture sets with everything else (no black first frames on a map switch)
    for (const set of ['dense_sand', 'clay_plaster', 'dry_ground_01']) { this.tex(set + '_diff', true); this.tex(set + '_nor_gl'); this.tex(set + '_arm'); }
  }
  car(x, z, rot, opts = {}) { // alternate realistic sedans and tarp-covered cars
    const k = this.carN++;
    if (k % 6 === 2) return this.prop('covered_car', '.', x, z, rot, opts);
    const mix = ['sedan_0', 'pickup_red', 'sedan_1', 'suv_civ_silver', 'sedan_2', 'van_white', 'sedan_3', 'pickup_blue', 'sedan_4', 'suv_civ_green', 'sedan_5', 'suv_civ_black', 'van_blue', 'pickup_white'];
    return this.prop(mix[k % mix.length], '.', x, z, rot, { ...opts, lod: x * x + z * z > 3600 });
  }
  // queue every mesh under `nodes` (relative to `origin` in kit space) for instanced drawing at world matrix M
  // v1.8: a prop / facade module is baked once into one mesh per material (in its origin space): the sedan alone had ~40 parts
  bake(nodes, originM) {
    this.bakeCache = this.bakeCache || new Map(); const ck = nodes.map(n => n.uuid).join() + originM.elements.join();
    let b = this.bakeCache.get(ck); if (b) return b;
    const inv = originM.clone().invert(), byMat = new Map();
    for (const n of nodes) n.traverse(o => { if (!o.isMesh) return; let l = byMat.get(o.material); if (!l) byMat.set(o.material, l = []); l.push(o); });
    b = [];
    for (const [mat, list] of byMat) {
      const geos = list.map(o => { const g = f32geo(o.geometry).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); for (const k of Object.keys(g.attributes)) g.setAttribute(k, f32(g.attributes[k])); if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g.index ? g : g.setIndex([...Array(g.attributes.position.count).keys()]); });
      const m = geos.length > 1 ? mergeGeometries(geos, false) : geos[0];
      if (!m) { for (const o of list) b.push({ mesh: o, M: new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), name: o.name }); continue; }
      m.name = list[0].geometry.name; m.computeBoundingSphere();
      const mesh = new THREE.Mesh(m, mat); mesh.name = list[0].name; b.push({ mesh, M: new THREE.Matrix4(), name: list[0].name });
    }
    this.bakeCache.set(ck, b); return b;
  }
  placeNodes(nodes, originM, M, opts = {}) {
    for (const part of this.bake(nodes, originM)) {
      const o = part.mesh;
      const key = o.uuid + (opts.noShadow || this.lowShadow ? 'n' : '');
      let e = this.inst.get(key); if (!e) { e = { mesh: o, mats: [], shadow: !opts.noShadow && !this.lowShadow && !this.noShadowMesh(o), refs: [] }; this.inst.set(key, e); }
      const mm = new THREE.Matrix4().multiplyMatrices(M, part.M); e.mats.push(mm);
      if (opts.refs) { const r = { e, gi: e.mats.length - 1, base: mm.clone() }; e.refs.push(r); opts.refs.push(r); }
    }
  }
  _oldPlaceNodes(nodes, originM, M, opts = {}) {
    const inv = originM.clone().invert();
    for (const n of nodes) n.traverse(o => {
      if (!o.isMesh) return;
      const key = o.uuid + (opts.noShadow ? 'n' : '');
      let e = this.inst.get(key); if (!e) { e = { mesh: o, mats: [], shadow: !opts.noShadow && !this.noShadowMesh(o), refs: [] }; this.inst.set(key, e); }
      const mm = new THREE.Matrix4().multiplyMatrices(M, inv).multiply(o.matrixWorld); e.mats.push(mm);
      if (opts.refs) { const r = { e, gi: e.mats.length - 1, base: mm.clone() }; e.refs.push(r); opts.refs.push(r); }
    });
  }
  // v1.8: small detail meshes (window frames, trims, bolts) do not cast shadows; facade kits are shadowed by their plaster / brick shells
  noShadowMesh(o) { const n = (o.material && o.material.name || '') + ' ' + (o.name || '') + ' ' + (o.geometry && o.geometry.name || ''); return /facade|trim|objects|windows|glass|frame|sill/i.test(n); } // building shadows come from the solid inner block (one draw)
  // v1.8: instances are split into 36 m cells so the frustum (and the shadow camera) can cull them; breakable props keep a handle
  // (instanced mesh + index + rest matrix) so they can be moved / hidden later
  // v1.8 perf: plain static meshes (road markings, curbs, container rails, trims, merged map parts ...) are merged per
  // material + shadow flag inside 36 m cells (so distance / frustum culling still works). Breakable props stay separate.
  mergeStatic() {
    const keep = new Set(); for (const r of this.breakables) for (const m of r.meshes || []) keep.add(m);
    const cells = new Map(), C = 36;
    for (const o of [...this.group.children]) {
      if (!o.isMesh || o.isInstancedMesh || keep.has(o) || Array.isArray(o.material) || o.children.length || o.userData.keep || o.geometry.morphAttributes && Object.keys(o.geometry.morphAttributes).length) continue;
      o.updateMatrixWorld(true); const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); const c = g.boundingSphere.center.clone().applyMatrix4(o.matrixWorld);
      if (g.boundingSphere.radius > 60) continue; // ground planes etc.
      const k = o.material.uuid + (o.castShadow ? 's' : '') + (o.receiveShadow ? 'r' : '') + '|' + Math.floor(c.x / C) + ',' + Math.floor(c.z / C);
      if (!cells.has(k)) cells.set(k, []); cells.get(k).push(o);
    }
    let removed = 0;
    for (const list of cells.values()) { if (list.length < 2) continue;
      const geos = list.map(o => { const g = f32geo(o.geometry).applyMatrix4(o.matrixWorld); for (const k of Object.keys(g.attributes)) { if (!['position', 'normal', 'uv'].includes(k) && !(k === 'color' && o.material.vertexColors)) g.deleteAttribute(k); else g.setAttribute(k, f32(g.attributes[k])); } if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); if (!g.attributes.normal) g.computeVertexNormals(); return g.index ? g : g.setIndex([...Array(g.attributes.position.count).keys()]); });
      const mg = mergeGeometries(geos, false); geos.forEach(g => g.dispose()); if (!mg) continue;
      const m = new THREE.Mesh(mg, list[0].material); m.castShadow = list[0].castShadow; m.receiveShadow = list[0].receiveShadow; m.renderOrder = list[0].renderOrder; m.userData.merged = true; mg.computeBoundingSphere(); this.group.add(m);
      for (const o of list) { this.group.remove(o); const i = this.meshes.indexOf(o); if (i >= 0) this.meshes[i] = m; removed++; }
    }
    this.meshes = [...new Set(this.meshes)]; this.mergedStatic = removed;
  }
  finalizeInstances() {
    const C = 36;
    for (const e of this.inst.values()) {
      const cells = new Map();
      e.mats.forEach((m, i) => { const k = Math.floor(m.elements[12] / C) + ',' + Math.floor(m.elements[14] / C); let c = cells.get(k); if (!c) cells.set(k, c = []); c.push(i); });
      const where = new Array(e.mats.length);
      for (const ids of cells.values()) {
        const im = new THREE.InstancedMesh(e.mesh.geometry, e.mesh.material, ids.length);
        ids.forEach((gi, li) => { im.setMatrixAt(li, e.mats[gi]); where[gi] = [im, li]; }); im.instanceMatrix.needsUpdate = true;
        im.castShadow = e.shadow; im.receiveShadow = true; im.computeBoundingSphere(); im.userData.shared = true;
        if (e.refs.length) { im.boundingSphere.radius += 8; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); } // moved props stay inside the culling sphere
        this.group.add(im);
      }
      for (const r of e.refs) { [r.im, r.li] = where[r.gi]; }
    }
    this.inst.clear();
  }
  // ----- facade modules
  module(kitName, wallName) {
    const key = kitName + '/' + wallName; this.modCache = this.modCache || {};
    if (this.modCache[key]) return this.modCache[key];
    const kit = this.kits[kitName]; const wall = kit.getObjectByName(wallName);
    if (!wall) { console.warn('missing module', key); return null; }
    const wb = new THREE.Box3().setFromObject(wall);
    const nodes = [wall];
    for (const c of kit.children) {
      if (c === wall || /^(wall_|cornice|crown|dado|base)/.test(c.name)) continue;
      const b = new THREE.Box3().setFromObject(c); const ctr = b.getCenter(new THREE.Vector3());
      if (ctr.x > wb.min.x && ctr.x < wb.max.x && ctr.y > wb.min.y && ctr.y < wb.max.y && ctr.z > wb.max.z - 1.2 && ctr.z < wb.max.z + 0.6) nodes.push(c);
    }
    const origin = new THREE.Matrix4().makeTranslation(wb.min.x, wb.min.y, wb.max.z);
    return (this.modCache[key] = { nodes, origin, width: Math.round(wb.max.x - wb.min.x) });
  }
  trim(kitName, name) { // horizontal trim piece: origin at its min x, min y, z=front plane (z=0)
    const n = this.kits[kitName].getObjectByName(name); if (!n) return null; const b = new THREE.Box3().setFromObject(n);
    return { nodes: [n], origin: new THREE.Matrix4().makeTranslation(b.min.x, b.min.y, 0), width: b.max.x - b.min.x };
  }
  // v1.8 LOD: skyline blocks outside the arena (no collider) are a single textured box on phones / LOW (12 triangles instead of ~40k)
  farMat(kit, seed) {
    this.farMats = this.farMats || {}; const key = kit + (seed % 3); if (this.farMats[key]) return this.farMats[key];
    // v2.2.1: 256 px tile (was 64 px: the blurry, pixelated windows on phones / LOW) with brick / plaster grain, frames, sills, lintels, glass
    const S = 256, c = document.createElement('canvas'); c.width = S; c.height = S; const x = c.getContext('2d'); let rs = seed * 7919 + 13; const R = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
    const wall = kit === 'apt' ? ['#b9a48c', '#a68f78', '#c4b29c'][seed % 3] : ['#8a5a44', '#7a4e3c', '#94644c'][seed % 3];
    x.fillStyle = wall; x.fillRect(0, 0, S, S);
    if (kit !== 'apt') { x.strokeStyle = 'rgba(40,22,14,.28)'; x.lineWidth = 1; for (let y = 0, r = 0; y < S; y += 8, r++) { x.beginPath(); x.moveTo(0, y + .5); x.lineTo(S, y + .5); x.stroke(); for (let bx = (r % 2) * 11; bx < S; bx += 22) { x.beginPath(); x.moveTo(bx + .5, y); x.lineTo(bx + .5, y + 8); x.stroke(); } }
      for (let k = 0; k < 260; k++) { x.fillStyle = `rgba(${R() < .5 ? '255,220,190' : '30,15,10'},${.05 + R() * .07})`; x.fillRect((R() * 12 | 0) * 22 - (R() < .5 ? 11 : 0), (R() * 32 | 0) * 8 + 1, 21, 7); } }
    else for (let k = 0; k < 1400; k++) { x.fillStyle = `rgba(${R() < .5 ? '255,255,255' : '0,0,0'},${.03 + R() * .05})`; x.fillRect(R() * S, R() * S, 1 + R() * 2, 1 + R() * 2); }
    x.fillStyle = 'rgba(0,0,0,.28)'; x.fillRect(0, S - 12, S, 12); x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(0, S - 14, S, 2); // floor band / cornice line
    for (const wx of [26, 154]) { const ww = 76, wy = 52, wh = 124;
      x.fillStyle = kit === 'apt' ? 'rgba(255,255,255,.22)' : 'rgba(210,190,170,.35)'; x.fillRect(wx - 7, wy - 12, ww + 14, 10); // lintel
      x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(wx - 4, wy - 2, ww + 8, wh + 4); // reveal shadow
      const gl = x.createLinearGradient(wx, wy, wx + ww * .6, wy + wh); gl.addColorStop(0, '#5d7286'); gl.addColorStop(.45, '#26323e'); gl.addColorStop(1, '#141a20'); x.fillStyle = gl; x.fillRect(wx, wy, ww, wh);
      x.fillStyle = 'rgba(200,220,240,.16)'; x.beginPath(); x.moveTo(wx, wy + wh * .55); x.lineTo(wx + ww * .55, wy); x.lineTo(wx + ww * .8, wy); x.lineTo(wx, wy + wh * .85); x.fill(); // sky reflection
      if (R() < .35) { x.fillStyle = 'rgba(236,228,206,.55)'; x.fillRect(wx + 3, wy + 3, ww - 6, wh * (.25 + R() * .4)); } // blind
      x.fillStyle = '#e9e4da'; x.fillRect(wx - 2, wy - 2, ww + 4, 4); x.fillRect(wx - 2, wy + wh - 2, ww + 4, 4); x.fillRect(wx - 2, wy, 4, wh); x.fillRect(wx + ww - 2, wy, 4, wh); x.fillRect(wx + ww / 2 - 2, wy, 4, wh); x.fillRect(wx, wy + wh * .42, ww, 3); // frame + mullions
      x.fillStyle = 'rgba(255,255,255,.4)'; x.fillRect(wx - 9, wy + wh + 2, ww + 18, 6); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(wx - 9, wy + wh + 8, ww + 18, 4); } // sill
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    return (this.farMats[key] = new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }));
  }
  building(x0, z0, x1, z1, floors, kit, seed = 1, collide = true) { // v2.0: procedural PBR architecture (arch.js)
    if (!collide && this.lite) return this.buildingKit(x0, z0, x1, z1, floors, kit, seed, collide);
    const styles = kit === 'apt' ? ['tenement', 'stucco', 'oldbrick', 'tenement'] : ['office', 'warehouse', 'oldbrick', 'office'];
    return this.arch.building(x0, z0, x1, z1, floors, styles[seed % styles.length], seed, collide, { kit });
  }
  buildingKit(x0, z0, x1, z1, floors, kit, seed = 1, collide = true) { // v1.9 Poly Haven facade-kit buildings (kept for reference, no longer used except far skyline boxes)
    if (!collide && this.lite) { const H = floors * 3, w = x1 - x0, d = z1 - z0, g = new THREE.BoxGeometry(w, H, d); const uv = g.attributes.uv;
      const dims = [[d, H], [d, H], [w, d], [w, d], [w, H], [w, H]]; for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0] / 3, uv.getY(i) * dims[f][1] / 3); }
      const m = new THREE.Mesh(g, this.farMat(kit, seed)); m.position.set((x0 + x1) / 2, H / 2, (z0 + z1) / 2); m.receiveShadow = true; this.group.add(m); this.buildings.push({ x0, z0, x1, z1, H, c: false }); return; }
    let s = seed * 9301 + 49297; const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    const K = kit === 'apt' ? 'modular_urban_apartments_facade' : 'modular_factory_facade';
    const ground = kit === 'apt'
      ? ['wall_door_centered_large_01', 'wall_standard_standard_01', 'wall_door_centered_small_01', 'wall_standard_standard_01', 'wall_door_centered_small_02', 'wall_standard_standard_01']
      : ['wall_door_recessed_large_01', 'wall_standard_standard_01', 'wall_door_recessed_small_01', 'wall_door_garage_door_01', 'wall_standard_standard_01', 'wall_door_centered_small_01'];
    const upperSets = kit === 'apt'
      ? [['wall_window_centered_large_01', 'wall_window_centered_large_02'], ['wall_window_centered_double_01', 'wall_window_centered_double_02'], ['wall_window_centered_small_01', 'wall_window_centered_small_02'], ['wall_door_window_small_01', 'wall_window_centered_large_01'], ['wall_window_offset_small_01', 'wall_window_offset_small_03']]
      : [['wall_window_centered_large_01', 'wall_window_centered_large_02'], ['wall_window_tall_large_01', 'wall_window_tall_large_02'], ['wall_window_centered_medium_01', 'wall_window_centered_medium_02'], ['wall_window_centered_double_01', 'wall_window_centered_double_02'], ['wall_window_tall_small_01', 'wall_window_tall_small_02']];
    const upper = upperSets[(rnd() * upperSets.length) | 0];
    const H = floors * 3;
    const faces = [
      { len: x1 - x0, at: (i) => new THREE.Vector3(x0 + i, 0, z1), rot: 0 },
      { len: x1 - x0, at: (i) => new THREE.Vector3(x1 - i, 0, z0), rot: Math.PI },
      { len: z1 - z0, at: (i) => new THREE.Vector3(x1, 0, z1 - i), rot: Math.PI / 2 },
      { len: z1 - z0, at: (i) => new THREE.Vector3(x0, 0, z0 + i), rot: -Math.PI / 2 },
    ];
    const q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
    const corn = this.trim(K, kit === 'apt' ? 'cornice_standard_standard_01' : 'cornice02_standard_standard_01');
    const crown = this.trim(K, 'crown_standard_standard_01');
    for (const f of faces) {
      q.setFromAxisAngle(up, f.rot);
      for (let fl = 0; fl < Math.min(floors, this.floorCap); fl++) { // v1.8 LOW: only the street-level floor is modelled, the floors above are a textured shell
        let u = 0;
        while (u < f.len - 0.01) {
          let name = fl === 0 ? ground[(rnd() * ground.length) | 0] : upper[fl % 2];
          let m = this.module(K, name);
          if (!m || u + m.width > f.len + 0.01) m = this.module(K, fl === 0 ? 'wall_standard_standard_01' : upper[0]);
          const p = f.at(u); p.y = fl * 3;
          this.placeNodes(m.nodes, m.origin, new THREE.Matrix4().compose(p, q, one), { noShadow: !collide });
          u += m.width;
        }
        if (fl > 0 && corn) for (let u2 = 0; u2 < f.len - 0.01; u2 += 3) { const p = f.at(u2); p.y = fl * 3 - 0.1; this.placeNodes(corn.nodes, corn.origin, new THREE.Matrix4().compose(p, q, one)); }
      }
      if (crown && !this.lowShadow) for (let u2 = 0; u2 < f.len - 0.01; u2 += 3) { const p = f.at(u2); p.y = H; this.placeNodes(crown.nodes, crown.origin, new THREE.Matrix4().compose(p, q, one), { noShadow: true }); }
    }
    if (floors > this.floorCap) { const C3 = this.floorCap * 3, w = x1 - x0, d = z1 - z0, Hs = H - C3, g = new THREE.BoxGeometry(w + 0.1, Hs, d + 0.1); const uv = g.attributes.uv;
      const dims = [[d, Hs], [d, Hs], [w, d], [w, d], [w, Hs], [w, Hs]]; for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0] / 3, uv.getY(i) * dims[f][1] / 3); }
      const m = new THREE.Mesh(g, this.farMat(kit, seed)); m.position.set((x0 + x1) / 2, C3 + Hs / 2, (z0 + z1) / 2); m.receiveShadow = true; this.group.add(m); }
    // corner piers
    const pier = this.kits[K].getObjectByName(kit === 'apt' ? 'wall_pier_corner_01' : 'wall_pier_corner_01');
    if (pier) {
      const pb = new THREE.Box3().setFromObject(pier); const pc = pb.getCenter(new THREE.Vector3());
      const po = new THREE.Matrix4().makeTranslation(pc.x, pb.min.y, pc.z);
      for (const [cx, cz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) for (let fl = 0; fl < Math.min(floors, this.floorCap); fl++) this.placeNodes([pier], po, new THREE.Matrix4().makeTranslation(cx, fl * 3, cz));
    }
    // interior blocker (dark rooms behind the glass) + roof
    const inner = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 - 0.7, H - 0.05, z1 - z0 - 0.7), this.interiorMat || (this.interiorMat = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 1 })));
    inner.position.set((x0 + x1) / 2, H / 2, (z0 + z1) / 2); inner.castShadow = collide; this.group.add(inner);
    const roof = this.addBox((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0 - 0.1, 0.3, z1 - z0 - 0.1, this.pbr('concrete_floor_worn_001', { color: 0x9a968e }), { y: H - 0.2, tile: 4, collide: false });
    roof.castShadow = true;
    if (collide) this.boxes.push(new Box(new THREE.Vector3(x0, 0, z0), new THREE.Vector3(x1, H, z1), 'concrete'));
    this.buildings.push({ x0, z0, x1, z1, H, c: collide, kit, floors });
  }
  // generic prop from a kit: select nodes, recentre on footprint, instance + collider
  prop(file, filter, x, z, rot = 0, { y = 0, collide = true, kind = 'metal', shadow = true, pad = 0, scale = 1, lod = false } = {}) {
    if (/^street_lamp/.test(file) && this.lampSites) this.lampSites.push([x, z, rot]);
    const kn = lod && this.kits[file + '@lo'] ? file + '@lo' : file; // v2.0: far parked cars use the lite LOD kit
    const kit = this.kits[kn]; this.propCache = this.propCache || {};
    const key = kn + '|' + filter;
    let pc = this.propCache[key];
    if (!pc) {
      const nodes = kit.children.filter(c => typeof filter === 'string' ? new RegExp(filter).test(c.name) : true);
      const b = new THREE.Box3(); nodes.forEach(n => b.expandByObject(n));
      const ctr = b.getCenter(new THREE.Vector3());
      pc = this.propCache[key] = { nodes, origin: new THREE.Matrix4().makeTranslation(ctr.x, b.min.y, ctr.z), size: b.getSize(new THREE.Vector3()) };
    }
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot);
    const cls = brkClass(file), refs = cls ? [] : null;
    this.placeNodes(pc.nodes, pc.origin, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(scale, scale, scale)), { noShadow: !shadow, refs });
    let box = null;
    if (collide) {
      const hw = pc.size.x / 2 + pad, hd = pc.size.z / 2 + pad, c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
      const ex = Math.max(0.16, hw * c + hd * s), ez = Math.max(0.16, hw * s + hd * c); // v1.8: thin posts (lamps) keep a real collider
      box = new Box(new THREE.Vector3(x - ex, y, z - ez), new THREE.Vector3(x + ex, y + pc.size.y, z + ez), kind); this.boxes.push(box);
    }
    if (cls) this.addBrk({ cls, file, refs, box, x, y, z, rot, hw: pc.size.x / 2, hd: pc.size.z / 2, h: pc.size.y, kind });
    return pc.size;
  }
  stripe(x, z, w, d, mat, rot = 0) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.set(-Math.PI / 2, 0, rot); m.position.set(x, 0.006, z); m.receiveShadow = true; this.group.add(m);
  }

  // v1.5: several maps. build() tears down the previous one and builds the requested map (city / desert / base).
  clear() {
    for (const o of [...this.group.children]) { this.group.remove(o); if (o.isInstancedMesh) o.dispose(); else if (o.geometry && !o.userData.shared) o.geometry.dispose(); }
    this.boxes = []; this.meshes = []; this.buildings = []; this.doorSites = []; this.breakables = []; this.floorRects = []; this.carN = 0; this.inst = new Map();
  }
  build(opts = {}) {
    this.lite = !!opts.lite; this.lowShadow = !!opts.lowShadow; this.floorCap = this.lowShadow ? 1 : (opts.floorCap || 99); /* v1.8.1: phones on HIGH / ULTRA model 2 / 3 floors, the rest is the textured shell */ const map = opts.map || 'city'; this.geo = map === 'night' ? 'city' : map;
    this.clear(); this.mapId = map; this.lampSites = []; this.winSites = []; this.dress = new Dress(this); this.arch = new Arch(this);
    this.env = { sun: 0xfff0dc, sunI: 3.2, fogD: 0.0065, fogTint: null, hemiSky: 0xc4d4e8, hemiGround: 0x74665a, hemiI: 0.55, envI: 0.85, bgI: 0.9, exposure: null, minimap: { bg: '#2b3036', roads: true, hi: '#8b9097', lo: '#626870' } };
    if (this.geo === 'desert') buildDesert(this); else if (this.geo === 'base') buildBase(this); else this.buildCity();
    this.finalizeInstances(); this.mergeStatic();
    this.nav = new NavGrid(this.boxes, ARENA, 1, 0.55);
    // never spawn anything inside a collider
    const snap = (v) => { const c = this.nav.nearestFree(...this.nav.toCell(v.x, v.z)); if (!c) return v; const w = this.nav.toWorld(c[0], c[1]); const [i, j] = this.nav.toCell(v.x, v.z); return c[0] === i && c[1] === j ? v : w; };
    this.enemySpawns = this.enemySpawns.map(snap); this.medkitSpots = this.medkitSpots.map(snap);
    this.teamSpawns = this.teamSpawns.map(t => t.map(([x, z]) => { const v = snap(new THREE.Vector3(x, 0, z)); return [v.x, v.z]; }));
  }
  buildCity() {
    const A = ARENA;
    const RW = 6, SW = 9.5; // road half-width, sidewalk outer edge
    // ground: asphalt everywhere (+ collider for bullet impacts)
    const gsz = 420;
    const ggeo = new THREE.PlaneGeometry(gsz, gsz); ggeo.rotateX(-Math.PI / 2);
    const uv = ggeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * gsz / 6, uv.getY(i) * gsz / 6);
    const ground = new THREE.Mesh(ggeo, this.pbr('asphalt_02', { color: 0x9a9a9a })); ground.receiveShadow = true; this.group.add(ground);
    this.boxes.push(new Box(new THREE.Vector3(-gsz / 2, -1, -gsz / 2), new THREE.Vector3(gsz / 2, 0, gsz / 2), 'concrete'));
    // raised sidewalks / blocks (one slab per quadrant) with concrete curbs
    const pav = this.pbr('square_concrete_pavers', { color: 0xc4c4c4 });
    const curb = this.pbr('concrete_floor_worn_001', { color: 0xc8c4bc });
    const far = 200;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const cx = sx * (RW + far) / 2, cz = sz * (RW + far) / 2;
      this.addBox(cx, cz, far - RW, 0.15, far - RW, pav, { tile: 2, kind: 'concrete' });
      this.addBox(sx * (RW + 0.15), cz, 0.3, 0.17, far - RW, curb, { tile: 1.5, collide: false });
      this.addBox(cx, sz * (RW + 0.15), far - RW, 0.17, 0.3, curb, { tile: 1.5, collide: false });
    }
    // road markings
    const white = new THREE.MeshStandardMaterial({ color: 0xe8e8e2, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2 });
    const yellow = new THREE.MeshStandardMaterial({ color: 0xd8b02a, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2 });
    for (let t = 12; t < 160; t += 6) for (const s of [-1, 1]) { this.stripe(0, s * t, 0.15, 3, yellow); this.stripe(s * t, 0, 3, 0.15, yellow); }
    for (const s of [-1, 1]) {
      for (let k = -5; k <= 5; k++) { this.stripe(k * 1.0, s * 8, 0.5, 3, white); this.stripe(s * 8, k * 1.0, 3, 0.5, white); }
      this.stripe(s > 0 ? 3 : -3, s * 10, 6, 0.4, white); this.stripe(s * 10, s > 0 ? -3 : 3, 0.4, 6, white);
    }
    // ------------- buildings: inner blocks
    // v1.4: three enterable buildings (doors, windows, upper floor, roof access) + the facade blocks
    enterable(this, { x0: -27, z0: -30, x1: -9, z1: -9, floors: 2, color: 0xf4e6cc,
      doors: [{ side: 'e', at: -15.5 }, { side: 's', at: -22.5 }, { side: 'w', at: -19.5 }, { side: 'n', at: -13.5 }],
      stairs: [{ x: -25.0, z: -27.2, dir: 'z+' }, { x: -10.0, z: -11.8, dir: 'z-' }], split: 'x', splitAt: -18, splitDoors: [-13.5, -24.5] });
    this.building(-45, -30, -30, -9, 6, 'fac', 2);
    enterable(this, { x0: 30, z0: -45, x1: 45, z1: -33, floors: 2, color: 0xe6e2da,
      doors: [{ side: 's', at: 33.5 }, { side: 's', at: 41.5 }, { side: 'w', at: -38.5 }],
      stairs: [{ x: 44.0, z: -43.4, dir: 'z+' }, { x: 31.4, z: -44.0, dir: 'x+' }], split: 'x', splitAt: 38, splitDoors: [-39.5] });
    this.building(9, 9, 33, 24, 5, 'apt', 4);
    enterable(this, { x0: 9, z0: 33, x1: 27, z1: 45, floors: 2, color: 0xf6dcc4,
      doors: [{ side: 'w', at: 38.5 }, { side: 'n', at: 14.5 }, { side: 'n', at: 22.5 }],
      stairs: [{ x: 25.6, z: 44.0, dir: 'x-' }, { x: 10.4, z: 44.0, dir: 'x+' }], split: 'x', splitAt: 18, splitDoors: [36.5, 41.5] });
    // perimeter ring (forms the arena boundary) and street arms (visual depth)
    let seed = 10;
    for (const s of [-1, 1]) {
      const zA = s < 0 ? -63 : 45, zB = s < 0 ? -45 : 63;
      this.building(-63, zA, -36, zB, 5 + (seed % 3), seed++ % 2 ? 'apt' : 'fac', seed);
      this.building(-36, zA, -9, zB, 4 + (seed % 4), seed++ % 2 ? 'apt' : 'fac', seed);
      this.building(9, zA, 36, zB, 6 + (seed % 3), seed++ % 2 ? 'apt' : 'fac', seed);
      this.building(36, zA, 63, zB, 4 + (seed % 3), seed++ % 2 ? 'apt' : 'fac', seed);
      const xA = s < 0 ? -63 : 45, xB = s < 0 ? -45 : 63;
      this.building(xA, -45, xB, -9, 5 + (seed % 3), seed++ % 2 ? 'apt' : 'fac', seed);
      this.building(xA, 9, xB, 45, 4 + (seed % 4), seed++ % 2 ? 'apt' : 'fac', seed);
      // arms beyond the ring
      for (const [a0, a1] of (this.lite ? [[66, 87]] : [[66, 87], [90, 114]])) {
        const lo = s < 0 ? -a1 : a0, hi = s < 0 ? -a0 : a1;
        this.building(-30, lo, -9, hi, 5 + (seed % 4), seed++ % 2 ? 'apt' : 'fac', seed, false);
        this.building(9, lo, 30, hi, 6 + (seed % 3), seed++ % 2 ? 'apt' : 'fac', seed, false);
        this.building(lo, -30, hi, -9, 4 + (seed % 4), seed++ % 2 ? 'apt' : 'fac', seed, false);
        this.building(lo, 9, hi, 30, 5 + (seed % 3), seed++ % 2 ? 'apt' : 'fac', seed, false);
      }
      if (!this.lite) this.building(-24, s < 0 ? -144 : 120, 24, s < 0 ? -120 : 144, 9, seed++ % 2 ? 'apt' : 'fac', seed, false);
      if (!this.lite) this.building(s < 0 ? -144 : 120, -24, s < 0 ? -120 : 144, 24, 8, seed++ % 2 ? 'apt' : 'fac', seed, false);
    }
    this.dress.city(); // v1.9 fire escapes, awnings, signs, balconies, roof plant, downpipes
    // gap fillers in the ring corners where roads leave
    // ------------- road-end barricades + invisible walls
    for (const s of [-1, 1]) {
      for (let k = -4; k <= 4; k++) {
        this.prop('concrete_road_barrier', 'concrete_road_barrier$', k * 1.6, s * 44, 0, { kind: 'concrete' });
        this.prop('concrete_road_barrier', 'concrete_road_barrier$', s * 44, k * 1.6, Math.PI / 2, { kind: 'concrete' });
      }
      this.prop(s > 0 ? 'police_car' : 'police_suv', '.', 3.5, s * 40.6, 0.25 * s + Math.PI / 2, { kind: 'metal' });
      this.prop('covered_car', '.', s * 41, -3.5, Math.PI / 2 + 0.2, { kind: 'metal' });
      this.boxes.push(new Box(new THREE.Vector3(-9.5, 0, s > 0 ? 44.5 : -46), new THREE.Vector3(9.5, 6, s > 0 ? 46 : -44.5), 'concrete'));
      this.boxes.push(new Box(new THREE.Vector3(s > 0 ? 44.5 : -46, 0, -9.5), new THREE.Vector3(s > 0 ? 46 : -44.5, 6, 9.5), 'concrete'));
    }
    // ------------- street furniture along sidewalks
    for (const s of [-1, 1]) for (let t = -40; t <= 40; t += 14) {
      if (Math.abs(t) < 12) continue;
      this.prop('street_lamp_01', '.', s * 8.8, t, s > 0 ? -Math.PI / 2 : Math.PI / 2, { y: 0.15, pad: -0.2 });
      this.prop('street_lamp_01', '.', t, s * 8.8, s > 0 ? Math.PI : 0, { y: 0.15, pad: -0.2 });
    }
    for (const [x, z] of [[7.2, -14], [-7.2, 17], [16, 7.2], [-22, -7.2], [7.2, 30], [-30, 7.2]]) this.prop('fire_hydrant', '^fire_hydrant(?!.*aged)', x, z, 0, { y: 0.15 });
    for (const [x, z, r] of [[8.3, -20, 0], [-8.3, 21, 1], [20, -8.3, 0], [-16, 8.3, 0.5], [8.3, 25, 0], [-12, -8.4, 0]]) this.prop('metal_trash_can', '^metal_trash_can(?!_rust)', x, z, r, { y: 0.15 });
    // parked cars along the curbs
    for (const [x, z, r] of [[-4.6, -18, 0.02], [-4.6, -30, -0.03], [4.6, 22, Math.PI + 0.02], [4.6, 34, Math.PI], [20, 4.6, -Math.PI / 2], [-24, -4.6, Math.PI / 2 + 0.03], [-36, -4.6, Math.PI / 2]])
      this.car(x, z, r, { kind: 'metal' });
    // ------------- NE parking lot
    const lotMat = this.pbr('asphalt_02', { color: 0x7d7d7d });
    const lot = new THREE.Mesh(new THREE.PlaneGeometry(36, 36).rotateX(-Math.PI / 2), lotMat); lot.position.set(27, 0.152, -27); lot.receiveShadow = true;
    { const u = lot.geometry.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 6, u.getY(i) * 6); } this.group.add(lot);
    for (let i = 0; i < 6; i++) this.stripe(14 + i * 3, -18, 0.12, 5, white), this.stripe(14 + i * 3, -36, 0.12, 5, white);
    this.car(15.5, -18, 0.05, { y: 0.15 }); this.car(21.5, -18.3, -0.04, { y: 0.15 }); this.car(27.5, -36, 0.03, { y: 0.15 }); this.car(18.5, -36.2, Math.PI + 0.04, { y: 0.15 }); this.prop('ambulance', '.', 25.2, -18.6, Math.PI, { y: 0.15, kind: 'metal' });
    for (let k = 0; k < 5; k++) this.prop('concrete_road_barrier_02', '.', 16 + k * 1.6, -27, 0, { y: 0.15, kind: 'concrete' });
    this.prop('concrete_road_barrier_02', '.', 34, -24, Math.PI / 2, { y: 0.15, kind: 'concrete' }); this.prop('concrete_road_barrier_02', '.', 34, -25.6, Math.PI / 2, { y: 0.15, kind: 'concrete' });
    this.container(38, -16, true, 0x2f5f8a, 0.15);
    for (const [x, z] of [[40, -28], [40.6, -28.4], [24, -40]]) if (!this.lite) this.prop('old_tyre', '.', x, z, 0, { y: 0.15 + 0.3 * 0, collide: false });
    // ------------- NW back courtyard + alley
    for (const [x, z, r] of [[-28.5, -12, 0], [-28.6, -18, 0.3], [-14, -33, 0.2], [-20, -42, 0], [-40, -33, 0]]) this.prop('metal_trash_can', '^metal_trash_can_rust|^metal_trash_can_rust_', x, z, r, { y: 0.15 });
    for (const [x, z] of [[-28.2, -14], [-29, -21], [-27.6, -24], [-13, -34], [-42, -35], [-41.2, -34.4]]) if (!this.lite) this.prop('trashbag', '.', x, z, Math.random() * 6, { y: 0.15, collide: false });
    this.prop('rollershutter_door', '^rollershutter_door$', -36, -30.05, Math.PI, { y: 0.15, collide: false });
    for (const [x, y, z, r] of [[-30, 5, -18, Math.PI / 2], [9, 4.6, 18, -Math.PI / 2]]) this.prop('exterior_aircon_unit', '^exterior_aircon_unit$', x, z, r, { y, collide: false });
    this.crate(-16, -38); this.crate(-16, -39.3); this.crate(-16.1, -38.6, 1.1, 1.2, 0.3); this.crate(-34, -40, 1.2, 0.15);
    this.container(-36, -38, false, 0x9b3a2e, 0.15);
    this.jersey(-24, -36, true);
    // ------------- SW container yard
    const yard = new THREE.Mesh(new THREE.PlaneGeometry(36, 36).rotateX(-Math.PI / 2), this.pbr('concrete_floor_worn_001', { color: 0xb0aca4 })); yard.position.set(-27, 0.152, 27); yard.receiveShadow = true;
    { const u = yard.geometry.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 9, u.getY(i) * 9); } this.group.add(yard);
    const Y = 0.15;
    this.container(-20, 18, false, 0x9b3a2e, Y); this.container(-20, 18, false, 0x2f5f8a, Y + 2.59);
    this.container(-34, 22, true, 0x3e6b45, Y);
    this.container(-26, 33, false, 0xb36a2a, Y);
    this.container(-38, 38, false, 0x6c5b49, Y); this.container(-38, 38, false, 0x7a7d80, Y + 2.59);
    this.container(-14, 38, true, 0x2f5f8a, Y);
    this.crate(-27, 24, 1.2, Y); this.crate(-25.7, 24.2, 1.2, Y, 0.2); this.crate(-26.4, 24.1, 1.0, Y + 1.2, 0.5);
    this.crate(-40, 14, 1.2, Y); this.crate(-40, 15.3, 1.0, Y);
    for (const [x, z, c] of [[-31, 13, 0x6a7f94], [-31.6, 13.4, 0x6a7f94], [-17, 27, 0x9e3b2c], [-17.6, 27.4, 0x9e3b2c], [-17.2, 28.1, 0x3d5d3a]]) this.barrel(x, z, c, Y);
    this.jersey(-12, 26, true); this.jersey(-30, 29, false); this.jersey(-42, 28, true);
    // ------------- SE back lot
    this.container(39, 16, true, 0xb36a2a, Y); this.container(38, 36, false, 0x3e6b45, Y);
    this.car(31, 29, Math.PI / 2 + 0.1, { y: Y }); this.crate(42, 26, 1.2, Y); this.crate(42, 27.3, 1.2, Y);
    for (const [x, z] of [[34, 10.5], [36, 11.2]]) this.prop('trashbag', '.', x, z, 1, { y: Y, collide: false });
    this.prop('rollershutter_door', '^rollershutter_door$', 33.05, 15, Math.PI / 2, { y: Y, collide: false });
    this.prop('rollershutter_door', 'graffiti', 20, 24.05, 0, { y: Y, collide: false });
    for (let k = 0; k < 4; k++) this.prop('concrete_road_barrier', 'concrete_road_barrier$', 13 + k * 1.6, 28.5, 0, { y: Y, kind: 'concrete' });

    // ------------- v1.4 battlefield cover (all with colliders): sandbag trenches, burnt-out cars, barriers, crates
    const sb = (x, z, r, small) => this.prop(small ? 'sack_trench_small' : 'sack_trench', '.', x, z, r, { y: x * x < 36 || z * z < 36 ? 0 : 0.15, kind: 'sand' });
    sb(-3.2, -13, 0); sb(3.4, 13.5, Math.PI); sb(13, 3.2, Math.PI / 2); sb(-13.5, -3, -Math.PI / 2);
    sb(1.2, -27, 0.1, true); sb(-1.5, 24, 0, true); sb(26, -1.2, Math.PI / 2, true); sb(-25, 1.4, Math.PI / 2, true);
    sb(-20.5, -6.8, 0, true); sb(-12.5, -33, 0); sb(37, -30.5, 0, true); sb(18, 30.5, 0); sb(-6.8, -21.5, Math.PI / 2, true); sb(7.4, 35.2, Math.PI / 2, true);
    const wreck = (x, z, r) => this.prop('sedan_burnt', '.', x, z, r, { kind: 'metal' });
    wreck(-2.3, -34.5, 0.35); wreck(2.8, 20, -0.5); wreck(33, 2.6, 1.9); wreck(-31, -2.2, 1.2);
    this.jersey(3.5, -6.8, false, 0); this.jersey(-6.8, 4, true, 0); this.jersey(-3.2, 30, false, 0); this.jersey(30, -3.6, true, 0);
    this.crate(4.6, -16.5, 1.1, 0, 0.2); this.crate(4.4, -15.4, 1.0, 0, 0.6); this.crate(-4.8, 16.2, 1.2, 0, 0.1); this.crate(-17, 4.8, 1.1, 0, 0.4);
    this.crate(-15.5, -16, 1.2, 0.15, 0.2); this.crate(-23.5, -20, 1.1, 0.15, 0.5); this.crate(36, -41, 1.2, 0.15, 0.1); this.crate(20.5, 38, 1.1, 0.15, 0.3); this.crate(-20, -13.5, 1.0, 3.35, 0.2); this.crate(13, 41.5, 1.1, 3.35, 0.4);
    this.container(-4.2, 41.5, false, 0x55603a, 0); // blocks half of the south road end
    for (const [x, z, c] of [[5, -24, 0x6a7f94], [5.6, -24.4, 0x9e3b2c], [-5.2, 27.5, 0x3d5d3a]]) this.barrel(x, z, c, 0);

    this.playerSpawn = new THREE.Vector3(0, 0, 4);
    this.teamSpawns = [[[-36, -38], [-12, -40], [20, -40], [0, -40], [-28.5, -26], [38, -22]], [[40, 30], [30, 40], [-38, 33], [-20, 42], [0, 40], [-40, 12]]];
    this.vehicleSpawns = [[-3.3, 10, Math.PI], [16, -3.3, -Math.PI / 2]]; this.vehicleKits = ['police_car', 'police_suv'];
    this.points = { extract: new THREE.Vector3(27, 0, -27), defend: new THREE.Vector3(0, 0, 0), hvt: new THREE.Vector3(-22, 0, -20), hvtGuard: [[-22, -24], [-14, -16], [-24, -12]],
      hostages: [[14, 40], [22, 38.5], [21.5, 35]], hostageGuards: [[16, 36], [21, 41.5], [24, 37]], bombs: [[37.5, -39.5]], bombGuards: [[34, -36], [41, -41]] };
    this.medkitSpots = [[0, -22], [22, 0], [-22, 0], [0, 24]].map(([x, z]) => new THREE.Vector3(x, 0, z));
    this.enemySpawns = [[-36, -38], [-12, -40], [38, -22], [20, -40], [40, 30], [30, 40], [-38, 33], [-20, 42], [0, -40], [40, 0], [0, 40], [-40, 0], [-28.5, -26]].map(([x, z]) => new THREE.Vector3(x, 0, z));
  }
}

// Load HDR sky, build PMREM env, derive sun direction + horizon fog colour from the HDR itself.
export function analyzeHDR(tex) {
  const { data, width, height } = tex.image;
  const get = (i) => data instanceof Uint16Array ? THREE.DataUtils.fromHalfFloat(data[i]) : data[i];
  let best = -1, bi = 0, bj = 0; const fog = new THREE.Color(0, 0, 0); let fogN = 0;
  for (let j = 0; j < height; j += 2) for (let i = 0; i < width; i += 2) {
    const k = (j * width + i) * 4; const r = get(k), g = get(k + 1), b = get(k + 2);
    const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (L > best) { best = L; bi = i; bj = j; }
    const v = 1 - (j + 0.5) / height; if (v > 0.5 && v < 0.56) { fog.r += r; fog.g += g; fog.b += b; fogN++; }
  }
  fog.multiplyScalar(1 / Math.max(1, fogN));
  const u = (bi + 0.5) / width, v = 1 - (bj + 0.5) / height;
  const ang = (u - 0.5) * Math.PI * 2; let lat = (v - 0.5) * Math.PI;
  lat = THREE.MathUtils.clamp(lat, THREE.MathUtils.degToRad(38), THREE.MathUtils.degToRad(65));
  const dir = new THREE.Vector3(Math.cos(ang) * Math.cos(lat), Math.sin(lat), Math.sin(ang) * Math.cos(lat)).normalize();
  return { sunDir: dir, fogColor: fog, sunLum: best };
}
