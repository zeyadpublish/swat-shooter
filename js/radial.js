// v2.1 squad radial: hold U (PC) and flick the mouse, or tap the SQUAD button (phone). J K L N M are direct keys.
import { ORDERS } from './squad.js';
const ITEMS = [
  { o: 'follow', t: 'FOLLOW', k: 'J', d: 'M12 4l6 12-6-3-6 3z' },
  { o: 'hold', t: 'HOLD', k: 'K', d: 'M7 5v14M17 5v14M7 12h10' },
  { o: 'cover', t: 'COVER', k: 'L', d: 'M4 19V9l8-5 8 5v10M9 19v-6h6v6' },
  { o: 'stack', t: 'STACK UP', k: 'N', d: 'M5 6h4v4H5zM10 11h4v4h-4zM15 16h4v4h-4z' },
  { o: 'breach', t: 'BREACH', k: 'M', d: 'M12 3v5M12 16v5M3 12h5M16 12h5M7 7l3 3M17 17l-3-3M17 7l-3 3M7 17l3-3' },
];
export class SquadRadial {
  constructor(g) {
    this.g = g; this.open = false; this.sel = -1; this.vx = 0; this.vy = 0;
    const css = document.createElement('style'); css.textContent = `
#sqRad{position:fixed;inset:0;z-index:58;display:none;background:radial-gradient(circle at 50% 50%,rgba(6,12,22,.55),rgba(6,12,22,.15) 55%,transparent 75%);-webkit-tap-highlight-color:transparent;touch-action:none}
#sqRad .sqring{position:absolute;left:50%;top:50%;width:300px;height:300px;margin:-150px 0 0 -150px}
#sqRad .hub{position:absolute;left:50%;top:50%;width:104px;height:104px;margin:-52px 0 0 -52px;border-radius:50%;background:rgba(10,18,32,.82);border:2px solid #5ea8f0;color:#cfe6ff;display:flex;flex-direction:column;align-items:center;justify-content:center;font:700 12px/1.25 var(--font,sans-serif);letter-spacing:.12em;text-align:center;box-shadow:0 0 24px rgba(94,168,240,.35)}
#sqRad .hub b{font-size:20px;color:#fff;letter-spacing:.08em;display:block}
#sqRad .it{position:absolute;width:84px;height:84px;margin:-42px 0 0 -42px;border-radius:50%;background:rgba(10,18,32,.78);border:2px solid rgba(94,168,240,.55);color:#cfe6ff;display:flex;flex-direction:column;align-items:center;justify-content:center;font:700 11px/1.1 var(--font,sans-serif);letter-spacing:.1em;cursor:pointer;transition:transform .08s,background .08s}
#sqRad .it svg{width:26px;height:26px;margin-bottom:3px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
#sqRad .it kbd{position:absolute;top:-6px;right:-4px;background:#f2cf3d;color:#111;font:700 10px/1 var(--font,sans-serif);padding:2px 5px;border-radius:2px}
#sqRad .it.sel{background:#2f7fd0;border-color:#fff;color:#fff;transform:scale(1.14)}#sqRad .it.cur{border-color:#f2cf3d}
#sqRad.off .it{opacity:.4}
body.photomode #sqRad,body.photomode #tSquad{display:none!important}body:not(.mobile) #tSquad{display:none}body.mobile #sqRad kbd{display:none}
`;
    document.head.appendChild(css);
    const el = this.el = document.createElement('div'); el.id = 'sqRad';
    el.innerHTML = '<div class="sqring">' + ITEMS.map((it, i) => { const a = -Math.PI / 2 + i * Math.PI * 2 / ITEMS.length; return `<div class="it" data-i="${i}" style="left:${(150 + Math.cos(a) * 120).toFixed(1)}px;top:${(150 + Math.sin(a) * 120).toFixed(1)}px"><kbd>${it.k}</kbd><svg viewBox="0 0 24 24"><path d="${it.d}"/></svg>${it.t}</div>`; }).join('') + '<div class="hub"><span>SQUAD</span><b id="sqHub">—</b></div></div>';
    document.body.appendChild(el); this.items = [...el.querySelectorAll('.it')]; this.hub = el.querySelector('#sqHub');
    const pick = (e, t) => { const it = t.closest && t.closest('.it'); if (it) { e.preventDefault(); e.stopPropagation(); this.choose(+it.dataset.i); } else if (e.target === el) { e.preventDefault(); this.close(); } };
    el.addEventListener('touchstart', (e) => { pick(e, e.target); }, { passive: false });
    el.addEventListener('click', (e) => pick(e, e.target));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  get ok() { const g = this.g; return g.state === 'playing' && !g.mpPaused && !g.phoneOpen && !(g.player && g.player.dead) && !(g.mp && g.mp.active); }
  show() {
    if (!this.ok || this.open) return; const g = this.g, sq = g.squad, n = sq ? sq.alive().length : 0;
    this.open = true; this.sel = -1; this.vx = this.vy = 0; this.el.style.display = 'block'; this.el.classList.toggle('off', !n);
    this.hub.textContent = n ? (ITEMS.find(i => i.o === sq.order) || ITEMS[0]).t : 'NO SQUAD';
    this.items.forEach((e, i) => { e.classList.remove('sel'); e.classList.toggle('cur', !!n && ITEMS[i].o === sq.order); });
    g.input.fire = false; g.sfx.ui && g.sfx.ui('press');
  }
  close() { if (!this.open) return; this.open = false; this.el.style.display = 'none'; }
  toggle() { this.open ? this.close() : this.show(); }
  // PC: mouse deltas steer the highlight while U is held
  move(dx, dy) {
    if (!this.open) return; this.vx = Math.max(-90, Math.min(90, this.vx + dx)); this.vy = Math.max(-90, Math.min(90, this.vy + dy));
    if (Math.hypot(this.vx, this.vy) < 30) this.set(-1); else { let a = Math.atan2(this.vy, this.vx) + Math.PI / 2; if (a < 0) a += Math.PI * 2; this.set(Math.round(a / (Math.PI * 2 / ITEMS.length)) % ITEMS.length); }
  }
  set(i) { if (i === this.sel) return; this.sel = i; this.items.forEach((e, k) => e.classList.toggle('sel', k === i)); if (i >= 0) { this.hub.textContent = ITEMS[i].t; this.g.sfx.ui && this.g.sfx.ui('hover'); } }
  choose(i) { const o = ITEMS[i] && ITEMS[i].o; this.close(); if (o) this.g.squad.command(o); }
  release() { if (!this.open) return; const i = this.sel; if (i >= 0) this.choose(i); else this.close(); }
  key(code) { const m = { KeyJ: 'follow', KeyK: 'hold', KeyL: 'cover', KeyN: 'stack', KeyM: 'breach' }[code]; if (m && this.ok) { this.close(); this.g.squad.command(m); return true; } return false; }
}
