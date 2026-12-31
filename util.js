// Shared helpers
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// Constants
export const TYPES = ['Activity', 'Homework', 'Quiz', 'Project', 'Exam', 'Study', 'Presentation', 'Defence', 'Workout', 'Personal'];
export const EVENTS = { birthday: 'Birthday', holiday: 'Holiday' };
export const EVC = ['#8E6CEF', '#2BB3B1', '#E0A43B', '#E06A5A', '#4C78D8', '#7A8699', '#E2719F', '#3EA866'];
export const STATUS = {
  free: 'Free', busy: 'Busy', away: 'Away', vacation: 'Vacation', studying: 'Studying', lockedin: 'Locked in', workout: 'Working out',
  inclass: 'In class', gaming: 'Gaming', music: 'Listening to music', commute: 'Commuting', sick: 'Sick', dnd: 'Do not disturb', sleeping: 'Sleeping', custom: 'Custom',
};
export const STEMO = {
  free: '🟢', busy: '😵', away: '💤', vacation: '🌊', studying: '📚', lockedin: '🎯', workout: '🏋️', inclass: '✏️',
  gaming: '🎮', music: '🎧', commute: '🚌', sick: '🤒', dnd: '🔕', sleeping: '🌙', custom: '✨',
};
export const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleString('en-US', { month: 'long' }));
export const DOW = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
export const PRI = { high: 1, incoming: 2, none: 3 }, PNAME = ['', 'High', 'Incoming', 'None'];
export const HEX = /^#[0-9a-f]{6}$/i, IMG = /^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i;
export const LONG = { month: 'long', day: 'numeric', year: 'numeric' };
export const LONGW = { weekday: 'long', ...LONG };
export const SHORT = { month: 'short', day: 'numeric' };
const DAY = 864e5;

// Text & dates
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const low = s => String(s || '').trim().toLowerCase();
export const mid = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const addD = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const diff = (a, b) => Math.round((a - b) / DAY);
// Date and time labels reuse one formatter per set of options (making a new one for every label was a big part of drawing a page)
const FMT = new Map(), HM = new Map();
const fmtr = o => { const k = o ? JSON.stringify(o) : ''; let f = FMT.get(k); if (!f) FMT.set(k, (f = new Intl.DateTimeFormat('en-US', o))); return f; };
export const fmt = (d, o) => (isNaN(d) ? 'Invalid Date' : fmtr(o).format(d)); // the same text toLocaleDateString gives a bad date
const HMF = { hour: 'numeric', minute: '2-digit' };
export const fmtTime = s => {
  s = String(s); let v = HM.get(s); if (v !== undefined) return v;
  const [h, m] = s.split(':').map(Number);
  v = isNaN(h) ? '' : fmtr(HMF).format(new Date(2000, 0, 1, h, m || 0));
  if (HM.size < 2000) HM.set(s, v);
  return v;
};
export const newId = () => crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
export const addM = (d, n) => {
  const t = new Date(d.getFullYear(), d.getMonth() + n, 1);
  t.setDate(Math.min(d.getDate(), new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate()));
  return t;
};
export const weekOf = d => { const a = addD(d, -d.getDay()); return [a, addD(a, 6)]; };
export const T = { today: mid(new Date()) };

// Repeats
export const repeats = t => !!t.due && (t.repeat || 'never') !== 'never';
// Picked dates (repeat 'dates'): t.dates = ['YYYY-MM-DD' | 'YYYY-MM-DD~YYYY-MM-DD'].
// A span (a~b) is ONE multi-day occurrence: it shows on every day it covers but is checked off once, under its first day.
const YMD = /^\d{4}-\d{2}-\d{2}$/;
export const spanList = t => (Array.isArray(t?.dates) ? t.dates : [])
  .map(x => { const [f, e] = String(x).split('~'); return YMD.test(f) ? { f, e: YMD.test(e || '') && e > f ? e : f } : null; })
  .filter(Boolean).sort((x, y) => (x.f < y.f ? -1 : x.f > y.f ? 1 : 0));
