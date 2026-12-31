// The photobooth's themes: colors, fonts and a painted background for the wall, Photobooth Wrapped and its poster.
// To add a theme: give it an entry in LOOKS and a painter in PAINT. k is the size of the drawing (1 = a 1080 px wide poster).
import { $, MONTHS, HEX, IMG } from './util.js';
import { lum, mixHex, rgbOf, fit } from './colors.js';

const SERIF = '"Playfair Display", Georgia, "Times New Roman", serif', SANS = 'Outfit, system-ui, sans-serif', HAND = 'Caveat, "Bradley Hand", "Segoe Print", cursive', MONO = '"Space Mono", ui-monospace, Menlo, monospace';
const TILT = [-1.6, 1, -.6, 1.8, -1.2, .8];
// Fonts load when a theme that uses them shows (sw.js keeps them for offline)
const FONTS = { serif: 'Outfit:wght@400;600&family=Playfair+Display:ital,wght@0,700;1,500', sans: 'Outfit:wght@400;600', hand: 'Outfit:wght@400;600&family=Caveat:wght@500;700', mono: 'Space+Mono:wght@400;700' };

// ink: titles · sub: small text · paper + pink: a strip and its month · dk: behind buttons · ff fs fw: title font, style, weight · tz: title size on the wall
// mz: month size on the wall · cap: month size on the poster [part of the strip's width, most] · tilt: how crooked strips hang · lights: a string of bulbs, else dots
const serif = { font: 'serif', ff: SERIF, fs: 'italic', fw: 500, tz: '1.8em', mz: '16px', cap: [.15, 30] };
const LOOKS = {
  velvet: { n: 'Velvet curtain', ...serif, ink: '#FBEBD3', sub: '#EBC08D', paper: '#FFF9EF', pink: '#6A1A2C', dk: 'rgba(22,4,10,.55)', base: '#4A0F20', tilt: 1, lights: 1 },
  mono: { n: 'Monochrome', font: 'sans', ff: SANS, fs: 'normal', fw: 600, tz: '1.5em', mz: '14px', cap: [.13, 27], tilt: 0, lights: 0 }, // colors come from the picked color
  scrap: { n: 'Scrapbook', font: 'hand', ff: HAND, fs: 'normal', fw: 700, tz: '2.15em', mz: '20px', cap: [.2, 40], ink: '#5B2A2F', sub: '#9A3A46', paper: '#FFFDF9', pink: '#5B2A2F', dk: 'rgba(255,253,249,.8)', base: '#F3E9DA', tilt: 1.5, lights: 0, tape: ['#E9A6A6', '#A9C3B0', '#E8C988', '#B5B9DA'] },
  mag: { n: 'Magazine', ...serif, fs: 'normal', fw: 700, tz: '1.55em', mz: '14px', ink: '#231A1C', sub: '#B5304A', paper: '#FFFFFF', pink: '#231A1C', dk: 'rgba(255,255,255,.8)', base: '#F6F2EC', tilt: 0, lights: 0 },
  film: { n: 'Film roll', font: 'mono', ff: MONO, fs: 'normal', fw: 700, tz: '1.25em', mz: '12.5px', cap: [.105, 24], ink: '#F4EBDD', sub: '#F2A33A', paper: '#0B0A09', pink: '#F2A33A', dk: 'rgba(0,0,0,.6)', base: '#1A1512', tilt: .5, lights: 0 },
  night: { n: 'Starry night', ...serif, ink: '#F3EEFF', sub: '#F6D58A', paper: '#FFFDF6', pink: '#2A2350', dk: 'rgba(10,12,40,.6)', base: '#161A44', tilt: 1, lights: 1 },
  bloom: { n: 'Cherry blossom', ...serif, ink: '#6B2440', sub: '#99315A', paper: '#FFFFFF', pink: '#6B2440', dk: 'rgba(255,255,255,.75)', base: '#FBE3E8', tilt: 1, lights: 0 },
  photo: { n: 'Your photo', ...serif, ink: '#FFFFFF', sub: '#FFE7C2', paper: '#FFFDF8', pink: '#2B2523', dk: 'rgba(0,0,0,.55)', base: '#2A2624', tilt: 1, lights: 1 },
};
export const LOOK_IDS = Object.keys(LOOKS);
export const MONO_COLORS = ['#F4D9DF', '#E8DCCB', '#CFE0D4', '#CBD9EC', '#D9D0EA', '#FFFFFF', '#1E1E20', '#6B2737', '#22405C'];

