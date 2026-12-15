// Custom color themes: a main color, an accent and Light or Dark become every color token a built-in theme has.
// A custom theme's id carries its colors ("c-1f2c5b-daa06d-l"), so presets, clocks and the timer can store it like any other theme name.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const HEX6 = /^#[0-9a-f]{6}$/i;
export const rgbOf = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const hexOf = c => '#' + c.map(x => Math.round(clamp(x, 0, 255)).toString(16).padStart(2, '0')).join('');
export const lum = h => rgbOf(h).map(x => (x /= 255) <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4).reduce((a, x, i) => a + x * [.2126, .7152, .0722][i], 0);
export const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
export const mixHex = (a, b, k) => { const x = rgbOf(a), y = rgbOf(b); return hexOf(x.map((v, i) => v + (y[i] - v) * k)); };
// hex <-> HSV (the picker) and HSL (the palette): h 0-360, the rest 0-1
export function toHsv(hex) {
  const [r, g, b] = rgbOf(hex).map(x => x / 255), mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  const h = !d ? 0 : mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, mx ? d / mx : 0, mx];
}
export const fromHsv = (h, s, v) => hexOf([5, 3, 1].map(n => { const k = (n + h / 60) % 6; return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))); }));
export function toHsl(hex) { const [h, s, v] = toHsv(hex), l = v * (1 - s / 2); return [h, l <= 0 || l >= 1 ? 0 : (v - l) / Math.min(l, 1 - l), l]; }
export const hsl = (h, s, l) => { s = clamp(s); l = clamp(l); const a = s * Math.min(l, 1 - l); return hexOf([0, 8, 4].map(n => { const k = (n + (((h % 360) + 360) % 360) / 30) % 12; return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); })); };
// Move a color lighter or darker, keeping its hue, until it reads on every one of `on`
export function fit(hex, on, min) {
  on = [].concat(on);
  const ok = c => on.every(b => ratio(c, b) >= min); if (ok(hex)) return hex;
  const [h, s, l] = toHsl(hex);
  const go = dir => { for (let x = l; x >= 0 && x <= 1; x += dir * .01) { const c = hsl(h, s, x); if (ok(c)) return [c, Math.abs(x - l)]; } return null; };
  const a = go(1), b = go(-1);
  if (a && b) return a[1] <= b[1] ? a[0] : b[0];
  if (a || b) return (a || b)[0];
  const worst = c => Math.min(...on.map(x => ratio(c, x))); return worst('#ffffff') >= worst('#111111') ? '#ffffff' : '#111111';
}
const onInk = bg => (ratio('#ffffff', bg) >= 4.5 ? '#ffffff' : '#0a0a0a');

export const themeId = ({ m, a, d }) => `c-${m.slice(1)}-${a.slice(1)}-${d ? 'd' : 'l'}`.toLowerCase();
export function themeOf(id) { const x = /^c-([0-9a-f]{6})-([0-9a-f]{6})-([dl])$/.exec(id || ''); return x && { m: '#' + x[1], a: '#' + x[2], d: x[3] === 'd' }; }
export const themeName = id => { const c = themeOf(id); return c ? (c.m === GOTH ? `Gothic ${c.a.toUpperCase()}` : `Custom ${c.m.toUpperCase()}`) : id; };
// Light and dark are one switch for the whole app (data-lux on the page), so a color theme is only a color. Older saves carry a mode: the theme
// once called Dark is Default's dark version, and a custom color's id may end in -d. normT() drops that.
export const normT = t => (t === 'dark' ? 'default' : themeOf(t)?.d ? t.slice(0, -1) + 'l' : t);
// Every built-in color is drawn by hand for one mode. Its other version is worked out from these two colors (main, accent).
const DARK = { light: '5c4508 f5c94a', pink: '5d1d38 f490b8', green: '23573d 8fd68a', purple: '3b2259 b48cff', gray: '383c42 a9bdd6', sunset: '8a2f52 ffa25e', ocean: '123f66 5cc8e8', brutal: '191919 ffd21f', industrial: '1d1b1a e86a3c',
  sakura: '6b2a3c f58fb0', waves: '17505f 5abee2', bamboo: '2f5a2a 8fd07a', christmas: '63171e e8bf5a', hearts: '6b1f3c ff6f95', kisses: '611a26 ff8fa3', sunny: '6b3d08 ffb938', rainy: '2f3c4c 7fc0e8', moody: '2a2e36 8fa6d8', gothic: '222226 c9c9d2', cherry: '5e0a18 ff4d67', manga: '161616 ff4655' };
