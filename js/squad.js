// v2.1 AI teammates. Called in from the phone (Contacts > Backup); stage 7 adds the orders (follow / hold / breach / stack / cover).
// A Mate quacks like the Player for Enemy.update (pos, vel, chest(), crouch, dead, damage()), so hostiles can pick one as their target.
import * as THREE from 'three';
import { resolveCircle, lineOfSight, raycastBoxes, groundHeight } from './physics.js';
import { GAIT_SPEED } from './character.js';
import { angDiff, fwdVec, rightVec } from './player.js';

const LOOKS = ['swat_blue', 'breacher_blue', 'swat_blue'];
const NAMES = ['HAWK', 'ROOK', 'DOC'];
const chestOf = (e) => e.chest ? e.chest() : e.pos.clone().add(new THREE.Vector3(0, e.crouch ? 0.8 : 1.25, 0));
export const ORDERS = ['follow', 'hold', 'stack', 'breach', 'cover'];

export class Mate {
  constructor(squad, i, pos) {
    const g = this.g = squad.g; this.sq = squad; this.i = i; this.name = NAMES[i % NAMES.length];
    this.c = g.factory.create({ look: LOOKS[i % LOOKS.length] }); g.scene.add(this.c.root); this.c.setGun('m4a1');
    this.pos = pos.clone(); this.vel = new THREE.Vector3(); this.radius = 0.36; this.hp = 130; this.dead = false; this.deadT = 0; this.vehicle = null; this.crouch = false;
    this.order = 'follow'; this.path = null; this.pathT = 0; this.enemy = null; this.perT = Math.random() * 0.3; this.shotT = 0; this.burst = 0; this.react = 0; this.slot = i; this.lastPhase = 0; this.holdPos = null; this.coverPos = null; this.arrive = true; this.canSee = false; this.lastSeen = -9;
    this.c.root.position.copy(this.pos); this.c.play('idle', { fade: 0 });
    // floating marker (shared texture)
    this.tag = squad.makeTag(this.name); this.tag.position.set(0, 2.25, 0); this.c.root.add(this.tag);
  }
  chest() { return this.pos.clone().add(new THREE.Vector3(0, this.crouch ? 0.8 : 1.25, 0)); }
  head() { return this.pos.clone().add(new THREE.Vector3(0, this.crouch ? 1.05 : 1.55, 0)); }
  damage(amount, fromPos) {
    if (this.dead) return; this.hp -= amount; this.lastHurt = this.g.time;
    if (this.hp <= 0) { this.dead = true; this.deadT = 0; this.c.aimPitch = 0; this.c.play('death from the front', { fade: 0.12, once: true }); this.tag.visible = false; this.g.hud.toast(`${this.name} IS DOWN`, 'red'); this.sq.onDown(this); }
  }
  goTo(p, dt, speed, run = true) { // follow a nav path toward p; returns true on arrival
    this.pathT -= dt; if (!this.path || this.pathT <= 0) { this.path = this.g.world.nav.findPath(this.pos, p); this.pathT = 0.9 + Math.random() * 0.4; }
    if (!this.path || !this.path.length) { this.pathT = 0.25; return this.pos.distanceTo(p) < 1.2; }
    const tgt = this.path[0], d = new THREE.Vector3(tgt.x - this.pos.x, 0, tgt.z - this.pos.z), len = d.length();
    if (len < 0.45) { this.path.shift(); return !this.path.length; } d.divideScalar(len);
    const yawT = Math.atan2(-d.x, -d.z); this.c.yaw += angDiff(yawT, this.c.yaw) * Math.min(1, dt * 8);
    const fw = fwdVec(this.c.yaw); this.pos.addScaledVector(fw, speed * dt * Math.max(0, fw.dot(d))); this.moving = true; return false;
  }
  update(dt) {
    const g = this.g, p = g.player;
    if (this.dead) { this.deadT += dt; if (this.deadT > 8) this.c.root.position.y -= dt * 0.45; this.c.update(dt); return; }
    if (g.time - (this.lastHurt || -99) > 6 && this.hp < 130) this.hp = Math.min(130, this.hp + 10 * dt);
    // perception: nearest visible hostile
    this.perT -= dt;
    if (this.perT <= 0) {
      this.perT = 0.25; let best = null, bd = 42; const h = this.head();
      for (const e of g.enemies) { if (e.dead) continue; const d = e.pos.distanceTo(this.pos); if (d < bd && lineOfSight(g.world.boxes, h, e.head())) { bd = d; best = e; } }
      if (best !== this.enemy) { this.react = 0.25 + Math.random() * 0.35; } this.enemy = best; this.canSee = !!best; if (best) this.lastSeen = g.time;
    }
    this.moving = false; let anim = 'idle', animTS = 1, speed = 0; const e = this.enemy, toP = p.pos.clone().sub(this.pos), dP = Math.hypot(toP.x, toP.z);
    const stunned = this.stun > 0; if (stunned) this.stun -= dt;
    const fire = e && !e.dead && !stunned;
    if (stunned) { anim = 'idle'; this.crouch = false; }
    else if (this.arrive) { // sprint in from off-screen, then settle into the formation
      speed = 5.4; anim = 'run forward'; animTS = speed / GAIT_SPEED.run;
      if (this.goTo(this.formationPos(), dt, speed) || dP < 6) this.arrive = false;
    } else if (this.order === 'hold' || this.order === 'cover' || this.order === 'stack' || this.order === 'breach') {
      const dest = this.order === 'hold' ? this.holdPos : this.order === 'cover' ? this.coverPos : this.order === 'breach' ? this.entryPos : this.stackPos;
      if (dest && this.pos.distanceTo(dest) > 0.8 && (!(fire && this.order === 'hold') || this.pos.distanceTo(dest) > 5)) { speed = 4.6; anim = 'run forward'; animTS = speed / GAIT_SPEED.run; this.goTo(dest, dt, speed); }
      else if (this.order === 'stack' || this.order === 'cover') { this.crouch = true; if (!fire) anim = 'idle crouching aiming'; }
    } else { // follow
      const fp = this.formationPos(); const d = this.pos.distanceTo(fp);
      if (!fire || d > 9) { if (d > 1.4) { speed = d > 7 ? 5 : GAIT_SPEED.walk * 1.5; anim = speed > 3 ? 'run forward' : 'walk forward'; animTS = speed / (speed > 3 ? GAIT_SPEED.run : GAIT_SPEED.walk); this.goTo(fp, dt, speed); } }
    }
    if (fire && !this.arrive && speed < 3) { // aim and shoot
      const t = chestOf(e), toE = t.clone().sub(this.pos), dist = Math.hypot(toE.x, toE.z);
      const yawT = Math.atan2(-toE.x, -toE.z); this.c.yaw += angDiff(yawT, this.c.yaw) * Math.min(1, dt * 9);
      if (!speed) anim = this.crouch ? 'idle crouching aiming' : 'idle aiming'; else anim = anim;
      this.c.aimPitch += (Math.atan2(toE.y - 0.3, dist) * 0.9 - this.c.aimPitch) * Math.min(1, dt * 8);
      this.react -= dt; this.shotT -= dt;
      if (this.react <= 0 && this.shotT <= 0) { if (this.burst <= 0) this.burst = 3 + (Math.random() * 4 | 0); this.shoot(e, dist); this.burst--; this.shotT = this.burst > 0 ? 0.1 + Math.random() * 0.03 : 0.5 + Math.random() * 0.8; }
    } else { this.c.aimPitch *= 0.9; if (!this.crouch || speed || (this.order !== 'stack' && this.order !== 'cover')) this.crouch = false; }
    // collision + separation
    resolveCircle(g.world.boxes, this.pos, this.radius, 1.8);
    for (const o of this.sq.members) if (o !== this && !o.dead) { const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z, d2 = dx * dx + dz * dz; if (d2 < 0.64 && d2 > 1e-6) { const d = Math.sqrt(d2), push = (0.8 - d) * 0.5; this.pos.x += dx / d * push; this.pos.z += dz / d * push; } }
    if (dP < 1.1 && dP > 1e-4) { const k = (1.1 - dP) * 0.6; this.pos.x -= toP.x / dP * k; this.pos.z -= toP.z / dP * k; }
    const before = this.lastPos || this.pos; this.vel.set((this.pos.x - before.x) / Math.max(dt, 1e-3), 0, (this.pos.z - before.z) / Math.max(dt, 1e-3)); this.lastPos = this.pos.clone();
    this.pos.y = groundHeight(g.world.boxes, this.pos, this.radius, 0.45);
    this.c.upperTarget = fire && speed > 0 && speed < 3 ? 1 : 0; this.c.upperName = 'idle aiming';
    this.c.play(anim, { fade: 0.25, sync: /^(walk|run)/.test(this.c.currentName) && /^(walk|run)/.test(anim), timeScale: animTS });
    if (speed > 0) { const ph = this.c.phase(); if ((this.lastPhase < 0.5 && ph >= 0.5) || ph < this.lastPhase) g.sfx.step(this.pos, 0.08); this.lastPhase = ph; }
    this.c.root.position.copy(this.pos); this.c.update(dt);
  }
  // the slot in the formation behind / beside the player
  formationPos() {
    const p = this.g.player, n = Math.max(1, this.sq.alive().length), k = this.sq.alive().indexOf(this), a = p.yaw + Math.PI + (k - (n - 1) / 2) * 0.9, r = 3.2 + (k % 2) * 1.2;
    return new THREE.Vector3(p.pos.x + Math.sin(a) * r, 0, p.pos.z + Math.cos(a) * r);
  }
  shoot(e, dist) {
    const g = this.g, muzzle = this.c.muzzle.getWorldPosition(new THREE.Vector3()), t = chestOf(e);
    const hit = Math.random() < THREE.MathUtils.clamp(0.62 - dist / 90, 0.2, 0.62);
    const tgt = t.clone(); if (!hit) tgt.add(new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8 - 0.3, Math.random() - 0.5).normalize().multiplyScalar(0.6 + Math.random()));
    const dir = tgt.clone().sub(muzzle).normalize(), wh = raycastBoxes(g.world.boxes, muzzle, dir, 120), dT = muzzle.distanceTo(tgt);
    g.fx.muzzleFlash(this.c.muzzle, dir, false, 0.9); this.c.kick(0.7); g.fx.shell(this.c); g.sfx.gunshot(muzzle, 0.8, 'rifle');
    if (wh && wh.t < dT - 0.1) { g.fx.tracer(muzzle, wh.point, false); g.fx.impact(wh.point, wh.normal, wh.box.mat); return; }
    g.fx.tracer(muzzle, hit ? t : (wh ? wh.point : muzzle.clone().addScaledVector(dir, 80)), false);
    if (hit) { const head = Math.random() < 0.12; g.dmgSrc = this; e.damage(15 * (head ? 2.2 : 1), dir.clone(), head); g.dmgSrc = null; }
  }
}

