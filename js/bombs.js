// v1.8 bombs: hand grenades (G / touch, 3 per life, bounce and explode after a 2.4 s fuse) and C4 charges (Z / touch: plant on
// a wall, the floor or a car - it sticks to the car - then press again to detonate; 2 per life). Both are small procedural
// 3D models (grenade body, fuse, spoon and ring; C4 block with tape, detonator, wires and a blinking LED). Explosions go
// through g.destruct.explode(), so they hurt units, players and cars, shove cars, break props and set off red barrels.
// Multiplayer: the host owns every bomb. A client asks ('gr'), the host spawns it and tells everyone ('bx' spawn), and
// the host alone decides when and where it blows ('bx' x); clients only draw it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { raycastBoxes } from './physics.js';
const NADES = 3, C4S = 2, FUSE = 2.4, FLASH_FUSE = 1.5;
let MODELS = null;
function models() {
  if (MODELS) return MODELS;
  const olive = new THREE.MeshStandardMaterial({ color: 0x4a5236, roughness: 0.7, metalness: 0.15 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x9a9a92, roughness: 0.4, metalness: 0.8 });
  // grenade: lathe body with grip rings, fuse head, spoon and pull ring
  const prof = []; for (let i = 0; i <= 14; i++) { const t = i / 14, a = t * Math.PI; prof.push(new THREE.Vector2(Math.max(0.004, Math.sin(a) * 0.034 * (1 + 0.06 * Math.cos(t * 30))), -Math.cos(a) * 0.042)); }
  const body = new THREE.LatheGeometry(prof, 14);
  const fuse = new THREE.CylinderGeometry(0.012, 0.014, 0.022, 10); fuse.translate(0, 0.05, 0);
  const spoon = new THREE.BoxGeometry(0.012, 0.075, 0.006); spoon.translate(0.03, 0.028, 0); spoon.rotateZ(-0.12);
  const ring = new THREE.TorusGeometry(0.011, 0.0025, 6, 14); ring.rotateY(Math.PI / 2); ring.translate(-0.022, 0.058, 0);
  const g = new THREE.Group(); g.add(new THREE.Mesh(body, olive), new THREE.Mesh(mergeGeometries([fuse, spoon, ring]), metal));
  g.scale.setScalar(1.6); g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  // C4: putty block + tape bands + detonator + wires + LED
  const putty = new THREE.MeshStandardMaterial({ color: 0xcdbb8f, roughness: 0.95 });
  const tape = new THREE.MeshStandardMaterial({ color: 0x1f2124, roughness: 0.6 });
  const det = new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.5, metalness: 0.4 });
  const led = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff2010, emissiveIntensity: 0 });
  const c = new THREE.Group();
  c.add(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 0.16), putty));
  for (const x of [-0.08, 0.08]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.054, 0.165), tape); b.position.x = x; c.add(b); }
  const d = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, 0.05), det); d.position.set(0, 0.04, 0); c.add(d);
  const l = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), led); l.position.set(0.022, 0.058, 0.012); c.add(l);
  for (const [col, z] of [[0xc0261c, -0.01], [0x2a50c0, 0.01]]) { const w = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-0.03, 0.04, z), new THREE.Vector3(-0.07, 0.07, z * 3), new THREE.Vector3(-0.1, 0.03, z)]), 8, 0.004, 5), new THREE.MeshStandardMaterial({ color: col, roughness: 0.6 })); c.add(w); }
  c.traverse(o => { if (o.isMesh) o.castShadow = true; });
  // flashbang: grey aluminium canister, black cap and a spoon
  const fb = new THREE.Group(), alu = new THREE.MeshStandardMaterial({ color: 0x8d9296, roughness: 0.45, metalness: 0.7 }), blk = new THREE.MeshStandardMaterial({ color: 0x1b1d1f, roughness: 0.6, metalness: 0.3 });
  const can = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.1, 14), alu), cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0275, 0.0275, 0.026, 14), blk); cap.position.y = 0.062;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0275, 0.0275, 0.012, 14), blk); band.position.y = -0.02; const sp2 = new THREE.Mesh(spoon.clone(), metal); sp2.position.y = 0.0;
  fb.add(can, cap, band, sp2); fb.scale.setScalar(1.6); fb.traverse(o => { if (o.isMesh) o.castShadow = true; });
  MODELS = { nade: g, c4: c, led, flash: fb };
  return MODELS;
}

