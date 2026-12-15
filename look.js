// Theme Editor windows: the color picker (a custom theme, or Binary's own color) and "My picture" (crop, size on screen, darken).
import { $, $$, esc, ask } from './util.js';
import { store } from './store.js';
import { pic } from './pic.js';
import { HEX6, toHsv, fromHsv, toHsl, hsl, themeId, themeOf, palette, GOTH, isGoth } from './colors.js';

export function initLook(api, { reveal, setTheme, setBg, bgBase, bgAcc, curLook }) {
  const { show, close, toast, busy } = api, keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), coarse = () => matchMedia('(pointer: coarse)').matches;

  // ---------- Color picker ----------
  const dlg = $('#ccDlg'), sv = $('#ccSV'), hue = $('#ccHue'), hex = $('#ccHex'), cerr = $('#ccForm .err');
  const QUICK = ['#1f2c5b', '#0f766e', '#2f6b3a', '#8a2f4f', '#7a3fb0', '#c2410c', '#e8b931', '#f28db8', '#7cc7f0', '#3a3a44'], GQ = ['#c1121f', '#8b1e3f', '#8f5bd6', '#3d5af1', '#1fa37a', '#c9a24a', '#e0e0e6', '#ff4fa3'], BQ = ['#33ff66', '#3bd1ff', '#ff4d6d', '#ffb000', '#c084fc', '#ffffff'];
  let c = { m: '#1f2c5b', a: '#daa06d', d: false }, on = 'm', bin = false, goth = false, hsv = [0, 0, 0];
  const val = () => (bin ? c.b : c[on]), NAMES = { m: 'Main color', a: 'Accent color' };
  function openColor(id, binary = false) {
    const cs = getComputedStyle(document.documentElement), from = k => cs.getPropertyValue(k).trim();
    bin = binary; goth = !bin && (id === 'gothic' || isGoth(id)); on = goth ? 'a' : 'm'; cerr.textContent = '';
    if (bin) c = { b: bgAcc(id) || (HEX6.test(from('--today')) ? from('--today') : '#33ff66') };
    else if (goth) c = { ...(themeOf(id) || themeOf(store.prefs.mygoth) || { a: '#c1121f' }), m: GOTH };
    else c = themeOf(id) || themeOf(store.prefs.mycol) || { m: '#1f6f8b', a: '#f2a65a' };
    $('#ccT').textContent = bin ? 'Binary color' : goth ? 'Custom Gothic' : 'Your color'; $('#ccWhich').hidden = bin || goth; $('#ccAlt').hidden = !bin;
    $('#ccQuick').innerHTML = (bin ? BQ : goth ? GQ : QUICK).map(q => `<button type="button" class="plain cc-q" data-q="${q}" style="--q:${q}" aria-label="${q.toUpperCase()}"></button>`).join('');
    hsv = toHsv(val()); draw(); show(dlg); if (!coarse()) sv.focus();
  }
  function draw(typing) {
    const v = val(); sv.style.setProperty('--h', hsv[0]); sv.style.setProperty('--c', v); sv.firstElementChild.style.cssText = `left:${hsv[1] * 100}%;top:${(1 - hsv[2]) * 100}%`;
    sv.setAttribute('aria-valuenow', Math.round(hsv[2] * 100)); sv.setAttribute('aria-valuetext', `${v.toUpperCase()}, strength ${Math.round(hsv[1] * 100)}%, brightness ${Math.round(hsv[2] * 100)}%`);
    hue.value = Math.round(hsv[0]); if (!typing) hex.value = v.toUpperCase();
    $('#ccNote').textContent = bin ? 'This is the color at the top. It shifts as the text falls.' : goth ? 'Black, white and gray stay. Pick the one color that stands out; it’s adjusted so it stays easy to read, in light and in dark.' : 'Text, borders and buttons are worked out from your two colors, and adjusted so they stay easy to read, in light and in dark.';
    const pv = $('#ccPrev');
    if (bin) {
      const [h, s, l] = toHsl(v), t = i => (s < .08 ? hsl(h, 0, .7 - i * .09) : hsl(h + i * 24, Math.max(.7, s), clamp(l, .56, .74)));
      pv.className = 'cc-prev bin'; pv.style.cssText = ''; pv.innerHTML = [0, 1, 2, 3, 4].map(i => `<span style="color:${t(i)};opacity:${1 - i * .08}">${['0110100101001011010010', '1001011010110100101101', '0010110100101101001011', '1101001011010010110100', '0100101101001011010010'][i]}</span>`).join(''); return;
    }
    $('#ccWhich').innerHTML = ['m', 'a'].map(k => `<button type="button" class="plain cc-w" data-w="${k}" aria-pressed="${k === on}"><i style="background:${c[k]}"></i><span><b>${NAMES[k]}</b><small>${c[k].toUpperCase()}</small></span></button>`).join('');
    pv.className = 'cc-prev'; pv.style.cssText = Object.entries(palette({ ...c, d: document.documentElement.dataset.lux === 'dark' })).map(([k, x]) => (k === 'color-scheme' ? '' : `--${k}:${x}`)).join(';');
    pv.innerHTML = '<span class="cp-h"><b>Bukas</b><i></i></span><span class="cp-b"><span class="cp-c"><b>Study for the exam</b><small>Today, 3:00 PM</small></span><span class="cp-k">Edit</span><span class="cp-k on">Done</span></span><span class="cp-b"><span class="cp-t hi">High</span><span class="cp-t mid">Medium</span><span class="cp-t lo">Low</span></span>';
  }
  const put = (v, typing) => { if (bin) c.b = v; else c[on] = v; cerr.textContent = ''; draw(typing); };
  const fromPad = () => put(fromHsv(...hsv));
  let pad = false; const move = e => { const r = sv.getBoundingClientRect(); hsv[1] = clamp((e.clientX - r.left) / r.width, 0, 1); hsv[2] = 1 - clamp((e.clientY - r.top) / r.height, 0, 1); fromPad(); };
  sv.addEventListener('pointerdown', e => { if (e.button > 0) return; e.preventDefault(); sv.focus({ preventScroll: true }); sv.setPointerCapture(e.pointerId); pad = true; move(e); });
  sv.addEventListener('pointermove', e => pad && move(e));
  for (const t of ['pointerup', 'pointercancel']) sv.addEventListener(t, () => { pad = false; });
  sv.addEventListener('keydown', e => { const s = e.shiftKey ? .1 : .02, k = { ArrowLeft: [1, -s], ArrowRight: [1, s], ArrowUp: [2, s], ArrowDown: [2, -s] }[e.key]; if (!k) return; e.preventDefault(); hsv[k[0]] = clamp(hsv[k[0]] + k[1], 0, 1); fromPad(); });
  hue.addEventListener('input', () => { hsv[0] = +hue.value; if (hsv[1] < .05 && hsv[2] > .95) { hsv[1] = .7; hsv[2] = .85; } else if (hsv[1] < .05) hsv[1] = .6; if (hsv[2] < .08) hsv[2] = .6; fromPad(); }); // from white, gray or black, moving the hue should show a color
  hex.addEventListener('input', () => { let v = hex.value.trim().replace(/^#?/, '#'); if (/^#[0-9a-f]{3}$/i.test(v)) return; if (HEX6.test(v)) { v = v.toLowerCase(); hsv = toHsv(v); put(v, true); } });
  hex.addEventListener('change', () => { const v = hex.value.trim().replace(/^#?/, '#'), x = /^#[0-9a-f]{3}$/i.test(v) ? '#' + [...v.slice(1)].map(q => q + q).join('') : v; if (HEX6.test(x)) { hsv = toHsv(x.toLowerCase()); put(x.toLowerCase()); } else { draw(); cerr.textContent = 'That isn’t a color code. Use 6 letters or numbers, like #1F2C5B.'; } });
  $('#ccWhich').addEventListener('click', e => { const b = e.target.closest('[data-w]'); if (b) { on = b.dataset.w; hsv = toHsv(c[on]); draw(); $(`#ccWhich [data-w=${on}]`).focus(); } });
  $('#ccQuick').addEventListener('click', e => { const b = e.target.closest('[data-q]'); if (b) { hsv = toHsv(b.dataset.q); put(b.dataset.q); } });
  const done = fn => { close(dlg); setTimeout(() => reveal(null, fn), 180); }; // after the window has closed, so it isn't in the picture
  const setBin = v => { keep('doo.binc', v); done(() => setBg(v)); };
  $('#ccAlt').onclick = () => setBin('binary');
  $('#ccForm').addEventListener('submit', e => {
    e.preventDefault(); const v = hex.value.trim().replace(/^#?/, '#'); if (!HEX6.test(v)) return (cerr.textContent = 'That isn’t a color code. Use 6 letters or numbers, like #1F2C5B.');
    if (bin) return setBin('binary-' + c.b.slice(1));
    const id = themeId({ ...c, d: false }); const k = goth ? 'mygoth' : 'mycol'; keep('doo.' + k, id); if (store.prefs[k] !== id) store.setPrefs({ [k]: id });
    done(() => setTheme(id)); toast('Your color is on. Save it as a preset to keep it.');
  });

  // ---------- My picture ----------
  const bd = $('#bpDlg'), stage = $('#bpStage'), img = $('#bpImg'), box = $('#bpBox'), berr = $('#bpForm .err'), dim = $('#bpDim');
  const SHAPES = [['screen', 'This screen'], ['phone', 'Phone'], ['wide', 'Computer'], ['square', 'Square'], ['free', 'Free']];
  let st = null; // { blob, url, w, h, crop: { x, y, w, h } (0-1), shape, fit, same: the saved picture, untouched }
  const ratioOf = s => ({ screen: innerWidth / innerHeight, phone: 9 / 19.5, wide: 16 / 9, square: 1 }[s] || 0);
  $('#bpShape').innerHTML = SHAPES.map(([v, l]) => `<button type="button" class="chip" data-shape="${v}">${l}</button>`).join('');
  async function openPhoto() {
    berr.textContent = ''; setImg(null); $('#bpDel').hidden = !pic.cur; show(bd);
    if (!pic.cur) return;
    const r = await pic.source(); const b = r?.orig || await fetch(pic.cur.url).then(x => x.blob()).catch(() => null); if (!b || !bd.open || st) return;
    await setImg(b, { crop: r?.orig ? r.crop : null, fit: pic.cur.fit, dim: pic.cur.dim, shape: 'free', data: r?.data });
  }
  async function setImg(b, o = {}) {
    if (st) URL.revokeObjectURL(st.url); st = null; img.hidden = box.hidden = true; $('#bpCtl').hidden = true; $('#bpHint').hidden = false; $('#bpOk').disabled = true; $('#bpNote').textContent = ''; $('#bpPick').textContent = b ? 'Change picture' : 'Choose picture';
    if (!b) return; const url = URL.createObjectURL(b); img.src = url;
    try { await img.decode(); } catch { URL.revokeObjectURL(url); $('#bpPick').textContent = 'Choose picture'; berr.textContent = "That picture couldn't be opened. Try a JPG or PNG."; return; }
    st = { blob: b, url, w: img.naturalWidth, h: img.naturalHeight, shape: o.shape || 'screen', fit: o.fit || 'fill', crop: o.crop || { x: 0, y: 0, w: 1, h: 1 }, data: o.data, first: '' };
    img.hidden = box.hidden = false; $('#bpHint').hidden = true; $('#bpCtl').hidden = false; $('#bpOk').disabled = false;
    dim.value = Math.round((o.dim ?? .2) * 100); if (st.shape !== 'free') reshape(); st.first = JSON.stringify(st.crop); drawBox();
  }
  const ar = () => ratioOf(st.shape) * st.h / st.w; // the shape's width / height, in fractions of the picture
  function reshape() { const r = ar(); if (!r) return; const k = st.crop, cx = k.x + k.w / 2, cy = k.y + k.h / 2; let w = 1, h = 1 / r; if (h > 1) { h = 1; w = r; } st.crop = { w, h, x: clamp(cx - w / 2, 0, 1 - w), y: clamp(cy - h / 2, 0, 1 - h) }; }
  function drawBox() {
    if (!st) return; const k = st.crop, px = v => v * 100 + '%', L = img.offsetLeft, T = img.offsetTop, W = img.offsetWidth, H = img.offsetHeight;
    box.style.cssText = `left:${L + k.x * W}px;top:${T + k.y * H}px;width:${k.w * W}px;height:${k.h * H}px`; box.firstElementChild.style.opacity = dim.value / 100;
    const w = Math.round(k.w * st.w), h = Math.round(k.h * st.h), need = Math.max(innerWidth / w, innerHeight / h);
    $('#bpNote').textContent = `${w} × ${h} pixels.` + (st.fit === 'fill' && need > 1.6 ? ' That’s small for this screen, so it may look blurry.' : '') + (store.mode === 'local' ? ' It’s kept on this device.' : ' It syncs to your devices, and only you can see it.');
    $('#bpDimV').textContent = dim.value + '%';
    $$('#bpShape [data-shape]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.shape === st.shape))); $$('#bpFit [data-fit]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.fit === st.fit)));
  }
  // Drag inside to move; drag a handle to resize (the shape is kept unless it's Free)
  function resize(s, h, dx, dy) {
    const M = .08, r = ar(); let { x, y, w, h: hh } = s, x2 = x + w, y2 = y + hh;
    if (h.includes('w')) x = clamp(x + dx, 0, x2 - M); if (h.includes('e')) x2 = clamp(x2 + dx, x + M, 1); if (h.includes('n')) y = clamp(y + dy, 0, y2 - M); if (h.includes('s')) y2 = clamp(y2 + dy, y + M, 1);
    w = x2 - x; hh = y2 - y;
    if (r) { // the opposite corner (or the middle of the opposite side) stays where it is
      const ax = h.includes('w') ? 1 : h.includes('e') ? 0 : .5, ay = h.includes('n') ? 1 : h.includes('s') ? 0 : .5, px = s.x + s.w * ax, py = s.y + s.h * ay;
      let nw = h === 'n' || h === 's' ? hh * r : h === 'e' || h === 'w' ? w : Math.max(w, hh * r);
      const mw = ax === .5 ? 2 * Math.min(px, 1 - px) : ax ? px : 1 - px, mh = ay === .5 ? 2 * Math.min(py, 1 - py) : ay ? py : 1 - py; nw = Math.max(Math.min(nw, mw, mh * r), Math.min(M, mw, mh * r)); w = nw; hh = nw / r; x = px - w * ax; y = py - hh * ay;
    }
    return { x: clamp(x, 0, 1), y: clamp(y, 0, 1), w: Math.min(w, 1), h: Math.min(hh, 1) };
  }
  const shift = (s, dx, dy) => ({ ...s, x: clamp(s.x + dx, 0, 1 - s.w), y: clamp(s.y + dy, 0, 1 - s.h) });
  let g = null;
  box.addEventListener('pointerdown', e => { if (!st || e.button > 0 || g) return; e.preventDefault(); box.focus({ preventScroll: true }); box.setPointerCapture(e.pointerId); g = { id: e.pointerId, x: e.clientX, y: e.clientY, s: st.crop, h: e.target.dataset.h || '' }; });
  box.addEventListener('pointermove', e => { if (!g || e.pointerId !== g.id) return; const dx = (e.clientX - g.x) / img.offsetWidth, dy = (e.clientY - g.y) / img.offsetHeight; st.crop = g.h ? resize(g.s, g.h, dx, dy) : shift(g.s, dx, dy); drawBox(); });
  for (const t of ['pointerup', 'pointercancel']) box.addEventListener(t, () => { g = null; });
  box.addEventListener('keydown', e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d || !st) return; e.preventDefault(); st.crop = e.shiftKey ? resize(st.crop, d[0] ? 'e' : 's', d[0] * .03, d[1] * .03) : shift(st.crop, d[0] * .02, d[1] * .02); drawBox(); });
  new ResizeObserver(() => bd.open && drawBox()).observe(stage);
  $('#bpShape').addEventListener('click', e => { const b = e.target.closest('[data-shape]'); if (b && st) { st.shape = b.dataset.shape; reshape(); drawBox(); } });
  $('#bpFit').addEventListener('click', e => { const b = e.target.closest('[data-fit]'); if (b && st) { st.fit = b.dataset.fit; drawBox(); } });
  dim.addEventListener('input', drawBox);
  $('#bpPick').onclick = () => $('#bpFile').click();
  $('#bpFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; berr.textContent = ''; if (f.type && !f.type.startsWith('image/')) return (berr.textContent = 'Please choose an image file.'); setImg(f, { dim: st ? dim.value / 100 : undefined, fit: st?.fit }); };
  // Bake the crop: up to 2048 px on its long side, then smaller or lighter until it fits in one synced document
  function bake() {
    const k = st.crop, sx = k.x * st.w, sy = k.y * st.h, sw = Math.max(1, k.w * st.w), sh = Math.max(1, k.h * st.h); let long = Math.min(2048, Math.max(sw, sh)), out = null, cv = null;
    for (let tries = 0; tries < 6 && !out; tries++, long *= .8) {
      const f = long / Math.max(sw, sh); cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(sw * f)); cv.height = Math.max(1, Math.round(sh * f));
      const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.imageSmoothingQuality = 'high'; x.drawImage(img, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
      for (const type of ['image/webp', 'image/jpeg']) { for (let q = .88; q > .55 && !out; q -= .08) { const d = cv.toDataURL(type, q); if (!d.startsWith('data:' + type)) break; if (d.length < pic.MAX) out = d; } if (out) break; }
    }
    if (!out) throw new Error('too big');
    const s = document.createElement('canvas'); s.width = s.height = 24; const y = s.getContext('2d'); y.drawImage(cv, 0, 0, 24, 24); const p = y.getImageData(0, 0, 24, 24).data; let L = 0;
    for (let i = 0; i < p.length; i += 4) L += lum('#' + [p[i], p[i + 1], p[i + 2]].map(v => v.toString(16).padStart(2, '0')).join('')); // how light it is, so the text color can match
    return { data: out, lum: +(L / (p.length / 4)).toFixed(3) };
  }
  $('#bpForm').addEventListener('submit', e => {
    e.preventDefault(); if (!st) return;
    busy($('#bpOk'), async () => {
      try {
        await new Promise(r => setTimeout(r, 30)); // let the button show it's busy
        const b = st.data && st.first === JSON.stringify(st.crop) && pic.cur ? { data: st.data, lum: pic.cur.lum } : bake(); // same crop: no need to squeeze it again
        await pic.save({ ...b, fit: st.fit, dim: dim.value / 100, orig: st.blob, crop: st.crop });
        close(bd); setTimeout(() => reveal(null, () => setBg('photo')), 180); toast('Your picture is on');
      } catch (x) { console.warn('[Doo] picture', x); berr.textContent = x?.name === 'QuotaExceededError' ? 'This device is out of space for the picture.' : "Couldn't save that picture. Try another one."; }
    });
  });
  async function removePhoto() {
    if (!(await ask('Remove your picture? It goes away on all your devices, and presets that use it show just their colors.', { ok: 'Remove', danger: true }))) return;
    if (bgBase(curLook().b) === 'photo') setBg('none'); await pic.remove(); if (bd.open) close(bd); toast('Picture removed');
  }
  $('#bpDel').onclick = removePhoto;
  bd.addEventListener('close', () => { setImg(null); });
  pic.onfail = () => toast("Your picture is saved here, but it couldn't sync.");

  // ---------- The row under a background's tile group: Binary's color, or your picture's settings ----------
  const row = document.createElement('div'); row.className = 'te-opt'; row.hidden = true;
  row.addEventListener('click', e => { const b = e.target.closest('[data-o]'); if (!b) return; const a = b.dataset.o; if (a === 'color') openColor(curLook().b, true); else if (a === 'theme') { keep('doo.binc', 'binary'); reveal(b, () => setBg('binary')); } else if (a === 'pic') openPhoto(); else removePhoto(); });
  function options(cur) {
    const b = bgBase(cur.b), k = b === 'binary' ? cur.b : b === 'photo' && pic.cur ? 'photo' : '', tile = k && $(`#teBG [data-tb="${b}"]`);
    row.hidden = !tile; if (!tile) return; if (tile.parentElement.nextElementSibling !== row) tile.parentElement.after(row);
    if (row.dataset.k === k) return; row.dataset.k = k; const acc = bgAcc(cur.b);
    row.innerHTML = b === 'binary' ? `<span class="to-t"><i style="background:${acc || 'var(--today)'}"></i><span><b>Falling text</b><small>${acc ? esc(acc.toUpperCase()) : 'Matches your theme'}</small></span></span><button type="button" class="btn sm" data-o="color">Pick a color</button>${acc ? '<button type="button" class="btn sm" data-o="theme">Match my theme</button>' : ''}`
      : '<span class="to-t"><span><b>My picture</b><small>Crop it, size it or darken it</small></span></span><button type="button" class="btn sm" data-o="pic">Adjust</button><button type="button" class="btn sm" data-o="del">Remove</button>';
    if (document.activeElement === tile) row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  return { color: id => openColor(id), photo: openPhoto, options };
}
