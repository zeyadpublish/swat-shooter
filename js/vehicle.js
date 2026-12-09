// Drivable vehicles. v1.8: real CC0 cars (Innerscene police sedan / police SUV, olive army and tan desert SUV variants,
// see cars.js) replace the v1.4 blocky armoured trucks. Arcade physics: throttle / brake / reverse / handbrake,
// speed-scaled steering, sliding collisions against the box colliders (three circles along the body), curb step-up,
// run-over damage. v1.8 adds: car-vs-car momentum (the car that gets rammed is shoved and spun, both take damage),
// smashing breakable props (destruct.js), staged visible damage (vertex dents, cracked then broken glass, grey smoke,
// black smoke, engine fire), a fireball explosion through the central g.destruct.explode(), working head / tail lamps
// and a flashing siren bar, and a passenger seat whose occupant can shoot out of the window.
// Multiplayer: the host simulates every vehicle (driver input arrives in the clients' state messages) and sends
// compact vehicle states in its snapshots; clients only draw them and request to enter / exit / switch seats.
import * as THREE from 'three';
import { groundHeight, resolveCircle, Box } from './physics.js';
import { icon } from './icons.js';
import { barMats } from './cars.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const SPECS = {
  police_car: { name: 'POLICE CRUISER', hp: 520, max: 27, acc: 11, rev: 7, grip: 0.72, mass: 1, cab: -0.04, seatY: 0.16 },
  police_suv: { name: 'POLICE SUV', hp: 680, max: 24, acc: 9.5, rev: 6.5, grip: 0.64, mass: 1.35, cab: 0.0, seatY: 0.2 },
  suv_olive: { name: 'ARMY SUV', hp: 760, max: 23, acc: 9, rev: 6, grip: 0.62, mass: 1.4, cab: 0.0, seatY: 0.2 },
  pickup_tan: { name: 'DESERT PICKUP', hp: 640, max: 24, acc: 10, rev: 6.5, grip: 0.66, mass: 1.25, cab: 0.04, seatY: 0.2 },
  pickup_olive: { name: 'ARMY PICKUP', hp: 680, max: 24, acc: 10, rev: 6.5, grip: 0.66, mass: 1.3, cab: 0.04, seatY: 0.2 },
  pickup_red: { name: 'PICKUP', hp: 600, max: 25, acc: 10, rev: 6.5, grip: 0.66, mass: 1.2, cab: 0.04, seatY: 0.2 },
  van_white: { name: 'VAN', hp: 640, max: 22, acc: 8, rev: 6, grip: 0.6, mass: 1.5, cab: 0.2, seatY: 0.2 },
  ambulance: { name: 'AMBULANCE', hp: 700, max: 22, acc: 8.5, rev: 6, grip: 0.6, mass: 1.6, cab: 0.18, seatY: 0.22 },
  mil_mrap: { name: 'MRAP', hp: 1400, max: 20, acc: 7, rev: 5, grip: 0.6, mass: 2.2, cab: 0.32, seatY: 0.2 }, // v2.2.2: cab position for the seated driver (not in a map's motor pool yet)
  mil_truck: { name: 'CARGO TRUCK', hp: 1200, max: 19, acc: 6.5, rev: 5, grip: 0.58, mass: 2.6, cab: 0.62, seatY: 0.2 },
  suv_tan: { name: 'DESERT SUV', hp: 700, max: 23, acc: 9, rev: 6, grip: 0.62, mass: 1.35, cab: 0.0, seatY: 0.2 },
};
export const VEH_SPECS = SPECS;
const UPv = new THREE.Vector3(0, 1, 0);
const now = () => performance.now() / 1000;
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
// dents edit vertices: dequantize position / normal to plain Float32 first, and keep normals finite after recomputing
function f32(a) { const n = a.count, s = a.itemSize, out = new Float32Array(n * s), get = ['getX', 'getY', 'getZ', 'getW']; for (let i = 0; i < n; i++) for (let k = 0; k < s; k++) out[i * s + k] = a[get[k]](i); return new THREE.BufferAttribute(out, s); }
// v1.8 perf: merge every static part of the car body per material (wheels, glass, lamps and siren lenses stay separate)
function mergeBody(body) {
  body.updateMatrixWorld(true); const groups = new Map();
  body.traverse(o => { if (!o.isMesh || o.userData.head || o.userData.tail || o.userData.door) return; const par = o.parent && /^Wheel(Front|Rear)/.test(o.parent.name) ? o.parent : body;
    const k = par.uuid + '|' + o.material.uuid + '|' + (o.userData.glass ? 'g' : o.userData.bar ? 'b' : ''); if (!groups.has(k)) groups.set(k, { par, mat: o.material, list: [], ud: { glass: !!o.userData.glass, bar: !!o.userData.bar } }); groups.get(k).list.push(o); });
  for (const { par, mat, list, ud } of groups.values()) { if (list.length < 2) continue; const inv = par.matrixWorld.clone().invert();
    const geos = list.map(o => { const g = o.geometry.clone(); for (const k of Object.keys(g.attributes)) { if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); else g.setAttribute(k, f32(g.attributes[k])); } g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)); /* v1.9 fix: dequantise (meshopt) BEFORE applyMatrix, else quantised vertices were clamped and the cab / doors of merged cars vanished */ if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); if (!g.attributes.normal) g.computeVertexNormals(); return g.index ? g : g.setIndex([...Array(g.attributes.position.count).keys()]); });
    const m = mergeGeometries(geos, false); if (!m) continue; const mesh = new THREE.Mesh(m, mat); mesh.name = list[0].name + '+'; mesh.userData.ownGeo = true; /* v1.8.2: freed with the body (was leaking per map switch) */ if (ud.glass) mesh.userData.glass = true; if (ud.bar) mesh.userData.bar = true; for (const o of list) o.parent.remove(o); par.add(mesh); }
}
// v2.2.3: the tall seat backs / headrests hid the whole driver in the chase cam from behind. Squash everything above the shoulder blades on the seat meshes
// (backrests behind the H-point: front and rear rows) to 40 %, so the head and shoulders show over a low-back seat. Vertex edit on a private f32 copy.
function lowerHeadrests(body) {
  const H = body.userData.hip; if (!H) return; const hs = H.y + 0.34, zc = H.z - 0.1, q = new THREE.Vector3(), inv = new THREE.Matrix4();
  for (const o of body.children) { if (!o.isMesh || o.userData.door || o.userData.glass || !/^seat/i.test(o.material.name) || !o.geometry.attributes.position) continue;
    const g = o.geometry.clone(), pos = f32(g.attributes.position), arr = pos.array; inv.copy(o.matrix).invert(); let n = 0;
    for (let i = 0; i < pos.count; i++) { q.fromBufferAttribute(pos, i).applyMatrix4(o.matrix); if (q.y > hs && q.z < zc) { q.y = hs + (q.y - hs) * 0.4; q.applyMatrix4(inv); arr[i * 3] = q.x; arr[i * 3 + 1] = q.y; arr[i * 3 + 2] = q.z; n++; } }
    if (!n) continue; g.setAttribute('position', pos); if (g.attributes.normal) g.setAttribute('normal', f32(g.attributes.normal)); o.geometry = g; o.userData.ownGeo = true; }
}
function normals(geo) { geo.computeVertexNormals(); const a = geo.attributes.normal.array; for (let i = 0; i < a.length; i += 3) if (!(Number.isFinite(a[i]) && Number.isFinite(a[i + 1]) && Number.isFinite(a[i + 2])) || (a[i] === 0 && a[i + 1] === 0 && a[i + 2] === 0)) { a[i] = 0; a[i + 1] = 1; a[i + 2] = 0; } geo.attributes.normal.needsUpdate = true; }

