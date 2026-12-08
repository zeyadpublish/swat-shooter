// v2.1 photo mode (Camera app): frozen world, free camera, colour filters, shutter, a small gallery (IndexedDB), save / share / download.
import * as THREE from 'three';

// ---- filters: 4x5 colour matrices (same maths drives the live SVG preview and the saved pixels) ----
const I = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];
const mul = (b, a) => { const o = new Array(20).fill(0); for (let r = 0; r < 4; r++) { for (let c = 0; c < 5; c++) { let s = 0; for (let k = 0; k < 4; k++) s += b[r * 5 + k] * a[k * 5 + c]; if (c === 4) s += b[r * 5 + 4]; o[r * 5 + c] = s; } } return o; };
const sat = (s) => { const r = 0.2126, g = 0.7152, b = 0.0722; return [r * (1 - s) + s, g * (1 - s), b * (1 - s), 0, 0, r * (1 - s), g * (1 - s) + s, b * (1 - s), 0, 0, r * (1 - s), g * (1 - s), b * (1 - s) + s, 0, 0, 0, 0, 0, 1, 0]; };
const con = (c, o = 0) => { const t = 0.5 * (1 - c) + o; return [c, 0, 0, 0, t, 0, c, 0, 0, t, 0, 0, c, 0, t, 0, 0, 0, 1, 0]; };
const gain = (r, g, b) => [r, 0, 0, 0, 0, 0, g, 0, 0, 0, 0, 0, b, 0, 0, 0, 0, 0, 1, 0];
const lift = (r, g, b) => [1, 0, 0, 0, r, 0, 1, 0, 0, g, 0, 0, 1, 0, b, 0, 0, 0, 1, 0];
const chain = (...m) => m.reduce((acc, x) => mul(x, acc), I);
export const FILTERS = [
  { id: 'none', name: 'NORMAL', m: I, vig: 0.0, grain: 0 },
  { id: 'vivid', name: 'VIVID', m: chain(sat(1.45), con(1.1)), vig: 0.1, grain: 0 },
  { id: 'noir', name: 'NOIR', m: chain(sat(0), con(1.35, -0.02)), vig: 0.4, grain: 0.05 },
  { id: 'sepia', name: 'SEPIA', m: chain(sat(0.2), gain(1.12, 0.98, 0.76), con(1.08)), vig: 0.3, grain: 0.03 },
  { id: 'cinema', name: 'CINEMA', m: chain(sat(0.9), gain(1.08, 1.0, 0.9), lift(-0.01, 0.0, 0.035), con(1.14)), vig: 0.28, grain: 0.02 },
  { id: 'cold', name: 'COLD', m: chain(sat(0.85), gain(0.88, 0.98, 1.16), con(1.06)), vig: 0.15, grain: 0 },
  { id: 'warm', name: 'WARM', m: chain(sat(1.1), gain(1.12, 1.02, 0.82)), vig: 0.12, grain: 0 },
  { id: 'fade', name: 'FADE', m: chain(sat(0.55), con(0.82, 0.07)), vig: 0.08, grain: 0.02 },
  { id: 'nvg', name: 'NIGHT OPS', m: chain(sat(0), gain(0.28, 1.2, 0.34), con(1.25, 0.02)), vig: 0.55, grain: 0.1 },
];
// v2.2.1 live preview as a post pass (the SVG url() canvas filter does nothing in iPhone Safari). Same 4x5 matrix + vignette as the saved pixels.
export const PhotoShader = {
  uniforms: { tDiffuse: { value: null }, r0: { value: new THREE.Vector4(1, 0, 0, 0) }, r1: { value: new THREE.Vector4(0, 1, 0, 0) }, r2: { value: new THREE.Vector4(0, 0, 1, 0) }, vig: { value: 0 }, grain: { value: 0 }, aspect: { value: 1.7 }, seed: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec4 r0, r1, r2; uniform float vig, grain, aspect, seed; varying vec2 vUv;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){ vec4 t = texture2D(tDiffuse, vUv); vec3 c = t.rgb; vec3 o = clamp(vec3(dot(r0.xyz, c) + r0.w, dot(r1.xyz, c) + r1.w, dot(r2.xyz, c) + r2.w), 0., 1.);
  o += (h(floor(vUv * vec2(aspect * 720., 720.)) + seed) - .5) * grain;
  vec2 d = (vUv - .5) * vec2(aspect, 1.); float r = length(d) / length(vec2(aspect, 1.) * .5); o *= 1. - vig * 1.6 * smoothstep(.55, 1.05, r);
  gl_FragColor = vec4(o, t.a); }`,
};
export function setPhotoPass(pass, f) { if (!pass) return; const m = f.m, u = pass.uniforms; pass.enabled = f.id !== 'none'; u.r0.value.set(m[0], m[1], m[2], m[4]); u.r1.value.set(m[5], m[6], m[7], m[9]); u.r2.value.set(m[10], m[11], m[12], m[14]); u.vig.value = f.vig || 0; u.grain.value = f.grain || 0; u.aspect.value = innerWidth / Math.max(1, innerHeight); }
const svgFilters = () => {
  if (document.getElementById('photoFilters')) return;
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.id = 'photoFilters'; s.setAttribute('width', '0'); s.setAttribute('height', '0'); s.style.position = 'absolute';
  // SVG feColorMatrix stores the offset column in 0..1 units (same as the 4x5 above, which is in 0..1)
  s.innerHTML = FILTERS.map(f => `<filter id="pf-${f.id}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${f.m.map(v => v.toFixed(4)).join(' ')}"/></filter>`).join('');
  document.body.appendChild(s);
};
export function applyFilterPixels(ctx, w, h, f) {
  if (f.id === 'none' && !f.vig) return;
  const img = ctx.getImageData(0, 0, w, h), d = img.data, m = f.m;
  if (f.id !== 'none') for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
    d[i] = Math.max(0, Math.min(255, (m[0] * r + m[1] * g + m[2] * b + m[4]) * 255)); d[i + 1] = Math.max(0, Math.min(255, (m[5] * r + m[6] * g + m[7] * b + m[9]) * 255)); d[i + 2] = Math.max(0, Math.min(255, (m[10] * r + m[11] * g + m[12] * b + m[14]) * 255));
  }
  if (f.grain) { const a = f.grain * 255; for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * a; d[i] += n; d[i + 1] += n; d[i + 2] += n; } }
  ctx.putImageData(img, 0, 0);
  if (f.vig) { const gr = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.55); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(0,0,0,${f.vig * 1.6})`); ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h); }
}

