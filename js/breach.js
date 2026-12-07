// v2.1 breaching: real doors on every ground-floor entrance (one InstancedMesh, collider boxes), pushed open by walking
// into them, kicked (F / KICK), blown with a placeable door charge (B), bullet-chewed, plus flashbangs (T, white-out +
// ringing, stunned AI) and a riot shield (Y: frontal bullets stop, pistol only, slower). AI opens doors by walking up to them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Box, lineOfSight } from './physics.js';
import { fwdVec } from './player.js';

const DOOR_H = 2.45, CHARGES = 2, FLASHES = 2, CHARGE_FUSE = 2.6;
const COLS = [0x5a3a22, 0x2f4a3a, 0x7a2a22, 0x2a3a52, 0x4a3a30];
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();

function doorGeo(w, low) {
  if (low) { // LOW: two quads (4 triangles) keep the batch at the v2.0 triangle budget
    const parts = [0, 1].map(k => { const g = new THREE.PlaneGeometry(w, DOOR_H); if (k) g.rotateY(Math.PI); g.translate(w / 2, DOOR_H / 2, k ? -0.035 : 0.035); const n = g.attributes.position.count, c = new Float32Array(n * 3).fill(1); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); return g; });
    const g = mergeGeometries(parts); parts.forEach(p => p.dispose()); return g;
  }
  const parts = [], add = (x0, y0, z0, x1, y1, z1, k) => {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { c[i * 3] = k[0]; c[i * 3 + 1] = k[1]; c[i * 3 + 2] = k[2]; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); parts.push(g);
  }, H = DOOR_H, t = 0.035;
  add(0, 0, -t, w, H, t, [1, 1, 1]);
  for (const z of [-1, 1]) for (const [a, b] of [[0.14, 0.46], [0.54, 0.86]]) add(w * a, H * 0.07, z * t - (z < 0 ? 0.012 : 0), w * b, H * 0.46, z * t + (z > 0 ? 0.012 : 0), [0.72, 0.72, 0.72]);
  for (const z of [-1, 1]) add(w - 0.2, 1.0, z * t - (z < 0 ? 0.045 : 0), w - 0.07, 1.06, z * t + (z > 0 ? 0.045 : 0), [2.6, 2.2, 1.4]);
  const g = mergeGeometries(parts); parts.forEach(p => p.dispose()); return g;
}

