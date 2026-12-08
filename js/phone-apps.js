// v2.1 phone apps. Each app: { id, name, title?, icon (svg), tint (css background), mount(root, phone), tick?(dt), unmount?(), back?() }
import * as THREE from 'three';
import { MISSIONS, MISSION_BY_ID, camp, unlocked, objText } from './campaign.js';
import { MAP_BY_ID } from './maps.js';
import { prog, save, fmt, PRICES, buy, owns, rankOK, rankReq, rankName, levelOf, MEDKIT_MAX } from './prog.js';
import { WEAPON_BY_ID, PRIMARIES, SECONDARIES } from './weapons.js';
import { OPERATORS } from './character.js';
import { STATIONS } from './radio.js';
import { WEATHERS } from './tod.js';
import { PHOTO_CSS, FILTERS } from './photo.js';
import { ATTACH_STORE } from './attach.js';

const svg = (inner) => `<svg viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
const ICON = {
  map: svg('<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.3"/>'),
  missions: svg('<path d="M6 21V4"/><path d="M6 5h11.5l-2.4 3.6 2.4 3.6H6"/>'),
  contacts: svg('<circle cx="12" cy="8.5" r="3.6"/><path d="M5 20c.6-3.6 3.4-5.6 7-5.6s6.4 2 7 5.6"/>'),
  camera: svg('<path d="M4 8.5h3.2l1.6-2.3h6.4l1.6 2.3H20V19H4Z"/><circle cx="12" cy="13.4" r="3.3"/>'),
  radio: svg('<rect x="3.5" y="8.5" width="17" height="11" rx="2.4"/><path d="M7 8.5 17.5 4"/><circle cx="16" cy="14" r="2.4"/><path d="M7 12.2h3M7 15.8h3"/>'),
  store: svg('<path d="M5.5 8.5h13l-1 11h-11Z"/><path d="M9 8.5V7a3 3 0 0 1 6 0v1.5"/>'),
  messages: svg('<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 3.5V16h0A2.5 2.5 0 0 1 4 13.5Z"/><path d="M8.5 9h7M8.5 12h4.5"/>'),
  settings: svg('<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2.3M12 18.2v2.3M3.5 12h2.3M18.2 12h2.3M6 6l1.6 1.6M16.4 16.4 18 18M18 6l-1.6 1.6M7.6 16.4 6 18"/>'),
  time: svg('<circle cx="9" cy="9" r="3.2"/><path d="M9 3v1.6M3 9h1.6M4.8 4.8l1.1 1.1M13.2 4.8l-1.1 1.1"/><path d="M8 20h9.5a3.2 3.2 0 0 0 .3-6.4 4.7 4.7 0 0 0-8.8 1A2.8 2.8 0 0 0 8 20Z"/>'),
};
const el = (h) => { const d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstElementChild; };
const rv = (i) => i.style.setProperty('--v', ((i.value - i.min) / (i.max - i.min) * 100).toFixed(1) + '%');
const dist = (g, p) => Math.round(Math.hypot(p.x - g.player.pos.x, p.z - g.player.pos.z));
const KEY = 'swat-phone';
const store = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
const putStore = (o) => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} };

export const APP_CSS = PHOTO_CSS + `
#phone .mp { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; cursor: grab; }
#phone .mp-tools { position: absolute; right: .7em; top: 4.9em; display: flex; flex-direction: column; gap: .45em; z-index: 3; }
#phone .mp-tools button { width: 2.5em; height: 2.5em; border-radius: .8em; border: 0; background: rgba(14,17,21,.82); color: #fff; font-size: 1em; font-weight: 700; display: grid; place-items: center; cursor: pointer; backdrop-filter: blur(6px); box-shadow: 0 2px 8px rgba(0,0,0,.4); padding: 0; }
#phone .mp-tools button:active { background: #2a2f36; } #phone .mp-tools svg { width: 60%; height: 60%; fill: none; stroke: #fff; stroke-width: 1.8; stroke-linecap: round; }
#phone .mp-card { position: absolute; left: .7em; right: .7em; bottom: 2.2em; z-index: 3; padding: .7em .85em; border-radius: 1em; background: rgba(14,17,21,.86); backdrop-filter: blur(10px); display: flex; align-items: center; gap: .7em; box-shadow: 0 6px 20px rgba(0,0,0,.45); border: 1px solid rgba(255,255,255,.08); }
#phone .mp-card .g { flex: 1; min-width: 0; } #phone .mp-card b { display: block; font-size: 1.05em; letter-spacing: .05em; } #phone .mp-card small { opacity: .62; letter-spacing: .06em; font-size: .82em; }
#phone .stars { color: var(--accent); letter-spacing: .12em; font-size: .92em; } #phone .stars i { color: rgba(255,255,255,.2); font-style: normal; }
#phone .mrow .no { width: 2.1em; height: 2.1em; border-radius: .6em; background: rgba(255,255,255,.1); display: grid; place-items: center; font-family: var(--disp); font-size: 1.2em; flex: 0 0 auto; }
#phone .mdet h3 { margin: .2em 0 .1em; font-family: var(--disp); font-size: 1.7em; letter-spacing: .06em; font-weight: 600; } #phone .mdet p { margin: .3em 0 .6em; line-height: 1.35; opacity: .86; font-size: .98em; }
#phone .mdet ol { margin: 0 0 .7em; padding-left: 1.3em; line-height: 1.5; opacity: .9; } #phone .mdet .tg { display: flex; gap: .5em; margin: .2em 0 .8em; flex-wrap: wrap; } #phone .mdet .tg span { padding: .25em .7em; border-radius: 2em; background: rgba(255,255,255,.09); font-size: .8em; letter-spacing: .12em; }
#phone .av { width: 3em; height: 3em; border-radius: 50%; display: grid; place-items: center; font-family: var(--disp); font-size: 1.25em; flex: 0 0 auto; color: #fff; box-shadow: 0 0 0 2px rgba(255,255,255,.12) inset; }
#phone .call { position: absolute; inset: 0; z-index: 8; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .5em; background: radial-gradient(120% 90% at 50% 20%, #26303c, #0a0c10); text-align: center; animation: phin .25s ease; }
@keyframes phin { from { opacity: 0; transform: scale(1.04); } }
#phone .call .av { width: 5.2em; height: 5.2em; font-size: 2em; position: relative; } #phone .call .av::after { content: ''; position: absolute; inset: -.35em; border-radius: 50%; border: 2px solid rgba(255,255,255,.28); animation: ring 1.3s ease-out infinite; } @keyframes ring { from { transform: scale(.85); opacity: 1; } to { transform: scale(1.35); opacity: 0; } }
#phone .call b { font-family: var(--disp); font-size: 1.9em; letter-spacing: .1em; font-weight: 600; } #phone .call small { letter-spacing: .24em; opacity: .65; text-transform: uppercase; } #phone .call p { max-width: 80%; margin: .3em 0; line-height: 1.3; opacity: .85; min-height: 2.6em; }
#phone .call .hang { margin-top: .8em; width: 3.4em; height: 3.4em; border-radius: 50%; border: 0; background: #d8453a; color: #fff; cursor: pointer; display: grid; place-items: center; } #phone .call .hang svg { width: 55%; height: 55%; stroke: #fff; fill: none; stroke-width: 2; stroke-linecap: round; transform: rotate(135deg); }
#phone .msg { max-width: 86%; padding: .6em .8em; border-radius: 1em 1em 1em .25em; background: #232a33; margin-bottom: .45em; line-height: 1.32; font-size: .96em; position: relative; animation: phin .3s ease; } #phone .msg em { display: block; font-style: normal; font-size: .72em; letter-spacing: .18em; opacity: .55; margin-top: .3em; text-transform: uppercase; }
#phone .msg.me { margin-left: auto; background: var(--accent); color: #17140a; border-radius: 1em 1em .25em 1em; } #phone .thr .dot { width: .7em; height: .7em; border-radius: 50%; background: #4aa3ff; flex: 0 0 auto; }
#phone .st .g { flex: 1; min-width: 0; } #phone .st .g b { display: block; letter-spacing: .04em; } #phone .st .g small { display: block; opacity: .62; font-size: .8em; letter-spacing: .05em; margin-top: .1em; }
#phone .st { display: flex; align-items: center; gap: .7em; padding: .7em .8em; border-radius: .9em; background: rgba(255,255,255,.055); margin-bottom: .5em; } #phone .st .th { width: 4.6em; height: 3em; border-radius: .6em; background: #1b2026 center/contain no-repeat; flex: 0 0 auto; display: grid; place-items: center; font-size: .8em; letter-spacing: .1em; opacity: .9; }
#phone .vol { display: flex; align-items: center; gap: .6em; padding: .4em .2em; } #phone .vol svg { width: 1.3em; height: 1.3em; stroke: #fff; fill: none; stroke-width: 1.8; flex: 0 0 auto; opacity: .8; }
#phone .rad-card { border-radius: 1.1em; padding: 1em; margin-bottom: .8em; background: linear-gradient(135deg, var(--c1, #333), #0e1114); position: relative; overflow: hidden; border: 1px solid rgba(255,255,255,.08); }
#phone .rad-card b { font-family: var(--disp); font-size: 1.9em; letter-spacing: .08em; font-weight: 600; display: block; line-height: 1; } #phone .rad-card small { opacity: .75; letter-spacing: .12em; text-transform: uppercase; }
#phone .eq { display: flex; align-items: flex-end; gap: 3px; height: 2.4em; margin-top: .8em; } #phone .eq i { width: 5px; background: rgba(255,255,255,.9); border-radius: 2px; height: 20%; transition: height .09s; }
#phone .tod-sky { height: 6.4em; border-radius: 1em; margin-bottom: .8em; position: relative; overflow: hidden; border: 1px solid rgba(255,255,255,.1); } #phone .tod-sky canvas { width: 100%; height: 100%; display: block; }
#phone .chips { display: flex; flex-wrap: wrap; gap: .4em; margin-bottom: .8em; } #phone .chip { border: 1px solid rgba(255,255,255,.14); background: rgba(255,255,255,.05); color: #fff; font: inherit; font-size: .86em; letter-spacing: .1em; padding: .45em .9em; border-radius: 2em; cursor: pointer; text-transform: uppercase; } #phone .chip.on { background: var(--accent); color: #17140a; border-color: transparent; font-weight: 700; } #phone .chip.off { opacity: .4; cursor: default; } #phone .chip small { font-size: .7em; opacity: .8; margin-left: .35em; }
#phone .sbuy { border: 0; border-radius: 2em; padding: .45em .9em; background: var(--accent); color: #17140a; font: inherit; font-weight: 700; font-size: .86em; letter-spacing: .06em; display: inline-flex; align-items: center; gap: .35em; cursor: pointer; white-space: nowrap; } #phone .sbuy:disabled { background: rgba(255,255,255,.12); color: #fff; opacity: .6; cursor: default; } #phone .sbuy.cant { background: rgba(232,68,58,.25); color: #ffb4ad; }
#phone .sbuy i { width: .85em; height: .85em; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #fff1b3, #e4c45a 55%, #a17f1f); }
#phone .bal { display: flex; justify-content: space-between; align-items: center; padding: .6em .8em; margin-bottom: .6em; border-radius: .9em; background: linear-gradient(135deg, #2b2610, #15130a); border: 1px solid rgba(228,196,90,.25); }
`;

// ---------- GPS / map ----------
function mapApp(g, ph) {
  let cv, cx, view, ptrs = new Map(), card, W = 0, H = 0, dpr = 1, moved = false, t0 = 0, pinch = 0, pinchS = 0, ping = null, root;
  const mapImg = () => { if (!g.hud.map) g.hud.buildMap(); return g.hud.map; };
  const toS = (x, z) => [W / 2 + (x - view.x) * view.s, H / 2 + (z - view.z) * view.s];
  const toW = (sx, sy) => [view.x + (sx - W / 2) / view.s, view.z + (sy - H / 2) / view.s];
  const clampView = () => { view.s = THREE.MathUtils.clamp(view.s, Math.max(1.0, Math.min(W, H) / 320), 16); const N = g.hud.mapN || 150; view.x = THREE.MathUtils.clamp(view.x, -N, N); view.z = THREE.MathUtils.clamp(view.z, -N, N); };
  const zoom = (f) => { view.s *= f; clampView(); };
  const refreshCard = () => {
    const wp = g.waypoint, C = g.campaign, obj = C && C.cur && C.radarPoint();
    if (wp) { const d = dist(g, wp), eta = Math.max(1, Math.round(d / 4.6)); card.innerHTML = `<div class="g"><b>WAYPOINT \u00b7 ${d} m</b><small>${eta < 60 ? eta + ' s' : Math.round(eta / 60) + ' min'} on foot \u00b7 route shown on the ground</small></div><button class="pill ghost" data-a="clr">CLEAR</button>`; card.querySelector('[data-a=clr]').onclick = () => { g.route.clear(); refreshCard(); }; }
    else card.innerHTML = `<div class="g"><b>${obj ? 'OBJECTIVE ' + dist(g, obj) + ' m' : 'TAP THE MAP'}</b><small>${obj ? 'Route to the current objective' : 'Tap anywhere to drop a waypoint'}</small></div>${obj ? '<button class="pill" data-a="obj">ROUTE</button>' : ''}`;
    const ob = card.querySelector('[data-a=obj]'); if (ob) ob.onclick = () => { g.route.set(obj.x, obj.z); refreshCard(); };
  };
  return { id: 'map', name: 'Maps', title: 'GPS', icon: ICON.map, tint: 'linear-gradient(160deg,#3f8a63,#245640)', flush: true,
    mount(r, p) {
      root = r; r.innerHTML = `<canvas class="mp"></canvas><div class="mp-tools"><button data-z="1.35" aria-label="Zoom in"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button><button data-z="0.74" aria-label="Zoom out"><svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg></button><button data-c="1" aria-label="Centre on me"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/></svg></button></div><div class="mp-card"></div>`;
      cv = r.querySelector('canvas'); cx = cv.getContext('2d'); card = r.querySelector('.mp-card'); const P = g.player.pos; view = { x: P.x, z: P.z, s: 4.2 };
      const size = () => { const b = cv.getBoundingClientRect(); dpr = Math.min(2, devicePixelRatio || 1); W = b.width; H = b.height; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); clampView(); };
      this.size = size; requestAnimationFrame(size); setTimeout(size, 300); this.ro = new ResizeObserver(size); this.ro.observe(cv);
      r.querySelectorAll('.mp-tools button').forEach(b => b.onclick = () => { if (b.dataset.z) zoom(+b.dataset.z); else { view.x = g.player.pos.x; view.z = g.player.pos.z; } });
      cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY }); if (ptrs.size === 1) { moved = false; t0 = performance.now(); } if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); pinchS = view.s; moved = true; } cv.style.cursor = 'grabbing'; });
      cv.addEventListener('pointermove', (e) => { const q = ptrs.get(e.pointerId); if (!q) return; const dx = e.offsetX - q.x, dy = e.offsetY - q.y;
        if (ptrs.size === 2) { q.x = e.offsetX; q.y = e.offsetY; const [a, b] = [...ptrs.values()]; view.s = pinchS * Math.hypot(a.x - b.x, a.y - b.y) / Math.max(10, pinch); clampView(); return; }
        if (Math.abs(dx) + Math.abs(dy) > 0) { if (Math.hypot(e.offsetX - q.sx || 0, 0) >= 0) { } } q.x = e.offsetX; q.y = e.offsetY; q.dist = (q.dist || 0) + Math.abs(dx) + Math.abs(dy); if (q.dist > 7) moved = true; if (moved) { view.x -= dx / view.s; view.z -= dy / view.s; clampView(); } });
      const up = (e) => { const q = ptrs.get(e.pointerId); ptrs.delete(e.pointerId); cv.style.cursor = 'grab'; if (q && !moved && ptrs.size === 0 && performance.now() - t0 < 600) { const [x, z] = toW(e.offsetX, e.offsetY); g.route.set(x, z); ping = { x, z, t: 0 }; refreshCard(); } };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', (e) => ptrs.delete(e.pointerId));
      cv.addEventListener('wheel', (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.18 : 0.85); }, { passive: false });
      refreshCard();
    },
    unmount() { if (this.ro) this.ro.disconnect(); ptrs.clear(); },
    tick(dt) {
      if (!cx || !W) return; const p = g.player, N = g.hud.mapN || 150, S = g.hud.mapS || 4, img = mapImg(); this.cardT = (this.cardT || 0) - dt; if (this.cardT <= 0) { this.cardT = 0.4; refreshCard(); }
      cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.fillStyle = '#0c0f12'; cx.fillRect(0, 0, W, H);
      const k = view.s, [ox, oy] = toS(-N, -N); cx.imageSmoothingQuality = 'high'; cx.drawImage(img, ox, oy, 2 * N * k, 2 * N * k);
      // map edge shade + soft grid
      cx.strokeStyle = 'rgba(255,255,255,.06)'; cx.lineWidth = 1; cx.beginPath(); const gs = k > 5 ? 10 : 25; for (let v = -N; v <= N; v += gs) { const [x1, y1] = toS(v, -N), [x2, y2] = toS(v, N); cx.moveTo(x1, y1); cx.lineTo(x2, y2); const [a1, b1] = toS(-N, v), [a2, b2] = toS(N, v); cx.moveTo(a1, b1); cx.lineTo(a2, b2); } cx.stroke();
      // route
      if (g.route && g.route.pts && g.waypoint) { cx.strokeStyle = '#f2c84a'; cx.lineWidth = Math.max(3, k * 0.7); cx.lineJoin = cx.lineCap = 'round'; cx.setLineDash([k * 2.2, k * 1.4]); cx.lineDashOffset = -performance.now() / 40 * (k / 4); cx.beginPath(); g.route.pts.forEach((q, i) => { const [x, y] = toS(q.x, q.z); i ? cx.lineTo(x, y) : cx.moveTo(x, y); }); cx.stroke(); cx.setLineDash([]); }
      const dot = (x, z, r, col, ring) => { const [sx, sy] = toS(x, z); if (sx < -20 || sy < -20 || sx > W + 20 || sy > H + 20) return; cx.fillStyle = col; cx.strokeStyle = 'rgba(0,0,0,.75)'; cx.lineWidth = 2; cx.beginPath(); cx.arc(sx, sy, r, 0, 7); cx.fill(); cx.stroke(); if (ring) { cx.strokeStyle = ring; cx.lineWidth = 2; cx.beginPath(); cx.arc(sx, sy, r + 3 + Math.sin(performance.now() / 160) * 1.5, 0, 7); cx.stroke(); } };
      for (const v of g.vehicles ? g.vehicles.list : []) if (!v.dead) { const [sx, sy] = toS(v.pos.x, v.pos.z); cx.save(); cx.translate(sx, sy); cx.rotate(-v.yaw + Math.PI); cx.fillStyle = '#dfe6ee'; cx.strokeStyle = '#000'; cx.lineWidth = 2; cx.beginPath(); cx.roundRect(-4, -8, 8, 16, 2.5); cx.fill(); cx.stroke(); cx.restore(); }
      for (const it of g.pickups ? g.pickups.items : []) dot(it.pos.x, it.pos.z, 3.6, '#ffc94a');
      for (const e of g.enemies) if (!e.dead) dot(e.pos.x, e.pos.z, 5, '#ff4337', e.canSee ? 'rgba(255,67,55,.6)' : null);
      if (Array.isArray(g.hostages)) for (const h of g.hostages) if (!h.dead) dot(h.pos.x, h.pos.z, h.state === 'bound' ? 5 : 4, h.state === 'bound' ? '#6ee08a' : '#bff2cb'); // v2.2.1: hostages is an array (was .list -> threw every frame and froze the world while Maps was open)
      if (g.squad) for (const m of g.squad.radar()) dot(m.pos.x, m.pos.z, 5.4, '#5ea8f0');
      if (g.campaign && g.campaign.extraPoints) for (const o of g.campaign.extraPoints()) { const [sx, sy] = toS(o.x, o.z); cx.fillStyle = o.col || '#ff7a3a'; cx.strokeStyle = '#000'; cx.lineWidth = 2; cx.beginPath(); cx.arc(sx, sy, 7, 0, 7); cx.fill(); cx.stroke(); cx.fillStyle = '#000'; cx.font = '700 10px sans-serif'; cx.textAlign = 'center'; cx.fillText(o.ch || '!', sx, sy + 3.5); }
      const ob = g.campaign && g.campaign.cur && g.campaign.radarPoint(); if (ob) { const [sx, sy] = toS(ob.x, ob.z); cx.save(); cx.translate(sx, sy); cx.rotate(Math.PI / 4); cx.fillStyle = '#e4c45a'; cx.strokeStyle = '#000'; cx.lineWidth = 2.5; cx.fillRect(-8, -8, 16, 16); cx.strokeRect(-8, -8, 16, 16); cx.restore(); }
      // waypoint pin
      if (g.waypoint) { const [sx, sy] = toS(g.waypoint.x, g.waypoint.z); cx.save(); cx.translate(sx, sy); cx.fillStyle = '#f2c84a'; cx.strokeStyle = '#1a1405'; cx.lineWidth = 2.5; cx.beginPath(); cx.moveTo(0, 0); cx.bezierCurveTo(-13, -14, -9, -30, 0, -30); cx.bezierCurveTo(9, -30, 13, -14, 0, 0); cx.fill(); cx.stroke(); cx.fillStyle = '#1a1405'; cx.beginPath(); cx.arc(0, -19, 4, 0, 7); cx.fill(); cx.restore(); }
      if (ping) { ping.t += dt * 6; const [sx, sy] = toS(ping.x, ping.z); cx.strokeStyle = `rgba(242,200,74,${Math.max(0, 1 - ping.t / 2)})`; cx.lineWidth = 2.5; cx.beginPath(); cx.arc(sx, sy, 6 + ping.t * 12, 0, 7); cx.stroke(); if (ping.t > 2) ping = null; }
      // me
      { const [sx, sy] = toS(p.pos.x, p.pos.z); cx.save(); cx.translate(sx, sy); cx.rotate(-p.yaw);
        const gr = cx.createRadialGradient(0, 0, 0, 0, 0, 60); gr.addColorStop(0, 'rgba(255,255,255,.28)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); cx.fillStyle = gr; cx.beginPath(); cx.moveTo(0, 0); cx.arc(0, 0, 60, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); cx.fill();
        cx.fillStyle = '#f2a33a'; cx.strokeStyle = '#111'; cx.lineWidth = 2.5; cx.beginPath(); cx.moveTo(0, -11); cx.lineTo(8, 9); cx.lineTo(0, 4); cx.lineTo(-8, 9); cx.closePath(); cx.stroke(); cx.fill(); cx.restore(); }
      // top fade under the header and compass
      cx.fillStyle = 'rgba(0,0,0,.0)';
    } };
}

// ---------- missions ----------
function missionsApp(g, ph) {
  let root, detail = null;
  const stars = (n) => `<span class="stars">${'\u2605'.repeat(n)}<i>${'\u2605'.repeat(3 - n)}</i></span>`;
  const list = () => {
    detail = null; const C = camp(); let h = '<div class="sec">CAMPAIGN</div>';
    MISSIONS.forEach((m, i) => { const open = unlocked(i), s = C[m.id] || 0;
      h += `<div class="row mrow ${open ? 'click' : 'lock'}" data-i="${i}"><div class="no">${String(i + 1).padStart(2, '0')}</div><div class="g"><b>${m.name}</b><small>${MAP_BY_ID[m.map].name} \u00b7 ${open ? (s ? 'BEST ' : 'NOT PLAYED') : 'LOCKED \u00b7 CLEAR ' + MISSIONS[i - 1].name}</small></div>${open ? (s ? stars(s) : '') : '<span style="opacity:.6">\u{1F512}</span>'}</div>`; });
    root.innerHTML = h; root.querySelectorAll('.mrow.click').forEach(r => r.onclick = () => show(+r.dataset.i));
  };
  const show = (i) => { const m = MISSIONS[i], s = camp()[m.id] || 0; detail = i;
    root.innerHTML = `<div class="mdet"><div class="tg"><span>${MAP_BY_ID[m.map].name}</span><span>LEVEL ${m.lvl}</span><span>PAR ${Math.floor(m.par / 60)}:${String(m.par % 60).padStart(2, '0')}</span></div><h3>${m.name}</h3>${stars(s)}<p>${m.brief}</p><div class="sec">OBJECTIVES</div><ol>${m.obj.map(o => `<li>${objText(o)}</li>`).join('')}</ol>
      <div class="row"><div class="g"><small>REWARD${s ? ' (REPLAY 30%)' : ''}</small><b><span class="coins"><i></i>${fmt(s ? m.coins * 0.3 : m.coins)}</span> &nbsp; ${fmt(s ? m.xp * 0.3 : m.xp)} XP</b></div></div><button class="pill" style="width:100%;padding:.8em;font-size:1em" data-go>${s ? 'REPLAY MISSION' : 'START MISSION'}</button></div>`;
    root.querySelector('[data-go]').onclick = () => { ph.close(); setTimeout(() => g.startMission(m.id), 380); }; root.scrollTop = 0; };
  return { id: 'missions', name: 'Missions', icon: ICON.missions, tint: 'linear-gradient(160deg,#c24a3a,#7d2a22)', mount(r) { root = r; list(); }, back() { if (detail != null) { list(); return true; } return false; } };
}

// ---------- contacts + calls ----------
function contactsApp(g, ph) {
  let root, call = null, timers = [];
  const CT = [
    { id: 'backup', name: 'Backup (Delta 2-1)', role: 'SWAT squad \u00b7 2 operators', col: '#3a7bd5', say: 'Delta 2-1, copy. Two operators inbound, hold tight.', cool: () => g.squad ? g.squad.cool : 0, can: () => g.squad && g.squad.alive().length < 3 ? '' : 'SQUAD AT FULL STRENGTH', act: () => g.squad.callBackup(2) },
    { id: 'heli', name: 'Air Support (Overwatch)', role: 'Police helicopter \u00b7 fire support', col: '#7a5fd0', say: 'Overwatch, rolling in. Door gun is hot, I will orbit your position.', cool: () => g.helicopter ? g.helicopter.cool : 0, can: () => g.helicopter ? g.helicopter.why() : 'UNAVAILABLE', act: () => g.helicopter.call(false) },
    { id: 'heli2', name: 'Overwatch (Gunner Seat)', role: 'Pick-up \u00b7 you man the door gun', col: '#5a4fb0', say: 'Overwatch. Lowering the rope when I am over you. Strap in.', cool: () => g.helicopter ? g.helicopter.cool : 0, can: () => g.helicopter ? g.helicopter.why() : 'UNAVAILABLE', act: () => g.helicopter.call(true) },
    { id: 'car', name: 'Motor Pool (Dispatch)', role: 'Vehicle delivery', col: '#2e9a6b', say: 'Motor pool. A car is on its way to your position.', cool: () => g.carCool || 0, can: () => (g.vehicles && g.vehicles.list.length) ? '' : 'NO VEHICLES ON THIS MAP', act: () => g.orderCar() },
  ];
  const initials = (n) => n.split(/[\s(]+/).filter(w => /^[A-Za-z]/.test(w)).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  const list = () => { root.innerHTML = '<div class="sec">CONTACTS</div>' + CT.map(c => { const cd = Math.ceil(c.cool()); const why = c.can(); return `<div class="row click" data-id="${c.id}"><div class="av" style="background:${c.col}">${initials(c.name)}</div><div class="g"><b>${c.name}</b><small>${cd > 0 ? 'AVAILABLE IN ' + cd + ' s' : why || c.role}</small></div><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#8fd36a" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"/></svg></div>`; }).join('');
    root.querySelectorAll('.row').forEach(r => r.onclick = () => dial(CT.find(c => c.id === r.dataset.id))); };
  const dial = (c) => {
    const cd = c.cool(); if (cd > 0) { ph.toast('Not available yet \u00b7 ' + Math.ceil(cd) + ' s'); return; }
    const why = c.can(); const heliStub = false;
    const d = el(`<div class="call"><div class="av" style="background:${c.col}">${initials(c.name)}</div><b>${c.name}</b><small class="st">CALLING\u2026</small><p></p><button class="hang" aria-label="Hang up"><svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"/></svg></button></div>`);
    ph.appV.appendChild(d); call = d; g.sfx.phone && g.sfx.phone('ring');
    const end = () => { timers.forEach(clearTimeout); timers = []; d.remove(); call = null; g.sfx.phone && g.sfx.phone('hang'); list(); };
    d.querySelector('.hang').onclick = end;
    timers.push(setTimeout(() => { d.querySelector('.st').textContent = 'CONNECTED'; const p = d.querySelector('p'); p.textContent = why && !heliStub ? 'Negative. ' + why.toLowerCase() + '.' : c.say; g.sfx.announce && g.sfx.announce(why && !heliStub ? 'Negative.' : c.say); g.sfx.phone && g.sfx.phone('pick'); }, 1700));
    timers.push(setTimeout(() => { let ok = false; if (!why || heliStub) { ok = c.act(); } end(); if (ok === false) ph.toast(why || 'Unavailable'); else { ph.toast(c.id === 'backup' ? 'Backup is on the way' : c.id === 'heli' ? 'Overwatch is inbound' : c.id === 'heli2' ? 'Overwatch inbound: stand clear for the rope' : 'Car delivered nearby'); ph.close(); } }, why && !heliStub ? 3400 : 3900));
  };
  return { id: 'contacts', name: 'Contacts', icon: ICON.contacts, tint: 'linear-gradient(160deg,#3d83d8,#25508f)', noTilt: false,
    mount(r) { root = r; list(); this.t = 0; }, unmount() { timers.forEach(clearTimeout); timers = []; if (call) call.remove(); call = null; },
    tick(dt) { this.t += dt; if (this.t > 1 && !call) { this.t = 0; list(); } } };
}

