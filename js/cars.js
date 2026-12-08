// v1.8 real cars: CC0 Innerscene "Police sedan / Police SUV with generic livery" (decimated by tools/v18cars.mjs) plus the CC0 Innerscene
// sedan. normCar() turns a loaded scene into a kit facing +z with its wheels grouped under pivots ("WheelFront..." / "WheelRear...")
// so the vehicle code can spin / steer them, and tags the glass, lamps, warning lenses and livery meshes for damage / siren effects.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export function normCar(scene, { livery = true, lightbar = true, paint = null, paintMat = /outdoor paint|^paint_/i, matte = false, interior = false } = {}) {
  scene.updateMatrixWorld(true);
  const root = new THREE.Group(); root.name = scene.name || 'car';
  const box = new THREE.Box3().setFromObject(scene), size = box.getSize(new THREE.Vector3());
  // bake every mesh into root space (flat), then orient: length along z, headlamps at +z
  const meshes = []; scene.traverse(o => { if (o.isMesh) meshes.push(o); });
  const holder = new THREE.Group(); root.add(holder);
  for (const o of meshes) { const m = new THREE.Mesh(o.geometry, o.material); m.name = o.name || (o.parent && o.parent.name) || ''; o.matrixWorld.decompose(m.position, m.quaternion, m.scale); holder.add(m); }
  if (size.x > size.z) holder.rotation.y = Math.PI / 2;
  holder.updateMatrixWorld(true);
  const head = holder.children.find(m => /headlamp/i.test(m.name) && !/housing|reflector|emitter/i.test(m.name)); if (head) { const p = new THREE.Box3().setFromObject(head).getCenter(new THREE.Vector3()); if (p.z < 0) { holder.rotation.y += Math.PI; holder.updateMatrixWorld(true); } }
  // recentre on the footprint, wheels on the ground
  const bb = new THREE.Box3().setFromObject(holder), c = bb.getCenter(new THREE.Vector3()); holder.position.set(-c.x, -bb.min.y, -c.z); holder.updateMatrixWorld(true);
  // flatten holder into root (so kit.children are the parts)
  const parts = [...holder.children]; for (const m of parts) { root.attach(m); } root.remove(holder);
  // wheels: group by their key (axle offset + side) under a pivot at the wheel centre
  const groups = new Map();
  for (const m of [...root.children]) { const k = /wheel[\s_]+(-?[\d.]+)[\s_]+(-?1)(?:\b|_)/i.exec(m.name) || /^Axle \d (?:left|right) wheel/i.exec(m.name) || /^(Front|Rear)_(?:tire|rim|spoke|hub|brake)(\.\d+)?/i.exec(m.name) || /^Wheel_[FR][LR]/.exec(m.name); if (!k) continue;
    const ctr = new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3()); const key = Math.sign(ctr.z) + ',' + Math.sign(ctr.x); let gr = groups.get(key); if (!gr) groups.set(key, gr = []); gr.push(m); }
  for (const [key, list] of groups) {
    const b = new THREE.Box3(); list.forEach(m => b.expandByObject(m)); const ctr = b.getCenter(new THREE.Vector3());
    const piv = new THREE.Group(); piv.name = (ctr.z > 0 ? 'WheelFront' : 'WheelRear') + key; piv.position.copy(ctr); root.add(piv); piv.updateMatrixWorld(true);
    for (const m of list) piv.attach(m);
  }
  // tags + options
  const barCache = new Map();
  root.traverse(o => {
    if (!o.isMesh) return; const n = o.name, mn = o.material.name || '';
    if (/glazing|glass|windscreen|rear screen|transparent pane/i.test(n + mn)) o.userData.glass = true;
    const isEm = /^(Em_Red|Em_Blue|Em_White|Em_Cover|Bar_Black)$/i.test(mn);
    if (/warning[ _](optic|lens)|light[ _]bar/i.test(n + ' ' + mn) || isEm) { o.userData.bar = true; if ((/optic$|lens/i.test(n + ' ' + mn) && !/housing|base/i.test(n)) || /^Em_(Red|Blue)$/i.test(mn)) { let bm = barCache.get(o.material); if (!bm) { bm = o.material.clone(); bm.name += ' (bar)'; barCache.set(o.material, bm); } o.material = bm; } if (!lightbar) o.visible = false; }
    if (/livery/i.test(n + mn)) { o.userData.livery = true; if (!livery) o.visible = false; }
    if (/headlamp.*optic|clear optical/i.test(n + ' ' + mn) || (/^headlamp$/i.test(n) && /^lamp$/i.test(mn)) || /^(Lens|Projector|LED)$/i.test(mn)) o.userData.head = true;
    if ((/tail[ _]lamp|red optical lens/i.test(n + ' ' + mn) || /^tail$/i.test(mn) || /^(Lens_Red|LED_Red|Lamp_RedDark)$/i.test(mn)) && !o.userData.bar) o.userData.tail = true;
    if (paint && paintMat.test(mn) && !/black/i.test(mn)) { o.material = o.material.clone(); o.material.color.set(paint); if (o.material.isMeshPhysicalMaterial) { o.material.metalness = matte ? 0.1 : 0.5; o.material.roughness = matte ? 0.7 : 0.32; if (matte) o.material.clearcoat = 0; } else { o.material.roughness = 0.75; o.material.metalness = 0.15; } }
  });
  // v2.0: modelled cabin -> seat behind the wheel. v2.2.2: the wheel itself (all its parts) for the driver's hands, and the front seat
  // (seat materials, when the set has them) for the driver's hip point; the lite set has no seats, so the wheel gives the fallback
  const swl = root.children.filter(m => /^Steering_Wheel/.test(m.name));
  if (swl.length) { const sb = new THREE.Box3(); swl.forEach(m => sb.expandByObject(m)); const c = sb.getCenter(new THREE.Vector3()), sz = sb.getSize(new THREE.Vector3());
    root.userData.seatZ = c.z - 0.5; const W = root.userData.wheel = { x: c.x, y: c.y, z: c.z, r: THREE.MathUtils.clamp(Math.max(sz.x, sz.y) / 2, 0.12, 0.24) };
    const pts = [], v = new THREE.Vector3(); root.updateMatrixWorld(true);
    for (const m of root.children) { if (!m.isMesh || !/seat/i.test(m.material.name || '')) continue; const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); if (v.x > 0.12 && v.z < W.z && v.z > W.z - 1.3) pts.push(v.clone()); } }
    let hy = W.y - 0.26, hz = W.z - 0.52; // no seat mesh (lo set): typical H-point under the wheel
    if (pts.length > 30) { const z1 = Math.max(...pts.map(p => p.z)), top = Math.max(...pts.filter(p => p.z > z1 - 0.15).map(p => p.y)), zb = pts.filter(p => p.y > top + 0.3).map(p => p.z).sort((a, b) => a - b);
      hy = THREE.MathUtils.clamp(top - 0.1, W.y - 0.45, W.y + 0.12); if (zb.length) hz = THREE.MathUtils.clamp(zb[Math.floor(zb.length * 0.9)] + 0.3, W.z - 0.72, W.z - 0.5); }
    root.userData.hip = { x: W.x + 0.04, y: hy, z: hz }; }
  // v2.2.2: modelled front doors (van, ambulance) are tagged so the vehicle can hinge them instead of faking a door
  root.traverse(o => { if (o.isMesh && /^Door_(L|R|Left|Right)(?![a-z])/i.test(o.name)) o.userData.door = 1; });
  if (interior) addInterior(root);
  // hidden meshes are dropped so instancing / baking skips them
  const gone = []; root.traverse(o => { if (o.isMesh && !o.visible) gone.push(o); }); for (const o of gone) o.parent.remove(o);
  root.updateMatrixWorld(true); return root;
}
// the warning lenses (red / blue): materials cloned per vehicle by the caller; returns [redMats, blueMats]
export function barMats(root) {
  const red = [], blue = [];
  root.traverse(o => { if (!o.isMesh || !o.userData.bar) return; const mn = o.material.name || ''; if (/blue/i.test(mn)) blue.push(o.material); else if (/red|warning/i.test(mn)) red.push(o.material); });
  return [red, blue];
}

