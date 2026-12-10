// iCalendar (.ics) export, shared by the app (download) and api/ics.js (subscription feed)
const pad = n => String(n).padStart(2, '0');
const esc = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const day = s => s.replace(/-/g, '');
const stamp = d => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
// Fold lines longer than 75 octets
function fold(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out = []; let cur = '', n = 0;
  for (const ch of line) {
    const b = new TextEncoder().encode(ch).length;
    if (n + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; n = 0; }
    cur += ch; n += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}
function rrule(t) {
  const r = t.repeat || 'never';
  if (r === 'never') return '';
  const until = t.until ? `;UNTIL=${day(t.until)}${t.time ? 'T235959' : ''}` : '';
  if (r === 'days') return `RRULE:FREQ=WEEKLY;BYDAY=${(t.days?.length ? t.days : [new Date(...t.due.split('-').map((v, i) => +v - (i === 1))).getDay()]).map(i => BYDAY[i]).join(',')}${until}`;
  if (r === 'custom') return `RRULE:FREQ=DAILY;INTERVAL=${Math.max(1, +t.every || 1)}${until}`;
  return `RRULE:FREQ=${r.toUpperCase()}${until}`;
}
// tasks: [{ id, name, type, due, time, dur, repeat, ..., notes, location }]
export function buildICS(tasks, { name = 'Bukas', host = 'doo.app' } = {}) {
  const now = stamp(new Date()), L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Bukas//Tasks//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${esc(name)}`];
  for (const t of tasks) {
    if (!t?.due || !/^\d{4}-\d{2}-\d{2}$/.test(t.due) || t.archived) continue;
    const done = !!t.done && (t.repeat || 'never') === 'never' && t.markable !== false && !(t.markable === undefined && (t.event === 'birthday' || t.event === 'holiday'));
    // Picked dates: one event per date or multi-day span (spans can differ in length, so no RRULE)
    const ok = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
    const spans = t.repeat === 'dates' && Array.isArray(t.dates)
      ? t.dates.map(x => String(x).split('~')).filter(([f]) => ok(f)).map(([f, e]) => [f, ok(e) && e > f ? e : f])
      : [[t.due, t.due]];
    spans.forEach(([f, e], i) => {
      L.push('BEGIN:VEVENT', `UID:${esc(t.id)}${t.repeat === 'dates' ? '-' + f : ''}@${host}`, `DTSTAMP:${now}`);
      if (/^\d{2}:\d{2}$/.test(t.time || '')) {
        const [y, m, d] = f.split('-').map(Number), [y2, m2, d2] = e.split('-').map(Number), [h, mi] = t.time.split(':').map(Number);
        const a = new Date(y, m - 1, d, h, mi), b = new Date(new Date(y2, m2 - 1, d2, h, mi).getTime() + (+t.dur || 30) * 60e3);
        const loc = x => `${x.getFullYear()}${pad(x.getMonth() + 1)}${pad(x.getDate())}T${pad(x.getHours())}${pad(x.getMinutes())}00`;
        L.push(`DTSTART:${loc(a)}`, `DTEND:${loc(b)}`);
      } else {
        const [y, m, d] = e.split('-').map(Number), n = new Date(y, m - 1, d + 1);
        L.push(`DTSTART;VALUE=DATE:${day(f)}`, `DTEND;VALUE=DATE:${n.getFullYear()}${pad(n.getMonth() + 1)}${pad(n.getDate())}`);
      }
      const rr = t.repeat === 'dates' ? '' : rrule(t); if (rr) L.push(rr);
      L.push(`SUMMARY:${esc((done ? '✓ ' : '') + t.name)}`, `CATEGORIES:${esc(t.type || 'Task')}`);
      if (t.location) L.push(`LOCATION:${esc(t.location)}`);
      const desc = [t.notes, ...(t.links || [])].filter(Boolean).join('\n');
      if (desc) L.push(`DESCRIPTION:${esc(desc)}`);
      L.push('END:VEVENT');
    });
  }
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}