// ---------- camera ----------
function cameraApp(g, ph) {
  return { id: 'camera', name: 'Camera', icon: ICON.camera, tint: 'linear-gradient(160deg,#5b6068,#2a2d33)',
    mount(r) { r.innerHTML = `<div class="sec">PHOTO MODE</div><div class="row"><div class="g"><b>Free camera</b><small>Freezes the world. Fly the camera, zoom, tilt, pick a filter and shoot. Photos are kept in a gallery and can be saved or downloaded.</small></div></div><button class="pill" style="width:100%;padding:.85em;font-size:1em" data-go>OPEN CAMERA</button><div class="sec">FILTERS</div><div class="chips">${FILTERS.slice(1).map((f, i) => `<button class="chip" data-f="${i + 1}">${f.name.charAt(0) + f.name.slice(1).toLowerCase()}</button>`).join('')}</div>`;
      const go = (fi) => { const pm = g.photoMode; pm.onStop = () => { ph.endPhoto(); ph.go(null); }; ph.beginPhoto(); pm.start(); if (fi != null) pm.setFilter(fi); }; // v2.2.1: the filter chips open the camera with that filter (they were plain labels)
      r.querySelector('[data-go]').onclick = () => go(null); r.querySelectorAll('[data-f]').forEach(b => b.onclick = () => go(+b.dataset.f)); } };
}

