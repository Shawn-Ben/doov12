// Runs before the page paints (plain script, not a module): apply the saved look, and self-heal after an update.
try{var d=document.documentElement,t=localStorage.getItem('doo.theme')||'default',st=localStorage.getItem('doo.style')||'original';if(t==='pixel'){t='retro';st='pixel'}d.dataset.theme=t;d.dataset.style=st}catch(e){}
(function () { // Self-heal: right after an update, an old offline copy can mix old scripts with the new page. If the app fails to start, reload once on the new version.
  var failed = false, sw = navigator.serviceWorker;
  addEventListener('error', function (e) { if (e.filename && e.filename.indexOf(location.origin) === 0) failed = true; });
  if (!sw) return;
  function go() { try { if (sessionStorage.getItem('bukas.heal')) return; sessionStorage.setItem('bukas.heal', '1'); sessionStorage.setItem('bukas.ptr', '1'); } catch (e) {} location.reload(); }
  sw.addEventListener('controllerchange', function () { if (failed) go(); });
  setTimeout(function () {
    if (!failed) { try { sessionStorage.removeItem('bukas.heal'); } catch (e) {} return; }
    sw.getRegistration().then(function (r) { return r && r.update(); }).catch(function () {});
    setTimeout(go, 3500); // fallback if the new version was already in charge
  }, 1500);
})();
