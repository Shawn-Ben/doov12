// Canvas backgrounds for the Theme Editor: Binary, Glowing jellyfish, Christmas lights, Starry night (the painting), Night city, Galaxy,
// Sky lanterns, Fireworks, Koi pond, Rain on window, Synthwave grid and Paper planes.
// Each scene is make(W, H, C) -> draw(g, t): everything is worked out from the time t, so a resize never makes it jump, a still frame
// (reduced motion, the Theme Editor's tiles) is simply one draw, and any size works, from the whole screen to a tile.
// C holds the theme's colors as hex: ink, sheet, hdr, today, key, pink, green, plus dark (is the theme dark?) and acc (Binary's own color).
import { mixHex as mix, rgbOf, toHsl, hsl, fit } from './colors.js';

// dark: the scene paints its own night behind the page, whatever the theme is. The rest draw on the theme's own page color.
export const SCENES = {
  binary: { dark: true, fps: 18 }, jelly: { dark: true, fps: 30 }, galaxy: { dark: true, fps: 24 }, city: { dark: true, fps: 20 },
  lanterns: { dark: true, fps: 30 }, rainglass: { dark: true, fps: 30 }, synth: { dark: true, fps: 30 }, vangogh: { dark: true, fps: 30 },
  xmas: { fps: 20 }, fireworks: { fps: 30 }, koi: { fps: 30 }, planes: { fps: 30 },
};
const TAU = Math.PI * 2, { sin, cos, floor, min, max, abs, PI } = Math;
const rng = s => () => (s = (s * 9301 + 49297) % 233280) / 233280;
const hash = (a, b = 0) => { const x = sin(a * 127.1 + b * 311.7) * 43758.5453; return x - floor(x); };
const rgba = (hex, a) => `rgba(${rgbOf(hex).map(Math.round).join(',')},${a})`;
const ease = x => { x = min(1, max(0, x)); return x * x * (3 - 2 * x); };
const mod = (a, n) => ((a % n) + n) % n;
const canvas = (w, h, f) => { const c = document.createElement('canvas'); c.width = max(1, Math.ceil(w)); c.height = max(1, Math.ceil(h)); f(c.getContext('2d'), c.width, c.height); return c; };
// A soft round glow, drawn once and stamped many times (much cheaper than shadows)
const glow = (hex, a = 1, r = 64) => canvas(r * 2, r * 2, g => {
  const x = g.createRadialGradient(r, r, 0, r, r, r); x.addColorStop(0, rgba(hex, a)); x.addColorStop(.35, rgba(hex, a * .42)); x.addColorStop(1, rgba(hex, 0));
  g.fillStyle = x; g.fillRect(0, 0, r * 2, r * 2);
});
const stamp = (g, c, x, y, r) => g.drawImage(c, x - r, y - r, r * 2, r * 2);
const vgrad = (g, H, ...st) => { const x = g.createLinearGradient(0, 0, 0, H); st.forEach(([p, c]) => x.addColorStop(p, c)); return x; };
const dot = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
const line = (g, pts) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); };
const bright = (hex, l = .66, s = .75) => { const [h, s0, l0] = toHsl(hex); return hsl(h, s0 < .08 ? s0 : max(s0, s), max(l, min(l0, .85))); };
const DPR = () => min(2, window.devicePixelRatio || 1);
const starfield = (R, n, W, H) => Array.from({ length: Math.round(n) }, () => [R() * W, R() * H, .4 + R() * .9, R() * 9]);
const twinkle = (g, st, t, lo = .2, hi = .5) => { g.fillStyle = '#fff'; for (const [x, y, r, o] of st) { g.globalAlpha = lo + hi * (.5 + .5 * sin(t * 1.1 + o)); dot(g, x, y, r); } };