// ---------- radio ----------
function radioApp(g, ph) {
  let root, bars, raf = 0;
  const draw = () => { const R = g.radio, cur = R.station;
    root.innerHTML = `<div class="rad-card" style="--c1:${cur ? cur.col + '55' : '#2a2f36'}"><small>${cur ? 'NOW PLAYING \u00b7 ' + cur.hz + ' FM' : 'RADIO OFF'}</small><b>${cur ? cur.name : 'OFF AIR'}</b><small>${cur ? cur.tag : 'Pick a station'}</small><div class="eq">${Array.from({ length: 22 }, () => '<i></i>').join('')}</div></div>
      <div class="vol"><svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z"/><path d="M15.5 9a4 4 0 0 1 0 6"/></svg><input type="range" min="0" max="1" step="0.01" value="${R.vol}"></div>
      <div class="sec">STATIONS</div>` + STATIONS.map((s, i) => `<div class="st row click" data-i="${i}" style="${R.cur === i ? 'box-shadow:0 0 0 1px ' + s.col + ' inset' : ''}"><div class="av" style="background:${s.col};width:2.6em;height:2.6em;font-size:.9em">${s.hz.split('.')[0]}</div><div class="g"><b>${s.name}</b><small>${s.tag}</small></div>${R.cur === i ? '<span style="color:' + s.col + '">\u25CF ON AIR</span>' : ''}</div>`).join('') + `<div class="row click" data-i="-1"><div class="g"><b>Turn off</b></div></div>`;
    bars = [...root.querySelectorAll('.eq i')]; const rg = root.querySelector('input'); rv(rg); rg.oninput = () => { rv(rg); R.setVolume(+rg.value); g.settings.radioVol = +rg.value; };
    root.querySelectorAll('[data-i]').forEach(e => e.onclick = () => { const i = +e.dataset.i; R.play(i); g.settings.radioOn = i; g.saveSettings(); draw(); }); };
  return { id: 'radio', name: 'Radio', icon: ICON.radio, tint: 'linear-gradient(160deg,#d88a2d,#97531a)', mount(r) { root = r; draw(); }, tick(dt) { if (!bars || !g.radio.on) { if (bars) bars.forEach(b => { b.style.height = '10%'; b.style.opacity = .25; }); return; } this.t = (this.t || 0) - dt; if (this.t > 0) return; this.t = 0.09; const k = performance.now() / 1000; bars.forEach((b, i) => { b.style.height = (14 + 80 * Math.abs(Math.sin(k * (2.2 + i * 0.37) + i) * Math.sin(k * 1.3 + i * 0.5))) + '%'; }); } };
}

