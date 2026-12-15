// Clock faces for the focus timer and the clock widget. Each is drawn compact (sidebar) or full screen.
// makeClock(host, small, act) → { set(kind), draw(st) }
//   Timer: st = { l: ms left, T: ms total, lbl: 'Focus · 25 min', name: 'Focus' | 'Break' | 'Long break' | 'Together', min, running }
//   Clock: st = { wall: true, str: '10:42' or '10:42:07', pair: ['10', '42'(, '07')], p: share of the minute gone, name, lbl, ampm, tzl,
//                 h, m, s (numbers for analog hands), wd: weekday Mon=0, dow, dd, mon, say: spoken text }
//   act(a) is called by the Industrial face's keys: 'ok' (start / pause), 'up' / 'dn' (one minute more / less). No act: no keys.

import { mixHex } from './colors.js';

export const CLOCKS = [
  ['original', 'Original ring'], ['hourglass', 'Hourglass'], ['industrial', 'Industrial'], ['flip', 'Flip clock'], ['digital', 'Digital'],
  ['analog', 'Analog sky'], ['nixie', 'Nixie tubes'], ['dots', 'Dot matrix'],
];
// Faces that make sense for telling the time (the hourglass only counts down)
export const WALL = CLOCKS.filter(([k]) => k !== 'hourglass');

const pad = n => String(n).padStart(2, '0');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const split = l => { const s = Math.ceil(Math.max(0, l) / 1000); return [pad(Math.floor(s / 60)), pad(s % 60)]; };
const uid = () => Math.random().toString(36).slice(2, 8);
const frac = st => st.wall ? st.p : Math.min(1, Math.max(0, st.l / st.T)); // timer: share of the time still left; clock: share of the minute gone
const disp = st => st.wall ? st.str : split(st.l).join(':');
const pairOf = st => st.wall ? st.pair : split(st.l);
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

// Fonts load only when a face that needs one is picked
const FONTS = { flip: 'Oswald:wght@500;600', nixie: 'Nixie+One', dots: 'Pixelify+Sans:wght@500', industrial: 'JetBrains+Mono:wght@400;500;700' };
function font(k) {
  const f = FONTS[k]; if (!f || document.getElementById('font-clk-' + k)) return;
  document.head.insertAdjacentHTML('beforeend', `<link id="font-clk-${k}" rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${f}&display=swap">`);
}

// 5×7 dot-matrix digits (Dot matrix and Industrial)
const F5 = {
  0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'], 1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'], 3: ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'], 5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'], 7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'], 9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ':': ['0', '0', '1', '0', '1', '0', '0'],
};
function dotSVG(str, off) {
  let x = 0, out = '';
  for (const ch of str) {
    const g = F5[ch]; if (!g) continue;
    g.forEach((row, y) => [...row].forEach((b, c) => { if (b === '1' || off) out += `<circle class="${b === '1' ? 'on' : 'off'}" cx="${x + c + 0.5}" cy="${y + 0.5}" r="0.38"/>`; }));
    x += g[0].length + 1;
  }
  return `<svg viewBox="0 0 ${x - 1} 7" aria-hidden="true">${out}</svg>`;
}

// Seven-segment digits (Digital), with the unlit segments faintly visible
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
const hz = (x, y, n, t = 10) => `${x},${y} ${x + t / 2},${y - t / 2} ${x + n - t / 2},${y - t / 2} ${x + n},${y} ${x + n - t / 2},${y + t / 2} ${x + t / 2},${y + t / 2}`;
const vt = (x, y, n, t = 10) => `${x},${y} ${x + t / 2},${y + t / 2} ${x + t / 2},${y + n - t / 2} ${x},${y + n} ${x - t / 2},${y + n - t / 2} ${x - t / 2},${y + t / 2}`;
const SEGP = { a: hz(8, 6, 42), g: hz(8, 52, 42), d: hz(8, 98, 42), f: vt(6, 8, 42), b: vt(52, 8, 42), e: vt(6, 54, 42), c: vt(52, 54, 42) };
function segSVG(str) {
  let x = 12, out = ''; // room for the slant of the first digit
  for (const ch of str) {
    if (ch === ':') { out += `<rect class="on" x="${x + 2}" y="30" width="9" height="9" rx="1"/><rect class="on" x="${x - 2}" y="68" width="9" height="9" rx="1"/>`; x += 22; continue; }
    out += `<g transform="translate(${x} 0) skewX(-6)">${Object.entries(SEGP).map(([s, p]) => `<polygon class="${SEG[ch]?.includes(s) ? 'on' : 'off'}" points="${p}"/>`).join('')}</g>`;
    x += 66;
  }
  return `<svg viewBox="0 0 ${x + 4} 106" aria-hidden="true">${out}</svg>`;
}

