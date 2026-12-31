// Crop, resize and turn a photo before it's added (Love page photos, photobooth strips, counters).
//   const r = await crop(fileOrDataUrl, { shapes, shape, cut, title })   → { canvas, cut } or null if they closed it
//   cut = { crop: { x, y, w, h } as parts of the turned photo (0-1), turn: quarter turns, shape }: pass it back to crop the same photo again
import { $ } from './util.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const SHAPES = { free: ['Free', 0], strip: ['Photo strip', 1 / 3], square: ['Square', 1], tall: ['Portrait', 3 / 4], wide: ['Landscape', 4 / 3], story: ['Phone screen', 9 / 16], card: ['Card', 9 / 5] };

// ---------- The box's math, also used by the background picture (look.js) ----------
// s: the box · h: the handle held ("nw", "e", …) · r: width / height to keep, in parts of the photo (0: free)
export function resizeBox(s, h, dx, dy, r) {
  const M = .08; let { x, y, w, h: hh } = s, x2 = x + w, y2 = y + hh;
  if (h.includes('w')) x = clamp(x + dx, 0, x2 - M); if (h.includes('e')) x2 = clamp(x2 + dx, x + M, 1); if (h.includes('n')) y = clamp(y + dy, 0, y2 - M); if (h.includes('s')) y2 = clamp(y2 + dy, y + M, 1);
  w = x2 - x; hh = y2 - y;
  if (r) { // the opposite corner (or the middle of the opposite side) stays where it is
    const ax = h.includes('w') ? 1 : h.includes('e') ? 0 : .5, ay = h.includes('n') ? 1 : h.includes('s') ? 0 : .5, px = s.x + s.w * ax, py = s.y + s.h * ay;
    let nw = h === 'n' || h === 's' ? hh * r : h === 'e' || h === 'w' ? w : Math.max(w, hh * r);
    const mw = ax === .5 ? 2 * Math.min(px, 1 - px) : ax ? px : 1 - px, mh = ay === .5 ? 2 * Math.min(py, 1 - py) : ay ? py : 1 - py; nw = Math.max(Math.min(nw, mw, mh * r), Math.min(M, mw, mh * r)); w = nw; hh = nw / r; x = px - w * ax; y = py - hh * ay;
  }
  return { x: clamp(x, 0, 1), y: clamp(y, 0, 1), w: Math.min(w, 1), h: Math.min(hh, 1) };
}
export const shiftBox = (s, dx, dy) => ({ ...s, x: clamp(s.x + dx, 0, 1 - s.w), y: clamp(s.y + dy, 0, 1 - s.h) });

// A photo from a file or a saved data URL, at most 2400 px on its long side (phones run out of memory on huge ones)
async function load(src) {
  let img; if (typeof src === 'string') { img = new Image(); img.src = src; await img.decode(); } else img = await createImageBitmap(src);
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, s = Math.min(1, 2400 / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); img.close?.();
  return c;
}