// A saved (or draft) look { look, color, photo, dim } → everything needed to draw it
export function lookOf(x) {
  const photo = IMG.test(x?.photo || '') ? x.photo : '';
  let id = Object.hasOwn(LOOKS, x?.look) ? x.look : 'velvet'; if (id === 'photo' && !photo) id = x.draft ? 'photo' : 'velvet';
  const L = { id, ...LOOKS[id], photo, dim: Math.min(.8, Math.max(0, Number.isFinite(x?.dim) ? x.dim : .35)) };
  if (id === 'mono') {
    const c = HEX.test(x?.color) ? x.color : MONO_COLORS[0], light = lum(c) > .32, to = light ? '#000000' : '#ffffff';
    Object.assign(L, { base: c, color: c, ink: fit(mixHex(c, to, light ? .82 : .94), c, 7), sub: fit(mixHex(c, to, .62), c, 4.6), paper: '#FFFFFF', pink: '#26262A', dk: light ? 'rgba(255,255,255,.55)' : 'rgba(0,0,0,.3)' });
  }
  return L;
}
export const lookName = id => LOOKS[id].n;
export const tilt = (L, m) => TILT[m % 6] * L.tilt;
// The same colors and fonts for CSS (.bt and .bw in styles.css)
export const lookVars = L => `--ink:${L.ink};--muted:${L.sub};--gold:${L.sub};--paper:${L.paper};--pink:${L.pink};--dk:${L.dk};--base:${L.base};--g:${rgbOf(L.ink).join(',')};--ff:${L.ff.replace(/"/g, "'")};--fs:${L.fs};--fw:${L.fw};--tz:${L.tz};--mz:${L.mz}`;

export function lookFonts(L) {
  const id = 'font-booth-' + L.font;
  if (!$('#' + id)) document.head.insertAdjacentHTML('beforeend', `<link id="${id}" rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${FONTS[L.font]}&display=swap">`);
  const l = $('#' + id), css = l.sheet ? Promise.resolve() : new Promise(r => { l.addEventListener('load', r); l.addEventListener('error', r); });
  const all = css.then(() => Promise.all([`${L.fs} ${L.fw} 60px ${L.ff}`, `400 30px ${capsFont(L)}`, `600 30px ${capsFont(L)}`].map(f => document.fonts.load(f)))).catch(() => {});
  return Promise.race([all, new Promise(r => setTimeout(r, 3000))]); // no connection: the phone's own fonts
}
const capsFont = L => (L.font === 'mono' ? MONO : SANS);

// The custom background, decoded once. onload: draw again
let bgSrc = '', bgImg = null;
export function lookPhoto(L, onload) {
  if (L.id !== 'photo' || !L.photo) return null;
  if (bgSrc !== L.photo) { bgSrc = L.photo; const i = bgImg = new Image(); i.src = L.photo; i.decode().then(() => { i.ok = true; onload?.(); }, () => {}); }
  else if (!bgImg.ok && onload) bgImg.decode().then(onload, () => {});
  return bgImg.ok ? bgImg : null;
}
const photoReady = async L => { if (L.id === 'photo' && L.photo) { lookPhoto(L); await bgImg.decode().catch(() => {}); } };

