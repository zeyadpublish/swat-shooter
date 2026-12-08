// v2.1 time of day. The map's own env (maps.js) is the "15:00" look; the phone's slider re-lights it for any hour.
// applyEnv() calls tod.apply() last, so every map reload / quality change keeps the chosen hour.
// v2.2 hooks: tod.weather (id), tod.weatherMods() returns light / fog multipliers a weather system can fill in.
import * as THREE from 'three';
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const _c = new THREE.Color(), _c2 = new THREE.Color();
export const WEATHERS = [
  { id: 'clear', name: 'Clear', ready: true },
  { id: 'overcast', name: 'Overcast', ready: true }, { id: 'rain', name: 'Rain', ready: true },
  { id: 'fog', name: 'Fog', ready: true }, { id: 'sand', name: 'Sandstorm', ready: true },
];
export class TimeOfDay {
  constructor(g) { this.g = g; this.hour = 15; this.custom = false; this.flow = false; this.weather = 'clear'; this.base = null; }
  clockText() { const h = this.hour, hh = Math.floor(h) % 24, mm = Math.floor((h - Math.floor(h)) * 60); return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0'); }
  label() { const h = this.hour; return h < 4.5 || h >= 21 ? 'Night' : h < 7 ? 'Dawn' : h < 11 ? 'Morning' : h < 16 ? 'Day' : h < 18.5 ? 'Afternoon' : 'Dusk'; }
  set(h) { this.hour = ((h % 24) + 24) % 24; this.custom = true; this.g.applyEnv(); }
  reset() { this.custom = false; this.hour = 15; this.g.applyEnv(); }
  setWeather(id) { const w = id === 'auto' || WEATHERS.find(x => x.id === id); if (!w || w.ready === false) return false; return this.g.weather ? this.g.weather.setPref(id) : false; } // v2.2: the weather system owns the choice (settings.weather)
  weatherMods() { return { light: 1, fog: 1, tint: null }; }
  update(dt) { if (this.flow && this.g.state === 'playing' && !this.g.phoneOpen) { this.hour = (this.hour + dt / 60) % 24; this.custom = true; this.acc = (this.acc || 0) + dt; if (this.acc > 2) { this.acc = 0; this.g.applyEnv(); } } }
  // called at the end of Game.applyEnv (scene lights already hold the map's values)
  apply() {
    const g = this.g, e = g.world && g.world.env; if (!e || !g.sun) return;
    if (!g.sunOffset0 || g.sunOffsetMap !== g.world) { g.sunOffset0 = g.sunOffset0 && g.sunOffsetMap === g.world ? g.sunOffset0 : g.sunOffset.clone(); g.sunOffsetMap = g.world; }
    if (!this.custom) { g.sunOffset.copy(g.sunOffset0); if (this.wasCustom) { this.wasCustom = false; g.renderer.toneMappingExposure = g.settings.hdr === false ? 0.9 : 1.0; } return; }
    this.wasCustom = true;
    const h = this.hour, el = Math.sin((h - 6) / 12 * Math.PI); // -1..1, 0 at 06:00 and 18:00
    const day = sm(-0.12, 0.55, el), L = 0.3 + 0.7 * Math.pow(day, 0.55), gold = Math.exp(-Math.pow((el - 0.1) / 0.24, 2)), night = 1 - sm(-0.25, 0.04, el);
    const wm = this.weatherMods(), vo = g.vis && g.vis.on, vu = vo && g.vis.ultra, vk = { s: vo ? (vu ? 1.22 : 1.1) : 1, h: vo ? (vu ? 0.8 : 0.9) : 1, f: vu ? 0.9 : 1 };
    // sun / moon
    const warm = _c.set(e.sun).lerp(_c2.set(0xff8d4a), gold * 0.75);
    const moon = _c2.set(0x8ba6ff);
    g.sun.color.copy(warm).lerp(moon, night);
    g.sun.intensity = (e.sunI * (0.18 + 0.82 * day) * (1 - 0.35 * gold) * (1 - night) + 0.5 * night) * wm.light * vk.s;
    const base = g.sunOffset0, len = base.length(), az = Math.atan2(base.x, base.z);
    const elev = night > 0.5 ? 0.72 : THREE.MathUtils.lerp(0.14, 1.05, Math.max(0, el) ** 0.8);
    g.sunOffset.set(Math.sin(az) * Math.cos(elev), Math.sin(elev), Math.cos(az) * Math.cos(elev)).multiplyScalar(len);
    // sky fill, bounce, environment, background
    const hs = g.hemi; hs.intensity = e.hemiI * L * 1.05 * wm.light * vk.h;
    hs.color.set(e.hemiSky).lerp(_c2.set(0x1a2748), night * 0.85).lerp(_c2.set(0xffb27a), gold * 0.35);
    hs.groundColor.set(e.hemiGround).lerp(_c2.set(0x0a0e18), night * 0.8);
    if (g.fill) { g.fill.intensity = (e.fillI ?? 0.8) * (0.3 + 0.7 * day); g.fill.color.set(e.fillC ?? 0xffe4c8).lerp(_c2.set(0x5a78d0), night); }
    g.scene.environmentIntensity = e.envI * (0.12 + 0.88 * Math.pow(day, 0.6)) * wm.light * (1 - 0.2 * night); g.scene.backgroundIntensity = e.bgI * (0.14 + 0.86 * Math.pow(day, 0.5)) * (0.9 + 0.1 * wm.light);
    g.renderer.toneMappingExposure = (g.settings.hdr === false ? 0.9 : 1.0) * (1 + 0.65 * night + 0.2 * gold);
    const fc = (e.fogTint != null ? new THREE.Color(e.fogTint) : g.baseFog.clone());
    fc.multiplyScalar(0.12 + 0.88 * day).lerp(_c2.set(0x0d1426), night * 0.6).lerp(_c2.set(0xd88a58), gold * 0.25); g.scene.fog.color.copy(fc); g.scene.fog.density = e.fogD * vk.f * wm.fog * (1 + night * 0.25);
  }
}
