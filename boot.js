// Runs before the page paints (plain script, not a module): apply the saved look, and self-heal after an update.
// The default look is Fancy + Starry night + Dither. Once (doo.look2): anyone still on the old default (Original + Default, no background) moves to it;
// a look someone picked stays. The style's web font starts loading here so the opening splash already uses it.
try{var d=document.documentElement,L=localStorage,t=L.getItem('doo.theme'),st=L.getItem('doo.style'),bg=L.getItem('doo.bg');
if(!L.getItem('doo.look2')){if((!t||t==='default')&&(!st||st==='original')&&(!bg||bg==='none')){t='starry';st='fancy';L.setItem('doo.bg','dither')}L.setItem('doo.look2','1')}
t=t||'starry';st=st||'fancy';if(t==='pixel'){t='retro';st='pixel'}d.dataset.theme=t;d.dataset.style=st;
var cc=L.getItem('doo.themecss');if(t.indexOf('c-')===0&&cc){var cs=document.createElement('style');cs.id='custBoot';cs.textContent=cc;document.head.appendChild(cs)} // a custom color theme
var fo={pixel:'Pixelify+Sans:wght@500',fancy:'Outfit:wght@300;400;500;600',brutal:'Archivo:wght@500;600;700;800',industrial:'JetBrains+Mono:wght@400;500;700',clay:'Nunito:wght@500;600;700;800',notebook:'Patrick+Hand',terminal:'IBM+Plex+Mono:wght@400;500;600',magazine:'Newsreader:opsz,wght@6..72,400;6..72,500&family=Instrument+Sans:wght@400;500;600'}[st];
if(fo&&!document.getElementById('font-'+st)){var k=document.createElement('link');k.id='font-'+st;k.rel='stylesheet';k.href='https://fonts.googleapis.com/css2?family='+fo+'&display=swap';document.head.appendChild(k)}}catch(e){}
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