export const spanAt = (t, d) => { if (t?.repeat !== 'dates') return null; const k = ymd(d); return spanList(t).find(s => s.f <= k && k <= s.e) || null; };
export const spanStr = s => (s.e > s.f ? s.f + '~' + s.e : s.f);
export const spanText = s => {
  const f = parse(s.f), e = parse(s.e);
  if (s.e <= s.f) return fmt(f, SHORT);
  return fmt(f, SHORT) + ' – ' + (f.getMonth() === e.getMonth() && f.getFullYear() === e.getFullYear() ? e.getDate() : fmt(e, SHORT));
};
// The day an occurrence is checked off under (a span's first day)
export const occKey = (t, d) => spanAt(t, d)?.f || ymd(d);
// One picked date or one multi-day span: it moves to other days like a one-off task
export const oneSpan = t => t?.repeat === 'dates' && spanList(t).length === 1;
// Repeating tasks keep their days when dragged
export const fixedDays = t => repeats(t) && !oneSpan(t);
// Fields that move a task so it starts on `due` (picked dates move together and keep their gaps)
export function shiftDue(t, due) {
  if (t?.repeat !== 'dates' || !t.due || !YMD.test(due || '')) return { due };
  const n = diff(parse(due), parse(t.due)), mv = k => ymd(addD(parse(k), n));
  const sp = spanList(t).map(s => ({ f: mv(s.f), e: mv(s.e) }));
  return { due, dates: sp.map(spanStr), until: sp.reduce((m, s) => (s.e > m ? s.e : m), '') };
}
export function occs(t, a, b, max = 400) {
  if (!t.due) return [];
  const s = parse(t.due), r = t.repeat || 'never', out = [];
  if (t.until && r !== 'never') { const u = parse(t.until); if (u < b) b = u; }
  if (b < a) return out;
  if (r === 'never') return s >= a && s <= b ? [s] : [];
  if (r === 'dates') {
    for (const sp of spanList(t)) {
      const f = parse(sp.f), e = parse(sp.e); if (e < a || f > b) continue;
      for (let d = f < a ? a : f; d <= e && d <= b && out.length < max; d = addD(d, 1)) out.push(d);
    }
    return out;
  }
  if (r === 'days') {
    const set = new Set(Array.isArray(t.days) && t.days.length ? t.days : [s.getDay()]);
    for (let d = a > s ? a : s; d <= b && out.length < max; d = addD(d, 1)) if (set.has(d.getDay())) out.push(d);
    return out;
  }
  if (r === 'monthly' || r === 'yearly') {
    const step = r === 'monthly' ? 1 : 12;
    let k = Math.max(0, Math.floor(((a.getFullYear() - s.getFullYear()) * 12 + a.getMonth() - s.getMonth()) / step));
    for (let d; (d = addM(s, k * step)) <= b && out.length < max; k++) if (d >= a) out.push(d);
    return out;
  }
  const step = r === 'daily' ? 1 : r === 'weekly' ? 7 : Math.max(1, +t.every || 1);
  for (let k = Math.max(0, Math.ceil(diff(a, s) / step)), d; (d = addD(s, k * step)) <= b && out.length < max; k++) out.push(d);
  return out;
}

// Done state
export const doneAt = (t, d) => {
  if (t.done) return true;
  if (!d || !repeats(t)) return false;
  const k = occKey(t, d);
  return (t.doneOn || []).includes(k) || (!!t.doneFrom && k >= t.doneFrom);
};
// The occurrence a card stands for inside [a, b]: first undone one from today, else the last one
export function pick(t, a, b) {
  if (!t.due) return { d: null, done: !!t.done };
  if (!repeats(t)) return { d: parse(t.due), done: !!t.done };
  const os = occs(t, a, b), pend = os.filter(d => !doneAt(t, d));
  if (!pend.length) return { d: os[os.length - 1] || parse(t.due), done: true };
  return { d: pend.find(d => d >= T.today) || pend[pend.length - 1], done: false };
}

