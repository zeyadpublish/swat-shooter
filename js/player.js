import * as THREE from 'three';
import { resolveCircle, groundHeight, raycastBoxes, raySphere, rayCapsule } from './physics.js';
import { GAIT_SPEED, locoClip, dirIndexFromInput } from './character.js';
import { WEAPONS, WEAPON_BY_ID, falloff } from './weapons.js';
import { effective } from './attach.js';
import { prog, save as saveProg, MEDKIT_MAX } from './prog.js';
export const HEAL_TIME = 2, HEAL_AMOUNT = 60;

const UP = new THREE.Vector3(0, 1, 0);
export const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
export const fwdVec = (yaw) => new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
export const rightVec = (yaw) => new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));

export class Player {
  constructor(game, char) {
    this.g = game; this.c = char; this.radius = 0.36;
    this.reset(game.world.playerSpawn);
  }
  reset(spawn) {
    this.pos = spawn.clone(); this.vel = new THREE.Vector3(); this.yaw = 0; this.pitch = -0.05; this.c.yaw = 0;
    this.health = 100; this.reloading = 0; this.cool = 0; this.bloom = 0;
    const ids = this.g.loadoutIds ? this.g.loadoutIds() : WEAPONS.map(w => w.id);
    this.slots = ids.map(id => effective(WEAPON_BY_ID[id])).map(w => ({ w, mag: w.mag, reserve: w.reserve })); this.c.eqMap = Object.fromEntries(this.slots.map(s => [s.w.id, s.w.eq])); this.wi = 0; this.lastWi = 1; this.switchT = 0; this.pendingWi = -1; this.triggerUp = true;
    this.c.setGun(this.slots[0].w.id);
    this.crouch = false; this.crouchToggle = false; this.aiming = false; this.grounded = true; this.airTime = 0; this.jumpPhase = null; this.landTimer = 0;
    this.lastHurt = -99; this.dead = false; this.deadTime = 0; this.fireRecent = 0; this.turning = null; this.recoil = 0; this.moving = false; this.sprint = false;
    this.shots = 0; this.hits = 0; this.headshots = 0; this.emptyClicked = false; this.lastPhase = 0; this.healT = 0; this.healAcc = 0; this.vehTrans = null; if (this.c.showMedkit) this.c.showMedkit(false);
    this.c.seatHip = null; this.c.seatYaw = null; this.c.grip = null; // v2.2.2 not seated
    this.c.root.position.copy(this.pos); this.c.aimPitch = 0; this.c.gun.visible = true;
    this.c.play('idle', { fade: 0 });
  }
  // multiplayer respawn: fresh health/ammo at a new spot, keep the match stats
  respawn(spawn, yaw = 0) {
    const keep = { shots: this.shots, hits: this.hits, headshots: this.headshots };
    this.reset(spawn); Object.assign(this, keep); this.yaw = yaw; this.c.yaw = yaw; this.c.root.visible = true; this.g.hud.weaponChanged();
  }
  get slot() { return this.slots[this.wi]; }
  get weapon() { return this.slots[this.wi].w; }
  get mag() { return this.slot.mag; } set mag(v) { this.slot.mag = v; }
  get reserve() { return this.slot.reserve; } set reserve(v) { this.slot.reserve = v; }
  get lowAmmo() { return this.mag <= Math.max(1, Math.ceil(this.weapon.mag * 0.25)); }
  get reloadTime() { return this.weapon.reload; }
  get switching() { return this.switchT > 0; }
  // weapon switch: lower the gun, swap the model at the bottom, raise it again
  switchTo(i) {
    if (this.shield && this.slots[((i % this.slots.length) + this.slots.length) % this.slots.length].w.id !== 'pistol') { if (this.g.hud.toast) this.g.hud.toast('SHIELD UP · PISTOL ONLY'); return; }
    i = ((i % this.slots.length) + this.slots.length) % this.slots.length;
    if (this.dead || (i === this.wi && !this.switching) || i === this.pendingWi) return;
    this.reloading = 0; this.c.mag.visible = true; this.pendingWi = i; this.switchT = 0.5; this.g.sfx.switchWeapon();
  }
  cycle(d) { this.switchTo((this.pendingWi >= 0 ? this.pendingWi : this.wi) + d); }
  lastWeapon() { this.switchTo(this.lastWi); }
  addAmmo(mult = 1) {
    for (const sl of this.slots) { const add = Math.ceil(sl.w.mag * (sl === this.slot ? 2 : 1) * mult); sl.reserve = Math.min(sl.w.reserve * 1.5, sl.reserve + add); }
  }
  get eyeHeight() { return this.crouch ? 1.12 : 1.6; }
  chest() { return this.pos.clone().add(new THREE.Vector3(0, this.crouch ? 0.85 : 1.3, 0)); }

