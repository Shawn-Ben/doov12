// Runs before the page paints (plain script, not a module): apply the saved look, and self-heal after an update.
// The default look is Fancy + Starry night + Dither. Once (doo.look2): anyone still on the old default (Original + Default, no background) moves to it;
// a look someone picked stays. The style's web font starts loading here so the opening splash already uses it.
try{var d=document.documentElement,L=localStorage,t=L.getItem('doo.theme'),st=L.getItem('doo.style'),bg=L.getItem('doo.bg');
if(!L.getItem('doo.look2')){if((!t||t==='default')&&(!st||st==='original')&&(!bg||bg==='none')){t='starry';st='fancy';L.setItem('doo.bg','dither')}L.setItem('doo.look2','1')}
t=t||'starry';st=st||'fancy';if(t==='pixel'){t='retro';st='pixel'}
// Light or dark is its own switch (doo.lux). The first time, it starts as whatever the saved color already was
var lx=L.getItem('doo.lux');if(lx!=='dark'&&lx!=='light'){lx=/^(dark|night|starry|retro)$|^c-.*-d$/.test(t)?'dark':'light';L.setItem('doo.lux',lx)}d.dataset.lux=lx;
if(t==='dark')t='default';else if(/^c-.*-d$/.test(t))t=t.slice(0,-1)+'l';
d.dataset.theme=t;d.dataset.style=st;
var cc=L.getItem('doo.themecss');if(cc){var cs=document.createElement('style');cs.id='custBoot';cs.textContent=cc;document.head.appendChild(cs)} // a custom color, or a color's other version
// The style's own font, and the one picked by hand (doo.font) if there is one
var ft=L.getItem('doo.font')||'';if(ft)d.dataset.font=ft;
var fo={pixel:'Pixelify+Sans:wght@500',fancy:'Outfit:wght@300;400;500;600',brutal:'Archivo:wght@500;600;700;800',industrial:'JetBrains+Mono:wght@400;500;700',clay:'Nunito:wght@500;600;700;800',notebook:'Patrick+Hand',terminal:'IBM+Plex+Mono:wght@400;500;600',magazine:'Newsreader:opsz,wght@6..72,400;6..72,500&family=Instrument+Sans:wght@400;500;600',robotic:'Chakra+Petch:wght@500;600;700',futuristic:'Michroma&family=Exo+2:wght@400;500;600;700',neon:'Tilt+Neon&family=Quicksand:wght@500;600;700',gothic:'Pirata+One&family=EB+Garamond:wght@500;600;700',manga:'Bangers&family=Comic+Neue:wght@700'};
[st,ft].forEach(function(f){if(!fo[f]||document.getElementById('font-'+f))return;var k=document.createElement('link');k.id='font-'+f;k.rel='stylesheet';k.href='https://fonts.googleapis.com/css2?family='+fo[f]+'&display=swap';document.head.appendChild(k)})}catch(e){}
(function () { // Self-heal: right after an update, an old offline copy can mix old scripts with the new page. If the app fails to start, reload once on the new version.
  var failed = false, sw = navigator.serviceWorker;
  addEventListener('error', function (e) { if (e.filename && e.filename.indexOf(location.origin) === 0) failed = true; });
  if (!sw) return;
  function go() { try { if (sessionStorage.getItem('bukas.heal')) return; sessionStorage.setItem('bukas.heal', '1'); sessionStorage.setItem('bukas.ptr', '1'); } catch (e) {} location.reload(); }
  var had = !!sw.controller; // false on the very first visit: that worker isn't an update
  sw.addEventListener('controllerchange', function () {
    if (failed) return go();
    if (had) { window.bukasNew = true; dispatchEvent(new Event('bukasnew')); } // update.js picks the moment to refresh
    had = true;
  });
  setTimeout(function () {
    if (!failed) { try { sessionStorage.removeItem('bukas.heal'); } catch (e) {} return; }
    sw.getRegistration().then(function (r) { return r && r.update(); }).catch(function () {});
    setTimeout(go, 3500); // fallback if the new version was already in charge
  }, 1500);
})();