// Priority: 1 High, 2 Incoming, 3 None
export function prio(t, d) {
  const n = d ? diff(d, T.today) : null, m = PRI[t.priority];
  if (m) return t.escalate && m > 1 && n !== null && n <= 1 ? 1 : m;
  return n === null ? 3 : n <= 1 ? 1 : n <= 3 ? 2 : 3;
}

// Types & colors
export const tone = t => (t.event && (EVENTS[t.event] || t.event === 'custom') ? 'ev-' + t.event : t.type === 'Exam' ? 'exam' : '');
export const evColor = t => (HEX.test(t.eventColor) ? t.eventColor : EVC[0]);
export const label = t => (t.event === 'custom' ? t.eventName || t.type || 'Custom' : EVENTS[t.event] || t.type);
export const catOf = t => (t.event ? 'ev:' + (t.event === 'custom' ? 'c:' + low(t.eventName) : t.event) : 'ty:' + low(t.type));
export const BASE_CATS = [...TYPES.map(x => ['ty:' + low(x), x]), ['ev:birthday', 'Birthday'], ['ev:holiday', 'Holiday']];
export const catsFrom = list => { const m = new Map(BASE_CATS); list.forEach(t => m.has(catOf(t)) || m.set(catOf(t), label(t))); return [...m]; };
export const dueText = (d, n) => (!d ? 'No due date' : n < 0 ? 'Overdue' : n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : 'Due ' + fmt(d, SHORT));

// Avatars
const initials = n => (String(n || '?').trim()[0] || '?').toUpperCase();
export const av = (p, cls = '') => `<span class="av ${cls}" style="--avc:${HEX.test(p?.color) ? p.color : '#7886AE'}">${IMG.test(p?.photo || '') ? `<img src="${p.photo}" alt="">` : esc(initials(p?.name))}</span>`;
const DECO = {
  away: '<i class="fly zz"><b>z</b><b>z</b><b>z</b></i>',
  busy: '<i class="eyes"><b></b><b></b></i>',
  vacation: '<i class="wave"><svg viewBox="0 0 120 24" preserveAspectRatio="none"><path d="M0 12Q7.5 4 15 12T30 12T45 12T60 12T75 12T90 12T105 12T120 12V24H0Z"/></svg></i>',
  studying: '<i class="book"><b></b><b></b><b></b></i>',
  lockedin: '<i class="fire"><b></b><b></b></i>',
  workout: '<i class="lift"><b></b></i>',
  inclass: '<i class="pencil"><b></b></i>',
  gaming: '<i class="emo wig">🎮</i>',
  music: '<i class="fly notes"><b>♪</b><b>♫</b><b>♪</b></i>',
  commute: '<i class="road"><b>🚌</b></i>',
  sick: '<i class="emo bob">🤒</i>',
  dnd: '<i class="dnd"></i>',
  sleeping: '<i class="moon"><b></b><em>✦</em><em>✦</em></i>',
};
const custom = p => p?.status === 'custom' && (p.statusEmoji || p.statusText);
export const stText = p => (custom(p) ? `${p.statusEmoji || ''} ${p.statusText || ''}`.trim() : STATUS[p?.status] && p.status !== 'custom' ? `${STEMO[p.status]} ${STATUS[p.status]}` : '');
export const avS = (p, cls = '') => {
  const s = STATUS[p?.status] && (p.status !== 'custom' || custom(p)) ? p.status : '';
  const deco = s === 'custom' ? (p.statusEmoji ? `<i class="emo bnc">${esc(p.statusEmoji)}</i>` : '') : DECO[s] || '';
  return `<span class="avw ${cls}${s ? ' st-' + s : ''}"${s ? ` title="${esc(stText(p))}"` : ''}>${av(p, cls)}${deco}</span>`;
};

// Birthdays
export function bdayIn(md) { // 'MM-DD' → days until next birthday
  if (!/^\d{2}-\d{2}$/.test(md || '')) return null;
  const [m, d] = md.split('-').map(Number), y = T.today.getFullYear();
  let n = new Date(y, m - 1, d); if (n < T.today) n = new Date(y + 1, m - 1, d);
  return diff(n, T.today);
}