// Bukas sun drawn in dots (Industrial screen)
const SUN_DOTS = (() => {
  let o = '';
  for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) if (!((x === 0 || x === 5) && (y === 0 || y === 5))) o += `<circle cx="${7 + x * 2}" cy="${7 + y * 2}" r=".75"/>`;
  [[12, 1], [12, 23], [1, 12], [23, 12], [4.5, 4.5], [19.5, 4.5], [4.5, 19.5], [19.5, 19.5]].forEach(([x, y]) => { o += `<circle cx="${x}" cy="${y}" r=".9"/>`; });
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${o}</svg>`;
})();
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const CHEV = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 14l5-5 5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// The sky through the day (Analog sky): hour, color at the top, color at the horizon
const SKY = [[0, '#0B1440', '#24306E'], [4.5, '#1A1F5C', '#4A3F86'], [6, '#4A4E9C', '#F0A07C'], [8, '#5FA8DC', '#FBE0B4'], [12, '#57AEE6', '#CBEBF6'], [16, '#5BA6DD', '#FBE3AE'], [18, '#5A4C9A', '#F58F66'], [19.5, '#241F5E', '#7A4A8C'], [24, '#0B1440', '#24306E']];
const SKY_HILLS = [['#8CC9A6', '#5FAE8B', '#3F8F78'], ['#7B5C93', '#4E4580', '#2F3167'], ['#2C3A78', '#1A2558', '#101940']]; // day, dawn and dusk, night
const SKY_STARS = [[52, 48, 1.4], [78, 32, 1], [128, 40, 1.5], [150, 66, 1], [38, 84, 1.1], [108, 58, .9], [160, 94, 1.3], [66, 74, .9]];

const FACES = {
  // The ring the timer always had
  original(h) {
    h.innerHTML = '<div class="ring cf-ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52"/><circle class="arc" cx="60" cy="60" r="52"/></svg><b></b><small></small></div>';
    const arc = h.querySelector('.arc'), b = h.querySelector('b'), s = h.querySelector('small');
    return st => { b.textContent = disp(st); s.textContent = st.lbl; h.firstChild.classList.toggle('long', disp(st).length > 5); arc.style.strokeDashoffset = String(2 * Math.PI * 52 * (1 - frac(st))); };
  },

  // Sand runs from the top bulb into the bottom one
  hourglass(h) {
    const id = 'hg' + uid(), glass = 'M22 18 H78 C78 50 56 70 52 85 C56 100 78 120 78 152 H22 C22 120 44 100 48 85 C44 70 22 50 22 18Z';
    h.innerHTML = `<div class="cf-hg"><svg viewBox="0 0 100 170" aria-hidden="true"><defs><clipPath id="${id}"><path d="${glass}"/></clipPath></defs>`
      + '<rect class="hg-post" x="14" y="14" width="4" height="142" rx="2"/><rect class="hg-post" x="82" y="14" width="4" height="142" rx="2"/>'
      + `<g clip-path="url(#${id})"><rect class="hg-glass" width="100" height="170"/><rect class="hg-top" x="0" width="100"/><path class="hg-bot"/><line class="hg-run" x1="50" y1="84" x2="50" y2="152"/></g>`
      + `<path class="hg-line" d="${glass}"/><rect class="hg-cap" x="8" y="6" width="84" height="12" rx="5"/><rect class="hg-cap" x="8" y="152" width="84" height="12" rx="5"/></svg><b></b><small></small></div>`;
    const top = h.querySelector('.hg-top'), bot = h.querySelector('.hg-bot'), run = h.querySelector('.hg-run'), b = h.querySelector('b'), s = h.querySelector('small'), box = h.firstChild;
    return st => {
      const p = frac(st), ty = 84 - 58 * p, by = 152 - 52 * (1 - p);
      top.setAttribute('y', ty); top.setAttribute('height', 86 - ty);
      bot.setAttribute('d', `M0 170 V${by + 10} Q50 ${by - 9} 100 ${by + 10} V170Z`);
      run.setAttribute('y2', Math.max(86, by));
      box.classList.toggle('run', st.running && p > 0);
      b.textContent = split(st.l).join(':'); s.textContent = st.lbl;
    };
  },

  // Retro-futuristic device: black dot screen, warm gray body, pill keys and an orange check button
  industrial(h, small, act) {
    h.innerHTML = '<div class="cf-ind"><div class="ind-scr"><span class="ind-ico">' + SUN_DOTS + '</span><div class="ind-mid"><p class="ind-l1"></p><div class="ind-time"></div><p class="ind-l2"></p></div><p class="ind-pill"></p></div>'
      + (small || !act ? '' : `<div class="ind-side"><i class="ind-logo" aria-hidden="true"></i><div class="ind-keys"><button type="button" class="plain" data-ia="up" aria-label="One minute more">${CHEV}</button><button type="button" class="plain dn" data-ia="dn" aria-label="One minute less">${CHEV}</button></div>`
        + `<button type="button" class="plain ind-ok" data-ia="ok" aria-label="Start or pause">${CHECK}</button><b class="ind-jp" aria-hidden="true">フォーカス</b></div>`) + '</div>';
    const l1 = h.querySelector('.ind-l1'), t = h.querySelector('.ind-time'), l2 = h.querySelector('.ind-l2'), pill = h.querySelector('.ind-pill');
    let last = '';
    return st => {
      const str = disp(st), d = new Date();
      if (str !== last) { t.innerHTML = dotSVG(str, false); last = str; }
      if (st.wall) {
        l1.innerHTML = `${esc(st.name.toUpperCase())}${st.ampm ? ` <em>${esc(st.ampm)}</em>` : ''}`;
        l2.innerHTML = `${esc(st.dow)}. <em>${esc(st.dd)}</em> ${esc(st.mon)}`;
        pill.textContent = st.tzl;
        return;
      }
      l1.innerHTML = `${st.name.toUpperCase()} <em>${st.min}'</em>`;
      l2.innerHTML = `${DAYS[d.getDay()]}. <em>${pad(d.getDate())}</em> ${d.toLocaleString('en', { month: 'short' }).toUpperCase()}`;
      pill.innerHTML = st.running ? `press ${CHECK} to pause` : st.l < st.T ? `paused · ${CHECK} resumes` : `press ${CHECK} to start`;
    };
  },

  // Split-flap cards that flip down when a number changes
  flip(h) {
    const card = u => `<div class="fl-card" data-u="${u}"><div class="fl-half fl-top"><span></span></div><div class="fl-half fl-bot"><span></span></div><div class="fl-leaf"><div class="fl-lf"><span></span></div><div class="fl-lb"><span></span></div></div>${u === 'm' ? '<small class="fl-lbl"></small>' : ''}</div>`;
    let cards = [], lbl = null;
    const build = n => { h.innerHTML = `<div class="cf-flip" data-n="${n}">${Array.from({ length: n }, (_, i) => card(i ? 's' : 'm')).join('')}</div>`; cards = [...h.querySelectorAll('.fl-card')]; lbl = h.querySelector('.fl-lbl'); };
    const set = (c, v) => {
      const old = c.dataset.v; if (old === v) return;
      c.dataset.v = v; c.dataset.n = v.length;
      const [top, bot, lf, lb] = [...c.querySelectorAll('span')], leaf = c.querySelector('.fl-leaf');
      if (!old) { top.textContent = bot.textContent = lf.textContent = lb.textContent = v; return; }
      top.textContent = v; bot.textContent = old; lf.textContent = old; lb.textContent = v;
      leaf.classList.remove('go'); void leaf.offsetWidth; leaf.classList.add('go');
      clearTimeout(c._t); c._t = setTimeout(() => { bot.textContent = v; leaf.classList.remove('go'); }, 620);
    };
    return st => { const pr = pairOf(st); if (pr.length !== cards.length) build(pr.length); pr.forEach((v, i) => set(cards[i], v)); lbl.textContent = st.wall ? st.name + (st.ampm ? ' · ' + st.ampm : '') : st.name; };
  },

  // Seven-segment display with the weekday row
  digital(h) {
    h.innerHTML = `<div class="cf-dig"><div class="dg-top"><span class="dg-st"></span><b class="dg-k"></b></div><div class="dg-num"></div><div class="dg-days">${['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map(d => `<span>${d}</span>`).join('')}</div></div>`;
    const num = h.querySelector('.dg-num'), k = h.querySelector('.dg-k'), stx = h.querySelector('.dg-st'), days = [...h.querySelectorAll('.dg-days span')];
    let last = '';
    return st => {
      const str = disp(st); if (str !== last) { num.innerHTML = segSVG(str); last = str; }
      k.textContent = st.name.toUpperCase();
      stx.textContent = st.wall ? (st.ampm || '24H') : st.running ? '▶ RUN' : st.l < st.T ? '❚❚ PAUSE' : '■ READY';
      const today = st.wall ? st.wd : (new Date().getDay() + 6) % 7; days.forEach((d, i) => d.classList.toggle('on', i === today));
    };
  },

  // A little landscape under the real sky of that hour: the sun crosses by day, the moon and stars by night. As a timer, the sun sets as time runs out
  analog(h) {
    const id = 'sk' + uid(), at = (a, r) => [100 + r * Math.sin(a * Math.PI / 180), 100 - r * Math.cos(a * Math.PI / 180)].map(v => v.toFixed(2));
    const hand = (c, y, w) => `<g class="${c}"><path class="sk-e" d="M100 108V${y}" stroke-width="${w + 3}"/><path class="sk-f" d="M100 108V${y}" stroke-width="${w}"/></g>`;
    h.innerHTML = `<div class="cf-an"><svg viewBox="0 0 200 200" aria-hidden="true"><defs><linearGradient id="${id}g" x2="0" y2="1"><stop/><stop offset=".78"/></linearGradient><clipPath id="${id}c"><circle cx="100" cy="100" r="86"/></clipPath></defs>`
      + `<circle cx="100" cy="103.5" r="96" fill="rgba(8,14,40,.2)"/><circle class="sk-rim" cx="100" cy="100" r="97"/><g clip-path="url(#${id}c)"><rect width="200" height="200" fill="url(#${id}g)"/><g class="sk-st">${SKY_STARS.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>`
      + '<g class="sk-sun"><circle r="22" opacity=".4" fill="#FFE9A8"/><circle r="14" fill="#FFC94D"/></g><g class="sk-moon"><circle r="12" fill="#FFF3CF"/><circle cx="-4" cy="-3" r="2.4" fill="#EBD9A6"/><circle cx="4" cy="4" r="1.7" fill="#EBD9A6"/></g>'
      + ['M0 142Q40 112 82 136T160 126T210 138V200H0Z', 'M0 156Q52 136 100 154T200 146V200H0Z', 'M0 174Q60 154 120 170T200 166V200H0Z'].map(d => `<path class="sk-hill" d="${d}"/>`).join('') + '</g>'
      + Array.from({ length: 12 }, (_, i) => { const [x, y] = at(i * 30, 91.5); return `<circle class="sk-dot" cx="${x}" cy="${y}" r="${i % 3 ? 1.8 : 3}"/>`; }).join('')
      + `<circle class="sk-arc" cx="100" cy="100" r="91.5" transform="rotate(-90 100 100)"/><text class="sk-t" x="100" y="92"></text>${hand('sk-h', 58, 7.5)}${hand('sk-m', 34, 5)}<circle class="sk-s" cx="100" cy="8.5" r="4.8"/><circle class="sk-c" cx="100" cy="100" r="4"/></svg><small></small></div>`;
    const q = c => h.querySelector(c), box = h.firstChild, stops = h.querySelectorAll('stop'), hills = h.querySelectorAll('.sk-hill'), [sun, moon, hh, mh, sh, arc, txt, cap] = ['.sk-sun', '.sk-moon', '.sk-h', '.sk-m', '.sk-s', '.sk-arc', '.sk-t', 'small'].map(q);
    const turn = (el, deg) => el.setAttribute('transform', `rotate(${deg.toFixed(2)} 100 100)`), set = (el, v) => { if (el.textContent !== v) el.textContent = v; }, LEN = 2 * Math.PI * 91.5;
    let last = -1;
    const paint = H => { // H: hour of the day, 0 to 24
      H = Math.round(H * 60) / 60; if (H === last) return; last = H;
      const i = Math.max(1, SKY.findIndex(k => k[0] >= H)), [A, B] = [SKY[i - 1], SKY[i]], f = (H - A[0]) / (B[0] - A[0]), day = H >= 6 && H < 18.5, dim = H < 6.6 || H >= 17.4;
      stops.forEach((s, k) => s.setAttribute('stop-color', mixHex(A[k + 1], B[k + 1], f)));
      const u = day ? (H - 5.6) / 13 : ((H + 5.5) % 24) / 11.5, pos = `translate(${(100 - 74 * Math.cos(Math.PI * u)).toFixed(1)} ${(136 - 92 * Math.sin(Math.PI * u)).toFixed(1)})`;
      (day ? sun : moon).setAttribute('transform', pos); box.classList.toggle('night', !day); box.classList.toggle('dim', dim);
      hills.forEach((p, k) => p.setAttribute('fill', SKY_HILLS[day ? (dim ? 1 : 0) : 2][k]));
    };
    return st => {
      box.classList.toggle('wall', !!st.wall); set(cap, st.lbl);
      if (st.wall) { paint(st.h + st.m / 60); turn(hh, (st.h % 12) * 30 + st.m * .5); turn(mh, st.m * 6 + st.s * .1); turn(sh, st.s * 6); sh.style.display = st.sec ? '' : 'none'; return; }
      const p = frac(st), t = split(st.l).join(':'); paint(19.2 - 11.2 * p); // from a fresh morning to just after sunset
      arc.style.strokeDasharray = `${(LEN * p).toFixed(1)} ${LEN.toFixed(1)}`; arc.style.opacity = p > 0 ? 1 : 0;
      set(txt, t); txt.setAttribute('font-size', t.length > 5 ? 33 : 40);
    };
  },

  // Glowing digits in glass tubes
  nixie(h) {
    h.innerHTML = '<div class="cf-nx"><div class="nx-row"></div><small></small></div>';
    const row = h.querySelector('.nx-row'), s = h.querySelector('small');
    let shape = '';
    return st => {
      const str = disp(st), sh = str.replace(/\d/g, '0');
      if (sh !== shape) { shape = sh; row.dataset.n = str.replace(/\D/g, '').length; row.innerHTML = [...str].map(c => (c === ':' ? '<i class="nx-c"><b></b><b></b></i>' : '<span class="nx-t"><span class="nx-g">8</span><span class="nx-d"></span></span>')).join(''); }
      const ds = row.querySelectorAll('.nx-d'); [...str.replace(/:/g, '')].forEach((c, i) => { if (ds[i].textContent !== c) ds[i].textContent = c; });
      s.textContent = st.lbl;
    };
  },

  // LED dot-matrix scoreboard with an 8-bit progress bar
  dots(h) {
    h.innerHTML = `<div class="cf-dots"><p class="dt-k"></p><div class="dt-num"></div><div class="dt-bar">${'<i></i>'.repeat(20)}</div></div>`;
    const num = h.querySelector('.dt-num'), k = h.querySelector('.dt-k'), cells = [...h.querySelectorAll('.dt-bar i')];
    let last = '';
    return st => {
      const str = disp(st); if (str !== last) { num.innerHTML = dotSVG(str, true); last = str; }
      k.textContent = st.wall ? st.name.toUpperCase() + (st.ampm ? ' · ' + st.ampm : '') : st.name.toUpperCase() + (st.running ? '' : st.l < st.T ? ' · PAUSED' : ' · READY');
      const on = Math.ceil(frac(st) * 20); cells.forEach((c, i) => c.classList.toggle('on', i < on));
    };
  },
};

export function makeClock(host, small, act) {
  let kind = '', draw = null, label = '';
  host.addEventListener('click', e => { const b = e.target.closest('[data-ia]'); if (b) act?.(b.dataset.ia); });
  return {
    set(k) {
      if (!FACES[k]) k = 'original';
      if (k === kind) return;
      kind = k; font(k);
      host.className = host.className.replace(/\s*\bck-\S+/g, '') + ' ck-' + k;
      draw = FACES[k](host, small, act);
    },
    draw(st) {
      draw?.(st);
      const t = st.wall ? st.say : `${split(st.l).join(':')} left, ${st.lbl}`;
      if (t !== label) host.setAttribute('aria-label', (label = t));
    },
  };
}