export class Bombs {
  constructor(g) {
    this.g = g; this.list = []; this.nextId = 1; this.nades = NADES; this.c4s = C4S; this.flashes = 2; this.cool = 0; this.wasDead = false;
    const h = document.getElementById('hud'); if (h) { this.el = document.createElement('div'); this.el.className = 'bombhud'; h.appendChild(this.el); }
  }
  get auth() { const mp = this.g.mp; return !mp || !mp.active || mp.isHost; }
  me() { const mp = this.g.mp; return mp && mp.active ? mp.myId : 'local'; }
  clear() { for (const b of this.list) this.g.scene.remove(b.o); this.list.length = 0; this.nades = NADES; this.c4s = C4S; this.flashes = 2; if (this.g.breach) this.g.breach.reset(); this.hud(); }
  refill() { this.nades = NADES; this.c4s = C4S; this.flashes = 2; this.hud(); }
  hud() {
    const set = (id, n) => { const e = document.getElementById(id); if (e && e.textContent !== String(n)) { e.textContent = n; e.parentElement.classList.toggle('empty', !n); } };
    set('tNadeN', this.nades); const mine = this.myC4(); set('tC4N', mine ? 'BOOM' : this.c4s); const c4b = document.getElementById('tC4'); if (c4b) c4b.classList.toggle('armed', !!mine);
    if (this.el) { const t = `<kbd>G</kbd> GRENADE ×${this.nades} &nbsp; <kbd>Z</kbd> ${this.myC4() ? 'DETONATE C4' : 'C4 ×' + this.c4s}`; if (this.el._t !== t) { this.el._t = t; this.el.innerHTML = t; } }
  }
  myC4() { const me = this.me(); return this.list.find(b => b.k === 'c' && b.by === me && !b.done); }
  // ---------------------------------------------------------------- local input
  update(dt, inp) {
    const g = this.g, p = g.player; this.cool -= dt;
    if (this.wasDead && !p.dead) this.refill(); this.wasDead = p.dead;
    const canAct = !p.dead && !p.vehTrans && (!p.vehicle || p.seat === 'p') && g.state === 'playing';
    if (inp.grenadePressed) { inp.grenadePressed = false; if (canAct && this.nades > 0 && this.cool <= 0) this.throwNade(); else if (canAct && !this.nades) g.hud.toast && g.hud.toast('NO GRENADES'); }
    if (inp.flashPressed) { inp.flashPressed = false; if (canAct && this.flashes > 0 && this.cool <= 0 && !(g.mp && g.mp.active)) this.throwNade('f'); else if (canAct && !this.flashes) g.hud.toast && g.hud.toast('NO FLASHBANGS'); }
    if (inp.c4Pressed) { inp.c4Pressed = false; if (!p.dead) { const mine = this.myC4(); if (mine) this.request({ k: 'd', id: mine.id }); else if (canAct && this.c4s > 0) this.plantC4(); else if (canAct) g.hud.toast && g.hud.toast('NO C4'); } }
    this.sim(dt); this.hud();
  }
  throwNade(kind = 'g') {
    const g = this.g, p = g.player, cam = g.camera, dir = cam.getWorldDirection(new THREE.Vector3());
    const o = p.chest().addScaledVector(dir, 0.45).add(new THREE.Vector3(0, 0.25, 0));
    const v = dir.clone().multiplyScalar(16).add(new THREE.Vector3(0, 3.6, 0)).add(new THREE.Vector3(p.vel.x, 0, p.vel.z));
    if (kind === 'f') this.flashes--; else this.nades--; this.cool = 0.7; p.c.kick && p.c.kick(0.8); g.sfx.ui && g.sfx.ui('press'); g.haptic && g.haptic(14);
    this.request({ k: kind, p: [o.x, o.y, o.z], v: [v.x, v.y, v.z] });
  }
  plantC4() {
    const g = this.g, p = g.player, dir = g.camera.getWorldDirection(new THREE.Vector3()), o = p.chest();
    const own = p.vehicle; const boxes = own ? g.world.boxes.filter(b => b.owner !== own) : g.world.boxes;
    const h = raycastBoxes(boxes, o, dir, 2.6); let pt, n, vi = -1, off = null;
    if (h) { pt = h.point.clone(); n = h.normal.clone(); if (h.box.owner && h.box.owner.idx != null) { const v = h.box.owner; vi = v.idx; off = this.toLocal(v, pt); } }
    else { pt = p.pos.clone().addScaledVector(new THREE.Vector3(dir.x, 0, dir.z).normalize(), 0.6); pt.y = p.pos.y + 0.03; n = new THREE.Vector3(0, 1, 0); }
    this.c4s--; g.sfx.ui && g.sfx.ui('press'); g.hud.toast && g.hud.toast('C4 PLANTED · ' + (g.mobile ? 'TAP AGAIN' : 'PRESS Z') + ' TO DETONATE');
    this.request({ k: 'c', p: [pt.x, pt.y, pt.z], n: [n.x, n.y, n.z], vi, off: off && [off.x, off.y, off.z] });
  }
  toLocal(v, pt) { const d = pt.clone().sub(v.pos); const f = v.fwd(), r = v.right(); return new THREE.Vector3(d.dot(r), d.y, d.dot(f)); }
  fromLocal(v, l) { return v.pos.clone().addScaledVector(v.right(), l.x).addScaledVector(v.fwd(), l.z).add(new THREE.Vector3(0, l.y, 0)); }
  // ---------------------------------------------------------------- network
  request(m) {
    const mp = this.g.mp;
    if (mp && mp.active && !mp.isHost) { mp.net.broadcast({ t: 'gr', ...m }); return; }
    this.hostSpawn(m, this.me());
  }
  hostSpawn(m, by) { // host / solo
    const mp = this.g.mp, mpOn = mp && mp.active;
    if (m.k === 'd') { const b = this.list.find(x => x.id === (m.id | 0) && x.by === by && !x.done); if (b) this.blow(b); return; }
    const num = (a, n) => Array.isArray(a) && a.length === n && a.every(x => Number.isFinite(+x)) ? a.map(Number) : null;
    const P = num(m.p, 3); if (!P) return;
    const s = { a: 's', id: this.nextId++, k: m.k === 'c' ? 'c' : m.k === 'f' ? 'f' : 'g', p: P, v: num(m.v, 3) || [0, 0, 0], n: num(m.n, 3), vi: m.vi | 0, off: num(m.off, 3), o: by };
    // keep remote throws sane
    const sp = Math.hypot(...s.v); if (sp > 30) s.v = s.v.map(x => x * 30 / sp);
    this.spawn(s);
    if (mpOn) mp.net.broadcast({ t: 'bx', ...s });
  }
  onNet(m) { // clients
    if (this.auth) return;
    if (m.a === 's') { if (!this.list.some(b => b.id === m.id)) this.spawn(m); }
    else if (m.a === 'x') { const b = this.list.find(x => x.id === m.id); const c = Array.isArray(m.c) ? new THREE.Vector3(+m.c[0] || 0, +m.c[1] || 0, +m.c[2] || 0) : b && b.pos; if (b) this.remove(b); if (c) this.g.destruct.explode(c, { R: m.R || 7.5, visual: true }); }
  }
  spawn(s) {
    const M = models(), g = this.g, o = (s.k === 'c' ? M.c4 : s.k === 'f' ? M.flash : M.nade).clone(true);
    const b = { id: s.id, k: s.k, by: s.o, o, pos: new THREE.Vector3(...s.p), vel: new THREE.Vector3(...s.v), t: 0, spin: new THREE.Vector3(Math.random() * 9, Math.random() * 4, Math.random() * 9), done: false };
    if (s.k === 'c') {
      const n = s.n ? new THREE.Vector3(...s.n).normalize() : new THREE.Vector3(0, 1, 0);
      o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n); b.n = n; b.pos.addScaledVector(n, 0.02);
      if (s.vi >= 0 && s.off && g.vehicles.list[s.vi]) { b.veh = g.vehicles.list[s.vi]; b.off = new THREE.Vector3(...s.off); b.q0 = o.quaternion.clone(); b.yaw0 = b.veh.yaw; }
      o.traverse(x => { if (x.isMesh && x.material === M.led) { x.material = M.led.clone(); b.led = x.material; } });
    }
    o.position.copy(b.pos); g.scene.add(o); this.list.push(b); return b;
  }
  remove(b) { b.done = true; this.g.scene.remove(b.o); const i = this.list.indexOf(b); if (i >= 0) this.list.splice(i, 1); }
  blow(b) { // host / solo: explode a bomb
    if (b.done) return; const g = this.g, mp = g.mp, c = b.pos.clone(); c.y += 0.15;
    const R = b.k === 'c' ? 9 : 7.5, dmg = b.k === 'c' ? 260 : 190;
    this.remove(b); if (b.k === 'f') { g.breach.flashAt(c); return; }
    g.destruct.explode(c, { R, dmg, by: b.by, kind: b.k === 'c' ? 'c4' : 'grenade' });
    if (mp && mp.active) mp.net.broadcast({ t: 'bx', a: 'x', id: b.id, c: [c.x, c.y, c.z].map(x => Math.round(x * 100) / 100), R });
  }
  // ---------------------------------------------------------------- simulation
  sim(dt) {
    const g = this.g, boxes = g.world.boxes;
    for (const b of [...this.list]) {
      b.t += dt;
      if (b.k === 'g' || b.k === 'f') {
        if (b.vel.lengthSq() > 0.01) {
          b.vel.y -= 15 * dt; const step = b.vel.clone().multiplyScalar(dt), L = step.length();
          const h = L > 1e-5 ? raycastBoxes(boxes, b.pos, step.clone().divideScalar(L), L + 0.06) : null;
          if (h) { b.pos.copy(h.point).addScaledVector(h.normal, 0.06); const vn = b.vel.dot(h.normal); b.vel.addScaledVector(h.normal, -1.45 * vn).multiplyScalar(0.55); if (Math.abs(vn) > 2) g.sfx.impact(b.pos, 'metal'); if (h.normal.y > 0.7 && b.vel.length() < 0.8) b.vel.set(0, 0, 0); b.spin.multiplyScalar(0.6); }
          else b.pos.add(step);
          if (b.pos.y < 0.06) { b.pos.y = 0.06; b.vel.y = Math.abs(b.vel.y) * 0.35; b.vel.x *= 0.6; b.vel.z *= 0.6; if (b.vel.length() < 0.8) b.vel.set(0, 0, 0); }
          b.o.rotation.x += b.spin.x * dt; b.o.rotation.z += b.spin.z * dt;
        }
        b.o.position.copy(b.pos);
        if (b.t > (b.k === 'f' ? FLASH_FUSE : FUSE) && this.auth) this.blow(b);
        else if (b.t > FUSE + 3) this.remove(b); // client never heard back
      } else {
        if (b.veh) { if (b.veh.hidden) { this.auth ? this.blow(b) : this.remove(b); continue; } b.pos.copy(this.fromLocal(b.veh, b.off)); b.o.quaternion.copy(b.q0).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.veh.yaw - b.yaw0)); }
        b.o.position.copy(b.pos);
        if (b.led) b.led.emissiveIntensity = (b.t % 1) < 0.12 ? 4 : 0;
        if (b.t > 120 && this.auth) this.blow(b); // charges do not sit forever
      }
    }
  }
}