// Set tasks: each member has their own done state in mdone[uid]
export function asMine(t, uid) {
  if (!t.mdone) return t; // older Set tasks: one shared done state
  const m = t.mdone[uid] || {};
  return { ...t, done: !!m.done, doneOn: m.doneOn || [], doneFrom: m.doneFrom || '', doneTs: m.doneTs || 0, archived: !!m.archived };
}
export const doneState = t => ({ done: !!t.done, doneOn: t.doneOn || [], doneFrom: t.doneFrom || '', doneTs: t.doneTs || 0, archived: !!t.archived });

// Links: keep http(s) only
export const safeUrl = u => { try { const x = new URL(String(u).trim()); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };
export const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

// Durations (minutes). A task stores its length as dur; the add/edit window shows it as an end time.
// dur can run past midnight (a 10 PM task with dur 180 ends 1 AM the next day); it stays under a full day.
// 90 → "1.5 h"; lengths that aren't whole or half hours read as "1 h 15 min"
const hmOf = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const minOf = hm => +String(hm).slice(0, 2) * 60 + +String(hm).slice(3, 5);
// "14:30" for a task at 13:00 that takes 90 min (wraps past midnight)
export const endTime = (time, dur) => hmOf((minOf(time) + (+dur || 0)) % 1440);
// Minutes from start to end; an end at or before the start means the next day
export const durFrom = (time, end) => { const d = minOf(end) - minOf(time); return d > 0 ? d : d + 1440; };
// "9:00 AM – 10:30 AM", "10:00 PM – 1:00 AM (next day)", or just "9:00 AM" with no length
export const timeSpan = t => !/^\d{2}:\d{2}$/.test(t?.time || '') ? '' : +t.dur > 0
  ? `${fmtTime(t.time)} – ${fmtTime(endTime(t.time, t.dur))}${minOf(t.time) + +t.dur > 1440 ? ' (next day)' : ''}` : fmtTime(t.time);

// Ids that sort newest-first (Firestore orders by id)
export const descId = () => String(1e13 - Date.now()).padStart(13, '0') + Math.random().toString(36).slice(2, 6);
export const ago = ts => {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + 'm ago' : s < 86400 ? Math.floor(s / 3600) + 'h ago' : Math.floor(s / 86400) + 'd ago';
};

// Tasks that can be checked off. Birthdays and holidays can't, unless the user turns it on.
export const markable = t => (typeof t?.markable === 'boolean' ? t.markable : !(t?.event === 'birthday' || t?.event === 'holiday'));

// Private day counters for friends: { kind: 'friends' | 'lovers' | 'custom', since: 'YYYY-MM-DD', label, emoji }
export const CTR = { friends: ['🤝', 'as friends'], lovers: ['💞', 'as lovers'] };
export function ctrInfo(c, today = T.today) {
  if (!c?.kind || !/^\d{4}-\d{2}-\d{2}$/.test(c.since || '')) return null;
  if (c.kind === 'countdown') { // counting down to a date (stored in "since"); n < 0 before it, like a counter that hasn't started
    const a = parse(c.since), left = diff(a, today), emo = c.emoji || '⏳', lbl = c.label || 'the big day', d = k => `${k} day${k === 1 ? '' : 's'}`;
    let y = 0, rem = left; if (left >= 365) { y = a.getFullYear() - today.getFullYear(); if (new Date(today.getFullYear() + y, today.getMonth(), today.getDate()) > a) y--; rem = diff(a, new Date(today.getFullYear() + y, today.getMonth(), today.getDate())); }
    const count = left > 0 ? (y ? `${y} year${y > 1 ? 's' : ''}${rem ? ', ' + d(rem) : ''}` : d(left)) : left === 0 ? 'Today!' : `${d(-left)} ago`;
    return { cd: true, left, n: -left, y, rem, emo, lbl, anniv: false, milestone: left === 0, count, next: '',
      text: left > 0 ? `${emo} ${count} until ${lbl}` : left === 0 ? `${emo} ${lbl} is today!` : `${emo} ${lbl} was ${count}` };
  }
  const a = parse(c.since), n = diff(today, a);
  const [emo, lbl] = c.kind === 'custom' ? [c.emoji || '⭐', c.label || 'together'] : CTR[c.kind] || ['⭐', ''];
  let y = today.getFullYear() - a.getFullYear(), ann = new Date(a.getFullYear() + y, a.getMonth(), a.getDate());
  if (ann > today) { y--; ann = new Date(a.getFullYear() + y, a.getMonth(), a.getDate()); }
  const rem = diff(today, ann), d = k => `${k} day${k === 1 ? '' : 's'}`;
  const count = n < 0 ? `starts in ${d(-n)}` : y >= 1 ? `${y} year${y > 1 ? 's' : ''}${rem ? ', ' + d(rem) : ''}` : d(n);
  const anniv = n > 0 && y >= 1 && rem === 0;
  const milestone = n > 0 && ([100, 200, 500].includes(n) || n % 1000 === 0 || anniv);
  // Next milestone: 100 / 200 / 500 / every 1000 days, or the next yearly anniversary
  let next = '';
  if (n >= 0) {
    const fixed = [100, 200, 500].find(m => m > n) || (Math.floor(n / 1000) + 1) * 1000;
    const nextAnn = diff(new Date(a.getFullYear() + y + 1, a.getMonth(), a.getDate()), today);
    next = fixed - n <= nextAnn ? `${fixed} days in ${d(fixed - n)}` : `${y + 1}-year anniversary in ${d(nextAnn)}`;
  }
  return { n, y, rem, emo, lbl, anniv, milestone, count, next, text: n < 0 ? `${emo} ${count}` : `${emo} ${count} ${lbl}` };
}

// Counter display styles and monthsaries
export const monthsBetween = (a, b) => { let m = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth(); if (m > 0 && addM(a, m) > b) m--; return Math.max(0, m); };
export const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const pl = (k, w) => `${k.toLocaleString('en-US')} ${w}${k === 1 ? '' : 's'}`;
const p2 = n => String(n).padStart(2, '0');
// style: 'auto' (years + days), 'days', 'ymd', 'weeks', 'live' (ticks every second)
export function ctrCount(c, style = 'auto', now = new Date()) {
  const today = mid(now), i = ctrInfo(c, today); if (!i) return '';
  if (i.cd) { // countdown: same styles, counting the time left
    const a = parse(c.since), n = i.left;
    if (n <= 0 || style === 'auto' || !style) return i.count;
    if (style === 'days') return pl(n, 'day');
    if (style === 'weeks') { const w = Math.floor(n / 7), r = n % 7; return w ? pl(w, 'week') + (r ? ', ' + pl(r, 'day') : '') : pl(r, 'day'); }
    if (style === 'ymd') { const m = monthsBetween(today, a), y = Math.floor(m / 12), mo = m % 12, r = diff(a, addM(today, m)); return [y && pl(y, 'year'), mo && pl(mo, 'month'), (r || (!y && !mo)) && pl(r, 'day')].filter(Boolean).join(', '); }
    if (style === 'live') { const s = Math.max(0, Math.floor((a - now) / 1000)); return `${Math.floor(s / 86400).toLocaleString('en-US')}d ${p2(Math.floor(s / 3600) % 24)}h ${p2(Math.floor(s / 60) % 60)}m ${p2(s % 60)}s`; }
    return i.count;
  }
  if (i.n < 0 || style === 'auto' || !style) return i.count;
  const a = parse(c.since), n = i.n;
  if (style === 'days') return pl(n, 'day');
  if (style === 'weeks') { const w = Math.floor(n / 7), r = n % 7; return w ? pl(w, 'week') + (r ? ', ' + pl(r, 'day') : '') : pl(r, 'day'); }
  if (style === 'ymd') {
    const m = monthsBetween(a, today), y = Math.floor(m / 12), mo = m % 12, r = diff(today, addM(a, m));
    return [y && pl(y, 'year'), mo && pl(mo, 'month'), (r || (!y && !mo)) && pl(r, 'day')].filter(Boolean).join(', ');
  }
  if (style === 'live') { const s = Math.max(0, Math.floor((now - a) / 1000)); return `${n.toLocaleString('en-US')}d ${p2(Math.floor(s / 3600) % 24)}h ${p2(Math.floor(s / 60) % 60)}m ${p2(s % 60)}s`; }
  return i.count;
}
// Monthly anniversaries: { m: months so far, today: is it one today?, nth, next, inDays }
export function monthsary(c, today = T.today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c?.since || '')) return null;
  const a = parse(c.since); if (today < a) return null;
  const m = monthsBetween(a, today), next = addM(a, m + 1);
  return { m, today: m > 0 && +addM(a, m) === +today, nth: m, next, inDays: diff(next, today) };
}

