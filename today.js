// Today: the first screen. What's next, today's schedule with the free time between things, what's left to do,
// money due this week and what's coming up. It only shows what other pages hold; ticking a circle marks a task done.
import { $, esc, addD, T, ymd, occs, doneAt, markable, repeats, fmt, fmtTime, endTime, label, dueText, diff, parse, prio, tone } from './util.js';

const HM = /^\d{2}:\d{2}$/, DAY0 = 8 * 60, DAY1 = 22 * 60, GAP = 45; // free time counts from 8 AM to 10 PM, in gaps of 45 minutes or more
const min = s => +s.slice(0, 2) * 60 + +s.slice(3, 5);
const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const long = m => (m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`);
const s = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// The free time left in a day. busy: [[from, to], …] in minutes; now: the minute it is
export function freeTime(busy, now) {
  const out = []; let at = Math.max(DAY0, now);
  for (const [a, b] of [...busy].sort((x, y) => x[0] - y[0])) { if (a - at >= GAP && a <= DAY1) out.push([at, a]); at = Math.max(at, b); }
  if (DAY1 - at >= GAP) out.push([at, DAY1]);
  return out;
}

export function initToday(api) {
  const { S } = api, view = $('#today');
  let last = '';
  const now = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  const mine = () => api.pool().filter(o => o.src !== 'fr');
  const on = (list, d) => list.filter(o => occs(o.t, d, d, 1).length).map(o => ({ ...o, d, done: markable(o.t) && doneAt(o.t, d) }));
  const others = () => [...api.folders.classes(), ...api.trips.calItems()];

  const key = o => (o.src === 'cls' ? `cls:${o.fd}` : api.keyOf(o));
  function row(o, { time = '', sub = '', cls = '' } = {}) {
    const mk = markable(o.t) && (o.src === 'own' || o.src === 'sh'), k = tone(o.t), name = esc(o.t.name);
    return `<div class="pf-row td-row p${mk && !o.done ? prio(o.t, o.d) : 3}${k ? ' t-' + k : ''}${o.done ? ' done' : ''}${cls}">`
      + (time ? `<span class="td-time">${time}</span>` : '')
      + `<button type="button" class="plain pf-t" data-open="${esc(key(o))}" data-o="${o.d ? ymd(o.d) : ''}"><b>${name}</b>${sub ? `<small>${sub}</small>` : ''}</button>`
      + (mk ? `<button type="button" class="plain td-ck" data-tick="${esc(key(o))}" data-o="${o.d ? ymd(o.d) : ''}" aria-pressed="${!!o.done}" aria-label="${o.done ? 'Mark as not done' : 'Mark as done'}: ${name}"><svg aria-hidden="true"><use href="#i-check"/></svg></button>` : '') + '</div>';
  }
  const place = o => [o.src === 'cls' ? 'Class' : label(o.t), o.t.location || (o.src === 'trp' ? o.t.notes : '')].filter(Boolean).map(esc).join(' · ');

  function render() {
    if (view.hidden) return;
    const t = now(), all = mine(), today = on([...all, ...others()], T.today), rems = on(api.rems.items(), T.today).filter(o => HM.test(o.t.time || ''));
    const timed = today.filter(o => HM.test(o.t.time || '')).map(o => { const a = min(o.t.time); return { ...o, a, b: Math.min(1439, a + (+o.t.dur || 30)) }; });
    const whole = today.filter(o => !HM.test(o.t.time || '') && !markable(o.t)); // birthdays, trips: no hour, nothing to tick
    const late = all.filter(o => markable(o.t) && !repeats(o.t) && o.t.due && !o.t.done && parse(o.t.due) < T.today).map(o => ({ ...o, d: parse(o.t.due), done: false })).sort((x, y) => x.d - y.d);
    const todo = today.filter(o => !HM.test(o.t.time || '') && markable(o.t)).sort((x, y) => x.done - y.done || prio(x.t, x.d) - prio(y.t, y.d) || x.t.name.localeCompare(y.t.name));
    const left = [...todo, ...timed].filter(o => markable(o.t) && !o.done).length + late.length, classes = timed.filter(o => o.src === 'cls' || o.t.eventName === 'Class').length;

    // What's on now, or next
    const ahead = timed.filter(o => !o.done).sort((x, y) => x.a - y.a), cur = ahead.find(o => o.a <= t && t < o.b && (+o.t.dur || 0) > 0), next = ahead.find(o => o.a > t), hero = cur || next;
    const heroHtml = hero ? `<button type="button" class="plain fin-card td-next" data-open="${esc(key(hero))}" data-o="${ymd(T.today)}"><small>${cur ? `Now · until ${fmtTime(hm(cur.b))}` : `Next · in ${long(next.a - t)}`}</small><b>${esc(hero.t.name)}</b><span>${fmtTime(hero.t.time)}${+hero.t.dur > 0 ? ` – ${fmtTime(endTime(hero.t.time, hero.t.dur))}` : ''}${hero.t.location ? ' · ' + esc(hero.t.location) : ''}</span>${cur && next ? `<span>Then ${esc(next.t.name)} at ${fmtTime(next.t.time)}</span>` : ''}</button>` : '';

    // Schedule: everything with a time, and the free time in between
    const free = timed.length ? freeTime(timed.map(o => [o.a, o.b]), t).map(([a, b]) => ({ free: 1, a, b })) : [];
    const lines = [...timed, ...rems.map(o => ({ ...o, a: min(o.t.time), b: min(o.t.time) })), ...free].sort((x, y) => x.a - y.a || x.b - y.b);
    const sched = (whole.length ? `<div class="td-all">${whole.map(o => `<button type="button" class="plain td-chip" data-open="${esc(key(o))}" data-o="${ymd(T.today)}">${o.t.event === 'birthday' ? '🎂 ' : ''}${esc(o.t.name)}</button>`).join('')}</div>` : '')
      + (lines.map(o => (o.free ? `<p class="td-free"><span class="td-time">${fmtTime(hm(o.a))}</span>Free for ${long(o.b - o.a)}</p>`
        : row(o, { time: fmtTime(o.t.time), sub: [place(o), +o.t.dur > 0 && 'until ' + fmtTime(endTime(o.t.time, o.t.dur))].filter(Boolean).join(' · '), cls: o.b < t ? ' past' : '' }))).join('') || '<p class="td-none">Nothing on the clock today.</p>');

    const todoHtml = [...late.map(o => row(o, { sub: `<em class="td-late">${s(diff(T.today, o.d), 'day')} late</em> · ${esc(label(o.t))}` })), ...todo.map(o => row(o, { sub: esc(label(o.t)) }))].join('') || `<p class="td-none">${left ? 'Everything left today has a time.' : 'All clear. Nothing left to do today.'}</p>`;

    // Money due this week
    const week = addD(T.today, 7), bills = api.fin.dues().filter(o => o.t.due >= ymd(T.today) && o.t.due <= ymd(week) && !/paid ✓|fully paid/.test(o.t.notes)).sort((x, y) => x.t.due.localeCompare(y.t.due)).slice(0, 4);
    const money = bills.map(o => `<button type="button" class="plain pf-row td-row" data-fin="${esc((o.t.id.startsWith('bill-') ? 'b:' : '') + o.fd)}"><span class="pf-t"><b>${esc(o.t.name)}</b><small>${dueText(parse(o.t.due), diff(parse(o.t.due), T.today))} · ${esc(o.t.notes)}</small></span></button>`).join('');

    // The next three days, without classes and other daily things
    const soon = [1, 2, 3].flatMap(n => on([...all.filter(o => o.t.repeat !== 'daily' && o.t.eventName !== 'Class'), ...api.trips.calItems()], addD(T.today, n)).filter(o => !o.done && !today.some(x => key(x) === key(o))).map(o => ({ ...o, n })));
    const up = soon.filter((o, i) => soon.findIndex(x => key(x) === key(o)) === i).slice(0, 5).map(o => row(o, { sub: `${o.n === 1 ? 'Tomorrow' : fmt(o.d, { weekday: 'long' })}${HM.test(o.t.time || '') ? ', ' + fmtTime(o.t.time) : ''} · ${esc(label(o.t))}` })).join('');

    const fresh = !all.length && !api.folders.list().length;
    const html = `<header class="fin-card td-top"><h2 class="pf-name">Today</h2><p class="pf-sub">${[left ? `${left} to do` : 'Nothing to do', classes && `${classes} class${classes === 1 ? '' : 'es'}`].filter(Boolean).join(' · ')}</p></header>`
      + (fresh ? '<div class="fin-card td-new"><h3>Start with one thing</h3><p>Add a task like “math quiz fri 3pm”, or put your whole semester in with one picture.</p><div><button type="button" class="btn sm ok" data-new="add">＋ Add something</button><button type="button" class="btn sm" data-new="load">Add my study load</button></div></div>' : '')
      + `<div class="td-cols"><div>${heroHtml}<section class="fin-card"><h3>Schedule</h3>${sched}</section></div>`
      + `<div><section class="fin-card"><h3>To do</h3>${todoHtml}</section>${money ? `<section class="fin-card"><h3>Money due this week</h3>${money}</section>` : ''}${up ? `<section class="fin-card"><h3>Coming up</h3>${up}<button type="button" class="btn sm td-more" data-new="tasks">See all tasks</button></section>` : ''}</div></div>`;
    if (html === last && view.firstChild) return;
    last = html; const a = document.activeElement, back = view.contains(a) && ['tick', 'open'].map(k => a.dataset[k] && `[data-${k}="${CSS.escape(a.dataset[k])}"]`).find(Boolean);
    view.innerHTML = html; if (back) $(back, view)?.focus({ preventScroll: true });
  }

  const find = k => mine().find(o => api.keyOf(o) === k);
  view.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.tick) { const o = find(d.tick); if (o) { navigator.vibrate?.(10); api.setDone(o, d.o, b.getAttribute('aria-pressed') !== 'true'); } } // a repeating task: just this day
    else if (d.fin) { api.setSec('finance'); api.fin.openId(d.fin); }
    else if (d.new === 'add') api.openAdd();
    else if (d.new === 'load') api.studyLoad.open();
    else if (d.new === 'tasks') api.setSec('tasks');
    else if (d.open) {
      const [src, id] = d.open.split(':');
      if (src === 'cls') { api.setSec('portfolio'); api.folders.openId(id); }
      else if (src === 'rem') api.rems.open();
      else if (src === 'trp') { api.trips.openId(id); api.setSec('plans'); }
      else api.openTask(d.open, d.o);
    }
  });
  return { render };
}
