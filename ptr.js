// Pull to refresh for touch screens (iPhone and Android, browser or installed PWA).
// Pull down from the very top of the page and let go past the line: the app checks for an update, then reloads.
// The page already blocks the browser's own pull-to-refresh (overscroll-behavior: none), so this replaces it.
const PULL = 72, MAX = 120; // px of indicator travel to trigger / at most
const BLOCK = 'dialog[open], .menu:not([hidden]), .sp:not([hidden]), #splash, input, textarea, select, .crop, .drag-ghost';

if (matchMedia('(pointer: coarse)').matches) {
  const el = document.createElement('div');
  el.id = 'ptr';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></svg>';
  document.body.append(el);

  let y0 = null, x0 = 0, d = 0, armed = false, busy = false;
  const set = px => { d = px; el.style.setProperty('--d', px + 'px'); el.style.setProperty('--p', Math.min(px / PULL, 1)); };
  // true when some scroll box under the finger is not at its top (the pull should scroll it instead)
  const scrolled = t => { for (let n = t; n && n !== document.body; n = n.parentElement) if (n.scrollTop > 0) return true; return false; };
  const reset = () => { y0 = null; armed = false; el.classList.remove('pull', 'go'); el.classList.add('back'); set(0); };

  addEventListener('touchstart', e => {
    if (busy || e.touches.length > 1 || scrollY > 0 || document.body.dataset.auth === 'wait') return;
    const t = e.target;
    if (t.closest?.(BLOCK) || document.querySelector('dialog[open], #splash') || scrolled(t)) return;
    y0 = e.touches[0].clientY; x0 = e.touches[0].clientX;
  }, { passive: true });

  addEventListener('touchmove', e => {
    if (y0 === null) return;
    const dy = e.touches[0].clientY - y0, dx = e.touches[0].clientX - x0;
    if (!d && (dy < 6 || Math.abs(dx) > dy)) { if (dy < -6 || Math.abs(dx) > 10) y0 = null; return; } // not a downward pull
    if (scrollY > 0) return reset();
    el.classList.remove('back'); el.classList.add('pull');
    set(Math.min(MAX, dy * 0.5)); // resistance: the indicator moves at half the finger's speed
    const on = d >= PULL;
    if (on !== armed) { armed = on; el.classList.toggle('go', on); if (on) navigator.vibrate?.(8); }
  }, { passive: true });

  const end = async () => {
    if (y0 === null) return;
    if (!armed) return reset();
    y0 = null; busy = true;
    el.classList.remove('pull'); el.classList.add('back', 'spin'); set(PULL);
    try { // fetch a new app version first, so the reload picks it up
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) {
        await Promise.race([reg.update(), new Promise(r => setTimeout(r, 1500))]);
        if (reg.installing || reg.waiting) // new version found: reload once it's in charge (or after 4 s)
          await new Promise(r => { navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }); setTimeout(r, 4000); });
      }
    } catch {}
    try { sessionStorage.setItem('bukas.ptr', '1'); } catch {} // skip the splash on this reload
    location.reload();
  };
  addEventListener('touchend', end, { passive: true });
  addEventListener('touchcancel', () => { if (y0 !== null && !busy) reset(); }, { passive: true });
}