// In-app confirm card (used instead of the browser's pop-up). Resolves true (yes) or false.
// The yes button is named after the action ("Delete", "Remove"...) and turns red for destructive ones.
// alt: a third answer (resolves 'alt'); the three buttons then stack, the main one on top
export function ask(text, { ok, no = 'Cancel', danger, title = '', alt = '' } = {}) {
  const d = document.getElementById('askDlg'), y = d.querySelector('#askOk'), n = d.querySelector('#askNo'), z = d.querySelector('#askAlt');
  const verb = (String(text).match(/^(Delete|Remove|Block|Leave|End|Reset|Stop|Restore|Make|Ask)\b/) || [])[1];
  const bad = danger ?? /^(Delete|Remove|Block|Leave|End|Reset|Stop)$/.test(verb || '');
  if (d.open) d.close();
  d.querySelector('#askTitle').textContent = title; d.querySelector('#askTitle').hidden = !title;
  d.querySelector('#askText').textContent = text; d.querySelector('#askText').classList.toggle('long', /\n/.test(text)); // a list reads better from the left
  y.textContent = ok || (verb === 'Ask' ? 'Send' : verb === 'Make' ? 'Make new' : verb) || 'OK'; y.classList.toggle('danger', bad); n.textContent = no;
  z.hidden = !alt; z.textContent = alt; y.parentElement.classList.toggle('stack', !!alt);
  return new Promise(res => {
    let done = false;
    const end = v => {
      if (done) return; done = true; y.onclick = n.onclick = z.onclick = d.onclose = null;
      if (!d.open) return res(v);
      d.classList.add('closing'); setTimeout(() => { d.classList.remove('closing'); if (d.open) d.close(); res(v); }, 160);
    };
    y.onclick = () => end(true); n.onclick = () => end(false); z.onclick = () => end('alt'); d.onclose = () => end(false);
    d.showModal(); n.focus();
  });
}