// ---------- Backgrounds ----------
const rnd = s => () => ((s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9E3779B9 | 0) >>> 0) / 4294967296; // the same "random" spots every time
const fill = (g, W, H, c) => { g.fillStyle = c; g.fillRect(0, 0, W, H); };
function grain(g, W, H, k, a, seed = 9) {
  const r = rnd(seed), d = Math.max(1, 2 * k); for (let i = 0; i < 9000; i++) { g.fillStyle = i % 2 ? `rgba(255,255,255,${a})` : `rgba(60,30,20,${a})`; g.fillRect(r() * W, r() * H, d, d); }
}
const PAINT = {
  velvet(g, W, H, k) {
    const step = Math.max(1, Math.round(3 * k));
    for (let i = 0; i < W; i += step) { const x = i / k, t = Math.sin(x / 21) + .35 * Math.sin(x / 8.5 + 1); g.fillStyle = `hsl(347 ${62 - t * 3}% ${17 + t * 5.2}%)`; g.fillRect(i, 0, step, H); }
    const v = g.createRadialGradient(W / 2, H * .47, Math.min(W, H) * .28, W / 2, H * .5, Math.hypot(W, H) * .57);
    v.addColorStop(0, 'rgba(255,170,140,.16)'); v.addColorStop(.5, 'rgba(20,0,8,.12)'); v.addColorStop(1, 'rgba(12,0,6,.78)'); fill(g, W, H, v);
  },
  mono(g, W, H, k, L) { fill(g, W, H, L.base); },
  scrap(g, W, H, k) {
    fill(g, W, H, '#F3E9DA'); g.fillStyle = 'rgba(150,120,95,.14)'; const s = 54 * k, w = Math.max(1, 2 * k);
    for (let i = s; i < W; i += s) g.fillRect(i, 0, w, H); for (let i = s; i < H; i += s) g.fillRect(0, i, W, w); grain(g, W, H, k, .05);
  },
  mag(g, W, H, k) { fill(g, W, H, '#F6F2EC'); grain(g, W, H, k, .03); },
  film(g, W, H, k) {
    fill(g, W, H, '#1A1512');
    for (const [x, y, r, c] of [[W, H * .16, .62, '232,108,38'], [0, H * .78, .55, '190,52,40']]) { const l = g.createRadialGradient(x, y, 0, x, y, Math.max(W, H * .5) * r); l.addColorStop(0, `rgba(${c},.5)`); l.addColorStop(1, `rgba(${c},0)`); fill(g, W, H, l); }
    grain(g, W, H, k, .05); g.fillStyle = 'rgba(240,228,208,.82)'; const h = 30 * k, w = 20 * k, gap = 58 * k;
    for (let y = gap * .4; y < H; y += gap) for (const x of [11 * k, W - 11 * k - w]) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, 5 * k); else g.rect(x, y, w, h); g.fill(); } // the film's holes
  },
  night(g, W, H, k) {
    const s = g.createLinearGradient(0, 0, W * .3, H); s.addColorStop(0, '#0B1030'); s.addColorStop(.55, '#232257'); s.addColorStop(1, '#5A3A70'); fill(g, W, H, s);
    const r = rnd(41); for (let i = 0; i < Math.min(700, W * H / (5200 * k * k)); i++) { const a = r(); g.fillStyle = `rgba(255,250,235,${.2 + a * .7})`; g.beginPath(); g.arc(r() * W, r() * H, (.8 + a * a * 2.4) * k, 0, 7); g.fill(); }
    for (let i = 0; i < 14; i++) { const x = r() * W, y = r() * H, q = (10 + r() * 14) * k; g.fillStyle = 'rgba(255,240,205,.85)'; g.beginPath(); for (let j = 0; j < 8; j++) { const t = j * Math.PI / 4, d = j % 2 ? q * .16 : q; g.lineTo(x + Math.sin(t) * d, y - Math.cos(t) * d); } g.fill(); } // four-point sparkles
  },
  bloom(g, W, H, k) {
    const s = g.createLinearGradient(0, 0, W * .4, H); s.addColorStop(0, '#FDEFF1'); s.addColorStop(1, '#F5C6D3'); fill(g, W, H, s); const r = rnd(7);
    const petal = (x, y, q, a, c) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = c; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-q * .75, -q * .5, -q * .5, -q * 1.15, -q * .1, -q); g.lineTo(0, -q * .88); g.lineTo(q * .1, -q); g.bezierCurveTo(q * .5, -q * 1.15, q * .75, -q * .5, 0, 0); g.fill(); g.restore(); };
    for (let i = 0; i < 46; i++) petal(r() * W, r() * H, (12 + r() * 12) * k, r() * 7, `rgba(236,140,168,${.25 + r() * .35})`); // falling petals
    const flower = (x, y, q) => { const a = r() * 6; for (let i = 0; i < 5; i++) petal(x, y, q, a + i * Math.PI * .4, i % 2 ? '#F7A9BF' : '#F9BACB'); g.fillStyle = '#C8456F'; g.beginPath(); g.arc(x, y, q * .15, 0, 7); g.fill(); };
    for (const d of [0, 1]) { const X = x => (d ? W - x * k : x * k); g.strokeStyle = '#8A5A52'; g.lineCap = 'round'; g.lineWidth = 9 * k; g.beginPath(); g.moveTo(X(-10), 40 * k); g.quadraticCurveTo(X(120), 30 * k, X(235), 92 * k); g.stroke(); // a branch in each top corner
      for (const [x, y, q] of [[28, 48, 44], [98, 26, 34], [120, 76, 38], [188, 66, 34], [238, 98, 28], [40, 122, 28]]) flower(X(x), y * k, q * k); }
  },
  photo(g, W, H, k, L, img) {
    if (img) { const w = img.naturalWidth, h = img.naturalHeight, s = Math.max(W / w, H / h); g.drawImage(img, (W - w * s) / 2, (H - h * s) / 2, w * s, h * s); fill(g, W, H, `rgba(0,0,0,${L.dim})`); }
    else { const s = g.createLinearGradient(0, 0, W, H); s.addColorStop(0, '#6E7F8D'); s.addColorStop(1, '#3B3340'); fill(g, W, H, s); }
  },
};
export const paint = (g, W, H, k, L, img) => PAINT[L.id](g, W, H, k, L, img);
// A string of lights. top: how far down it hangs
export function lights(g, W, k, top) {
  const sag = x => top + 92 * k * (1 - ((x - W / 2) / (W / 2)) ** 2), n = Math.max(6, Math.round(W / (85 * k)));
  g.strokeStyle = 'rgba(20,6,8,.85)'; g.lineWidth = 4 * k; g.beginPath(); for (let x = 0; x <= W; x += 8) g.lineTo(x, sag(x) - 14 * k); g.stroke();
  for (let i = 0; i < n; i++) {
    const x = (i + .5) * W / n, y = sag(x), r = 58 * k, l = g.createRadialGradient(x, y, 2 * k, x, y, r);
    l.addColorStop(0, 'rgba(255,214,140,.75)'); l.addColorStop(1, 'rgba(255,190,110,0)'); g.fillStyle = l; g.fillRect(x - r, y - r, r * 2, r * 2);
    g.fillStyle = '#FFF1CF'; g.beginPath(); g.arc(x, y, 10 * k, 0, 7); g.fill();
  }
}

