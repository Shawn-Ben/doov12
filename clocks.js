// Focus timer clock faces. One face is drawn in the sidebar timer (compact) and one in the full-screen timer.
// makeClock(host, small, act) → { set(kind), draw(st) }
//   st = { l: ms left, T: ms total, lbl: 'Focus · 25 min', name: 'Focus' | 'Break' | 'Long break' | 'Together', min, running }
//   act(a) is called by the Industrial face's keys: 'ok' (start / pause), 'up' / 'dn' (one minute more / less)

export const CLOCKS = [
  ['original', 'Original ring'], ['hourglass', 'Hourglass'], ['industrial', 'Industrial'], ['flip', 'Flip clock'], ['digital', 'Digital'],
  ['analog', 'Analog dial'], ['nixie', 'Nixie tubes'], ['sun', 'Sun to moon'], ['dots', 'Dot matrix'],
];

const pad = n => String(n).padStart(2, '0');
const split = l => { const s = Math.ceil(Math.max(0, l) / 1000); return [pad(Math.floor(s / 60)), pad(s % 60)]; };
const uid = () => Math.random().toString(36).slice(2, 8);
const frac = st => Math.min(1, Math.max(0, st.l / st.T)); // share of the time still left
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
  let x = 6, out = '';
  for (const ch of str) {
    if (ch === ':') { out += `<rect class="on" x="${x + 2}" y="30" width="9" height="9" rx="1"/><rect class="on" x="${x - 2}" y="68" width="9" height="9" rx="1"/>`; x += 22; continue; }
    out += `<g transform="translate(${x} 0) skewX(-6)">${Object.entries(SEGP).map(([s, p]) => `<polygon class="${SEG[ch]?.includes(s) ? 'on' : 'off'}" points="${p}"/>`).join('')}</g>`;
    x += 66;
  }
  return `<svg viewBox="0 0 ${x} 106" aria-hidden="true">${out}</svg>`;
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