// ---- tiny photo store ----
const DB = 'swat-photos';
const idb = () => new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore('p', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
export const Gallery = {
  async all() { try { const db = await idb(); return await new Promise(res => { const q = db.transaction('p').objectStore('p').getAll(); q.onsuccess = () => res((q.result || []).sort((a, b) => b.id - a.id)); q.onerror = () => res([]); }); } catch (e) { return Gallery.mem; } },
  async put(rec) { Gallery.mem.unshift(rec); Gallery.mem.length = Math.min(Gallery.mem.length, 12); try { const db = await idb(); const tx = db.transaction('p', 'readwrite'); tx.objectStore('p').put(rec); const all = await Gallery.all(); for (const o of all.slice(30)) tx.objectStore('p').delete(o.id); } catch (e) {} },
  async del(id) { Gallery.mem = Gallery.mem.filter(r => r.id !== id); try { const db = await idb(); db.transaction('p', 'readwrite').objectStore('p').delete(id); } catch (e) {} },
  mem: [],
};

export class PhotoMode {
  constructor(g) {
    this.g = g; this.active = false; this.fi = 0; this.keys = {}; this.drag = null; this.fov = 55; this.hidePlayer = false; this.grid = false; this.speed = 5;
    this.pos = new THREE.Vector3(); this.yaw = 0; this.pitch = 0; this.roll = 0; this.last = null;
  }
  build() {
    if (this.root) return; svgFilters();
    const r = this.root = document.createElement('div'); r.id = 'photoui'; r.className = 'hidden';
    r.innerHTML = `<div class="pm-grid"></div><div class="pm-flash"></div>
      <button class="pm-x" aria-label="Close camera">&#x2715;</button>
      <div class="pm-top"><div class="pm-filters"></div></div>
      <div class="pm-side"><label>ZOOM<input class="pm-fov" type="range" min="14" max="95" step="1"></label><label>TILT<input class="pm-roll" type="range" min="-20" max="20" step="1" value="0"></label>
        <button class="pm-t pm-hp">HIDE OPERATOR</button><button class="pm-t pm-gr">GRID</button></div>
      <div class="pm-bot"><button class="pm-thumb" aria-label="Gallery"></button><button class="pm-shutter" aria-label="Take photo"><i></i></button><div class="pm-hint"></div></div>
      <div class="pm-pad"><button data-k="KeyW">&#9650;</button><button data-k="KeyA">&#9664;</button><button data-k="KeyS">&#9660;</button><button data-k="KeyD">&#9654;</button><button data-k="KeyE" class="ud">UP</button><button data-k="KeyQ" class="ud">DN</button></div>
      <div class="pm-gal hidden"><div class="pm-gh"><b>PHOTOS</b><button class="pm-gx">&#x2715;</button></div><div class="pm-gg"></div><div class="pm-gv hidden"><img alt=""><div class="pm-ga"><button data-a="save">SAVE</button><button data-a="del">DELETE</button><button data-a="back">BACK</button></div><small class="pm-gn"></small></div></div>`;
    document.body.appendChild(r);
    const q = (s) => r.querySelector(s); this.q = q;
    const fl = q('.pm-filters'); FILTERS.forEach((f, i) => { const b = document.createElement('button'); b.textContent = f.name; b.onclick = () => this.setFilter(i); fl.appendChild(b); });
    q('.pm-x').onclick = () => this.stop(); q('.pm-shutter').onclick = () => this.shoot(); q('.pm-thumb').onclick = () => this.openGallery(); q('.pm-gx').onclick = () => q('.pm-gal').classList.add('hidden');
    q('.pm-fov').oninput = (e) => { this.fov = +e.target.value; }; q('.pm-roll').oninput = (e) => { this.roll = +e.target.value * Math.PI / 180; };
    q('.pm-hp').onclick = (e) => { this.hidePlayer = !this.hidePlayer; e.target.textContent = this.hidePlayer ? 'SHOW OPERATOR' : 'HIDE OPERATOR'; };
    q('.pm-gr').onclick = (e) => { this.grid = !this.grid; q('.pm-grid').classList.toggle('on', this.grid); e.target.classList.toggle('on', this.grid); };
    q('.pm-pad').querySelectorAll('button').forEach(b => { const k = b.dataset.k; const on = (e) => { e.preventDefault(); this.keys[k] = true; }, off = (e) => { e.preventDefault(); this.keys[k] = false; };
      b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off); });
    // look: drag on the world (mouse or touch); pinch = zoom
    const canv = this.g.canvas; this.pts = new Map();
    this.onDown = (e) => { if (!this.active || e.target !== r && e.target !== canv && !e.target.classList.contains('pm-grid')) return; this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (this.pts.size === 2) { const [a, b] = [...this.pts.values()]; this.pinch = Math.hypot(a.x - b.x, a.y - b.y); this.pinchFov = this.fov; } };
    this.onMove = (e) => { const p = this.pts.get(e.pointerId); if (!p || !this.active) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (this.pts.size === 2) { const [a, b] = [...this.pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); this.fov = THREE.MathUtils.clamp(this.pinchFov * this.pinch / Math.max(20, d), 14, 95); q('.pm-fov').value = this.fov; }
      else { const k = 0.0032 * (this.fov / 70); this.yaw -= dx * k; this.pitch = THREE.MathUtils.clamp(this.pitch - dy * k, -1.45, 1.45); } };
    this.onUp = (e) => { this.pts.delete(e.pointerId); };
    addEventListener('pointerdown', this.onDown); addEventListener('pointermove', this.onMove); addEventListener('pointerup', this.onUp); addEventListener('pointercancel', this.onUp);
    this.onWheel = (e) => { if (!this.active) return; this.fov = THREE.MathUtils.clamp(this.fov + Math.sign(e.deltaY) * 3, 14, 95); q('.pm-fov').value = this.fov; };
    addEventListener('wheel', this.onWheel, { passive: true });
    this.onKey = (e) => { if (!this.active) return; if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (!q('.pm-gal').classList.contains('hidden')) q('.pm-gal').classList.add('hidden'); else this.stop(); return; }
      if (e.code === 'Enter' || (e.code === 'Space' && e.target === document.body)) { e.preventDefault(); this.shoot(); return; } this.keys[e.code] = e.type === 'keydown'; if (/^(Arrow|Space|Tab)/.test(e.code)) e.preventDefault(); };
    addEventListener('keydown', this.onKey, true); addEventListener('keyup', this.onKey, true);
  }
  setFilter(i) { this.fi = i; const f = FILTERS[i]; this.g.canvas.style.filter = ''; setPhotoPass(this.g.photoPass, f); this.q('.pm-filters').querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k === i)); }
  start() {
    const g = this.g; this.build(); if (this.active) return; this.active = true; const cam = g.camera;
    this.pos.copy(cam.position); const e = new THREE.Euler().setFromQuaternion(cam.quaternion, 'YXZ'); this.yaw = e.y; this.pitch = e.x; this.fov = cam.fov > 80 ? 60 : Math.max(30, cam.fov); this.roll = 0; this.keys = {};
    this.q('.pm-fov').value = this.fov; this.q('.pm-roll').value = 0; this.root.classList.remove('hidden'); document.body.classList.add('photomode'); this.setFilter(this.fi);
    this.q('.pm-hint').innerHTML = g.mobile ? 'DRAG TO LOOK · PINCH TO ZOOM' : 'DRAG TO LOOK · WASD MOVE · Q/E DOWN/UP · SHIFT FAST · WHEEL ZOOM · ENTER SHOOT';
    this.q('.pm-pad').style.display = g.mobile ? '' : 'none'; this.refreshThumb(); this.playerWas = g.player.c.root.visible;
  }
  stop() {
    if (!this.active) return; this.active = false; this.root.classList.add('hidden'); this.g.canvas.style.filter = ''; if (this.g.photoPass) this.g.photoPass.enabled = false; document.body.classList.remove('photomode'); this.keys = {}; this.pts.clear();
    this.g.player.c.root.visible = true; this.g.camera.rotation.z = 0; this.g.camera.fov = this.g.settings.fov; this.g.camera.updateProjectionMatrix(); if (this.onStop) this.onStop();
  }
  applyCamera(dt) {
    const g = this.g, cam = g.camera, k = this.keys, sp = this.speed * (k.ShiftLeft || k.ShiftRight ? 3 : 1) * (this.fov / 60);
    const f = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), r = new THREE.Vector3(f.z * -1, 0, f.x);
    const mv = new THREE.Vector3(); r.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    if (k.KeyW || k.ArrowUp) mv.add(new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)));
    if (k.KeyS || k.ArrowDown) mv.sub(new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)));
    if (k.KeyD || k.ArrowRight) mv.add(r); if (k.KeyA || k.ArrowLeft) mv.sub(r); if (k.KeyE || k.Space) mv.y += 1; if (k.KeyQ || k.ControlLeft) mv.y -= 1;
    if (mv.lengthSq() > 0) { mv.normalize().multiplyScalar(sp * (dt || 0.016)); this.pos.add(mv); }
    this.pos.x = THREE.MathUtils.clamp(this.pos.x, -148, 148); this.pos.z = THREE.MathUtils.clamp(this.pos.z, -148, 148); this.pos.y = Math.max(0.25, Math.min(80, this.pos.y));
    cam.position.copy(this.pos); cam.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ'); cam.fov += (this.fov - cam.fov) * Math.min(1, (dt || 0.016) * 14); cam.updateProjectionMatrix();
    g.player.c.root.visible = !this.hidePlayer;
  }
  async shoot() {
    const g = this.g, q = this.q; const ui = this.root; ui.style.visibility = 'hidden'; const fl = q('.pm-flash'); fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go'); g.sfx.shutter && g.sfx.shutter();
    g.canvas.style.filter = ''; if (g.photoPass) g.photoPass.enabled = false; // the saved pixels get the filter once, below
    g.applyCamera && g.applyCamera(); g.updateCamera(0); g.renderFrame(0.016);
    const src = g.canvas, w = src.width, h = src.height, c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.drawImage(src, 0, 0, w, h);
    ui.style.visibility = ''; this.setFilter(this.fi);
    applyFilterPixels(x, w, h, FILTERS[this.fi]);
    x.font = `700 ${Math.round(h * 0.022)}px "Barlow Condensed", sans-serif`; x.fillStyle = 'rgba(255,255,255,.7)'; x.textAlign = 'right'; x.shadowColor = 'rgba(0,0,0,.7)'; x.shadowBlur = 6; x.fillText('SWAT: URBAN SIEGE', w - h * 0.03, h - h * 0.03);
    const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.92)); if (!blob) return;
    const th = document.createElement('canvas'); th.width = 320; th.height = Math.round(320 * h / w); th.getContext('2d').drawImage(c, 0, 0, th.width, th.height);
    const rec = { id: Date.now(), blob, thumb: th.toDataURL('image/jpeg', 0.7), w, h, filter: FILTERS[this.fi].name }; this.last = rec; await Gallery.put(rec); this.refreshThumb();
    this.toast('PHOTO SAVED TO GALLERY');
    if (this.g.settings.autoSavePhoto) this.save(rec);
  }
  toast(t) { const g = this.g; if (g.hud && g.hud.toast) g.hud.toast(t); else if (g.phone) g.phone.toast(t); }
  async refreshThumb() { const all = await Gallery.all(); const t = this.q('.pm-thumb'); t.style.backgroundImage = all[0] ? `url(${all[0].thumb})` : ''; t.classList.toggle('empty', !all[0]); }
  async openGallery() {
    const q = this.q, all = await Gallery.all(), grid = q('.pm-gg'); q('.pm-gal').classList.remove('hidden'); q('.pm-gv').classList.add('hidden'); grid.innerHTML = '';
    if (!all.length) grid.innerHTML = '<p class="pm-empty">No photos yet. Take one with the shutter.</p>';
    for (const r of all) { const b = document.createElement('button'); b.style.backgroundImage = `url(${r.thumb})`; b.onclick = () => this.view(r); grid.appendChild(b); }
  }
  view(r) {
    const q = this.q, v = q('.pm-gv'); v.classList.remove('hidden'); if (this.url) URL.revokeObjectURL(this.url); this.url = URL.createObjectURL(r.blob); v.querySelector('img').src = this.url; q('.pm-gn').textContent = `${r.w}\u00d7${r.h} \u00b7 ${r.filter} \u00b7 ${new Date(r.id).toLocaleString()}`;
    v.querySelector('[data-a=save]').onclick = () => this.save(r); v.querySelector('[data-a=del]').onclick = async () => { await Gallery.del(r.id); this.refreshThumb(); this.openGallery(); }; v.querySelector('[data-a=back]').onclick = () => v.classList.add('hidden');
  }
  // Android app: native bridge (MediaStore); browsers: share sheet where files are supported, else a normal download
  async save(r) {
    const name = `swat-siege-${new Date(r.id).toISOString().replace(/[-:T]/g, '').slice(0, 14)}.jpg`;
    try {
      if (window.SwatNative && window.SwatNative.savePhoto) {
        const b64 = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(r.blob); });
        const ok = window.SwatNative.savePhoto(b64, name); this.toast(ok ? 'SAVED TO PICTURES / SWAT SIEGE' : 'COULD NOT SAVE PHOTO'); return;
      }
      // v2.2.1: iPhone / Android browsers: the share sheet (Save Image puts it in Photos); a plain download lands in Files on iOS
      const file = typeof File === 'function' ? new File([r.blob], name, { type: 'image/jpeg' }) : null;
      if (file && navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'SWAT: Urban Siege' }); this.toast('PHOTO SHARED'); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
      const a = document.createElement('a'); a.href = URL.createObjectURL(r.blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 4000); this.toast('PHOTO DOWNLOADED');
    } catch (e) { this.toast('SAVE FAILED'); }
  }
}