// ---------- store (same coin economy as the main-menu store, in the handset) ----------
function storeApp(g, ph) {
  let root, tab = 'all';
  const draw = () => { const P = prog(), card = (kind, id, name, sub, price, state, img, extra = '') => `<div class="st"><div class="th" ${img ? `style="background-image:url(${img})"` : ''}>${img ? '' : extra}</div><div class="g"><b>${name}</b><small>${sub}</small></div><button class="sbuy ${state}" data-k="${kind}" data-id="${id}" data-p="${price}" ${state === 'owned' || state === 'max' || state.startsWith('rank') ? 'disabled' : ''}>${state === 'owned' ? 'OWNED' : state === 'max' ? 'FULL' : state.startsWith('rank') ? 'RANK ' + state.slice(6) : `<i></i>${fmt(price)}`}</button></div>`;
    const guns = [...PRIMARIES, ...SECONDARIES].filter(id => PRICES.guns[id] > 0).map(id => { const w = WEAPON_BY_ID[id]; return card('gun', id, w.name, 'WEAPON \u00b7 ' + w.cls, PRICES.guns[id], owns('gun', id) ? 'owned' : !rankOK('gun', id) ? 'rank r' + rankReq('gun', id) : P.coins < PRICES.guns[id] ? 'cant' : '', w.thumb); });
    const ops = OPERATORS.filter(o => o.price > 0).map(o => card('op', o.id, o.name.toUpperCase(), 'OPERATOR \u00b7 ' + o.role, o.price, owns('op', o.id) ? 'owned' : !rankOK('op', o.id) ? 'rank r' + rankReq('op', o.id) : P.coins < o.price ? 'cant' : '', `assets/ui/ops/${o.id}.jpg`));
    const ms = P.medkits >= MEDKIT_MAX ? 'max' : P.coins < PRICES.medkit ? 'cant' : '';
    const att = ATTACH_STORE().map(a => card('att', a.key, a.name, a.sub, a.price, a.owned ? 'owned' : P.coins < a.price ? 'cant' : '', null, a.glyph));
    root.innerHTML = `<div class="bal"><small style="letter-spacing:.2em;opacity:.7">BALANCE</small><span class="coins" style="font-size:1.25em"><i></i>${fmt(P.coins)}</span></div>
      <div class="chips">${[['all', 'All'], ['gear', 'Gear'], ['guns', 'Weapons'], ['att', 'Attachments'], ['ops', 'Operators']].map(([k, n]) => `<button class="chip ${tab === k ? 'on' : ''}" data-t="${k}">${n}</button>`).join('')}</div>`
      + (tab === 'all' || tab === 'gear' ? `<div class="sec">GEAR</div>${card('medkit', 'medkit', 'MEDKIT', `HEALS 60 HP \u00b7 ${P.medkits}/${MEDKIT_MAX}`, PRICES.medkit, ms, null, '+')}` : '')
      + (tab === 'all' || tab === 'guns' ? `<div class="sec">WEAPONS</div>${guns.join('')}` : '') + (tab === 'all' || tab === 'att' ? `<div class="sec">ATTACHMENTS</div>${att.join('')}` : '') + (tab === 'all' || tab === 'ops' ? `<div class="sec">OPERATORS</div>${ops.join('')}` : '');
    root.querySelectorAll('.chip').forEach(c => c.onclick = () => { tab = c.dataset.t; draw(); });
    root.querySelectorAll('.sbuy').forEach(b => b.onclick = () => { const p = +b.dataset.p, k = b.dataset.k, id = b.dataset.id; if (prog().coins < p) { ph.toast('Not enough coins'); return; }
      let ok = k === 'att' ? g.attach.buy(id) : buy(k, id, p); if (ok) { g.sfx.coins && g.sfx.coins(); g.meta && g.meta.refreshTop && g.meta.refreshTop(); const t = root.scrollTop; draw(); root.scrollTop = t; ph.toast('Purchased'); } }); };
  return { id: 'store', name: 'Store', icon: ICON.store, tint: 'linear-gradient(160deg,#c4a232,#7d6417)', mount(r) { root = r; draw(); } };
}