class Door {
  constructor(br, s, i) {
    this.br = br; this.i = i; this.w = s.w - 0.1; this.state = 0; this.swing = 0; this.target = 0; this.rate = 5; this.hp = 150; this.push = 0; this.kicked = false;
    const side = s.axis === 'x';
    this.yaw = side ? 0 : Math.PI / 2; this.nz = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); // local +Z in world
    this.ax = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));                                 // local +X (hinge -> free edge)
    this.y = s.base + 0.01; this.steel = s.steel;
    const cx = side ? s.at : s.f, cz = side ? s.f : s.at; this.c = new THREE.Vector3(cx, this.y + DOOR_H / 2, cz);
    this.hinge = this.c.clone().addScaledVector(this.ax, -this.w / 2); this.hinge.y = this.y;
    const hx = side ? this.w / 2 : 0.09, hz = side ? 0.09 : this.w / 2;
    this.box = new Box(new THREE.Vector3(cx - hx, this.y - 0.01, cz - hz), new THREE.Vector3(cx + hx, this.y + DOOR_H, cz + hz), 'wood');
    this.box.door = true; this.box.owner = { damage: (d, by, pt) => this.damage(d, pt) };
    this.col = new THREE.Color(s.steel ? 0x4a5046 : COLS[i % COLS.length]);
    this.fly = null;
  }
  get closed() { return this.state === 0; }
  dropBox() { this.box.min.y = -60; this.box.max.y = -59; }
  restore() { this.box.min.y = this.y - 0.01; this.box.max.y = this.y + DOOR_H; }
  side(from) { return (from.x - this.c.x) * this.nz.x + (from.z - this.c.z) * this.nz.z >= 0 ? 1 : -1; }
  open(from, fast = false) {
    if (this.state !== 0) return false;
    this.state = 1; this.dir = from ? this.side(from) : 1; this.target = this.dir * 1.75; this.rate = fast ? 17 : 5; this.kicked = fast; this.dropBox(); this.br.dirty = true;
    this.br.g.sfx.door(fast ? 'kick' : 'open', this.c); return true;
  }
  damage(d, pt) { if (this.state !== 0) return; this.hp -= d; if (this.hp <= 0) this.breakDown(pt || this.c, null); }
  breakDown(from, blast) { // door torn off its hinges
    if (this.state === 3) return; const wasOpen = this.state; if (this.state === 0) this.dropBox();
    this.state = 3; this.br.dirty = true; const g = this.br.g, dir = from ? this.side(from) : 1;
    const cur = this.curPose(); this.fly = { p: cur.p.clone(), vel: this.nz.clone().multiplyScalar(-dir * (blast ? 7.5 : 4.5)).add(new THREE.Vector3(0, blast ? 3.2 : 1.8, 0)), t: 0, dir, tilt: 0, spin: (Math.random() - 0.5) * 2 };
    g.sfx.door('break', this.c); if (g.fx && g.fx.puff) for (let i = 0; i < 6; i++) g.fx.puff(this.c.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.5, 0)), 0xc9b79a, 0.35, 0.9, 0.5, new THREE.Vector3((Math.random() - 0.5) * 2, 1 + Math.random(), (Math.random() - 0.5) * 2), 2.4);
    if (wasOpen !== 3) this.br.noise(this.c, 24);
  }
  curPose() { _p.copy(this.hinge).addScaledVector(this.ax, 0).add(_s.set(0, DOOR_H / 2, 0)); const a = this.swing, cs = Math.cos(this.yaw + a), sn = Math.sin(this.yaw + a); return { p: new THREE.Vector3(this.hinge.x + cs * this.w / 2, this.y + DOOR_H / 2, this.hinge.z - sn * this.w / 2) }; }
  update(dt) {
    if (this.state === 1 || this.state === 2) {
      const d = this.target - this.swing; if (Math.abs(d) > 0.002) { this.swing += d * (1 - Math.exp(-dt * this.rate)); this.br.dirty = true; if (this.state === 1 && Math.abs(d) < 0.05) this.state = 2; } else if (this.state === 1) this.state = 2;
    } else if (this.state === 3 && this.fly) {
      const f = this.fly; f.t += dt; f.vel.y -= 13 * dt; f.p.addScaledVector(f.vel, dt); const rest = this.y + 0.06;
      if (f.p.y < rest) { f.p.y = rest; f.vel.y *= -0.2; f.vel.x *= 0.7; f.vel.z *= 0.7; }
      f.tilt = Math.min(1.5, f.tilt + dt * 5); this.br.dirty = true;
      if (f.t > 14) { this.fly = null; this.gone = true; }
    }
  }
  write(mesh) {
    if (this.state === 3) {
      if (!this.fly) { _m.makeScale(0, 0, 0); mesh.setMatrixAt(this.i, _m); return; }
      const f = this.fly; _e.set(-f.dir * f.tilt * -1, this.yaw + f.spin * Math.min(1, f.t), 0, 'YXZ'); _q.setFromEuler(_e);
      _e.set(0, this.yaw + f.spin * Math.min(1, f.t), 0); const qy = new THREE.Quaternion().setFromEuler(_e), qx = new THREE.Quaternion().setFromAxisAngle(this.ax, -f.dir * f.tilt * 0.98);
      _q.copy(qx).multiply(qy); _p.set(0, 0, 0); // pivot is the hinge edge: place the geometry origin so its centre follows f.p
      const off = new THREE.Vector3(-this.w / 2, -DOOR_H / 2, 0).applyQuaternion(_q); _p.copy(f.p).add(off); _m.compose(_p, _q, _s.set(1, 1, 1)); mesh.setMatrixAt(this.i, _m); return;
    }
    _e.set(0, this.yaw + this.swing, 0); _q.setFromEuler(_e); _m.compose(_p.copy(this.hinge), _q, _s.set(1, 1, 1)); mesh.setMatrixAt(this.i, _m);
  }
}

