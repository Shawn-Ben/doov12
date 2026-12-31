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
    const have = year(), n = have.size, end = T.today.getFullYear();
    const arrow = (d, l) => `<button type="button" class="ic" data-by="${d}" aria-label="${l} year"${(d > 0 ? y >= end : y <= 2000) ? ' disabled' : ''}><svg class="arw${d < 0 ? ' l' : ''}" aria-hidden="true"><use href="#i-arw"/></svg></button>`;
    const cell = m => {
      const x = have.get(m), id = `${y}-${pad(m + 1)}`;
      if (x) return `<li><button type="button" class="plain bt-s" data-bt="${id}" style="--r:${TILT[m % 6]}deg" aria-label="${mName(m)} ${y}, see the photo"><img src="${x.photo}" alt=""><b>${mShort(m)}</b></button></li>`;
      const later = id > nowM();
      return `<li><button type="button" class="plain bt-s no${id === nowM() ? ' now' : ''}" data-bt="${id}"${later ? ' disabled' : ''} aria-label="${later ? `${mName(m)} ${y} isn't here yet` : `Add the photo for ${mName(m)} ${y}`}"><span aria-hidden="true">${later ? '' : '＋'}</span><b>${mShort(m)}</b></button></li>`;
    };
    return `<section class="lv-card bt" data-kind="booth"><div class="lv-ct"><h3>📸 Photobooth of the month</h3><b class="bt-n" aria-label="${n} of 12 months">${n}/12</b></div>
      <div class="lv-wrn">${arrow(-1, 'Previous')}<b aria-live="polite">${y}</b>${arrow(1, 'Next')}</div>
      <ul class="bt-wall">${MONTHS.map((_, m) => cell(m)).join('')}</ul>
      <button type="button" class="btn sm wide" data-bw${n ? '' : ' disabled'}>🎞️ Photobooth Wrapped ${y}</button>
      <p class="hint">${n ? n === 12 ? 'All 12 months. What a year 💕' : 'A month counts once it has a photo.' : 'Tap a month to hang your first strip. A month counts once it has a photo.'}</p></section>`;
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
    slideTo(0); show(wr); $('#btNext').focus();
    const mine = slides;
    try {
      const b = await makePoster([...have], love.names(), wy); if (mine !== slides) return;
      poster = new File([b], `photobooth-${wy}.jpg`, { type: 'image/jpeg' }); purl = URL.createObjectURL(b);
    } catch (x) { console.warn(x); if (mine === slides) poster = false; }
    if (slides[at].k === 'end') slideTo(at);
  }
  function slideTo(i) {
    if (i < 0) return; if (i >= slides.length) return close(wr);
    at = i; const s = slides[i]; wr.dataset.k = s.k; wr.style.setProperty('--h', s.k === 'month' ? String(s.m * 30) : '0');
    $('#btBars').innerHTML = slides.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('');
    $('#btSlide').innerHTML = s.k === 'start' ? `<div class="bw-in"><span>Your ${wy} in</span><b class="bw-big">${s.n}</b><span>photobooth${s.n === 1 ? '' : 's'} 📸</span></div>`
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

// Every strip of the year on one picture, 1080 px wide
async function makePoster(list, names, y) {
  const W = 1080, PAD = 64, GAP = 26, IN = 10, FOOT = 44, n = list.length, cols = n < 4 ? n : n === 4 ? 2 : n < 7 ? 3 : 4;
  const cw = Math.min(400, (W - PAD * 2 - GAP * (cols - 1)) / cols), iw = cw - IN * 2;
  const pics = await Promise.all(list.map(async ([m, x]) => { const i = new Image(); i.src = x.photo; await i.decode(); return { m, i, h: Math.min(iw * 3.1, iw * i.naturalHeight / i.naturalWidth) }; }));
  const rows = []; for (let k = 0; k < n; k += cols) rows.push(pics.slice(k, k + cols));
  const high = r => Math.max(...r.map(p => p.h)) + IN + FOOT;
  const top = 250, H = Math.round(top + rows.reduce((s, r) => s + high(r) + GAP * 1.6, 0) + 120);
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = W; c.height = H;
  await document.fonts?.load?.('600 60px Outfit').catch(() => {});
  const bg = g.createLinearGradient(0, 0, W * .4, H); bg.addColorStop(0, '#FFE3EE'); bg.addColorStop(.55, '#FFC2D6'); bg.addColorStop(1, '#F48FB1');
  g.fillStyle = bg; g.fillRect(0, 0, W, H); g.fillStyle = '#7A1F45'; g.textAlign = 'center';
  const text = (s, px, yy, w = 600) => { do g.font = `${w} ${px}px Outfit, system-ui, sans-serif`; while (g.measureText(s).width > W - PAD * 2 && --px > 20); g.fillText(s, W / 2, yy); };
  text(names, 68, 122); text(`Our ${y} in photobooths`, 40, 186, 400);
  let yy = top;
  for (const r of rows) {
    let x = (W - r.length * cw - (r.length - 1) * GAP) / 2;
    for (const p of r) {
      const h = p.h + IN + FOOT; g.save(); g.translate(x + cw / 2, yy + h / 2); g.rotate(TILT[p.m % 6] * Math.PI / 180);
      g.shadowColor = 'rgba(80,10,40,.28)'; g.shadowBlur = 22; g.shadowOffsetY = 8; g.fillStyle = '#fff'; g.fillRect(-cw / 2, -h / 2, cw, h); g.shadowColor = 'transparent';
      const nh = p.i.naturalWidth * p.h / iw; // a very long strip is trimmed top and bottom
      g.drawImage(p.i, 0, (p.i.naturalHeight - nh) / 2, p.i.naturalWidth, nh, -iw / 2, -h / 2 + IN, iw, p.h);
      g.fillStyle = '#7A1F45'; g.font = '600 24px Outfit, system-ui, sans-serif'; g.fillText(mShort(p.m), 0, h / 2 - 14); g.restore();
      x += cw + GAP;
    }
    yy += high(r) + GAP * 1.6;
  }
  text(`${n}/12 months`, 38, H - 60);
  return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('no poster'))), 'image/jpeg', .9));
}