// v1.9: a cabin for the flat-colour civilian models (the HQ police cars and the ambulance already carry modelled seats and dashboards): floor, dashboard
// with instrument hood, steering wheel on the driver side (+x, matches Vehicle.driverSeat), front bucket seats with headrests, a rear bench. One mesh per material.
let _intMats = null;
function addInterior(root) {
  const front = [], side = [];
  root.traverse(o => { if (o.isMesh && o.userData.glass) (/wind ?screen/i.test(o.name) && !/rear/i.test(o.name) ? front : /rear (wind|screen)/i.test(o.name) ? [] : side).push(o); });
  if (!front.length || !side.length) return;
  const bx = (l) => { const b = new THREE.Box3(); l.forEach(o => b.expandByObject(o)); return b; };
  const fb = bx(front), sb = bx(side), rb = new THREE.Box3().setFromObject(root), hw = (rb.max.x - rb.min.x) / 2;
  const cw = (sb.max.x - sb.min.x) / 2 - 0.07, beltY = sb.min.y, seatTop = Math.min(0.62, beltY - 0.38), zBase = fb.max.z;
  _intMats = _intMats || { dark: new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.8, metalness: 0.05 }), seat: new THREE.MeshStandardMaterial({ color: 0x2c2f33, roughness: 0.95 }), trim: new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: 0.55, metalness: 0.3 }) };
  const parts = { dark: [], seat: [], trim: [] };
  const add = (k, g, x, y, z, rx = 0) => { g.rotateX(rx); g.translate(x, y, z); parts[k].push(g); };
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const dTop = Math.min(beltY - 0.02, fb.min.y + 0.02), dz = zBase - 0.33;
  add('dark', B(cw * 2, 0.06, 0.3), 0, 0.26, (sb.min.z + sb.max.z) / 2); // floor
  add('dark', B(cw * 2, 0.26, 0.5), 0, dTop - 0.13, dz); // dashboard
  add('trim', B(0.5, 0.08, 0.22), hw * 0.36, dTop + 0.03, dz - 0.04); // instrument hood
  add('trim', B(0.2, 0.05, 0.1), 0, dTop - 0.02, dz - 0.1); // centre stack
  add('trim', new THREE.TorusGeometry(0.17, 0.017, 6, 14), hw * 0.36, dTop - 0.02, dz - 0.36, -1.0);
  add('trim', new THREE.CylinderGeometry(0.02, 0.02, 0.3, 5), hw * 0.36, dTop - 0.12, dz - 0.22, 1.2);
  add('trim', B(0.1, 0.5, 0.1), 0, 0.4, dz - 0.62); // centre console
  const zs = zBase - 1.12; root.userData.seatZ = zs;
  for (const sx of [-1, 1]) {
    add('seat', B(0.48, 0.12, 0.5), sx * hw * 0.36, seatTop - 0.06, zs); add('seat', B(0.46, 0.62, 0.1), sx * hw * 0.36, seatTop + 0.28, zs - 0.27, -0.18);
    add('seat', B(0.2, 0.17, 0.08), sx * hw * 0.36, seatTop + 0.66, zs - 0.31, -0.18);
  }
  if (sb.max.z - sb.min.z > 1.7) { const zr = zs - 0.95; add('seat', B(cw * 1.7, 0.12, 0.48), 0, seatTop - 0.06, zr); add('seat', B(cw * 1.7, 0.55, 0.1), 0, seatTop + 0.25, zr - 0.25, -0.15); }
  for (const k of Object.keys(parts)) { if (!parts[k].length) continue; const g = mergeGeometries(parts[k].map(q => q.toNonIndexed()), false); const m = new THREE.Mesh(g, _intMats[k]); m.name = 'Interior ' + k; root.add(m); }
}
