// Opening splash: the check draws, the letters pop in, then three dots tick until the app is ready.
// Runs right after #splash is in the page (plain script, not a module).
(function () {
  var s = document.getElementById('splash'); if (!s) return;
  var done = false, started = false;
  var ready = function () { return document.body.dataset.auth !== 'wait'; }; // app.js sets "in" or "out"
  function hide() { if (done) return; done = true; s.classList.add('out'); setTimeout(function () { s.remove(); }, 400); }
  function next() { // after the intro: leave, or tick the dots until the app is ready
    if (done) return;
    if (ready()) return hide();
    s.classList.add('looping');
    new MutationObserver(function () { if (ready()) hide(); }).observe(document.body, { attributes: true, attributeFilter: ['data-auth'] });
    setTimeout(hide, 15000); // safety net
  }
  var ptr = false; try { ptr = sessionStorage.getItem('bukas.ptr'); sessionStorage.removeItem('bukas.ptr'); } catch (e) {}
  if (ptr || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) { s.remove(); return; } // pull-to-refresh reload or reduced motion: no splash
  s.addEventListener('click', hide);
  function go() { if (started) return; started = true; s.classList.add('go'); setTimeout(next, 1500); }
  // Start once the look's font is in (so the letters don't swap mid-bounce), but never wait long
  try {
    var f = getComputedStyle(document.documentElement).getPropertyValue('--font').trim();
    if (f && document.fonts) document.fonts.load('1em ' + f, 'Bukas').then(go, go);
  } catch (e) {}
  setTimeout(go, 700);
})();
