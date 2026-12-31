// Photobooth of the month (Love page): one photo strip per month, hung on a line. A month counts only once it has a photo.
//   love/{pairId}/items/booth-YYYY-MM   kind item, sec "booth": photo, date (a day in that month), note
//   One item per month for the two of you, so it can't be counted twice.
// Photobooth Wrapped plays a year back like a story and ends on a poster to save.
import { $, esc, fmt, IMG, MONTHS, T, ymd, parse } from './util.js';

const pad = n => String(n).padStart(2, '0');
const mName = m => MONTHS[m], mShort = m => MONTHS[m].slice(0, 3);
const TILT = [-1.6, 1, -.6, 1.8, -1.2, .8];

// api: from app.js · love: { items(), save(item), del(id), names(), render() }
export function initBooth(api, love) {
  const { S, show, close, busy, toast } = api;
  let y = T.today.getFullYear(), ed = null, prep = 0;
  const nowM = () => ymd(T.today).slice(0, 7);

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
    fonts(); velvetVar();
    const have = year(), n = have.size, end = T.today.getFullYear();
    const arrow = (d, l) => `<button type="button" class="ic" data-by="${d}" aria-label="${l} year"${(d > 0 ? y >= end : y <= 2000) ? ' disabled' : ''}><svg class="arw${d < 0 ? ' l' : ''}" aria-hidden="true"><use href="#i-arw"/></svg></button>`;
    const cell = m => {
      const x = have.get(m), id = `${y}-${pad(m + 1)}`;
      const tilt = `--r:${TILT[m % 6]}deg`;
      if (x) return `<li><button type="button" class="plain bt-s" data-bt="${id}" style="${tilt}" aria-label="${mName(m)} ${y}, see the photo"><img src="${x.photo}" alt=""><b>${mShort(m)}</b></button></li>`;
      // No photo yet: an empty strip with four blank frames
      const later = id > nowM(), now = id === nowM();
      return `<li><button type="button" class="plain bt-s no${now ? ' now' : ''}" data-bt="${id}" style="${tilt}"${later ? ' disabled' : ''} aria-label="${later ? `${mName(m)} ${y} isn't here yet` : `Add the photo for ${mName(m)} ${y}`}"><span class="bt-f" aria-hidden="true"><i></i><i></i><i></i><i></i></span>${later ? '' : '<span class="bt-add" aria-hidden="true">+</span>'}<b>${mShort(m)}</b></button></li>`;
    };
    // Twelve bulbs, one per month: a month's bulb lights up once it has a photo
    const bulbs = MONTHS.map((_, m) => `<i class="${have.has(m) ? 'on' : ''}" style="--d:${(1 - ((m - 5.5) / 6) ** 2).toFixed(3)}"></i>`).join('');
    return `<section class="lv-card bt" data-kind="booth">
      <div class="bt-lights" aria-hidden="true"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M0 0Q50 200 100 0" fill="none" vector-effect="non-scaling-stroke"/></svg>${bulbs}</div>
      <h3>Photobooth of the month</h3>
      <div class="lv-wrn">${arrow(-1, 'Previous')}<b aria-live="polite">${y}</b>${arrow(1, 'Next')}</div>
      <p class="bt-n" aria-label="${n} of 12 months"><b>${n}</b>/12</p>
      <ul class="bt-wall">${MONTHS.map((_, m) => cell(m)).join('')}</ul>
      <button type="button" class="plain bt-tkt" data-bw${n ? '' : ' disabled'}><b>Photobooth Wrapped</b><span>${n ? `Admit two · ${y}` : 'Opens with your first photo'}</span></button>
      <p class="hint">${n === 12 ? 'All 12 lights are on. What a year 💕' : n ? 'Each photo lights up a bulb.' : 'Tap a month to hang your first strip. Each photo lights up a bulb.'}</p></section>`;
  }

  // Clicks on the Love page. true: it was for the photobooth
  function click(t) {
    const a = t.closest('[data-by]');
    if (a) { const d = +a.dataset.by; y += d; love.render(); const b = $(`#love [data-by="${d}"]`); (b?.disabled ? $(`#love [data-by="${-d}"]`) : b)?.focus(); return true; }
    const s = t.closest('[data-bt]'); if (s) { edit(s.dataset.bt); return true; }
    if (t.closest('[data-bw]')) { play(); return true; }
    return false;
  }

  // ---------- One month: photo, date, note ----------
  const dlg = $('#btDlg');
  function edit(ym) {
    const [yr, m] = [+ym.slice(0, 4), +ym.slice(5) - 1], x = year(yr).get(m), last = ymd(new Date(yr, m + 1, 0)), today = ymd(T.today);
    ed = { ym, old: x || null, photo: x?.photo || '' }; prep++;
    $('#btTitle').textContent = `${mName(m)} ${yr}`; $('#btErr').textContent = '';
    $('#btDate').min = ym + '-01'; $('#btDate').max = last < today ? last : today;
    $('#btDate').value = x?.date || (ym === today.slice(0, 7) ? today : last);
    $('#btNote').value = x?.note || ''; $('#btDel').hidden = !x;
    draw(); show(dlg);
  }
  const draw = () => {
    $('#btPrev').innerHTML = ed.photo ? `<img src="${ed.photo}" alt="Your photobooth photo">` : '<span aria-hidden="true">📸</span>Add your photobooth strip';
    $('#btPick').textContent = ed.photo ? 'Change photo' : 'Choose a photo';
  };
  $('#btPrev').onclick = $('#btPick').onclick = () => $('#btIn').click();
  $('#btIn').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const mine = ++prep, save = $('#btSave'); $('#btErr').textContent = ''; save.disabled = true;
    try { const p = await shrink(f); if (mine === prep) { ed.photo = p; draw(); } }
    catch (x) { console.warn(x); if (mine === prep) $('#btErr').textContent = "Couldn't read that photo. Try another one."; }
    finally { save.disabled = false; }
  };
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

  // ---------- Photobooth Wrapped ----------
  const wr = $('#btWr'); let slides = [], at = 0, wy = y, poster = null, purl = '';
  async function play() {
    wy = y; const have = year(); if (!have.size) return;
    slides = [{ k: 'start', n: have.size }, ...[...have].map(([m, x]) => ({ k: 'month', m, x })), { k: 'end', n: have.size }];
    poster = null; if (purl) URL.revokeObjectURL(purl); purl = ''; at = 0;
    slideTo(0); show(wr); drawBg(); $('#btNext').focus();
    const mine = slides;
    try {
      const b = await makePoster([...have], love.names(), wy); if (mine !== slides) return;
      poster = new File([b], `photobooth-${wy}.jpg`, { type: 'image/jpeg' }); purl = URL.createObjectURL(b);
    } catch (x) { console.warn(x); if (mine === slides) poster = false; }
    if (slides[at].k === 'end') slideTo(at);
  }
  const drawBg = () => {
    if (!wr.open) return;
    const c = $('#btBg'), d = Math.min(2, devicePixelRatio || 1); c.width = wr.clientWidth * d; c.height = wr.clientHeight * d;
    const k = d * Math.min(.62, Math.max(.4, wr.clientWidth / 1080)); curtain(c.getContext('2d'), c.width, c.height, k, $('#btBars').getBoundingClientRect().bottom * d + 26 * k);
  };
  addEventListener('resize', drawBg);
  function slideTo(i) {
    if (i < 0) return; if (i >= slides.length) return close(wr);
    at = i; const s = slides[i]; wr.dataset.k = s.k;
    $('#btBars').innerHTML = slides.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('');
    $('#btSlide').innerHTML = s.k === 'start' ? `<div class="bw-in"><span>Your ${wy} in</span><b class="bw-big">${s.n}</b><span>photobooth${s.n === 1 ? '' : 's'}</span></div>`
      : s.k === 'month' ? `<h2>${mName(s.m)}</h2><p>${fmt(parse(s.x.date), { month: 'short', day: 'numeric' })}${s.x.note ? ` · ${esc(s.x.note)}` : ''}</p><div class="bw-strip" style="--r:${TILT[s.m % 6] * 1.6}deg"><img src="${s.x.photo}" alt="Photobooth, ${mName(s.m)} ${wy}"></div>`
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

  return { tile, wall, click, home() { y = T.today.getFullYear(); } };
}