const make = {
  // Binary rain on black. Each column falls at its own pace; the color shifts as it goes down the screen, starting from the chosen one.
  binary(W, H, C) {
    const cw = 17, ch = 19, rows = Math.ceil(H / ch) + 1, cols = Math.ceil(W / cw), N = 20, [h0, s0, l0] = toHsl(C.acc || C.today), k = DPR(), grey = s0 < .08;
    const tone = i => hsl(h0 + (grey ? 0 : i / N * 95), grey ? 0 : max(.7, s0), max(.56, min(.74, l0)) - (grey ? i / N * .2 : 0));
    const atlas = canvas(cw * 2 * k, ch * (N + 1) * k, g => {
      g.scale(k, k); g.font = '600 15px ui-monospace,Consolas,Menlo,monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let i = 0; i <= N; i++) for (let b = 0; b < 2; b++) { g.fillStyle = i === N ? mix(tone(0), '#ffffff', .78) : tone(i); g.fillText(String(b), b * cw + cw / 2, i * ch + ch / 2); }
    });
    const col = Array.from({ length: cols }, (_, c) => ({ v: 3.2 + hash(c, 1) * 6.5, len: 9 + floor(hash(c, 2) * 17), off: hash(c, 3) * 400, a: .66 + hash(c, 4) * .34 }));
    return (g, t) => {
      g.globalAlpha = 1; g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
      col.forEach((c, i) => {
        const head = floor(mod(t * c.v + c.off, rows + c.len + 6));
        for (let n = 0; n < c.len; n++) {
          const y = head - n; if (y < 0 || y >= rows) continue;
          const bit = hash(i * 31 + y, floor(t * 1.6 + hash(i, y) * 9)) > .5 ? 1 : 0, row = n ? min(N - 1, floor(y / rows * N)) : N;
          g.globalAlpha = (n ? (1 - n / c.len) ** 1.1 * .92 : 1) * c.a;
          g.drawImage(atlas, bit * cw * k, row * ch * k, cw * k, ch * k, i * cw, y * ch, cw, ch);
        }
      });
      g.globalAlpha = 1;
    };
  },

  // Glowing jellyfish: a deep sea in the theme's color, slow pulses, trailing arms
  jelly(W, H, C) {
    const deep = mix('#020613', C.hdr, .16), top = mix('#071a3a', C.hdr, .3), S = min(1, max(.55, min(W, H) / 620)), R = rng(11);
    const pal = [bright(C.today), bright(C.pink), bright(C.key), '#7fe3ff', '#c79bff'], halo = pal.map(c => glow(c, .55));
    const n = max(5, min(11, Math.round(W * H / 115000) + 3));
    const js = Array.from({ length: n }, (_, i) => ({ c: i % pal.length, x: (i + .2 + R() * .6) / n, r: (24 + R() * 34) * S, v: .012 + R() * .014, o: R(), p: .55 + R() * .35, w: .25 + R() * .3, d: .55 + R() * .45 })).sort((a, b) => a.r * a.d - b.r * b.d);
    const motes = Array.from({ length: Math.round(min(90, W * H / 11000)) }, () => [R(), R(), .6 + R() * 1.5, .004 + R() * .01, R() * 9]);
    const sea = canvas(8, H, g => { g.fillStyle = vgrad(g, H, [0, top], [.55, deep], [1, '#01030a']); g.fillRect(0, 0, 8, H); });
    return (g, t) => {
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.drawImage(sea, 0, 0, W, H);
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) { // light from above
        const x = W * (.12 + i * .26) + sin(t * .11 + i * 2) * W * .05;
        g.fillStyle = vgrad(g, H * .7, [0, rgba(pal[0], .07)], [1, rgba(pal[0], 0)]);
        line(g, [[x, -10], [x + W * .05, -10], [x + W * .16, H * .7], [x - W * .1, H * .7]]); g.fill();
      }
      g.fillStyle = '#bfe9ff';
      for (const [x, y, r, v, o] of motes) { g.globalAlpha = .12 + .22 * (.5 + .5 * sin(t * .7 + o)); dot(g, x * W + sin(t * .2 + o) * 14, mod(y - t * v, 1) * H, r); }
      for (const j of js) {
        const ph = t * j.p * 2 + j.o * 20, pu = .5 + .5 * sin(ph), r = j.r, bw = r * (1.08 - pu * .24), bh = r * (.82 + pu * .22), c = pal[j.c], a = j.d; // pu: 1 = bell closed
        g.save();
        g.translate(j.x * W + sin(t * j.w + j.o * 9) * 40 * S, (1.25 - mod(j.o + t * j.v, 1) * 1.5) * H + sin(ph - 1) * r * .14); g.rotate(cos(t * j.w + j.o * 9) * .16);
        g.globalAlpha = a * (.5 + pu * .25); stamp(g, halo[j.c], 0, 0, r * 3);
        g.lineCap = 'round'; g.lineJoin = 'round';
        for (let k = 0; k < 9; k++) { // thin trailing arms
          const u = k / 8 * 2 - 1, L = r * (2.5 + hash(k, j.o) * 1.5), pts = [];
          for (let s = 0; s <= 9; s++) { const q = s / 9; pts.push([u * bw * (.82 - q * .35) + sin(ph * .9 - q * 4.4 + k * .7) * r * .2 * q, bh * .12 + q * L * (1 - pu * .1)]); }
          line(g, pts); g.globalAlpha = a * .4; g.strokeStyle = c; g.lineWidth = max(.7, r * .028); g.stroke();
        }
        for (let k = 0; k < 4; k++) { // frilly arms in the middle
          const u = (k - 1.5) / 3, pts = [];
          for (let s = 0; s <= 14; s++) { const q = s / 14; pts.push([u * bw * .7 + sin(ph * .9 - q * 5 + k) * r * .16 * q + sin(q * 22 + k) * r * .045, q * r * 1.7]); }
          line(g, pts); g.globalAlpha = a * .34; g.strokeStyle = mix(c, '#ffffff', .45); g.lineWidth = r * .1; g.stroke();
        }
        const q = g.createRadialGradient(0, -bh * .35, r * .08, 0, -bh * .2, r * 1.15); q.addColorStop(0, rgba(mix(c, '#ffffff', .6), .85)); q.addColorStop(.5, rgba(c, .42)); q.addColorStop(1, rgba(c, .18));
        g.globalAlpha = a; g.fillStyle = q; g.beginPath(); g.moveTo(-bw, bh * .18); g.bezierCurveTo(-bw * 1.05, -bh * 1.2, bw * 1.05, -bh * 1.2, bw, bh * .18);
        for (let k = 0; k < 6; k++) g.quadraticCurveTo(bw - (k + .5) * bw / 3, bh * (.36 - pu * .1), bw - (k + 1) * bw / 3, bh * .18);
        g.fill(); g.globalAlpha = a * .5; g.strokeStyle = mix(c, '#ffffff', .6); g.lineWidth = max(.8, r * .03); g.stroke();
        g.globalAlpha = a * .3; for (let k = -1; k <= 1; k += 2) { g.beginPath(); g.ellipse(k * bw * .28, -bh * .22, bw * .17, bh * .24, k * .4, 0, TAU); g.stroke(); }
        g.restore();
      }
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    };
  },

  // Christmas lights: strings of bulbs draped across the page, twinkling in turns, swaying a little
  xmas(W, H, C) {
    const cols = ['#ff3b3b', '#22c55e', '#ffc021', '#3b8cff', '#ff5fb0'], halo = cols.map(c => glow(c, C.dark ? .75 : .5)), wire = C.dark ? mix('#2f6b47', C.ink, .15) : '#2c5b40';
    const off = cols.map(c => mix(c, C.dark ? '#0a0f0c' : '#ffffff', C.dark ? .55 : .35)), lit = cols.map(c => mix(c, '#ffffff', .12)), S = W < 600 ? .85 : 1, gap = 34 * S, rows = max(2, Math.round(H / 230));
    const strings = Array.from({ length: rows }, (_, r) => {
      const n = max(1, Math.round(W / (W < 600 ? 300 : 430))) + (r % 2), seg = W / n;
      return { y0: H * (r / rows) + (r ? 16 : -6), r, seg: seg * (r % 2 ? 1.15 : 1), sh: r % 2 ? -seg * .3 : 0, n: n + 1, dip: (46 + hash(r, 3) * 34) * S };
    });
    return (g, t) => {
      g.clearRect(0, 0, W, H); let id = 0;
      for (const s of strings) for (let k = 0; k < s.n; k++) {
        const sw = sin(t * .55 + s.r * 1.7 + k) * 3.5, dip = s.dip * (1 + .03 * sin(t * .4 + k)), Y = u => s.y0 + dip * 4 * u * (1 - u), X = u => s.sh + (k + u) * s.seg + sw * 4 * u * (1 - u);
        g.strokeStyle = wire; g.lineWidth = 2; g.globalAlpha = .9; line(g, Array.from({ length: 25 }, (_, i) => [X(i / 24), Y(i / 24)])); g.stroke();
        const m = max(3, Math.round(s.seg / gap));
        for (let i = 0; i < m; i++, id++) {
          const u = (i + .5) / m, c = id % cols.length, on = .28 + .72 * ease(.5 + .9 * sin(t * 1.5 + c * TAU / 5 + hash(id, 7) * 1.2));
          g.save(); g.translate(X(u), Y(u)); g.rotate((u - .5) * -.5 + sin(t * .8 + id) * .07); g.scale(S, S);
          g.globalAlpha = on; stamp(g, halo[c], 0, 13, 30);
          g.globalAlpha = 1; g.fillStyle = wire; g.fillRect(-3, -1, 6, 6);
          g.beginPath(); g.moveTo(-3.6, 5); g.bezierCurveTo(-8, 12, -4, 20, 0, 23); g.bezierCurveTo(4, 20, 8, 12, 3.6, 5); g.closePath();
          g.fillStyle = off[c]; g.fill(); g.globalAlpha = on; g.fillStyle = lit[c]; g.fill();
          g.globalAlpha = .35 + on * .5; g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-2, 10, 1.3, 3, .25, 0, TAU); g.fill();
          g.restore();
        }
      }
      g.globalAlpha = 1;
    };
  },

  // Night city: three rows of buildings, windows switching on and off, cars along the road
  city(W, H, C) {
    const R = rng(23), hz = mix('#2a2452', C.hdr, .3), warm = mix('#ff9a5c', C.pink, .35), win = ['#ffd98a', '#ffe9b8', '#9fd4ff'], road = max(26, H * .05), base = H - road, wins = [], reds = [];
    const still = canvas(W, H, g => {
      g.fillStyle = vgrad(g, H, [0, mix('#050818', C.hdr, .14)], [.55, hz], [.86, mix(hz, warm, .42)], [1, '#0a0b18']); g.fillRect(0, 0, W, H);
      const mx = W * .78, my = H * .16, mr = min(44, W * .07); stamp(g, glow('#fff2cf', .5), mx, my, mr * 4); g.fillStyle = '#fff4d9'; dot(g, mx, my, mr);
      g.fillStyle = 'rgba(214,196,160,.45)'; for (const [a, b, r] of [[-.3, -.2, .22], [.28, .1, .16], [-.05, .42, .13]]) dot(g, mx + a * mr, my + b * mr, r * mr);
      [[.3, .5, mix(hz, '#0b0d24', .35)], [.18, .4, mix(hz, '#080a1c', .66)], [.08, .28, '#080a18']].forEach(([lo, hi, c], d) => {
        for (let x = -20; x < W + 20;) {
          const w = [44, 60, 78][d] * (.65 + R() * .75), y = base - H * (lo + R() * (hi - lo)), k = R();
          g.fillStyle = c; g.fillRect(x, y, w, H - y);
          if (k < .25) g.fillRect(x + w * .25, y - 12, w * .5, 13);
          else if (k < .4) { g.fillRect(x + w / 2 - 1, y - 30, 2, 30); if (d) reds.push([x + w / 2, y - 30, R() * 9]); }
          else if (k < .5) { line(g, [[x, y + 1], [x + w / 2, y - 20], [x + w, y + 1]]); g.fill(); }
          if (d) {
            const sx = d > 1 ? 13 : 9, sy = d > 1 ? 18 : 13, ww = d > 1 ? 6 : 4, wh = d > 1 ? 9 : 6;
            for (let a = x + sx * .7; a < x + w - ww - 3; a += sx) for (let b = y + 12; b < base - 8; b += sy) if (R() < .62) wins.push({ x: a, y: b, w: ww, h: wh, c: win[R() < .5 ? 0 : R() < .7 ? 1 : 2], s: R() * 999, o: R() * 40, p: 9 + R() * 26, a: d > 1 ? .85 : .5 });
          }
          x += w + (R() < .2 ? 8 : 1);
        }
      });
      g.fillStyle = '#05060f'; g.fillRect(0, base, W, road); g.fillStyle = 'rgba(255,220,150,.16)'; for (let x = 0; x < W; x += 46) g.fillRect(x, base + road * .5 - 1, 22, 2);
    });
    const st = starfield(R, min(90, W / 12), W, H * .42), white = glow('#fff3c9', .9), red = glow('#ff3b30', .9);
    const cars = Array.from({ length: max(4, Math.round(W / 150)) }, (_, i) => ({ d: i % 2 ? 1 : -1, o: R(), v: 34 + R() * 34 }));
    return (g, t) => {
      g.globalAlpha = 1; g.drawImage(still, 0, 0, W, H); twinkle(g, st.filter(s => Math.hypot(s[0] - W * .78, s[1] - H * .16) > 60), t);
      g.fillStyle = '#ff5a4d'; for (const [x, y, o] of reds) { g.globalAlpha = .25 + .75 * ease(.5 + sin(t * 2 + o)); dot(g, x, y, 2); }
      for (const w of wins) {
        const q = (t + w.o) / w.p, n = floor(q), f = ease((q - n) * w.p / .5), a = (hash(w.s, n - 1) > .48 ? 1 - f : 0) + (hash(w.s, n) > .48 ? f : 0);
        g.globalAlpha = w.a * (.08 + .92 * a); g.fillStyle = a > .3 ? w.c : '#27304f'; g.fillRect(w.x, w.y, w.w, w.h);
      }
      for (const c of cars) {
        const x = mod(c.o * (W + 120) + c.d * t * c.v, W + 120) - 60, y = base + road * (c.d > 0 ? .74 : .3), l = c.d > 0 ? white : red;
        g.globalAlpha = .9; stamp(g, l, x, y, 11); stamp(g, l, x + 7, y, 9); g.globalAlpha = .22; g.drawImage(l, x - c.d * 34 - 30, y - 4, 64, 8);
      }
      g.globalAlpha = 1;
    };
  },

  // Galaxy: a tilted spiral of dust and stars that turns slowly
  galaxy(W, H, C) {
    const R = rng(37), wide = W > H, cx = W * (wide ? .62 : .5), cy = H * (wide ? .44 : .4), rad = max(W, H) * .56, pal = [bright(C.today, .7), bright(C.pink, .7), bright(C.key, .7), '#b7a6ff'], col = [...pal, '#ffffff'];
    const back = canvas(W, H, g => { const q = g.createRadialGradient(cx, cy, 0, cx, cy, max(W, H)); q.addColorStop(0, mix('#1b1440', C.hdr, .25)); q.addColorStop(.45, mix('#0a0a24', C.hdr, .14)); q.addColorStop(1, '#03040d'); g.fillStyle = q; g.fillRect(0, 0, W, H); });
    const sky = starfield(R, min(170, W * H / 6500), W, H);
    const pts = Array.from({ length: Math.round(min(1500, 500 + W * H / 1100)) }, (_, i) => { const u = R() ** .72, sp = (R() + R() + R() - 1.5) * (.62 - u * .22); return { r: .03 + u * .97, a: i % 2 * PI + u * 5.6 + sp, z: (R() - .5) * .05 * (1.3 - u), s: .6 + R() ** 3 * 1.9, c: R() < .45 ? 4 : floor(R() * 4), o: .25 + R() * .65 }; });
    const dust = Array.from({ length: 30 }, (_, i) => { const u = .1 + i / 30 * .85; return { r: u, a: i % 2 * PI + u * 5.6 + (R() - .5) * .3, c: i % 4, s: .1 + R() * .11 }; });
    const cloud = pal.map(c => glow(c, .26)), core = glow('#fff1d6', .95), cT = cos(-.42), sT = sin(-.42);
    const at = (r, a, z = 0) => { const x = cos(a) * r, y = sin(a) * r * .46 + z; return [cx + (x * cT - y * sT) * rad, cy + (x * sT + y * cT) * rad]; };
    return (g, t) => {
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.drawImage(back, 0, 0, W, H); twinkle(g, sky, t, .16, .45);
      g.globalCompositeOperation = 'lighter'; const w = t * .022;
      for (const d of dust) { const [x, y] = at(d.r, d.a - w * (1.5 - d.r * .6)); g.globalAlpha = .5; stamp(g, cloud[d.c], x, y, d.s * rad); }
      for (const p of pts) { const [x, y] = at(p.r, p.a - w * (1.5 - p.r * .6), p.z); if (x < -4 || y < -4 || x > W + 4 || y > H + 4) continue; g.globalAlpha = p.o; g.fillStyle = col[p.c]; g.fillRect(x, y, p.s, p.s); }
      g.globalAlpha = .55; stamp(g, core, cx, cy, rad * .13); g.globalAlpha = .26; stamp(g, core, cx, cy, rad * .34);
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    };
  },

  // Sky lanterns: warm paper lanterns rising into the evening
  lanterns(W, H, C) {
    const R = rng(51), halo = glow('#ffa94d', .7), S = min(1.15, max(.7, W / 900));
    const back = canvas(W, H, g => {
      g.fillStyle = vgrad(g, H, [0, mix('#070a20', C.hdr, .18)], [.6, mix('#1d1a45', C.hdr, .25)], [.88, mix('#6b3450', C.pink, .1)], [1, '#7c4238']); g.fillRect(0, 0, W, H);
      for (const [h, c, s] of [[.1, '#1b1533', 1], [.055, '#100c22', 5]]) { g.fillStyle = c; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W + 12; x += 12) g.lineTo(x, H - H * h * (1 + .55 * sin(x * .0052 + s) + .3 * sin(x * .0131 + s * 2))); g.lineTo(W + 12, H); g.fill(); }
    });
    const one = canvas(120, 160, g => { // one lantern, drawn big
      g.fillStyle = vgrad(g, 160, [.06, '#d9662b'], [.46, '#ff9d3f'], [.76, '#ffe3a1'], [.88, '#fff4cf']);
      g.beginPath(); g.moveTo(30, 138); g.bezierCurveTo(18, 90, 2, 60, 18, 28); g.bezierCurveTo(28, 8, 92, 8, 102, 28); g.bezierCurveTo(118, 60, 102, 90, 90, 138); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(140,52,16,.35)'; g.lineWidth = 2; for (const x of [.28, .5, .72]) { g.beginPath(); g.moveTo(30 + 60 * x, 138); g.quadraticCurveTo(120 * (x * 1.5 - .25), 60, 18 + 84 * x, 16); g.stroke(); }
      g.strokeStyle = '#7a3313'; g.lineWidth = 4; g.beginPath(); g.ellipse(60, 138, 30, 6, 0, 0, TAU); g.stroke();
      g.globalCompositeOperation = 'source-atop'; stamp(g, glow('#fff3c4', .85), 60, 122, 46);
    });
    const n = max(10, min(26, Math.round(W * H / 42000))), ls = Array.from({ length: n }, (_, i) => { const d = (i + 1) / n; return { x: hash(i, 5), d, o: hash(i, 8), v: .006 + d * .011, w: hash(i, 2) * 9, s: (9 + d * d * 34) * S }; }), st = starfield(R, 70, W, H * .6);
    return (g, t) => {
      g.globalAlpha = 1; g.drawImage(back, 0, 0, W, H); twinkle(g, st, t, .15, .5);
      for (const l of ls) {
        const x = l.x * W + sin(t * .22 + l.w) * 26 * l.d, y = (1.12 - mod(l.o + t * l.v, 1) * 1.28) * H, fl = .82 + .12 * sin(t * 3.1 + l.w) + .06 * sin(t * 7.3 + l.w * 2);
        g.globalAlpha = fl * (.35 + l.d * .4); stamp(g, halo, x, y, l.s * 2.3);
        g.save(); g.translate(x, y); g.rotate(sin(t * .5 + l.w) * .07); g.globalAlpha = .5 + l.d * .48; g.drawImage(one, -l.s * .6, -l.s * .8, l.s * 1.2, l.s * 1.6); g.restore();
      }
      g.globalAlpha = 1;
    };
  },

  // Fireworks: quiet bursts in the theme's colors, one or two at a time
  fireworks(W, H, C) {
    const pal = [C.today, C.pink, C.key, C.green, '#ffc83d'].map(c => (C.dark ? bright(c, .64) : fit(hsl(toHsl(c)[0], max(.6, toHsl(c)[1]), .5), C.sheet, 2.4)));
    const gl = pal.map(c => glow(c, C.dark ? .6 : .32)), slots = W < 600 ? 3 : 4, P = 6.4, N = 34;
    return (g, t) => {
      g.clearRect(0, 0, W, H); g.globalCompositeOperation = C.dark ? 'lighter' : 'source-over'; g.lineCap = 'round';
      for (let k = 0; k < slots; k++) {
        const q = t / P + k / slots, n = floor(q), f = q - n, s = n * 7 + k, x = W * (.1 + .8 * hash(s, 1)), y = H * (.12 + .42 * hash(s, 2)), c = floor(hash(s, 3) * pal.length), c2 = floor(hash(s, 6) * pal.length), big = min(W, H) * (.16 + hash(s, 4) * .13), up = .2;
        if (f < up) { // going up
          const u = f / up, yy = H + (y - H) * (1 - (1 - u) ** 2), l = 40 * (1 - u) + 8, q2 = g.createLinearGradient(0, yy, 0, yy + l); q2.addColorStop(0, pal[c]); q2.addColorStop(1, rgba(pal[c], 0));
          g.globalAlpha = .75 * (1 - u * .5); g.strokeStyle = q2; g.lineWidth = 2.2; line(g, [[x, yy], [x, yy + l]]); g.stroke(); continue;
        }
        const u = (f - up) / (1 - up), sp = 1 - (1 - min(1, u * 1.25)) ** 3, fall = u * u * big * .55, fade = (1 - u) ** 1.4, ring = hash(s, 5) > .5, tail = max(0, sp - .13 - .2 * (1 - u)) / max(sp, .01);
        g.globalAlpha = fade * (.08 + .55 * (1 - min(1, u * 2.4))); stamp(g, gl[c], x, y, big * 1.7);
        for (let i = 0; i < N * 2; i++) {
          const inner = i >= N, a = i / N * TAU + hash(s, 9), r = big * sp * (inner ? .52 : ring ? 1 : .78 + hash(i, s) * .26);
          g.globalAlpha = fade * (inner ? .7 : .95) * (u > .5 ? .55 + .45 * sin(t * 18 + i * 2.4) : 1); g.strokeStyle = pal[inner ? c2 : c]; g.lineWidth = inner ? 1.5 : 2;
          line(g, [[x + cos(a) * r * tail, y + sin(a) * r * tail + fall * .86], [x + cos(a) * r, y + sin(a) * r + fall]]); g.stroke(); if (!inner) { g.fillStyle = C.dark ? '#ffffff' : pal[c]; dot(g, x + cos(a) * r, y + sin(a) * r + fall, 1.7); }
        }
      }
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    };
  },

  // Koi pond: koi glide under lily pads while rings spread on the water. Deep water on dark themes, pale on light ones.
  koi(W, H, C) {
    const R = rng(64), D = C.dark, w1 = D ? mix('#06232b', C.hdr, .22) : mix('#cfeceb', C.sheet, .25), w2 = D ? mix('#0d3a42', C.hdr, .2) : mix('#a9dadb', C.sheet, .25), S = min(1.15, max(.68, min(W, H) / 640)), J = 13;
    const back = canvas(W, H, g => { g.fillStyle = vgrad(g, H, [0, w2], [1, w1]); g.fillRect(0, 0, W, H); g.fillStyle = rgba(D ? '#000000' : '#5aa5a6', D ? .13 : .1); for (let i = 0; i < 16; i++) { g.beginPath(); g.ellipse(R() * W, R() * H, 10 + R() * 34, 7 + R() * 18, R() * 3, 0, TAU); g.fill(); } });
    const kinds = [['#f26b2e', '#fff6ea', .55], ['#fff8ef', '#e8442c', .42], ['#f7b52c', '#fff3d2', .2], ['#fffaf2', '#f07b35', .5], ['#33343f', '#f5efe6', .3]]; // body, patches, how many patches
    const fish = Array.from({ length: max(5, min(11, Math.round(W * H / 95000) + 3)) }, (_, i) => ({ k: kinds[i % 5], s: (.75 + R() * .5) * S, ax: .34 + R() * .24, ay: .3 + R() * .24, cx: .28 + R() * .44, cy: .25 + R() * .5, f: (i % 2 ? 1 : -1) * (.05 + R() * .035), p: R() * TAU, q: 1 + (i % 3) * .5, r: R() * 99 }));
    const pos = (f, t) => { const a = t * f.f + f.p; return [W * (f.cx + f.ax * cos(a) + .06 * sin(a * 3 + f.r)), H * (f.cy + f.ay * sin(a * f.q + f.r * .1) + .05 * cos(a * 2.6))]; };
    const pads = Array.from({ length: max(5, min(12, Math.round(W * H / 90000) + 3)) }, (_, i) => { const e = i % 4; return { x: e === 0 ? R() * .16 : e === 1 ? .84 + R() * .16 : R(), y: e === 2 ? R() * .13 : e === 3 ? .86 + R() * .14 : R(), r: (26 + R() * 30) * S, a: R() * TAU, fl: e === 1 }; });
    const wide = i => 11.5 * (i < 2 ? .62 + i * .2 : sin(PI * min(1, (i + 4.2) / 17.4)) ** .9) * (i > 10 ? .62 : 1);
    const koi = (g, f, t) => { // the fish's own recent path is its spine, so it bends as it turns
      const z = f.s, beat = t * 4.2 * abs(f.f) / .06 + f.r, [ax, ay] = pos(f, t), [bx, by] = pos(f, t - .1), dt = (74 * z / J) / max(4, Math.hypot(ax - bx, ay - by) / .1), sp = Array.from({ length: J + 1 }, (_, i) => pos(f, t - i * dt));
      const N = sp.map((p, i) => { const a = sp[max(0, i - 1)], b = sp[min(J, i + 1)], an = Math.atan2(b[1] - a[1], b[0] - a[0]), wag = sin(beat - i * .55) * (i / J) ** 1.6 * 8 * z; return [p[0] - sin(an) * wag, p[1] + cos(an) * wag, an]; });
      const side = k => N.map(([x, y, a], i) => [x - sin(a) * wide(i) * z * k, y + cos(a) * wide(i) * z * k]), l = side(1), r = side(-1).reverse(), [hx, hy, ha] = N[0];
      const body = () => { line(g, [...l, ...r]); g.quadraticCurveTo(hx - cos(ha) * 11 * z, hy - sin(ha) * 11 * z, l[0][0], l[0][1]); g.closePath(); };
      g.save(); g.translate(9 * z, 13 * z); g.fillStyle = D ? 'rgba(0,0,0,.28)' : 'rgba(20,80,90,.16)'; body(); g.fill(); g.restore();
      const fc = rgba(f.k[0] === '#33343f' ? '#8d90a6' : mix(f.k[0], '#ffffff', .35), .72); g.fillStyle = fc;
      for (const k of [1, -1]) for (const [i, len, w] of [[3, 21, 6.5], [8, 12, 4]]) { const [x, y, a] = N[i], q = wide(i) * z * k * .8; g.save(); g.translate(x - sin(a) * q, y + cos(a) * q); g.rotate(a + k * (.75 + .16 * sin(t * 2 + f.r + i))); g.beginPath(); g.ellipse(len * z / 2, 0, len * z / 2, w * z, 0, 0, TAU); g.fill(); g.restore(); }
      { const [x, y, a] = N[J]; g.save(); g.translate(x, y); g.rotate(a + sin(beat - 8) * .35); g.scale(z, z); for (const k of [1, -1]) { g.beginPath(); g.moveTo(-3, 0); g.quadraticCurveTo(14, 3 * k, 27, 13 * k); g.quadraticCurveTo(21, 2 * k, 15, 0); g.fill(); } g.restore(); }
      g.fillStyle = f.k[0]; body(); g.fill(); g.save(); body(); g.clip(); g.fillStyle = f.k[1];
      for (let i = 1; i < 12; i++) if (hash(i, f.r) < f.k[2]) { const [x, y, a] = N[i], q = (hash(i, 2) - .5) * 9 * z; g.beginPath(); g.ellipse(x - sin(a) * q, y + cos(a) * q, 8.5 * z, 6.5 * z, a, 0, TAU); g.fill(); }
      g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 1.6 * z; line(g, N.slice(2, 12)); g.stroke(); g.restore();
      g.fillStyle = '#17171d'; for (const k of [1, -1]) dot(g, hx - sin(ha) * 5 * k * z, hy + cos(ha) * 5 * k * z, 1.5 * z);
    };
    return (g, t) => {
      g.globalAlpha = 1; g.drawImage(back, 0, 0, W, H); for (const f of fish) koi(g, f, t);
      for (let k = 0; k < 5; k++) { // rings on the water
        const q = t / 7 + k / 5, n = floor(q); g.lineWidth = 1.4; g.strokeStyle = D ? '#bff0ee' : '#ffffff';
        for (let r = 0; r < 3; r++) { const u = (q - n) * 1.25 - r * .12; if (u <= 0 || u >= 1) continue; g.globalAlpha = (1 - u) ** 2 * (D ? .4 : .85); g.beginPath(); g.ellipse(W * hash(n, k + 1), H * hash(n, k + 11), u * 92 * S, u * 74 * S, 0, 0, TAU); g.stroke(); }
      }
      g.globalAlpha = 1;
      for (const p of pads) {
        const x = p.x * W + sin(t * .3 + p.a) * 4, y = p.y * H + cos(t * .26 + p.a) * 3, a = p.a + sin(t * .2 + p.a) * .05;
        g.fillStyle = D ? 'rgba(0,0,0,.25)' : 'rgba(20,80,90,.15)'; dot(g, x + 6, y + 9, p.r); g.fillStyle = D ? '#2c6b46' : '#6db56f'; g.beginPath(); g.moveTo(x, y); g.arc(x, y, p.r, a + .22, a + TAU - .22); g.closePath(); g.fill();
        g.strokeStyle = rgba(D ? '#7fc08f' : '#3f8a4c', .5); g.lineWidth = 1.2; for (let i = 1; i < 9; i++) { const b = a + .22 + i * (TAU - .44) / 9; line(g, [[x, y], [x + cos(b) * p.r * .88, y + sin(b) * p.r * .88]]); g.stroke(); }
        if (!p.fl) continue;
        const r = p.r * .5; for (let j = 0; j < 2; j++) for (let i = 0; i < 8; i++) { const b = i / 8 * TAU + j * .39 + p.a, q = r * (j ? .38 : .58); g.fillStyle = j ? '#ffe3ef' : '#f7a8c8'; g.beginPath(); g.ellipse(x + cos(b) * q, y + sin(b) * q, r * (j ? .36 : .48), r * .2, b, 0, TAU); g.fill(); }
        g.fillStyle = '#ffce4d'; dot(g, x, y, r * .2);
      }
    };
  },

  // Rain on a window at night: blurry lights outside, drops that stick, then slide
  rainglass(W, H, C) {
    const R = rng(77), pal = ['#ffb35c', '#ff6f61', '#6fd0ff', '#ffe08a', bright(C.today), bright(C.pink)];
    const bokeh = pal.map(c => canvas(128, 128, g => { const q = g.createRadialGradient(64, 64, 0, 64, 64, 62); q.addColorStop(0, rgba(c, .5)); q.addColorStop(.82, rgba(c, .6)); q.addColorStop(.92, rgba(c, .3)); q.addColorStop(1, rgba(c, 0)); g.fillStyle = q; g.fillRect(0, 0, 128, 128); }));
    const back = canvas(8, H, g => { g.fillStyle = vgrad(g, H, [0, mix('#0a1020', C.hdr, .2)], [.6, mix('#162238', C.hdr, .25)], [1, mix('#1f2233', C.hdr, .15)]); g.fillRect(0, 0, 8, H); });
    const lights = Array.from({ length: Math.round(min(34, 12 + W / 45)) }, (_, i) => ({ x: R(), y: .3 + R() * .62, r: 14 + R() * 42, c: i % pal.length, o: R() * 9 }));
    const drop = canvas(48, 64, g => {
      g.fillStyle = vgrad(g, 64, [.06, 'rgba(8,14,28,.62)'], [.55, 'rgba(120,160,205,.34)'], [.95, 'rgba(225,240,255,.8)']); g.beginPath(); g.moveTo(24, 3); g.bezierCurveTo(34, 16, 45, 28, 45, 41); g.arc(24, 41, 21, 0, PI); g.bezierCurveTo(3, 28, 14, 16, 24, 3); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 1.5; g.stroke(); g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.ellipse(16, 32, 3, 6, .4, 0, TAU); g.fill();
    });
    const beads = canvas(W * DPR(), H * DPR(), g => { g.scale(DPR(), DPR()); for (let i = 0, n = Math.round(min(900, W * H / 1500)); i < n; i++) { const r = .7 + R() ** 4 * 5.5; g.globalAlpha = .35 + R() * .5; g.drawImage(drop, R() * W, R() * H, r * 2, r * 2.3); } });
    const n = max(8, Math.round(W / 46)), runs = Array.from({ length: n }, (_, i) => ({ x: (i + R()) / n, r: 4.5 + R() * 5.5, p: 9 + R() * 13, o: R() * 20, s: R() * 99 }));
    const slide = u => { const k = 5, m = floor(u * k); return (m + ease((u * k - m - .42) / .58)) / k; }; // sticks, then slips
    return (g, t) => {
      g.globalAlpha = 1; g.drawImage(back, 0, 0, W, H); g.globalCompositeOperation = 'lighter';
      for (const l of lights) { g.globalAlpha = .26 + .16 * sin(t * .5 + l.o); stamp(g, bokeh[l.c], l.x * W + sin(t * .06 + l.o) * 16, l.y * H, l.r); }
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = .8; g.drawImage(beads, 0, 0, W, H); g.lineCap = 'round';
      for (const d of runs) {
        const q = (t + d.o) / d.p, m = floor(q), y = slide(q - m) * (H + 120) - 40, X = yy => d.x * W + sin(yy * .012 + d.s + m) * 7 + sin(yy * .031 + d.s) * 3, pts = [];
        for (let k = 0; k <= 19; k++) pts.push([X(y - 190 + k * 10), y - 190 + k * 10]);
        const gr = g.createLinearGradient(0, y - 190, 0, y); gr.addColorStop(0, 'rgba(190,215,245,0)'); gr.addColorStop(1, 'rgba(190,215,245,.2)'); g.globalAlpha = 1; g.strokeStyle = gr; g.lineWidth = d.r * 1.1; line(g, pts); g.stroke();
        for (let k = 0; k < 7; k++) { const i = floor((y - 14) / 24) - k, yy = i * 24 + hash(i, d.s) * 9, r = d.r * (.2 + .16 * hash(i, d.s + 1)); g.globalAlpha = .7 * (1 - k / 7); g.drawImage(drop, X(yy) - r, yy - r, r * 2, r * 2.4); } // beads it leaves behind
        g.globalAlpha = .95; g.drawImage(drop, X(y) - d.r, y - d.r * 1.7, d.r * 2, d.r * 2.7);
      }
      g.globalAlpha = 1;
    };
  },

  // Synthwave: a striped sun over a neon grid that rolls toward you
  synth(W, H, C) {
    const R = rng(91), neon = mix('#ff3fa4', bright(C.pink, .62), .35), cyan = mix('#33e1ff', bright(C.today, .62), .35), hz = floor(H * .6), sr = min(W * .24, H * .2, 190), sx = W / 2, sy = hz - sr * .42, gap = max(40, W / 22), D = H - hz;
    const back = canvas(W, H, g => {
      g.fillStyle = vgrad(g, hz, [0, '#0a0320'], [.6, mix('#2c0b52', C.hdr, .14)], [1, mix('#7a1c74', neon, .22)]); g.fillRect(0, 0, W, hz);
      g.fillStyle = vgrad(g, H, [.6, '#1b0638'], [1, '#06010f']); g.fillRect(0, hz, W, D); g.save(); g.beginPath(); g.rect(0, 0, W, hz); g.clip(); stamp(g, glow('#ff6fae', .6), sx, sy, sr * 2.3);
      g.drawImage(canvas(sr * 2, sr * 2, q => { q.fillStyle = vgrad(q, sr * 2, [0, '#ffe66b'], [.45, '#ff9350'], [.75, neon]); dot(q, sr, sr, sr); for (let i = 0; i < 7; i++) q.clearRect(0, sr * (.92 + i * .155), sr * 2, sr * (.02 + i * .012)); }), sx - sr, sy - sr);
      for (const [h, c, s] of [[.15, '#2a0d4d', 2], [.09, '#170630', 6]]) {
        g.fillStyle = c; g.beginPath(); g.moveTo(-2, hz); let k = 0;
        for (let x = -2; x <= W + 60; x += 26 + hash(k++, s + 1) * 44) g.lineTo(x, hz - H * h * (abs(x - sx) < sr * 1.15 ? .35 : 1) * (k % 2 ? .35 + hash(k, s) * .3 : .6 + hash(k, s) * .5));
        g.lineTo(W + 60, hz); g.fill(); g.strokeStyle = rgba(neon, .5); g.lineWidth = 1; g.stroke();
      }
      g.restore();
    });
    const st = starfield(R, min(110, W / 9), W, hz * .7).filter(s => Math.hypot(s[0] - sx, s[1] - sy) > sr + 6);
    return (g, t) => {
      g.globalAlpha = 1; g.drawImage(back, 0, 0, W, H); twinkle(g, st, t, .2, .55);
      g.save(); g.beginPath(); g.rect(0, hz, W, D); g.clip(); g.strokeStyle = cyan; g.lineWidth = 1.2; g.globalAlpha = .42;
      for (let i = -34; i <= 34; i++) { line(g, [[sx + i * gap * .16, hz], [sx + i * gap * 2.3, H + 2]]); g.stroke(); }
      const f = mod(t * .42, 1);
      for (let i = 0; i < 18; i++) { const y = hz + D * (1.15 / ((i + 1 - f) * .92 + .15) - .062), k = (y - hz) / D; if (k > 1.05 || k < 0) continue; g.globalAlpha = .16 + k * .6; g.lineWidth = .7 + k * 1.8; line(g, [[0, y], [W, y]]); g.stroke(); }
      g.restore(); g.globalAlpha = .9; g.fillStyle = mix(cyan, '#ffffff', .4); g.fillRect(0, hz - 1, W, 2); g.globalAlpha = 1;
    };
  },

  // Paper planes: they cross the page, and some loop, leaving a dotted trail
  planes(W, H, C) {
    const D = C.dark, S = min(1.1, max(.75, W / 1000)), cols = [C.today, C.pink, C.key, C.green], n = W < 600 ? 4 : 7, LP = .2; // LP: how much of the trip a loop takes
    const ps = Array.from({ length: n }, (_, i) => ({ d: i % 2 ? -1 : 1, y: (i + .5 + (hash(i, 1) - .5) * .5) / n, p: 19 + hash(i, 2) * 13, o: hash(i, 3), c: cols[i % 4], s: (.8 + hash(i, 4) * .55) * S, lp: i % 3 !== 1, at: .3 + hash(i, 5) * .35, w: hash(i, 6) * 9, R: (34 + hash(i, 7) * 26) * S }));
    const pos = (p, u) => {
      const e = p.lp ? ease((u - p.at) / LP) : 0, a = e * TAU, go = p.lp ? (u - e * LP * .55) / (1 - LP * .55) : u, x = go * (W + 240) - 120 + sin(a) * p.R;
      return [p.d > 0 ? x : W - x, p.y * H + sin(u * 7 + p.w) * 26 * S - (1 - cos(a)) * p.R];
    };
    return (g, t) => {
      g.clearRect(0, 0, W, H);
      for (const p of ps) {
        const u = mod(t / p.p + p.o, 1), [x, y] = pos(p, u), [x2, y2] = pos(p, u + .002), a = Math.atan2(y2 - y, x2 - x), step = .0052, s = p.s * 15;
        g.fillStyle = C.ink; for (let i = 1; i < 46; i++) { const q = (floor(u / step) - i) * step; if (q < 0) break; const [tx, ty] = pos(p, q); g.globalAlpha = (1 - i / 46) * .45; dot(g, tx, ty, 1.5 * S); }
        const f = (c, ...pts) => { g.fillStyle = c; line(g, pts.map(q => [q[0] * s, q[1] * s])); g.closePath(); g.fill(); };
        g.globalAlpha = 1; g.save(); g.translate(x, y); g.rotate(a); if (p.d < 0) g.scale(1, -1);
        f(mix(p.c, '#000000', .22), [1.3, 0], [-.62, -.12], [-.75, .62]); f(mix(p.c, '#ffffff', D ? .72 : .6), [1.3, 0], [-1.05, -.95], [-.62, -.12]); f(mix(p.c, '#ffffff', D ? .4 : .22), [1.3, 0], [-.36, .16], [-.75, .62]);
        g.strokeStyle = rgba(D ? '#000000' : mix(p.c, '#000000', .35), D ? .25 : .6); g.lineWidth = .8; g.lineJoin = 'round'; line(g, [[1.3, 0], [-1.05, -.95], [-.62, -.12], [-.75, .62]].map(q => [q[0] * s, q[1] * s])); g.closePath(); g.stroke(); g.restore();
      }
      g.globalAlpha = 1;
    };
  },
};

