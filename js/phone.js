// v2.1 in-game phone: a DOM/CSS handset that slides up from the bottom edge (3D tilt on the way in, parallax while it is open).
// Apps live in phone-apps.js and are plain objects { id, name, icon, tint, mount(root, ph), tick(dt), unmount() }.
import { APPS, APP_CSS } from './phone-apps.js';
import { MAP_BY_ID } from './maps.js';
const mapName = (g) => ((MAP_BY_ID[g.world.mapId] || {}).name || 'LOCAL').toUpperCase();

const CSS = `
#phone { position: fixed; inset: 0; z-index: 70; display: none; pointer-events: none; --pw: 320px; --ph: 640px; --fs: 14px; }
#phone.on { display: block; }
#phone .ph-dim { position: absolute; inset: 0; pointer-events: auto; opacity: 0; transition: opacity .32s ease; background: radial-gradient(120% 90% at 78% 100%, rgba(4,6,9,.74), rgba(4,6,9,.34) 60%, rgba(4,6,9,.18)); }
#phone.open .ph-dim { opacity: 1; }
#phone.photo .ph-dim { opacity: 0; pointer-events: none; }
#phone .ph-stage { position: absolute; right: max(2.2vw, 18px, env(safe-area-inset-right)); bottom: 0; width: var(--pw); height: var(--ph); perspective: 1500px; perspective-origin: 50% 70%; pointer-events: none; }
#phone.land .ph-stage { right: 50%; margin-right: calc(var(--pw) / -2); }
#phone .ph-dev { position: absolute; inset: 0; pointer-events: auto; transform-origin: 50% 100%; transform: translateY(104%) rotateX(38deg) rotateZ(-4deg); opacity: .0; transition: transform .46s cubic-bezier(.2,.9,.25,1.02), opacity .2s ease; will-change: transform; }
#phone.open .ph-dev { transform: translateY(var(--lift, 3.5%)) rotateX(var(--tx, 0deg)) rotateY(var(--ty, 0deg)); opacity: 1; }
#phone.photo .ph-dev { transform: translateY(112%) rotateX(30deg); opacity: 0; pointer-events: none; }
#phone.open .ph-dev.live { transition: transform .12s linear, opacity .2s ease; }
#phone .ph-body { position: absolute; inset: 0; border-radius: var(--rad, 40px); background: linear-gradient(145deg, #4a4e55 0%, #1d1f23 18%, #131416 60%, #2b2d31 100%); padding: calc(var(--pw) * .018);
  box-shadow: 0 30px 70px rgba(0,0,0,.65), 0 0 0 1px rgba(255,255,255,.07) inset, 0 0 0 calc(var(--pw) * .004) #07080a, 0 2px 0 rgba(255,255,255,.18) inset; }
#phone .ph-body::before, #phone .ph-body::after { content: ''; position: absolute; width: calc(var(--pw) * .012); border-radius: 3px; background: linear-gradient(#5d6168, #2a2c30); }
#phone .ph-body::before { left: calc(var(--pw) * -.009); top: 17%; height: 9%; box-shadow: 0 calc(var(--ph) * .12) 0 #3b3e43; }
#phone .ph-body::after { right: calc(var(--pw) * -.009); top: 24%; height: 14%; }
#phone.land .ph-body::before { left: 17%; top: calc(var(--pw) * -.009); width: 9%; height: calc(var(--pw) * .012); box-shadow: calc(var(--pw) * .1) 0 0 #3b3e43; }
#phone.land .ph-body::after { right: auto; left: 30%; top: auto; bottom: calc(var(--pw) * -.009); width: 14%; height: calc(var(--pw) * .012); }
#phone .ph-screen { position: absolute; inset: calc(var(--pw) * .018); border-radius: var(--rin, 34px); overflow: hidden; background: #0b0d10; font-size: var(--fs); color: #eef0f2; font-family: var(--font); font-weight: 600; letter-spacing: .01em; isolation: isolate; }
#phone .ph-gloss { position: absolute; inset: 0; z-index: 30; pointer-events: none; border-radius: inherit; background: linear-gradient(112deg, rgba(255,255,255,.085) 0%, rgba(255,255,255,0) 28%), radial-gradient(90% 60% at 100% 0%, rgba(255,255,255,.05), transparent 60%); mix-blend-mode: screen; }
#phone .ph-status { position: absolute; top: 0; left: 0; right: 0; height: 2.1em; z-index: 20; display: flex; align-items: center; justify-content: space-between; padding: 0 1.5em; font-size: .86em; letter-spacing: .06em; text-shadow: 0 1px 2px rgba(0,0,0,.6); pointer-events: none; }
#phone .ph-status .isl { position: absolute; left: 50%; top: .55em; width: 5.6em; height: 1.35em; margin-left: -2.8em; border-radius: 1em; background: #000; box-shadow: 0 0 0 1px rgba(255,255,255,.05); }
#phone .ph-status .isl::after { content: ''; position: absolute; right: .5em; top: .38em; width: .6em; height: .6em; border-radius: 50%; background: radial-gradient(circle at 35% 35%, #35507a, #0b1018 70%); }
#phone .ph-status .sg { display: inline-flex; align-items: flex-end; gap: 1.5px; height: .9em; margin-right: .5em; vertical-align: -.1em; }
#phone .ph-status .sg i { width: 3px; background: currentColor; border-radius: 1px; } #phone .ph-status .sg i:nth-child(1) { height: 35%; } #phone .ph-status .sg i:nth-child(2) { height: 55%; } #phone .ph-status .sg i:nth-child(3) { height: 78%; } #phone .ph-status .sg i:nth-child(4) { height: 100%; opacity: .35; }
#phone .ph-status .bt { display: inline-block; width: 1.7em; height: .8em; border: 1.5px solid currentColor; border-radius: .25em; position: relative; vertical-align: -.1em; }
#phone .ph-status .bt::before { content: ''; position: absolute; inset: 1.5px; right: 28%; background: currentColor; border-radius: 1px; }
#phone .ph-status .bt::after { content: ''; position: absolute; right: -.28em; top: 22%; width: .18em; height: 50%; background: currentColor; border-radius: 0 1px 1px 0; }
#phone .ph-view { position: absolute; inset: 0; transition: transform .26s cubic-bezier(.2,.8,.2,1), opacity .22s ease; }
#phone .ph-view.out { transform: scale(.94); opacity: 0; pointer-events: none; }
#phone .ph-view.appin { transform: scale(1.06); opacity: 0; }
#phone .ph-home { background: #0b0d10; }
#phone .ph-wall { position: absolute; inset: 0; background-size: cover; background-position: center bottom; }
#phone .ph-wall canvas { width: 100%; height: 100%; display: block; }
#phone .ph-wall::after { content: ''; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(5,7,10,.5) 0%, rgba(5,7,10,0) 32%, rgba(5,7,10,0) 62%, rgba(5,7,10,.55) 100%); }
#phone .ph-hw { position: absolute; inset: 2.1em 0 1.4em; padding: .4em 1.2em 0; display: flex; flex-direction: column; gap: 1.1em; }
#phone.land .ph-hw { flex-direction: row; gap: 1.6em; align-items: stretch; padding: .5em 1.6em 0; }
#phone .ph-clock { text-align: center; padding-top: .3em; }
#phone.land .ph-clock { text-align: left; flex: 0 0 38%; padding-top: .9em; display: flex; flex-direction: column; }
#phone .ph-clock b { display: block; font-family: var(--disp); font-weight: 500; font-size: 4.2em; line-height: .9; letter-spacing: .02em; text-shadow: 0 2px 12px rgba(0,0,0,.55); }
#phone .ph-clock small { display: block; font-size: .8em; letter-spacing: .24em; opacity: .75; margin-top: .45em; text-transform: uppercase; }
#phone .ph-obj { margin-top: .9em; padding: .65em .85em; border-radius: .9em; background: rgba(12,15,19,.55); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); border: 1px solid rgba(255,255,255,.1); text-align: left; font-size: .88em; line-height: 1.25; }
#phone .ph-obj em { font-style: normal; display: block; font-size: .78em; letter-spacing: .22em; color: var(--accent); margin-bottom: .2em; }
#phone .ph-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1em .6em; align-content: start; flex: 1; padding-top: .2em; }
#phone.land .ph-grid { align-content: center; gap: .3em .5em; padding-top: 0; padding-bottom: .4em; }
#phone .ph-ic { background: none; border: 0; color: inherit; font: inherit; padding: 0; display: flex; flex-direction: column; align-items: center; gap: .42em; cursor: pointer; position: relative; -webkit-tap-highlight-color: transparent; }
#phone .ph-ic .tile { width: 3.9em; height: 3.9em; border-radius: 1.08em; display: grid; place-items: center; position: relative; transition: transform .14s ease, filter .14s ease;
  box-shadow: 0 .35em .9em rgba(0,0,0,.45), 0 0 0 1px rgba(255,255,255,.09) inset, 0 1px 0 rgba(255,255,255,.28) inset; }
#phone.land .ph-ic .tile { width: 2.8em; height: 2.8em; border-radius: .8em; } #phone.land .ph-ic { gap: .25em; } #phone.land .ph-status .isl { display: none; } #phone.land .ph-status { padding: 0 2.2em; } #phone.land .ph-hd { padding-left: 1.8em; padding-right: 1.8em; } #phone.land .ph-bd { padding-left: 1.6em; padding-right: 1.6em; }
#phone .ph-ic:hover .tile { filter: brightness(1.12); } #phone .ph-ic:active .tile { transform: scale(.9); }
#phone .ph-ic svg { width: 56%; height: 56%; fill: none; stroke: #fff; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; filter: drop-shadow(0 1px 1px rgba(0,0,0,.35)); }
#phone .ph-ic svg .f { fill: #fff; stroke: none; }
#phone .ph-ic span.nm { font-size: .78em; letter-spacing: .12em; text-transform: uppercase; text-shadow: 0 1px 3px rgba(0,0,0,.9); opacity: .92; }
#phone .ph-ic .badge { position: absolute; top: -.35em; right: calc(50% - 2.5em); min-width: 1.5em; height: 1.5em; padding: 0 .4em; border-radius: 1em; background: #e8443a; color: #fff; font-size: .78em; display: grid; place-items: center; box-shadow: 0 0 0 2px #0b0d10; }
#phone .ph-bar { position: absolute; left: 0; right: 0; bottom: 0; height: 1.9em; z-index: 25; display: grid; place-items: center; cursor: pointer; background: none; border: 0; padding: 0; }
#phone .ph-bar i { width: 34%; max-width: 8em; height: .32em; border-radius: .3em; background: rgba(255,255,255,.78); box-shadow: 0 1px 4px rgba(0,0,0,.5); transition: transform .15s; }
#phone .ph-bar:active i { transform: scaleX(.8); }
#phone .ph-app { background: linear-gradient(180deg, #14181d, #0d1014); display: flex; flex-direction: column; }
#phone .ph-hd { flex: 0 0 auto; padding: 2.4em 1em .6em; display: flex; align-items: center; gap: .6em; background: linear-gradient(180deg, rgba(255,255,255,.04), rgba(255,255,255,0)); border-bottom: 1px solid rgba(255,255,255,.07); }
#phone .ph-hd .bk { width: 2em; height: 2em; border-radius: 50%; border: 0; background: rgba(255,255,255,.08); color: #fff; font-size: 1.1em; display: grid; place-items: center; cursor: pointer; padding: 0; line-height: 1; }
#phone .ph-hd .bk:active { background: rgba(255,255,255,.18); }
#phone .ph-hd h2 { margin: 0; font-family: var(--disp); font-weight: 600; font-size: 1.55em; letter-spacing: .1em; text-transform: uppercase; flex: 1; line-height: 1; }
#phone .ph-hd .ra { font-size: .78em; letter-spacing: .14em; color: var(--accent); text-transform: uppercase; }
#phone .ph-bd { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: .8em .9em 2.4em; -webkit-overflow-scrolling: touch; scrollbar-width: none; position: relative; }
#phone .ph-bd::-webkit-scrollbar { display: none; }
#phone .ph-bd.flush { padding: 0; overflow: hidden; }
#phone .ph-toast { position: absolute; left: 50%; bottom: 3em; transform: translate(-50%, 20px); opacity: 0; transition: .25s; z-index: 26; padding: .55em 1.1em; border-radius: 2em; background: rgba(240,242,245,.94); color: #14171b; font-size: .86em; letter-spacing: .08em; text-transform: uppercase; font-weight: 700; white-space: nowrap; pointer-events: none; box-shadow: 0 6px 18px rgba(0,0,0,.45); }
#phone .ph-toast.on { opacity: 1; transform: translate(-50%, 0); }
/* shared controls */
#phone .row { display: flex; align-items: center; gap: .7em; padding: .72em .8em; border-radius: .9em; background: rgba(255,255,255,.055); margin-bottom: .5em; border: 1px solid rgba(255,255,255,.05); }
#phone .row.click { cursor: pointer; transition: background .12s; } #phone .row.click:hover { background: rgba(255,255,255,.1); } #phone .row.click:active { background: rgba(255,255,255,.15); }
#phone .row .g { flex: 1; min-width: 0; } #phone .row b { display: block; font-size: 1.04em; letter-spacing: .04em; line-height: 1.15; } #phone .row small { display: block; opacity: .62; font-size: .82em; letter-spacing: .05em; line-height: 1.25; margin-top: .1em; }
#phone .row.lock { opacity: .42; cursor: default; }
#phone .sec { font-size: .74em; letter-spacing: .26em; opacity: .55; margin: 1.1em .2em .55em; text-transform: uppercase; } #phone .sec:first-child { margin-top: .2em; }
#phone .pill { border: 0; border-radius: 2em; padding: .5em 1.05em; background: var(--accent); color: #17140a; font: inherit; font-weight: 700; font-size: .88em; letter-spacing: .1em; text-transform: uppercase; cursor: pointer; white-space: nowrap; }
#phone .pill.ghost { background: rgba(255,255,255,.1); color: #fff; } #phone .pill:disabled { opacity: .35; cursor: default; } #phone .pill:active:not(:disabled) { transform: scale(.95); }
#phone .pill.red { background: #d8453a; color: #fff; }
#phone input[type=range] { -webkit-appearance: none; appearance: none; width: 100%; height: 1.6em; background: transparent; margin: 0; cursor: pointer; }
#phone input[type=range]::-webkit-slider-runnable-track { height: .3em; border-radius: .3em; background: linear-gradient(90deg, var(--accent) var(--v, 50%), rgba(255,255,255,.18) var(--v, 50%)); }
#phone input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 1.35em; height: 1.35em; border-radius: 50%; background: #fff; margin-top: -.52em; box-shadow: 0 2px 6px rgba(0,0,0,.5); }
#phone input[type=range]::-moz-range-track { height: .3em; border-radius: .3em; background: rgba(255,255,255,.18); } #phone input[type=range]::-moz-range-progress { height: .3em; border-radius: .3em; background: var(--accent); }
#phone input[type=range]::-moz-range-thumb { width: 1.35em; height: 1.35em; border-radius: 50%; background: #fff; border: 0; }
#phone .tgl { width: 2.9em; height: 1.65em; border-radius: 1em; background: rgba(255,255,255,.2); position: relative; cursor: pointer; flex: 0 0 auto; transition: background .18s; border: 0; padding: 0; }
#phone .tgl::after { content: ''; position: absolute; left: .15em; top: .15em; width: 1.35em; height: 1.35em; border-radius: 50%; background: #fff; transition: transform .18s; box-shadow: 0 1px 4px rgba(0,0,0,.5); } #phone .tgl.on { background: var(--accent); } #phone .tgl.on::after { transform: translateX(1.25em); }
#phone .coins { display: inline-flex; align-items: center; gap: .35em; color: var(--accent2); font-weight: 700; letter-spacing: .06em; } #phone .coins i { width: .95em; height: .95em; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #fff1b3, #e4c45a 55%, #a17f1f); box-shadow: 0 0 0 1px rgba(0,0,0,.4); }
@media (prefers-reduced-motion: reduce) { #phone .ph-dev, #phone .ph-view { transition-duration: .01s !important; } }
`;

