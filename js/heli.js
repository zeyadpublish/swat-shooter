// v2.2 helicopters.
//  * Police helicopter "Overwatch" (phone > Contacts): flies in, orbits the player and strafes hostiles with its door gun. The player can be
//    fast-roped up as door gunner (aim and shoot from the open left door while it orbits) and switch to the pilot seat (arcade flight with a
//    nose gun). Keys: X board / switch seat, E drop out, Space / C climb / descend. Touch: on-screen BOARD / SEAT / EXIT / UP / DOWN.
//  * Enemy gunship (campaign objective 'heli'): circles the player and fires; it has real colliders, so every weapon can hit it. At 0 HP it
//    explodes, falls, crashes and leaves a burning wreck.
// Everything is built only when a helicopter exists. The model is procedural (heli-model.js); sound is synthesised (audio.js heliLoop).
import * as THREE from 'three';
import { Box, raycastBoxes, lineOfSight, resolveCircle, groundHeight } from './physics.js';
import { buildHeli, disposeHeli } from './heli-model.js';
const V = THREE.Vector3, UPV = new V(0, 1, 0), BOUND = 105;
const lerpAng = (a, b, t) => { let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * t; };
const DUST = { city: 0x8d8b86, night: 0x6d6e72, desert: 0xc2a577, base: 0xa89a82 };
class Aircraft {
  constructor(g, kind) {
    this.g = g; this.kind = kind; this.root = buildHeli(kind); this.u = this.root.userData; this.pos = new V(); this.yaw = 0; this.pitch = 0; this.roll = 0; this.vel = new V(); this.spin = 0; this.rpm = 1; this.t = Math.random() * 10; this.snd = null; this.dustT = 0;
    this.root.visible = false; g.scene.add(this.root);
  }
  place() { this.root.position.copy(this.pos); this.root.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ'); }
  anim(dt, rpm = this.rpm, night = false) {
    this.t += dt; this.spin += dt * 34 * rpm; const u = this.u; u.rotor.rotation.y = -this.spin; u.tailRotor.rotation.x = this.spin * 1.3; u.disc.material.opacity = Math.min(0.1, rpm * 0.075); u.tdisc.material.opacity = Math.min(0.08, rpm * 0.06);
    const b = (this.t % 1.1) < 0.1, s = (this.t % 0.9) < 0.06; u.nav.strobe.visible = s; u.nav.top.visible = b; u.nav.red.visible = u.nav.green.visible = !this.inside; if (u.beam) u.beam.visible = night && this.kind === 'police';
  }
  sound(pos, rpm, vol, cabin) { const s = this.g.sfx; if (!s || !s.ctx) return; if (!this.snd && s.heliLoop) this.snd = s.heliLoop(this.kind !== 'police'); if (this.snd) this.snd.set(pos, rpm, vol, cabin ? 1 : 0); }
  quiet() { if (this.snd) { this.snd.stop(); this.snd = null; } }
  dispose() { this.quiet(); this.g.scene.remove(this.root); disposeHeli(this.root); }
  // rotor wash: dust ring on the ground under a low helicopter
  wash(dt, gnd) {
    const g = this.g, alt = this.pos.y - gnd; if (alt > 26 || alt < 0.5 || this.rpm < 0.5) return; this.dustT -= dt; const k = 1 - alt / 26; if (this.dustT > 0) return;
    this.dustT = (0.07 + (1 - k) * 0.16) / Math.max(0.4, g.fx.q || 1); const a = Math.random() * 6.283, r = 1.5 + Math.random() * (3 + k * 3), id = g.world.geo || g.world.mapId, wet = g.weather && g.weather.id === 'rain';
    const p = new V(this.pos.x + Math.cos(a) * r, gnd + 0.25, this.pos.z + Math.sin(a) * r);
    g.fx.puff(p, wet ? 0x8a97a6 : (DUST[id] || 0x999999), 1.1 + k * 1.5, 1.2 + k * 1.3, 0.28 + 0.26 * k, new V(Math.cos(a) * (5 + k * 7), 0.4, Math.sin(a) * (5 + k * 7)), 3.2);
  }
}
const groundAt = (g, x, z) => 0; // flat arenas: rooftops / props are not landing spots
export class Helicopter {
  constructor(g) {
    this.g = g; this.state = 'off'; this.ac = null; this.cool = 0; this.supportT = 0; this.ang = 0; this.center = new V(); this.focus = new V(); this.shotT = 0; this.burst = 0; this.pauseT = 0; this.tgtT = 0; this.tgt = null; this.liftT = 0; this.board = false; this.fireT = 0; this.hp = 1; this.rpmT = 1; this.lastHud = '';
    const css = document.createElement('style'); css.textContent = `#heliHud{position:fixed;left:14px;bottom:118px;z-index:20;font:700 11px/1.55 var(--font,sans-serif);letter-spacing:.1em;color:#9fb0c8;text-shadow:0 1px 4px #000;pointer-events:none;display:none}
#heliHud b{color:#8fd0ff;display:block;font-size:12px}#heliHud kbd{background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.3);padding:0 5px;border-radius:2px;margin-right:4px;font:inherit}
body.heli:not(.photomode) #heliHud{display:block}body.mobile #heliHud{bottom:auto;top:84px;left:calc(14px + var(--sal,0px))}body.mobile #heliHud div{display:none}
#heliTouch{position:fixed;left:calc(50% - 150px);top:96px;z-index:21;display:none;flex-direction:column;gap:9px;pointer-events:none}
#heliTouch button{pointer-events:auto;width:58px;height:46px;border-radius:12px;border:2px solid rgba(143,208,255,.8);background:rgba(10,16,28,.62);color:#cfe6ff;font:700 10px/1 var(--font,sans-serif);letter-spacing:.08em;touch-action:none}
body.mobile.heli:not(.photomode) #heliTouch{display:flex}#heliTouch button[hidden]{display:none}body.photomode #heliTouch{display:none}`;
    document.head.appendChild(css);
    const h = this.elHud = document.createElement('div'); h.id = 'heliHud'; document.body.appendChild(h);
    const t = this.elTouch = document.createElement('div'); t.id = 'heliTouch'; t.innerHTML = `<button data-a="board">BOARD</button><button data-a="seat">SEAT</button><button data-a="exit">EXIT</button><button data-a="up">UP</button><button data-a="down">DOWN</button>`; document.body.appendChild(t);
    const press = (a, on) => { const i = g.input; if (a === 'board' || a === 'seat') { if (on) i.seatPressed = true; } else if (a === 'exit') { if (on) i.usePressed = true; } else if (a === 'up') this.padUp = on; else this.padDown = on; };
    for (const b of t.querySelectorAll('button')) { const a = b.dataset.a; b.addEventListener('pointerdown', e => { e.preventDefault(); press(a, true); }); b.addEventListener('pointerup', () => press(a, false)); b.addEventListener('pointercancel', () => press(a, false)); b.addEventListener('pointerleave', () => press(a, false)); }
  }
  // ---- availability for the phone
  get available() { return this.why() === ''; }
  why() { const g = this.g; if (g.state !== 'playing') return 'NOT IN A MISSION'; if (g.player.dead) return 'NO SIGNAL'; if (g.player.vehicle) return 'EXIT THE VEHICLE FIRST'; if (this.state !== 'off') return 'AIR SUPPORT ALREADY ON STATION'; if (this.cool > 0) return 'REFUELLING \u00b7 ' + Math.ceil(this.cool) + ' s'; return ''; }
  get aboard() { return this.state === 'gunner' || this.state === 'pilot'; }
  ensure() { if (!this.ac) this.ac = new Aircraft(this.g, 'police'); return this.ac; }
  call(board = false) {
    if (!this.available) return false; const g = this.g, p = g.player, ac = this.ensure(), a = Math.random() * 6.283; ac.pos.set(p.pos.x + Math.cos(a) * 170, 46, p.pos.z + Math.sin(a) * 170); ac.vel.set(0, 0, 0); ac.rpm = 1; ac.root.visible = true;
    this.state = 'inbound'; this.supportT = 110; this.board = !!board; this.center.copy(p.pos); this.focus.copy(p.pos); this.ang = Math.atan2(ac.pos.z - p.pos.z, ac.pos.x - p.pos.x); ac.yaw = Math.atan2(-(p.pos.x - ac.pos.x), -(p.pos.z - ac.pos.z)); ac.place(); this.hud(); return true;
  }
  reset() { if (this.ac) { this.ac.root.visible = false; this.ac.quiet(); } this.state = 'off'; this.cool = 0; this.board = false; const p = this.g.player; if (p) { p.heliSeat = null; p.heliPilot = null; } document.body.classList.remove('heli'); this.hud(); }
  // ---- helpers
  muzzleWorld() { return this.ac.u.muzzle.getWorldPosition(new V()); }
  seatWorld(kind) { const s = this.ac.u.seats[kind].clone(); this.ac.root.updateMatrixWorld(true); return this.ac.root.localToWorld(s); }
  orbitPoint(ang, R, alt) { return new V(this.center.x + Math.cos(ang) * R, alt, this.center.z + Math.sin(ang) * R); }
  pickFocus(dt) { // the orbit centre follows the player on foot, and the action (nearest hostiles) while the player is the gunner
    const g = this.g, p = g.player; let f = p.pos; if (this.state === 'gunner') { const alive = g.enemies.filter(e => !e.dead && e.pos.distanceTo(this.focus) < 130); if (alive.length) { f = new V(); for (const e of alive) f.add(e.pos); f.multiplyScalar(1 / alive.length); } else f = this.focus; }
    this.focus.lerp(f, Math.min(1, dt * (this.state === 'gunner' ? 0.35 : 0.8))); this.center.lerp(this.focus, Math.min(1, dt * 0.9)); this.center.y = 0;
  }
  // door gun AI: strafes the nearest visible hostile (enemy helicopter first)
  aiGun(dt) {
    const g = this.g, ac = this.ac; this.tgtT -= dt; if (this.tgtT <= 0) { this.tgtT = 0.35; const m = this.muzzleWorld(); let best = null, bd = 95; const eh = g.heliEnemy && g.heliEnemy.alive ? g.heliEnemy : null;
      if (eh && eh.ac.pos.distanceTo(m) < 150) { best = { heli: eh, pos: eh.ac.pos }; } else for (const e of g.enemies) { if (e.dead) continue; const d = e.pos.distanceTo(m); if (d < bd && lineOfSight(g.world.boxes, m, e.chest ? e.chest() : e.pos.clone().setY(1.2))) { bd = d; best = { e, pos: e.pos }; } }
      this.tgt = best; }
    if (!this.tgt || (this.tgt.e && this.tgt.e.dead)) { this.burst = 0; return; }
    this.pauseT -= dt; this.shotT -= dt; if (this.pauseT > 0) return; if (this.burst <= 0) { this.burst = 8; }
    if (this.shotT <= 0) { this.shotT = 0.085; this.burst--; if (this.burst <= 0) this.pauseT = 0.9 + Math.random() * 0.7; const m = this.muzzleWorld(), T = this.tgt;
      const tp = T.heli ? T.pos.clone() : T.e.chest ? T.e.chest() : T.e.pos.clone().setY(1.2); tp.x += (Math.random() - 0.5) * 2.2; tp.z += (Math.random() - 0.5) * 2.2;
      g.fx.tracer(m, tp, false); g.fx.muzzleFlash && g.fx.muzzleFlash(ac.u.muzzle, tp.clone().sub(m).normalize(), false, 0.8); if (this.burst % 3 === 0) g.sfx.heliGun && g.sfx.heliGun(m);
      if (Math.random() < 0.55) { if (T.heli) T.heli.damage(14, 'police', tp); else { T.e.damage(11, tp.clone().sub(m).normalize(), false); g.fx.blood && g.fx.blood(tp, tp.clone().sub(m).normalize()); } } else g.fx.impact && g.fx.impact(new V(tp.x, 0.05, tp.z), UPV, 'concrete'); }
  }
  hud() {
    const s = this.state, g = this.g; document.body.classList.toggle('heli', s !== 'off'); let h = '';
    if (s === 'inbound' || s === 'orbit' || s === 'pickup') h = `<b>OVERWATCH \u00b7 ${s === 'pickup' ? 'PICK-UP' : s === 'inbound' ? 'INBOUND' : 'FIRE SUPPORT'} ${Math.ceil(this.supportT)} s</b>` + (s === 'orbit' ? '<div><kbd>X</kbd>BOARD AS GUNNER</div>' : '');
    else if (s === 'gunner') h = '<b>DOOR GUNNER</b><div><kbd>X</kbd>PILOT SEAT</div><div><kbd>E</kbd>DROP OUT</div>';
    else if (s === 'pilot') h = '<b>PILOT \u00b7 NOSE GUN</b><div><kbd>W S A D</kbd>FLY</div><div><kbd>SPACE</kbd>CLIMB <kbd>C</kbd>DESCEND</div><div><kbd>X</kbd>GUNNER SEAT <kbd>E</kbd>DROP OUT</div>';
    else if (s === 'leaving') h = '<b>OVERWATCH \u00b7 RETURNING TO BASE</b>';
    if (h !== this.lastHud) { this.elHud.innerHTML = h; this.lastHud = h; }
    const bt = this.elTouch.children; bt[0].hidden = s !== 'orbit'; bt[1].hidden = !this.aboard; bt[2].hidden = !this.aboard; bt[3].hidden = bt[4].hidden = s !== 'pilot';
  }
  // ---- boarding
  startPickup() { if (this.state !== 'orbit' && this.state !== 'inbound') return false; this.state = 'pickup'; this.liftT = 0; this.hud(); this.g.hud.toast && this.g.hud.toast('OVERWATCH: HOLD POSITION, LOWERING THE ROPE'); return true; }
  boardGunner() {
    const g = this.g, p = g.player; this.state = 'gunner'; p.heliSeat = this.ac; p.yaw = this.ac.yaw + Math.PI / 2; p.pitch = -0.4; p.heliPilot = null; p.crouch = true; p.vel.set(0, 0, 0); this.supportT = 9999; this.center.copy(p.pos).setY(0); this.focus.copy(this.center);
    this.ang = Math.atan2(this.ac.pos.z - this.center.z, this.ac.pos.x - this.center.x); this.hud(); g.hud.toast && g.hud.toast('DOOR GUNNER \u00b7 X = PILOT SEAT, E = DROP OUT');
  }
  boardPilot() { const g = this.g, p = g.player; this.state = 'pilot'; p.heliSeat = null; p.heliPilot = this.ac; this.ac.vel.set(0, 0, 0); this.hud(); g.hud.toast && g.hud.toast('PILOT \u00b7 WASD FLY, SPACE / C CLIMB, MOUSE TURNS'); }
  drop() { // leave the aircraft: fast-rope to the ground below, helicopter goes back on station for a while
    const g = this.g, p = g.player, ac = this.ac; if (!this.aboard) return; p.heliSeat = null; p.heliPilot = null; const spot = new V(ac.pos.x, 0, ac.pos.z); spot.x = THREE.MathUtils.clamp(spot.x, -ARENA_CLAMP, ARENA_CLAMP); spot.z = THREE.MathUtils.clamp(spot.z, -ARENA_CLAMP, ARENA_CLAMP);
    const c0 = spot.clone(); resolveCircle(g.world.boxes, spot, 0.5, 1.8); for (let i = 0; i < 6 && resolveCircle(g.world.boxes, spot, 0.5, 1.8); i++); for (const o of [[3, 0], [-3, 0], [0, 3], [0, -3], [6, 6], [-6, 6]]) { if (spot.distanceTo(c0) < 0.01) break; const t = c0.clone().add(new V(o[0], 0, o[1])), t0 = t.clone(); resolveCircle(g.world.boxes, t, 0.5, 1.8); if (t.distanceTo(t0) < 0.05) { spot.copy(t); break; } }
    spot.y = groundHeight(g.world.boxes, spot, 0.36, 1.5); p.pos.copy(spot); p.vel.set(0, 0, 0); p.c.root.visible = true; p.c.root.position.copy(spot); p.crouch = false; p.grounded = true;
    this.state = 'orbit'; this.supportT = 25; this.center.copy(spot).setY(0); this.focus.copy(this.center); this.ang = Math.atan2(ac.pos.z - spot.z, ac.pos.x - spot.x); this.hud(); g.hud.toast && g.hud.toast('ON THE GROUND \u00b7 OVERWATCH ORBITING');
  }
  // ---- per frame
  update(dt, inp) {
    const g = this.g, p = g.player; if (this.cool > 0 && this.state === 'off') this.cool = Math.max(0, this.cool - dt);
    if (this.state === 'off') return; const ac = this.ac; if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (p.dead && this.aboard) { p.heliSeat = null; p.heliPilot = null; this.state = 'leaving'; this.hud(); }
    // key handling (before the vehicle code sees them)
    if (inp.seatPressed && !p.vehicle) { inp.seatPressed = false; if (this.state === 'orbit' || this.state === 'inbound') this.startPickup(); else if (this.state === 'gunner') this.boardPilot(); else if (this.state === 'pilot') this.boardGunner(); }
    if (inp.usePressed && this.aboard) { inp.usePressed = false; this.drop(); }
    const R = 42, ALT = 30, gnd = groundAt(g, ac.pos.x, ac.pos.z);
    if (this.state === 'inbound' || this.state === 'orbit' || this.state === 'gunner' || this.state === 'leaving') {
      if (this.state === 'leaving') { const away = ac.pos.clone().sub(p.pos).setY(0).normalize(); ac.vel.lerp(away.multiplyScalar(34).setY(9), Math.min(1, dt * 1.2)); ac.pos.addScaledVector(ac.vel, dt); ac.yaw = lerpAng(ac.yaw, Math.atan2(-ac.vel.x, -ac.vel.z), Math.min(1, dt * 2)); ac.pitch = -0.14; ac.roll *= 0.95;
        if (ac.pos.distanceTo(p.pos) > 230) { ac.root.visible = false; ac.quiet(); this.state = 'off'; this.cool = 45; document.body.classList.remove('heli'); this.hud(); return; } }
      else {
        this.pickFocus(dt); if (this.state !== 'inbound') this.supportT -= this.state === 'gunner' ? 0 : dt; else this.supportT -= dt * 0.3;
        const tgt = this.orbitPoint(this.ang, R, ALT), d = tgt.clone().sub(ac.pos), dl = d.length(), far = dl > 22;
        if (far) { const sp = Math.min(46, 14 + dl * 0.5); ac.vel.lerp(d.normalize().multiplyScalar(sp), Math.min(1, dt * 1.6)); ac.pos.addScaledVector(ac.vel, dt); ac.yaw = lerpAng(ac.yaw, Math.atan2(-ac.vel.x, -ac.vel.z), Math.min(1, dt * 2.2)); ac.pitch += (-0.16 - ac.pitch) * Math.min(1, dt * 2); ac.roll *= 0.96;
          if (this.state === 'inbound' && dl < 60) { this.state = 'orbit'; if (this.board) { this.board = false; this.startPickup(); } this.hud(); } }
        else { this.ang -= (21 / R) * dt; const nt = this.orbitPoint(this.ang, R, ALT); const prev = ac.pos.clone(); ac.pos.lerp(nt, Math.min(1, dt * 3)); ac.vel.copy(ac.pos).sub(prev).divideScalar(Math.max(dt, 1e-3)); const rx = Math.cos(this.ang), rz = Math.sin(this.ang); ac.yaw = lerpAng(ac.yaw, Math.atan2(-(rz), -(-rx)), Math.min(1, dt * 3)); ac.roll += (0.24 - ac.roll) * Math.min(1, dt * 2); ac.pitch += (-0.05 - ac.pitch) * Math.min(1, dt * 2); if (this.state === 'inbound') { this.state = 'orbit'; this.hud(); } }
        if (this.state !== 'gunner') this.aiGun(dt);
        if (this.state === 'orbit' && this.supportT <= 0) { this.state = 'leaving'; this.hud(); g.hud.toast && g.hud.toast('OVERWATCH: BINGO FUEL, RETURNING TO BASE'); }
      }
    } else if (this.state === 'pickup') {
      const tgt = new V(p.pos.x, 10.5, p.pos.z), d = tgt.clone().sub(ac.pos), dl = d.length(); const far = Math.hypot(d.x, d.z) > 2.5 || Math.abs(d.y) > 1.2; this.supportT = Math.max(this.supportT, 5);
      if (far) { const sp = Math.min(30, 5 + dl * 0.6); ac.vel.lerp(d.normalize().multiplyScalar(sp), Math.min(1, dt * 1.5)); ac.pos.addScaledVector(ac.vel, dt); ac.yaw = lerpAng(ac.yaw, Math.atan2(-(p.pos.x - ac.pos.x), -(p.pos.z - ac.pos.z)) + 0, Math.min(1, dt * 1.5)); ac.pitch += (-0.1 - ac.pitch) * Math.min(1, dt * 2); ac.roll *= 0.97; this.liftT = 0; }
      else { ac.vel.multiplyScalar(0.9); ac.pos.lerp(tgt, Math.min(1, dt * 2)); ac.pitch *= 0.95; ac.roll *= 0.95; this.liftT += dt; p.vel.set(0, 0, 0); p.invuln = 1; const k = Math.min(1, this.liftT / 1.8), s = this.seatWorld('gunner'); p.pos.lerp(s, k * k * (3 - 2 * k) * 0.35 + (k > 0.98 ? 0.65 : 0)); p.c.root.position.copy(p.pos); if (this.liftT > 2.0) { p.pos.copy(s); this.boardGunner(); } }
    } else if (this.state === 'pilot') this.fly(dt, inp);
    // clamp, animate, sound, wash
    ac.pos.x = THREE.MathUtils.clamp(ac.pos.x, -BOUND, BOUND); ac.pos.z = THREE.MathUtils.clamp(ac.pos.z, -BOUND, BOUND); ac.rpm += (1 - ac.rpm) * Math.min(1, dt * 2); ac.place(); ac.anim(dt, ac.rpm, g.night && g.night.on);
    if (this.aboard && this.state === 'gunner') { const s = this.seatWorld('gunner'); p.pos.copy(s); p.vel.set(0, 0, 0); p.grounded = true; }
    if (this.state === 'pilot') { p.pos.copy(ac.pos); p.vel.set(0, 0, 0); }
    ac.inside = this.state === 'gunner'; if (this.state === 'gunner') { if (this.lastYaw !== undefined) p.yaw += ac.yaw - this.lastYaw; this.lastYaw = ac.yaw; } else this.lastYaw = undefined; // the view turns with the aircraft (locked to the cabin)
    this.aimGun();
    ac.wash(dt, gnd); const dcam = g.camera.position.distanceTo(ac.pos); ac.sound(ac.pos, ac.rpm, 1, this.aboard);
    if (this.state !== 'off' && dcam < 28 && !this.aboard) g.shake = Math.max(g.shake || 0, 0.25 * (1 - dcam / 28));
    if ((this.t_h = (this.t_h || 0) + dt) > 0.5) { this.t_h = 0; this.hud(); }
  }
  // ---- arcade flight (pilot seat): yaw follows the camera, WASD / stick move in the heli's frame, Space / C climb
  fly(dt, inp) {
    const g = this.g, p = g.player, ac = this.ac, k = inp.keys || {}; let f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0), s = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0), u = (k.Space ? 1 : 0) - (k.KeyC || k.ControlLeft ? 1 : 0);
    const j = inp.joy; if (j && (Math.abs(j.x) > 0.05 || Math.abs(j.y) > 0.05)) { s = j.x; f = -j.y; } if (this.padUp) u = 1; if (this.padDown) u = -1; if (inp.jumpPressed) { inp.jumpPressed = false; u = 1; }
    ac.yaw = lerpAng(ac.yaw, p.yaw, Math.min(1, dt * 2.4)); const fw = new V(-Math.sin(ac.yaw), 0, -Math.cos(ac.yaw)), rt = new V(Math.cos(ac.yaw), 0, -Math.sin(ac.yaw));
    const acc = fw.multiplyScalar(f * 30).addScaledVector(rt, s * 22); ac.vel.x += acc.x * dt; ac.vel.z += acc.z * dt; ac.vel.y += u * 16 * dt; const dr = Math.exp(-dt * (u ? 0.8 : 1.6)); ac.vel.x *= Math.exp(-dt * 0.9); ac.vel.z *= Math.exp(-dt * 0.9); ac.vel.y *= dr;
    const hs = Math.hypot(ac.vel.x, ac.vel.z); if (hs > 38) { ac.vel.x *= 38 / hs; ac.vel.z *= 38 / hs; } ac.vel.y = THREE.MathUtils.clamp(ac.vel.y, -11, 12);
    const before = ac.pos.clone(); ac.pos.addScaledVector(ac.vel, dt); ac.pos.y = THREE.MathUtils.clamp(ac.pos.y, 3.2, 85);
    const c = new V(ac.pos.x, ac.pos.y - 1.6, ac.pos.z); if (resolveCircle(g.world.boxes.filter(b => !b.owner || b.owner !== g.heliEnemy), c, 3.2, 3.6, 0)) { ac.pos.x = c.x; ac.pos.z = c.z; ac.vel.x *= 0.5; ac.vel.z *= 0.5; }
    ac.pitch += (-f * 0.2 - ac.pitch) * Math.min(1, dt * 3); ac.roll += (-s * 0.22 - ac.roll) * Math.min(1, dt * 3); ac.rpm = 1;
    this.fireT -= dt; if (inp.fire && this.fireT <= 0) this.noseGun();
  }
  noseGun() {
    const g = this.g, cam = g.camera, ac = this.ac; this.fireT = 0.075; const dir = cam.getWorldDirection(new V()); dir.x += (Math.random() - 0.5) * 0.012; dir.y += (Math.random() - 0.5) * 0.012; dir.normalize();
    const nose = ac.root.localToWorld(new V(0, -0.5, -2.6)), o = cam.position.clone().addScaledVector(dir, Math.max(0, nose.clone().sub(cam.position).dot(dir)));
    let best = 260; const wh = raycastBoxes(g.world.boxes, o, dir, 260); if (wh) best = wh.t; let he = null;
    for (const e of g.enemies) { if (e.dead) continue; const to = e.pos.clone().add(new V(0, 1, 0)).sub(o), t = to.dot(dir); if (t > 0 && t < best && to.sub(dir.clone().multiplyScalar(t)).length() < 0.9) { best = t; he = e; } }
    const pt = o.clone().addScaledVector(dir, best); g.fx.tracer(nose, pt, false); if (this.fireT > 0 && Math.random() < 0.35) g.sfx.heliGun && g.sfx.heliGun(nose);
    if (he) { he.damage(16, dir, false); g.fx.blood && g.fx.blood(pt, dir); g.hud.hitMarker && g.hud.hitMarker(he.dead); } else if (wh) { if (wh.box.owner && wh.box.owner.damage) wh.box.owner.damage(14, 'local', pt); else if (wh.box.brk && g.destruct) g.destruct.bulletHit(wh.box, pt, dir, 14); g.fx.impact && g.fx.impact(pt, wh.normal, wh.box.mat); }
  }
  // camera while flying the helicopter (called from Game.updateCamera; returns true when it set the camera)
  // v2.2: the pintle gun follows the gunner's aim (barrel out of the open door); idle it points left
  aimGun() {
    const ac = this.ac, u = ac && ac.u; if (!u) return; const p = this.g.player;
    if (this.state === 'gunner' && !p.dead) { ac.root.updateMatrixWorld(true); const d = new V(-Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), -Math.cos(p.yaw) * Math.cos(p.pitch)); d.applyQuaternion(u.body.getWorldQuaternion(new THREE.Quaternion()).invert()); u.gun.quaternion.setFromUnitVectors(new V(-1, 0, 0), d.normalize()); }
    else u.gun.quaternion.identity();
  }
  camera(cam, dt) {
    const g = this.g, p = g.player; const o = this.camOverride; if (o) { cam.position.copy(o.pos); cam.lookAt(o.look); cam.fov = o.fov || 50; cam.updateProjectionMatrix(); p.c.root.visible = !o.hidePlayer; return true; } if (this.state === 'gunner' && !p.dead && this.ac) { // door-gunner eye: inside the cabin, a little inboard of the open left door, natural FOV, no player model in the way
      const ac = this.ac; ac.root.updateMatrixWorld(true); cam.position.copy(ac.root.localToWorld(new V(-0.3, 0.12, 0.55))); cam.rotation.set(p.pitch, p.yaw, 0, 'YXZ');
      const f = p.aiming ? 52 : 70; /* natural door-gunner FOV */ cam.fov += (f - cam.fov) * Math.min(1, dt * 10); cam.updateProjectionMatrix(); p.c.root.visible = false; return true; }
    if (this.state !== 'pilot' || p.dead) return false; const ac = this.ac, yaw = p.yaw, pitch = THREE.MathUtils.clamp(p.pitch, -0.6, 0.45);
    const dir = new V(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)); cam.position.copy(ac.pos).add(new V(0, 2.8, 0)).addScaledVector(dir, -11.5); cam.rotation.set(pitch - 0.04, yaw, 0, 'YXZ'); cam.fov += (88 - cam.fov) * Math.min(1, dt * 4); cam.updateProjectionMatrix(); p.c.root.visible = false; return true;
  }
}
const ARENA_CLAMP = 44;
// ---------------------------------------------------------------- enemy gunship
export class EnemyHeli {
  constructor(g) { this.g = g; this.ac = null; this.state = 'off'; this.hp = 0; this.max = 900; this.boxes = null; this.t = 0; this.fire = 0; this.burst = 0; this.ang = 0; this.vy = 0; this.spinV = 0; this.wreckT = 0; this.down = false; this.cnt = 0; this.dir = 1; }
  get alive() { return this.state === 'fly'; }
  spawn() {
    const g = this.g, p = g.player; if (!this.ac) this.ac = new Aircraft(g, 'enemy'); const ac = this.ac; this.clearWreck(); const a = Math.random() * 6.283; ac.pos.set(p.pos.x + Math.cos(a) * 150, 34, p.pos.z + Math.sin(a) * 150); ac.root.visible = true; ac.rpm = 1; ac.pitch = ac.roll = 0;
    ac.root.traverse(o => { if (o.isMesh && o.userData.keep) { o.material.color.copy(o.userData.keep); } }); this.state = 'fly'; this.hp = this.max; this.down = false; this.ang = a; this.t = 0; this.fire = 2; this.dir = Math.random() < 0.5 ? 1 : -1; this.vy = 0;
    if (!this.boxes) { this.boxes = [0, 1, 2].map(() => { const b = new Box(new V(), new V(), 'metal'); b.owner = this; return b; }); } for (const b of this.boxes) if (!g.world.boxes.includes(b)) g.world.boxes.push(b); this.syncBoxes(); ac.place();
    g.hud.banner && g.hud.banner('GUNSHIP INBOUND', 'HOSTILE HELICOPTER', 2.5);
  }
  syncBoxes() { const ac = this.ac, c = ac.pos, f = new V(-Math.sin(ac.yaw), 0, -Math.cos(ac.yaw)); [[-1.4, 1.4, 1.3], [0, 1.3, 1.5], [2.4, 0.9, 1.2]].forEach(([d, hh, r], i) => { const b = this.boxes[i], p = c.clone().addScaledVector(f, -d); b.min.set(p.x - r, p.y - 1.3, p.z - r); b.max.set(p.x + r, p.y + hh, p.z + r); }); }
  damage(amount, attacker, at) {
    if (this.state !== 'fly') return; this.hp -= amount * 0.9; const g = this.g; if (at && Math.random() < 0.5) g.fx.sparksAt && g.fx.sparksAt(at, 4, UPV);
    if (this.hp <= 0) this.explode(attacker);
  }
  explode() {
    const g = this.g, ac = this.ac; this.state = 'fall'; this.down = true; this.vy = 0; this.spinV = 3 + Math.random() * 2; g.destruct.explode(ac.pos.clone(), { R: 9, dmg: 60, visual: true, kind: 'heli' }); g.destruct.explode(ac.pos.clone().add(new V(1.5, 0.5, 1)), { R: 6, visual: true, kind: 'heli' });
    if (g.campaign && g.campaign.cur && g.campaign.step && g.campaign.step.t === 'heli') { g.campaign.cnt = 1; g.hud.toast && g.hud.toast('GUNSHIP DOWN'); }
    for (const b of this.boxes) { b.min.set(0, -50, 0); b.max.set(0, -49, 0); }
    g.sfx.explosion && g.sfx.explosion(ac.pos);
  }
  crash() {
    const g = this.g, ac = this.ac; this.state = 'wreck'; this.wreckT = 0; ac.pos.y = 0.95; ac.pitch = 0.18; ac.roll = 0.35; ac.rpm = 0; ac.place(); g.destruct.explode(ac.pos.clone().add(new V(0, 1, 0)), { R: 11, dmg: 140, visual: false, kind: 'heli' }); g.fx.scorch && g.fx.scorch(ac.pos, 8);
    ac.root.traverse(o => { if (o.isMesh && o.material && o.material.color && !o.material.isMeshBasicMaterial) { o.userData.keep = o.material.color.clone(); o.material = o.material.clone(); o.material.color.multiplyScalar(0.12); } });
    ac.quiet(); ac.u.disc.material.opacity = 0; ac.u.tdisc.material.opacity = 0; ac.u.nav.strobe.visible = ac.u.nav.top.visible = false;
    const f = new V(-Math.sin(ac.yaw), 0, -Math.cos(ac.yaw)); const bx = [[-1.4, 1.4, 1.3], [0, 1.3, 1.5], [2.4, 0.9, 1.2]]; this.boxes.forEach((b, i) => { const p = ac.pos.clone().addScaledVector(f, -bx[i][0]); b.min.set(p.x - bx[i][2], 0, p.z - bx[i][2]); b.max.set(p.x + bx[i][2], 1.6, p.z + bx[i][2]); b.owner = null; });
  }
  clearWreck() { if (this.boxes) { const W = this.g.world.boxes; for (const b of this.boxes) { const i = W.indexOf(b); if (i >= 0) W.splice(i, 1); b.owner = this; } this.boxes = null; } }
  reset() { if (this.ac) { this.ac.root.visible = false; this.ac.quiet(); } this.clearWreck(); this.state = 'off'; this.down = false; }
  update(dt) {
    if (this.state === 'off') return; const g = this.g, p = g.player, ac = this.ac; this.t += dt;
    if (this.state === 'fly') {
      const R = 40, alt = 33 + Math.sin(this.t * 0.4) * 4, c = p.heliPilot ? ac.pos.clone() : p.pos; this.ang += this.dir * (17 / R) * dt; const tgt = new V(c.x + Math.cos(this.ang) * R, alt, c.z + Math.sin(this.ang) * R), d = tgt.clone().sub(ac.pos), prev = ac.pos.clone();
      ac.vel.lerp(d.multiplyScalar(0.9).clampLength(0, 30), Math.min(1, dt * 1.2)); ac.pos.addScaledVector(ac.vel, dt); const fl = ac.vel.clone().setY(0); const look = p.pos.clone().sub(ac.pos).setY(0);
      ac.yaw = lerpAng(ac.yaw, Math.atan2(-look.x, -look.z), Math.min(1, dt * 1.4)); ac.pitch += (-0.05 - ac.pitch) * Math.min(1, dt * 2); ac.roll += (0.16 * -this.dir - ac.roll) * Math.min(1, dt * 1.5); ac.rpm = 1; this.syncBoxes();
      // fire at the player (bursts, limited accuracy)
      this.fire -= dt; const to = p.pos.clone().add(new V(0, 1.2, 0)), m = ac.root.localToWorld(new V(0, -0.6, -2.4)), dist = m.distanceTo(to);
      if (this.burst > 0) { this.shotT = (this.shotT || 0) - dt; if (this.shotT <= 0) { this.shotT = 0.1; this.burst--; const aim = to.clone().add(new V((Math.random() - 0.5) * 5, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 5)); const hit = Math.random() < 0.2 && !p.dead; g.fx.tracer(m, hit ? to : aim, true); g.sfx.heliGun && g.sfx.heliGun(m);
          if (hit && lineOfSight(g.world.boxes.filter(b => b.owner !== this), m, to)) p.damage(5.5, m.clone(), 'bullet'); } }
      else if (this.fire <= 0 && dist < 95 && !p.dead && lineOfSight(g.world.boxes.filter(b => b.owner !== this), m, to)) { this.burst = 14; this.fire = 3.2 + Math.random() * 2.2; }
      ac.rpm = 1;
    } else if (this.state === 'fall') {
      this.vy -= 17 * dt; ac.pos.y += this.vy * dt; ac.yaw += this.spinV * dt; ac.pitch += 0.25 * dt; ac.roll += 0.5 * dt; ac.pos.addScaledVector(ac.vel, dt * 0.5); ac.rpm = Math.max(0.25, ac.rpm - dt * 0.4);
      if (Math.random() < dt * 25) g.fx.flame && g.fx.flame(ac.pos.clone().add(new V((Math.random() - 0.5) * 2, 0.4, (Math.random() - 0.5) * 3)), 1.1);
      if (Math.random() < dt * 20) g.fx.puff(ac.pos.clone().add(new V((Math.random() - 0.5), 0.5, (Math.random() - 0.5))), 0x1a1a1a, 1.4, 3.0, 0.7, new V(0, 1.6, 0), 2.4);
      const gh = groundHeight(g.world.boxes.filter(b => b.owner !== this && !(this.boxes && this.boxes.includes(b))), new V(ac.pos.x, 0, ac.pos.z), 1.5, 40); if (ac.pos.y <= 0.95) this.crash();
    } else if (this.state === 'wreck') {
      this.wreckT += dt; if (this.wreckT < 40 && Math.random() < dt * 6) g.fx.puff(ac.pos.clone().add(new V((Math.random() - 0.5) * 2, 1.4, (Math.random() - 0.5) * 3)), 0x1c1c1c, 1.2, 3.2, 0.6, new V(0.3, 1.8, 0.2), 2.4); if (this.wreckT < 22 && Math.random() < dt * 5) g.fx.flame && g.fx.flame(ac.pos.clone().add(new V((Math.random() - 0.5) * 2.5, 1.0, (Math.random() - 0.5) * 3)), 1.0);
    }
    ac.place(); if (this.state !== 'wreck') { ac.anim(dt, ac.rpm, false); ac.sound(ac.pos, ac.rpm, 0.9, false); ac.wash(dt, 0); } else ac.root.updateMatrixWorld(true);
  }
}