// ---------- messages ----------
export const STORY = [
  { id: 's0', from: 'CHIEF OKAFOR', after: null, text: 'Operator, this is Okafor. The downtown crossroads is hot. Your phone is now linked to the command net: briefings, waypoints, backup and the motor pool all run through it.' },
  { id: 's1', from: 'DISPATCH', after: 'c1', text: 'Nice work at the crossroads. Command released two more tasks. Check Missions.' },
  { id: 's2', from: 'CHIEF OKAFOR', after: 'c3', text: 'We think the leader had a ledger. It points to a market town in the desert. Pack light, it will be dry out there.' },
  { id: 's3', from: 'MOTOR POOL', after: 'c4', text: 'Heads up: you can order a car straight from Contacts now. Parking spot is the nearest open street.' },
  { id: 's4', from: 'CHIEF OKAFOR', after: 'd1', text: 'The market was a staging area. Intel says a bomb maker is working out of a house on the north-west side.' },
  { id: 's5', from: 'DISPATCH', after: 'd3', text: 'The base is reporting a fence breach. You are the closest unit. Briefing is in Missions.' },
  { id: 's6', from: 'CHIEF OKAFOR', after: 'b2', text: 'Last job. The evacuation flight leaves from the helipad. Make it count.' },
  { id: 's7', from: 'CHIEF OKAFOR', after: 'b3', text: 'You did the whole thing. Take the night off. That is an order.' },
];
function messagesApp(g, ph) {
  let root, open = null;
  const S = () => { const o = store(); o.read = o.read || {}; o.log = o.log || []; return o; };
  const threads = () => { const C = camp(), s = S(), out = [];
    for (const m of STORY) if (!m.after || C[m.after]) out.push({ key: m.id, from: m.from, text: m.text, kind: 'story' });
    for (const m of MISSIONS) if (unlocked(MISSIONS.indexOf(m))) out.push({ key: 'b-' + m.id, from: 'COMMAND', text: `${m.name}: ${m.brief}`, kind: 'brief', mission: m.id });
    for (const l of s.log) out.push({ key: l.k, from: l.from, text: l.text, kind: 'log' });
    return out; };
  const unread = () => { const s = S(); return threads().filter(t => !s.read[t.key]).length; };
  const list = () => { open = null; const s = S(), T = threads().reverse();
    root.innerHTML = '<div class="sec">MESSAGES</div>' + (T.length ? '' : '<div class="row"><div class="g"><small>No messages yet.</small></div></div>') + T.map(t => `<div class="row click thr" data-k="${t.key}"><div class="av" style="background:${t.kind === 'story' ? '#3a7bd5' : t.kind === 'brief' ? '#b0402f' : '#566'};width:2.5em;height:2.5em;font-size:.85em">${t.from.split(' ').map(w => w[0]).join('').slice(0, 2)}</div><div class="g"><b>${t.from}</b><small style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${t.text}</small></div>${s.read[t.key] ? '' : '<span class="dot"></span>'}</div>`).join('');
    root.querySelectorAll('.thr').forEach(r => r.onclick = () => view(r.dataset.k)); };
  const view = (k) => { const t = threads().find(x => x.key === k); if (!t) return; open = k; const s = S(); s.read[k] = 1; putStore(s); ph.msgBadge();
    root.innerHTML = `<div class="sec">${t.from}</div><div class="msg">${t.text}<em>${t.kind === 'brief' ? 'Mission briefing' : 'Command net'}</em></div>${t.mission ? '<div class="msg me" style="cursor:pointer" data-m>Open in Missions \u203a</div>' : ''}`;
    const mb = root.querySelector('[data-m]'); if (mb) mb.onclick = () => ph.go('missions'); };
  return { id: 'messages', name: 'Messages', icon: ICON.messages, tint: 'linear-gradient(160deg,#4cb064,#276c3a)', unread, mount(r) { root = r; list(); }, back() { if (open) { list(); return true; } return false; },
    push(from, text) { const s = S(); s.log.push({ k: 'l' + Date.now(), from, text }); if (s.log.length > 30) s.log.shift(); putStore(s); ph.msgBadge(); } };
}