export class Phone {
  constructor(g) {
    this.g = g; this.isOpen = false; this.app = null; this.appObj = null; this.hist = []; this.tiltOn = false;
    if (!document.getElementById('phoneCss')) { const s = document.createElement('style'); s.id = 'phoneCss'; s.textContent = CSS + APP_CSS; document.head.appendChild(s); }
    const root = this.el = document.createElement('div'); root.id = 'phone';
    root.innerHTML = `<div class="ph-dim"></div><div class="ph-stage"><div class="ph-dev"><div class="ph-body"><div class="ph-screen">
      <div class="ph-status"><span class="t"></span><i class="isl"></i><span><i class="sg"><i></i><i></i><i></i><i></i></i><span class="bt"></span></span></div>
      <div class="ph-view ph-home"><div class="ph-wall"></div><div class="ph-hw"><div class="ph-clock"><b class="hm">12:00</b><small class="dt"></small><div class="ph-obj"><em>OBJECTIVE</em><span></span></div></div><div class="ph-grid"></div></div></div>
      <div class="ph-view ph-app out"></div>
      <div class="ph-toast"></div>
      <button class="ph-bar" aria-label="Home"><i></i></button><div class="ph-gloss"></div></div></div></div></div>`;
    document.body.appendChild(root);
    this.q = (s) => root.querySelector(s);
    this.dev = this.q('.ph-dev'); this.homeV = this.q('.ph-home'); this.appV = this.q('.ph-app'); this.toastEl = this.q('.ph-toast');
    this.apps = APPS(g, this); this.byId = Object.fromEntries(this.apps.map(a => [a.id, a]));
    this.buildHome();
    this.q('.ph-dim').addEventListener('pointerdown', () => { if (!this.g.photo) this.close(); });
    this.q('.ph-bar').addEventListener('click', () => { if (this.app) this.go(null); else this.close(); });
    // parallax tilt while the cursor moves over the handset
    this.dev.addEventListener('pointermove', (e) => { if (e.pointerType === 'touch' || this.app && this.app.noTilt) return; const r = this.dev.getBoundingClientRect(); const px = (e.clientX - r.left) / r.width - .5, py = (e.clientY - r.top) / r.height - .5;
      this.dev.style.setProperty('--ty', (px * 7).toFixed(2) + 'deg'); this.dev.style.setProperty('--tx', (-py * 5).toFixed(2) + 'deg'); this.dev.classList.add('live'); });
    this.dev.addEventListener('pointerleave', () => { this.dev.style.setProperty('--ty', '0deg'); this.dev.style.setProperty('--tx', '0deg'); });
    addEventListener('resize', () => this.layout());
    this.layout(); this.msgBadge();
  }
  layout() {
    const w = innerWidth, h = innerHeight, land = h < 520 || w / h > 2.2;
    let pw, ph;
    if (land) { ph = Math.min(h * 0.94, 372); pw = Math.min(w * 0.94, ph * 2.05); ph = Math.min(ph, pw / 1.9); }
    else { ph = Math.min(h * 0.9, 700); pw = Math.min(ph * 0.49, w * 0.94); ph = Math.min(ph, pw / 0.49); }
    const e = this.el; e.classList.toggle('land', land);
    e.style.setProperty('--pw', pw.toFixed(1) + 'px'); e.style.setProperty('--ph', ph.toFixed(1) + 'px');
    e.style.setProperty('--fs', (land ? ph * 0.047 : pw * 0.0455).toFixed(2) + 'px'); const rad = land ? ph * 0.085 : pw * 0.125; e.style.setProperty('--rad', rad.toFixed(1) + 'px'); e.style.setProperty('--rin', (rad - pw * 0.012).toFixed(1) + 'px'); this.land = land;
  }
  buildHome() {
    const grid = this.q('.ph-grid'); grid.innerHTML = '';
    for (const a of this.apps) {
      const b = document.createElement('button'); b.className = 'ph-ic'; b.dataset.app = a.id; b.setAttribute('aria-label', a.name);
      b.innerHTML = `<span class="tile" style="background:${a.tint}">${a.icon}</span><span class="nm">${a.name}</span>`;
      b.addEventListener('click', () => this.go(a.id)); grid.appendChild(b);
    }
  }
  msgBadge() { const n = this.byId.messages && this.byId.messages.unread ? this.byId.messages.unread() : 0; const b = this.q('[data-app=messages]'); if (!b) return; let bd = b.querySelector('.badge'); if (n > 0) { if (!bd) { bd = document.createElement('span'); bd.className = 'badge'; b.appendChild(bd); } bd.textContent = n; } else if (bd) bd.remove(); }
  toast(t) { const e = this.toastEl; e.textContent = t; e.classList.add('on'); clearTimeout(this.toastT); this.toastT = setTimeout(() => e.classList.remove('on'), 1900); }
  // ---- open / close ----
  open(appId) {
    const g = this.g; if (this.isOpen) { if (appId) this.go(appId); return; }
    if (g.state !== 'playing' || g.mpPaused || (g.mp && g.mp.chatOpen) || g.player.dead || (g.mp && g.mp.active && g.mp.mode !== 'coop')) { if (g.hud && g.state === 'playing') g.hud.toast('PHONE UNAVAILABLE'); return; }
    this.isOpen = true; g.phoneOpen = true; g.input.keys = {}; g.input.fire = g.input.aim = false; if (g.touch) g.touch.reset();
    if (document.pointerLockElement) document.exitPointerLock();
    g.timeScale = 0.12; this.refreshHome();
    this.el.classList.add('on'); void this.el.offsetWidth; this.el.classList.add('open');
    if (g.sfx.phone) g.sfx.phone('open'); this.go(appId || null, true);
    document.body.classList.add('phoneopen');
  }
  close(silent) {
    if (!this.isOpen) return; const g = this.g;
    if (this.appObj && this.appObj.unmount) this.appObj.unmount(); this.appObj = null; this.app = null;
    if (g.photo) this.endPhoto();
    this.isOpen = false; g.phoneOpen = false; g.timeScale = 1; this.el.classList.remove('open', 'photo'); document.body.classList.remove('phoneopen');
    if (!silent && g.sfx.phone) g.sfx.phone('close');
    clearTimeout(this.offT); this.offT = setTimeout(() => { if (!this.isOpen) this.el.classList.remove('on'); }, 480);
    if (g.state === 'playing' && !g.testMode && !g.mobile) { g.hadLock = false; try { g.lock(); } catch (e) {} }
    if (g.touch) g.touch.reset();
  }
  toggle() { this.isOpen ? this.close() : this.open(); }
  go(id, instant) {
    if (this.appObj && this.appObj.unmount) this.appObj.unmount();
    this.appObj = null; this.app = null;
    if (id == null) { this.homeV.classList.remove('out'); this.appV.classList.add('out'); this.appV.innerHTML = ''; this.refreshHome(); return; }
    const a = this.byId[id]; if (!a) return; this.app = a; this.appObj = a; this.hist = [];
    this.appV.className = 'ph-view ph-app appin'; this.appV.innerHTML = `<div class="ph-hd"><button class="bk" aria-label="Back">&#x2039;</button><h2>${a.title || a.name}</h2><span class="ra"></span></div><div class="ph-bd${a.flush ? ' flush' : ''}"></div>`;
    this.appV.querySelector('.bk').addEventListener('click', () => { if (a.back && a.back()) return; this.go(null); });
    this.body = this.appV.querySelector('.ph-bd'); this.right = this.appV.querySelector('.ra');
    a.mount(this.body, this);
    requestAnimationFrame(() => { this.appV.classList.remove('appin', 'out'); this.homeV.classList.add('out'); });
    if (this.g.sfx.phone) this.g.sfx.phone('tap');
  }
  // ---- home screen content ----
  refreshHome() {
    const g = this.g, T = g.tod ? g.tod.clockText() : '12:00', C = g.campaign && g.campaign.cur;
    this.q('.hm').textContent = T; this.q('.t').textContent = T; this.q('.dt').textContent = mapName(g) + ' \u00b7 ' + (g.tod ? g.tod.label() : '');
    const o = this.q('.ph-obj span'); let txt = 'Free play. Open Missions to start a job.';
    if (C && g.campaign.objLine) txt = g.campaign.objLine(); else if (g.waypoint) txt = 'Waypoint set \u00b7 ' + Math.round(Math.hypot(g.waypoint.x - g.player.pos.x, g.waypoint.z - g.player.pos.z)) + ' m';
    o.textContent = txt;
    if (this.wallFor !== g.world.mapId) this.paintWall();
    this.msgBadge();
  }
  paintWall() {
    const g = this.g, host = this.q('.ph-wall'); this.wallFor = g.world.mapId; host.innerHTML = '';
    const c = document.createElement('canvas'); c.width = 360; c.height = 720; host.appendChild(c); const x = c.getContext('2d');
    const id = g.world.geo || g.world.mapId || 'city'; const nightWall = g.world.mapId === 'night';
    const pal = id === 'desert' ? ['#2b1a2e', '#a34a3a', '#f0a45a', '#d9a066'] : id === 'base' ? ['#0e1a22', '#2c4a58', '#8fb2b8', '#3c4a3e'] : ['#0b1424', '#27405f', '#d98a52', '#1b2431'];
    const sky = x.createLinearGradient(0, 0, 0, 720); sky.addColorStop(0, pal[0]); sky.addColorStop(.55, pal[1]); sky.addColorStop(.82, pal[2]); sky.addColorStop(1, pal[2]); x.fillStyle = sky; x.fillRect(0, 0, 360, 720);
    x.fillStyle = 'rgba(255,230,190,.9)'; x.beginPath(); x.arc(250, 470, 34, 0, 7); x.fill(); x.fillStyle = 'rgba(255,220,170,.18)'; x.beginPath(); x.arc(250, 470, 90, 0, 7); x.fill();
    let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const layer = (base, hmin, hmax, wmin, wmax, col, win) => { x.fillStyle = col; let px = -10; while (px < 370) { const w = wmin + R() * (wmax - wmin), h = hmin + R() * (hmax - hmin);
        if (id === 'desert') { x.beginPath(); x.moveTo(px, base); x.quadraticCurveTo(px + w / 2, base - h, px + w, base); x.fill(); } else { x.fillRect(px, base - h, w, h + 4);
          if (win) { x.fillStyle = 'rgba(255,214,140,.55)'; for (let wy = base - h + 8; wy < base - 6; wy += 9) for (let wx = px + 4; wx < px + w - 5; wx += 7) if (R() < .22) x.fillRect(wx, wy, 3, 4); x.fillStyle = col; } } px += w - (id === 'desert' ? 30 : 0); } };
    layer(560, 50, 150, 30, 60, pal[3] + 'cc', false); layer(610, 40, 110, 28, 64, '#0d1219', true); x.fillStyle = '#0d1219'; x.fillRect(0, 606, 360, 114); layer(720, 30, 70, 40, 80, '#07090c', false); const gd = x.createLinearGradient(0, 640, 0, 720); gd.addColorStop(0, 'rgba(7,9,12,0)'); gd.addColorStop(1, 'rgba(7,9,12,.95)'); x.fillStyle = gd; x.fillRect(0, 640, 360, 80);
  }
  // ---- per-frame ----
  update(dt) {
    if (!this.isOpen) return;
    if (this.appObj && this.appObj.tick) { try { this.appObj.tick(dt); } catch (e) { if (!this.tickErr) { this.tickErr = 1; console.warn('phone app tick', e); } } } // v2.2.1: an app error must never stop the game loop (the world froze behind the phone)
    this.clockT = (this.clockT || 0) - dt; if (this.clockT <= 0) { this.clockT = 0.5; const T = this.g.tod ? this.g.tod.clockText() : '12:00'; this.q('.t').textContent = T; if (!this.app) this.q('.hm').textContent = T; }
  }
  // ---- photo mode hooks (camera app) ----
  beginPhoto() { this.g.photo = true; this.el.classList.add('photo'); this.g.timeScale = 0; }
  endPhoto() { this.g.photo = false; this.el.classList.remove('photo'); this.g.timeScale = this.isOpen ? 0.12 : 1; document.body.classList.remove('photomode'); }
}