// Photos are shrunk so a whole year stays light: up to 1400 px on the long side, 150 KB at most
async function shrink(f) {
  const img = await createImageBitmap(f), c = document.createElement('canvas'), g = c.getContext('2d');
  for (const [max, q] of [[1400, .8], [1200, .74], [1100, .7], [950, .66], [800, .6], [640, .55]]) {
    const s = Math.min(1, max / Math.max(img.width, img.height));
    c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    const out = c.toDataURL('image/jpeg', q); if (out.length < 200000) return out;
  }
  throw new Error('photo too big');
}

// ---------- The look of Wrapped: a velvet photobooth curtain with string lights ----------
const SERIF = '"Playfair Display", Georgia, "Times New Roman", serif', SANS = 'Outfit, system-ui, sans-serif';
// The two fonts load the first time Wrapped plays (sw.js keeps them for offline). No connection: the phone's own fonts, after 3 seconds
function fonts() {
  if (!$('#font-booth')) document.head.insertAdjacentHTML('beforeend', '<link id="font-booth" rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;600&family=Playfair+Display:ital,wght@1,500&display=swap">');
  const l = $('#font-booth'), css = l.sheet ? Promise.resolve() : new Promise(r => { l.addEventListener('load', r); l.addEventListener('error', r); });
  const all = css.then(() => Promise.all([`italic 500 60px "Playfair Display"`, '400 30px Outfit', '600 30px Outfit'].map(f => document.fonts.load(f)))).catch(() => {});
  return Promise.race([all, new Promise(r => setTimeout(r, 3000))]);
}
// k: size of the folds and lights (1 = a 1080 px wide poster) · top: how far down the lights hang
function velvet(g, W, H, k) {
  const step = Math.max(1, Math.round(3 * k));
  for (let i = 0; i < W; i += step) { const x = i / k, t = Math.sin(x / 21) + .35 * Math.sin(x / 8.5 + 1); g.fillStyle = `hsl(347 ${62 - t * 3}% ${17 + t * 5.2}%)`; g.fillRect(i, 0, step, H); }
}
// The wall's curtain is a thin slice of the same folds, stretched down by CSS
function velvetVar() {
  const r = document.documentElement.style; if (r.getPropertyValue('--velvet')) return;
  const c = document.createElement('canvas'); c.width = 800; c.height = 4; velvet(c.getContext('2d'), 800, 4, .62); r.setProperty('--velvet', `url(${c.toDataURL()})`);
}
function curtain(g, W, H, k, top) {
  velvet(g, W, H, k);
  const v = g.createRadialGradient(W / 2, H * .47, Math.min(W, H) * .28, W / 2, H * .5, Math.hypot(W, H) * .57);
  v.addColorStop(0, 'rgba(255,170,140,.16)'); v.addColorStop(.5, 'rgba(20,0,8,.12)'); v.addColorStop(1, 'rgba(12,0,6,.78)'); g.fillStyle = v; g.fillRect(0, 0, W, H);
  const sag = x => top + 92 * k * (1 - ((x - W / 2) / (W / 2)) ** 2), n = Math.max(6, Math.round(W / (85 * k)));
  g.strokeStyle = 'rgba(20,6,8,.85)'; g.lineWidth = 4 * k; g.beginPath(); for (let x = 0; x <= W; x += 8) g.lineTo(x, sag(x) - 14 * k); g.stroke();
  for (let i = 0; i < n; i++) {
    const x = (i + .5) * W / n, y = sag(x), r = 58 * k, l = g.createRadialGradient(x, y, 2 * k, x, y, r);
    l.addColorStop(0, 'rgba(255,214,140,.75)'); l.addColorStop(1, 'rgba(255,190,110,0)'); g.fillStyle = l; g.fillRect(x - r, y - r, r * 2, r * 2);
    g.fillStyle = '#FFF1CF'; g.beginPath(); g.arc(x, y, 10 * k, 0, 7); g.fill();
  }
}
// Strips in columns that end up about as tall as each other, with the column count that makes the strips biggest
function pack(pics, bw, bh, gap, edge, foot) {
  const max = pics.length === 1 ? 520 : pics.length < 4 ? 370 : 330; let best = null;
  const at = (c, w) => {
    const all = pics.map(p => ({ ...p, h: (w - edge * 2) * Math.min(3.4, p.i.naturalHeight / p.i.naturalWidth) + edge + foot })), cols = Array.from({ length: c }, () => ({ h: -gap, p: [] }));
    for (const p of [...all].sort((a, b) => b.h - a.h || a.m - b.m)) { const k = cols.reduce((a, b) => (b.h < a.h - .5 ? b : a)); k.p.push(p); k.h += p.h + gap; }
    for (const k of cols) k.p.sort((a, b) => a.m - b.m); // months go down each column, and the columns start in order
    return { w, cols: cols.sort((a, b) => a.p[0].m - b.p[0].m), h: Math.max(...cols.map(k => k.h)) };
  };
  for (let c = 1; c <= Math.min(7, pics.length); c++) {
    let lo = 20, hi = Math.min(max, (bw - gap * (c - 1)) / c), fit = at(c, hi);
    if (fit.h > bh) { for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (at(c, mid).h <= bh) lo = mid; else hi = mid; } fit = at(c, lo); }
    if (!best || fit.w > best.w + .5) best = fit;
  }
  return best;
}
// The year on one picture, the size of a phone story (1080 x 1920)
async function makePoster(list, names, y) {
  const W = 1080, H = 1920, GAP = 28, EDGE = 10, FOOT = 46, BOX = { x: 70, y: 425, w: W - 140, h: 1300 }, n = list.length;
  const [pics] = await Promise.all([Promise.all(list.map(async ([m, x]) => { const i = new Image(); i.src = x.photo; await i.decode(); return { m, i }; })), fonts()]);
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = W; c.height = H; g.textAlign = 'center';
  curtain(g, W, H, 1, 62);
  for (let i = 0; i < 20000; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,.03)' : 'rgba(40,10,10,.04)'; g.fillRect(Math.random() * W, Math.random() * H, 2, 2); } // a little film grain
  let px = 116; do g.font = `italic 500 ${px}px ${SERIF}`; while (g.measureText(names).width > W - 140 && --px > 34);
  g.fillStyle = '#FBEBD3'; g.fillText(names, W / 2, 300, W - 100);
  const caps = (s, yy, w) => { g.font = `${w} 29px ${SANS}`; g.fillStyle = '#EBC08D'; g.textAlign = 'left'; const ch = [...s].map(l => [l, g.measureText(l).width + 7]); let x = (W - ch.reduce((a, [, k]) => a + k, -7)) / 2; for (const [l, k] of ch) { g.fillText(l, x, yy); x += k; } g.textAlign = 'center'; }; // spaced by hand: Safari can't on its own
  caps(`OUR ${y} IN PHOTOBOOTHS`, 364, 400); caps(`${n} OF 12 MONTHS`, 1834, 600);
  const b = pack(pics, BOX.w, BOX.h, GAP, EDGE, FOOT); let x = BOX.x + (BOX.w - b.cols.length * b.w - (b.cols.length - 1) * GAP) / 2;
  for (const k of b.cols) {
    let yy = BOX.y + (BOX.h - k.h) / 2;
    for (const p of k.p) {
      const w = b.w, h = p.h, iw = w - EDGE * 2, ih = h - EDGE - FOOT, nh = p.i.naturalWidth * ih / iw; // a very long strip is trimmed top and bottom
      g.save(); g.translate(x + w / 2, yy + h / 2); g.rotate(TILT[p.m % 6] * Math.PI / 180);
      g.shadowColor = 'rgba(8,0,4,.6)'; g.shadowBlur = 34; g.shadowOffsetY = 16; g.fillStyle = '#FFF9EF'; g.fillRect(-w / 2, -h / 2, w, h); g.shadowColor = 'transparent';
      g.drawImage(p.i, 0, (p.i.naturalHeight - nh) / 2, p.i.naturalWidth, nh, -iw / 2, -h / 2 + EDGE, iw, ih);
      g.fillStyle = '#6A1A2C'; g.font = `italic 500 ${Math.min(30, w * .15)}px ${SERIF}`; g.fillText(mName(p.m), 0, h / 2 - 16, iw); g.restore();
      yy += h + GAP;
    }
    x += b.w + GAP;
  }
  return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('no poster'))), 'image/jpeg', .9));
}
