// v2.1 special missions: hostage rescue (tied civilians in a guarded building: hold E next to one to cut the ties, they then
// follow you out; ANY civilian killed fails the job) and timed bomb defusal (beeping device with a countdown: hold E next to
// it to defuse; time out = it blows). Both plug into Campaign as objective types 'hostage' and 'defuse'.
import * as THREE from 'three';
import { resolveCircle, groundHeight } from './physics.js';
import { GAIT_SPEED } from './character.js';
import { angDiff, fwdVec } from './player.js';

const LOOKS = [{ rig: 'rb_civ4', palette: { body: 0xe9e6dc } }, { rig: 'rb_civ11', palette: { body: 0xc8d8e8 } }, { rig: 'rb_civ18', palette: { body: 0xe8c8b0 } }, { rig: 'rb_civ5', palette: { body: 0xd8e8d0 } }];
const FREE_T = 1.6, DEFUSE_T = 5;
const mmss = (s) => { s = Math.max(0, Math.ceil(s)); return `${(s / 60) | 0}:${String(s % 60).padStart(2, '0')}`; };

class Hostage {
  constructor(ops, pos, i) {
    const g = ops.g; this.ops = ops; this.g = g; this.i = i; this.pos = pos.clone(); this.hp = 60; this.dead = false; this.deadT = 0; this.state = 'bound'; this.stun = 0; this.path = null; this.pathT = 0; this.radius = 0.36; this.lastPhase = 0;
    this.c = g.factory.create({ look: LOOKS[i % LOOKS.length] }); this.c.gun.visible = false; this.c.mag && (this.c.mag.visible = false);
    this.c.yaw = Math.random() * 6.28; this.c.root.position.copy(this.pos); g.scene.add(this.c.root); this.c.play('idle crouching', { fade: 0 });
  }
  head() { return this.pos.clone().setY(this.pos.y + (this.state === 'bound' ? 1.0 : 1.55)); }
  free() { this.state = 'follow'; this.c.play('idle', { fade: 0.3 }); }
  damage(amount, dir, head) {
    if (this.dead) return; this.hp -= amount; this.c.kick && this.c.kick(0.5); if (this.hp > 0) return;
    this.dead = true; this.c.play(head ? 'death from front headshot' : 'death from the front', { fade: 0.12, once: true }); this.ops.onHostageDead(this);
  }
  update(dt) {
    const g = this.g, p = g.player;
    if (this.dead) { this.deadT += dt; if (this.deadT > 8) this.c.root.position.y -= dt * 0.45; this.c.update(dt); return; }
    let anim = this.state === 'bound' ? 'idle crouching' : 'idle', speed = 0;
    if (this.state === 'bound') { const to = p.pos.clone().sub(this.pos); if (to.lengthSq() < 36) this.c.yaw += angDiff(Math.atan2(-to.x, -to.z), this.c.yaw) * Math.min(1, dt * 2); }
    else if (this.stun > 0) this.stun -= dt;
    else {
      const d = Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
      if (d > 3.2) {
        this.pathT -= dt; if (!this.path || this.pathT <= 0) { this.path = g.world.nav.findPath(this.pos, p.pos); this.pathT = 0.7; }
        speed = d > 7 ? 4.4 : GAIT_SPEED.walk * 1.15; anim = d > 7 ? 'run forward' : 'walk forward';
        if (this.path && this.path.length) { const t = this.path[0], v = new THREE.Vector3(t.x - this.pos.x, 0, t.z - this.pos.z), L = v.length(); if (L < 0.45) this.path.shift(); else { v.divideScalar(L); this.c.yaw += angDiff(Math.atan2(-v.x, -v.z), this.c.yaw) * Math.min(1, dt * 8); this.pos.addScaledVector(fwdVec(this.c.yaw), speed * dt); } }
      } else { const to = p.pos.clone().sub(this.pos); this.c.yaw += angDiff(Math.atan2(-to.x, -to.z), this.c.yaw) * Math.min(1, dt * 3); }
    }
    resolveCircle(g.world.boxes, this.pos, this.radius, 1.8); this.pos.y = groundHeight(g.world.boxes, this.pos, this.radius, 0.45);
    this.c.play(anim, { fade: 0.25, timeScale: speed > 0 ? speed / (anim === 'run forward' ? GAIT_SPEED.run : GAIT_SPEED.walk) : 1, sync: /^(walk|run)/.test(this.c.currentName) && /^(walk|run)/.test(anim) });
    this.c.root.position.copy(this.pos); this.c.update(dt);
  }
}