export class Vehicle {
  constructor(g, idx, kit, x, z, yaw) {
    this.g = g; this.idx = idx; this.home = { x, z, yaw };
    this.root = new THREE.Group(); g.scene.add(this.root);
    this.boxes = [0, 1, 2].map(() => { const b = new Box(new THREE.Vector3(), new THREE.Vector3(), 'metal'); b.owner = this; return b; });
    for (const b of this.boxes) g.world.boxes.push(b);
    this.ev = new THREE.Vector3(); this.yawV = 0;
    this.setKit(kit); this.reset();
  }
  // build the visual from a car kit (per-vehicle materials + body geometry so it can dent / burn on its own)
  setKit(kit) {
    if (this.kit === kit && this.body) return; this.kit = kit; this.spec = SPECS[kit] || (/^pickup/.test(kit) ? SPECS.pickup_red : /^van/.test(kit) ? SPECS.van_white : /^suv_civ/.test(kit) ? SPECS.suv_tan : SPECS.police_car);
    if (this.body) { this.root.remove(this.body); this.body.traverse(o => { if (o.isMesh && o.userData.ownGeo) o.geometry.dispose(); }); for (const [m] of this.mats || []) m.dispose(); }
    const src = this.g.world.kits[kit]; const body = src.clone(true); this.body = body; mergeBody(body); // ~45 meshes -> ~12 draw calls
    lowerHeadrests(body); // v2.2.3: low seat backs so the seated driver shows from straight behind
    this.buildDoors(body); // v2.2.2 hinged front doors (modelled door nodes, else cut out of the body shell)
    const mcache = new Map(); this.mats = []; this.glass = []; this.dentable = []; this.head = []; this.tail = [];
    body.traverse(o => {
      if (!o.isMesh) return; o.castShadow = !o.userData.glass; o.receiveShadow = true;
      let m = o.userData.doorPart && /_DoorTrim$/.test(o.material.name) ? null : mcache.get(o.material); // door-trim clone stays its own material
      if (!m) { m = o.material.clone(); if (!o.userData.doorPart || !/_DoorTrim$/.test(o.material.name)) mcache.set(o.material, m); this.mats.push([m, m.color.clone(), m.emissive ? m.emissive.clone() : null]); } o.material = m;
      if (o.userData.glass) { this.glass.push(o); o.castShadow = false; return; }
      if (o.userData.head) this.head.push(m); if (o.userData.tail) this.tail.push(m);
      const pc = o.geometry.attributes.position.count; if (pc > 300 && !o.userData.doorPart && !/Wheel/.test(o.parent && o.parent.name)) { o.geometry = o.geometry.clone(); o.geometry.setAttribute('position', f32(o.geometry.attributes.position)); if (o.geometry.attributes.normal) o.geometry.setAttribute('normal', f32(o.geometry.attributes.normal)); o.userData.ownGeo = true; this.dentable.push({ o, p0: o.geometry.attributes.position.array.slice(), n0: o.geometry.attributes.normal ? o.geometry.attributes.normal.clone() : null }); }
    });
    this.glassM = this.glass.map(o => o.material);
    for (const m of this.glassM) { m.transparent = true; m.opacity = m.opacity < 0.6 ? m.opacity * 0.62 : m.opacity * 0.85; } // v2.2.3: the seated driver was too dim behind the glass tint
    this.glassM0 = this.glassM.map(m => [m.opacity, m.transparent, m.color.clone()]);
    [this.redM, this.blueM] = barMats(body);
    this.root.add(body);
    // v1.8 fix: measure in kit space (a kit swap on a later map happens while the root is already turned, which swapped hw / hl)
    const q0 = this.root.quaternion.clone(), p0 = this.root.position.clone(); this.root.quaternion.identity(); this.root.position.set(0, 0, 0); this.root.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(body), size = bb.getSize(new THREE.Vector3());
    this.root.quaternion.copy(q0); this.root.position.copy(p0); this.root.updateMatrixWorld(true);
    this.hw = size.x / 2; this.hl = size.z / 2; this.h = size.y;
    if (body.userData.seatZ != null) { this.spec = { ...this.spec, cab: body.userData.seatZ / this.hl }; } // v1.9: seats follow the modelled cabin
    this.wheels = []; body.traverse(o => { if (/^Wheel(Front|Rear)/.test(o.name)) this.wheels.push({ o, q0: o.quaternion.clone(), front: /Front/.test(o.name) }); });
    const wb = this.wheels[0] && new THREE.Box3().setFromObject(this.wheels[0].o); this.wheelR = wb ? Math.max(0.25, (wb.max.y - wb.min.y) / 2) : 0.36;
  }
  reset() {
    this.pos = new THREE.Vector3(this.home.x, 0, this.home.z); this.yaw = this.home.yaw; this.speed = 0; this.steer = 0; this.spin = 0;
    this.hp = this.spec.hp; this.dead = false; this.wreckT = 0; this.driver = null; this.passenger = null; this.input = { th: 0, st: 0, hb: 0 }; this.burnT = 0; this.lastHit = {};
    this.ev.set(0, 0, 0); this.yawV = 0; this.stage = 0; this.dentN = 0;
    this.mats.forEach(([m, c, e]) => { m.color.copy(c); if (e) m.emissive.copy(e); });
    this.glass.forEach(o => { o.visible = true; }); this.glassM.forEach((m, i) => { const [op, tr, c] = this.glassM0[i]; m.opacity = op; m.transparent = tr; m.color.copy(c); });
    for (const d of this.dentable) { const a = d.o.geometry.attributes.position; if (d.dirty) { a.array.set(d.p0); a.needsUpdate = true; if (d.n0) d.o.geometry.setAttribute('normal', d.n0.clone()); d.dirty = false; } }
    this.root.visible = true; this.setDoor('d', 0); this.setDoor('p', 0); this.place();
  }
  get name() { return this.spec.name; }
  get mass() { return this.spec.mass; }
  fwd() { return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  right() { return new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); }
  vel() { return this.fwd().multiplyScalar(this.speed).add(this.ev); }
  occupied() { return this.driver != null || this.passenger != null; }
  seat(s = 'd') { return s === 'p' ? this.passengerSeat() : this.driverSeat().add(new THREE.Vector3(0, 0.45, 0)); }
  // seat side: driver sits on +right in the model (left-hand drive seen from behind the car), the passenger mirrored
  side(s) { return s === 'p' ? -1 : 1; }
  doorPos(s = 'd') { return this.pos.clone().addScaledVector(this.right(), this.side(s) * (this.hw + 0.55)).addScaledVector(this.fwd(), this.hl * this.spec.cab); }
  // v2.2.2 seats by the hip point (H-point): behind and below the modelled steering wheel (all v2.0 kits but the military ones), else from the spec
  seatHipLocal(s = 'd') { const sg = this.side(s);
    const H = this.body && this.body.userData.hip, f = this.g.player && this.g.player.c && this.g.player.c.f, top = (f && f.sitTop && f.sitTop['sit drive']) || 0.9, B = this.doorBox;
    const l = H ? new THREE.Vector3(sg * Math.abs(H.x), H.y, H.z) : new THREE.Vector3(sg * (B ? B.hw : this.hw) * 0.42, this.cabHipY != null ? this.cabHipY : this.h * this.spec.seatY + 0.42, this.cabHipZ != null ? this.cabHipZ : this.hl * this.spec.cab);
    if (H && this.kit === 'ambulance') { l.z += 0.1; l.y -= 0.1; } // v2.2.3: big flat ambulance wheel: sit 10 cm closer / lower so the hands reach it (was ~15 cm off)
    const low = (f && f.sitLow && f.sitLow['sit drive']) || 0.4; l.y = Math.max(l.y, 0.15 + low); // boots stay above the floor pan in low coupes
    if (B && B.seatRoof) l.y = Math.min(l.y, B.seatRoof - 0.06 - top); // never through the roof (tall SWAT helmet in low coupes)
    return l; }
  local2world(l) { this.root.updateMatrixWorld(true); return this.body.localToWorld(l); }
  seatHip(s = 'd') { return this.local2world(this.seatHipLocal(s)); }
  // the player's reference point in a seat (camera pivot, enemy targeting): 0.42 m under the hip, as the crouched pose had it
  driverSeat() { return this.seatHip('d').sub(new THREE.Vector3(0, 0.42, 0)); }
  passengerSeat() { return this.seatHip('p').sub(new THREE.Vector3(0, 0.42, 0)); }
  // hands on the steering wheel rim (10 and 2), world space; null when the kit has no modelled wheel (then the arms rest forward)
  gripPoints() { const W = this.body && this.body.userData.wheel; if (!W) return null; const r = W.r, x = Math.abs(W.x);
    return { l: this.local2world(new THREE.Vector3(x + r * 0.8, W.y + r * 0.3, W.z - 0.05)), r: this.local2world(new THREE.Vector3(x - r * 0.8, W.y + r * 0.3, W.z - 0.05)) }; }
  // v2.2.2 doors: 'd' = +x side (left-hand drive), 'p' = -x. k 0 closed .. 1 open (about 63 degrees, rear edge swings out)
  setDoor(s, k) { const d = this.doors && this.doors[s]; if (!d) return; k = THREE.MathUtils.clamp(k, 0, 1); d.k = k; const e = k * k * (3 - 2 * k); d.piv.rotation.y = -this.side(s) * 1.1 * e;
    if (!d.cut) return; d.piv.visible = k > 0; // cut-out doors: shut = drawn as part of the body (see buildDoors)
    const oD = !!(this.doors.d && this.doors.d.cut && this.doors.d.k > 0), oP = !!(this.doors.p && this.doors.p.cut && this.doors.p.k > 0);
    for (const t of this.doorSplit || []) t.o.geometry.setDrawRange(oD ? t.nD : 0, t.n - (oD ? t.nD : 0) - (oP ? t.nP : 0)); }
  doorK(s) { const d = this.doors && this.doors[s]; return d ? d.k : 0; }
  buildDoors(body) {
    this.doors = {}; body.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(body), hw = Math.max(-bb.min.x, bb.max.x), W = body.userData.wheel;
    let fz = Infinity, rz = -Infinity, wR = 0.36;
    for (const o of body.children) if (/^Wheel(Front|Rear)/.test(o.name)) { const b = new THREE.Box3().setFromObject(o); wR = (b.max.y - b.min.y) / 2; if (/Front/.test(o.name)) fz = Math.min(fz, b.min.z); else rz = Math.max(rz, b.max.z); }
    const hl = (bb.max.z - bb.min.z) / 2, S = SPECS[this.kit] || this.spec;
    // no modelled seats (military trucks): the cab is behind the front-most side window
    let hipZ = body.userData.hip ? body.userData.hip.z : hl * S.cab; this.cabHipZ = null;
    if (!body.userData.hip) { let zmax = -Infinity; const q = new THREE.Vector3(); for (const o of body.children) { if (!o.isMesh || !o.userData.glass) continue; const p = o.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) { q.fromBufferAttribute(p, i).applyMatrix4(o.matrix); if (Math.abs(q.x) > hw * 0.55 && q.z > zmax) zmax = q.z; } }
      if (zmax > -Infinity) hipZ = this.cabHipZ = zmax - 0.62; }
    let zF = W ? W.z + 0.42 : hipZ + 0.9, zR = hipZ - 0.4;
    if (fz < Infinity) zF = Math.min(zF, fz - 0.06); if (rz > -Infinity) zR = Math.max(zR, rz + 0.06);
    // the roof over the front seats
    let roof = -Infinity; const v = new THREE.Vector3();
    for (const o of body.children) { if (!o.isMesh || o.userData.bar || o.userData.door) continue; const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i += 2) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrix); if (Math.abs(v.x) < hw * 0.35 && v.z < zF && v.z > zR && v.y > roof) roof = v.y; } }
    if (roof === -Infinity) roof = bb.max.y * 0.92;
    const yTop = roof - 0.07, yBot = Math.max(0.2, wR * 0.5);
    // the body side at the door (the bounding box includes the mirrors / steps): 97th percentile of |x| at mid door height
    const xs = []; for (const o of body.children) { if (!o.isMesh || o.userData.bar || o.userData.door) continue; const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i += 2) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrix); if (v.z < zF && v.z > zR && v.y > yBot + 0.15 && v.y < yTop - 0.35) xs.push(Math.abs(v.x)); } }
    xs.sort((a, b) => a - b); const sideX = xs.length > 50 ? xs[Math.floor(xs.length * 0.97)] : hw;
    // headroom over the driver's seat, and (no modelled wheel / seats: military trucks) the cab floor under it, by a ray straight down
    const seatX = body.userData.hip ? Math.abs(body.userData.hip.x) : sideX * 0.42; let seatRoof = -Infinity;
    for (const o of body.children) { if (!o.isMesh || o.userData.bar || o.userData.door) continue; const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrix); if (Math.abs(Math.abs(v.x) - seatX) < 0.22 && Math.abs(v.z - hipZ) < 0.3 && v.y > seatRoof) seatRoof = v.y; } }
    if (seatRoof === -Infinity) seatRoof = roof;
    // no modelled wheel / seats (military trucks): the driver's hips go about 0.32 m under the side window sill next to the seat
    this.cabHipY = null;
    if (!body.userData.hip) { let sill = Infinity; for (const o of body.children) { if (!o.isMesh || !o.userData.glass) continue; const p = o.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrix); if (Math.abs(v.x) > sideX * 0.6 && Math.abs(v.z - hipZ) < 0.7 && v.y < sill) sill = v.y; } }
      if (sill < Infinity) this.cabHipY = sill - 0.32; }
    { const hy = body.userData.hip ? body.userData.hip.y : this.cabHipY; if (hy != null && seatRoof < hy + 0.95) seatRoof = roof; } // low-poly hulls: no vertex over the seat, use the roof
    this.doorBox = { zF, zR, yTop, yBot, hw: sideX, roof, seatRoof: seatRoof - 0.04 };
    const mkPiv = (sg, hx, hz) => { const piv = new THREE.Group(), off = new THREE.Group(); piv.name = 'DoorPivot' + (sg > 0 ? 'D' : 'P'); piv.position.set(sg * hx, 0, hz); off.position.set(-sg * hx, 0, -hz); piv.add(off); body.add(piv); return { piv, off, k: 0 }; };
    // modelled doors (van, ambulance): hinge them at their front edge
    for (const o of [...body.children]) { if (!o.isMesh || !o.userData.door) continue;
      const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3()), sg = c.x >= 0 ? 1 : -1, s = sg > 0 ? 'd' : 'p';
      if (!this.doors[s]) this.doors[s] = mkPiv(sg, sg > 0 ? b.max.x : -b.min.x, b.max.z);
      o.userData.doorPart = true; this.doors[s].off.attach(o); }
    // otherwise cut the door out of the shell: triangles in the door box on that side move with a hinge at the front edge
    if (zF - zR < 0.6) return;
    // one pass per body mesh: triangles go to the driver door, the passenger door or the rest. The body keeps ALL of them, ordered
    // [driver door | rest | passenger door], and draws the full range while the doors are shut (no extra draw calls); an opening door
    // trims its block off the draw range and shows its own hinged copy instead.
    const c = new THREE.Vector3(), a = new THREE.Vector3(), b2 = new THREE.Vector3(), want = { d: !this.doors.d, p: !this.doors.p };
    this.doorSplit = [];
    for (const o of [...body.children]) { if (!o.isMesh || o.userData.bar || o.userData.head || o.userData.tail || o.userData.doorPart) continue;
      const geo = o.geometry, p = geo.attributes.position, ix = geo.index ? geo.index.array : null, n = ix ? ix.length : p.count, L = { d: [], p: [] }, rest = [];
      for (let i = 0; i < n; i += 3) { const i0 = ix ? ix[i] : i, i1 = ix ? ix[i + 1] : i + 1, i2 = ix ? ix[i + 2] : i + 2;
        c.fromBufferAttribute(p, i0); a.fromBufferAttribute(p, i1); b2.fromBufferAttribute(p, i2); c.add(a).add(b2).multiplyScalar(1 / 3).applyMatrix4(o.matrix);
        let to = rest;
        if (c.z < zF && c.z > zR && c.y < yTop && c.y > yBot) { const xin = sideX - 0.22 - 0.22 * THREE.MathUtils.clamp((c.y - (yTop - 0.45)) / 0.45, 0, 1);
          // side glass sits inboard of the skin (police SUV ~0.2 m): let the door's side window go with the door, but not the windscreen / roof glass
          const xi = o.userData.glass && c.y < roof - 0.1 ? Math.max(xin - 0.3, sideX * 0.55) : xin;
          if (want.d && c.x > xi) to = L.d; else if (want.p && -c.x > xi) to = L.p; }
        to.push(i0, i1, i2); }
      if (!L.d.length && !L.p.length) continue;
      const mk = (list) => { const g2 = new THREE.BufferGeometry(); for (const k in geo.attributes) g2.setAttribute(k, geo.attributes[k]); g2.setIndex(list); g2.boundingSphere = geo.boundingSphere; return g2; };
      o.geometry = mk([...L.d, ...rest, ...L.p]); o.userData.ownGeo = true; this.doorSplit.push({ o, nD: L.d.length, nP: L.p.length, n: n });
      for (const [s, sg] of [['d', 1], ['p', -1]]) { if (!L[s].length) continue;
        const m = new THREE.Mesh(mk(L[s]), o.material); m.name = o.name + ' (door)'; m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale);
        Object.assign(m.userData, o.userData); m.userData.doorPart = true; m.userData.ownGeo = true;
        // the cut-out's inner door card ('Skin') faces the cabin and is near black: the open door shows it from behind, so use a dark-grey door-trim tint
        if (/^skin/i.test(o.material.name)) { const tm = o.material.clone(); tm.color.set('#4a4d52'); tm.name = o.material.name + '_DoorTrim'; m.material = tm; }
        if (!this.doors[s]) { this.doors[s] = mkPiv(sg, sideX, zF); this.doors[s].cut = true; } this.doors[s].off.add(m); } }
    for (const s of ['d', 'p']) { const d = this.doors[s]; if (d && d.cut) this.addDoorTrim(d, s === 'd' ? 1 : -1); }
  }
  // v2.2.3: the cut-out door's inner card is a bare slab seen from behind when the door is open: add a door-card trim (one vertex-coloured mesh per door,
  // only drawn while the door is open): lower panel, armrest, pull handle and a window frame
  addDoorTrim(d, sg) {
    const db = this.doorBox, v = new THREE.Vector3(), xs = [];
    for (const o of d.off.children) { if (!o.isMesh || o.userData.glass || !/^skin/i.test(o.material.name)) continue; const P = o.geometry.attributes.position, ix = o.geometry.index.array; o.updateMatrix();
      for (let i = 0; i < ix.length; i += 5) { v.fromBufferAttribute(P, ix[i]).applyMatrix4(o.matrix); if (v.y > db.yBot + 0.25 && v.y < db.yTop - 0.5) xs.push(Math.abs(v.x)); } }
    if (xs.length < 8) return; xs.sort((a, b) => a - b); const ix = xs[Math.floor(xs.length * 0.4)] - 0.012, H = db.yTop - db.yBot, ys = db.yBot + H * 0.55;
    const z0 = db.zR + 0.06, z1 = db.zF - 0.06, zl = z1 - z0, pos = [], col = [], idx = [], c = new THREE.Color();
    const box = (zc, yc, zs, ys2, dx, hex) => { const g = new THREE.BoxGeometry(0.05 * dx + 0.002, ys2, zs); g.translate(sg * (ix - 0.025 * dx), yc, zc); c.set(hex); const b = pos.length / 3, P = g.attributes.position;
      for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); col.push(c.r, c.g, c.b); } for (const k of g.index.array) idx.push(b + k); g.dispose(); };
    box((z0 + z1) / 2, db.yBot + (ys - db.yBot) * 0.42, zl, (ys - db.yBot) * 0.62, 0.5, '#555960');       // lower card panel
    box((z0 + z1) / 2, ys - 0.16, zl * 0.95, 0.08, 1.6, '#2c2e32');                                           // armrest
    box(z1 - 0.34, ys - 0.07, 0.2, 0.035, 2.2, '#c3c7cc');                                                     // pull handle
    box(z1 - 0.34, ys - 0.07, 0.24, 0.06, 0.8, '#222428');                                                     // handle recess
    const fw = 0.04, fy = (ys + db.yTop - 0.02) / 2, fh = db.yTop - 0.02 - ys;                                    // window frame
    box((z0 + z1) / 2, ys + fw / 2, zl, fw, 1.2, '#17181a'); box((z0 + z1) / 2, db.yTop - 0.02 - fw / 2, zl, fw, 1.2, '#17181a');
    box(z0 + fw / 2, fy, fw, fh, 1.2, '#17181a'); box(z1 - fw / 2, fy, fw, fh, 1.2, '#17181a');
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.05 })); m.name = 'DoorTrim'; m.userData.doorPart = true; m.userData.ownGeo = true; m.userData.trim = true;
    d.off.add(m);
  }
  rectDist(p) {
    const d = new THREE.Vector3(p.x - this.pos.x, 0, p.z - this.pos.z), f = this.fwd(), r = this.right();
    const lf = Math.abs(d.dot(f)) - this.hl, lr = Math.abs(d.dot(r)) - this.hw;
    return Math.hypot(Math.max(0, lf), Math.max(0, lr));
  }
  circles() { const f = this.fwd(), r = this.hw * 0.95; return [-1, 0, 1].map(k => this.pos.clone().addScaledVector(f, k * (this.hl - r))); }
  place() {
    this.root.position.copy(this.pos); this.root.rotation.set(0, this.yaw, 0);
    this.root.rotateX(-(this.accel || 0) * 0.004); this.root.rotateZ(-this.steer * Math.min(1, Math.abs(this.speed) / 12) * 0.035);
    if (this.tilt) { this.root.rotateZ(this.tilt); }
    const f = this.fwd(), r = this.hw;
    [-1, 0, 1].forEach((k, i) => {
      const c = this.pos.clone().addScaledVector(f, k * (this.hl - r)), b = this.boxes[i];
      b.min.set(c.x - r * 0.95, this.pos.y + 0.25, c.z - r * 0.95); b.max.set(c.x + r * 0.95, this.pos.y + this.h * 0.86, c.z + r * 0.95);
      if (this.hidden) { b.min.y = -50; b.max.y = -49; }
    });
  }
  // ---------------------------------------------------------------- simulation (solo, or the MP host)
  update(dt) {
    const g = this.g, S = this.spec;
    this.lamps(dt);
    if (this.dead) {
      this.wreckT += dt; this.speed *= Math.max(0, 1 - dt * 3); this.drift(dt);
      if (this.wreckT < 16 && Math.random() < dt * 8) g.fx.puff(this.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.5, this.h * 0.8, (Math.random() - 0.5) * 2)), 0x1c1c1c, 0.9, 2.5, 0.55, new THREE.Vector3(0.3, 1.6, 0.2), 2.4);
      if (this.wreckT < 9 && Math.random() < dt * 14) g.fx.flame(this.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * this.hw * 1.6, this.h * 0.55, (Math.random() - 0.5) * this.hl * 1.4)), 0.9);
      if (this.wreckT > 30 && this.canRespawn()) this.reset();
      this.place(); return;
    }
    const inp = this.driver != null ? this.input : { th: 0, st: 0, hb: 0 };
    const v0 = this.speed;
    if (inp.hb) this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), 22 * dt);
    else if (inp.th > 0) this.speed += (this.speed < -0.3 ? 18 : S.acc * (1 - Math.max(0, this.speed) / (S.max * 1.05))) * inp.th * dt;
    else if (inp.th < 0) this.speed += (this.speed > 0.3 ? -18 : -S.acc * 0.7 * (1 - Math.max(0, -this.speed) / S.rev)) * -inp.th * dt;
    else this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), (1.8 + Math.abs(this.speed) * 0.08) * dt);
    const maxS = S.max * (this.hp < S.hp * 0.25 ? 0.6 : 1); // a wrecked engine loses power
    this.speed = THREE.MathUtils.clamp(this.speed, -S.rev, maxS);
    this.accel = (this.speed - v0) / Math.max(dt, 1e-3);
    this.steer += (inp.st - this.steer) * Math.min(1, dt * 4.5);
    const yawRate = this.steer * S.grip * this.speed / (this.hl * 1.15) * (1 - Math.min(0.55, Math.abs(this.speed) / 40));
    this.yaw -= yawRate * dt;
    this.pos.addScaledVector(this.fwd(), this.speed * dt);
    this.drift(dt);
    this.tyreFx(dt, inp);
    this.collide(dt);
    const gy = groundHeight(this.colBoxes, this.pos, Math.min(this.hw, 1.0), 0.5);
    this.pos.y += (gy - this.pos.y) * Math.min(1, dt * 10);
    this.spin += this.speed * dt / this.wheelR;
    this.runOver(dt);
    this.damageFx(dt);
    this.place(); this.animate();
  }
  // v1.9 tyre smoke + skid marks: handbrake turns, hard cornering and burn-outs
  tyreFx(dt, inp) {
    const sp = Math.abs(this.speed), slip = (inp.hb && sp > 5) || (Math.abs(this.steer) > 0.55 && sp > 13) || (inp.th > 0.9 && sp < 7 && sp > 0.5 && this.accel > 6);
    if (!slip || this.hidden) return; this.tyreT = (this.tyreT || 0) - dt; if (this.tyreT > 0) return; this.tyreT = 0.06;
    const f = this.fwd(), r = this.right(), fx = this.g.fx; if (!fx || !fx.tyre) return;
    for (const s of [-1, 1]) { const p = this.pos.clone().addScaledVector(f, -this.hl * 0.55).addScaledVector(r, s * this.hw * 0.78); fx.tyre(p, this.yaw + (inp.hb ? this.steer * 0.4 : 0), Math.min(1.4, sp / 12)); }
  }
  // external velocity from rams / blasts, decays with tyre friction
  drift(dt) {
    if (this.ev.lengthSq() > 1e-4 || Math.abs(this.yawV) > 1e-3) {
      this.pos.addScaledVector(this.ev, dt); this.yaw += this.yawV * dt;
      const l = this.ev.length(), dec = Math.min(l, 9 * dt); if (l > 0) this.ev.multiplyScalar((l - dec) / l);
      this.yawV *= Math.max(0, 1 - dt * 3.2); if (Math.abs(this.yawV) < 0.02) this.yawV = 0;
    }
    if (this.tilt) { this.tilt *= Math.max(0, 1 - dt * 3); if (Math.abs(this.tilt) < 0.003) this.tilt = 0; }
  }
  // static boxes (other cars are handled by the car-vs-car impulse in Vehicles, props by destruct.carHit)
  collide(dt) {
    const g = this.g, f = this.fwd(), r = this.hw * 0.95, S = this.spec;
    const vel = this.vel(), cs = this.circles();
    const ign = g.destruct ? g.destruct.carHit(this, cs, r, vel, S.mass) : null;
    const boxes = this.colBoxes = g.world.boxes.filter(b => !b.owner && !(b.max.y <= this.pos.y + 0.5) && !(ign && ign.has(b)));
    let push = new THREE.Vector3(), hit = false;
    for (const c of cs) { const c0 = c.clone(); c.y = this.pos.y; if (resolveCircle(boxes, c, r, this.h, 0.5)) { hit = true; const d = c.sub(c0); d.y = 0; if (d.lengthSq() > push.lengthSq()) push = d; } }
    if (hit && push.lengthSq() > 1e-6) {
      this.pos.add(push);
      const n = push.clone().normalize(), along = Math.abs(n.dot(f)), impact = Math.abs(this.speed) * along + Math.max(0, -this.ev.dot(n));
      this.ev.addScaledVector(n, Math.max(0, -this.ev.dot(n)) * 1.3);
      if (impact > 2.5) {
        this.speed *= -0.25; g.sfx.impact(this.pos.clone().add(new THREE.Vector3(0, 1, 0)), 'metal');
        if (impact > 7) { this.damage((impact - 7) * 14 / S.mass, this.driver); this.dent(this.pos.clone().addScaledVector(n, -this.hl), impact); }
        if (this.isLocalOcc()) g.shake = Math.min(2, g.shake + impact * 0.12);
      } else this.speed *= 1 - along * 0.6;
    }
  }
  // damage stages: <70% grey smoke, <45% black smoke + broken glass, <25% engine fire (burns down slowly)
  damageFx(dt) {
    const g = this.g, k = this.hp / this.spec.hp, f = this.fwd();
    const st = k < 0.25 ? 3 : k < 0.45 ? 2 : k < 0.7 ? 1 : 0;
    if (st !== this.stage) { this.stage = st; this.glassLook(); }
    if (!st) return;
    const hood = this.pos.clone().addScaledVector(f, this.hl * 0.62).add(new THREE.Vector3(0, this.h * 0.62, 0));
    if (Math.random() < dt * (st === 1 ? 3 : 6)) g.fx.puff(hood.clone(), st === 1 ? 0x8a8a86 : 0x222222, st === 1 ? 0.35 : 0.55, 1.4, 0.4, new THREE.Vector3(0, 1.3, 0).addScaledVector(f, -this.speed * 0.3), 2.2);
    if (st === 3) { this.burnT += dt; if (Math.random() < dt * 12) g.fx.flame(hood.clone().add(new THREE.Vector3((Math.random() - 0.5) * this.hw, 0, (Math.random() - 0.5) * 0.5)), 0.55); if (this.burnT > 9) this.damage(dt * 14, this.lastAttacker ?? this.driver); }
  }
  glassLook() {
    const st = this.stage; this.glass.forEach((o, i) => { const m = o.material; if (st >= 2) o.visible = false; m.transparent = true; m.opacity = st >= 1 ? Math.min(0.85, (this.glassM0[i][0] || 0.5) + 0.25) : this.glassM0[i][0]; if (st >= 1) m.color.lerp(new THREE.Color(0xd8d8d8), 0.35); });
    if (st >= 2 && this.g.fx.glassBurst) this.g.fx.glassBurst(this.pos.clone().add(new THREE.Vector3(0, this.h * 0.75, 0)), 12);
  }
  // push body vertices near a world point inward (cheap, at most every 0.12 s)
  dent(wp, force = 10) {
    const t = now(); if (t - (this.lastDent || 0) < 0.12 || this.dentN > 40) return; this.lastDent = t; this.dentN++;
    const R = 0.55 + Math.min(1.0, force * 0.05), depth = Math.min(0.16, 0.02 + force * 0.006);
    this.root.updateMatrixWorld(true);
    for (const d of this.dentable) {
      const o = d.o, inv = new THREE.Matrix4().copy(o.matrixWorld).invert(), lp = wp.clone().applyMatrix4(inv);
      const ctr = new THREE.Vector3(0, this.h * 0.45, 0).applyMatrix4(new THREE.Matrix4().copy(this.root.matrixWorld)).applyMatrix4(inv);
      const a = o.geometry.attributes.position, arr = a.array; let any = false;
      for (let i = 0; i < arr.length; i += 3) {
        const dx = arr[i] - lp.x, dy = arr[i + 1] - lp.y, dz = arr[i + 2] - lp.z, dd = dx * dx + dy * dy + dz * dz; if (dd > R * R) continue;
        const w = 1 - Math.sqrt(dd) / R; _v.set(ctr.x - arr[i], ctr.y - arr[i + 1], ctr.z - arr[i + 2]).normalize().multiplyScalar(depth * w * (0.7 + Math.random() * 0.6));
        arr[i] += _v.x; arr[i + 1] += _v.y; arr[i + 2] += _v.z; any = true;
      }
      if (any) { a.needsUpdate = true; d.dirty = true; normals(o.geometry); }
    }
  }
  // head / tail lamps on while occupied, siren bar flashes red / blue
  lamps(dt) {
    const on = this.occupied() && !this.dead, t = now();
    if (on !== this._lampOn) { this._lampOn = on; this.head.forEach(m => m.emissive && m.emissive.setRGB(on ? 1 : 0, on ? 0.95 : 0, on ? 0.8 : 0)); this.tail.forEach(m => m.emissive && m.emissive.setRGB(on ? 0.7 : 0, 0, 0)); }
    if (!this.redM.length && !this.blueM.length) return;
    const ph = on ? (Math.floor(t * 6) % 2) : -1;
    if (ph === this._ph) return; this._ph = ph;
    this.redM.forEach(m => m.emissive && m.emissive.setRGB(ph === 0 ? 3 : 0, 0, 0)); this.blueM.forEach(m => m.emissive && m.emissive.setRGB(0, 0, ph === 1 ? 3 : 0));
  }
  animate() {
    const qs = new THREE.Quaternion(), qy = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);
    for (const w of this.wheels) {
      qs.setFromAxisAngle(X, this.spin); w.o.quaternion.copy(w.q0).multiply(qs);
      if (w.front) { qy.setFromAxisAngle(UPv, -this.steer * 0.45); w.o.quaternion.premultiply(qy); }
    }
  }
  isLocalDriver() { const mp = this.g.mp; return this.driver != null && this.driver === (mp && mp.active ? mp.myId : 'local'); }
  isLocalOcc() { const mp = this.g.mp, me = mp && mp.active ? mp.myId : 'local'; return this.driver === me || this.passenger === me; }
  canRespawn() {
    const h = this.home; const near = (p) => p && Math.hypot(p.x - h.x, p.z - h.z) < 6;
    if (near(this.g.player.pos)) return false;
    return !this.g.vehicles.list.some(v => v !== this && !v.dead && Math.hypot(v.pos.x - h.x, v.pos.z - h.z) < 6);
  }
  // soldiers in front of a moving vehicle get hit (host / solo)
  runOver(dt) {
    const sp = Math.abs(this.speed); const g = this.g, mp = g.mp, t = now();
    const victims = [];
    const mpOn = mp && mp.active;
    if (!mpOn || mp.mode === 'coop') for (const e of g.enemies) if (!e.dead) victims.push({ key: 'e' + (e.nid || 0), pos: e.pos, hurt: (d, dir) => e.damage(d, dir, false), push: (v) => e.pos.add(v) });
    if (mpOn) {
      for (const p of mp.players.values()) {
        if (p.dead || p.id === this.driver) continue; if (mp.vehicleOf && mp.vehicleOf(p.id)) continue;
        if (mp.mode === 'tdm' && this.driver != null) { const dp = mp.players.get(this.driver); if (dp && dp.team === p.team) continue; }
        const pos = mp.posOf(p.id); if (!pos) continue; const id = p.id;
        victims.push({ key: 'p' + id, pos, hurt: (d) => mp.applyDamage(id, d, this.driver ?? -1, this.pos.clone(), false, 'vehicle'), push: (v) => { if (id === mp.myId) g.player.pos.add(v); else { const r = mp.remotes.get(id); if (r && r.isBot) r.pos.add(v); } } });
      }
    } else if (!g.player.dead && !g.player.vehicle) victims.push({ key: 'me', pos: g.player.pos, hurt: (d) => g.player.damage(d, this.pos.clone()), push: (v) => g.player.pos.add(v) });
    const f = this.fwd(), rt = this.right();
    for (const v of victims) {
      if (Math.abs(v.pos.y - this.pos.y) > 1.5) continue;
      const d = new THREE.Vector3(v.pos.x - this.pos.x, 0, v.pos.z - this.pos.z), lf = d.dot(f), lr = d.dot(rt);
      if (Math.abs(lf) > this.hl + 0.4 || Math.abs(lr) > this.hw + 0.4) continue;
      // inside the (slightly grown) body: push out sideways, and hurt if we were moving at them
      const side = Math.sign(lr) || 1, out = rt.clone().multiplyScalar(side * Math.max(0, this.hw + 0.42 - Math.abs(lr)));
      const front = Math.sign(this.speed) === Math.sign(lf) && Math.abs(lf) > this.hl * 0.4;
      if (sp > 3 && front && !(this.lastHit[v.key] > t - 0.6)) {
        this.lastHit[v.key] = t; const dmg = sp * 11 * this.spec.mass;
        v.hurt(dmg, f.clone().multiplyScalar(Math.sign(this.speed))); g.sfx.impact(v.pos.clone().add(new THREE.Vector3(0, 1, 0)), 'flesh');
        out.addScaledVector(f, Math.sign(this.speed) * 0.8);
        this.speed *= 0.9;
      }
      v.push(out);
    }
  }
  damage(amount, attacker, at = null) {
    if (this.dead || amount <= 0) return; const mp = this.g.mp;
    if (at) this.dent(at, amount * 0.25);
    if (mp && mp.active && !mp.isHost) return; // host decides
    this.hp -= amount; this.lastAttacker = attacker;
    if (this.hp <= 0) this.explode(attacker);
  }
  explode(attacker) {
    const g = this.g, c = this.pos.clone().add(new THREE.Vector3(0, 1, 0));
    this.dead = true; this.hp = 0; this.wreckT = 0;
    const occ = [this.driver, this.passenger].filter(x => x != null); this.g.vehicles.ejectAll(this, true);
    this.burnLook(); this.ev.y = 0; this.ev.addScaledVector(this.fwd(), this.speed * 0.4); this.speed = 0; this.tilt = (Math.random() - 0.5) * 0.25;
    // one fireball for everything: units, players, other cars, props (destruct.js)
    g.destruct.explode(c, { R: 8, dmg: 170, by: attacker, self: this, occ, kind: 'vehicle' });
  }
  burnLook() {
    this.mats.forEach(([m]) => { m.color.multiplyScalar(0.08); m.color.r += 0.03; m.color.g += 0.026; m.color.b += 0.022; if (m.emissive) m.emissive.setRGB(0, 0, 0); m.roughness = 1; m.metalness = 0.2; });
    this.glass.forEach(o => { o.visible = false; }); this.stage = 4;
    for (let i = 0; i < 6; i++) this.dent(this.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * this.hw * 2, this.h * (0.4 + Math.random() * 0.6), (Math.random() - 0.5) * this.hl * 2)), 22), this.lastDent = 0;
  }
  // MP clients: apply a host snapshot entry
  applyNet(a) {
    const [x, y, z, yaw, speed, steer, hp, driver, dead, pass = -1] = a;
    this.target = { x, y, z, yaw }; this.speed = speed; this.steer = steer; this.hp = hp; this.driver = driver < 0 ? null : driver; this.passenger = pass < 0 ? null : pass;
    if (dead && !this.dead) { this.dead = true; this.wreckT = 0; this.burnLook(); this.g.destruct.explode(new THREE.Vector3(x, y + 1, z), { R: 8, visual: true, self: this }); }
    if (!dead && this.dead) { const t = this.target; this.reset(); this.target = t; this.pos.set(x, y, z); this.yaw = yaw; this.driver = driver < 0 ? null : driver; this.passenger = pass < 0 ? null : pass; }
  }
  netSmooth(dt) {
    const t = this.target; if (!t) return;
    const k = Math.min(1, dt * 14), px = this.pos.x, pz = this.pos.z;
    if (Math.hypot(t.x - this.pos.x, t.z - this.pos.z) > 8) { this.pos.set(t.x, t.y, t.z); this.yaw = t.yaw; }
    this.pos.x += (t.x - this.pos.x) * k; this.pos.y += (t.y - this.pos.y) * k; this.pos.z += (t.z - this.pos.z) * k;
    let dy = t.yaw - this.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI; this.yaw += dy * k;
    this.spin += this.speed * dt / this.wheelR; this.lamps(dt);
    // props smash locally too (visual; each peer breaks its own copy as the car drives through)
    if (!this.dead && dt > 0) { const vel = new THREE.Vector3((this.pos.x - px) / dt, 0, (this.pos.z - pz) / dt); if (vel.lengthSq() < 900 && this.g.destruct) this.g.destruct.carHit(this, this.circles(), this.hw * 0.95, vel, this.spec.mass, true); }
    if (this.dead) { this.wreckT = (this.wreckT || 0) + dt; if (this.wreckT < 14 && Math.random() < dt * 8) this.g.fx.puff(this.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.5, this.h * 0.8, (Math.random() - 0.5) * 2)), 0x1c1c1c, 0.9, 2.5, 0.55, new THREE.Vector3(0.3, 1.6, 0.2), 2.4); if (this.wreckT < 9 && Math.random() < dt * 14) this.g.fx.flame(this.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * this.hw * 1.6, this.h * 0.55, (Math.random() - 0.5) * this.hl * 1.4)), 0.9); }
    else { const s = this.stage; this.damageFxVisual(dt); }
    this.place(); this.animate();
  }
  damageFxVisual(dt) { const save = this.burnT; const mp = this.g.mp; this.damageFx(dt); this.burnT = save; }
  netState() { const r = (v) => Math.round(v * 100) / 100; return [r(this.pos.x), r(this.pos.y), r(this.pos.z), r(this.yaw), r(this.speed), r(this.steer), Math.ceil(this.hp), this.driver ?? -1, this.dead ? 1 : 0, this.passenger ?? -1]; }
}

