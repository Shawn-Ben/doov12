// Automatic refresh. sw.js downloads a new version in the background; the open page is still the old one until it reloads.
// boot.js hears the new version take over (window.bukasNew + a "bukasnew" event), and this picks a moment that interrupts nothing:
//   - right away, if you haven't touched the app since opening it or coming back to it
//   - else when you leave the app, so it's new when you return. Until then a message offers a Refresh button, once
// It always waits while something is in progress (see busy below). You stay on the same page: doo.ui remembers it.
import { $, $$ } from './util.js';

const EVERY = 5 * 60e3; // coming back to the app looks for a new version, at most this often
const seen = el => el.isConnected && el.getClientRects().length > 0;

export function initUpdate({ toast }) {
  const sw = navigator.serviceWorker; if (!sw) return;
  let touched = false, told = false, going = false, iv = 0, looked = Date.now();
  const typed = new Set(); // fields you typed in
  for (const ev of ['pointerdown', 'keydown', 'wheel']) addEventListener(ev, () => { touched = true; }, { capture: true, passive: true });
  addEventListener('input', e => { if (e.target.matches?.('textarea, [contenteditable], input:not([type=checkbox], [type=radio], [type=range])')) typed.add(e.target); }, true);

  const writing = () => {
    if (document.activeElement?.matches('input:not([type=checkbox], [type=radio], [type=range], [type=button]), textarea, select, [contenteditable]')) return true;
    for (const f of typed) if (!f.isConnected) typed.delete(f); else if (seen(f) && (f.value ?? f.textContent).trim()) return true;
    return false;
  };
  const busy = () => !!$('dialog[open]')          // a form or pop-up
    || !$('#tChip').hidden                         // the focus timer: its ringtone needs a tap after a reload
    || !!document.fullscreenElement || $$('.tmfs').some(seen) // full-screen timer or clock
    || ($('#toast').classList.contains('on') && $('#toast').classList.contains('has-act') && !$('#toast').dataset.upd) // an Undo you can still press
    || $$('.editing, .lw.air').some(seen)          // arranging widgets
    || !$('#look').hidden                          // Theme Editor: looks being tried out
    || writing();

  function go() {
    if (going) return; going = true; clearInterval(iv);
    try { sessionStorage.setItem('bukas.upd', Date.now()); sessionStorage.setItem('bukas.ptr', '1'); } catch {} // ptr: no splash this time
    location.reload();
  }
  const justDid = () => { try { return Date.now() - sessionStorage.getItem('bukas.upd') < 20e3; } catch { return false; } }; // never in a loop
  function attempt() {
    if (!window.bukasNew || going || busy() || justDid()) return;
    if (!touched || document.hidden) return go();
    if (!told && !$('#toast').classList.contains('on')) {
      told = true; toast('Bukas has an update', { label: 'Refresh', fn: go });
      const t = $('#toast'); t.dataset.upd = '1'; new MutationObserver((_, o) => { delete t.dataset.upd; o.disconnect(); }).observe(t, { childList: true }); // the next message is not ours
    }
  }
  const pending = () => { attempt(); if (!going) { clearInterval(iv); iv = setInterval(attempt, 1000); } };
  addEventListener('bukasnew', pending); if (window.bukasNew) pending();

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      touched = false;
      if (Date.now() - looked > EVERY) { looked = Date.now(); sw.getRegistration().then(r => r?.update()).catch(() => {}); } // offline: try again next time
    }
    attempt();
  });
}