export class Breach {
  constructor(g) {
    this.g = g; this.doors = []; this.mesh = null; this.boxes = null; this.dirty = false; this.charges = []; this.chargeN = CHARGES; this.flashes = FLASHES; this.shield = false; this.kickCool = 0; this.wasDead = false;
    this.flash = null; this.near = null; this.shieldMesh = null; this.chargeMesh = null; this.stats = { kicks: 0, charges: 0, flashes: 0, blocked: 0 };
    const css = document.createElement('style'); css.textContent = `
#flashW{position:fixed;inset:0;background:#fff;opacity:0;pointer-events:none;z-index:48;display:none}
#doorHint{position:fixed;left:50%;top:58%;transform:translateX(-50%);z-index:30;display:none;pointer-events:none;font:700 13px/1 var(--font,sans-serif);letter-spacing:.12em;color:#fff;text-shadow:0 1px 6px #000;background:rgba(10,14,20,.55);border:1px solid rgba(255,255,255,.22);padding:8px 14px;border-radius:3px;white-space:nowrap}
#doorHint kbd{font:inherit;background:#f2cf3d;color:#111;padding:2px 6px;border-radius:2px;margin:0 4px 0 8px}#doorHint kbd:first-child{margin-left:0}
#breachHud{position:fixed;left:14px;bottom:92px;z-index:20;font:700 11px/1.5 var(--font,sans-serif);letter-spacing:.1em;color:#d8dde3;text-shadow:0 1px 4px #000;pointer-events:none}
#breachHud kbd{background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.3);padding:0 5px;border-radius:2px;margin-right:4px;font:inherit}#breachHud .on{color:#f2cf3d}
body.photomode #breachHud,body.photomode #doorHint,body.photomode #flashW{display:none!important}body.mobile #breachHud{display:none}body.mobile .bombbtn.ctx:not(.on){display:none}body.editing .bombbtn.ctx{display:flex!important}#tShield.armed{border-color:#f2cf3d!important;color:#f2cf3d}.bombbtn b{text-align:center}`;
    document.head.appendChild(css);
    const mk = (id, cls, html, parent) => { const e = document.createElement('div'); e.id = id; if (cls) e.className = cls; if (html) e.innerHTML = html; (parent || document.body).appendChild(e); return e; };
    this.elFlash = mk('flashW'); this.elHint = mk('doorHint'); this.elHud = mk('breachHud');
  }
  get auth() { const mp = this.g.mp; return !mp || !mp.active; }
  // ---------------------------------------------------------------- world
  ensure() { const w = this.g.world; if (this.boxes !== w.boxes) this.build(); }
  build() {
    const g = this.g, w = g.world; this.clearAll(); this.boxes = w.boxes;
    if (!this.auth || !w.doorSites || !w.doorSites.length) return;
    const sites = w.doorSites; this.doors = sites.map((s, i) => new Door(this, s, i));
    const geo = doorGeo(this.doors[0].w, g.settings.gPreset === 'low'), mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.05 });
    // every door shares one geometry; sites with another width scale along X
    this.mesh = new THREE.InstancedMesh(geo, mat, this.doors.length); this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.receiveShadow = true;
    this.doors.forEach((d, i) => { this.mesh.setColorAt(i, d.col); w.boxes.push(d.box); });
    this.mesh.instanceColor.needsUpdate = true; this.dirty = true; g.scene.add(this.mesh); this.flush();
  }
  clearAll() {
    if (this.mesh) { this.g.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh = null; }
    for (const c of this.charges) this.g.scene.remove(c.o); this.charges.length = 0; this.doors = []; this.near = null;
  }
  reset() { // new life / new mission: doors shut again, kit refilled
    for (const d of this.doors) { d.state = 0; d.swing = 0; d.target = 0; d.hp = 150; d.fly = null; d.gone = false; d.push = 0; d.restore(); }
    for (const c of this.charges) this.g.scene.remove(c.o); this.charges.length = 0; this.chargeN = CHARGES; this.flashes = FLASHES; this.dirty = true; this.flash = null; this.setShield(false, true); this.flush(); this.hud();
  }
  flush() { if (!this.mesh) return; for (const d of this.doors) d.write(this.mesh); this.mesh.instanceMatrix.needsUpdate = true; this.dirty = false; }
  nearest(pos, r = 3) { let b = null, bd = r; for (const d of this.doors) { if (d.state === 3) continue; const dd = Math.hypot(d.c.x - pos.x, d.c.z - pos.z); if (dd < bd) { bd = dd; b = d; } } return b; }
  nearestClosed(pos, r = 3, fwd = null) { let b = null, bd = r; for (const d of this.doors) { if (d.state !== 0) continue; const dx = d.c.x - pos.x, dz = d.c.z - pos.z, dd = Math.hypot(dx, dz); if (dd >= bd) continue; if (fwd && dd > 0.9 && (dx * fwd.x + dz * fwd.z) / dd < 0.45) continue; bd = dd; b = d; } return b; }
  noise(pos, r) { for (const e of this.g.enemies) if (!e.dead && e.pos.distanceTo(pos) < r) e.alert(); }
  // ---------------------------------------------------------------- player actions
  kick() {
    const g = this.g, p = g.player; if (this.kickCool > 0 || p.dead) return false; const fw = fwdVec(p.yaw), d = this.nearestClosed(p.pos, 2.3, fw); if (!d) return false;
    this.kickCool = 0.8; this.stats.kicks++; p.c.kick && p.c.kick(1.2); g.shake = Math.min(3, (g.shake || 0) + 1.2); g.haptic && g.haptic(30);
    d.open(p.pos, true); this.noise(d.c, 16);
    for (const e of g.enemies) if (!e.dead && e.pos.distanceTo(d.c) < 1.9) { e.stun = Math.max(e.stun || 0, 1.6); e.alert(); e.damage && e.damage(8, fw.clone(), false); }
    if (g.fx && g.fx.puff) g.fx.puff(d.c.clone(), 0xc9b79a, 0.3, 0.7, 0.4, new THREE.Vector3(0, 0.6, 0), 2);
    return true;
  }
  placeCharge() {
    const g = this.g, p = g.player; if (p.dead) return false; const d = this.nearestClosed(p.pos, 2.8, fwdVec(p.yaw));
    if (!d) { g.hud.toast && g.hud.toast('STAND AT A DOOR TO PLACE A CHARGE'); return false; }
    if (this.chargeN <= 0) { g.hud.toast && g.hud.toast('NO DOOR CHARGES'); return false; }
    if (this.charges.some(c => c.door === d)) return false;
    this.chargeN--; const s = d.side(p.pos), o = this.chargeModel(); const pos = d.c.clone().addScaledVector(d.nz, s * 0.1); pos.y = d.y + 1.05;
    o.position.copy(pos); o.rotation.y = d.yaw + (s < 0 ? Math.PI : 0); g.scene.add(o); this.charges.push({ o, door: d, t: 0, last: 0, pos, led: o.userData.led });
    g.sfx.ui && g.sfx.ui('press'); g.hud.toast && g.hud.toast('CHARGE SET · STEP BACK'); this.stats.charges++; this.hud(); return true;
  }
  chargeModel() {
    const g = new THREE.Group(); const body = new THREE.MeshStandardMaterial({ color: 0x2a2d2a, roughness: 0.6, metalness: 0.3 }), led = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff2010, emissiveIntensity: 0 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.5, 0.06), body), l = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.02), led); l.position.set(0.1, 0.18, 0.04);
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.02), new THREE.MeshStandardMaterial({ color: 0xcdbb8f, roughness: 0.9 })); t.position.set(0, -0.1, 0.04);
    g.add(b, l, t); g.userData.led = led; return g;
  }
  blowCharge(c) {
    const g = this.g; g.scene.remove(c.o); this.charges.splice(this.charges.indexOf(c), 1); const d = c.door;
    g.destruct.explode(c.pos.clone(), { R: 5, dmg: 70, by: 'local', kind: 'c4' }); d.breakDown(g.player.pos, true);
    for (const e of g.enemies) if (!e.dead && e.pos.distanceTo(c.pos) < 8) { e.stun = Math.max(e.stun || 0, 3.5); e.alert(); }
    this.flashAt(c.pos.clone(), 0.5, true); this.noise(c.pos, 40);
  }
  toggleShield() { return this.setShield(!this.shield); }
  setShield(on, silent) {
    const g = this.g, p = g.player; if (on === this.shield) return this.shield;
    if (on) {
      const i = p.slots.findIndex(s => s.w.id === 'pistol');
      if (i < 0) { if (!silent) g.hud.toast && g.hud.toast('RIOT SHIELD NEEDS A PISTOL'); return false; }
      if (p.dead || p.vehicle) return false;
      this.shield = true; if (p.wi !== i || p.switching) { p.shield = false; p.switchTo(i); } p.shield = true;
      if (!this.shieldMesh) this.shieldMesh = this.shieldModel(); p.c.root.add(this.shieldMesh); this.shieldMesh.visible = true; g.sfx.ui && g.sfx.ui('select'); if (!silent) g.hud.toast && g.hud.toast('RIOT SHIELD UP · PISTOL ONLY');
    } else { this.shield = false; p.shield = false; if (this.shieldMesh) { this.shieldMesh.visible = false; if (this.shieldMesh.parent) this.shieldMesh.parent.remove(this.shieldMesh); } if (!silent) g.sfx.ui && g.sfx.ui('back'); }
    this.hud(); return this.shield;
  }
  shieldModel() {
    const grp = new THREE.Group(), R = 0.55, th = 1.25;
    const frame = new THREE.MeshStandardMaterial({ color: 0x1b1f24, roughness: 0.55, metalness: 0.45, side: THREE.DoubleSide });
    const glass = new THREE.MeshStandardMaterial({ color: 0x6a8aa0, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 1.0, 14, 1, true, Math.PI - th / 2, th), frame); body.position.y = 0.0;
    const win = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.004, R + 0.004, 0.2, 12, 1, true, Math.PI - th * 0.34, th * 0.68), glass); win.position.y = 0.26;
    grp.add(body, win); grp.position.set(-0.22, 1.12, -0.38 - R * 0.0); grp.rotation.y = Math.PI; // convex face forward (-Z), left of centre
    grp.children.forEach(m => { m.position.z += 0; }); grp.position.z = -0.36 + R;
    return grp;
  }
  // ---------------------------------------------------------------- flashbang
  flashAt(c, power = 1, quiet = false) {
    const g = this.g, p = g.player, boxes = g.world.boxes; const R = 15 * power; this.stats.flashes++;
    if (!quiet) g.sfx.flashbang(c);
    this.burst(c);
    for (const e of g.enemies) {
      if (e.dead) continue; const d = e.pos.distanceTo(c); if (d > R) continue;
      const h = e.pos.clone().setY(e.pos.y + 1.5); if (!lineOfSight(boxes, c, h)) continue;
      const to = c.clone().sub(e.pos).setY(0).normalize(), face = fwdVec(e.c.yaw).dot(to), k = 1 - d / R;
      e.stun = Math.max(e.stun || 0, (2.2 + 4.8 * k) * (face > -0.2 ? 1 : 0.55)); e.alert(); e.path = null;
    }
    if (g.squad) for (const m of g.squad.members) { if (m.dead) continue; const d = m.pos.distanceTo(c); if (d < 5 && lineOfSight(boxes, c, m.pos.clone().setY(m.pos.y + 1.4))) m.stun = Math.max(m.stun || 0, 1.5 * (1 - d / 5) + 0.5); }
    if (g.hostages) for (const h of g.hostages) { if (h.dead) continue; const d = h.pos.distanceTo(c); if (d < R && lineOfSight(boxes, c, h.pos.clone().setY(h.pos.y + 1.4))) h.stun = Math.max(h.stun || 0, 3); }
    // the player: distance, line of sight and where the camera looks
    const cam = g.camera.position, dv = c.clone().sub(cam), d = dv.length();
    if (d < 20 && !p.dead) {
      const seen = lineOfSight(boxes, c, cam.clone()), dir = g.camera.getWorldDirection(new THREE.Vector3()), face = d > 0.1 ? dir.dot(dv.clone().divideScalar(d)) : 1;
      let k = power * Math.max(0, 1 - d / 20) * (seen ? 1 : 0.18) * (face > 0 ? 0.55 + 0.45 * face : 0.35 + 0.2 * (1 + face));
      if (p.shield && !seen) k = 0; if (k > 0.03) { const dur = 1.2 + 4.8 * k; this.flash = { t: 0, dur, a: Math.min(1, 0.35 + k * 1.1) }; g.sfx.ring(Math.min(1, k * 1.4), dur + 1); }
    }
  }
  burst(c) {
    const g = this.g; if (!this.spr) { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,250,235,.7)'); gr.addColorStop(1, 'rgba(255,240,200,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
      const t = new THREE.CanvasTexture(cv); this.spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); this.spr.visible = false; g.scene.add(this.spr); }
    this.spr.position.copy(c); this.spr.userData.t = 0; this.spr.visible = true;
    if (g.fx && g.fx.puff) for (let i = 0; i < 8; i++) g.fx.puff(c.clone(), 0xd8d8d8, 0.5, 2.2, 0.35, new THREE.Vector3((Math.random() - 0.5) * 4, 0.6 + Math.random(), (Math.random() - 0.5) * 4), 3);
  }
  // ---------------------------------------------------------------- per frame
  update(dt, inp) {
    this.ensure(); const g = this.g, p = g.player; this.kickCool -= dt;
    if (this.wasDead && !p.dead) this.reset(); this.wasDead = p.dead;
    const canAct = !p.dead && !p.vehTrans && !p.vehicle && g.state === 'playing' && this.auth && !g.phoneOpen;
    for (const d of this.doors) d.update(dt);
    // AI walks through doors
    const act = []; for (const e of g.enemies) if (!e.dead) act.push(e); if (g.squad) for (const m of g.squad.members) if (!m.dead) act.push(m); if (g.hostages) for (const h of g.hostages) if (!h.dead) act.push(h);
    for (const d of this.doors) if (d.state === 0) for (const a of act) { const dx = a.pos.x - d.c.x, dz = a.pos.z - d.c.z; if (dx * dx + dz * dz < 1.3 && !(a.stun > 0) && a.order !== 'stack' && (a.state === 'chase' || a.path || !a.state)) { d.open(a.pos); break; } }
    // player: push a door open by leaning on it
    const fw = fwdVec(p.yaw); this.near = canAct ? this.nearestClosed(p.pos, 2.4, fw) : null;
    if (canAct && this.near && p.moving) { const d = this.near, dx = d.c.x - p.pos.x, dz = d.c.z - p.pos.z, dd = Math.hypot(dx, dz); const vs = (p.vel.x * dx + p.vel.z * dz) / Math.max(dd, 0.01); if (dd < 1.35 && vs > 0.8) { d.push += dt; if (d.push > 0.45) { d.open(p.pos); d.push = 0; } } else d.push = Math.max(0, d.push - dt); }
    if (inp.kickPressed) { inp.kickPressed = false; if (canAct) this.kick(); }
    if (inp.chargePressed) { inp.chargePressed = false; if (canAct) this.placeCharge(); }
    if (inp.shieldPressed) { inp.shieldPressed = false; if (!p.dead && g.state === 'playing') this.toggleShield(); }
    if (this.shield && (p.dead || p.vehicle || (p.slots[p.wi] && p.slots[p.wi].w.id !== 'pistol' && !p.switching && p.pendingWi < 0))) this.setShield(false, true);
    for (const c of [...this.charges]) { c.t += dt; const per = Math.max(0.12, 0.5 - c.t * 0.17); if (c.t - c.last > per) { c.last = c.t; g.sfx.beep(c.pos, c.t > CHARGE_FUSE - 0.8); if (c.led) c.led.emissiveIntensity = 5; } else if (c.led && c.t - c.last > 0.07) c.led.emissiveIntensity = 0; if (c.t >= CHARGE_FUSE) this.blowCharge(c); }
    if (this.dirty) this.flush();
    // draw the door batch only while one is near the view (keeps LOW draw calls / triangles at the v2.0 level when none is in sight)
    if (this.mesh) { const cp = g.camera.position, cf = g.camera.getWorldDirection(this._fw || (this._fw = new THREE.Vector3())); let vis = false; for (const d of this.doors) { if (d.state === 3 && !d.fly) continue; const dx = d.c.x - cp.x, dz = d.c.z - cp.z, dd = dx * dx + dz * dz; if (dd < 100 || (dd < 3600 && dx * cf.x + dz * cf.z > -0.25 * Math.sqrt(dd))) { vis = true; break; } } this.mesh.visible = vis; }
    // flash sprite, white-out overlay
    if (this.spr && this.spr.visible) { const t = this.spr.userData.t += dt; const s = 1.5 + t * 14; this.spr.scale.set(s, s, 1); this.spr.material.opacity = Math.max(0, 1 - t / 0.35); if (t > 0.35) this.spr.visible = false; }
    if (this.flash) { const f = this.flash; f.t += dt; const u = f.t / f.dur, a = u < 0.28 ? f.a : f.a * Math.pow(Math.max(0, 1 - (u - 0.28) / 0.72), 1.6); this.elFlash.style.display = 'block'; this.elFlash.style.opacity = a.toFixed(3); if (u >= 1) { this.flash = null; this.elFlash.style.display = 'none'; } }
    else if (this.elFlash.style.display !== 'none') this.elFlash.style.display = 'none';
    if (this.shieldMesh && this.shield) this.shieldMesh.visible = !p.dead;
    this.hud(canAct);
  }
  hud(canAct = true) {
    const g = this.g, near = canAct && this.near, mobile = document.body.classList.contains('mobile');
    const hint = near && !this.shield ? (mobile ? 'KICK THE DOOR' : '<kbd>F</kbd>KICK<kbd>B</kbd>CHARGE ×' + this.chargeN + '<kbd>T</kbd>FLASH ×' + this.flashes + '<small style="opacity:.6;letter-spacing:.06em"> &nbsp;or walk into it</small>') : '';
    if (this.elHint._t !== hint) { this.elHint._t = hint; this.elHint.innerHTML = hint; this.elHint.style.display = hint ? 'block' : 'none'; }
    const t = `<div><kbd>F</kbd>KICK &nbsp;<kbd>B</kbd>CHARGE ×${this.chargeN} &nbsp;<kbd>T</kbd>FLASH ×${this.flashes} &nbsp;<kbd>Y</kbd><span class="${this.shield ? 'on' : ''}">SHIELD ${this.shield ? 'UP' : ''}</span></div>`;
    if (this.elHud._t !== t) { this.elHud._t = t; this.elHud.innerHTML = t; }
    this.elHud.style.display = g.state === 'playing' && !mobile && !g.photo ? 'block' : 'none';
    const kb = document.getElementById('tKick'); if (kb) kb.classList.toggle('on', !!near);
    const set = (id, n) => { const e = document.getElementById(id); if (e && e.textContent !== String(n)) { e.textContent = n; e.parentElement.classList.toggle('empty', !n); } }; set('tChargeN', this.chargeN); set('tFlashN', this.flashes);
    const sb = document.getElementById('tShield'); if (sb) sb.classList.toggle('armed', this.shield);
  }
  // a shielded player takes bullets from the front on the shield
  blocks(fromPos) {
    const p = this.g.player; if (!this.shield || !fromPos) return false; const to = fromPos.clone().sub(p.pos).setY(0); if (to.lengthSq() < 1e-4) return false; to.normalize();
    return fwdVec(p.yaw).dot(to) > 0.5;
  }
}