class Bomb {
  constructor(ops, pos, i) {
    this.ops = ops; this.i = i; this.pos = pos.clone(); this.defused = false; this.prog = 0; this.lastTick = 0; this.last = 0; this.blown = false;
    const grp = this.o = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: 0x6a7060, roughness: 0.6, metalness: 0.35 }), putty = new THREE.MeshStandardMaterial({ color: 0xcdbb8f, roughness: 0.9 });
    this.led = new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff2010, emissiveIntensity: 0 });
    const cv = this.cv = document.createElement('canvas'); cv.width = 128; cv.height = 48; this.tex = new THREE.CanvasTexture(cv); this.tex.colorSpace = THREE.SRGBColorSpace;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.34, 0.5), steel); body.position.y = 0.17;
    for (let k = -1; k <= 1; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.09, 0.4), putty); b.position.set(k * 0.24, 0.385, -0.02); grp.add(b); }
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.135), new THREE.MeshBasicMaterial({ map: this.tex })); scr.rotation.x = -Math.PI / 2 + 0.35; scr.position.set(0, 0.36, 0.2);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), this.led); led.position.set(0.3, 0.37, 0.2);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.5, 5), steel); ant.position.set(-0.32, 0.6, 0.15);
    grp.add(body, scr, led, ant); grp.scale.setScalar(1.45); grp.position.copy(this.pos); grp.traverse(m => { if (m.isMesh) m.castShadow = false; }); ops.g.scene.add(grp); this.draw('--:--');
  }
  draw(t, ok) { const x = this.cv.getContext('2d'); x.fillStyle = '#080a08'; x.fillRect(0, 0, 128, 48); x.fillStyle = ok ? '#4cff7a' : '#ff3a22'; x.font = 'bold 34px monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, 64, 26); this.tex.needsUpdate = true; this.txt = t; }
  dispose() { this.ops.g.scene.remove(this.o); this.o.traverse(m => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); }); this.tex.dispose(); }
}