// Course schedule → "📚 In DSA until 9:00 AM" during class, else "📚 Next: DSA · Tue 8:00 AM" (within a week)
const DAYS3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export function classNow(sched, now = new Date()) {
  if (!Array.isArray(sched) || !sched.length) return '';
  const m = s => +String(s).slice(0, 2) * 60 + +String(s).slice(3, 5), cur = now.getHours() * 60 + now.getMinutes(), dow = now.getDay();
  const runs = (c, k) => { const y = ymd(addD(now, k)); return (!c.a || y >= c.a) && (!c.u || y <= c.u); }; // inside its semester
  for (const c of sched) if (runs(c, 0) && c.d?.includes(dow) && m(c.f) <= cur && cur < m(c.t)) return `📚 In ${c.n} until ${fmtTime(c.t)}`;
  let best = null;
  for (let k = 0; k < 7; k++) for (const c of sched) {
    const d = (dow + k) % 7; if (!c.d?.includes(d) || !runs(c, k) || (k === 0 && m(c.f) <= cur)) continue;
    const at = k * 1440 + m(c.f); if (!best || at < best.at) best = { at, c, k, d };
  }
  if (!best) return '';
  return `📚 Next: ${best.c.n} · ${best.k === 0 ? 'today' : best.k === 1 ? 'tomorrow' : DAYS3[best.d]} ${fmtTime(best.c.f)}`;
}
