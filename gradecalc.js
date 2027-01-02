// The math behind Calculate Grades (grades.js draws it). Nothing here touches the page.
//   PH: 1.00 is the highest and 5.00 is failing. US: 4.0 is the highest and 0 is failing.
//   A scale's table is [{ g: the grade, m: the lowest percent that gets it, or null when your school doesn't use it }], best grade first
export const SCALES = {
  ph: { t: 'PH', long: 'PH · 1.0 highest', avg: 'GWA', dp: 2, hint: '1.00 is the highest, 5.00 is failing',
    table: [[1, 97], [1.25, 94], [1.5, 91], [1.75, 88], [2, 85], [2.25, 82], [2.5, 79], [2.75, 76], [3, 75], [4, null], [5, 0]] },
  us: { t: 'US', long: 'US · 4.0 highest', avg: 'GPA', dp: 1, hint: '4.0 is the highest, 0 is failing',
    table: [[4, 93, 'A'], [3.7, 90, 'A−'], [3.3, 87, 'B+'], [3, 83, 'B'], [2.7, 80, 'B−'], [2.3, 77, 'C+'], [2, 73, 'C'], [1.7, 70, 'C−'], [1.3, 67, 'D+'], [1, 63, 'D'], [0.7, 60, 'D−'], [0, 0, 'F']] },
};
const num = v => (v === '' || v == null || !Number.isFinite(+v) ? null : +v);
export const startTable = s => SCALES[s].table.map(([g, m]) => ({ g, m }));
// Your own table if you changed it, otherwise the usual one. The failing grade always starts at 0
export function tableOf(s, mine) {
  const own = new Map((Array.isArray(mine) ? mine : []).map(r => [r.g, num(r.m)])), base = startTable(s);
  return base.map((r, i) => ({ g: r.g, m: i === base.length - 1 ? 0 : own.has(r.g) ? own.get(r.g) : r.m }));
}
export const used = table => table.filter(r => r.m != null);
// What's wrong with a table you typed, or ''
export function tableErr(table) {
  let was = Infinity;
  for (const r of used(table)) {
    if (!(r.m >= 0 && r.m <= 100)) return 'Use percents from 0 to 100.';
    if (r.m >= was) return 'Each grade needs a lower percent than the one above it.';
    was = r.m;
  }
  return '';
}
export const letter = (s, g) => SCALES[s].table.find(r => r[0] === g)?.[2] || '';
export const show = (s, g) => g.toFixed(SCALES[s].dp);

// Percents are rounded to the nearest whole number first, like on most report cards: 96.5 counts as 97
const whole = p => Math.floor(p + 0.5 + 1e-9);
export const toGrade = (table, p) => (used(table).find(r => whole(p) >= r.m) || table[table.length - 1]).g;
// The lowest percent that still rounds up to this grade
const floorOf = m => (m <= 0 ? 0 : Math.ceil(m) - 0.5);
// A grade on one scale, on the other: the middle of its percents decides
export function convert(g, from, to) {
  const u = used(from), i = u.findIndex(r => r.g === g), r = u[i]; if (!r) return null;
  return toGrade(to, (r.m + (i ? u[i - 1].m - 1 : 100)) / 2);
}

// ---------- One course ----------
// parts: [{ id, n, w (weight in %), s: [{ id, n, a (score), b (out of) }] }]. A score that isn't filled in yet is left out
export function partPct(p) {
  let a = 0, b = 0;
  for (const x of p.s || []) { const s = num(x.a), o = num(x.b); if (s != null && o > 0) { a += s; b += o; } }
  return b ? a / b * 100 : null;
}
// → { pct: so far, or null; weight: all weights added; done: the graded ones; left: [parts without a score] }
export function courseOf(parts) {
  let got = 0, done = 0, weight = 0; const left = [];
  for (const p of parts || []) {
    const w = Math.max(0, num(p.w) || 0), v = partPct(p); weight += w;
    if (v == null) { if (w) left.push(p); } else { got += v * w; done += w; }
  }
  return { pct: done ? got / done : null, got, done, weight, left };
}
// What you'd need on average in the parts without a score, for each grade: [{ g, need: percent, ok: 'have' | 'can' | 'out' }]
export function needs(parts, table) {
  const c = courseOf(parts), rest = c.weight - c.done; if (!c.left.length || rest <= 0) return [];
  return used(table).map(r => {
    const need = (floorOf(r.m) * c.weight - c.got) / rest;
    return { g: r.g, need: Math.max(0, Math.ceil(need * 10 - 1e-6) / 10), ok: need <= 0 ? 'have' : need > 100 + 1e-9 ? 'out' : 'can' };
  });
}

// ---------- Average ----------
// list: [{ g: grade or null, u: units, skip }] → { avg, units, n: courses counted }. No units typed anywhere: every course counts the same
export function average(list) {
  const on = list.filter(x => x.g != null && !x.skip), any = on.some(x => num(x.u) > 0);
  let a = 0, u = 0, n = 0;
  for (const x of on) { const w = any ? Math.max(0, num(x.u) || 0) : 1; if (!w) continue; a += x.g * w; u += w; n++; }
  return { avg: u ? a / u : null, units: any ? u : 0, n };
}
// "2nd sem 2026–27", from the month: a good guess that can be renamed
export function termGuess(d) {
  const y = d.getFullYear(), m = d.getMonth() + 1, yr = a => `${a}–${String(a + 1).slice(2)}`;
  return m >= 8 ? `1st sem ${yr(y)}` : m <= 5 ? `2nd sem ${yr(y - 1)}` : `Midyear ${y}`;
}
