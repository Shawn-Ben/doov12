// Reminders window (Settings → Reminders): the user's own notifications, like "Brush teeth" or "Update partner".
// Every hour, day, week, month or a custom gap, at the times they pick; optionally shown on the calendar as a reminder, not a task.
// Saved in prefs.rems (see remind.js), so they sync and are part of backups. The server sends them while the app is closed.
import { store } from './store.js';
import { serverCfg } from './auth.js';
import { pushState } from './push.js';
import { remDue, remItems, remNext, remText } from './remind.js';
import { $, $$, esc, newId, ymd, diff, fmt, fmtTime, T, DOW, SHORT } from './util.js';

const MAX = 30, MAX_T = 6;
const IDEAS = ['🪥 Brush teeth', '💌 Update partner', '💧 Drink water', '💊 Take vitamins'];
const mins = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };
const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export function initReminders(api) {
  const { S, toast, show, close } = api;
  const dlg = $('#remDlg'), f = $('#remForm');
  const all = () => (Array.isArray(store.prefs.rems) ? store.prefs.rems : []);
  const save = rems => { store.setPrefs({ rems }); api.render(); };
  let ed = null, unit = 'day', days = new Set(), times = ['08:00']; // ed: the reminder being edited, {} for a new one

  /* ---------- List ---------- */
  function nextText(r) {
    const n = remNext(r, T.today, mins()); if (!n) return '';
    const k = diff(n.d, T.today);
    return `Next: ${k === 0 ? 'today' : k === 1 ? 'tomorrow' : fmt(n.d, { weekday: 'short', ...SHORT })}, ${fmtTime(hm(n.m))}`;
  }
  function draw() {
    const l = all();
    $('#remList').innerHTML = l.map(r => {
      const on = r.on !== false, nm = esc(r.name), id = esc(r.id);
      return `<li class="ty-row rm-row${on ? '' : ' off'}"><button type="button" class="plain tog" role="switch" aria-checked="${on}" data-ron="${id}" aria-label="${nm}"><i></i></button>`
        + `<span class="ty-n">${nm}<small>${esc(remText(r))}</small><small>${esc([on ? nextText(r) : 'Paused', r.cal ? 'On your calendar' : ''].filter(Boolean).join(' · '))}</small></span>`
        + `<span class="ty-acts"><button type="button" class="btn sm ty-b" data-red="${id}" aria-label="Edit ${nm}"><svg aria-hidden="true"><use href="#i-pen"/></svg>Edit</button>`
        + `<button type="button" class="btn sm ty-b danger" data-rrm="${id}" aria-label="Remove ${nm}"><svg aria-hidden="true"><use href="#i-trash"/></svg>Remove</button></span></li>`;
    }).join('');
    $('#remNone').hidden = !!l.length || !f.hidden;
    $('#remAdd').hidden = !f.hidden;
  }
  // Will they arrive on this device? Say it plainly, with the button that fixes it when there is one
  async function drawState() {
    const st = await pushState(), cfg = await serverCfg();
    const [t, b] = st === 'ios-install' ? ['To get reminders on iPhone, tap Share → Add to Home Screen and open Bukas from there.', '']
      : st === 'unsupported' ? ["This browser can't show notifications. Reminders pop up here while Bukas is open.", '']
      : st === 'denied' ? ['Notifications are blocked for Bukas on this device. Allow them in your settings.', '']
      : st === 'off' ? ['Notifications are off on this device, so reminders only pop up while Bukas is open.', 'Turn on notifications']
      : st === 'on' && cfg.cron ? ["Reminders arrive even when Bukas is closed, up to 15 minutes after the time you pick. They're skipped while your status is Do not disturb or Sleeping.", '']
      : ['Reminders show while Bukas is open. To get them when it\'s closed, the server\'s reminder schedule has to be set up first.', ''];
    $('#remState').textContent = t; $('#remPush').hidden = !b; $('#remPush').textContent = b || 'Turn on notifications';
  }
  $('#remPush').onclick = async e => { await api.togglePush(e.currentTarget); drawState(); };

  $('#remList').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset, r = all().find(x => x.id === (d.ron || d.red || d.rrm)); if (!r) return draw();
    if (d.ron) {
      const on = r.on === false; save(all().map(x => (x.id === r.id ? { ...x, on, at: Date.now() } : x))); draw();
      $(`[data-ron="${CSS.escape(r.id)}"]`)?.focus();
    } else if (d.red) edit(r);
    else {
      const prev = all().indexOf(r); save(all().filter(x => x.id !== r.id)); if (ed?.id === r.id) endEdit(); draw(); $('#remAdd').focus();
      toast(`“${r.name}” removed`, { label: 'Undo', fn: () => { const l = all().filter(x => x.id !== r.id); l.splice(prev, 0, { ...r, at: Date.now() }); save(l); draw(); } });
    }
  });

  /* ---------- Add / edit ---------- */
  $('#remDays').innerHTML = DOW.map((x, i) => `<button type="button" class="chip" data-wd="${i}" aria-label="${fmt(new Date(2023, 0, 1 + i), { weekday: 'long' })}">${x}</button>`).join('');
  $('#remIdeas').innerHTML = IDEAS.map(x => `<button type="button" class="chip" data-idea="${esc(x)}">${esc(x)}</button>`).join('');
  const custom = () => $('#remRep [aria-pressed=true]')?.dataset.v === 'custom';
  function setRep(v) {
    $$('#remRep [data-v]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
    if (v !== 'custom') unit = v; else unit = f.unit.value;
    paint();
  }
  // Show only the fields this kind of reminder uses, and keep the summary line current
  function paint() {
    const c = custom(), hour = unit === 'hour';
    $('#remGap').hidden = !c; $('#remDays').hidden = unit !== 'week'; $('#remFrom').hidden = !(unit === 'month' || (c && !hour));
    $('#remStartL').textContent = unit === 'month' ? 'First day (it repeats on this day of the month)' : 'Starting';
    $('#remHours').hidden = !hour; $('#remTimes').hidden = hour;
    $$('#remDays [data-wd]').forEach(b => b.setAttribute('aria-pressed', String(days.has(+b.dataset.wd))));
    if (!hour) {
      $('#remTList').innerHTML = times.map((t, i) => `<span class="rm-t"><input class="f" type="time" data-ti="${i}" value="${esc(t)}" aria-label="Time ${i + 1}">${times.length > 1 ? `<button type="button" class="ic x" data-tx="${i}" aria-label="Remove time ${i + 1}">&times;</button>` : ''}</span>`).join('');
      $('#remTAdd').hidden = times.length >= MAX_T;
    }
    prev();
  }
  function prev() {
    const r = read(), bad = check(r); $('#remPrev').textContent = bad ? '' : [remText(r), nextText(r)].filter(Boolean).join('. ');
  }
  function read() {
    const hour = unit === 'hour', c = custom(), dated = unit === 'month' || (c && !hour);
    return { id: ed?.id || newId(), name: f.elements.name.value.replace(/\s+/g, ' ').trim(), unit, n: c ? Math.floor(+f.n.value) : 1,
      times: hour ? [f.from.value] : [...new Set(times.filter(Boolean))].sort(), to: hour ? f.to.value : '', days: unit === 'week' ? [...days].sort() : [],
      start: dated ? f.start.value : ed?.start && !c ? ed.start : ymd(T.today), cal: f.cal.checked, on: ed?.on !== false, at: Date.now() };
  }
  function check(r) {
    if (custom() && !(r.n >= 1 && r.n <= 99)) return ['Pick a number from 1 to 99.', f.n];
    if (unit === 'week' && !r.days.length) return ['Pick at least one day.', $('#remDays button')];
    if (unit === 'hour') {
      if (!r.times[0] || !r.to) return ['Pick a first and a last time.', f.from];
      if (r.to <= r.times[0]) return ['The last time has to be after the first.', f.to];
    } else if (!r.times.length) return ['Pick a time.', $('#remTList input')];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.start)) return ['Pick a starting day.', f.start];
    return null;
  }
  function edit(r, name = '') {
    ed = r || {}; f.reset(); $('#remErr').textContent = ''; $$('.bad', f).forEach(x => x.classList.remove('bad'));
    const n = Math.max(1, +ed.n || 1), u = ed.unit || 'day';
    f.elements.name.value = ed.name || name; f.unit.value = u; f.n.value = n > 1 ? n : 2; f.start.value = ed.start || ymd(T.today);
    f.from.value = (u === 'hour' && ed.times?.[0]) || '09:00'; f.to.value = ed.to || '21:00'; f.cal.checked = !!ed.cal;
    days = new Set(ed.days?.length ? ed.days : [T.today.getDay()]); times = u !== 'hour' && ed.times?.length ? [...ed.times] : ['08:00'];
    $('#remFT').textContent = r ? 'Edit reminder' : 'New reminder'; $('#remGo').textContent = r ? 'Save' : 'Add reminder';
    f.hidden = false; unit = u; setRep(n > 1 ? 'custom' : u); draw();
    f.scrollIntoView({ block: 'nearest' }); if (!name) f.elements.name.focus();
  }
  function endEdit() { ed = null; f.hidden = true; draw(); }
  $('#remAdd').onclick = () => (all().length >= MAX ? toast(`You can have up to ${MAX} reminders. Remove one first.`) : edit(null));
  $('#remNo').onclick = () => { endEdit(); $('#remAdd').focus(); };
  $('#remIdeas').addEventListener('click', e => { const b = e.target.closest('[data-idea]'); if (b) edit(null, b.dataset.idea); });
  $('#remRep').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) setRep(b.dataset.v); });
  $('#remDays').addEventListener('click', e => { const b = e.target.closest('[data-wd]'); if (!b) return; const d = +b.dataset.wd; days.has(d) ? days.delete(d) : days.add(d); b.setAttribute('aria-pressed', String(days.has(d))); prev(); });
  $('#remTList').addEventListener('click', e => { const b = e.target.closest('[data-tx]'); if (!b) return; times.splice(+b.dataset.tx, 1); paint(); $('#remTAdd').focus(); });
  $('#remTAdd').onclick = () => { times.push(''); paint(); $$('#remTList input').pop()?.focus(); };
  f.addEventListener('input', e => {
    if (e.target.dataset.ti !== undefined) times[+e.target.dataset.ti] = e.target.value;
    e.target.classList.remove('bad'); $('#remErr').textContent = '';
    if (e.target === f.unit) { unit = f.unit.value; return paint(); }
    prev();
  });
  f.addEventListener('submit', e => {
    e.preventDefault();
    const r = read(), bad = r.name ? check(r) : ['Give it a name.', f.elements.name];
    if (bad) { $('#remErr').textContent = bad[0]; if (bad[1].matches('.f')) bad[1].classList.add('bad'); return bad[1].focus(); }
    const had = all().some(x => x.id === r.id);
    save(had ? all().map(x => (x.id === r.id ? r : x)) : [...all(), r]);
    endEdit(); $('#remAdd').focus(); toast(had ? 'Reminder saved' : `Reminder added 🔔${r.cal ? " It's on your calendar too." : ''}`);
  });
  store.subscribe(() => { if (dlg.open) queueMicrotask(draw); }); // changed on another device

  function open(id) {
    ed = null; f.hidden = true; draw(); $('#remState').textContent = ''; $('#remPush').hidden = true; drawState();
    if (!dlg.open) show(dlg);
    const r = id && all().find(x => x.id === id); if (r) edit(r);
  }

  /* ---------- Calendar ---------- */
  let memo = null, from = null; // drawn often, changed rarely
  const items = () => { const p = store.prefs.rems; if (p !== from || !memo) { from = p; memo = remItems(p); } return memo; };
  function dcard(o) {
    const r = all().find(x => x.id === o.fd); if (!r) return '';
    return `<article class="dcard cls"><h3>${esc(o.t.name)}</h3><p>Reminder · ${esc(remText(r))}</p><p class="ev-note">A reminder, not a task: nothing to mark as done</p><button class="btn sm" data-remopen="${esc(r.id)}">Edit reminder</button></article>`;
  }
  $('#detList').addEventListener('click', e => { const b = e.target.closest('[data-remopen]'); if (!b) return; close($('#detDlg')); setTimeout(() => open(b.dataset.remopen), 180); });

  /* ---------- While Bukas is open ---------- */
  function tellNow() {
    if (!S.user || api.quiet()) return;
    const KEY = 'doo.remsent'; let sent; try { sent = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { sent = {}; }
    const due = remDue(all(), T.today, mins(), Date.now(), 15).filter(x => sent[x.r.id] !== x.k); if (!due.length) return;
    due.forEach(({ r, k }) => { sent[r.id] = k; api.note(`🔔 ${r.name}`, 'Your reminder', 'rem-' + r.id, './?open=reminders', `🔔 ${r.name}`, true); });
    const have = new Set(all().map(r => r.id));
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(sent).filter(([id]) => have.has(id))))); } catch {}
  }

  return { open, add() { open(); setTimeout(() => $('#remAdd').click(), 60); }, items, dcard, remind: tellNow, byKey: k => items().find(o => api.keyOf(o) === k) || null };
}