export class Ops {
  constructor(g) {
    this.g = g; g.hostages = []; this.bombs = []; this.mode = null; this.timeLeft = 0; this.total = 0; this.freed = 0; this.held = 0; this.target = null; this.failed = false;
    const css = document.createElement('style'); css.textContent = `
#actHint{position:fixed;left:50%;top:60%;transform:translateX(-50%);z-index:31;display:none;pointer-events:none;text-align:center;font:700 13px/1 var(--font,sans-serif);letter-spacing:.12em;color:#fff;text-shadow:0 1px 6px #000}
#actHint .t{display:inline-block;background:rgba(10,14,20,.6);border:1px solid rgba(255,255,255,.22);padding:8px 14px;border-radius:3px;white-space:nowrap}#actHint kbd{font:inherit;background:#f2cf3d;color:#111;padding:2px 6px;border-radius:2px;margin-right:6px}
#actHint .bar{width:190px;height:5px;margin:8px auto 0;background:rgba(255,255,255,.2);border-radius:3px;overflow:hidden}#actHint .bar i{display:block;height:100%;width:0;background:#f2cf3d}
#bombTimer{position:fixed;left:50%;top:104px;transform:translateX(-50%);z-index:29;display:none;pointer-events:none;font:700 34px/1 var(--font,sans-serif);letter-spacing:.12em;color:#ff4a3a;text-shadow:0 0 14px rgba(255,40,20,.55),0 2px 4px #000;background:rgba(0,0,0,.45);padding:6px 16px;border:1px solid rgba(255,70,50,.5);border-radius:3px}
#bombTimer small{display:block;font-size:10px;letter-spacing:.2em;color:#e8d8d4;text-align:center;margin-bottom:3px;font-weight:600}#bombTimer.low{animation:bombfl .5s infinite}@keyframes bombfl{50%{background:rgba(120,0,0,.6)}}
body.photomode #bombTimer,body.photomode #actHint{display:none!important}body.mobile .bombbtn.ctx2:not(.on){display:none}body.editing .bombbtn.ctx2{display:flex!important}#tAct{width:calc(58px*var(--ts,1));height:calc(58px*var(--ts,1))}#tAct b{font-size:9px}`;
    document.head.appendChild(css);
    const mk = (id, html) => { const e = document.createElement('div'); e.id = id; e.innerHTML = html || ''; document.body.appendChild(e); return e; };
    this.elAct = mk('actHint', '<div class="t"></div><div class="bar"><i></i></div>'); this.elT = mk('bombTimer', '<small>DEVICE ARMED</small><span></span>'); this.elTxt = this.elAct.firstChild; this.elBar = this.elAct.querySelector('i');
  }
  get auth() { const mp = this.g.mp; return !mp || !mp.active; }
  clear() {
    const g = this.g; for (const h of g.hostages) { g.scene.remove(h.c.root); h.c.dispose && h.c.dispose(g.scene); } g.hostages.length = 0; for (const b of this.bombs) b.dispose(); this.bombs.length = 0;
    this.mode = null; this.freed = 0; this.held = 0; this.target = null; this.failed = false; this.elAct.style.display = 'none'; this.elT.style.display = 'none'; const t = document.getElementById('tAct'); if (t) t.classList.remove('on');
  }
  snap(x, z) { const nav = this.g.world.nav, V = THREE.Vector3; const [i, j] = nav.toCell(x, z), c = nav.nearestFree(i, j); if (!c || (c[0] === i && c[1] === j)) return new V(x, 0, z); return nav.toWorld(c[0], c[1]); }
  // ---------------------------------------------------------------- hostage rescue
  startHostage(o) {
    const g = this.g, P = g.world.points; this.clear(); this.mode = 'hostage'; this.need = o.n;
    (P.hostages || []).slice(0, o.n).forEach(([x, z], i) => { const h = new Hostage(this, this.snap(x, z), i); g.hostages.push(h); });
    for (const [x, z] of (P.hostageGuards || [])) { const e = g.spawnEnemy(this.snap(x, z)); e.state = 'patrol'; e.alerted = false; e.path = null; e.idleT = 4 + Math.random() * 6; }
  }
  onHostageDead(h) {
    const g = this.g, C = g.campaign; if (this.failed || !C || !C.cur || C.done) return; this.failed = true;
    g.hud.banner('CIVILIAN DOWN', 'MISSION FAILED', 3); g.sfx.announce && g.sfx.announce('Civilian down.'); g.notifyMsg && g.notifyMsg('DISPATCH', 'A civilian was killed. The job is a failure.', true);
    C.finish(false); g.gameOverT = Math.max(g.gameOverT, 2.2);
  }
  // ---------------------------------------------------------------- bomb defusal
  startDefuse(o) {
    const g = this.g, P = g.world.points; this.clear(); this.mode = 'defuse'; this.total = this.timeLeft = o.secs;
    (P.bombs || []).slice(0, o.n || 1).forEach(([x, z], i) => { const b = new Bomb(this, this.snap(x, z), i); b.pos.y = groundHeight(g.world.boxes, b.pos, 0.3, 0.5); b.o.position.copy(b.pos); this.bombs.push(b); });
    for (const [x, z] of (P.bombGuards || [])) { const e = g.spawnEnemy(this.snap(x, z)); e.state = 'patrol'; e.alerted = false; e.path = null; e.idleT = 3 + Math.random() * 6; }
  }
  detonate() {
    const g = this.g, C = g.campaign; if (this.failed) return; this.failed = true;
    for (const b of this.bombs) if (!b.defused) { b.blown = true; g.destruct.explode(b.pos.clone().setY(b.pos.y + 0.4), { R: 14, dmg: 300, by: 'bomb', kind: 'c4' }); b.led.emissiveIntensity = 0; }
    g.hud.banner('DEVICE DETONATED', 'MISSION FAILED', 3); if (C && C.cur && !C.done) { C.finish(false); g.gameOverT = Math.max(g.gameOverT, 2.2); }
  }
  // ---------------------------------------------------------------- progress queries (used by Campaign)
  freedCount() { return g_(this).hostages.filter(h => h.state === 'follow' && !h.dead).length; }
  allDefused() { return this.bombs.length > 0 && this.bombs.every(b => b.defused); }
  nextPoint() {
    const p = this.g.player.pos; let best = null, bd = 1e9;
    if (this.mode === 'hostage') for (const h of this.g.hostages) { if (h.dead || h.state !== 'bound') continue; const d = h.pos.distanceTo(p); if (d < bd) { bd = d; best = h.pos; } }
    if (this.mode === 'defuse') for (const b of this.bombs) { if (b.defused) continue; const d = b.pos.distanceTo(p); if (d < bd) { bd = d; best = b.pos; } }
    return best;
  }
  progText() { return this.mode === 'hostage' ? `${this.freedCount()} / ${this.need}` : this.mode === 'defuse' ? `${mmss(this.timeLeft)} · ${this.bombs.filter(b => !b.defused).length} LEFT` : ''; }
  // ---------------------------------------------------------------- per frame
  update(dt, inp) {
    const g = this.g, p = g.player, C = g.campaign; if (!this.mode && !g.hostages.length) { if (this.elAct.style.display !== 'none') this.elAct.style.display = 'none'; return; }
    for (const h of g.hostages) h.update(dt);
    const live = this.mode && C && C.cur && !C.done && g.state === 'playing' && !p.dead;
    // bombs: countdown, beeps, led, display
    if (this.mode === 'defuse') {
      if (live && !this.allDefused()) { this.timeLeft = Math.max(0, this.timeLeft - dt); if (this.timeLeft <= 0) this.detonate(); }
      const urgent = this.timeLeft < 20, per = Math.max(0.11, Math.min(1.0, this.timeLeft / 60 + 0.1)), t = performance.now() / 1000;
      for (const b of this.bombs) {
        if (b.blown) continue;
        if (!b.defused && live && t - b.last > (urgent ? per * 0.75 : per)) { b.last = t; g.sfx.beep(b.pos, urgent); b.led.emissiveIntensity = 5; } else if (t - b.last > 0.08) b.led.emissiveIntensity = b.defused ? 1.2 : 0;
        const txt = b.defused ? 'SAFE' : mmss(this.timeLeft); if (b.txt !== txt) b.draw(txt, b.defused); if (b.defused) b.led.emissive.setHex(0x20ff60);
      }
      const show = live && !this.allDefused(); this.elT.style.display = show ? 'block' : 'none'; if (show) { const s = mmss(this.timeLeft); const sp = this.elT.lastChild; if (sp.textContent !== s) sp.textContent = s; this.elT.classList.toggle('low', this.timeLeft < 20); }
    } else if (this.elT.style.display !== 'none') this.elT.style.display = 'none';
    // hold-to-act (E / touch ACT)
    let tgt = null, label = '', need = 0;
    if (live && !p.vehicle && !p.vehTrans) {
      for (const h of g.hostages) if (!h.dead && h.state === 'bound' && h.pos.distanceTo(p.pos) < 2.3) { tgt = h; label = 'CUT THE ZIP-TIES'; need = FREE_T; break; }
      if (!tgt) for (const b of this.bombs) if (!b.defused && !b.blown && b.pos.distanceTo(p.pos) < 2.1) { tgt = b; label = 'DEFUSE THE DEVICE'; need = DEFUSE_T; break; }
    }
    const holding = !!(inp.keys && inp.keys.KeyE) || !!inp.useHeld;
    if (tgt !== this.target) { this.held = 0; this.target = tgt; }
    if (tgt) {
      if (holding) { this.held += dt; if (tgt instanceof Bomb && Math.floor(this.held * 2) !== Math.floor((this.held - dt) * 2)) g.sfx.ui && g.sfx.ui('hover'); } else this.held = Math.max(0, this.held - dt * 1.5);
      if (this.held >= need) {
        this.held = 0;
        if (tgt instanceof Bomb) { tgt.defused = true; g.hud.toast && g.hud.toast(`DEVICE DEFUSED${this.bombs.length > 1 ? ' · ' + this.bombs.filter(b => b.defused).length + '/' + this.bombs.length : ''}`); g.sfx.ui && g.sfx.ui('select'); }
        else { tgt.free(); g.hud.toast && g.hud.toast(`HOSTAGE FREED · ${this.freedCount()}/${this.need}`); g.sfx.ui && g.sfx.ui('select'); g.sfx.radio && g.sfx.radio('chat', 0.35); }
      }
    }
    const mobile = document.body.classList.contains('mobile'), shown = !!tgt && this.target === tgt;
    if (shown) { const t = `<kbd>${mobile ? 'HOLD' : 'HOLD E'}</kbd>${label}`; if (this.elTxt._t !== t) { this.elTxt._t = t; this.elTxt.innerHTML = t; } this.elBar.style.width = Math.min(100, this.held / need * 100) + '%'; }
    if ((this.elAct.style.display !== 'none') !== shown) this.elAct.style.display = shown ? 'block' : 'none';
    const tb = document.getElementById('tAct'); if (tb) { tb.classList.toggle('on', shown); const b = tb.querySelector('b'); if (b && shown && b.textContent !== (tgt instanceof Bomb ? 'DEFUSE' : 'RESCUE')) b.textContent = tgt instanceof Bomb ? 'DEFUSE' : 'RESCUE'; tb.classList.toggle('down', shown && holding); }
  }
}
function g_(o) { return o.g; }
