// Opening splash: the check draws, the letters pop in, then three dots tick until the app is ready.
// It leaves as soon as the app is ready: right away if it hasn't started yet, else once the check has drawn (it fades out, so nothing stops mid-stroke).
// Runs right after #splash is in the page (plain script, not a module).
(function () {
  var s = document.getElementById('splash'); if (!s) return;
  var done = false, started = false, t0 = 0;
  var ready = function () { return document.body.dataset.auth !== 'wait'; }; // app.js sets "in" or "out"
  function hide() { if (done) return; done = true; s.classList.add('out'); setTimeout(function () { s.remove(); }, 400); }
  function check() { // the app is ready: go, once the check has drawn
    if (done || !ready()) return;
    var wait = started ? 700 - (Date.now() - t0) : 0;
    if (wait > 0) setTimeout(hide, wait); else hide();
  }
  function next() { // after the intro: leave, or tick the dots until the app is ready
    if (done) return;
    if (ready()) return hide();
    s.classList.add('looping');
  }
  var ptr = false; try { ptr = sessionStorage.getItem('bukas.ptr'); sessionStorage.removeItem('bukas.ptr'); } catch (e) {}
  if (ptr || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) { s.remove(); return; } // pull-to-refresh reload or reduced motion: no splash
  s.addEventListener('click', hide);
  new MutationObserver(check).observe(document.body, { attributes: true, attributeFilter: ['data-auth'] });
  setTimeout(hide, 15000); // safety net
  function go() { if (started || done) return; started = true; t0 = Date.now(); s.classList.add('go'); setTimeout(next, 1500); }
  // Start once the look's font is in (so the letters don't swap mid-bounce), but never wait long
  try {
    var f = getComputedStyle(document.documentElement).getPropertyValue('--font').trim();
    if (f && document.fonts) document.fonts.load('1em ' + f, 'Bukas').then(go, go);
  } catch (e) {}
  setTimeout(go, 700);
})();