// ---------- settings shortcut ----------
function settingsApp(g, ph) {
  let root;
  const draw = () => { const s = g.settings; const sl = (lbl, key, min, max, step) => `<div class="row"><div class="g"><small>${lbl}</small><input type="range" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${s[key]}"></div></div>`; const tg = (lbl, key, sub = '') => `<div class="row"><div class="g"><b>${lbl}</b>${sub ? `<small>${sub}</small>` : ''}</div><button class="tgl ${s[key] !== false && s[key] ? 'on' : ''}" data-t="${key}" aria-label="${lbl}"></button></div>`;
    root.innerHTML = `<div class="sec">AUDIO</div>${sl('MASTER VOLUME', 'vol', 0, 1, 0.01)}${sl('MUSIC / RADIO', 'musicVol', 0, 1, 0.01)}<div class="sec">CONTROLS</div>${sl('LOOK SENSITIVITY', 'sensX', 0.2, 3, 0.05)}${sl('FIELD OF VIEW', 'fov', 55, 110, 1)}<div class="sec">GAMEPLAY</div>${tg('Killcam', 'killcam', 'Replay of the last kill at the end of a mission')}${tg('Slow-mo on headshots', 'killSlow', 'Brief slow motion when the replay ends on a headshot')}${tg('Rotating minimap', 'mmRot')}${tg('Show FPS', 'fps')}<button class="pill ghost" style="width:100%;margin-top:.6em;padding:.8em" data-all>ALL SETTINGS \u203a</button>`;
    root.querySelectorAll('input[type=range]').forEach(i => { rv(i); i.oninput = () => { rv(i); s[i.dataset.k] = +i.value; if (g.settingsUI && g.settingsUI.refresh) g.settingsUI.refresh(); g.sfx.configure(s); g.applySettings && g.applySettings(); g.saveSettings(); }; });
    root.querySelectorAll('.tgl').forEach(b => b.onclick = () => { const k = b.dataset.t; s[k] = !(s[k] !== false && s[k]); b.classList.toggle('on', s[k]); g.applySettings && g.applySettings(); g.saveSettings(); });
    root.querySelector('[data-all]').onclick = () => { ph.close(true); g.pause(); g.ui.show('settings'); }; };
  return { id: 'settings', name: 'Settings', icon: ICON.settings, tint: 'linear-gradient(160deg,#6a7380,#383e47)', mount(r) { root = r; draw(); } };
}

