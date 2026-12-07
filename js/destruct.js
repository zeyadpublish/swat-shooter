// v1.8 destruction. Everything in a map except the buildings is breakable: the world registers every prop it places
// (world.addBrk: street lamps, palms, hydrants, bins, tyres, trash bags, concrete / jersey barriers, sandbags, crates,
// barrels, market stalls, parked cars and wrecks, containers, fuel tanks) and this module decides how each class reacts
// to cars, bullets and explosions:
//   pole / palm   - topples over around its base (lamps shower glass)        small / barrel - is knocked flying, bounces, rests
//   crate / sand / stall - shatters into pooled debris (fx.debris)           heavy / wreck  - is shoved and spun when hit fast
//   car (parked)  - shoved + damaged, smokes, explodes into a burnt wreck    container      - dents (tilts / darkens), never moves
//   red barrels and fuel tanks explode (chain reactions included)
// Only props that are currently moving are simulated (the active list); everything else costs nothing. Props are drawn by
// the world's instanced meshes (moved with setMatrixAt) or by their own meshes; their box colliders are moved with them,
// or dropped when the prop is knocked down / destroyed. explode() is the one fireball for the whole game (vehicles,
// grenades, C4, barrels): damage to units / players / vehicles, a shove for vehicles, and blast reactions for props.
import * as THREE from 'three';
const UP = new THREE.Vector3(0, 1, 0), G = 16;
const MASS = { pole: 0.25, palm: 0.4, small: 0.08, barrel: 0.12, crate: 0.15, sand: 0.6, stall: 0.3, heavy: 1.4, wreck: 1.5, car: 1.1, container: 99, tank: 99 };
const COL = { crate: 0xa8885a, sand: 0xb4a074, stall: 0x8a6a48, heavy: 0xa9a59c, small: 0x6e6e68, barrel: 0x9e3b2c, pole: 0x4a4c50, palm: 0x6b5a3c, car: 0x2a2a2a, container: 0x6a5a48, tank: 0xd8d4c8, wreck: 0x222222 };
const _m = new THREE.Matrix4(), _t = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