export class Squad {
  constructor(g) {
    this.g = g; this.members = []; this.cool = 0; this.order = 'follow';
    const c = document.createElement('canvas'); c.width = 128; c.height = 40; this.tagCv = c; this.tagCache = {};
  }
  alive() { return this.members.filter(m => !m.dead); }
  makeTag(name) {
    if (!this.tagCache[name]) {
      const c = document.createElement('canvas'); c.width = 128; c.height = 44; const x = c.getContext('2d');
      x.fillStyle = 'rgba(10,18,32,.72)'; x.beginPath(); x.roundRect(2, 2, 124, 28, 8); x.fill(); x.strokeStyle = '#5ea8f0'; x.lineWidth = 2; x.stroke();
      x.fillStyle = '#cfe6ff'; x.font = '700 20px "Barlow Condensed", sans-serif'; x.textAlign = 'center'; x.fillText(name, 64, 24);
      x.fillStyle = '#5ea8f0'; x.beginPath(); x.moveTo(54, 32); x.lineTo(74, 32); x.lineTo(64, 42); x.fill();
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; this.tagCache[name] = t;
    }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tagCache[name], depthTest: false, transparent: true, fog: false })); s.scale.set(1.15, 0.4, 1); s.renderOrder = 8; return s;
  }
  // spawn out of sight behind the player and run in
  callBackup(n = 2) {
    const g = this.g, p = g.player.pos, nav = g.world.nav; if (this.alive().length >= 3) return false;
    n = Math.min(n, 3 - this.alive().length); if (g.sfx.radio) g.sfx.radio('chat', 0.5);
    for (let i = 0; i < n; i++) {
      let sp = null; for (let k = 0; k < 40 && !sp; k++) { const a = g.player.yaw + Math.PI + (Math.random() - 0.5) * 2.4, r = 26 + Math.random() * 14, x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r; const cell = nav.toCell(x, z); if (nav.ok(cell[0], cell[1]) && !g.enemies.some(e => !e.dead && e.pos.distanceTo(new THREE.Vector3(x, 0, z)) < 10)) sp = new THREE.Vector3(x, 0, z); }
      if (!sp) { sp = nav.randomFree(); }
      const m = new Mate(this, this.members.length, sp); this.members.push(m);
    }
    this.cool = 90; return true;
  }
  // ---------------------------------------------------------------- v2.1 orders: follow / hold / cover / stack / breach
  aimPoint(range = 40) {
    const g = this.g, cam = g.camera, dir = cam.getWorldDirection(new THREE.Vector3()), o = cam.position.clone();
    const h = raycastBoxes(g.world.boxes, o, dir, range); const pt = h ? o.clone().addScaledVector(dir, Math.max(0, h.t - 0.5)) : o.clone().addScaledVector(dir, range * 0.4);
    pt.y = 0; const nav = g.world.nav, [i, j] = nav.toCell(pt.x, pt.z), c = nav.nearestFree(i, j); return c ? nav.toWorld(c[0], c[1]) : g.player.pos.clone();
  }
  door(maxD = 32) { const g = this.g, p = g.player; return g.breach ? g.breach.nearestClosed(p.pos, maxD, fwdVec(p.yaw)) : null; }
  reach(m, w) { return w.distanceTo(m.pos) < 2 || !!this.g.world.nav.findPath(m.pos, w); }
  command(order, quiet) {
    const g = this.g, p = g.player, al = this.alive(); if (!ORDERS.includes(order)) return false;
    if (!al.length) { if (!quiet) g.hud.toast && g.hud.toast('NO SQUAD · CALL BACKUP FROM THE PHONE'); return false; }
    this.order = order; this.job = null; const lat = (k, n) => (k - (n - 1) / 2) * 1.7, right = rightVec(p.yaw);
    for (const m of al) { m.arrive = false; }
    if (order === 'follow') for (const m of al) { m.order = 'follow'; m.holdPos = m.coverPos = m.stackPos = m.entryPos = null; m.path = null; }
    else if (order === 'hold') { const pt = this.aimPoint(); const nav = g.world.nav; al.forEach((m, k) => { m.order = 'hold'; const q = pt.clone().addScaledVector(right, lat(k, al.length)), [i, j] = nav.toCell(q.x, q.z), c = nav.nearestFree(i, j); m.holdPos = c ? nav.toWorld(c[0], c[1]) : pt.clone(); if (!this.reach(m, m.holdPos)) m.holdPos = pt.clone(); m.path = null; }); }
    else if (order === 'cover') {
      const foe = g.enemies.filter(e => !e.dead).sort((a, b) => a.pos.distanceTo(p.pos) - b.pos.distanceTo(p.pos))[0], from = foe ? foe.head() : p.pos.clone().addScaledVector(fwdVec(p.yaw), 12).setY(1.5), nav = g.world.nav, used = [];
      al.forEach((m) => {
        let best = null, bd = 1e9; for (let k = 0; k < 60; k++) { const a = Math.random() * 6.28, r = 2 + Math.random() * 9, x = p.pos.x + Math.cos(a) * r, z = p.pos.z + Math.sin(a) * r, [i, j] = nav.toCell(x, z); if (!nav.ok(i, j)) continue; const w = nav.toWorld(i, j); if (used.some(u => u.distanceTo(w) < 1.6)) continue; if (lineOfSight(g.world.boxes, from, w.clone().setY(1.0))) continue; const d = w.distanceTo(m.pos) + w.distanceTo(p.pos) * 0.6; if (d < bd && this.reach(m, w)) { bd = d; best = w; } }
        m.order = 'cover'; m.coverPos = best || p.pos.clone().addScaledVector(right, lat(m.i, 3)); used.push(m.coverPos); m.path = null;
      });
    } else if (order === 'stack' || order === 'breach') {
      const d = this.door();
      if (!d) { g.hud.toast && g.hud.toast('NO CLOSED DOOR NEARBY'); return this.command('hold', true); }
      const side = d.side(p.pos), s = Math.sign((p.pos.x - d.c.x) * d.ax.x + (p.pos.z - d.c.z) * d.ax.z) || 1, V = THREE.Vector3;
      al.forEach((m, k) => { m.order = 'stack'; m.stackPos = d.c.clone().addScaledVector(d.ax, s * (d.w / 2 + 0.75 + k * 0.85)).addScaledVector(d.nz, side * 0.8); m.stackPos.y = 0; m.path = null; m.crouch = false; });
      if (order === 'breach') this.job = { door: d, side, s, phase: 0, t: 0, ent: 0 };
    }
    const names = { follow: 'FOLLOWING', hold: 'HOLDING', cover: 'TAKING COVER', stack: 'STACKING UP', breach: 'BREACHING' };
    g.hud.toast && g.hud.toast(`SQUAD · ${names[order]}`); g.sfx.radio && g.sfx.radio('chat', 0.35); return true;
  }
  runJob(dt) {
    const j = this.job, g = this.g; if (!j) return; j.t += dt; const al = this.alive(); if (!al.length) { this.job = null; return; }
    const d = j.door;
    if (j.phase === 0) { // stack up on the door
      if (al.every(m => m.pos.distanceTo(m.stackPos) < 1.3) || j.t > 9) { j.phase = 1; j.t = 0; for (const m of al) m.crouch = true; }
    } else if (j.phase === 1 && j.t > 0.7) { // lead kicks it
      j.phase = 2; j.t = 0; if (d.state === 0) { d.open(al[0].pos, true); g.breach.noise(d.c, 16); } for (const m of al) m.crouch = false;
    } else if (j.phase === 2 && j.t > 0.5) { // flash through the doorway
      j.phase = 3; j.t = 0; const th = al[Math.min(1, al.length - 1)], inn = d.nz.clone().multiplyScalar(-j.side), p0 = d.c.clone().addScaledVector(inn, 0.6).setY(1.3), v = inn.clone().multiplyScalar(7).setY(2.2);
      if (g.bombs) g.bombs.hostSpawn({ k: 'f', p: [p0.x, p0.y, p0.z], v: [v.x, v.y, v.z] }, 'squad'); g.sfx.radio && g.sfx.radio('chat', 0.4);
    } else if (j.phase === 3 && j.t > 1.9) { // go in
      j.phase = 4; j.t = 0; al.forEach((m, k) => { m.order = 'breach'; const inn = d.nz.clone().multiplyScalar(-j.side); m.entryPos = d.c.clone().addScaledVector(inn, 2.4 + k * 1.3).addScaledVector(d.ax, (k % 2 ? 1 : -1) * 0.9); m.entryPos.y = 0; m.path = null; });
    } else if (j.phase === 4 && j.t > 14) { for (const m of al) { m.order = 'follow'; m.entryPos = null; m.path = null; } this.order = 'follow'; this.job = null; }
  }
  onDown(m) { this.g.sfx.announce && this.g.sfx.announce(`${m.name} is down`); }
  // Enemy.update asks: should this hostile shoot a teammate instead of the player?
  pickFor(e) {
    let best = null, bd = 30; const h = e.head(), pd = e.pos.distanceTo(this.g.player.pos);
    for (const m of this.members) { if (m.dead) continue; const d = m.pos.distanceTo(e.pos); if (d < bd && (d < pd - 3 || !e.canSee) && lineOfSight(this.g.world.boxes, h, m.chest())) { bd = d; best = m; } }
    return best;
  }
  update(dt) {
    if (this.cool > 0) this.cool -= dt;
    this.runJob(dt); for (const m of this.members) m.update(dt);
  }
  radar() { return this.members.filter(m => !m.dead); }
  clear() { this.job = null; this.order = 'follow'; for (const m of this.members) { m.c.root.remove(m.tag); m.c.dispose(this.g.scene); } this.members = []; this.cool = 0; }
}
