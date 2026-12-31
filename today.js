// Today: the home page, made of widgets. Up next, today's schedule with the free time in between, what's left to do and more.
// It only shows what other pages hold; ticking a circle marks a task done.
// Your arrangement is synced: prefs.home { on: [{ k, s: small | wide | medium | large, o: { its own settings } }] }
import { store } from './store.js';
import { initGrid, nextSize, SIZES, sizeOf, ZN } from './widgets.js';
import { $, $$, esc, addD, T, ymd, occs, doneAt, markable, repeats, fmt, fmtTime, endTime, label, dueText, diff, parse, prio, tone, weekOf, MONTHS, DOW } from './util.js';

const HM = /^\d{2}:\d{2}$/, DAY0 = 8 * 60, DAY1 = 22 * 60, GAP = 45; // free time counts from 8 AM to 10 PM, in gaps of 45 minutes or more
const min = s => +s.slice(0, 2) * 60 + +s.slice(3, 5);
const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const long = m => (m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`);
const s = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// The widgets, each in four sizes (widgets.js). d: what it does · o: its settings, [name, what it's called, choices or 'tog' (on unless turned off)]
const DAYS = (...n) => n.map(x => [x, x + ' days']);
const W = {
  next: { t: 'Up next', i: '⏭️', d: 'What\'s on now, or what comes next' },
  sched: { t: 'Schedule', i: '🕘', d: 'Your day by the hour', o: [['free', 'Show free time', 'tog'], ['cls', 'Show classes', 'tog']] },
  todo: { t: 'To do', i: '✅', d: 'What\'s left to tick off today', o: [['late', 'Show late tasks', 'tog']] },
  done: { t: 'Done today', i: '🎯', d: 'How much of today is done' },
  money: { t: 'Money due', i: '💸', d: 'Bills and fund payments coming up', o: [['d', 'How far ahead', DAYS(7, 14, 30)]] },
  up: { t: 'Coming up', i: '📆', d: 'What the next days bring', o: [['d', 'How far ahead', DAYS(3, 7, 14)]] },
  month: { t: 'Month', i: '🗓️', d: 'A small calendar; tap a day to open it' },
  focus: { t: 'Focus', i: '⏱️', d: 'Your focus time; tap to start the timer' },
  trip: { t: 'Next trip', i: '🧳', d: 'How long until you leave, and the first plans' },
  fund: { t: 'Funds', i: '🐷', d: 'How far along your savings are' },
  ctr: { t: 'Day counter', i: '💫', d: 'One of your day counters with a friend or partner', o: [['id', 'Which counter', 'ctr']] },
};
const START = [['next', 'small'], ['done', 'small'], ['sched', 'large'], ['todo', 'medium'], ['up', 'medium'], ['money', 'small'], ['focus', 'small']];

// The free time left in a day. busy: [[from, to], …] in minutes; now: the minute it is
export function freeTime(busy, now) {
  const out = []; let at = Math.max(DAY0, now);
  for (const [a, b] of [...busy].sort((x, y) => x[0] - y[0])) { if (a > DAY1) break; if (a - at >= GAP) out.push([at, a]); at = Math.max(at, b); }
  if (DAY1 - at >= GAP) out.push([at, DAY1]);
  return out;
}

// A day with nothing in it: the sun from the app icon coming up over water
const SUN = '<svg class="td-sun" viewBox="0 0 200 104" aria-hidden="true"><defs><clipPath id="tdSea"><path d="M0 0h200v72H0z"/></clipPath></defs>'
  + '<g clip-path="url(#tdSea)"><g class="td-sun-up"><path class="ray" d="M100 14V4M71 22l-5-9M129 22l5-9M50 43l-9-5M150 43l9-5"/><circle cx="100" cy="66" r="38"/></g></g>'
  + '<path class="sea" d="M22 72h156"/><path class="sea a" d="M56 84h88"/><path class="sea b" d="M78 96h44"/></svg>';

const SUNLET = '<svg class="td-sun" viewBox="40 0 120 104" aria-hidden="true"><path class="ray" d="M100 14V4M71 22l-5-9M129 22l5-9M50 43l-9-5M150 43l9-5"/><path class="disc" d="M62 71a38 38 0 0 1 76 0z"/><path class="sea" d="M44 72h112"/><path class="sea a" d="M66 84h68"/><path class="sea b" d="M82 96h36"/></svg>';
const NOTHING = 'Nothing listed for now'; // what an empty day, and an empty widget about today, says

export function initToday(api) {
  const { S, show, close, toast } = api, view = $('#today');
  let last = '', editing = false;
  const now = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  const mine = () => api.pool().filter(o => o.src !== 'fr');
  const on = (list, d) => list.filter(o => occs(o.t, d, d, 1).length).map(o => ({ ...o, d, done: markable(o.t) && doneAt(o.t, d) }));
  const others = () => [...api.folders.classes(), ...api.trips.calItems()];
  const isCls = o => o.src === 'cls' || o.t.eventName === 'Class';

  const key = o => (o.src === 'cls' ? `cls:${o.fd}` : api.keyOf(o));
  function row(o, { time = '', sub = '', cls = '' } = {}) {
    const mk = markable(o.t) && (o.src === 'own' || o.src === 'sh'), k = tone(o.t), name = esc(o.t.name);
    return `<div class="pf-row td-row p${mk && !o.done ? prio(o.t, o.d) : 3}${k ? ' t-' + k : ''}${o.done ? ' done' : ''}${cls}">`
      + (time ? `<span class="td-time">${time}</span>` : '')
      + `<button type="button" class="plain pf-t" data-open="${esc(key(o))}" data-o="${o.d ? ymd(o.d) : ''}"><b>${name}</b>${sub ? `<small>${sub}</small>` : ''}</button>`
      + (mk ? `<button type="button" class="plain td-ck" data-tick="${esc(key(o))}" data-o="${o.d ? ymd(o.d) : ''}" aria-pressed="${!!o.done}" aria-label="${o.done ? 'Mark as not done' : 'Mark as done'}: ${name}"><svg aria-hidden="true"><use href="#i-check"/></svg></button>` : '') + '</div>';
  }
  const place = o => [o.src === 'cls' ? 'Class' : label(o.t), o.t.location || (o.src === 'trp' ? o.t.notes : '')].filter(Boolean).map(esc).join(' · ');

  // ---------- Your arrangement ----------
  function layout() {
    const seen = new Set();
    return (store.prefs.home?.on || START.map(([k, s]) => ({ k, s }))).filter(w => w && Object.hasOwn(W, w.k) && !seen.has(w.k) && seen.add(w.k)).map(w => ({ k: w.k, s: sizeOf(w.s), o: w.o || {} }));
  }
  const save = l => { store.setPrefs({ home: { on: l.map(({ k, s, o }) => ({ k, s, o })) } }); render(); };
  const change = (k, patch) => save(layout().map(w => (w.k === k ? { ...w, ...patch } : w)));
  const undo = (was, msg) => toast(msg, { label: 'Undo', fn: () => { store.setPrefs({ home: was }); render(); } });
  const refocus = (k, sel) => $(`.hw[data-k="${k}"] ${sel}`, view)?.focus({ preventScroll: true });
  function setEdit(v) { editing = v; render(); }
  const grid = initGrid(view, {
    editing: () => editing,
    start: () => { // no redraw while it's held
      editing = true; last = ''; $('.td-home', view).classList.add('editing'); $('#hwEdit').textContent = 'Done';
      $$('.hw-in', view).forEach(e => { e.inert = true; });
    },
    save: (keys, focus) => { // widgets that aren't drawn right now (an empty day shows one card for four) keep their place
      const l = layout(), q = keys.map(k => l.find(w => w.k === k)).filter(Boolean); last = '';
      save(l.map(w => (keys.includes(w.k) ? q.shift() : w))); if (focus) refocus(focus, '.hw-ed');
    },
  });

  // ---------- Today's numbers, once per drawing ----------
  function read() {
    const t = now(), all = mine(), today = on([...all, ...others()], T.today);
    const timed = today.filter(o => HM.test(o.t.time || '')).map(o => { const a = min(o.t.time); return { ...o, a, b: Math.min(1439, a + (+o.t.dur || 30)) }; });
    const whole = today.filter(o => !HM.test(o.t.time || '') && !markable(o.t)); // birthdays, trips: no hour, nothing to tick
    const late = all.filter(o => markable(o.t) && !repeats(o.t) && o.t.due && !o.t.done && parse(o.t.due) < T.today).map(o => ({ ...o, d: parse(o.t.due), done: false })).sort((x, y) => x.d - y.d);
    const todo = today.filter(o => !HM.test(o.t.time || '') && markable(o.t)).sort((x, y) => x.done - y.done || prio(x.t, x.d) - prio(y.t, y.d) || x.t.name.localeCompare(y.t.name));
    const rems = on(api.rems.items(), T.today).filter(o => HM.test(o.t.time || '')).map(o => ({ ...o, a: min(o.t.time), b: min(o.t.time) }));
    const ticks = [...todo, ...timed].filter(o => markable(o.t));
    const ahead = timed.filter(o => !o.done).sort((x, y) => x.a - y.a), cur = ahead.find(o => o.a <= t && t < o.b && (+o.t.dur || 0) > 0), next = ahead.find(o => o.a > t);
    return { t, all, today, timed, whole, late, todo, rems, ticks, cur, next, ahead, left: ticks.filter(o => !o.done).length + late.length,
      none: !timed.length && !rems.length && !whole.length && !todo.length && !late.length, fresh: !all.length && !api.folders.list().length };
  }

  // ---------- Widgets ----------
  const small = (k, n, sub, extra = '') => `<span class="lw-t">${W[k].t}</span><span class="lw-n">${n}</span>${extra}<span class="lw-s">${sub}</span>`;
  const none = x => `<div class="hw-none">${SUNLET}<p>${x}</p></div>`;
  const head = (k, go) => `<button type="button" class="plain hw-h" data-go="${go}"><h3>${W[k].t}</h3><svg class="arw" aria-hidden="true"><use href="#i-arw"/></svg></button>`;
  // Lists (every size but small): as many rows as fit, then "3 more" (fit)
  const list = (k, rows, go, empty) => `${head(k, go)}<div class="hw-rows">${rows.join('') || none(empty)}</div><button type="button" class="plain hw-more" data-go="${go}" hidden></button>`;
  const dial = (p, txt) => `<span class="hw-dial"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="43"/>${p > 0 ? `<circle class="on" cx="50" cy="50" r="43" stroke-dasharray="${(270.2 * Math.min(1, p)).toFixed(1)} 270.2" transform="rotate(-90 50 50)"/>` : ''}</svg><span>${txt}</span></span>`;

  // Each gives { h: what's inside, go or at: where a tap on the whole widget leads (none: only what's inside can be tapped) }
  const DRAW = {
    next({ t, cur, next, ahead }, z) {
      const o = cur || next; if (!o) return { h: z === 'small' ? small('next', '✓', NOTHING) : `<h3>Up next</h3>${none(NOTHING)}`, go: 'day' };
      const top = cur ? `Now · until ${fmtTime(hm(cur.b))}` : `Next · in ${long(next.a - t)}`, at = `data-open="${esc(key(o))}" data-o="${ymd(T.today)}"`, where = o.t.location ? ' · ' + esc(o.t.location) : '';
      if (z === 'small') return { h: `<span class="lw-t">${top}</span><span class="hw-nm">${esc(o.t.name)}</span><span class="lw-s">${fmtTime(o.t.time)}${where}</span>`, at };
      const main = `<small>${top}</small><b>${esc(o.t.name)}</b><span>${fmtTime(o.t.time)}${+o.t.dur > 0 ? ` – ${fmtTime(endTime(o.t.time, o.t.dur))}` : ''}${where}</span>`, then = ahead.filter(x => x !== o && x.a >= t);
      if (z !== 'large') return { h: `${main}${then[0] ? `<span class="hw-then">Then ${esc(then[0].t.name)} at ${fmtTime(then[0].t.time)}</span>` : ''}`, at, cls: ' td-next' };
      return { h: `<button type="button" class="plain td-next" ${at}>${main}</button><div class="hw-rows">${then.map(x => row(x, { time: fmtTime(x.t.time), sub: place(x) })).join('')}</div><button type="button" class="plain hw-more" data-go="day" hidden></button>` };
    },
    sched({ t, timed, whole, rems }, z, o) {
      const tm = o.cls === false ? timed.filter(x => !isCls(x)) : timed, ahead = [...tm, ...rems].filter(x => !x.done && x.b >= t).sort((x, y) => x.a - y.a), big = z === 'large';
      if (z === 'small') return { h: small('sched', ahead.length, ahead.length ? `Next: ${esc(ahead[0].t.name)}, ${fmtTime(ahead[0].t.time)}` : NOTHING), go: 'day' };
      const free = o.free !== false && big && tm.length ? freeTime(timed.map(x => [x.a, x.b]), t).map(([a, b]) => ({ free: 1, a, b })) : [];
      const rows = [...ahead, ...free].sort((x, y) => x.a - y.a || x.b - y.b).map(x => (x.free ? `<p class="td-free"><span class="td-time">${fmtTime(hm(x.a))}</span>Free for ${long(x.b - x.a)}</p>`
        : row(x, big ? { time: fmtTime(x.t.time), sub: [place(x), +x.t.dur > 0 && 'until ' + fmtTime(endTime(x.t.time, x.t.dur))].filter(Boolean).join(' · ') } : { sub: fmtTime(x.t.time) + (x.t.location ? ' · ' + esc(x.t.location) : '') })));
      const chips = whole.length ? `<div class="td-all">${whole.map(x => `<button type="button" class="plain td-chip" data-open="${esc(key(x))}" data-o="${ymd(T.today)}">${x.t.event === 'birthday' ? '🎂 ' : ''}${esc(x.t.name)}</button>`).join('')}</div>` : '';
      return { h: list('sched', chips ? [chips, ...rows] : rows, 'day', NOTHING) };
    },
    todo({ todo, late }, z, o) {
      const lt = o.late === false ? [] : late, open = [...lt, ...todo.filter(x => !x.done)];
      if (z === 'small') return { h: small('todo', open.length, open.length ? esc(open[0].t.name) : todo.length ? 'All done 🎉' : NOTHING), go: 'day' };
      const rows = [...lt.map(x => row(x, { sub: `<em class="td-late">${s(diff(T.today, x.d), 'day')} late</em>${z === 'large' ? ' · ' + esc(label(x.t)) : ''}` })), ...todo.map(x => row(x, { sub: esc(label(x.t)) }))];
      return { h: list('todo', rows, 'day', NOTHING) };
    },
    done({ ticks }, z) {
      const n = ticks.length, d = ticks.filter(o => o.done).length, say = !n ? NOTHING : d === n ? 'All done 🎉' : `${n - d} to go`;
      if (z === 'small') return { h: small('done', `${d}<i> of ${n}</i>`, say, `<span class="fin-bar" aria-hidden="true"><i style="width:${n ? (d / n * 100).toFixed(0) : 0}%"></i></span>`), go: 'day' };
      const ring = dial(n ? d / n : 0, `<b>${d}</b><small>of ${n}</small>`), rest = ticks.filter(o => !o.done).slice(0, z === 'wide' ? 2 : 4);
      return { h: z === 'medium' ? `<h3>Done today</h3>${ring}<span class="lw-s">${say}</span>` : `<h3>Done today</h3><span class="hw-split">${ring}<span class="lw-rows"><span><b>${say}</b></span>${rest.map(o => `<span><i aria-hidden="true">○</i><span class="hw-1">${esc(o.t.name)}</span></span>`).join('')}</span></span>`, go: 'day', cls: ' hw-done' };
    },
    money(_, z, o) {
      const d = +o.d || 7, end = ymd(addD(T.today, d)), l = api.fin.dues().filter(x => x.t.due >= ymd(T.today) && x.t.due <= end && !/paid ✓|fully paid/.test(x.t.notes)).sort((x, y) => x.t.due.localeCompare(y.t.due));
      const when = x => dueText(parse(x.t.due), diff(parse(x.t.due), T.today));
      if (z === 'small') return { h: small('money', l.length, l.length ? `${esc(l[0].t.name)} · ${when(l[0])}` : `Nothing in the next ${d} days`), go: 'finance' };
      return { h: list('money', l.map(x => `<button type="button" class="plain pf-row td-row" data-fin="${esc((x.t.id.startsWith('bill-') ? 'b:' : '') + x.fd)}"><span class="pf-t"><b>${esc(x.t.name)}</b><small>${when(x)}${z === 'large' ? ' · ' + esc(x.t.notes) : ''}</small></span></button>`), 'finance', `Nothing due in the next ${d} days.`) };
    },
    up({ all, today }, z, o) { // without classes and other daily things
      const d = +o.d || 3, src = [...all.filter(x => x.t.repeat !== 'daily' && x.t.eventName !== 'Class'), ...api.trips.calItems()], seen = new Set(today.map(key)), l = [];
      for (let n = 1; n <= d; n++) for (const x of on(src, addD(T.today, n))) { const k = key(x); if (!x.done && !seen.has(k)) { seen.add(k); l.push({ ...x, n }); } }
      const day = x => (x.n === 1 ? 'Tomorrow' : x.n < 7 ? fmt(x.d, { weekday: 'long' }) : fmt(x.d, { month: 'short', day: 'numeric' }));
      if (z === 'small') return { h: small('up', l.length, l.length ? `${esc(l[0].t.name)} · ${day(l[0])}` : `Nothing in the next ${d} days`), go: 'tasks' };
      return { h: list('up', l.map(x => row(x, { sub: `${day(x)}${HM.test(x.t.time || '') ? ', ' + fmtTime(x.t.time) : ''}${z === 'large' ? ' · ' + esc(label(x.t)) : ''}` })), 'tasks', `Nothing in the next ${d} days.`) };
    },
    month({ all }, z) {
      const y = T.today.getFullYear(), m = T.today.getMonth(), a = new Date(y, m, 1), b = new Date(y, m + 1, 0), n = {}, tk = ymd(T.today), big = z === 'large';
      for (const o of [...all.filter(x => !x.t.done), ...others()]) for (const d of occs(o.t, a, b, 40)) n[ymd(d)] = (n[ymd(d)] || 0) + 1;
      if (z === 'small') return { h: `<span class="lw-t">${fmt(T.today, { weekday: 'long' })}</span><span class="lw-n hw-dt">${T.today.getDate()}</span><span class="lw-s">${MONTHS[m]} · ${n[tk] ? s(n[tk], 'item') : 'nothing'} today</span>`, go: 'calendar' };
      if (z === 'wide') {
        const wk = Array.from({ length: 7 }, (_, i) => addD(weekOf(T.today)[0], i)), src = [...all.filter(x => !x.t.done), ...others()];
        return { h: head('month', 'calendar').replace('>Month<', `>${MONTHS[m]}<`) + `<div class="hw-wk">${wk.map(d => { const k = ymd(d), c = src.reduce((a, x) => a + occs(x.t, d, d, 1).length, 0);
          return `<button type="button" class="plain${k === tk ? ' now' : ''}${c ? ' has' : ''}" data-day="${k}"${k === tk ? ' aria-current="date"' : ''} aria-label="${fmt(d, { weekday: 'long', month: 'long', day: 'numeric' })}, ${c ? s(c, 'item') : 'nothing'}"><small>${DOW[d.getDay()]}</small>${d.getDate()}</button>`; }).join('')}</div>` };
      }
      const cells = Array.from({ length: b.getDate() }, (_, i) => { const d = new Date(y, m, i + 1), k = ymd(d), now = k === tk, c = `${now ? ' now' : ''}${n[k] ? ' has' : ''}`;
        return big ? `<button type="button" class="plain${c}" data-day="${k}"${now ? ' aria-current="date"' : ''} aria-label="${fmt(d, { month: 'long', day: 'numeric' })}, ${n[k] ? s(n[k], 'item') : 'nothing'}">${i + 1}</button>` : `<span class="${c}">${i + 1}</span>`; }).join('');
      const grid = `<${big ? 'div' : 'span'} class="hw-mo"${big ? '' : ' aria-hidden="true"'}>${DOW.map(d => `<i aria-hidden="true">${big ? d : d[0]}</i>`).join('')}${'<span></span>'.repeat(a.getDay())}${cells}</${big ? 'div' : 'span'}>`;
      return big ? { h: head('month', 'calendar').replace('>Month<', `>${MONTHS[m]}<`) + grid } : { h: `<h3>${MONTHS[m]}</h3>${grid}`, go: 'calendar' };
    },
    focus(_, z) {
      const f = store.prefs.focus || {}, days = Array.from({ length: 7 }, (_, i) => { const d = addD(T.today, i - 6); return [d, Math.round(f[ymd(d)] || 0)]; }), n = days[6][1], wk = days.reduce((a, [, x]) => a + x, 0), top = Math.max(...days.map(x => x[1]), 1);
      const sub = wk ? `${long(wk)} in 7 days` : 'Tap to start the timer', num = `<span class="lw-n">${n}<i> min today</i></span>`;
      return { h: z === 'small' ? small('focus', `${n}<i> min today</i>`, sub) : `<h3>Focus</h3><span class="hw-tx">${num}<span class="lw-s">${sub}</span></span><span class="hw-bars" aria-hidden="true">${days.map(([d, x]) => `<i><b style="height:${Math.max(5, x / top * 100).toFixed(0)}%"></b>${fmt(d, { weekday: 'narrow' })}</i>`).join('')}</span>`, go: 'timer', cls: ' hw-two' };
    },
    trip(_, z) {
      const t = api.trips.next();
      if (!t) return { h: z === 'small' ? small('trip', '🧳', 'No trip yet. Tap to plan one') : `<h3>Next trip</h3>${none('No trip coming up. Tap to plan one.')}`, go: 'plans' };
      const at = `data-trip="${esc(t.id)}"`, nm = `<span class="hw-nm">${esc(t.name)}</span>`;
      if (z === 'small') return { h: `<span class="lw-t">Next trip</span>${nm}<span class="lw-s">${esc(t.when)}</span>`, at };
      return { h: `<h3>🧳 Next trip</h3><span class="hw-tx">${nm}<span class="lw-s">${esc(t.when)}</span><span class="lw-s">${esc([t.span, z === 'large' && t.dest].filter(Boolean).join(' · '))}</span></span>${t.plans.length ? `<span class="lw-rows">${t.plans.map(p => `<span><i aria-hidden="true">${p.i}</i><b>${esc(p.name)}</b>${z === 'large' ? `<small>${esc(p.sub)}</small>` : ''}</span>`).join('')}</span>` : ''}`, at, cls: ' hw-two' };
    },
    fund(_, z) {
      const l = api.fin.glance();
      if (!l.length) return { h: z === 'small' ? small('fund', '🐷', 'No funds yet') : `<h3>Funds</h3>${none('No funds yet. Start one in Finance.')}`, go: 'finance' };
      return z === 'small' ? { h: small('fund', `${l[0].pct}<i>%</i>`, `${esc(l[0].name)} · ${esc(l[0].sub)}`, `<span class="fin-bar" aria-hidden="true"><i style="width:${Math.min(100, l[0].pct)}%"></i></span>`), at: `data-fin="${esc(l[0].id)}"` }
        : { h: list('fund', l.map(f => `<button type="button" class="plain fin-wr" data-fin="${esc(f.id)}">${f.ring}<span><b>${esc(f.name)}</b><small>${esc(f.sub)}</small></span></button>`), 'finance') };
    },
    ctr(_, z, o) {
      const l = api.counters.all(), c = l.find(x => x.id === o.id) || l[0];
      return c ? { h: api.counters.cardHTML(c, 'span'), at: `data-cop="${esc(c.id)}"`, cx: 1 } : { h: z === 'small' ? small('ctr', '💫', 'Add one on the Friends page') : `<h3>Day counter</h3>${none('Add a day counter on the Friends page and it shows here.')}`, go: 'friends' };
    },
  };

  function tile({ k, s: z, o }, D) {
    const x = DRAW[k](D, z, o), tap = x.at || (x.go && `data-go="${x.go}"`), cls = `hw-in${x.cls || ''}${x.cx ? ' lw-in' : ''}`, off = editing ? ' inert' : '';
    return `<section class="fin-card lw hw ${z}${x.cx ? ' cx' : ''}" data-k="${k}">${tap ? `<button type="button" class="plain ${cls}" ${tap}${off}>${x.h}</button>` : `<div class="${cls}"${off}>${x.h}</div>`}`
      + `<button type="button" class="plain hw-ed" data-wed="${k}" aria-label="Edit ${W[k].t}. Arrow keys move it"></button>`
      + `<button type="button" class="plain lw-tool rm" data-wrm="${k}" aria-label="Remove ${W[k].t}"><i aria-hidden="true">−</i></button>`
      + `<button type="button" class="plain lw-tool rs" data-wrs="${k}" aria-label="Change the size of ${W[k].t}, now ${z}"><i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></i></button></section>`;
  }

  // Lists show as many whole rows as fit; the button under them says how many more there are
  function fit() {
    for (const r of $$('.hw-rows', view)) {
      const m = r.nextElementSibling, rows = [...r.children]; if (!m) continue;
      rows.forEach(x => { x.hidden = false; }); m.hidden = true;
      if (r.scrollHeight <= r.clientHeight + 1 || rows[0]?.matches('.hw-none')) continue; // the empty message always shows
      m.hidden = false; let n = 0;
      while (rows.length > n && r.scrollHeight > r.clientHeight + 1) rows[rows.length - ++n].hidden = true;
      m.textContent = `${n} more`;
    }
  }
  const ro = new ResizeObserver(() => fit());

  function render() {
    if (view.hidden) { editing = false; return; }
    if (grid.busy()) return; // a widget is in the air; dropping it draws the page again
    const D = read(), l = layout(), classes = D.timed.filter(isCls).length;
    // Nothing at all today: one card instead of four empty ones. A brand-new account sees only that card.
    const FOLD = ['next', 'sched', 'todo', 'done'], free = !editing && D.none && ((D.fresh && !store.prefs.home) || l.some(w => FOLD.includes(w.k)));
    const acts = `<div><button type="button" class="btn sm ok" data-new="add">＋ Add something</button>${D.fresh ? '<button type="button" class="btn sm" data-new="load">Add my study load</button>' : ''}</div>`;
    const start = 'Add a task like “math quiz fri 3pm”, or put your whole semester in with one picture.';
    const tiles = l.filter(w => !free || !(FOLD.includes(w.k) || (D.fresh && !store.prefs.home))).map(w => tile(w, D)).join('');
    const html = `<div class="lw-home td-home${editing ? ' editing' : ''}"><header class="fin-card td-top"><div><h2 class="pf-name">Today</h2><p class="pf-sub">${[D.left ? `${D.left} to do` : 'Nothing to do', classes && `${classes} class${classes === 1 ? '' : 'es'}`].filter(Boolean).join(' · ')}</p></div><button type="button" class="btn sm" id="hwEdit" aria-pressed="${editing}">${editing ? 'Done' : 'Edit'}</button></header>`
      + '<p class="hint lw-tip">Hold and drag to move. Tap a widget to change it, − removes it. The corner changes its size.</p>'
      + (free ? `<section class="fin-card td-new td-empty">${SUN}<h3>${D.fresh ? 'Start with one thing' : NOTHING}</h3><p>${D.fresh ? start : 'No classes, tasks or reminders today. Add something and it shows up here.'}</p>${acts}</section>`
        : D.fresh && !editing ? `<div class="fin-card td-new"><h3>Start with one thing</h3><p>${start}</p>${acts}</div>` : '')
      + (tiles ? `<div class="lw-grid">${tiles}</div>` : l.length ? '' : `<p class="td-none td-bare">No widgets here. ${editing ? 'Add one below.' : 'Tap Edit, then Add widget.'}</p>`) + '<button type="button" class="lv-newcard lw-add" id="hwAdd">＋ Add widget</button></div>';
    const same = html.replace(/(data-live[^>]*>)[^<]*/g, '$1'); // a live clock ticks by itself
    if (same === last && view.firstChild) return;
    last = same; const a = document.activeElement, inside = view.contains(a), back = inside && ['tick', 'open', 'wed', 'wrs', 'go'].map(k => a.dataset[k] && `[data-${k}="${CSS.escape(a.dataset[k])}"]`).find(Boolean), id = inside && a.id;
    view.innerHTML = html; fit(); ro.disconnect(); $$('.hw-rows', view).forEach(e => ro.observe(e));
    const to = back ? $(back, view) : id ? document.getElementById(id) : null; to?.focus({ preventScroll: true });
  }

  // ---------- Add widget, and one widget's settings ----------
  const lib = $('#hwDlg'), ed = $('#hwEd'); let edK = '';
  function drawLib() {
    const l = layout(), miss = Object.keys(W).filter(k => !l.some(w => w.k === k));
    $('#hwList').innerHTML = miss.map(k => `<li><span aria-hidden="true">${W[k].i}</span><div><b>${W[k].t}</b><small>${W[k].d}</small></div><button type="button" class="btn sm" data-wadd="${k}" aria-label="Add ${W[k].t}">Add</button></li>`).join('');
    $('#hwNone').hidden = !!miss.length; $('#hwReset').hidden = !store.prefs.home;
  }
  lib.addEventListener('click', e => {
    const a = e.target.closest('[data-wadd]');
    if (a) { const k = a.dataset.wadd; save([...layout(), { k, s: START.find(([x]) => x === k)?.[1] || (k === 'month' ? 'large' : 'medium'), o: {} }]); drawLib(); ($('[data-wadd]', lib) || $('[data-close]', lib)).focus(); return; }
    if (e.target.closest('#hwReset')) { const was = store.prefs.home; store.setPrefs({ home: null }); render(); close(lib); undo(was, 'Back to how it started'); }
  });
  const seg = (name, lbl, list, now) => `<div class="hw-f"><span class="lbl" id="hwL-${name}">${lbl}</span><div class="seg" role="group" aria-labelledby="hwL-${name}">${list.map(([v, t]) => `<button type="button" data-set="${name}" data-v="${v}" aria-pressed="${String(v) === String(now)}">${t}</button>`).join('')}</div></div>`;
  function drawEd() {
    const w = layout().find(x => x.k === edK); if (!w) return close(ed);
    const d = W[edK], l = edK === 'ctr' ? api.counters.all() : [];
    $('#hwEdT').textContent = d.t; $('#hwEdD').textContent = d.d + '.';
    $('#hwEdB').innerHTML = seg('size', 'Size', SIZES.map(z => [z, ZN[z]]), w.s)
      + (d.o || []).map(([n, t, c]) => (c === 'tog' ? `<button type="button" class="w-row tog" role="switch" data-tog="${n}" aria-checked="${w.o[n] !== false}"><span class="w-t"><b>${t}</b></span><i aria-hidden="true"></i></button>`
        : c === 'ctr' ? (l.length ? `<label class="hw-f"><span class="lbl">${t}</span><select class="f thsel" id="hwCtr">${l.map(x => `<option value="${esc(x.id)}"${x.id === w.o.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>` : '<p class="hint">Add a day counter on the Friends page first.</p>')
        : seg(n, t, c, w.o[n] || c[0][0]))).join('');
  }
  const setO = (k, v) => { change(edK, { o: { ...layout().find(w => w.k === edK).o, [k]: v } }); drawEd(); };
  ed.addEventListener('click', e => {
    const b = e.target.closest('[data-set]'), t = e.target.closest('[data-tog]');
    if (b) { const { set, v } = b.dataset; if (set === 'size') { change(edK, { s: v }); drawEd(); } else setO(set, +v); $(`[data-set="${set}"][data-v="${v}"]`, ed)?.focus(); }
    else if (t) { const n = t.dataset.tog; setO(n, t.getAttribute('aria-checked') !== 'true'); $(`[data-tog="${n}"]`, ed)?.focus(); }
    else if (e.target.closest('#hwRm')) { close(ed); remove(edK); }
  });
  ed.addEventListener('change', e => { if (e.target.id === 'hwCtr') setO('id', e.target.value); });
  function remove(k) {
    const was = store.prefs.home || null, l = layout(), i = l.findIndex(w => w.k === k), next = l[i + 1] || l[i - 1];
    save(l.filter(w => w.k !== k)); if (next) refocus(next.k, '.hw-ed'); else $('#hwAdd')?.focus();
    undo(was, `${W[k].t} removed`);
  }

  const find = k => mine().find(o => api.keyOf(o) === k);
  view.addEventListener('keydown', e => { if (e.key === 'Escape' && editing && !$('dialog[open]')) { setEdit(false); $('#hwEdit')?.focus(); } });
  view.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (b.id === 'hwEdit') return setEdit(!editing);
    if (b.id === 'hwAdd') { drawLib(); return show(lib); }
    if (d.wrm) return remove(d.wrm);
    if (d.wrs) { const w = layout().find(x => x.k === d.wrs); navigator.vibrate?.(8); return change(d.wrs, { s: nextSize(w.s) }); }
    if (d.wed) { edK = d.wed; drawEd(); return show(ed); }
    if (editing && b.closest('.hw')) return;
    if (d.tick) { const o = find(d.tick); if (o) { navigator.vibrate?.(10); api.setDone(o, d.o, b.getAttribute('aria-pressed') !== 'true'); } } // a repeating task: just this day
    else if (d.fin) { api.setSec('finance'); api.fin.openId(d.fin); }
    else if (d.new === 'add') api.openAdd();
    else if (d.new === 'load') api.studyLoad.open();
    else if (d.day) api.goDay(parse(d.day));
    else if (d.trip) { api.trips.openId(d.trip); api.setSec('plans'); }
    else if (d.cop) api.counters.open(d.cop);
    else if (d.go === 'day') api.goDay(T.today);
    else if (d.go) api.goPage(d.go);
    else if (d.open) {
      const [src, id] = d.open.split(':');
      if (src === 'cls') { api.setSec('portfolio'); api.folders.openId(id); }
      else if (src === 'rem') api.rems.open();
      else if (src === 'trp') { api.trips.openId(id); api.setSec('plans'); }
      else api.openTask(d.open, d.o);
    }
  });
  return { render, home() { editing = false; } };
}