export class Destruct {
  constructor(g) { this.g = g; this.active = new Set(); this.queue = []; this.list = []; this.burning = new Set(); this.stats = { broken: 0 }; }
  // (re)attach to the current world's props and put every prop back (new match / map change)
  restore() {
    const W = this.g.world; this.list = W.breakables || []; this.active.clear(); this.burning.clear(); this.queue.length = 0; this.stats.broken = 0;
    for (const r of this.list) {
      if (!r._init) { r._init = true; r.P0 = new THREE.Vector3(r.x, r.y, r.z); r.off = new THREE.Vector3(); r.q = new THREE.Quaternion(); r.vel = new THREE.Vector3(); r.w = new THREE.Vector3(); r.yaw = 0; r.yawV = 0; r.mass = MASS[r.cls] ?? 0.3;
        if (r.box) r.b0 = [r.box.min.clone(), r.box.max.clone()]; r.lockY = r.cls === 'heavy' || r.cls === 'car' || r.cls === 'wreck'; r.dents = 0; if (!r.dirty) { r.state = 0; continue; } }
      if (!r.dirty) continue;
      r.state = 0; r.hp = r.hp0; r.off.set(0, 0, 0); r.q.identity(); r.vel.set(0, 0, 0); r.w.set(0, 0, 0); r.yaw = 0; r.yawV = 0; r.dents = 0; r.theta = 0; r.burnT = 0; r.dead = false; r.dirty = false;
      if (r.box) { r.box.min.copy(r.b0[0]); r.box.max.copy(r.b0[1]); }
      this.apply(r); this.tint(r, null);
    }
  }
  // ---------------------------------------------------------------- transforms
  matrix(r) { // world transform of the prop relative to where it was placed: T(P0 + off) * R(q) * T(-P0)
    _t.makeTranslation(-r.P0.x, -r.P0.y, -r.P0.z); _m.makeRotationFromQuaternion(r.q).multiply(_t); _m.elements[12] += r.P0.x + r.off.x; _m.elements[13] += r.P0.y + r.off.y; _m.elements[14] += r.P0.z + r.off.z; return _m;
  }
  apply(r) {
    const hide = r.state === 3, M = hide ? null : this.matrix(r);
    if (r.refs) for (const f of r.refs) { if (!f.im) continue; if (hide) f.im.setMatrixAt(f.li, ZERO); else { _t.multiplyMatrices(M, f.base); f.im.setMatrixAt(f.li, _t); } f.im.instanceMatrix.needsUpdate = true; }
    if (r.meshes) r.meshes.forEach((m, i) => { m.visible = !hide; if (!hide) { m.matrix.multiplyMatrices(M, r.m0[i]); m.matrixWorldNeedsUpdate = true; } });
  }
  tint(r, c) { // burnt / dented colour (instanced: per-instance colour; meshes: own material)
    const col = c == null ? new THREE.Color(1, 1, 1) : new THREE.Color(c);
    if (r.refs) for (const f of r.refs) { if (!f.im) continue; if (!f.im.instanceColor && c == null) continue; const had = !!f.im.instanceColor; f.im.setColorAt(f.li, col); f.im.instanceColor.needsUpdate = true; if (!had) { const ms = Array.isArray(f.im.material) ? f.im.material : [f.im.material]; ms.forEach(m => m.needsUpdate = true); } }
    if (r.meshes) for (const m of r.meshes) { if (!m.userData.ownMat) { if (c == null) continue; m.material = m.material.clone(); m.userData.ownMat = true; m.userData.c0 = m.material.color.clone(); } m.material.color.copy(m.userData.c0).multiply(col); }
  }
  dropBox(r) { if (r.box) { r.box.min.y = -60; r.box.max.y = -59; } }
  moveBox(r) { // shoved heavy props / parked cars keep a collider that follows them
    if (!r.box) return; const c = Math.abs(Math.cos(r.rot + r.yaw)), s = Math.abs(Math.sin(r.rot + r.yaw)), ex = r.hw * c + r.hd * s, ez = r.hw * s + r.hd * c, x = r.x + r.off.x, z = r.z + r.off.z;
    r.box.min.x = x - ex; r.box.max.x = x + ex; r.box.min.z = z - ez; r.box.max.z = z + ez;
  }
  wake(r) { r.dirty = true; if (r.state === 0) r.state = 1; if (r.state !== 3) { r.state = 1; this.active.add(r); r.sleepT = 0; } }
  // ---------------------------------------------------------------- reactions
  // knock a prop with an impulse (velocity change, m/s) at a point; returns true if it gave way
  hitProp(r, imp, at, power, src = 'car') {
    if (r.state === 3 || r.dead && r.cls !== 'car' && r.cls !== 'wreck') return false;
    const sp = imp.length(), cls = r.cls, fx = this.g.fx;
    if (cls === 'pole' || cls === 'palm') {
      if (r.state !== 0) return false; this.dropBox(r); r.dead = true; this.wake(r); this.stats.broken++;
      _v.copy(imp).setY(0); if (_v.lengthSq() < 1e-4) _v.set(1, 0, 0); _v.normalize(); r.axis = new THREE.Vector3().crossVectors(UP, _v).normalize(); r.theta = 0; r.thetaV = Math.min(2.2, 0.35 + sp * 0.09); r.vel.copy(_v).multiplyScalar(Math.min(4, sp * 0.18)); r.vel.y = 0;
      if (cls === 'pole') { const top = r.P0.clone().setY(r.y + r.h * 0.95); fx.debris && fx.debris(top, 8, 0xdde8f0, _v.clone().multiplyScalar(2), 0.05, 2, 2.2); fx.sparksAt && fx.sparksAt(top, 10, UP, 0xfff2b0); }
      this.g.sfx.impact(at, 'metal'); return true;
    }
    if (cls === 'small' || cls === 'barrel') {
      if (r.explosive && src !== 'car-soft') { if (power > 0.6 || src === 'blast') { this.detonate(r, 0.12); return true; } }
      this.dropBox(r); r.dead = true; this.wake(r); this.stats.broken++;
      r.vel.copy(imp).multiplyScalar(1.15); r.vel.y = Math.max(r.vel.y, 2 + sp * 0.28); r.w.set((Math.random() - 0.5) * sp, (Math.random() - 0.5) * sp, (Math.random() - 0.5) * sp).multiplyScalar(0.9);
      if (/hydrant/.test(r.file || '')) { r.water = 7; this.burning.add(r); }
      this.g.sfx.impact(at, 'metal'); return true;
    }
    if (cls === 'crate' || cls === 'sand' || cls === 'stall') {
      if (cls === 'sand' && src === 'car' && sp < 7) return false;
      this.shatter(r, imp); return true;
    }
    if (cls === 'heavy' || cls === 'wreck' || cls === 'car') {
      // (car speed threshold is checked in carHit)
      r.vel.addScaledVector(imp, 1).setY(0); const tq = ((at.x - (r.x + r.off.x)) * imp.z - (at.z - (r.z + r.off.z)) * imp.x); r.yawV += -tq * 0.25 / Math.max(1, r.hd + r.hw);
      this.wake(r); this.g.sfx.impact(at, cls === 'heavy' ? 'concrete' : 'metal');
      if (cls === 'heavy' && sp > 9) fx.debris && fx.debris(at, 6, COL.heavy, imp.clone().multiplyScalar(0.3), 0.12, 2, 2.5);
      if (cls === 'car') this.carDamage(r, sp * (src === 'blast' ? 30 : 22), at);
      return true;
    }
    if (cls === 'container' || cls === 'tank') {
      if (cls === 'tank') { this.propDamage(r, sp * 18, at); return false; }
      if (sp > 7 && r.dents < 4) { r.dents++; r.dirty = true; r.q.multiply(_q.setFromAxisAngle(new THREE.Vector3(1, 0, 0).applyAxisAngle(UP, Math.random() * 6.28), 0.012 * (1 + Math.random()))); this.apply(r); this.tint(r, new THREE.Color().setScalar(1 - r.dents * 0.07)); fx.sparksAt && fx.sparksAt(at, 12, UP, 0xffd090); this.g.sfx.impact(at, 'metal'); }
      return false;
    }
    return false;
  }
  shatter(r, imp) {
    const fx = this.g.fx, c = r.P0.clone().add(r.off).setY(r.y + r.h * 0.5);
    r.state = 3; r.dead = true; r.dirty = true; this.dropBox(r); this.apply(r); this.active.delete(r); this.stats.broken++;
    const n = r.cls === 'stall' ? 22 : r.cls === 'sand' ? 16 : 14;
    fx.debris && fx.debris(c, n, COL[r.cls], imp.clone().multiplyScalar(0.55), r.cls === 'sand' ? 0.22 : 0.16, 3.2, 3.2);
    if (r.cls === 'stall') fx.debris && fx.debris(c.clone().setY(r.y + 2.2), 8, 0xb03a2a, imp.clone().multiplyScalar(0.3), 0.3, 2.5, 3);
    fx.puff && fx.puff(c, r.cls === 'sand' ? 0xc8b48a : 0x9a8a72, 1.2, 1.2, 0.5, new THREE.Vector3(0, 0.6, 0), 2.6);
    this.g.sfx.impact(c, r.cls === 'sand' ? 'dirt' : 'wood');
  }
  propDamage(r, d, at) {
    if (r.state === 3 || r.dead && !r.explosive) return; r.hp -= d; r.dirty = true;
    if (r.cls === 'car') return this.carDamage(r, 0, at);
    if (r.hp > 0) return;
    if (r.explosive) return this.detonate(r, 0);
    if (r.cls === 'crate' || r.cls === 'stall' || r.cls === 'sand') return this.shatter(r, new THREE.Vector3(0, 1.5, 0));
    if (r.cls === 'small' || r.cls === 'barrel') return this.hitProp(r, new THREE.Vector3((Math.random() - 0.5) * 3, 2, (Math.random() - 0.5) * 3), at, 0.5, 'bullet');
    if (r.cls === 'pole' || r.cls === 'palm') return this.hitProp(r, new THREE.Vector3((Math.random() - 0.5) * 6, 0, (Math.random() - 0.5) * 6), at, 0.5, 'bullet');
  }
  carDamage(r, d, at) {
    if (r.dead) return; r.hp -= d; r.dirty = true;
    if (r.hp < r.hp0 * 0.5) { this.burning.add(r); }
    if (r.hp <= 0) { r.dead = true; this.tint(r, 0x1a1816); const c = r.P0.clone().add(r.off).setY(r.y + 1); r.burnT = 0; this.queue.push({ t: 0.05, c, o: { R: 7, dmg: 140, kind: 'car' } }); }
  }
  detonate(r, delay) {
    if (r.state === 3) return; r.state = 3; r.dead = true; r.dirty = true; this.dropBox(r);
    const c = r.P0.clone().add(r.off).setY(r.y + Math.min(1, r.h * 0.5));
    if (r.cls === 'tank') { r.state = 2; this.tint(r, 0x1c1a18); this.burning.add(r); r.burnT = 0; if (r.box) { r.box.min.copy(r.b0[0]); r.box.max.copy(r.b0[1]); } }
    else this.apply(r);
    this.queue.push({ t: delay, c, o: { R: r.cls === 'tank' ? 11 : 6.5, dmg: r.cls === 'tank' ? 220 : 150, kind: 'barrel' } });
  }
  // ---------------------------------------------------------------- inputs
  // a car body (3 circles) moving at vel: props it smashes through are returned so the car does not collide with them
  carHit(veh, circles, rad, vel, mass, visual = false) {
    const sp = Math.hypot(vel.x, vel.z); if (sp < 1.2 || !this.list.length) return null;
    let ign = null; const c0 = circles[1];
    for (const r of this.list) {
      if (r.state === 3 || (r.state === 2 && !r.lockY)) continue;
      const x = r.x + r.off.x, z = r.z + r.off.z, ext = Math.max(r.hw, r.hd) + rad + veh.hl + 0.5;
      if ((x - c0.x) ** 2 + (z - c0.z) ** 2 > ext * ext) continue;
      // circle vs rotated rect
      let hitC = null; const a = -(r.rot + r.yaw), ca = Math.cos(a), sa = Math.sin(a);
      const B = r.box && r.box.max.y > -50 ? r.box : null; // match the collider exactly when there is one
      if (B) { for (const c of circles) { const qx = Math.max(B.min.x, Math.min(B.max.x, c.x)), qz = Math.max(B.min.z, Math.min(B.max.z, c.z)); if ((c.x - qx) ** 2 + (c.z - qz) ** 2 < (rad + 0.12) ** 2) { hitC = c; break; } } }
      else for (const c of circles) { const dx = c.x - x, dz = c.z - z, lx = dx * ca + dz * sa, lz = -dx * sa + dz * ca; const qx = Math.max(-r.hw, Math.min(r.hw, lx)), qz = Math.max(-r.hd, Math.min(r.hd, lz)); if ((lx - qx) ** 2 + (lz - qz) ** 2 < (rad + 0.32) ** 2) { hitC = c; break; } }
      if (!hitC) continue;
      if (r.dead && (r.cls === 'small' || r.cls === 'barrel')) continue;
      if (r.lockY && sp < (r.cls === 'car' ? 3 : 7)) continue; // too slow: it is a wall (the car just bumps)
      const mb = r.mass, k = 2 * mass / (mass + mb), imp = new THREE.Vector3(vel.x, 0, vel.z).multiplyScalar(k * (r.lockY ? 0.55 : 1));
      const at = new THREE.Vector3(hitC.x, r.y + Math.min(1, r.h * 0.5), hitC.z);
      const gave = this.hitProp(r, imp, at, Math.min(1, sp / 15), 'car');
      if (gave) {
        (ign = ign || new Set()).add(r.box);
        if (!visual) {
          const keep = r.lockY ? Math.max(0.35, (mass - mb * 0.5) / (mass + mb)) : r.cls === 'crate' || r.cls === 'sand' || r.cls === 'stall' ? 0.86 : 0.94;
          if (r.lockY) { veh.speed *= keep; veh.damage && veh.damage(Math.max(0, sp - 6) * 6 * mb, veh.driver, at); }
          else veh.speed *= keep;
          if (veh.isLocalOcc && veh.isLocalOcc()) this.g.shake = Math.min(2, this.g.shake + (r.lockY ? 0.5 : 0.18));
        }
      }
    }
    return ign;
  }
  // a bullet hit this collider: chip damage on breakables (crates, barrels, bins, stalls, parked cars ...)
  bulletHit(box, point, dir, dmg) {
    const r = box && box.brk; if (!r || r.state === 3) return false; const fx = this.g.fx;
    if (r.cls === 'pole' && point.y > r.y + r.h * 0.8 && !r.lampOut) { r.lampOut = true; r.dirty = true; fx.debris && fx.debris(point, 8, 0xdde8f0, dir.clone().multiplyScalar(2), 0.05, 1.5, 2); fx.sparksAt && fx.sparksAt(point, 8, UP, 0xfff2b0); return true; }
    if (r.cls === 'heavy' || r.cls === 'wreck' || r.cls === 'container') return false;
    if ((r.cls === 'small' || r.cls === 'barrel') && !r.explosive && r.hp - dmg <= 0) { this.hitProp(r, dir.clone().multiplyScalar(4).setY(2), point, 0.3, 'bullet'); return true; }
    this.propDamage(r, dmg * (r.cls === 'car' ? 0.55 : 1), point); return true;
  }
  // blast on props in range (everyone runs this so the props match on every peer)
  blast(c, R, power = 1) {
    for (const r of this.list) {
      if (r.state === 3) continue; const x = r.x + r.off.x, z = r.z + r.off.z, dx = x - c.x, dz = z - c.z, d = Math.max(0.3, Math.hypot(dx, dz) - Math.max(r.hw, r.hd) * 0.6);
      if (d > R) continue; const k = 1 - d / R, dirv = new THREE.Vector3(dx, 0, dz).normalize(), at = new THREE.Vector3(x - dirv.x * r.hw, r.y + 0.5, z - dirv.z * r.hd);
      const imp = dirv.multiplyScalar(14 * k * power / Math.max(0.5, Math.min(1.6, r.mass))).setY(r.lockY ? 0 : 5 * k * power);
      if (r.explosive) { if (k > 0.25) this.detonate(r, 0.15 + Math.random() * 0.2); continue; }
      if (r.cls === 'tank') { this.propDamage(r, 260 * k * power, at); continue; }
      if (r.cls === 'car') { this.carDamage(r, 300 * k * power, at); if (!r.dead || true) this.hitProp(r, imp, at, k, 'blast'); continue; }
      if (r.cls === 'sand' && k < 0.5) { this.propDamage(r, 200 * k, at); continue; }
      this.hitProp(r, imp, at, k, 'blast');
    }
  }
  // ---------------------------------------------------------------- the one explosion
  // o: { R, dmg, by (attacker id), self (vehicle that blew), occ (its occupants), visual (client: effects only), kind }
  explode(c, o = {}) {
    const g = this.g, mp = g.mp, R = o.R || 7, mpOn = mp && mp.active, auth = !o.visual && (!mpOn || mp.isHost);
    g.fx.explosion && g.fx.explosion(c); g.sfx.explosion && g.sfx.explosion(c);
    const dc = g.camera.position.distanceTo(c); if (dc < 34) g.shake = Math.min(3, (g.shake || 0) + (34 - dc) / 10);
    this.blast(c, R * 1.15, 1);
    if (!auth) return;
    const D = o.dmg ?? 160, occ = o.occ || [], by = o.by;
    if (!mpOn || mp.mode === 'coop') for (const e of g.enemies) if (!e.dead) { const d = e.pos.distanceTo(c); if (d < R) e.damage(D * (1 - d / R) + 20, e.pos.clone().sub(c).normalize(), false); }
    if (g.hostages) for (const h of g.hostages) if (!h.dead) { const d = h.pos.distanceTo(c); if (d < R) h.damage(D * (1 - d / R) + 20, h.pos.clone().sub(c).normalize(), false); }
    if (mpOn) {
      for (const p of mp.players.values()) { const inV = occ.includes(p.id); const pos = inV ? c : mp.posOf(p.id); if (!pos || p.dead) continue; const d = pos.distanceTo(c); if (d < R) mp.applyDamage(p.id, inV ? 70 : (D - 10) * (1 - d / R) + 15, by ?? -1, c.clone(), false, o.kind || 'explosion'); }
    } else { const d = g.player.pos.distanceTo(c); if (d < R) g.player.damage(occ.includes('local') ? 70 : (D - 10) * (1 - d / R) + 15, c.clone()); }
    for (const v of g.vehicles ? g.vehicles.list : []) {
      if (v === o.self || v.dead || v.hidden) continue; const d = Math.max(0, v.pos.distanceTo(c) - Math.min(v.hw, v.hl)); if (d > R * 1.2) continue;
      const k = 1 - d / (R * 1.2), n = v.pos.clone().sub(c).setY(0); if (n.lengthSq() < 1e-4) n.set(1, 0, 0); n.normalize();
      v.ev.addScaledVector(n, 10 * k / v.mass); v.yawV += (Math.random() - 0.5) * 3 * k; v.tilt = THREE.MathUtils.clamp((v.tilt || 0) + (Math.random() - 0.5) * 0.2 * k, -0.15, 0.15);
      v.damage(D * (o.kind === 'c4' ? 2.7 : 1.6) * k + 10, by, v.pos.clone().addScaledVector(n, -v.hw).setY(v.pos.y + 0.8));
    }
  }
  // ---------------------------------------------------------------- per frame
  update(dt) {
    const fx = this.g.fx;
    for (let i = this.queue.length - 1; i >= 0; i--) { const q = this.queue[i]; q.t -= dt; if (q.t <= 0) { this.queue.splice(i, 1); this.explode(q.c, q.o); } }
    for (const r of this.burning) { // smoke / fire on damaged parked cars, burning tanks, hydrant fountains
      r.burnT = (r.burnT || 0) + dt; const c = r.P0.clone().add(r.off);
      if (r.water > 0) { r.water -= dt; if (Math.random() < dt * 14) fx.puff(r.P0.clone().setY(r.y + 0.4), 0xdfe8ee, 0.25, 0.9, 0.55, new THREE.Vector3((Math.random() - 0.5) * 0.6, 5.5, (Math.random() - 0.5) * 0.6), 1.6); if (r.water <= 0) this.burning.delete(r); continue; }
      if (r.burnT > 22) { this.burning.delete(r); continue; }
      if (Math.random() < dt * 5) fx.puff(c.clone().setY(r.y + r.h * 0.9), r.dead ? 0x1c1c1c : 0x555552, 0.7, 2.2, 0.5, new THREE.Vector3(0.2, 1.5, 0.1), 2.4);
      if (r.dead && r.burnT < 10 && Math.random() < dt * 10) fx.flame(c.clone().add(new THREE.Vector3((Math.random() - 0.5) * r.hw * 1.6, r.h * 0.5, (Math.random() - 0.5) * r.hd * 1.6)), 0.8);
    }
    for (const r of this.active) {
      if (r.state !== 1) { this.active.delete(r); continue; }
      if (r.cls === 'pole' || r.cls === 'palm') {
        r.thetaV += (2.6 * 9.8 / Math.max(2, r.h)) * Math.sin(Math.max(0.05, r.theta)) * dt; r.theta += r.thetaV * dt;
        const lim = Math.PI / 2 - Math.atan2(0.25, r.h); if (r.theta >= lim) { r.theta = lim; if (r.thetaV > 1.5) { this.g.fx.puff(r.P0.clone().add(r.off).addScaledVector(new THREE.Vector3(-r.axis.z, 0, r.axis.x), -r.h * 0.6).setY(r.y + 0.3), 0x8a8070, 1.4, 1, 0.5, new THREE.Vector3(0, 0.5, 0), 2.4); this.g.sfx.impact(r.P0.clone().add(r.off), 'metal'); } r.thetaV = -r.thetaV * 0.18; if (Math.abs(r.thetaV) < 0.3) { r.thetaV = 0; r.state = 2; } }
        r.q.setFromAxisAngle(r.axis, -r.theta); r.off.addScaledVector(r.vel, dt); r.vel.multiplyScalar(Math.max(0, 1 - dt * 4));
      } else if (r.lockY) {
        r.off.addScaledVector(r.vel, dt); r.yaw += r.yawV * dt; r.q.setFromAxisAngle(UP, r.yaw);
        const l = r.vel.length(), dec = Math.min(l, (r.cls === 'heavy' ? 9 : 7) * dt); if (l > 0) r.vel.multiplyScalar((l - dec) / l); r.yawV *= Math.max(0, 1 - dt * 3);
        // slide into static colliders: stop
        if (r.box) { this.moveBox(r); const W = this.g.world; for (const b of W.boxes) { if (b === r.box || b.owner || b.brk && b.brk.state === 3 || b.max.y < r.y + 0.3 || b.min.y > r.y + r.h || b.max.x - b.min.x > 150) continue; if (b.min.x < r.box.max.x && b.max.x > r.box.min.x && b.min.z < r.box.max.z && b.max.z > r.box.min.z) { const nb = b.brk;
              if (nb && nb.lockY && nb.state !== 3 && r.vel.length() > 1.5) { nb.vel.addScaledVector(r.vel, 0.55).setY(0); nb.yawV += (Math.random() - 0.5) * 0.8; this.wake(nb); r.vel.multiplyScalar(0.55); continue; }
              r.off.addScaledVector(r.vel, -dt * 1.5); r.vel.multiplyScalar(-0.15); r.yawV *= 0.5; this.moveBox(r); break; } } }
        if (l < 0.05 && Math.abs(r.yawV) < 0.03) { r.vel.set(0, 0, 0); r.yawV = 0; r.state = 2; }
      } else { // flying
        r.vel.y -= G * dt; r.off.addScaledVector(r.vel, dt); _w.copy(r.w).multiplyScalar(dt); const ang = _w.length(); if (ang > 1e-5) { r.q.premultiply(_q.setFromAxisAngle(_w.normalize(), ang)); }
        if (r.off.y < 0) { r.off.y = 0; if (r.vel.y < -1.5) this.g.sfx.impact(r.P0.clone().add(r.off), 'metal'); r.vel.y *= -0.32; r.vel.x *= 0.62; r.vel.z *= 0.62; r.w.multiplyScalar(0.55); }
        if (r.off.y < 0.02 && r.vel.lengthSq() < 0.3) { r.sleepT = (r.sleepT || 0) + dt; if (r.sleepT > 0.3) { r.state = 2; r.vel.set(0, 0, 0); } }
      }
      this.apply(r);
      if (r.state !== 1) this.active.delete(r);
    }
  }
}
