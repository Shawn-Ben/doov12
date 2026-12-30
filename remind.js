// When reminders happen, shared by the app (reminders.js, counters.js) and the server (api/_cron.js):
//   custom reminders ("Brush teeth", every day at 7 AM and 9 PM), and monthsaries and anniversaries coming up.
// Nothing here touches the page, and "today" is always passed in: the server's day isn't the user's day.
import { ymd, parse, addD, addM, diff, fmt, fmtTime, ordinal, monthsBetween, LONG, SHORT } from './util.js';

/* ---------- Custom reminders ----------
   prefs.rems = [{ id, name, unit: hour|day|week|month, n (every n units), times: ['HH:MM'], to ('HH:MM', hourly: the last one),
                   days: [0-6] (weekly), start: 'YYYY-MM-DD', cal (show on the calendar), on, at (when it was last changed) }] */
const YMD = /^\d{4}-\d{2}-\d{2}$/, HM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const UNITS = ['hour', 'day', 'week', 'month'];
const toMin = s => +s.slice(0, 2) * 60 + +s.slice(3, 5);
const week0 = d => addD(d, -d.getDay());
const every = r => Math.max(1, Math.floor(+r.n) || 1);
const daysOf = r => [...new Set(Array.isArray(r.days) ? r.days : [])].filter(d => d >= 0 && d <= 6).sort();
const timesOf = r => [...new Set((Array.isArray(r.times) ? r.times : []).filter(t => HM.test(t)))].sort();

