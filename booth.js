// Photobooth of the month (Love page): one photo strip per month, hung on a line. A month counts only once it has a photo.
//   love/{pairId}/items/booth-YYYY-MM   kind item, sec "booth": photo, date (a day in that month), note
//   One item per month for the two of you, so it can't be counted twice.
// Photobooth Wrapped plays a year back like a story and ends on a poster to save.
// The theme (boothlook.js) is one more item, "booth-look": { look, color, photo, dim }. It's shared, so you both see the same booth.
import { $, $$, esc, fmt, IMG, MONTHS, T, ymd, parse } from './util.js';
import { squeeze } from './crop.js';
import { LOOK_IDS, MONO_COLORS, lookOf, lookName, lookVars, lookFonts, lookPhoto, paint, lights, tilt, drawPoster, makePoster } from './boothlook.js';

const pad = n => String(n).padStart(2, '0');
const mName = m => MONTHS[m], mShort = m => MONTHS[m].slice(0, 3);
// Photos are shrunk so a whole year stays light: 150 KB at most
const small = c => squeeze(c, 200000, [[1400, .8], [1200, .74], [1100, .7], [950, .66], [800, .6], [640, .55]]);

// api: from app.js · love: { items(), look(), save(item), del(id), names(), render() }
export function initBooth(api, love) {
  const { S, show, close, busy, toast } = api;
  let y = T.today.getFullYear(), ed = null, prep = 0;
  const nowM = () => ymd(T.today).slice(0, 7), look = () => lookOf(love.look());

  // The year's strips, by month (0-11)
  const year = (yr = y) => {
    const out = new Map();
    for (const x of love.items()) if (/^\d{4}-\d{2}-\d{2}$/.test(x.date || '') && +x.date.slice(0, 4) === yr && IMG.test(x.photo || '')) out.set(+x.date.slice(5, 7) - 1, x);
    return new Map([...out].sort((a, b) => a[0] - b[0]));
  };

  // ---------- The widget ----------
  function tile(size) {
    const yr = T.today.getFullYear(), have = year(yr), n = have.size, m = T.today.getMonth(), done = have.has(m);
    const now = `${mName(m)}: ${done ? 'done ✓' : 'not yet'}`;
    if (size === 'small') return `<span class="lw-n">${n}<i>/12</i></span><span class="lw-s">${now}</span>`;
    const strip = k => (have.has(k) ? `<i class="on"><img src="${have.get(k).photo}" alt=""></i>` : `<i class="${k === m ? 'now' : ''}"></i>`);
    return `<span class="lw-s">${n}/12 · ${now}</span><span class="lw-strips">${MONTHS.map((_, k) => strip(k)).join('')}</span>`;
  }

  // ---------- The strip wall ----------
  function wall() {
    const L = look(); lookFonts(L); requestAnimationFrame(watchWall);
    const have = year(), n = have.size, end = T.today.getFullYear();
    const arrow = (d, l) => `<button type="button" class="ic" data-by="${d}" aria-label="${l} year"${(d > 0 ? y >= end : y <= 2000) ? ' disabled' : ''}><svg class="arw${d < 0 ? ' l' : ''}" aria-hidden="true"><use href="#i-arw"/></svg></button>`;
    const cell = m => {
      const x = have.get(m), id = `${y}-${pad(m + 1)}`;
      const lean = `--r:${tilt(L, m)}deg`;
      if (x) return `<li><button type="button" class="plain bt-s" data-bt="${id}" style="${lean}" aria-label="${mName(m)} ${y}, see the photo"><img src="${x.photo}" alt=""><b>${mShort(m)}</b></button></li>`;
      // No photo yet: an empty strip with four blank frames
      const later = id > nowM(), now = id === nowM();
      return `<li><button type="button" class="plain bt-s no${now ? ' now' : ''}" data-bt="${id}" style="${lean}"${later ? ' disabled' : ''} aria-label="${later ? `${mName(m)} ${y} isn't here yet` : `Add the photo for ${mName(m)} ${y}`}"><span class="bt-f" aria-hidden="true"><i></i><i></i><i></i><i></i></span>${later ? '' : '<span class="bt-add" aria-hidden="true">+</span>'}<b>${mShort(m)}</b></button></li>`;
    };
    // Twelve bulbs, one per month: a month's bulb lights up once it has a photo
    const bulbs = MONTHS.map((_, m) => `<i class="${have.has(m) ? 'on' : ''}" style="--d:${(1 - ((m - 5.5) / 6) ** 2).toFixed(3)}"></i>`).join('');
    return `<section class="lv-card bt" data-kind="booth" data-look="${L.id}" data-lit="${L.lights}" data-v="${esc(love.look()?.at || 0)}" style="${lookVars(L)}"><canvas class="bt-bg" aria-hidden="true"></canvas>
      <div class="bt-lights" aria-hidden="true"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M0 0Q50 200 100 0" fill="none" vector-effect="non-scaling-stroke"/></svg>${bulbs}</div>
      <h3>Photobooth of the month</h3>
      <div class="lv-wrn">${arrow(-1, 'Previous')}<b aria-live="polite">${y}</b>${arrow(1, 'Next')}</div>
      <div class="bt-row"><p class="bt-n" aria-label="${n} of 12 months"><b>${n}</b>/12</p><button type="button" class="plain bt-th" data-bl><svg aria-hidden="true"><use href="#i-brush"/></svg>Theme</button></div>
      <ul class="bt-wall">${MONTHS.map((_, m) => cell(m)).join('')}</ul>
      <button type="button" class="plain bt-tkt" data-bw${n ? '' : ' disabled'}><b>Photobooth Wrapped</b><span>${n ? `Admit two · ${y}` : 'Opens with your first photo'}</span></button>
      <p class="hint">${n === 12 ? 'All 12 months. What a year 💕' : n ? `Each photo ${L.lights ? 'lights up a bulb' : 'fills a dot'}.` : `Tap a month to hang your first strip. Each photo ${L.lights ? 'lights up a bulb' : 'fills a dot'}.`}</p></section>`;
  }

  // The wall's background is painted to its size, again whenever that changes (photos load, the phone turns)
  const drawWall = () => {
    const s = $('#love .bt'), c = s && $('.bt-bg', s); if (!c || !s.clientWidth) return;
    const L = look(), img = lookPhoto(L, drawWall), d = Math.min(2, devicePixelRatio || 1), W = Math.round(s.clientWidth * d), H = Math.round(s.clientHeight * d), key = [W, H, L.id, L.color, L.dim, L.photo.length, !!img].join();
    if (c.dataset.key === key) return; c.dataset.key = key; c.width = W; c.height = H;
    paint(c.getContext('2d'), W, H, d * Math.min(.62, Math.max(.4, s.clientWidth / 1080)), L, img);
  };
  const ro = new ResizeObserver(drawWall); let seen = null;
  const watchWall = () => { const s = $('#love .bt'); if (s !== seen) { ro.disconnect(); seen = s; if (s) ro.observe(s); } drawWall(); };

  // Clicks on the Love page. true: it was for the photobooth
  function click(t) {
    const a = t.closest('[data-by]');
    if (a) { const d = +a.dataset.by; y += d; love.render(); const b = $(`#love [data-by="${d}"]`); (b?.disabled ? $(`#love [data-by="${-d}"]`) : b)?.focus(); return true; }
    const s = t.closest('[data-bt]'); if (s) { edit(s.dataset.bt); return true; }
    if (t.closest('[data-bw]')) { play(); return true; }
    if (t.closest('[data-bl]')) { theme(); return true; }
    return false;
  }

  // ---------- One month: photo, date, note ----------
  const dlg = $('#btDlg');
  function edit(ym) {
    const [yr, m] = [+ym.slice(0, 4), +ym.slice(5) - 1], x = year(yr).get(m), last = ymd(new Date(yr, m + 1, 0)), today = ymd(T.today);
    ed = { ym, old: x || null, photo: x?.photo || '', src: null, cut: null }; // src: the untouched file, so cropping again loses nothing
    prep++;
    $('#btTitle').textContent = `${mName(m)} ${yr}`; $('#btErr').textContent = '';
    $('#btDate').min = ym + '-01'; $('#btDate').max = last < today ? last : today;
    $('#btDate').value = x?.date || (ym === today.slice(0, 7) ? today : last);
    $('#btNote').value = x?.note || ''; $('#btDel').hidden = !x;
    draw(); show(dlg);
  }
  const draw = () => {
    $('#btPrev').innerHTML = ed.photo ? `<img src="${ed.photo}" alt="Your photobooth photo">` : '<span aria-hidden="true">📸</span>Add your photobooth strip';
    $('#btPick').textContent = ed.photo ? 'Change photo' : 'Choose a photo'; $('#btCrop').hidden = !ed.photo;
  };
  $('#btPrev').onclick = $('#btPick').onclick = () => $('#btIn').click();
  async function crop(src, cut = null) {
    const mine = ++prep; $('#btErr').textContent = '';
    try {
      const r = await api.crop(src, { shapes: ['free', 'strip', 'square', 'tall', 'wide'], cut, title: `Crop ${$('#btTitle').textContent}` });
      if (r && mine === prep) { ed.photo = small(r.canvas); ed.src = src; ed.cut = r.cut; draw(); $('#btPick').focus(); }
    } catch (x) { console.warn(x); if (mine === prep) $('#btErr').textContent = "Couldn't read that photo. Try another one."; }
  }
  $('#btIn').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) crop(f); };
  $('#btCrop').onclick = () => (ed.src ? crop(ed.src, ed.cut) : crop(ed.photo));
  $('#btForm').addEventListener('submit', e => {
    e.preventDefault();
    if (!IMG.test(ed.photo)) { $('#btErr').textContent = 'Add a photo first. The month only counts once it has one.'; return $('#btPick').focus(); }
    const d = $('#btDate').value;
    if (!d.startsWith(ed.ym + '-') || d > ymd(T.today)) { $('#btErr').textContent = `Pick a day in ${$('#btTitle').textContent}${d > ymd(T.today) ? ' that isn\'t in the future' : ''}.`; return $('#btDate').focus(); }
    const was = ed.old, x = { ...(was || {}), id: was?.id || 'booth-' + ed.ym, kind: 'item', sec: 'booth', title: 'Photobooth ' + ed.ym, date: d, photo: ed.photo, note: $('#btNote').value.trim().slice(0, 200), by: was?.by || S.user?.uid, at: was?.at || Date.now() };
    busy($('#btSave'), async () => {
      if (!(await love.save(x))) return;
      close(dlg); if (was) return;
      const n = year(+ed.ym.slice(0, 4)).size; toast(n === 12 ? '12/12! A whole year of photobooths 🎉' : `${n}/12 photobooths 📸`);
    });
  });
  $('#btDel').onclick = async () => {
    const x = ed.old; if (!x || !(await love.del(x.id))) return;
    close(dlg); toast(`${$('#btTitle').textContent} taken down`, { label: 'Undo', fn: () => love.save(x) });
  };

  // ---------- Themes ----------
  const td = $('#bhDlg'); let dr = null, soon = 0; // dr: the look being tried out { look, color, photo, dim, src, cut }
  const blank = m => { // a stand-in strip, so the preview has something to show
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 100; c.height = m % 4 === 3 ? 74 : 306; g.fillStyle = '#fff'; g.fillRect(0, 0, 100, c.height);
    for (let y = 4, i = 0; y < c.height - 20; y += 75, i++) { const l = g.createLinearGradient(0, y, 100, y + 70); l.addColorStop(0, `hsl(${m * 47 + 10} 34% 82%)`); l.addColorStop(1, `hsl(${m * 47 + 34} 32% 68%)`); g.fillStyle = l; g.fillRect(4, y, 92, 67); }
    return { m, i: c };
  };
  let pics = [];
  async function theme() {
    const x = love.look(); dr = { draft: true, look: look().id, color: x?.color || MONO_COLORS[0], photo: x?.photo || '', dim: x?.dim ?? .35, src: null, cut: null };
    $('#bhErr').textContent = ''; pics = Array.from({ length: 7 }, (_, m) => blank(m)); show(td); drawTheme();
    const have = [...year()], mine = dr; if (have.length < 3) return;
    const real = await Promise.all(have.map(async ([m, p]) => { const i = new Image(); i.src = p.photo; await i.decode(); return { m, i }; })).catch(() => null); if (real && mine === dr) { pics = real; preview(); }
  }
  const mini = (c, L, img) => { // one theme's little picture
    const W = c.width = 150, H = c.height = 190, g = c.getContext('2d'); paint(g, W, H, .3, L, img); if (L.lights) lights(g, W, .3, 16);
    for (const [x, m] of [[36, 0], [84, 2]]) { const p = blank(m).i; g.save(); g.translate(x + 17, 110); g.rotate((L.tilt ? tilt(L, m) * 2 : 0) * Math.PI / 180); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 8; g.fillStyle = L.paper; g.fillRect(-19, -56, 38, 118); g.shadowColor = 'transparent'; g.drawImage(p, -16, -53, 32, 98); g.restore(); }
  };
  function drawTheme() {
    if (!dr) return;
    $('#bhList').innerHTML = LOOK_IDS.map(id => `<button type="button" class="plain bh-t" data-lk="${id}" aria-pressed="${id === dr.look}"><canvas aria-hidden="true"></canvas><b>${lookName(id)}</b></button>`).join('');
    for (const b of $$('#bhList [data-lk]')) { const L = lookOf({ ...dr, look: b.dataset.lk }); mini($('canvas', b), L, lookPhoto(L, drawTheme)); }
    $('#bhMono').hidden = dr.look !== 'mono'; $('#bhPhoto').hidden = dr.look !== 'photo';
    $('#bhCols').innerHTML = MONO_COLORS.map(c => `<button type="button" class="plain" data-c="${c}" style="background:${c}" aria-label="Color ${c}" aria-pressed="${c.toLowerCase() === dr.color.toLowerCase()}"></button>`).join('');
    $('#bhCol').value = dr.color.toLowerCase(); $('#bhPick').textContent = dr.photo ? 'Change photo' : 'Choose a photo'; $('#bhCrop').hidden = $('#bhDimRow').hidden = !dr.photo;
    $('#bhDim').value = Math.round(dr.dim * 100); $('#bhDimV').textContent = $('#bhDim').value + '%'; $('#bhOk').disabled = dr.look === 'photo' && !dr.photo;
    preview(); const on = $('#bhList [aria-pressed=true]'), l = $('#bhList'); if (l.scrollWidth > l.clientWidth) l.scrollLeft = on.offsetLeft - l.offsetLeft - (l.clientWidth - on.offsetWidth) / 2;
  }
  const preview = () => { cancelAnimationFrame(soon); soon = requestAnimationFrame(async () => {
    if (!dr) return; const mine = dr, L = lookOf(dr), go = () => { if (mine !== dr || L.id !== dr.look) return; const c = $('#bhPrev'), g = c.getContext('2d'); g.setTransform(.5, 0, 0, .5, 0, 0); drawPoster(g, pics, love.names(), y, lookOf(dr), lookPhoto(L, preview), pics.length); };
    go(); await lookFonts(L); go();
  }); };
  const focusLook = () => $(`#bhList [data-lk="${dr.look}"]`)?.focus({ preventScroll: true });
  $('#bhList').addEventListener('click', e => { const b = e.target.closest('[data-lk]'); if (!b) return; dr.look = b.dataset.lk; $('#bhErr').textContent = ''; drawTheme(); focusLook(); });
  $('#bhCols').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b) return; dr.color = b.dataset.c; drawTheme(); $(`#bhCols [data-c="${dr.color}"]`).focus({ preventScroll: true }); });
  $('#bhCol').addEventListener('input', e => { if (dr) { dr.color = e.target.value; preview(); } });
  $('#bhCol').addEventListener('change', () => dr && drawTheme());
  $('#bhDim').addEventListener('input', e => { dr.dim = e.target.value / 100; $('#bhDimV').textContent = e.target.value + '%'; preview(); });
  async function cropBg(src, cut = null) {
    const mine = dr; $('#bhErr').textContent = '';
    try {
      const r = await api.crop(src, { shapes: ['story', 'free', 'tall', 'square', 'wide'], cut, title: 'Crop your background' });
      if (r && mine === dr) { Object.assign(dr, { photo: squeeze(r.canvas, 260000, [[1600, .78], [1400, .72], [1200, .68], [1000, .62], [800, .55]]), src, cut: r.cut }); drawTheme(); }
    } catch (x) { console.warn(x); $('#bhErr').textContent = "Couldn't read that photo. Try another one."; }
  }
  $('#bhPick').onclick = () => $('#bhIn').click();
  $('#bhIn').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) cropBg(f); };
  $('#bhCrop').onclick = () => (dr.src ? cropBg(dr.src, dr.cut) : cropBg(dr.photo));
  $('#bhForm').addEventListener('submit', e => {
    e.preventDefault(); const was = love.look(), d = dr;
    busy($('#bhOk'), async () => {
      if (!(await love.save({ id: 'booth-look', kind: 'item', sec: 'boothlook', title: 'Photobooth theme', look: d.look, color: d.color, photo: d.photo, dim: d.dim, by: S.user?.uid, at: Date.now() }))) return;
      close(td); love.render(); toast(`${lookName(d.look)} is on`, was ? { label: 'Undo', fn: () => love.save({ ...was, at: Date.now() }) } : { label: 'Undo', fn: () => love.del('booth-look') });
    });
  });
  td.addEventListener('close', () => { if (!td.open) dr = null; }); // open: reopened before this arrived

  // ---------- Photobooth Wrapped ----------
  const wr = $('#btWr'); let slides = [], at = 0, wy = y, poster = null, purl = '';
  async function play() {
    wy = y; const have = year(); if (!have.size) return;
    slides = [{ k: 'start', n: have.size }, ...[...have].map(([m, x]) => ({ k: 'month', m, x })), { k: 'end', n: have.size }];
    poster = null; if (purl) URL.revokeObjectURL(purl); purl = ''; at = 0;
    const L = look(); wr.dataset.look = L.id; wr.style.cssText = lookVars(L); lookFonts(L);
    slideTo(0); show(wr); drawBg(); $('#btNext').focus();
    const mine = slides;
    try {
      const b = await makePoster([...have], love.names(), wy, L); if (mine !== slides) return;
      poster = new File([b], `photobooth-${wy}.jpg`, { type: 'image/jpeg' }); purl = URL.createObjectURL(b);
    } catch (x) { console.warn(x); if (mine === slides) poster = false; }
    if (slides[at].k === 'end') slideTo(at);
  }
  const drawBg = () => {
    if (!wr.open) return;
    const c = $('#btBg'), d = Math.min(2, devicePixelRatio || 1); c.width = wr.clientWidth * d; c.height = wr.clientHeight * d;
    const k = d * Math.min(.62, Math.max(.4, wr.clientWidth / 1080)), L = look(), g = c.getContext('2d'); paint(g, c.width, c.height, k, L, lookPhoto(L, drawBg));
    if (L.lights) lights(g, c.width, k, $('#btBars').getBoundingClientRect().bottom * d + 26 * k);
  };
  addEventListener('resize', drawBg);
  function slideTo(i) {
    if (i < 0) return; if (i >= slides.length) return close(wr);
    at = i; const s = slides[i]; wr.dataset.k = s.k;
    $('#btBars').innerHTML = slides.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('');
    $('#btSlide').innerHTML = s.k === 'start' ? `<div class="bw-in"><span>Your ${wy} in</span><b class="bw-big">${s.n}</b><span>photobooth${s.n === 1 ? '' : 's'}</span></div>`
      : s.k === 'month' ? `<h2>${mName(s.m)}</h2><p>${fmt(parse(s.x.date), { month: 'short', day: 'numeric' })}${s.x.note ? ` · ${esc(s.x.note)}` : ''}</p><div class="bw-strip" style="--r:${tilt(look(), s.m) * 1.6}deg"><img src="${s.x.photo}" alt="Photobooth, ${mName(s.m)} ${wy}"></div>`
      : purl ? `<img class="bw-poster" src="${purl}" alt="A poster of your ${s.n} photobooth${s.n === 1 ? '' : 's'} in ${wy}">` : `<p>${poster === false ? "Couldn't make the poster." : 'Making your poster…'}</p>`;
    $('#btSavePos').hidden = s.k !== 'end' || !purl;
    $('#btBack').disabled = !i; $('#btNext').setAttribute('aria-label', i === slides.length - 1 ? 'Finish' : 'Next');
    $('#btHint').hidden = s.k !== 'start';
  }
  $('#btNext').onclick = () => slideTo(at + 1);
  $('#btBack').onclick = () => slideTo(at - 1);
  wr.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d && !(d > 0 && at === slides.length - 1)) { e.preventDefault(); slideTo(at + d); } });
  // Phones: the share sheet has "Save Image". Computers: a normal download
  $('#btSavePos').onclick = async () => {
    if (!poster) return;
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [poster] })) {
      try { return await navigator.share({ files: [poster] }); } catch (x) { if (x.name === 'AbortError') return; }
    }
    const a = document.createElement('a'); a.href = purl; a.download = poster.name; document.body.append(a); a.click(); a.remove(); toast('Poster saved 💕');
  };

  return { tile, wall, click, now() { edit(ymd(T.today).slice(0, 7)); }, home() { y = T.today.getFullYear(); } };
}
