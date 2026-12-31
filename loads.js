// Turns what was read off a study load into one safe shape. Used by the app and by api/studyload.js, so no page code here.
//   { courses: [{ code, title, units, teacher, sched: [{ d: [0-6], f: 'HH:MM', t: 'HH:MM', room }] }] }
export const MAX_COURSES = 20, MAX_SLOTS = 6;
const text = (v, n) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const pad = n => String(n).padStart(2, '0');
const hm = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

// Days: ["Mon", "Wed"], "MWF", "TTh", "M-W", "Sat"… → [1, 3]
const FULL = /^(sun|mon|tue|wed|thu|fri|sat)/i, WD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const CODE = { TH: 4, H: 4, R: 4, SU: 0, U: 0, SA: 6, SAT: 6, S: 6, TU: 2, T: 2, M: 1, W: 3, F: 5 };
export function daysOf(v) {
  const out = new Set();
  for (const part of (Array.isArray(v) ? v : [v]).flatMap(x => String(x ?? '').split(/[\s,/&;.-]+/)).slice(0, 20)) {
    const m = part.match(FULL);
    if (m) out.add(WD.indexOf(m[1].toLowerCase()));
    else if (/^(TH|H|R|SAT|SU|U|SA|S|TU|T|M|W|F)+$/i.test(part)) for (const c of part.toUpperCase().match(/TH|SAT|SU|SA|TU|[HRUSTMWF]/g)) out.add(CODE[c]);
  }
  return [...out].sort();
}
function minute(v) {
  const m = String(v ?? '').trim().match(/^(\d{1,2})(?::?(\d{2}))?\s*([ap])?\.?m?\.?$/i); if (!m) return null;
  let h = +m[1]; const n = +(m[2] || 0); if (h > 24 || n > 59) return null;
  if (m[3]) h = h % 12 + (/p/i.test(m[3]) ? 12 : 0);
  return h * 60 + n;
}
// Study loads often print "1:00-2:30" with no AM or PM: no class ends before it starts, and none starts before 6 AM
export function timesOf(from, to) {
  let a = minute(from), b = minute(to); if (a === null || b === null) return null;
  if (a < 360 && b <= 720) { a += 720; if (b <= 720 && b + 720 > a) b += 720; }
  if (b <= a && b + 720 > a) b += 720;
  return b > a && b < 1440 && b - a <= 720 ? [hm(a), hm(b)] : null;
}
export function cleanLoad(raw) {
  const by = new Map();
  for (const c of Array.isArray(raw?.courses) ? raw.courses.slice(0, 80) : []) {
    const code = text(c?.code, 20), title = text(c?.title, 80); if (!code && !title) continue;
    const key = (code + '|' + title).toLowerCase(), had = by.get(key);
    if (!had && by.size >= MAX_COURSES) continue;
    const x = had || { code, title: title || code, units: '', teacher: '', sched: [] }; by.set(key, x); // a lecture and its lab are often two rows
    x.units ||= /^\d{1,2}(\.\d{1,2})?$/.test(text(c.units, 6)) ? text(c.units, 6) : '';
    x.teacher ||= text(c.professor ?? c.teacher, 60);
    for (const s of Array.isArray(c.schedule) ? c.schedule.slice(0, 14) : []) {
      const d = daysOf(s?.days), t = timesOf(s?.start, s?.end), room = text(s?.room, 30); if (!d.length || !t) continue;
      const same = x.sched.find(y => y.f === t[0] && y.t === t[1] && y.room === room);
      if (same) same.d = [...new Set([...same.d, ...d])].sort(); else if (x.sched.length < MAX_SLOTS) x.sched.push({ d, f: t[0], t: t[1], room });
    }
  }
  return { courses: [...by.values()] };
}
// Classes at the same time on the same day → [[i, j], …] (a wrong AM/PM usually shows up here)
export function clashes(list) {
  const out = [];
  list.forEach((a, i) => list.slice(i + 1).forEach((b, j) => {
    if ((a.sched || []).some(x => (b.sched || []).some(y => x.f < y.t && y.f < x.t && x.d.some(d => y.d.includes(d))))) out.push([i, i + 1 + j]);
  }));
  return out;
}