export const PHOTO_CSS = `
#photoui { position: fixed; inset: 0; z-index: 66; pointer-events: none; font-family: var(--font); color: #fff; }
#photoui.hidden { display: none; }
#photoui button { pointer-events: auto; font: inherit; color: #fff; cursor: pointer; }
.pm-grid { position: absolute; inset: 0; opacity: 0; transition: opacity .2s; background: linear-gradient(90deg, transparent 33.2%, rgba(255,255,255,.35) 33.3%, transparent 33.5%, transparent 66.5%, rgba(255,255,255,.35) 66.6%, transparent 66.8%), linear-gradient(0deg, transparent 33.2%, rgba(255,255,255,.35) 33.3%, transparent 33.5%, transparent 66.5%, rgba(255,255,255,.35) 66.6%, transparent 66.8%); }
.pm-grid.on { opacity: 1; }
.pm-flash { position: absolute; inset: 0; background: #fff; opacity: 0; } .pm-flash.go { animation: pmflash .38s ease-out; } @keyframes pmflash { 0% { opacity: .85; } 100% { opacity: 0; } }
.pm-x { position: absolute; top: max(12px, env(safe-area-inset-top)); left: max(12px, env(safe-area-inset-left)); width: 40px; height: 40px; border-radius: 50%; border: 0; background: rgba(12,14,18,.62); backdrop-filter: blur(8px); font-size: 17px; z-index: 3; pointer-events: auto; }
.pm-top { position: absolute; top: max(12px, env(safe-area-inset-top)); left: calc(max(12px, env(safe-area-inset-left)) + 50px); right: calc(max(12px, env(safe-area-inset-right)) + 50px); display: flex; justify-content: center; }
.pm-filters { display: flex; gap: 6px; overflow-x: auto; max-width: 100%; padding: 4px; scrollbar-width: none; pointer-events: auto; background: rgba(12,14,18,.5); backdrop-filter: blur(8px); border-radius: 24px; }
.pm-filters::-webkit-scrollbar { display: none; }
.pm-filters button { flex: 0 0 auto; border: 0; background: transparent; padding: 7px 13px; border-radius: 20px; font-size: 13px; letter-spacing: .14em; font-weight: 700; opacity: .8; } .pm-filters button.on { background: #f1ede2; color: #14161a; opacity: 1; }
.pm-side { position: absolute; right: max(14px, env(safe-area-inset-right)); top: 50%; transform: translateY(-50%); width: 148px; padding: 12px 14px; border-radius: 16px; background: rgba(12,14,18,.58); backdrop-filter: blur(10px); display: flex; flex-direction: column; gap: 10px; pointer-events: auto; font-size: 11px; letter-spacing: .2em; }
.pm-side label { display: flex; flex-direction: column; gap: 2px; opacity: .85; } .pm-side input { width: 100%; accent-color: #e4c45a; }
.pm-t { border: 1px solid rgba(255,255,255,.22); background: rgba(255,255,255,.06); border-radius: 9px; padding: 7px 4px; font-size: 11px; letter-spacing: .14em; font-weight: 700; } .pm-t.on { background: #e4c45a; color: #14161a; border-color: transparent; }
.pm-bot { position: absolute; bottom: max(14px, env(safe-area-inset-bottom)); left: 0; right: 0; display: flex; align-items: center; justify-content: center; }
.pm-shutter { width: 74px; height: 74px; border-radius: 50%; border: 4px solid #fff; background: transparent; padding: 0; display: grid; place-items: center; transition: transform .1s; } .pm-shutter i { width: 56px; height: 56px; border-radius: 50%; background: #fff; transition: transform .1s; } .pm-shutter:active i { transform: scale(.84); }
.pm-thumb { position: absolute; left: max(20px, env(safe-area-inset-left)); bottom: 0; width: 58px; height: 58px; border-radius: 12px; border: 2px solid #fff; background: #20242a center/cover; } .pm-thumb.empty { opacity: .45; }
.pm-hint { position: absolute; bottom: 86px; left: 0; right: 0; text-align: center; font-size: 11px; letter-spacing: .2em; opacity: .75; text-shadow: 0 1px 4px #000; pointer-events: none; }
.pm-pad { position: absolute; left: max(18px, env(safe-area-inset-left)); bottom: 88px; display: grid; grid-template-columns: repeat(3, 48px); grid-auto-rows: 48px; gap: 6px; } .pm-pad button { border-radius: 12px; border: 0; background: rgba(12,14,18,.6); backdrop-filter: blur(8px); font-size: 14px; padding: 0; touch-action: none; }
.pm-pad button:nth-child(1) { grid-column: 2; } .pm-pad button:nth-child(2) { grid-column: 1; grid-row: 2; } .pm-pad button:nth-child(3) { grid-column: 2; grid-row: 2; } .pm-pad button:nth-child(4) { grid-column: 3; grid-row: 2; } .pm-pad .ud { font-size: 11px; letter-spacing: .1em; } .pm-pad .ud:nth-child(5) { grid-column: 1; grid-row: 1; } .pm-pad .ud:nth-child(6) { grid-column: 3; grid-row: 1; }
.pm-gal { position: absolute; inset: 0; background: rgba(8,10,13,.94); backdrop-filter: blur(6px); display: flex; flex-direction: column; pointer-events: auto; padding: max(12px, env(safe-area-inset-top)) 18px 18px; }
.pm-gal.hidden { display: none; } .pm-gh { display: flex; align-items: center; justify-content: space-between; font-family: var(--disp); font-size: 24px; letter-spacing: .14em; margin-bottom: 10px; } .pm-gx { border: 0; background: rgba(255,255,255,.1); width: 38px; height: 38px; border-radius: 50%; font-size: 15px; }
.pm-gg { flex: 1; overflow-y: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; align-content: start; } .pm-gg button { aspect-ratio: 16 / 9; border: 0; border-radius: 10px; background: #20242a center/cover; } .pm-empty { opacity: .6; letter-spacing: .08em; }
.pm-gv { position: absolute; inset: 0; background: #07090b; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 14px; } .pm-gv.hidden { display: none; } .pm-gv img { max-width: 100%; max-height: calc(100% - 100px); border-radius: 8px; box-shadow: 0 10px 40px rgba(0,0,0,.6); -webkit-touch-callout: default; user-select: auto; }
.pm-ga { display: flex; gap: 10px; } .pm-ga button { border: 0; border-radius: 24px; padding: 10px 24px; font-weight: 700; letter-spacing: .14em; background: rgba(255,255,255,.12); } .pm-ga button[data-a=save] { background: #e4c45a; color: #14161a; } .pm-gn { opacity: .55; letter-spacing: .1em; }
body.photomode #hud, body.photomode #touch { display: none !important; }
@media (max-height: 460px) { .pm-side { width: 124px; padding: 8px 10px; gap: 6px; } .pm-shutter { width: 62px; height: 62px; } .pm-shutter i { width: 46px; height: 46px; } .pm-hint { display: none; } .pm-pad { bottom: 74px; } }
`;