// ---------- time & weather ----------
function timeApp(g, ph) {
  let root, cv;
  const sky = () => { const T = g.tod, x = cv.getContext('2d'), w = cv.width, h = cv.height, hr = T.hour, el = Math.sin((hr - 6) / 12 * Math.PI), day = Math.min(1, Math.max(0, (el + 0.1) / 0.6));
    const gr = x.createLinearGradient(0, 0, 0, h); const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
    const top = mix([7, 11, 28], [70, 128, 205], day), bot = mix([20, 26, 48], [168, 200, 232], day), gold = Math.exp(-Math.pow((el - 0.08) / 0.22, 2));
    const bot2 = mix(bot, [236, 146, 80], gold * 0.85); gr.addColorStop(0, `rgb(${top})`); gr.addColorStop(1, `rgb(${bot2})`); x.fillStyle = gr; x.fillRect(0, 0, w, h);
    if (day < 0.6) { x.fillStyle = `rgba(255,255,255,${(1 - day) * 0.8})`; for (let i = 0; i < 40; i++) { x.fillRect((i * 97) % w, (i * 53) % (h * 0.6), 1.5, 1.5); } }
    const a = (hr - 6) / 12 * Math.PI, sx = w * (0.08 + 0.84 * ((hr - 5) / 14)), sy = h * 0.95 - Math.sin(Math.max(0, Math.min(Math.PI, a))) * h * 0.78;
    if (hr > 5 && hr < 19.5) { x.fillStyle = 'rgba(255,236,190,.35)'; x.beginPath(); x.arc(sx, sy, 26, 0, 7); x.fill(); x.fillStyle = '#fff4d0'; x.beginPath(); x.arc(sx, sy, 11, 0, 7); x.fill(); } else { const mx = w * (hr < 5 ? 0.3 + hr / 20 : 0.55 + (hr - 19.5) / 10); x.fillStyle = '#e8eefc'; x.beginPath(); x.arc(mx, h * 0.28, 10, 0, 7); x.fill(); x.fillStyle = `rgb(${top})`; x.beginPath(); x.arc(mx + 4, h * 0.28 - 2, 9, 0, 7); x.fill(); }
    x.fillStyle = 'rgba(8,10,14,.92)'; let px = 0; x.beginPath(); x.moveTo(0, h); for (let i = 0; i <= 24; i++) { const bx = i * (w / 24); x.lineTo(bx, h - (8 + ((i * 37) % 7) * 4)); x.lineTo(bx + w / 24 * 0.8, h - (8 + ((i * 37) % 7) * 4)); } x.lineTo(w, h); x.fill(); };
  const draw = () => { const T = g.tod;
    root.innerHTML = `<div class="tod-sky"><canvas width="520" height="140"></canvas></div><div class="row"><div class="g"><small>TIME OF DAY</small><b style="font-size:1.5em;font-family:var(--disp);letter-spacing:.08em"><span id="todT">${T.clockText()}</span> \u00b7 <span id="todL">${T.label().toUpperCase()}</span></b><input type="range" id="todS" min="0" max="23.5" step="0.25" value="${T.hour}"></div></div>
      <div class="chips">${[['Dawn', 6.3], ['Noon', 12], ['Afternoon', 15], ['Dusk', 18.4], ['Night', 23]].map(([n, h]) => `<button class="chip" data-h="${h}">${n}</button>`).join('')}</div>
      <div class="row"><div class="g"><b>Live clock</b><small>Time passes while you play (1 s = 1 min)</small></div><button class="tgl ${T.flow ? 'on' : ''}" id="todF" aria-label="Live clock"></button></div>
      <div class="sec">WEATHER</div><div class="chips">${[{ id: 'auto', name: 'Auto' }, ...WEATHERS].map(w => `<button class="chip ${(g.settings.weather || 'auto') === w.id ? 'on' : ''}" data-w="${w.id}">${w.name}</button>`).join('')}</div>
      <button class="pill ghost" style="width:100%;padding:.7em" data-r>RESET TO MAP DEFAULT</button>`;
    cv = root.querySelector('canvas'); const s = root.querySelector('#todS'); rv(s); sky();
    const apply = (h) => { T.set(h); s.value = h; rv(s); root.querySelector('#todT').textContent = T.clockText(); root.querySelector('#todL').textContent = T.label().toUpperCase(); sky(); };
    s.oninput = () => apply(+s.value); root.querySelectorAll('[data-h]').forEach(b => b.onclick = () => apply(+b.dataset.h));
    root.querySelector('#todF').onclick = (e) => { T.flow = !T.flow; e.target.classList.toggle('on', T.flow); };
    root.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { if (!T.setWeather(b.dataset.w)) return; ph.toast(b.dataset.w === 'auto' ? 'Weather: mission default' : 'Weather: ' + b.textContent); draw(); });
    root.querySelector('[data-r]').onclick = () => { T.reset(); draw(); }; };
  return { id: 'time', name: 'Weather', title: 'Time & Weather', icon: ICON.time, tint: 'linear-gradient(160deg,#4d8fd1,#2a4f86)', mount(r) { root = r; draw(); } };
}

export function APPS(g, ph) {
  return [mapApp(g, ph), missionsApp(g, ph), contactsApp(g, ph), cameraApp(g, ph), radioApp(g, ph), storeApp(g, ph), messagesApp(g, ph), timeApp(g, ph), settingsApp(g, ph)];
}