// Does it happen on this day?
export function remOn(r, d) {
  if (!YMD.test(r?.start || '')) return false;
  const s = parse(r.start), n = every(r); if (d < s) return false;
  if (r.unit === 'hour') return true;
  if (r.unit === 'day') return diff(d, s) % n === 0;
  if (r.unit === 'week') return daysOf(r).includes(d.getDay()) && (diff(week0(d), week0(s)) / 7) % n === 0;
  if (r.unit === 'month') { const m = (d.getFullYear() - s.getFullYear()) * 12 + d.getMonth() - s.getMonth(); return m % n === 0 && +addM(s, m) === +d; }
  return false;
}
// Its times on that day, in minutes after midnight
export function remSlots(r, d) {
  if (!remOn(r, d)) return [];
  const ts = timesOf(r).map(toMin);
  if (r.unit !== 'hour') return ts;
  const out = []; if (!ts.length) return out;
  for (let m = ts[0], z = HM.test(r.to || '') ? toMin(r.to) : 1439; m <= z; m += every(r) * 60) out.push(m);
  return out;
}
// Reminders whose time came in the last `back` minutes: [{ r, k }]. Only the latest time of each, and never one from
// before the reminder was made or changed (adding "7 AM" at 7:30 waits for tomorrow). k is what "already sent" is kept under.
export function remDue(rems, today, mins, now, back = 60) {
  const out = [];
  for (const r of Array.isArray(rems) ? rems : []) {
    if (!r?.id || r.on === false) continue;
    let best = null;
    for (const day of [0, -1]) for (const m of remSlots(r, addD(today, day))) {
      const ago = mins - (m + day * 1440);
      if (ago < 0 || ago > back || now - ago * 6e4 < (+r.at || 0)) continue;
      if (!best || ago < best.ago) best = { r, ago, k: `${ymd(addD(today, day))}:${m}` };
    }
    if (best) out.push(best);
  }
  return out;
}
// "Every day at 7:00 AM and 9:00 PM"
export function remText(r) {
  const n = every(r), u = r.unit, ts = timesOf(r).map(fmtTime);
  const list = a => (a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  const ev = n === 1 ? `Every ${u}` : `Every ${n} ${u}s`;
  if (u === 'hour') return `${ev}, ${ts[0] || ''} to ${fmtTime(r.to || '23:59')}`;
  const ds = daysOf(r), at = ts.length ? ' at ' + list(ts) : '';
  if (u === 'week') return (ds.length === 7 && n === 1 ? 'Every day' : `${ev} on ${list(ds.map(d => DAY3[d]))}`) + at;
  if (u === 'month') return `${ev} on the ${ordinal(YMD.test(r.start || '') ? +r.start.slice(8) : 1)}${at}`;
  return ev + at;
}
const DAY3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// The next day and time it happens from now: { d, m }, or null
export function remNext(r, today, mins) {
  for (let i = 0; i < 800; i++) {
    const d = addD(today, i), m = remSlots(r, d).find(x => i > 0 || x > mins);
    if (m !== undefined) return { d, m };
  }
  return null;
}
// The reminders shown on the calendar, as items the calendar can draw. They are reminders, not tasks: nothing to check off.
// One per time of day; an hourly one is a single all-day line.
export function remItems(rems) {
  const out = [];
  for (const r of Array.isArray(rems) ? rems : []) {
    if (!r?.id || !r.cal || r.on === false || !YMD.test(r.start || '')) continue;
    const n = every(r), s = parse(r.start), ds = daysOf(r);
    const reps = r.unit === 'hour' || (r.unit === 'day' && n === 1) ? [{ due: r.start, repeat: 'daily' }]
      : r.unit === 'day' ? [{ due: r.start, repeat: 'custom', every: n }]
      : r.unit === 'week' && n === 1 ? (ds.length ? [{ due: r.start, repeat: 'days', days: ds }] : [])
      : r.unit === 'week' ? ds.map(w => { let d = s; for (let i = 0; i < 7 * n + 7 && !(d.getDay() === w && remOn(r, d)); i++) d = addD(d, 1); return { due: ymd(d), repeat: 'custom', every: 7 * n }; })
      : r.unit === 'month' && n === 1 ? [{ due: r.start, repeat: 'monthly' }]
      : r.unit === 'month' ? Array.from({ length: Math.ceil(240 / n) }, (_, i) => ({ due: ymd(addM(s, i * n)), repeat: 'never' })) : [];
    const ts = r.unit === 'hour' ? [''] : timesOf(r);
    reps.forEach((x, i) => ts.forEach((time, j) => out.push({ src: 'rem', fd: r.id, t: {
      id: `rem-${r.id}-${i}-${j}`, name: '🔔 ' + r.name, type: 'Reminder', days: [], every: null, until: '', ...x, time, markable: false,
      event: 'custom', eventName: 'Reminder', eventColor: '#2BB3B1', priority: 'none', notes: '', subs: [], links: [], files: [] } })));
  }
  return out;
}

/* ---------- Monthsaries and anniversaries ----------
   list: [{ id, other (the other person's uid), name, since, how ('' | 'as friends' | …), months (also monthly?), memories: [{ id, text, date }], url }]
   An anniversary is announced 7 days and 1 day before, and on the day; a monthsary 3 days before and on the day;
   the anniversary of a memory the day before and on the day. → [{ k, n (days away), kind, title, body, url }] */
const LEAD = { year: [7, 1, 0], month: [3, 0], memory: [1, 0] };
const away = n => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);
export function specialDays(list, today) {
  const out = [], seen = new Set();
  for (const c of list) {
    if (!YMD.test(c.since || '')) continue;
    const s = parse(c.since), who = `with ${c.name}`, how = c.how ? ` ${c.how}` : '';
    // The Love page and a "days as lovers" counter often hold the same date: say it once
    const same = `${c.other}|${c.since}`, dupe = !c.how && seen.has(same); if (!c.how) seen.add(same);
    if (!dupe) for (const n of LEAD.year.concat(LEAD.month.filter(x => x > 0))) {
      const d = addD(today, n), m = d > s ? monthsBetween(s, d) : 0; if (!m || +addM(s, m) !== +d) continue;
      const yr = m % 12 === 0; if (!(yr ? LEAD.year : c.months ? LEAD.month : []).includes(n)) continue;
      const what = yr ? `${m / 12}-year anniversary${how}` : `${ordinal(m)} monthsary${how}`;
      out.push({ k: `${c.id}:${m}:${n}`, n, kind: yr ? 'year' : 'month', url: c.url,
        title: n ? `💞 ${what} ${who} ${away(n)}` : `Happy ${what} ${who}! 🎉`,
        body: n ? `It's on ${fmt(d, { weekday: 'long', ...SHORT })}. ${n > 1 ? 'Time to plan something 💌' : "Don't forget to greet them 💌"}` : `Since ${fmt(s, LONG)}.` });
    }
    for (const x of Array.isArray(c.memories) ? c.memories : []) for (const n of LEAD.memory) {
      if (!YMD.test(x?.date || '')) continue;
      const d = addD(today, n), a = parse(x.date), y = d.getFullYear() - a.getFullYear();
      if (y > 0 && +addM(a, y * 12) === +d) out.push({ k: `${c.id}:${x.id}:${y}:${n}`, n, kind: 'memory', url: c.url,
        title: `📸 ${x.text}: ${y} year${y > 1 ? 's' : ''} ago ${n ? 'tomorrow' : 'today'}`, body: `${fmt(a, LONG)} ${who}.` });
    }
  }
  return out.sort((a, b) => a.n - b.n);
}