  update(dt, inp) {
    const g = this.g, k = inp.keys;
    if (this.dead) { this.deadTime += dt; this.c.update(dt); return; }
    const pass = (!!this.vehicle && this.seat === 'p' && !this.vehTrans) || !!this.heliSeat; // v1.8 passenger: seated, aims and shoots out of the window
    if (!pass && this.heliPilot) { this.moving = false; this.sprint = false; this.aiming = false; this.crouch = false; inp.reloadPressed = false; this.c.root.visible = false; this.c.update(dt); return; } // v2.2 piloting the helicopter
    if (!pass && (this.vehicle || this.vehTrans)) { this.moving = false; this.sprint = false; this.aiming = false; this.crouch = false; inp.reloadPressed = false; if (this.vehicle && !this.vehTrans) g.vehicles.poseDriver(this.c, this.vehicle); this.c.update(dt); return; } // driving / climbing in or out: Vehicles moves us
    let f = 0, s = 0, gait = 'crouch'; // v1.8 fix: declared outside the !pass block (the animation code below reads them)
    if (pass) this.passengerStep(dt, inp); else {
    // ---- input
    f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
    s = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
    let slow = false;
    // analog touch joystick: small push = walk, push far = run
    const j = inp.joy;
    if (j && j.active && !f && !s) {
      const m = Math.hypot(j.x, j.y);
      if (m > (g.settings.joyDead ?? 0.18)) { f = -j.y; s = j.x; slow = m < 0.62; }
    }
    this.moving = !!(f || s);
    this.crouch = (this.crouchToggle || !!k.ControlLeft || !!k.ControlRight) && this.grounded;
    if (inp.medkitPressed) { inp.medkitPressed = false; this.useMedkit(); }
    this.aiming = !!inp.aim;
    // AUTO-SPRINT: auto = stick pushed fully forward / W held for 1.2 s; tap = the sprint button and stick lock; off = no stick lock
    const as = g.settings.autoSprint || 'tap';
    this.wHeld = k.KeyW && !k.KeyS ? (this.wHeld || 0) + dt : 0;
    const autoRun = as === 'auto' && ((j && j.active && -j.y > 0.93) || this.wHeld > 1.2);
    this.sprint = !this.shield && !!(k.ShiftLeft || k.ShiftRight || inp.sprintToggle || (as !== 'off' && inp.sprintLock) || autoRun) && this.moving && !slow && !this.aiming && !this.crouch && !inp.fire;
    gait = this.crouch ? 'crouch' : (this.aiming || slow) ? 'walk' : this.sprint ? 'sprint' : 'run';
    const speed = GAIT_SPEED[gait] * (gait === 'crouch' ? 0.85 : 1) * (0.9 + 0.1 * (this.weapon.mob ?? 1)) * (this.shield ? 0.72 : 1);
    // ---- horizontal movement
    const wish = new THREE.Vector3();
    if (this.moving) wish.addScaledVector(fwdVec(this.yaw), f).addScaledVector(rightVec(this.yaw), s).normalize().multiplyScalar(speed);
    const acc = this.grounded ? 12 : 2.5;
    this.vel.x += (wish.x - this.vel.x) * Math.min(1, acc * dt);
    this.vel.z += (wish.z - this.vel.z) * Math.min(1, acc * dt);
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    resolveCircle(g.world.boxes, this.pos, this.radius, this.crouch ? 1.2 : 1.8, this.grounded ? 0.45 : 0.1);
    // ---- vertical
    if (inp.jumpPressed && this.grounded && this.landTimer < 0.2) {
      if (this.crouchToggle) this.crouchToggle = false;
      else { this.vel.y = 5.2; this.grounded = false; this.jumpPhase = 'up'; this.airTime = 0; this.c.play('jump up', { fade: 0.1, once: true }); g.sfx.step(null, 0.2); }
    }
    // LEDGE GRAB: jumping into a ledge up to ~2 m above the feet pulls the operator up onto it
    if (g.settings.ledge && !this.grounded && this.moving && this.vel.y < 2.5 && this.airTime < 0.9) {
      const fw = fwdVec(this.yaw), px = this.pos.x + fw.x * (this.radius + 0.35), pz = this.pos.z + fw.z * (this.radius + 0.35);
      for (const b of g.world.boxes) { const top = b.max.y - this.pos.y;
        if (top > 0.5 && top < 2.1 && px > b.min.x && px < b.max.x && pz > b.min.z && pz < b.max.z && b.max.x - b.min.x > 0.5 && b.max.z - b.min.z > 0.5) {
          this.pos.set(px, b.max.y + 0.02, pz); this.vel.set(0, 0, 0); this.grounded = true; this.jumpPhase = null; this.landTimer = 0.3; this.c.play('jump down', { fade: 0.08, once: true }); g.sfx.step(null, 0.25); break; } }
    }
    inp.jumpPressed = false;
    const ground = groundHeight(g.world.boxes, this.pos, this.radius, this.grounded ? 0.45 : 0.05);
    if (this.grounded) {
      if (this.pos.y - ground > 0.35) { this.grounded = false; this.jumpPhase = 'loop'; this.airTime = 0; this.c.play('jump loop', { fade: 0.25 }); }
      else this.pos.y += (ground - this.pos.y) * Math.min(1, dt * 18);
    }
    if (!this.grounded) {
      this.airTime += dt; this.vel.y -= 15 * dt; this.pos.y += this.vel.y * dt;
      if (this.jumpPhase === 'up' && (this.vel.y < 0.5)) { this.jumpPhase = 'loop'; this.c.play('jump loop', { fade: 0.2 }); }
      if (this.pos.y <= ground && this.vel.y <= 0) {
        this.pos.y = ground; this.vel.y = 0; this.grounded = true; this.jumpPhase = null;
        if (this.airTime > 0.25) { this.landTimer = 0.45; this.c.play('jump down', { fade: 0.08, once: true }); g.sfx.step(null, 0.35); }
      }
    }
    this.landTimer = Math.max(0, this.landTimer - dt);
    } // !pass
    // ---- body orientation
    this.fireRecent = Math.max(0, this.fireRecent - dt);
    const wantFace = pass || this.moving || this.aiming || this.fireRecent > 0 || !this.grounded;
    const d = angDiff(this.yaw, this.c.yaw);
    if (this.turning) {
      this.turning.t -= dt;
      if (this.turning.t <= 0 || wantFace) {
        if (this.turning.t <= 0) { this.c.yaw += this.turning.dir * Math.PI / 2; this.c.play(this.crouch ? 'idle crouching' : 'idle', { fade: 0 }); }
        this.turning = null;
      }
    } else if (wantFace) this.c.yaw += d * Math.min(1, dt * 14);
    else if (this.grounded && this.landTimer <= 0 && Math.abs(d) > 1.75) {
      const dir = Math.sign(d); // + = turn left (counter-clockwise)
      const name = (this.crouch ? 'crouching turn 90 ' : 'turn 90 ') + (dir > 0 ? 'left' : 'right');
      this.c.play(name, { fade: 0.15, once: true }); this.turning = { dir, t: this.c.f.clips[name].duration - 0.02 };
    }
    // ---- animation state
    if (pass && this.vehicle) { // v2.2.2 car passenger: seated (legs forward in the seat), upper body turns to aim out of the window
      const v = this.vehicle, nm = this.aiming || this.fireRecent > 0 || this.reloading > 0 ? 'sit ride aim' : 'sit ride'; this.c.sitClip = nm; this.c.play(nm, { fade: 0.25 });
      this.c.seatYaw = v.yaw + Math.PI; this.c.seatHip = v.seatHip('p'); this.c.grip = null; }
    else if (pass) this.c.play(this.aiming || this.fireRecent > 0 || this.reloading > 0 ? 'idle crouching aiming' : 'idle crouching', { fade: 0.25 });
    else if (this.grounded && !this.turning && !(this.landTimer > 0 && (!this.moving || this.landTimer > 0.3))) {
      if (this.moving) {
        const fl = new THREE.Vector3(this.vel.x, 0, this.vel.z);
        const lf = fl.dot(fwdVec(this.c.yaw)), ls = fl.dot(rightVec(this.c.yaw));
        const di = dirIndexFromInput(s || ls * 0.01, f || lf * 0.01);
        const hs = Math.hypot(this.vel.x, this.vel.z);
        const name = locoClip(gait, di);
        const loco = /^(walk|run|sprint)/.test(this.c.currentName);
        this.c.play(name, { fade: 0.22, sync: loco, timeScale: THREE.MathUtils.clamp(hs / GAIT_SPEED[gait], 0.55, 1.25) });
        // footsteps at phase wrap / half
        const ph = this.c.phase();
        if ((this.lastPhase < 0.5 && ph >= 0.5) || ph < this.lastPhase) g.sfx.step(null, gait === 'sprint' ? 0.2 : gait === 'crouch' ? 0.06 : 0.13);
        this.lastPhase = ph;
      } else {
        const aimPose = this.aiming || this.fireRecent > 0 || this.reloading > 0;
        const name = this.crouch ? (aimPose ? 'idle crouching aiming' : 'idle crouching') : (aimPose ? 'idle aiming' : 'idle');
        this.c.play(name, { fade: 0.25 });
      }
    }
    // upper body keeps aiming while the legs run / walk / strafe
    this.c.upperName = this.crouch ? 'idle crouching aiming' : 'idle aiming';
    this.c.upperTarget = this.moving && this.grounded && !this.sprint && !this.turning && (this.aiming || this.fireRecent > 0 || this.reloading > 0) ? 1 : 0;
    // aim pitch on spine (stronger when aiming)
    const pitchTarget = (this.aiming || this.fireRecent > 0 ? 0.95 : 0.6) * THREE.MathUtils.clamp(this.pitch, -1.0, 1.0) + (this.sprint ? 0 : 0);
    this.c.aimPitch += (pitchTarget - this.c.aimPitch) * Math.min(1, dt * 12);
    // ---- weapon
    const W = this.weapon;
    this.cool -= dt; this.bloom = Math.max(0, this.bloom - dt * 0.08);
    if (this.switchT > 0) {
      const before = this.switchT; this.switchT -= dt;
      if (before > 0.25 && this.switchT <= 0.25 && this.pendingWi >= 0) { // gun is fully lowered: swap
        this.lastWi = this.wi; this.wi = this.pendingWi; this.pendingWi = -1; this.c.setGun(this.weapon.id); this.cool = 0; this.bloom = 0;
        g.hud.weaponChanged();
      }
      if (this.switchT <= 0) this.switchT = 0;
    }
    if (this.reloading > 0) {
      this.reloading -= dt; const t = (W.reload - this.reloading) / W.reload;
      this.c.mag.visible = !(t > 0.17 && t < 0.55);
      if (this.reloading <= 0) { const need = W.mag - this.mag, take = Math.min(need, this.reserve); this.mag += take; this.reserve -= take; this.c.mag.visible = true; }
    }
    if (inp.reloadPressed) { inp.reloadPressed = false; this.startReload(); }
    if (!inp.fire) this.triggerUp = true;
    // medkit: heal over HEAL_TIME seconds, weapon lowered
    if (this.healT > 0) {
      const step = Math.min(dt, this.healT) * HEAL_AMOUNT / HEAL_TIME; this.healT -= dt;
      if (g.mp && g.mp.active && !g.mp.isHost) { this.healAcc += step; if (this.healAcc >= 5 || this.healT <= 0) { g.mp.sendHeal(this.healAcc); this.health = Math.min(100, this.health + this.healAcc); this.healAcc = 0; } }
      else this.health = Math.min(100, this.health + step);
      if (this.healT <= 0) { this.healT = 0; this.c.showMedkit(false); }
    }
    if (inp.fire && this.reloading <= 0 && this.cool <= 0 && !this.switching && this.healT <= 0 && (W.auto || this.triggerUp)) {
      if (this.mag > 0) { this.shoot(); this.triggerUp = false; if (this.mag <= 0 && g.settings.autoReload !== false) this.startReload(); }
      else if (!this.emptyClicked) { g.sfx.empty(); this.emptyClicked = true;
        if (this.reserve <= 0 && g.settings.autoSwitch !== false && this.slots.length > 1) this.cycle(1); else if (g.settings.autoReload !== false) this.startReload(); }
    }
    if (!inp.fire) this.emptyClicked = false;
    // recoil recovery
    const rec = Math.min(this.recoil, dt * 0.35); this.pitch -= rec; this.recoil -= rec;
    // regen
    if (g.time - this.lastHurt > 5 && this.health < 100) this.health = Math.min(100, this.health + 14 * dt);
    if (!(pass && this.vehicle)) this.c.root.position.copy(this.pos); // (the seated passenger is placed by his hip point in Character.update)
    // support hand leaves the handguard for reloads, weapon swaps and medkits
    const rt = this.reloading > 0 ? (W.reload - this.reloading) / W.reload : -1;
    this.c.ikTarget = (rt > 0.08 && rt < 0.9) || this.switching || this.healT > 0 ? 0 : 1;
    this.c.update(dt);
    // reload / switch: tilt and lower the weapon procedurally (no reload clip in the pack)
    const q = this.c.gun.quaternion; // reset to the mount (+ recoil) by Character.update
    if (this.reloading > 0) {
      const t = W.reload - this.reloading; const w = Math.sin(Math.min(1, t / W.reload) * Math.PI);
      q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.5 * w, 0, 0.7 * w)));
    }
    if (this.switchT > 0) { // 0.5 -> 0: down (0.5..0.25), up (0.25..0)
      const k = Math.sin((1 - this.switchT / 0.5) * Math.PI);
      q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(1.1 * k, 0, 0.35 * k)));
      this.c.gun.position.y -= 0.25 * k / this.c.gunS; // pull down out of view
    }
    if (this.healT > 0) { const k = Math.min(1, (HEAL_TIME - this.healT) * 5, this.healT * 5); q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.9 * k, 0, 0.3 * k))); this.c.gun.position.y -= 0.12 * k / this.c.gunS; }
    if (this.pumpT > 0) { this.pumpT -= dt; const k = Math.sin(Math.max(0, 1 - this.pumpT / 0.45) * Math.PI); q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.18 * k, 0, 0))); }
  }
  // passenger: no walking; the look direction is limited to an arc out of the passenger window (±105° around the side)
  passengerStep(dt, inp) {
    const v = this.vehicle || this.heliSeat; this.moving = false; this.sprint = false; this.crouch = true; this.grounded = true; this.turning = null; this.landTimer = 0;
    inp.jumpPressed = false; if (inp.medkitPressed) { inp.medkitPressed = false; this.useMedkit(); }
    this.aiming = !!inp.aim; const c0 = v.yaw + Math.PI / 2, lim = 1.83; const d = angDiff(this.yaw, c0);
    if (d > lim) this.yaw = c0 + lim; else if (d < -lim) this.yaw = c0 - lim;
    this.pitch = THREE.MathUtils.clamp(this.pitch, this.heliSeat ? -1.2 : -0.6, this.heliSeat ? 0.45 : 0.5);
  }
  get medkits() { return prog().medkits | 0; }
  useMedkit() {
    const g = this.g;
    if (this.dead || this.vehicle || this.healT > 0 || this.health >= 100 || this.medkits <= 0) { if (this.medkits <= 0 || this.health >= 100) g.hud.toast && g.hud.toast(this.medkits <= 0 ? 'NO MEDKITS' : 'HEALTH FULL'); return false; }
    const p = prog(); p.medkits--; saveProg();
    this.healT = HEAL_TIME; this.healAcc = 0; this.reloading = 0; this.c.mag.visible = true; this.c.showMedkit(true); g.sfx.medkit && g.sfx.medkit();
    return true;
  }
  addMedkit() { const p = prog(); if (p.medkits >= MEDKIT_MAX) return false; p.medkits++; saveProg(); return true; }
  startReload() {
    const W = this.weapon;
    if (this.reloading > 0 || this.switching || this.healT > 0 || this.mag >= W.mag || this.reserve <= 0) return;
    this.reloading = W.reload; this.g.sfx.reload(W.reload / 2.1); this.g.haptic([12, 60, 18], 'reload');
  }
  spread() {
    const W = this.weapon, hs = Math.hypot(this.vel.x, this.vel.z);
    const base = this.aiming ? W.ads : W.hip;
    return Math.max(W.ads * 0.5, base + hs * 0.0025 * (this.aiming ? 0.5 : 1) * (W.scope && this.aiming ? 3 : 1) + (this.grounded ? 0 : 0.03) + this.bloom * (this.aiming ? 0.5 : 1) - (this.crouch ? 0.003 : 0));
  }
  // trace one bullet / pellet from the camera; returns { point, normal, kind, enemy, part, dist, muzzleDir }
  trace(dir) {
    const g = this.g, cam = g.camera;
    const origin = cam.position.clone();
    const tStart = Math.max(0, this.pos.clone().add(new THREE.Vector3(0, this.eyeHeight, 0)).sub(origin).dot(dir));
    const o = origin.clone().addScaledVector(dir, tStart);
    const B = this.vehicle ? g.world.boxes.filter(b => b.owner !== this.vehicle) : g.world.boxes; // passenger fires through his own window
    const wh = raycastBoxes(B, o, dir, 300);
    let best = wh ? wh.t : 300, hitEnemy = null, part = null;
    const targets = g.mp && g.mp.active ? g.mp.targets() : g.hostages && g.hostages.length ? g.enemies.concat(g.hostages) : g.enemies;
    for (const e of targets) {
      if (e.dead) continue;
      if (e.pos.distanceToSquared(o) > (best + 2) * (best + 2)) continue;
      const hb = e.c.hitboxes();
      const th = raySphere(o, dir, hb.head.c, hb.head.r, best);
      if (th != null && th < best) { best = th; hitEnemy = e; part = 'head'; }
      const tt = rayCapsule(o, dir, hb.torso.a, hb.torso.b, hb.torso.r, best);
      if (tt != null && tt < best - 0.02) { best = tt; hitEnemy = e; part = 'body'; }
      const tl = rayCapsule(o, dir, hb.legs.a, hb.legs.b, hb.legs.r, best);
      if (tl != null && tl < best - 0.02) { best = tl; hitEnemy = e; part = 'legs'; }
    }
    let point = o.clone().addScaledVector(dir, best);
    const muzzle = this.c.muzzle.getWorldPosition(new THREE.Vector3());
    // is the line from the muzzle to the aim point blocked (e.g. firing around cover)?
    const md = point.clone().sub(muzzle); const ml = md.length(); md.normalize();
    const mb = raycastBoxes(B, muzzle, md, Math.max(0, ml - 0.05));
    let normal = wh && !hitEnemy ? wh.normal : null, kind = wh ? wh.box.mat : 'concrete';
    if (mb) { point = mb.point; normal = mb.normal; kind = mb.box.mat; hitEnemy = null; }
    const box = mb ? mb.box : (!hitEnemy && wh) ? wh.box : null;
    return { point, normal, kind, enemy: hitEnemy, part, dist: tStart + best, muzzle, md, o, owner: box && box.owner, box };
  }
  shoot() {
    const g = this.g, cam = g.camera, W = this.weapon;
    this.cool = W.cool; this.mag--; this.fireRecent = 0.6; this.shots++;
    this.c.kick(Math.min(1.4, 0.35 + W.recoil * 30));
    const aim = cam.getWorldDirection(new THREE.Vector3());
    const sp = Math.max(0, this.spread());
    const hits = new Map(), pellets = [], ends = []; let firstMd = null, anyHit = false, muzzle = null;
    for (let k = 0; k < W.pellets; k++) {
      const dir = aim.clone();
      const rnd = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(sp * Math.sqrt(Math.random()) * 2);
      dir.add(rnd).normalize();
      const r = this.trace(dir); if (!firstMd) { firstMd = r.md; muzzle = r.muzzle; this.lastO = r.o; }
      if (k < 4) { g.fx.tracer(r.muzzle, r.point, false); ends.push(r.point); }
      if (r.enemy) {
        const mul = (r.part === 'head' ? W.head : r.part === 'legs' ? W.legs : 1) * falloff(W, r.dist);
        const h = hits.get(r.enemy) || { dmg: 0, head: false, dir, point: r.point };
        h.dmg += W.dmg * mul; h.head = h.head || r.part === 'head'; hits.set(r.enemy, h);
        pellets.push({ t: r.enemy, part: r.part, pt: r.point, dist: r.dist });
        if (k < 3 || W.pellets === 1) g.fx.blood(r.point, dir);
      } else if (r.normal) {
        if (k < 5) { g.fx.impact(r.point, r.normal, r.kind); if (k === 0) g.sfx.impact(r.point, r.kind); }
        if (r.owner && r.owner.damage) { // vehicle: chip damage + a dent where it hit
          const d = W.dmg * 0.6 * falloff(W, r.dist);
          if (g.mp && g.mp.active && !g.mp.isHost) { g.mp.net.broadcast({ t: 'vd', v: r.owner.idx, d: Math.round(d) }); r.owner.dent(r.point, d * 0.25); }
          else r.owner.damage(d, g.mp && g.mp.active ? g.mp.myId : 'local', r.point);
        } else if (r.box && r.box.brk && g.destruct) { // v1.8 breakable props
          const d = W.dmg * falloff(W, r.dist); g.destruct.bulletHit(r.box, r.point, dir, d);
          if (g.mp && g.mp.active) g.mp.net.broadcast({ t: 'pb', i: g.world.breakables.indexOf(r.box.brk), d: Math.round(d), p: [r.point.x, r.point.y, r.point.z].map(x => Math.round(x * 100) / 100), dr: [dir.x, dir.y, dir.z].map(x => Math.round(x * 100) / 100) });
        }
      }
    }
    this.bloom = Math.min(0.035 + W.bloom * 2, this.bloom + W.bloom);
    const kick = W.recoil * (this.aiming ? 0.65 : 1) * (this.crouch ? 0.7 : 1);
    this.pitch += kick; this.recoil += kick * 0.85; this.yaw += (Math.random() - 0.5) * kick * 0.8;
    g.shake = Math.min(1.6, g.shake + 0.25 * Math.max(1, W.recoil / 0.011) ** 0.6);
    g.fx.muzzleFlash(this.heliSeat && this.heliSeat.u ? this.heliSeat.u.muzzle : this.c.muzzle, firstMd, !this.heliSeat, W.flash); // v2.2: door gunner: the flash is on the pintle gun, no point light inside the cabin
    if (W.pump) { this.pumpT = 0.45; setTimeout(() => g.fx.shell(this.c), 380); } else g.fx.shell(this.c);
    g.sfx.gunshot(null, 1, W.sound); g.haptic(W.pellets > 1 || W.scope ? 30 : 9, 'fire');
    g.alert(this.pos, W.suppressed ? 9 : W.sound === 'pistol' ? 32 : 45); if (!W.suppressed && g.hud.noisePing) g.hud.noisePing();
    if (g.mp && g.mp.active) { // multiplayer: the host decides what the bullets did
      for (const [, h] of hits) { this.hits++; if (h.head) this.headshots++; }
      if (hits.size) g.haptic(18, 'hit');
      g.mp.localShot(W, this.lastO, muzzle, ends, hits, pellets); return;
    }
    for (const [e, h] of hits) {
      this.hits++; if (h.head) this.headshots++;
      g.hud.damageNumber(h.point, h.dmg, h.head);
      g.dmgSrc = this; e.damage(h.dmg, h.dir, h.head); g.dmgSrc = null;
      g.hud.hitmarker(h.head, e.dead); g.sfx.hit(h.head, e.dead); g.haptic(e.dead ? [30, 40, 50] : 18, 'hit'); anyHit = true;
    }
  }
  damage(amount, fromPos, kind) {
    if (this.invuln > 0) return;
    if (this.dead) return;
    if (this.shield && kind === 'bullet' && this.g.breach && this.g.breach.blocks(fromPos)) { // v2.1 riot shield: frontal bullets stop dead
      const g = this.g, fw = fwdVec(this.yaw), sp = this.pos.clone().addScaledVector(fw, 0.7).setY(this.pos.y + 1.2); g.breach.stats.blocked++;
      g.sfx.impact(sp, 'metal'); g.fx.impact && g.fx.impact(sp, fw.clone().negate().multiplyScalar(-1), 'metal'); g.haptic && g.haptic(12); return;
    }
    this.health -= amount; this.lastHurt = this.g.time; this.g.sfx.hurt();
    this.g.hud.damageFrom(fromPos); this.g.haptic(45, 'dmg');
    if (this.health <= 0) {
      this.health = 0; this.dead = true; this.deadTime = 0;
      const toShooter = fromPos.clone().sub(this.pos).setY(0).normalize();
      const fw = fwdVec(this.c.yaw), rt = rightVec(this.c.yaw);
      const df = toShooter.dot(fw), dr = toShooter.dot(rt);
      const clip = this.crouch ? 'death crouching headshot front' : (dr > 0.6 ? 'death from right' : df >= 0 ? 'death from the front' : 'death from the back');
      this.c.aimPitch = 0; this.c.play(clip, { fade: 0.15, once: true });
      this.g.onPlayerDeath();
    }
  }
}