// All vehicles + the local player's enter / exit, chase camera and HUD.
export class Vehicles {
  constructor(g) {
    this.g = g;
    const sp = g.world.vehicleSpawns, kits = g.world.vehicleKits || ['police_car', 'police_suv']; this.list = [new Vehicle(g, 0, kits[0], ...sp[0]), new Vehicle(g, 1, kits[1], ...sp[1])];
    this.engine = null;
  }
  reset() { for (const v of this.list) v.reset(); this.leaveLocal(); this.g.destruct && this.g.destruct.restore(); this.g.bombs && this.g.bombs.clear(); }
  // v1.5 maps: new parking spots; the world was rebuilt so the vehicle colliders are registered again
  setSpawns(list) {
    const kits = this.g.world.vehicleKits || ['police_car', 'police_suv'];
    this.list.forEach((v, i) => { const s = list[i] || list[0]; v.setKit(kits[i] || kits[0]); v.home = { x: s[0], z: s[1], yaw: s[2] }; for (const b of v.boxes) if (!this.g.world.boxes.includes(b)) this.g.world.boxes.push(b); });
    this.reset();
  }
  // nearest enterable vehicle for the local player
  nearby() {
    const p = this.g.player; if (p.dead || p.vehicle || p.vehTrans) return null; let best = null, bd = 2.6;
    for (const v of this.list) { if (v.dead || (v.driver != null && v.passenger != null) || Math.abs(p.pos.y - v.pos.y) > 1.2) continue; const d = v.rectDist(p.pos); if (d < bd) { bd = d; best = v; } }
    return best;
  }
  use() { // E / touch button
    const g = this.g, p = g.player, mp = g.mp, mpOn = mp && mp.active; if (p.vehTrans) return;
    if (p.vehicle) { if (mpOn && !mp.isHost) mp.net.broadcast({ t: 'vx' }); else this.ejectWho(p.vehicle, mpOn ? mp.myId : 'local'); return; }
    const v = this.nearby(); if (!v) return;
    // the seat on the side you walked up to, if free (else the other one)
    const side = new THREE.Vector3().subVectors(p.pos, v.pos).dot(v.right()) >= 0 ? 'd' : 'p';
    let seat = side === 'd' ? (v.driver == null ? 'd' : 'p') : (v.passenger == null ? 'p' : 'd');
    if (mpOn && !mp.isHost) { mp.net.broadcast({ t: 've', v: v.idx, s: seat }); return; }
    this.enter(v, mpOn ? mp.myId : 'local', seat);
  }
  enter(v, who, seat = 'd') {
    if (v.dead) return false;
    if (seat === 'd' && v.driver != null) seat = 'p'; if (seat === 'p' && v.passenger != null) seat = v.driver == null ? 'd' : null; if (!seat) return false;
    if (seat === 'd') { v.driver = who; v.input = { th: 0, st: 0, hb: 0 }; } else v.passenger = who;
    if (this.isMe(who)) this.enterLocal(v, true, seat);
    return true;
  }
  // X / touch SEAT: move to the other seat if it is free
  switchSeat(v, who) {
    if (!v || v.dead) return false;
    if (v.driver === who && v.passenger == null) { v.driver = null; v.input = { th: 0, st: 0, hb: 0 }; v.passenger = who; }
    else if (v.passenger === who && v.driver == null) { v.passenger = null; v.driver = who; v.input = { th: 0, st: 0, hb: 0 }; }
    else return false;
    if (this.isMe(who)) this.seatLocal(v, v.driver === who ? 'd' : 'p');
    return true;
  }
  seatLocal(v, seat) {
    const g = this.g, p = g.player; p.seat = seat; document.body.classList.toggle('driving', seat === 'd'); document.body.classList.toggle('riding', seat === 'p');
    if (seat === 'd') { this.startEngine(); p.aiming = false; } else { this.stopEngine(); p.yaw = v.yaw - Math.PI / 2 + Math.PI; }
    g.touch && g.touch.reset(); g.hud.toast && g.hud.toast(seat === 'd' ? 'DRIVER' : 'PASSENGER · SHOOT FROM THE WINDOW');
    if (!p.vehTrans) this.poseDriver(p.c, v);
  }
  isMe(who) { const mp = this.g.mp; return who === 'local' || (mp && mp.active && who === mp.myId); }
  enterLocal(v, animate = true, seat = null) {
    const g = this.g, p = g.player; seat = seat || (this.isMe(v.passenger) ? 'p' : 'd'); p.vehicle = v; p.seat = seat; p.crouchToggle = false; p.aiming = false; p.reloading = 0; p.healT = 0;
    // v2.2.2: the chase cam settles three-quarter on the driver's side so you see yourself at the wheel (the rear bench hides him from straight behind); it swings behind once you drive off
    p.yaw = v.yaw + Math.PI - (seat === 'd' ? 0.85 : 0); p.pitch = -0.12; g.camBack = seat === 'd' ? 6 : 0.6;
    document.body.classList.toggle('driving', seat === 'd'); document.body.classList.toggle('riding', seat === 'p'); g.sfx.ui('press'); if (seat === 'd') this.startEngine(); g.touch && g.touch.reset();
    g.hud.toast && g.hud.toast(v.name);
    const c = p.c; c.ikTarget = 0; c.upperTarget = 0;
    if (!animate || p.dead) { p.vehTrans = null; this.poseDriver(c, v); return; }
    // v2.2.2 enter: walk to the door on the side you are on, the door swings open, step into the opening, sit down into the seat
    // (crossfade to the seated pose; from the far side he slides across), the door closes. About 1.4-1.8 s; E / throttle skips it.
    const from = p.pos.clone(), sg = new THREE.Vector3().subVectors(from, v.pos).dot(v.right()) >= 0 ? 1 : -1;
    const tr = { dir: 'in', v, t: 0, door: sg > 0 ? 'd' : 'p', sg, from, camP: g.camera.position.clone(), camQ: g.camera.quaternion.clone() };
    const P1 = this.doorPath(v, sg, 0.5, -0.62), dist = from.distanceTo(P1);
    tr.a = THREE.MathUtils.clamp(dist / 3.4, 0.15, 0.5); tr.dur = tr.a + 1.3;
    c.seatYaw = null; c.seatHip = null; c.grip = null;
    p.vehTrans = tr;
  }
  // a point beside the door opening on side sg (+1 = +x), lateral gap off the body side, dz along the car from the hip point (ground level)
  doorPath(v, sg, gap, dz) { const h = v.seatHipLocal(sg > 0 ? 'd' : 'p'); const l = new THREE.Vector3(sg * ((v.doorBox ? v.doorBox.hw : v.hw) + gap), 0, h.z + dz); const w = v.local2world(l); w.y = v.pos.y; return w; }
  // the seated occupant: hips on the seat's H-point, driver's hands on the wheel, passenger's legs forward while he aims out of the window
  poseDriver(c, v, seat = null) {
    seat = seat || (c === this.g.player.c ? this.g.player.seat : null) || 'd';
    c.root.visible = true; c.seatHip = v.seatHip(seat);
    if (seat === 'p') { c.seatYaw = v.yaw + Math.PI; c.grip = null; if (c !== this.g.player.c) { c.sitClip = 'sit ride aim'; c.play('sit ride aim', { fade: 0.25 }); } if (c.gun) c.gun.visible = true; c.ikTarget = 1; return; } // the passenger aims (player.js)
    c.seatYaw = null; c.yaw = v.yaw + Math.PI; c.upperTarget = 0; c.ikTarget = 0; c.aimPitch = 0;
    c.sitClip = 'sit drive'; c.play('sit drive', { fade: 0.3 }); if (c.gun) c.gun.visible = false;
    c.grip = v.gripPoints();
  }
  unseat(c) { c.seatHip = null; c.seatYaw = null; c.grip = null; }
  exitSpot(v) {
    const g = this.g;
    // step out on the driver's side, else the other side, else behind / in front
    const sd = this.g.player.seat === 'p' ? -1 : 1;
    const tries = [v.right().multiplyScalar(sd * (v.hw + 0.8)), v.right().multiplyScalar(-sd * (v.hw + 0.8)), v.fwd().multiplyScalar(-(v.hl + 0.8)), v.fwd().multiplyScalar(v.hl + 0.8)];
    const boxes = g.world.boxes.filter(b => b.owner !== v);
    let spot = null;
    for (const o of tries) { const c = v.pos.clone().add(o); c.y = v.pos.y; const c0 = c.clone(); resolveCircle(boxes, c, 0.4, 1.8); if (c.distanceTo(c0) < 0.3) { spot = c; break; } }
    if (!spot) spot = v.pos.clone().add(tries[0]);
    spot.y = groundHeight(g.world.boxes, spot, 0.36, 1.5);
    return spot;
  }
  leaveLocal(animate = false) {
    const g = this.g, p = g.player; if (!p.vehicle) { if (p.vehTrans && !animate) this.finishTrans(); return; }
    const v = p.vehicle; p.vehicle = null; document.body.classList.remove('driving', 'riding'); this.stopEngine();
    const spot = this.exitSpot(v);
    if (animate && !p.dead) { // v2.2.2 exit: the door opens, he climbs out beside the opening, steps clear, the door closes (about 1.2 s; E or moving skips)
      const sg = new THREE.Vector3().subVectors(spot, v.pos).dot(v.right()) >= 0 ? 1 : -1;
      p.vehTrans = { dir: 'out', v, t: 0, door: sg > 0 ? 'd' : 'p', sg, spot, seat: p.seat, dur: 1.2, camP: g.camera.position.clone(), camQ: g.camera.quaternion.clone() };
      p.pos.copy(p.seat === 'p' ? v.passengerSeat() : v.driverSeat()); p.vel.set(0, 0, 0); g.camBack = 0.6; return;
    }
    p.vehTrans = null; this.unseat(p.c); v.setDoor('d', 0); v.setDoor('p', 0); p.pos.copy(spot); p.vel.set(0, 0, 0); p.c.root.visible = !p.dead; p.c.root.position.copy(spot); this.restoreGun();
  }
  restoreGun() { const c = this.g.player.c; if (c.gun) c.gun.visible = true; c.ikTarget = 1; }
  finishTrans() { const p = this.g.player, tr = p.vehTrans; p.vehTrans = null; if (!tr) return; tr.v.setDoor(tr.door, 0);
    if (tr.dir === 'in' && p.vehicle) this.poseDriver(p.c, p.vehicle);
    else { this.unseat(p.c); p.pos.copy(tr.spot || p.pos); p.c.root.position.copy(p.pos); p.c.yaw = p.yaw; this.restoreGun(); p.c.play('idle', { fade: 0.25 }); } }
  // animated enter / exit step (runs before the player update)
  transStep(dt) {
    const g = this.g, p = g.player, tr = p.vehTrans, c = p.c, v = tr.v; tr.t += dt; const t = tr.t;
    const face = (d) => (d.lengthSq() > 1e-4 ? Math.atan2(-d.x, -d.z) : c.yaw);
    const lerpAng = (a, b, k) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * k; };
    const ease = (k) => { k = THREE.MathUtils.clamp(k, 0, 1); return k * k * (3 - 2 * k); };
    const seat = tr.dir === 'in' ? p.seat : tr.seat, fwdYaw = v.yaw + Math.PI;
    const P1 = this.doorPath(v, tr.sg, 0.5, -0.62), P2 = this.doorPath(v, tr.sg, 0.24, -0.04);
    const hip = v.seatHip(seat), off = (c.f.sitHip['sit drive'] || new THREE.Vector3(0, 0.6, 0)).clone().applyAxisAngle(THREE.Object3D.DEFAULT_UP, fwdYaw), seatRoot = hip.clone().sub(off);
    const S = (a, b) => ease((t - a) / (b - a));
    c.seatHip = null; c.seatYaw = null;
    if (tr.dir === 'in') {
      const a = tr.a;
      v.setDoor(tr.door, t < a + 0.95 ? (t - (a - 0.1)) / 0.34 : 1 - (t - (a + 0.95)) / 0.33);
      if (t < a) { const k = t / a; p.pos.copy(tr.from).lerp(P1, k); c.yaw = lerpAng(c.yaw, face(P1.clone().sub(tr.from)), Math.min(1, dt * 14)); c.play('walk forward', { fade: 0.15 }); c.root.position.copy(p.pos); }
      else if (t < a + 0.35) { const k = S(a, a + 0.35); p.pos.copy(P1).lerp(P2, k); c.yaw = lerpAng(c.yaw, fwdYaw, Math.min(1, dt * 12)); c.play('walk forward', { fade: 0.15, timeScale: 0.8 }); c.root.position.copy(p.pos); }
      else { const k = S(a + 0.35, a + 0.95); c.sitClip = seat === 'p' ? 'sit ride' : 'sit drive'; c.play(c.sitClip, { fade: 0.45 }); c.yaw = lerpAng(c.yaw, fwdYaw, Math.min(1, dt * 12));
        const lift = Math.sin(Math.PI * k) * 0.08; c.root.position.copy(P2).lerp(seatRoot, k); c.root.position.y += lift; p.pos.copy(c.root.position);
        if (k > 0.15 && c.gun && seat !== 'p') c.gun.visible = false;
        if (k > 0.5 && seat !== 'p') c.grip = v.gripPoints(); }
    } else {
      v.setDoor(tr.door, t < 0.85 ? t / 0.3 : 1 - (t - 0.85) / 0.33);
      const spot = tr.spot; spot.y = v.pos.y + (spot.y - v.pos.y);
      if (t < 0.15) { c.yaw = fwdYaw; c.sitClip = seat === 'p' ? 'sit ride' : 'sit drive'; c.play(c.sitClip, { fade: 0.2 }); c.root.position.copy(seatRoot); p.pos.copy(seatRoot); }
      else if (t < 0.75) { const k = S(0.15, 0.75); c.grip = null; c.play('idle', { fade: 0.45 }); c.yaw = fwdYaw; const lift = Math.sin(Math.PI * k) * 0.08; c.root.position.copy(seatRoot).lerp(P2, k); c.root.position.y += lift; p.pos.copy(c.root.position); if (k > 0.6 && c.gun) c.gun.visible = true; }
      else { const k = S(0.75, 1.05); const d = spot.clone().sub(P2); p.pos.copy(P2).lerp(spot, k); if (d.lengthSq() > 0.04) { c.yaw = lerpAng(c.yaw, face(d), Math.min(1, dt * 12)); c.play('walk forward', { fade: 0.15 }); } else c.play('idle', { fade: 0.2 }); c.root.position.copy(p.pos); if (c.gun) c.gun.visible = true; }
    }
    c.root.visible = true; p.vel.set(0, 0, 0);
    if (t >= tr.dur) this.finishTrans();
  }
  eject(v, exploded = false) { // the driver
    const who = v.driver; if (who == null) return; v.driver = null; v.input = { th: 0, st: 0, hb: 0 };
    if (this.isMe(who)) this.leaveLocal(!exploded);
  }
  ejectWho(v, who, exploded = false) { if (v.driver === who) return this.eject(v, exploded); if (v.passenger === who) { v.passenger = null; if (this.isMe(who)) this.leaveLocal(!exploded); } }
  ejectAll(v, exploded = false) { if (v.passenger != null) this.ejectWho(v, v.passenger, exploded); this.eject(v, exploded); }
  driverInput(inp) { // local keys / joystick -> { th, st, hb }
    const k = inp.keys; let th = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0), st = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
    const dv = inp.drive; if (dv && !th && !st) { th = (dv.gas ? 1 : 0) - (dv.brake ? 1 : 0); st = (dv.r ? 1 : 0) - (dv.l ? 1 : 0); }
    const j = inp.joy; if (j && j.active && !th && !st) { const m = Math.hypot(j.x, j.y); if (m > 0.15) { th = THREE.MathUtils.clamp(-j.y * 1.4, -1, 1); st = THREE.MathUtils.clamp(j.x * 1.3, -1, 1); } }
    return { th, st, hb: k.Space ? 1 : 0 };
  }
  update(dt, inp) {
    const g = this.g, p = g.player, mp = g.mp, mpOn = mp && mp.active, client = mpOn && !mp.isHost;
    if (inp.usePressed) { inp.usePressed = false; if (p.vehTrans) this.finishTrans(); else if (!p.dead) this.use(); } // v2.2.2: E / USE during the enter / exit animation skips it
    if (p.vehTrans && p.vehTrans.t > 0.3) { const tr = p.vehTrans; // never trap the player: throttle (entering) or moving (leaving) ends the animation
      if (tr.dir === 'in' && p.seat !== 'p') { const ip = this.driverInput(inp); if (ip.th || ip.st) this.finishTrans(); }
      else if (tr.dir === 'out') { const k = inp.keys, j = inp.joy; if (k.KeyW || k.KeyA || k.KeyS || k.KeyD || k.ArrowUp || k.ArrowDown || k.ArrowLeft || k.ArrowRight || (j && j.active && Math.hypot(j.x, j.y) > 0.3)) this.finishTrans(); } }
    if (inp.seatPressed) { inp.seatPressed = false; if (p.vehicle && !p.vehTrans && !p.dead) { if (client) mp.net.broadcast({ t: 'vs' }); else this.switchSeat(p.vehicle, mpOn ? mp.myId : 'local'); } }
    if (p.vehicle && p.dead) this.ejectWho(p.vehicle, mpOn ? mp.myId : 'local');
    if (p.vehTrans && p.dead) this.finishTrans();
    if (p.vehicle && p.seat !== 'p') { const ip = p.vehTrans ? { th: 0, st: 0, hb: 1 } : this.driverInput(inp); this.localInput = ip; if (!client) p.vehicle.input = ip; inp.jumpPressed = false; } else this.localInput = null;
    if (client) for (const v of this.list) v.netSmooth(dt);
    else for (const v of this.list) {
      if (mpOn && v.driver != null && v.driver !== mp.myId) { const dp = mp.players.get(v.driver); if (!dp || dp.dead) this.eject(v); else v.input = dp.vin || { th: 0, st: 0, hb: 0 }; }
      if (mpOn && v.passenger != null && v.passenger !== mp.myId) { const dp = mp.players.get(v.passenger); if (!dp || dp.dead) this.ejectWho(v, v.passenger); }
      v.update(dt);
    }
    if (!client) this.carVsCar();
    // the local driver rides along
    if (p.vehicle) {
      const v = p.vehicle; if (!p.vehTrans) { p.pos.copy(v.seat(p.seat)); p.vel.copy(v.vel()); }
      // camera swings behind the vehicle when driving and the mouse is idle
      if (p.seat !== 'p' && Math.abs(v.speed) > 2 && g.time - (g.lastLook || -9) > 1.2) { let d = v.yaw + Math.PI - p.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; p.yaw += d * Math.min(1, dt * 2.2); p.pitch += (-0.16 - p.pitch) * Math.min(1, dt * 2); }
      if (p.seat !== 'p') this.updateEngine(v);
    }
    if (p.vehTrans) this.transStep(dt);
    document.body.classList.toggle('cannear', !p.vehicle && !p.vehTrans && !!this.nearby());
    document.body.classList.toggle('canseat', !!p.vehicle && !p.vehTrans && (p.seat === 'p' ? p.vehicle.driver == null : p.vehicle.passenger == null));
    this.hud();
  }
  hud() {
    const g = this.g, p = g.player, el = document.getElementById('vehbox'), pr = document.getElementById('useprompt'); if (!el) return;
    const v = p.vehicle, near = !v && this.nearby();
    if (v) {
      const kmh = Math.round(Math.abs(v.speed) * 3.6), hp = Math.max(0, v.hp / v.spec.hp);
      if (el._k !== kmh + '|' + Math.round(hp * 100) + p.seat) { el._k = kmh + '|' + Math.round(hp * 100) + p.seat; this.carHud(kmh, v); el.innerHTML = `<div class="vn">${v.name}${p.seat === 'p' ? ' · PASSENGER' : ''}${g.mobile ? '' : '<span class="vk"><kbd>E</kbd> EXIT <kbd>X</kbd> SEAT</span>'}</div><div class="vs"><b>${kmh}</b><small>KM/H</small></div><div class="vh"><i style="width:${(hp * 100).toFixed(0)}%" class="${hp < 0.3 ? 'low' : ''}"></i></div>`; }
    }
    el.classList.toggle('hidden', !v);
    const txt = v || p.vehTrans ? '' : near ? (g.mobile ? '' : `<kbd>E</kbd>${icon('car')}<b>ENTER</b><small>${near.name}</small>`) : '';
    if (pr && pr._t !== txt) { pr._t = txt; pr.innerHTML = txt; pr.classList.toggle('hidden', !txt); }
    const lab = v ? 'EXIT' : 'DRIVE'; const tl = document.getElementById('tUseL'); if (tl && tl._t !== lab) { tl._t = lab; tl.textContent = lab; }
  }
  // v1.8 car-vs-car: momentum exchange between the two bodies (approximated by 3 circles each). The rammed car is shoved
  // along the impact normal and spun by the off-centre hit; the rammer loses speed; both take damage scaled by speed.
  carVsCar() {
    const L = this.list;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const A = L[i], B = L[j]; if (A.hidden || B.hidden) continue;
      if (A.pos.distanceTo(B.pos) > A.hl + B.hl + 1) continue;
      const ca = A.circles(), cb = B.circles(), ra = A.hw * 0.95, rb = B.hw * 0.95;
      let best = null;
      for (const a of ca) for (const b of cb) { const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), pen = ra + rb - d; if (pen > 0 && (!best || pen > best.pen)) best = { a, b, d, pen, n: d > 1e-4 ? new THREE.Vector3(dx / d, 0, dz / d) : A.fwd() }; }
      if (!best) continue;
      const n = best.n, ma = A.dead ? A.mass * 1.4 : A.mass, mb = B.dead ? B.mass * 1.4 : B.mass;
      // separate
      const sa = mb / (ma + mb), sb = ma / (ma + mb); A.pos.addScaledVector(n, -best.pen * sa); B.pos.addScaledVector(n, best.pen * sb);
      const va = A.vel(), vb = B.vel(), rel = va.clone().sub(vb).dot(n); if (rel <= 0.3) { A.place(); B.place(); continue; }
      const e = 0.35, J = (1 + e) * rel / (1 / ma + 1 / mb);
      const dVa = n.clone().multiplyScalar(-J / ma), dVb = n.clone().multiplyScalar(J / mb);
      for (const [V, dV, cp] of [[A, dVa, best.a], [B, dVb, best.b]]) {
        const f = V.fwd(), along = dV.dot(f);
        V.speed += along * 0.8; V.ev.addScaledVector(dV, 1).addScaledVector(f, -along * 0.8);
        // spin from the off-centre hit point (r x dV around y)
        const r = new THREE.Vector3().subVectors(best.a.clone().add(best.b).multiplyScalar(0.5), V.pos), tq = r.x * dV.z - r.z * dV.x;
        V.yawV += -tq * 0.45 / Math.max(1, V.hl); V.tilt = THREE.MathUtils.clamp((V.tilt || 0) + dV.dot(V.right()) * 0.02, -0.12, 0.12);
      }
      const hitP = best.a.clone().add(best.b).multiplyScalar(0.5).setY(Math.max(A.pos.y, B.pos.y) + 0.7);
      if (rel > 3) {
        this.g.sfx.impact(hitP, 'metal'); if (this.g.fx.sparksAt) this.g.fx.sparksAt(hitP, Math.min(18, 4 + rel | 0), n, 0xffc070);
        const dmg = (rel - 3) * 16; A.damage(dmg * mb / (ma + mb) * 1.2, B.driver ?? A.lastAttacker, hitP); B.damage(dmg * ma / (ma + mb) * 1.2, A.driver ?? B.lastAttacker, hitP);
        if (A.isLocalOcc() || B.isLocalOcc()) this.g.shake = Math.min(2.5, this.g.shake + rel * 0.1);
      }
      A.place(); B.place();
    }
  }
  // explosion visuals + sound (everyone)
  boom(c) {
    const g = this.g;
    g.fx.explosion ? g.fx.explosion(c) : null; g.sfx.explosion && g.sfx.explosion(c);
    const d = g.camera.position.distanceTo(c); if (d < 30) g.shake = Math.min(3, g.shake + (30 - d) / 10);
  }
  startEngine() { const s = this.g.sfx; if (!s.ctx || this.engine) return; try { this.engine = s.engineLoop(); } catch (e) { this.engine = null; } }
  stopEngine() { if (this.engine) { try { this.engine.stop(); } catch (e) {} this.engine = null; } }
  updateEngine(v) { if (this.engine) this.engine.set(Math.abs(v.speed) / v.spec.max, v.input ? Math.abs(v.input.th) : 0); }
  netStates() { return this.list.map(v => v.netState()); }
  applyNet(arr) { arr.forEach((a, i) => this.list[i] && this.list[i].applyNet(a)); const g = this.g, mp = g.mp, me = mp.myId, p = g.player;
    for (const v of this.list) { const s = v.driver === me ? 'd' : v.passenger === me ? 'p' : null;
      if (s && p.vehicle !== v && !p.dead) this.enterLocal(v, true, s); else if (s && p.vehicle === v && p.seat !== s) this.seatLocal(v, s);
      if (p.vehicle === v && !s) this.leaveLocal(true); } }
  // v1.8 phone car HUD (reference layout): speed number + yellow segmented bar
  carHud(kmh, v) {
    const el = document.getElementById('carSpd'); if (!el) return; const segs = 14, on = Math.round(Math.min(1, Math.abs(v.speed) / v.spec.max) * segs);
    el.innerHTML = `<b>${kmh}</b><div class="bar">${Array.from({ length: segs }, (_, i) => `<i class="${i < on ? 'on' : ''}"></i>`).join('')}</div>`;
  }
}
