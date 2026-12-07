// v2.1 killcam: the last kill of a mission is replayed from recorded poses (30 Hz ring buffer of every character).
// Headshots go to bullet time: the world freezes, a tracer flies from the muzzle to the head, then the fall plays in slow motion.
import * as THREE from 'three';
import { raycastBoxes } from './physics.js';
const $ = (id) => document.getElementById(id);
const STEP = 1 / 30, KEEP = 5.5, PRE = 2.3, POST = 1.15, PHASE_HEAD = 0.5;
const CSS = `
#kc { position: fixed; inset: 0; z-index: 70; pointer-events: none; opacity: 0; transition: opacity .25s; font-family: var(--font, system-ui, sans-serif); }
body.killcam #kc { opacity: 1; }
body.killcam #hud, body.killcam #touch, body.killcam #objective, body.killcam #banner { display: none !important; }
#kc .bar { position: absolute; left: 0; right: 0; height: 11vh; background: #000; transition: transform .45s cubic-bezier(.2,.7,.2,1); }
#kc .top { top: 0; transform: translateY(-100%); } #kc .bot { bottom: 0; transform: translateY(100%); }
body.killcam #kc .bar { transform: none; }
#kc .vg { position: absolute; inset: 0; background: radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,.55) 100%); }
#kc .tag { position: absolute; left: 4.5vw; bottom: 3.2vh; color: #fff; display: flex; align-items: baseline; gap: 14px; letter-spacing: .16em; font-weight: 700; font-size: clamp(11px, 1.5vh, 16px); white-space: nowrap; }
#kc .tag b { font-size: clamp(15px, 2.4vh, 26px); letter-spacing: .22em; color: #f1f1ee; }
#kc .tag i { font-style: normal; color: #aeb4b8; font-weight: 600; }
#kc .tag em { font-style: normal; color: #ffd21a; text-shadow: 0 0 10px rgba(255,210,26,.6); }
#kc .rec { position: absolute; left: 4.5vw; top: 3.4vh; display: flex; align-items: center; gap: 8px; color: #fff; font-size: clamp(11px, 1.5vh, 16px); font-weight: 700; letter-spacing: .2em; }
#kc .rec span { width: 9px; height: 9px; border-radius: 50%; background: #e5332a; animation: kcb 1s infinite; }
@keyframes kcb { 50% { opacity: .25; } }
#kc .skip { position: absolute; right: 4.5vw; bottom: 3.2vh; color: #c9ced1; font-size: clamp(10px, 1.35vh, 14px); letter-spacing: .18em; font-weight: 600; }
#kc .flash { position: absolute; inset: 0; background: #fff; opacity: 0; }
`;
const ang = (a, b, t) => { let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * t; };
const clamp = THREE.MathUtils.clamp;
export class Killcam {
  constructor(g) {
    this.g = g; this.frames = []; this.acc = 0; this.kill = null; this.state = 'off'; this.fxDt = 0; this.lastRdt = 1 / 60; this.done = null;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const el = this.el = document.createElement('div'); el.id = 'kc';
    el.innerHTML = '<div class="vg"></div><div class="bar top"></div><div class="bar bot"></div><div class="rec"><span></span>KILLCAM</div><div class="tag"></div><div class="skip">TAP OR PRESS ANY KEY TO SKIP</div><div class="flash"></div>';
    document.body.appendChild(el); this.tag = el.querySelector('.tag'); this.flash = el.querySelector('.flash');
    // the bullet: a hot core with a soft trail
    const mat = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.bullet = new THREE.Group(); this.bullet.visible = false;
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.16, 8), mat(0xfff2cc, 1)), tip = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.05, 8), mat(0xffffff, 1)), tail = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.03, 1, 8, 1, true), mat(0xffa030, 0.4));
    tip.position.y = 0.105; tail.geometry.translate(0, -0.5, 0); tail.position.y = -0.08; this.tail = tail; this.bullet.add(core, tip, tail); this.bullet.frustumCulled = false; this.bullet.traverse(o => { o.frustumCulled = false; }); g.scene.add(this.bullet);
    const skip = (e) => { if (this.state !== 'play') return; e.stopImmediatePropagation(); e.preventDefault(); if (this.ct > 0.6 && !e.repeat) this.skip(); };
    for (const t of ['keydown', 'pointerdown', 'touchstart', 'mousedown']) addEventListener(t, skip, true);
  }
  get on() { const g = this.g; return g.settings.killcam !== false && !!g.campaign && !!g.campaign.cur && !(g.mp && g.mp.active); }
  get active() { return this.state === 'play'; }
  reset() { if (this.state === 'play') this.end(true); this.frames = []; this.kill = null; this.state = 'off'; this.done = null; this.acc = 0; }
  cancel() { if (this.state === 'play') this.end(true); this.state = 'off'; this.done = null; }
  chars() { const g = this.g, a = [g.player.c]; for (const e of g.enemies) a.push(e.c); if (g.squad) for (const m of g.squad.members) a.push(m.c); if (g.hostages) for (const h of g.hostages) if (h.c) a.push(h.c); return a; }
  cap(c) { const r = c.root.position; return { c, x: r.x, y: r.y, z: r.z, yaw: c.yaw, ap: c.aimPitch, n: c.currentName, tm: c.current ? c.current.time : 0, un: c.upperName, ut: c.upperTarget, v: c.root.visible }; }
  record(dt) {
    if (!this.on && this.state === 'off') { if (this.frames.length) this.frames = []; return; }
    this.acc += dt; if (this.acc < STEP) return; this.acc -= STEP; if (this.acc > STEP) this.acc = 0;
    const g = this.g, f = { t: g.time, e: this.chars().map(c => this.cap(c)) }; this.frames.push(f);
    while (this.frames.length && f.t - this.frames[0].t > KEEP) this.frames.shift();
  }
  // Game.onEnemyKilled reports every hostile kill; src is the Player / Mate that fired (null for explosives)
  noteKill(e, head, src) {
    if (!this.on) return; const g = this.g, c = e.c; this.lastCap = null;
    const to = new THREE.Vector3(e.pos.x, e.pos.y + (head ? 1.62 : 1.15) * (e.crouch ? 0.68 : 1), e.pos.z);
    if (head && c.bones && c.bones.head) { c.root.updateMatrixWorld(true); c.bones.head.getWorldPosition(to); }
    let from = null, shooter = null, gun = '';
    if (src && src.c && src.c.muzzle) { shooter = src.c; from = new THREE.Vector3(); src.c.root.updateMatrixWorld(true); src.c.muzzle.getWorldPosition(from); gun = src === g.player ? src.weapon.name : 'SQUAD'; }
    this.kill = { t: g.time, victim: c, head: !!head, shooter, from, to, gun, dist: shooter ? shooter.root.position.distanceTo(c.root.position) : 0 };
  }
  // the campaign calls this when the mission is won; returns true when the replay will run (done() is then called after it)
  arm(done) {
    const g = this.g, k = this.kill; if (!this.on || !k || !k.shooter || g.time - k.t > 2.5 || this.frames.length < 8 || g.player.dead || this.state !== 'off') return false;
    this.done = done; this.state = 'wait'; this.wt = POST; return true;
  }
  update(rdt) {
    this.lastRdt = rdt; const g = this.g;
    if (this.state === 'wait') { if (g.player.dead || g.state !== 'playing') { const d = this.done; this.state = 'off'; this.done = null; d && d(); return; } this.wt -= rdt; if (this.wt <= 0) this.begin(); }
    else if (this.state === 'play') this.play(rdt);
  }
  begin() {
    const g = this.g, k = this.kill, F = this.frames.filter(f => f.t >= k.t - PRE);
    if (F.length < 6) { const d = this.done; this.state = 'off'; this.done = null; d && d(); return; }
    this.F = F; this.rt = F[0].t; this.all = new Set(); for (const f of F) for (const s of f.e) this.all.add(s.c);
    this.live = this.chars().map(c => this.cap(c)); this.liveVis = [...this.all].map(c => [c, c.root.visible]);
    this.pre = F.filter(f => f.t < k.t).pop() || F[0]; this.tEnd = Math.min(F[F.length - 1].t, k.t + POST);
    this.slow = g.settings.killSlow !== false; this.bullet_ = k.head && this.slow && !!k.from; this.phase = 'A'; this.ct = 0; this.bt = 0; this.cs = 0;
    const cam = g.camera; this.cPos = cam.position.clone(); this.cLook = new THREE.Vector3(); cam.getWorldDirection(this.cLook); this.cLook.multiplyScalar(8).add(cam.position);
    this.side = Math.random() < 0.5 ? 1 : -1;
    this.tag.innerHTML = `<b>${k.head ? 'HEADSHOT' : 'ELIMINATED'}</b>${k.gun ? `<i>${k.gun}</i>` : ''}${k.dist ? `<i><em>${Math.round(k.dist)} M</em></i>` : ''}`;
    g.kcActive = true; this.state = 'play'; this.fxDt = this.lastRdt; document.body.classList.add('killcam'); g.sfx.killcam('in');
    if (g.input) { g.input.fire = false; g.input.aim = false; }
    this.pose(this.rt);
  }
  frameAt(rt) { const F = this.F; let i = F.length - 1; while (i > 0 && F[i].t > rt) i--; return [F[i], F[Math.min(F.length - 1, i + 1)]]; }
  place(s, x, y, z, yaw, ap, time) {
    const c = s.c; if (!c.root.parent) return; c.root.visible = s.v; c.root.position.set(x, y, z); c.yaw = yaw; c.aimPitch = ap;
    if (c.currentName !== s.n) c.play(s.n, { fade: 0, once: /^death/.test(s.n) });
    if (c.current) c.current.time = time; c.upperName = s.un; c.upperTarget = s.ut; c.upperW = s.ut; c.update(1e-4);
  }
  pose(rt, frozen) {
    if (frozen) { const f = this.pre, seen = new Set(); for (const s of f.e) { seen.add(s.c); this.place(s, s.x, s.y, s.z, s.yaw, s.ap, s.tm); } for (const c of this.all) if (!seen.has(c)) c.root.visible = false; return; }
    const [a, b] = this.frameAt(rt), u = b.t > a.t ? clamp((rt - a.t) / (b.t - a.t), 0, 1) : 0, bm = new Map(b.e.map(s => [s.c, s])), seen = new Set();
    for (const s of a.e) { seen.add(s.c); const n = bm.get(s.c) || s; this.place(s, s.x + (n.x - s.x) * u, s.y + (n.y - s.y) * u, s.z + (n.z - s.z) * u, ang(s.yaw, n.yaw, u), s.ap + (n.ap - s.ap) * u, s.tm + (rt - a.t)); }
    for (const c of this.all) if (!seen.has(c)) c.root.visible = false;
  }
  play(rdt) {
    const g = this.g, k = this.kill; this.ct += rdt; let spd = 1, frozen = false;
    if (this.phase === 'A') {
      this.rt += rdt;
      if (this.bullet_ && this.rt >= k.t - 0.75) { this.phase = 'B'; this.bt = 0; this.dur = clamp(k.from.distanceTo(k.to) / 26, 0.9, 1.6); this.bdir = k.to.clone().sub(k.from).normalize(); g.sfx.killcam('zing'); }
      else if (!this.bullet_ && this.rt >= k.t) { this.phase = 'C'; }
    }
    if (this.phase === 'B') { frozen = true; spd = 0; this.bt += rdt; if (this.bt >= this.dur) { this.phase = 'C'; this.rt = k.t; this.impact(); frozen = false; } }
    if (this.phase === 'C') { const since = this.rt - k.t; spd = this.slow ? (k.head ? (since < PHASE_HEAD ? 0.22 : 1) : (since < 0.35 ? 0.5 : 1)) : 1; this.rt += rdt * spd; this.cs += rdt; if (this.rt >= this.tEnd + 0.0001 || this.cs > 4.5) { this.end(false); return; } }
    this.fxDt = rdt * (frozen ? 0.2 : spd);
    this.pose(this.rt, frozen);
    this.camera(rdt, frozen);
    if (this.flash.style.opacity > 0) this.flash.style.opacity = Math.max(0, this.flash.style.opacity - rdt * 3.2);
  }
  impact() {
    const g = this.g, k = this.kill; this.bullet.visible = false; this.flash.style.opacity = 0.55;
    g.fx.blood(k.to, this.bdir); g.fx.impact && g.fx.impact(k.to, this.bdir.clone().negate(), 'flesh'); g.sfx.killcam('hit');
    this.cPrev = this.cPos.clone();
  }
  // keeps the camera out of walls: pulls toward the focus point until the ray is clear
  clear(focus, pos) {
    const d = pos.clone().sub(focus), L = d.length(); if (L < 0.01) return pos; d.divideScalar(L);
    const h = raycastBoxes(this.g.world.boxes, focus, d, L); return h ? focus.clone().addScaledVector(d, Math.max(0.5, h.t - 0.35)) : pos;
  }
  camera(rdt, frozen) {
    const g = this.g, k = this.kill, cam = g.camera, sh = k.shooter.root.position, sy = k.shooter.yaw, vp = k.victim.root.position;
    let pos = new THREE.Vector3(), look = new THREE.Vector3(), fov = 52, snap = 0, rest = new THREE.Vector3();
    const fwd = new THREE.Vector3(vp.x - sh.x, 0, vp.z - sh.z); if (fwd.lengthSq() < 0.01) fwd.set(-Math.sin(sy), 0, -Math.cos(sy)); fwd.normalize(); const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    if (this.phase === 'A') {
      const u = clamp((this.rt - this.F[0].t) / Math.max(0.1, k.t - this.F[0].t), 0, 1), nearKill = !this.bullet_ && this.rt > k.t - 0.55;
      if (!nearKill) { const a = this.side * (0.15 + u * 0.55); pos.copy(sh).add(new THREE.Vector3(0, 1.75 + u * 0.15, 0)).addScaledVector(fwd, -3.4 + u * 0.8).addScaledVector(right, this.side * (0.9 + u * 0.7)); rest.copy(sh); rest.y += 1.5; look.copy(rest).addScaledVector(fwd, 6).lerp(vp.clone().setY(vp.y + 1.2), 0.35 + u * 0.5); fov = 56 - u * 8; snap = 4.5; pos = this.clear(rest, pos); }
      else { const base = Math.atan2(sh.x - vp.x, sh.z - vp.z) + this.side * 1.0; pos.set(vp.x + Math.sin(base) * 3.4, vp.y + 1.5, vp.z + Math.cos(base) * 3.4); look.set(vp.x, vp.y + 1.25, vp.z); fov = 42; snap = 5; pos = this.clear(look, pos); }
    } else if (this.phase === 'B') {
      const u = Math.pow(clamp(this.bt / this.dur, 0, 1), 1.35), bp = k.from.clone().lerp(k.to, u), d = this.bdir, up = new THREE.Vector3(0, 1, 0), sd = new THREE.Vector3().crossVectors(d, up).normalize();
      this.bullet.visible = true; this.bullet.position.copy(bp); this.bullet.quaternion.setFromUnitVectors(up, d); this.tail.scale.set(1, Math.min(3, k.from.distanceTo(bp)), 1);
      pos.copy(bp).addScaledVector(d, -(0.85 + (1 - u) * 0.55)).addScaledVector(sd, 0.32 * (1 - u) * this.side).addScaledVector(up, 0.12 + (1 - u) * 0.1); look.copy(bp).addScaledVector(d, 2.5).lerp(k.to, u * u); fov = 34 - u * 8; snap = this.bt < 0.3 ? 6 : 40; pos = this.clear(bp, pos);
    } else {
      const since = clamp(this.cs / 2.6, 0, 1), base = Math.atan2(sh.x - vp.x, sh.z - vp.z) + this.side * (0.95 + since * 0.5); const R = 2.7 + since * 1.0;
      pos.set(vp.x + Math.sin(base) * R, vp.y + 1.55 - since * 0.5, vp.z + Math.cos(base) * R); look.set(vp.x, vp.y + 1.2 - since * 0.55, vp.z); fov = 42; snap = 5; pos = this.clear(look, pos);
    }
    const kf = 1 - Math.exp(-rdt * snap); this.cPos.lerp(pos, kf); this.cLook.lerp(look, 1 - Math.exp(-rdt * (snap + 2)));
    cam.position.copy(this.cPos); cam.lookAt(this.cLook); cam.fov += (fov - cam.fov) * Math.min(1, rdt * 7); cam.updateProjectionMatrix();
  }
  applyCamera(dt) { /* the pose is set in play(); nothing else may move the camera meanwhile */ }
  skip() { if (this.state !== 'play') return; this.end(false); }
  end(silent) {
    const g = this.g; if (this.state !== 'play') return;
    this.bullet.visible = false; this.flash.style.opacity = 0; document.body.classList.remove('killcam'); g.kcActive = false; this.fxDt = 0; this.state = 'off';
    for (const [c, v] of this.liveVis) c.root.visible = v;
    for (const s of this.live) this.place(s, s.x, s.y, s.z, s.yaw, s.ap, s.tm);
    if (!silent) g.sfx.killcam('out');
    this.frames = []; const d = this.done; this.done = null; if (d && !silent) d();
  }
}