const LIGHT = { night: '5b35b0 8a55f0', starry: '2a3a8c e0a83a', retro: '2b2d7a e0384b', gothic: '1a1a1e 5b5b66', cherry: '8a0f24 cf1736', manga: '121212 d0021b' };
// Custom Gothic: a custom color whose main is this black; only its accent is picked
export const GOTH = '#17171a', isGoth = id => themeOf(id)?.m === GOTH;
// Manga on paper: whiter than a worked-out gray
const TWEAK = { 'manga-light': { sheet: '#fbfaf6', 'sheet-g': '#fbfaf6', 'panel-g': '#ffffff', field: '#efeee9', 'lo-g': 'linear-gradient(160deg,#ffffff 0%,#f1f0eb 100%)', 'lo-edge': '#c9c8c2', 'k-top': '#ffffff', 'k-bg': '#f1f0eb', 'k-text': '#141414' } };
// The worked-out version a theme uses in this mode, or null when its own hand-made one fits
export function altOf(t, dark) {
  const c = themeOf(t); if (c) return { ...c, d: dark };
  const p = (dark ? DARK : LIGHT)[t]?.split(' '); return p ? { m: '#' + p[0], a: '#' + p[1], d: dark } : null;
}

export function palette({ m, a, d }) {
  const [h, s, l] = toHsl(m), [ah, as, al] = toHsl(a), g = (x, y, deg = 160) => `linear-gradient(${deg}deg,${x} 0%,${y} 100%)`;
  const v = {}, S = Math.min(s, .7);
  if (d) {
    const sheet = hsl(h, Math.min(s, .5), .065), sheet2 = hsl(h, Math.min(s, .5), .13), panel = hsl(h, Math.min(s, .45), .13);
    const hdr = fit(l > .34 ? hsl(h, s, .24) : m, '#ffffff', 9), hdr2 = fit(hsl(h + 14, s, Math.min(.36, toHsl(hdr)[2] + .1)), '#ffffff', 7.5);
    const ink = fit(hsl(h, Math.min(s, .6), .91), [sheet, sheet2, panel], 10), muted = fit(hsl(h, Math.min(s, .35), .68), [sheet2, panel], 5);
    const field = hsl(h, Math.min(s, .45), .2), line = hsl(h, Math.min(s, .45), .3);
    const modal = hsl(h, Math.min(s, .5), .15), modal2 = hsl(h, Math.min(s, .5), .07);
    const kt = hsl(ah, Math.min(as, .5), .26), kb = hsl(ah, Math.min(as, .5), .18), hi = fit(a, '#ffffff', 4.5);
    Object.assign(v, {
      hdr, 'hdr-g': g(hdr, hdr2, 135), logo: fit(hsl(ah, as, Math.max(al, .8)), [hdr, hdr2], 5), 'logo-sh': 'rgba(0,0,0,.4)',
      sheet, 'sheet-g': `linear-gradient(180deg,${sheet} 0%,${sheet2} 100%)`, dots: `${ink}14`,
      'exam-g': g('#CB3D4A', '#A02633'), 'exam-ink': '#fff', 'bday-g': g('#B8478A', '#952F6C'), 'bday-ink': '#fff', 'ev-b': '#F07AB8',
      'hol-g': g('#247C4D', '#1B6A40'), 'hol-ink': '#fff', 'ev-h': '#45C985', 'tag-bg': 'rgba(0,0,0,.5)', 'tag-ink': '#fff', chip: `${ink}24`,
      'we-g': g(hsl(h, S, .2), hsl(h, S, .13)), 'we-ink': fit(a, hsl(h, S, .2), 5), ink, muted,
      'panel-g': `linear-gradient(180deg,${panel} 0%,${hsl(h, Math.min(s, .45), .1)} 100%)`, line, ledge: 'rgba(0,0,0,.55)',
      'hi-g': g(hi, mixHex(hi, '#000000', .22)), 'hi-ink': '#fff', 'mid-g': g(fit(hsl(h, S, .33), '#ffffff', 5), hsl(h, S, .24)), 'mid-ink': '#fff',
      'lo-g': g(hsl(h, Math.min(s, .4), .17), hsl(h, Math.min(s, .4), .12)), 'lo-ink': fit(muted, hsl(h, Math.min(s, .4), .17), 5), 'lo-edge': line,
      'cal-g': g(hsl(h, S, .17), hsl(h, S, .11)), 'cal-ink': ink, 'cal-edge': hsl(h, Math.min(s, .45), .24),
      'cal-head-g': `linear-gradient(90deg,${sheet},${hsl(h, S, .25)} 50%,${sheet})`, 'cal-head-ink': fit(hsl(ah, as, .8), [sheet, hsl(h, S, .25)], 5),
      today: fit(a, [modal, hsl(h, S, .17), panel], 5), hov: '1.3',
      'modal-g': g(modal, modal2), 'modal-ink': fit(ink, [modal, modal2, hdr, hdr2], 6), field, 'field-ink': fit(ink, field, 7),
      backdrop: 'rgba(0,0,0,.75)', danger: fit('#FF8A8A', [modal, hdr], 4.5),
      'k-bg': kb, 'k-top': kt, 'k-ink': fit(hsl(ah, as, .6), kt, 3), 'k-text': fit(hsl(ah, as, .8), [kt, kb], 5.5), 'k-shadow': 'rgba(0,0,0,.65)',
      'k-sel': a, 'k-sel-top': mixHex(a, '#ffffff', .18), 'k-sel-edge': mixHex(a, '#ffffff', .6),
      'nav-g': g(modal, modal2), 'nav-edge': line, toast: hi, 'toast-ink': '#fff', err: fit('#FF8A8A', [panel, modal], 5), del: fit('#FF8F8F', [kt, kb], 4.5), 'color-scheme': 'dark',
    });
  } else {
    const bar = ratio('#ffffff', m) < 3; // a light main color: the bar and windows stay light, with dark text
    const deep = fit(hsl(h, Math.min(s, .75), Math.min(l, .34)), '#ffffff', 6), sheet = hsl(h, Math.min(s, .42), .92), sheet2 = hsl(ah, Math.min(as, .4), .9);
    const ink = fit(hsl(h, Math.min(s, .55), .2), [sheet, sheet2], 9), muted = fit(hsl(h, Math.min(s, .25), .42), [sheet, sheet2, '#ffffff'], 4.8);
    const hdr = bar ? fit(m, ink, 5.2) : fit(m, '#ffffff', 4.6), hdr2 = bar ? mixHex(hdr, '#ffffff', .4) : fit(hsl(h + 10, s, Math.min(l + .1, .5)), '#ffffff', 4.6);
    const modal = bar ? '#ffffff' : hsl(h, Math.min(s, .7), Math.min(toHsl(deep)[2], .3)), modal2 = bar ? hsl(h, Math.min(s, .7), .93) : hsl(h, Math.min(s, .7), Math.min(toHsl(deep)[2], .3) * .68);
    const field = hsl(h, Math.min(s, .35), .88), kt = hsl(ah, Math.min(as, .7), .955), kb = hsl(ah, Math.min(as, .6), .88);
    const cal = bar ? '#ffffff' : deep, cal2 = bar ? hsl(h, Math.min(s, .7), .94) : mixHex(deep, '#000000', .25), calInk = bar ? ink : '#ffffff';
    const hi = bar ? fit(a, '#ffffff', 4.6) : deep;
    Object.assign(v, {
      hdr, 'hdr-g': g(hdr, hdr2, 135), logo: fit(bar ? ink : '#ffffff', [hdr, hdr2], bar ? 5 : 4.5), 'logo-sh': bar ? 'rgba(0,0,0,.1)' : 'rgba(0,0,0,.25)',
      sheet, 'sheet-g': `linear-gradient(180deg,${sheet} 0%,${sheet2} 100%)`, dots: `${ink}12`,
      'exam-g': g('#CE4040', '#AE2A2A'), 'exam-ink': '#fff', 'tag-bg': 'rgba(255,255,255,.92)', 'tag-ink': ink, chip: bar ? `${ink}1a` : 'rgba(255,255,255,.14)',
      'we-g': g(mixHex(cal, '#ffffff', bar ? 0 : .12), cal2), 'we-ink': fit(a, [mixHex(cal, '#ffffff', bar ? 0 : .12), cal2], 4.5), ink, muted,
      'panel-g': `linear-gradient(180deg,#FFFFFF 65%,${hsl(ah, Math.min(as, .6), .97)} 100%)`, line: bar ? hsl(h, Math.min(s, .5), .6) : deep, ledge: `${ink}33`,
      'hi-g': g(hi, mixHex(hi, '#000000', .18)), 'hi-ink': '#fff', 'mid-g': g(hsl(h, Math.min(s, .4), .84), hsl(h, Math.min(s, .4), .76)), 'mid-ink': fit(ink, hsl(h, Math.min(s, .4), .76), 6),
      'lo-g': g(hsl(h, Math.min(s, .3), .96), hsl(h, Math.min(s, .3), .9)), 'lo-ink': fit(muted, hsl(h, Math.min(s, .3), .9), 5), 'lo-edge': hsl(h, Math.min(s, .3), .82),
      'cal-g': g(cal, cal2), 'cal-ink': calInk, 'cal-edge': bar ? hsl(h, Math.min(s, .4), .82) : 'transparent',
      'cal-head-g': bar ? `linear-gradient(90deg,${hsl(h, s, .9)},${hsl(h, s, .82)} 50%,${hsl(h, s, .9)})` : `linear-gradient(90deg,${cal2},${cal} 50%,${cal2})`, 'cal-head-ink': bar ? fit(ink, hsl(h, s, .82), 5) : '#fff',
      today: fit(a, [cal, cal2, modal, modal2], 4.5), hov: bar ? '.97' : '1.18',
      'modal-g': g(modal, modal2), 'modal-ink': bar ? fit(ink, [modal2, hdr, hdr2], 5) : '#ffffff', field, 'field-ink': fit(ink, field, 7),
      backdrop: hexOf(rgbOf(ink).map(x => x * .4)) + 'aa', danger: fit(bar ? '#B3261E' : '#FFB4B4', [modal, modal2, hdr], 4.5),
      'k-bg': kb, 'k-top': kt, 'k-ink': fit(a, kt, 2.2), 'k-text': fit(hsl(ah, as, Math.min(al, .4)), [kt, kb], 5), 'k-shadow': bar ? 'rgba(0,0,0,.2)' : 'rgba(0,0,0,.35)',
      'k-sel': a, 'k-sel-top': mixHex(a, '#ffffff', .2), 'k-sel-edge': '#fff',
      'nav-g': g(hsl(h, Math.min(s, .4), .82), hsl(h, Math.min(s, .4), .7)), 'nav-edge': 'rgba(255,255,255,.5)', toast: deep, 'toast-ink': '#fff', err: '#B3261E', del: fit('#B3402B', [kt, kb], 4.5), 'color-scheme': 'light',
    });
  }
  v['k-sel-ink'] = ratio('#ffffff', a) >= 4.5 ? '#ffffff' : '#0a0a0a'; // one of the two always reads
  v['k-sel-top'] = fit(v['k-sel-top'], v['k-sel-ink'], 4.6);
  v['today-ink'] = onInk(v.today);
  return v;
}
const rule = (id, c, lux) => `:root[data-theme="${id}"][data-lux=${lux}],:root[data-lux=${lux}] .fth-${id}{${Object.entries({ ...palette(c), ...TWEAK[id + '-' + lux] }).map(([k, x]) => (k === 'color-scheme' ? `${k}:${x}` : `--${k}:${x}`)).join(';')}}`;
export const themeCss = id => [false, true].map(d => { const c = altOf(id, d); return c ? rule(id, c, d ? 'dark' : 'light') : ''; }).join('');