// ---------- The poster: the year on one picture, the size of a phone story (1080 x 1920) ----------
// Strips in columns that end up about as tall as each other, with the column count that makes the strips biggest
function pack(pics, bw, bh, gap, edge, foot) {
  const max = pics.length === 1 ? 520 : pics.length < 4 ? 370 : 330; let best = null;
  const at = (c, w) => {
    const all = pics.map(p => ({ ...p, h: (w - edge * 2) * Math.min(3.4, p.r) + edge + foot })), cols = Array.from({ length: c }, () => ({ h: -gap, p: [] }));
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
// g: a 1080 x 1920 drawing · pics: [{ m, i }] · img: the custom background
export function drawPoster(g, pics, names, y, L, img, n = pics.length) {
  const W = 1080, H = 1920, GAP = 28, EDGE = 10, FOOT = L.id === 'scrap' ? 52 : 46, caps = capsFont(L), sp = L.font === 'mono' ? 2 : 7;
  g.textBaseline = 'alphabetic'; paint(g, W, H, 1, L, img); if (L.lights) lights(g, W, 1, 62);
  if (L.id === 'velvet') grain(g, W, H, 1, .035);
  const F = (px, w = L.fw) => `${L.fs} ${w} ${px}px ${L.ff}`;
  const size = (s, px, max, w) => { do g.font = F(px, w); while (g.measureText(s).width > max && --px > 34); };
  const spaced = (s, x, yy, w, al = 'center', px = 29) => { g.font = `${w} ${px}px ${caps}`; g.textAlign = 'left'; const ch = [...s].map(l => [l, g.measureText(l).width + sp]), t = ch.reduce((a, [, k]) => a + k, -sp); let p = al === 'center' ? x - t / 2 : al === 'right' ? x - t : x; for (const [l, k] of ch) { g.fillText(l, p, yy); p += k; } }; // spaced by hand: Safari can't on its own
  if (L.id === 'photo') { g.shadowColor = 'rgba(0,0,0,.65)'; g.shadowBlur = 18; }
  let box;
  if (L.id === 'mag') { // a cover: the year as big as the page
    let px = 520; do g.font = F(px); while (g.measureText(String(y)).width > W - 110 && (px -= 4) > 100);
    const t = g.measureText(String(y)), b = 70 + t.actualBoundingBoxAscent; g.textAlign = 'center'; g.fillStyle = L.sub; g.fillText(String(y), W / 2, b);
    g.fillStyle = L.ink; g.fillRect(64, b + 52, W - 128, 3); g.textAlign = 'left'; let q = 54; do g.font = `italic 500 ${q}px ${SERIF}`; while (g.measureText(names).width > 500 && --q > 24); g.fillText(names, 64, b + 120); spaced('THE PHOTOBOOTH ISSUE', W - 64, b + 113, 600, 'right', 23);
    g.fillRect(64, H - 106, W - 128, 3); g.font = `italic 500 34px ${SERIF}`; g.textAlign = 'left'; g.fillText(`${n} of 12 months`, 64, H - 54); box = { x: 64, y: b + 160, w: W - 128, h: H - 135 - (b + 160) };
  } else {
    const a = L.lights ? 300 : 212, bigger = L.font === 'hand' ? 150 : L.font === 'mono' ? 84 : L.font === 'sans' ? 98 : 116;
    g.fillStyle = L.ink; size(names, bigger, W - 140); g.textAlign = 'center'; g.fillText(names, W / 2, a, W - 100); g.fillStyle = L.sub;
    if (L.font === 'hand') { g.font = F(62, 500); g.fillText(`our ${y} in photobooths`, W / 2, a + 74); g.font = F(62); g.fillStyle = L.ink; g.fillText(n === 12 ? '12 months, 12 booths, one us' : `${n} of 12 months, and counting`, W / 2, 1850); }
    else { spaced(`OUR ${y} IN PHOTOBOOTHS`, W / 2, a + 64, 400); spaced(`${n} OF 12 MONTHS`, W / 2, 1846, 600); }
    box = { x: 70, y: a + 125, w: W - 140, h: 1740 - (a + 125) };
  }
  g.shadowColor = 'transparent';
  const b = pack(pics.map(p => ({ ...p, r: (p.i.naturalHeight || p.i.height) / (p.i.naturalWidth || p.i.width) })), box.w, box.h, GAP, EDGE, FOOT); let x = box.x + (box.w - b.cols.length * b.w - (b.cols.length - 1) * GAP) / 2;
  for (const k of b.cols) {
    let yy = box.y + (box.h - k.h) / 2;
    for (const p of k.p) {
      const w = b.w, h = p.h, iw = w - EDGE * 2, ih = h - EDGE - FOOT, pw = p.i.naturalWidth || p.i.width, ph = p.i.naturalHeight || p.i.height, nh = Math.min(ph, pw * ih / iw); // a very long strip is trimmed top and bottom
      g.save(); g.translate(x + w / 2, yy + h / 2); g.rotate(tilt(L, p.m) * Math.PI / 180);
      const deep = lum(L.base) < .2; g.shadowColor = deep ? 'rgba(4,0,4,.6)' : 'rgba(60,25,30,.28)'; g.shadowBlur = deep ? 34 : 22; g.shadowOffsetY = deep ? 16 : 9; g.fillStyle = L.paper; g.fillRect(-w / 2, -h / 2, w, h); g.shadowColor = 'transparent';
      g.drawImage(p.i, 0, (ph - nh) / 2, pw, nh, -iw / 2, -h / 2 + EDGE, iw, ih);
      g.textAlign = 'center'; g.fillStyle = L.pink; g.font = `${L.fs} ${L.fw} ${Math.min(L.cap[1], w * L.cap[0])}px ${L.ff}`; g.fillText(L.font === 'hand' ? MONTHS[p.m].toLowerCase() : MONTHS[p.m], 0, h / 2 - 15, iw);
      if (L.tape) { g.translate((p.m % 2 ? .12 : -.12) * w, -h / 2); g.rotate((p.m % 2 ? 5 : -6) * Math.PI / 180); const t = w * .44; g.globalAlpha = .85; g.fillStyle = L.tape[p.m % 4]; g.fillRect(-t / 2, -17, t, 34); g.globalAlpha = .3; g.fillStyle = '#fff'; for (let i = -t / 2 + 6; i < t / 2 - 5; i += 14) g.fillRect(i, -17, 5, 34); }
      g.restore(); yy += h + GAP;
    }
    x += b.w + GAP;
  }
}
export async function makePoster(list, names, y, L) {
  const [pics] = await Promise.all([Promise.all(list.map(async ([m, x]) => { const i = new Image(); i.src = x.photo; await i.decode(); return { m, i }; })), lookFonts(L), photoReady(L)]);
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1920; drawPoster(c.getContext('2d'), pics, names, y, L, lookPhoto(L));
  return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('no poster'))), 'image/jpeg', .9));
}
