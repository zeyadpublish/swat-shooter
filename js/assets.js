// Asset set selection (v1.8.1: chosen by the QUALITY TIER, not by the device alone).
// Tier comes from the texture quality setting (low / med / high / ultra). LOW and MED on a phone use the shrunk set:
//   browser: assets-mobile/   (1K HDR, textures <= 1024 px, decimated props)      Android app: assets/ (the same shrunk set)
// HIGH and ULTRA on a phone use the full-detail set:
//   browser: assets/          (full facades, props, 2K ground textures, HDR)      Android app: assets-hq/ (shipped next to assets/)
// Desktop always uses assets/. Override with ?assets=mobile or ?assets=desktop. Game calls initAssets(tier) before loading anything.
import { isTouchDevice } from './touch.js';
const p = new URLSearchParams(location.search);
const native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const touch = isTouchDevice();
export const tierOfTexQ = (q) => ({ low: 'low', medium: 'med', high: 'high', ultra: 'ultra' }[q] || 'high');
export const isHiTier = (t) => t === 'high' || t === 'ultra';
export let TIER = 'low', MOBILE_ASSETS = false, HQ_ASSETS = false, ASSET_DIR = 'assets/';
const HQ_CATS = /^(city|tex|hdr|chars|props)\//;
export function initAssets(tier) {
  TIER = tier; const hi = isHiTier(tier), f = p.get('assets');
  if (f === 'mobile') { MOBILE_ASSETS = true; HQ_ASSETS = false; }
  else if (f === 'desktop') { MOBILE_ASSETS = false; HQ_ASSETS = true; }
  else if (native) { MOBILE_ASSETS = false; HQ_ASSETS = hi; }
  else { MOBILE_ASSETS = touch && !hi; HQ_ASSETS = !MOBILE_ASSETS; }
  ASSET_DIR = MOBILE_ASSETS ? 'assets-mobile/' : 'assets/';
}
initAssets('low'); MOBILE_ASSETS = p.get('assets') === 'mobile' || (p.get('assets') !== 'desktop' && !native && touch); ASSET_DIR = MOBILE_ASSETS ? 'assets-mobile/' : 'assets/';
export const asset = (path) => {
  const rel = path.replace(/^assets\//, '');
  if (native && HQ_ASSETS && !p.get('assets') && HQ_CATS.test(rel)) return 'assets-hq/' + rel; // the Android app ships the full set beside the shrunk one
  return ASSET_DIR + rel;
};
