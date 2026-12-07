// Install button (New Bot): "INSTALL" on the menus. Android/desktop Chrome uses the native install prompt;
// iPhone/iPad Safari shows how to Add to Home Screen. Hidden in the installed app, the native APK/exe, and during gameplay.
(() => {
  const standalone = matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
  const native = !!(window.Capacitor || window.Neutralino || window.NL_PORT);
  if (standalone || native) return;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let deferred = null;
  const css = document.createElement('style');
  css.textContent = `#swat-install{position:fixed;bottom:max(14px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);z-index:9999;display:none;align-items:center;gap:8px;padding:8px 16px;border-radius:8px;border:1px solid #f2c14e;background:rgba(10,12,15,.85);color:#f2c14e;font:600 14px/1 'Rajdhani',system-ui,sans-serif;letter-spacing:.12em;cursor:pointer}
#swat-install.show{display:flex}
#swat-install-tip{position:fixed;inset:0;z-index:10000;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.7)}
#swat-install-tip.show{display:flex}
#swat-install-tip>div{max-width:420px;margin:16px;padding:18px 20px;border-radius:12px;background:#12161b;border:1px solid #f2c14e;color:#e8e8e8;font:15px/1.5 system-ui,sans-serif}
#swat-install-tip h4{margin:0 0 8px;color:#f2c14e;letter-spacing:.1em}
#swat-install-tip b{color:#f2c14e}#swat-install-tip button{margin-top:12px;padding:8px 18px;border-radius:8px;border:0;background:#f2c14e;color:#111;font-weight:700}`;
  document.head.appendChild(css);
  const btn = document.createElement('button'); btn.id = 'swat-install'; btn.type = 'button'; btn.textContent = '⬇ INSTALL GAME';
  const tip = document.createElement('div'); tip.id = 'swat-install-tip';
  tip.innerHTML = '<div><h4>INSTALL ON IPHONE</h4>1. Tap the <b>Share</b> button in Safari (the square with the arrow).<br>2. Scroll down and tap <b>Add to Home Screen</b>.<br>3. Open <b>SWAT Siege</b> from your home screen for full screen.<br><button type="button">GOT IT</button></div>';
  tip.addEventListener('click', (e) => { if (e.target === tip || e.target.tagName === 'BUTTON') tip.classList.remove('show'); });
  const mount = () => { document.body.appendChild(btn); document.body.appendChild(tip); };
  document.readyState === 'loading' ? addEventListener('DOMContentLoaded', mount) : mount();
  let can = ios;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; can = true; sync(); });
  addEventListener('appinstalled', () => { can = false; deferred = null; sync(); });
  btn.addEventListener('click', async () => {
    if (deferred) { deferred.prompt(); try { await deferred.userChoice; } catch (_) {} deferred = null; can = ios; sync(); }
    else if (ios) tip.classList.add('show');
  });
  const playing = () => { const h = document.getElementById('hud'); return h && !h.classList.contains('hidden'); };
  function sync() { btn.classList.toggle('show', can && !playing()); }
  setInterval(sync, 700); sync();
})();