export function initCrop({ show, close }) {
  const dlg = $('#crDlg'), stage = $('#crStage'), view = $('#crImg'), box = $('#crBox');
  let st = null, g = null; // st: { photo, turn, crop, shape, shapes, done }
  const ar = () => SHAPES[st.shape][1] * view.height / view.width; // the shape's width / height, in parts of the photo

  function turned() { // the photo with its quarter turns
    const p = st.photo, side = st.turn % 2; view.width = side ? p.height : p.width; view.height = side ? p.width : p.height;
    const c = view.getContext('2d'); c.translate(view.width / 2, view.height / 2); c.rotate(st.turn * Math.PI / 2); c.drawImage(p, -p.width / 2, -p.height / 2);
  }
  function fitShape() { // the biggest box of this shape, around the middle of the old one
    const r = ar(); if (!r) return; const k = st.crop, cx = k.x + k.w / 2, cy = k.y + k.h / 2; let w = 1, h = 1 / r; if (h > 1) { h = 1; w = r; }
    st.crop = { w, h, x: clamp(cx - w / 2, 0, 1 - w), y: clamp(cy - h / 2, 0, 1 - h) };
  }
  function draw() {
    if (!st) return; const k = st.crop, L = view.offsetLeft, U = view.offsetTop, W = view.offsetWidth, H = view.offsetHeight;
    box.style.cssText = `left:${L + k.x * W}px;top:${U + k.y * H}px;width:${k.w * W}px;height:${k.h * H}px`;
    $('#crNote').textContent = `${Math.round(k.w * view.width)} × ${Math.round(k.h * view.height)} pixels`;
    for (const b of $('#crShape').children) b.setAttribute('aria-pressed', String(b.dataset.shape === st.shape));
  }

  box.addEventListener('pointerdown', e => { if (!st || e.button > 0 || g) return; e.preventDefault(); box.focus({ preventScroll: true }); box.setPointerCapture(e.pointerId); g = { id: e.pointerId, x: e.clientX, y: e.clientY, h: e.target.dataset.h || '', s: st.crop }; });
  box.addEventListener('pointermove', e => { if (!g || !st || e.pointerId !== g.id) return; const dx = (e.clientX - g.x) / view.offsetWidth, dy = (e.clientY - g.y) / view.offsetHeight; st.crop = g.h ? resizeBox(g.s, g.h, dx, dy, ar()) : shiftBox(g.s, dx, dy); draw(); });
  for (const t of ['pointerup', 'pointercancel']) box.addEventListener(t, () => { g = null; });
  box.addEventListener('keydown', e => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d || !st) return; e.preventDefault();
    st.crop = e.shiftKey ? resizeBox(st.crop, d[0] ? 'e' : 's', d[0] * .03, d[1] * .03, ar()) : shiftBox(st.crop, d[0] * .02, d[1] * .02); draw();
  });
  new ResizeObserver(() => dlg.open && draw()).observe(stage);
  $('#crShape').addEventListener('click', e => { const b = e.target.closest('[data-shape]'); if (b && st) { st.shape = b.dataset.shape; fitShape(); draw(); } });
  $('#crTurn').onclick = () => { if (!st) return; st.turn = (st.turn + 1) % 4; const k = st.crop; st.crop = { x: 1 - k.y - k.h, y: k.x, w: k.h, h: k.w }; turned(); fitShape(); draw(); };
  $('#crAll').onclick = () => { if (!st) return; st.crop = { x: 0, y: 0, w: 1, h: 1 }; fitShape(); draw(); };
  $('#crForm').addEventListener('submit', e => {
    e.preventDefault(); if (!st) return;
    const k = st.crop, sx = k.x * view.width, sy = k.y * view.height, w = Math.max(1, Math.round(k.w * view.width)), h = Math.max(1, Math.round(k.h * view.height)), c = document.createElement('canvas');
    c.width = w; c.height = h; c.getContext('2d').drawImage(view, sx, sy, w, h, 0, 0, w, h);
    const done = st.done; st.done = null; done({ canvas: c, cut: { crop: k, turn: st.turn, shape: st.shape } }); close(dlg);
  });
  dlg.addEventListener('close', () => { if (dlg.open) return; const s = st; st = g = null; view.width = view.height = 1; s?.done?.(null); });

  return async (src, { shapes = ['free', 'square', 'tall', 'wide'], shape = shapes[0], cut = null, title = 'Crop photo' } = {}) => {
    const photo = await load(src); // throws when it isn't a photo: the caller says so
    return new Promise(done => {
      st?.done?.(null); st = { photo, shapes, turn: cut?.turn || 0, shape: shapes.includes(cut?.shape) ? cut.shape : shape, crop: cut?.crop || { x: 0, y: 0, w: 1, h: 1 }, done };
      $('#crT').textContent = title; $('#crShape').hidden = shapes.length < 2;
      $('#crShape').innerHTML = shapes.map(s => `<button type="button" class="chip" data-shape="${s}">${SHAPES[s][0]}</button>`).join('');
      turned(); if (!cut) fitShape(); show(dlg); draw(); box.focus({ preventScroll: true });
    });
  };
}

// A canvas as a JPEG that fits in the database: tries each [longest side, quality] until it's short enough
export function squeeze(canvas, max, tries) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  for (const [side, q] of tries) {
    const s = Math.min(1, side / Math.max(canvas.width, canvas.height)); c.width = Math.max(1, Math.round(canvas.width * s)); c.height = Math.max(1, Math.round(canvas.height * s));
    g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(canvas, 0, 0, c.width, c.height);
    const out = c.toDataURL('image/jpeg', q); if (out.length < max) return out;
  }
  throw new Error('photo too big');
}
