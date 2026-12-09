// Opening splash: plays the intro, loops the loader until the app is ready. Runs right after #splash is in the page.
(function () {
  var s = document.getElementById('splash'), intro = s.querySelector('.intro'), loop = s.querySelector('.loop');
  var done = false, looping = false;
  var ready = function () { return document.body.dataset.auth !== 'wait'; }; // app.js sets "in" or "out"
  function hide() { if (done) return; done = true; s.classList.add('out'); setTimeout(function () { s.remove(); }, 400); }
  function next() { // after the intro: leave, or loop the loader until the app is ready
    if (done || looping) return;
    if (ready()) return hide();
    looping = true;
    loop.addEventListener('playing', function () { s.classList.add('looping'); }, { once: true });
    loop.addEventListener('error', hide, true);
    var p = loop.play(); if (p && p.catch) p.catch(hide);
    new MutationObserver(function () { if (ready()) hide(); }).observe(document.body, { attributes: true, attributeFilter: ['data-auth'] });
    setTimeout(hide, 15000); // safety net
  }
  var ptr = false; try { ptr = sessionStorage.getItem('bukas.ptr'); sessionStorage.removeItem('bukas.ptr'); } catch (e) {}
  if (ptr || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) { s.remove(); return; } // pull-to-refresh reload: no splash
  intro.addEventListener('timeupdate', function () { // still loading halfway through: fetch the loop now
    if (intro.currentTime > 0.8 && !ready() && loop.preload !== 'auto') { loop.preload = 'auto'; loop.load(); }
  });
  intro.addEventListener('ended', next);
  intro.addEventListener('error', next, true); // a <source> failed to load
  s.addEventListener('click', hide);
  setTimeout(next, 3000); // never wait on a slow intro
  var p = intro.play && intro.play(); if (p && p.catch) p.catch(hide); // autoplay blocked (e.g. iOS Low Power Mode)
})();