const FACES = {
  // The ring the timer always had
  original(h) {
    h.innerHTML = '<div class="ring cf-ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52"/><circle class="arc" cx="60" cy="60" r="52"/></svg><b></b><small></small></div>';
    const arc = h.querySelector('.arc'), b = h.querySelector('b'), s = h.querySelector('small');
    return st => { b.textContent = split(st.l).join(':'); s.textContent = st.lbl; arc.style.strokeDashoffset = String(2 * Math.PI * 52 * (1 - frac(st))); };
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
  industrial(h, small) {
    h.innerHTML = '<div class="cf-ind"><div class="ind-scr"><span class="ind-ico">' + SUN_DOTS + '</span><div class="ind-mid"><p class="ind-l1"></p><div class="ind-time"></div><p class="ind-l2"></p></div><p class="ind-pill"></p></div>'
      + (small ? '' : `<div class="ind-side"><i class="ind-logo" aria-hidden="true"></i><div class="ind-keys"><button type="button" class="plain" data-ia="up" aria-label="One minute more">${CHEV}</button><button type="button" class="plain dn" data-ia="dn" aria-label="One minute less">${CHEV}</button></div>`
        + `<button type="button" class="plain ind-ok" data-ia="ok" aria-label="Start or pause">${CHECK}</button><b class="ind-jp" aria-hidden="true">フォーカス</b></div>`) + '</div>';
    const l1 = h.querySelector('.ind-l1'), t = h.querySelector('.ind-time'), l2 = h.querySelector('.ind-l2'), pill = h.querySelector('.ind-pill');
    let last = '';
    return st => {
      const str = split(st.l).join(':'), d = new Date();
      if (str !== last) { t.innerHTML = dotSVG(str, false); last = str; }
      l1.innerHTML = `${st.name.toUpperCase()} <em>${st.min}'</em>`;
      l2.innerHTML = `${DAYS[d.getDay()]}. <em>${pad(d.getDate())}</em> ${d.toLocaleString('en', { month: 'short' }).toUpperCase()}`;
      pill.innerHTML = st.running ? `press ${CHECK} to pause` : st.l < st.T ? `paused · ${CHECK} resumes` : `press ${CHECK} to start`;
    };
  },

  // Split-flap cards that flip down when a number changes
  flip(h) {
    const card = u => `<div class="fl-card" data-u="${u}"><div class="fl-half fl-top"><span></span></div><div class="fl-half fl-bot"><span></span></div><div class="fl-leaf"><div class="fl-lf"><span></span></div><div class="fl-lb"><span></span></div></div>${u === 'm' ? '<small class="fl-lbl"></small>' : ''}</div>`;
    h.innerHTML = `<div class="cf-flip">${card('m')}${card('s')}</div>`;
    const cards = [...h.querySelectorAll('.fl-card')], lbl = h.querySelector('.fl-lbl');
    const set = (c, v) => {
      const old = c.dataset.v; if (old === v) return;
      c.dataset.v = v; c.dataset.n = v.length;
      const [top, bot, lf, lb] = [...c.querySelectorAll('span')], leaf = c.querySelector('.fl-leaf');
      if (!old) { top.textContent = bot.textContent = lf.textContent = lb.textContent = v; return; }
      top.textContent = v; bot.textContent = old; lf.textContent = old; lb.textContent = v;
      leaf.classList.remove('go'); void leaf.offsetWidth; leaf.classList.add('go');
      clearTimeout(c._t); c._t = setTimeout(() => { bot.textContent = v; leaf.classList.remove('go'); }, 620);
    };
    return st => { const [m, s] = split(st.l); set(cards[0], m); set(cards[1], s); lbl.textContent = st.name; };
  },

  // Seven-segment display with the weekday row
  digital(h) {
    h.innerHTML = `<div class="cf-dig"><div class="dg-top"><span class="dg-st"></span><b class="dg-k"></b></div><div class="dg-num"></div><div class="dg-days">${['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map(d => `<span>${d}</span>`).join('')}</div></div>`;
    const num = h.querySelector('.dg-num'), k = h.querySelector('.dg-k'), stx = h.querySelector('.dg-st'), days = [...h.querySelectorAll('.dg-days span')];
    let last = '';
    return st => {
      const str = split(st.l).join(':'); if (str !== last) { num.innerHTML = segSVG(str); last = str; }
      k.textContent = st.name.toUpperCase(); stx.textContent = st.running ? '▶ RUN' : st.l < st.T ? '❚❚ PAUSE' : '■ READY';
      const today = (new Date().getDay() + 6) % 7; days.forEach((d, i) => d.classList.toggle('on', i === today));
    };
  },

  // A countdown dial: the colored wedge is the time left and shrinks toward 12 o'clock
  analog(h) {
    let ticks = '';
    for (let i = 0; i < 60; i++) { const a = i * 6 * Math.PI / 180, r1 = i % 5 ? 86 : 80; ticks += `<line x1="${100 + r1 * Math.sin(a)}" y1="${100 - r1 * Math.cos(a)}" x2="${100 + 91 * Math.sin(a)}" y2="${100 - 91 * Math.cos(a)}" class="${i % 5 ? 'tk' : 'tk5'}"/>`; }
    h.innerHTML = `<div class="cf-an"><svg viewBox="0 0 200 200" aria-hidden="true"><circle class="an-face" cx="100" cy="100" r="96"/><path class="an-w"/>${ticks}<g class="an-n"></g><line class="an-h" x1="100" y1="100" x2="100" y2="34"/><circle class="an-c" cx="100" cy="100" r="7"/></svg><b></b><small></small></div>`;
    const w = h.querySelector('.an-w'), hand = h.querySelector('.an-h'), nums = h.querySelector('.an-n'), b = h.querySelector('b'), s = h.querySelector('small');
    let scale = 0;
    return st => {
      const M = st.T <= 3600e3 ? 60 : Math.ceil(st.T / 3600e3) * 60; // dial span in minutes
      if (M !== scale) {
        scale = M;
        nums.innerHTML = Array.from({ length: 12 }, (_, i) => { const a = i * 30 * Math.PI / 180; return `<text x="${100 + 67 * Math.sin(a)}" y="${100 - 67 * Math.cos(a) + 4}">${i * M / 12}</text>`; }).join('');
      }
      const a = Math.min(359.99, 360 * st.l / (M * 60e3)), r = a * Math.PI / 180, x = 100 + 78 * Math.sin(r), y = 100 - 78 * Math.cos(r);
      w.setAttribute('d', st.l > 0 ? `M100 100 L100 22 A78 78 0 ${a > 180 ? 1 : 0} 1 ${x} ${y}Z` : '');
      hand.setAttribute('x2', 100 + 70 * Math.sin(r)); hand.setAttribute('y2', 100 - 70 * Math.cos(r));
      b.textContent = split(st.l).join(':'); s.textContent = st.lbl;
    };
  },

  // Glowing digits in glass tubes
  nixie(h) {
    h.innerHTML = '<div class="cf-nx"><div class="nx-row"></div><small></small></div>';
    const row = h.querySelector('.nx-row'), s = h.querySelector('small');
    let shape = '';
    return st => {
      const str = split(st.l).join(':'), sh = str.replace(/\d/g, '0');
      if (sh !== shape) { shape = sh; row.innerHTML = [...str].map(c => (c === ':' ? '<i class="nx-c"><b></b><b></b></i>' : '<span class="nx-t"><span class="nx-g">8</span><span class="nx-d"></span></span>')).join(''); }
      const ds = row.querySelectorAll('.nx-d'); [...str.replace(':', '')].forEach((c, i) => { if (ds[i].textContent !== c) ds[i].textContent = c; });
      s.textContent = st.lbl;
    };
  },

  // The sun crosses the sky and sets as the session runs out; the moon comes up at the end
  sun(h) {
    const id = uid();
    let stars = ''; [[40, 30], [70, 52], [110, 22], [150, 40], [196, 26], [232, 50], [262, 30], [90, 80], [214, 84]].forEach(([x, y], i) => { stars += `<circle cx="${x}" cy="${y}" r="${i % 3 ? 1 : 1.5}"/>`; });
    let rays = ''; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; rays += `<line x1="${17 * Math.cos(a)}" y1="${17 * Math.sin(a)}" x2="${23 * Math.cos(a)}" y2="${23 * Math.sin(a)}"/>`; }
    h.innerHTML = `<div class="cf-sun"><svg viewBox="0 0 300 180" aria-hidden="true"><defs>`
      + `<linearGradient id="d${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6EC3F2"/><stop offset="1" stop-color="#FCE7B0"/></linearGradient>`
      + `<linearGradient id="k${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3B3F86"/><stop offset="1" stop-color="#F59A62"/></linearGradient>`
      + `<linearGradient id="n${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#070B24"/><stop offset="1" stop-color="#28306A"/></linearGradient>`
      + `<clipPath id="c${id}"><rect width="300" height="180" rx="18"/></clipPath></defs><g clip-path="url(#c${id})">`
      + `<rect width="300" height="180" fill="url(#d${id})"/><rect class="sn-k" width="300" height="180" fill="url(#k${id})"/><rect class="sn-n" width="300" height="180" fill="url(#n${id})"/>`
      + `<g class="sn-st">${stars}</g><path class="sn-arc" d="M30 150 A120 120 0 0 1 270 150"/>`
      + `<g class="sn-moon"><circle r="13" fill="#F4F1E6"/><circle cx="6" cy="-4" r="11.5" fill="#1A1F4A"/></g>`
      + `<g class="sn-sun"><g class="sn-r">${rays}</g><circle r="13"/></g>`
      + '<path class="sn-g" d="M0 150 Q75 138 150 150 T300 148 V180 H0Z"/></g></svg><b></b><small></small></div>';
    const q = c => h.querySelector(c), sun = q('.sn-sun'), moon = q('.sn-moon'), k = q('.sn-k'), n = q('.sn-n'), sts = q('.sn-st'), b = q('b'), s = q('small');
    return st => {
      const e = 1 - frac(st), a = Math.PI * e, cl = v => Math.min(1, Math.max(0, v));
      sun.setAttribute('transform', `translate(${150 - 120 * Math.cos(a)} ${150 - 120 * Math.sin(a)})`);
      const m = cl((e - 0.75) / 0.25); moon.setAttribute('transform', `translate(58 ${150 - 78 * m})`); moon.style.opacity = m;
      k.style.opacity = cl((e - 0.35) / 0.35); n.style.opacity = cl((e - 0.7) / 0.3); sts.style.opacity = cl((e - 0.72) / 0.28);
      b.textContent = split(st.l).join(':'); s.textContent = st.lbl;
    };
  },

  // LED dot-matrix scoreboard with an 8-bit progress bar
  dots(h) {
    h.innerHTML = `<div class="cf-dots"><p class="dt-k"></p><div class="dt-num"></div><div class="dt-bar">${'<i></i>'.repeat(20)}</div></div>`;
    const num = h.querySelector('.dt-num'), k = h.querySelector('.dt-k'), cells = [...h.querySelectorAll('.dt-bar i')];
    let last = '';
    return st => {
      const str = split(st.l).join(':'); if (str !== last) { num.innerHTML = dotSVG(str, true); last = str; }
      k.textContent = st.name.toUpperCase() + (st.running ? '' : st.l < st.T ? ' · PAUSED' : ' · READY');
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
      draw = FACES[k](host, small);
    },
    draw(st) {
      draw?.(st);
      const t = `${split(st.l).join(':')} left, ${st.lbl}`;
      if (t !== label) host.setAttribute('aria-label', (label = t));
    },
  };
}