// The painting: Van Gogh's "The Starry Night", flowing along its own brush strokes. A small flow map (the big swirls, a turn around every star,
// wind for the rest) moves the paint a little in two overlapping steps, so it never tears or jumps; the dark cypress and hills stay put.
export const PAINTING = 'icons/starry-night.webp';
const STARS = [[102, 38, 48], [208, 25, 26], [307, 28, 36], [372, 47, 24], [515, 55, 46], [205, 120, 38], [714, 96, 72], [610, 150, 36], [295, 222, 22], [312, 310, 54], [108, 330, 30], [18, 315, 22]]; // x, y, size in the picture
function painting(cv, loop) {
  const gl = cv.getContext('webgl', { antialias: false, alpha: false, depth: false, powerPreference: 'low-power' }); if (!gl) return null;
  const n = STARS.length, VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}', FS = `precision highp float;uniform vec2 R;uniform float T;uniform sampler2D I;uniform vec3 S[${n}];const vec2 P=vec2(764.,401.);
vec3 tx(vec2 p){return texture2D(I,p/P).rgb;}
vec2 sw(vec2 p,vec2 c,float r,float k){vec2 d=p-c;float q=length(d)/r;return vec2(-d.y,d.x)/r*k*exp(-q*q*1.6)*2.2;}
vec2 fl(vec2 p){vec2 v=vec2(.9,.28*sin(p.x*.013+p.y*.01));v+=sw(p,vec2(432.,232.),95.,1.5)+sw(p,vec2(576.,288.),52.,1.3);
for(int i=0;i<${n};i++)v=mix(v,vec2(-(p.y-S[i].y),p.x-S[i].x)/S[i].z*1.15,exp(-pow(length(p-S[i].xy)/S[i].z,4.)*.55));return v;}
void main(){vec2 u=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)/R;float a=R.x/R.y,b=P.x/P.y;vec2 s=a>b?vec2(1.,b/a):vec2(a/b,1.);
vec2 m=vec2(a>b?.5:clamp(.62,s.x*.5,1.-s.x*.5),a>b?.45*s.y+.05+.5*(1.-s.y):.5);vec2 p=clamp(((u-.5)*s+m)*P,vec2(3.),P-3.);
vec3 c0=tx(p);float l=dot(c0,vec3(.3,.59,.11)),still=smoothstep(.1,.3,l+c0.b*.35),edge=smoothstep(0.,14.,min(min(p.x,P.x-p.x),min(p.y,P.y-p.y)));vec2 v=fl(p)*still*edge*9.;
float t=T*.085,f1=fract(t),f2=fract(t+.5);vec3 A=tx(clamp(p-v*(f1-.5),vec2(1.),P-1.)),B=tx(clamp(p-v*(f2-.5),vec2(1.),P-1.)),c=mix(A,B,abs(f1*2.-1.));
vec3 blur=(tx(p+vec2(1.6,0.))+tx(p-vec2(1.6,0.))+tx(p+vec2(0.,1.6))+tx(p-vec2(0.,1.6)))*.25;c+=(c0-blur)*.45;
for(int i=0;i<${n};i++){float q=length(p-S[i].xy)/S[i].z;c+=vec3(.16,.13,.03)*exp(-q*q*2.)*(.5+.5*sin(T*.7+S[i].x));}
gl_FragColor=vec4(c*.86,1.);}`;
  const sh = (k, s) => { const x = gl.createShader(k); gl.shaderSource(x, s); gl.compileShader(x); return gl.getShaderParameter(x, gl.COMPILE_STATUS) ? x : null; }, a = sh(gl.VERTEX_SHADER, VS), b = sh(gl.FRAGMENT_SHADER, FS); if (!a || !b) return null;
  const pr = gl.createProgram(); gl.attachShader(pr, a); gl.attachShader(pr, b); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null; gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const U = k => gl.getUniformLocation(pr, k); gl.uniform3fv(U('S[0]'), STARS.flat());
  let stop = null, dead = false, T = 0; const t0 = performance.now();
  const paint = () => { gl.uniform1f(U('T'), T); gl.drawArrays(gl.TRIANGLES, 0, 3); }, draw = now => { T = now ? (now - t0) / 1000 : 0; paint(); };
  const size = () => { const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return; const k = min(1.5, DPR(), 1600 / w); cv.width = max(2, Math.round(w * k)); cv.height = max(2, Math.round(h * k)); gl.viewport(0, 0, cv.width, cv.height); gl.uniform2f(U('R'), cv.width, cv.height); paint(); };
  const img = new Image(), ro = new ResizeObserver(() => stop && size()); ro.observe(cv);
  img.onload = () => { // the still picture sits underneath (CSS) until the moving one is ready
    if (dead) return; gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    size(); stop = loop(draw, SCENES.vangogh.fps); cv.style.opacity = 1;
  };
  cv.style.opacity = 0; img.src = PAINTING;
  return () => { dead = true; stop?.(); ro.disconnect(); gl.getExtension('WEBGL_lose_context')?.loseContext(); };
}

// Start a scene in a canvas. loop(draw, fps) is the app's shared loop. Tiles pass hover: true: one still frame that plays only while it's pointed at.
export function startScene(id, cv, C, loop, hover = false) {
  if (id === 'vangogh') return painting(cv, loop);
  const g = cv.getContext('2d'), t0 = performance.now() / 1000; let W = 0, H = 0, f = null, t = 40, stop = null;
  const draw = now => { t = 40 + (now ? now / 1000 - t0 : 0); f?.(g, t); };
  const size = () => {
    const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h || (w === W && h === H)) return; // hidden: wait until there is room
    W = w; H = h; const k = min(hover ? 1 : 1.75, DPR()); cv.width = Math.round(W * k); cv.height = Math.round(H * k); g.setTransform(k, 0, 0, k, 0, 0); f = make[id](W, H, C); f(g, t);
  };
  size(); const ro = new ResizeObserver(size); ro.observe(cv);
  const play = () => { stop ??= loop(draw, SCENES[id].fps); }, rest = () => { stop?.(); stop = null; }, b = hover && cv.closest('button');
  if (hover) { b?.addEventListener('pointerenter', play); b?.addEventListener('pointerleave', rest); } else play();
  return () => { rest(); ro.disconnect(); b?.removeEventListener?.('pointerenter', play); b?.removeEventListener?.('pointerleave', rest); };
}
