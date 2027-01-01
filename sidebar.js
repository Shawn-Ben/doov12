// Sidebar panel
import { social } from './social.js';
import { makeClock, CLOCKS, WALL } from './clocks.js';
import { arm, rest, ring } from './chime.js';
import { store } from './store.js';
import { normT } from './colors.js';
import { $, $$, MONTHS, esc, ymd, parse, addD, diff, fmt, fmtTime, T, repeats, occs, doneAt, pick, tone, evColor, label, catsFrom, avS, weekOf, DOW, markable , ask} from './util.js';

export function initSidebar(api) {
  const { S } = api, sp = $('#sp'), scrim = $('#spScrim'), logo = $('#logoBtn');
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  let mc = new Date(T.today.getFullYear(), T.today.getMonth(), 1);

  // Open / close
  const isOpen = () => !sp.hidden && sp.classList.contains('open');
  function open() {
    sp.hidden = scrim.hidden = false; logo.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => { sp.classList.add('open'); scrim.classList.add('open'); });
    render();
  }
  function close() {
    if (sp.hidden) return;
    sp.classList.remove('open'); scrim.classList.remove('open'); logo.setAttribute('aria-expanded', 'false');
    setTimeout(() => { if (!sp.classList.contains('open')) sp.hidden = scrim.hidden = true; }, 260);
  }
  logo.onclick = () => (isOpen() ? close() : open());
  $('#tChip').onclick = open;
  $('#spClose').onclick = close;
  scrim.onclick = close;
  swipeClose();
  function swipeClose() {
    let x0 = null;
    sp.addEventListener('touchstart', e => { x0 = e.target.closest('.grip') ? null : e.touches[0].clientX; }, { passive: true });
    sp.addEventListener('touchend', e => { if (x0 !== null && x0 - e.changedTouches[0].clientX > 70) close(); x0 = null; }, { passive: true });
  }

  // Section order (drag & drop)
  // A few tools to start with; the rest stay off until added. Every page is under More in the bottom bar, so Pages is off too
  const SP_DEF = ['search', 'friends', 'timer', 'clock'], SP_OLD = ['search', 'pages', 'friends', 'timer', 'clock'];
  if (!load('doo.spw.v2', false)) {
    keep('doo.spw', SP_DEF);
    keep('doo.spo', [...SP_DEF, ...$$('.sp-body > .sps').map(x => x.dataset.s).filter(k => !SP_DEF.includes(k))]);
    keep('doo.spw.v2', true); keep('doo.spw.v3', true); keep('doo.spw.ck', true); keep('doo.spw.pg', true); keep('doo.spw.fn', true); // the older "new widget" nudges are done
  }
  if (!load('doo.spw.v3', false)) { if (String(load('doo.spw', [])) === String(SP_OLD)) keep('doo.spw', SP_DEF); keep('doo.spw.v3', true); } // lighter, unless you picked your own tools
  const body = $('.sp-body'), order = load('doo.spo', []);
  order.forEach(k => { const s = body.querySelector(`.sps[data-s="${k}"]`); if (s) body.appendChild(s); });
  // Sections added after the order was saved go back under Upcoming deadlines
  if (order.length && !order.includes('cd')) body.querySelector('.sps[data-s="up"]')?.after(body.querySelector('.sps[data-s="cd"]'));
  const saveOrder = () => keep('doo.spo', $$('.sps', body).map(s => s.dataset.s));
  const slide = (el, dy) => { el.style.transition = 'none'; el.style.transform = `translateY(${dy}px)`; requestAnimationFrame(() => { el.style.transition = 'transform .2s var(--ease)'; el.style.transform = ''; }); };
  const visible = el => el && !el.hidden;
  const prevOf = el => { let p = el.previousElementSibling; while (p && !visible(p)) p = p.previousElementSibling; return p; };
  const nextOf = el => { let n = el.nextElementSibling; while (n && !visible(n)) n = n.nextElementSibling; return n; };
  // Move el above/below sib, animating sib into its new place
  function swap(el, sib, before) {
    const t0 = el.offsetTop, s0 = sib.getBoundingClientRect().top;
    before ? body.insertBefore(el, sib) : body.insertBefore(el, sib.nextSibling);
    slide(sib, s0 - sib.getBoundingClientRect().top);
    return el.offsetTop - t0;
  }
  let drag = null, scrollIv = null;
  body.addEventListener('pointerdown', e => {
    const g = e.target.closest('.grip'); if (!g || e.button > 0) return;
    e.preventDefault();
    const el = g.closest('.sps');
    drag = { el, g, id: e.pointerId, y0: e.clientY, y: e.clientY, base: 0 };
    g.setPointerCapture(e.pointerId); el.classList.add('dragging'); body.classList.add('sorting');
    el.style.transition = 'none';
    scrollIv = setInterval(() => {
      if (!drag) return;
      const r = body.getBoundingClientRect(), d = drag.y < r.top + 50 ? -8 : drag.y > r.bottom - 50 ? 8 : 0;
      if (d) { const before = body.scrollTop; body.scrollTop += d; drag.base += body.scrollTop - before; move(); }
    }, 16);
  });
  function move() {
    const { el } = drag;
    for (let p = prevOf(el); p && drag.y < p.getBoundingClientRect().top + p.offsetHeight / 2; p = prevOf(el)) drag.y0 += swap(el, p, true);
    for (let n = nextOf(el); n && drag.y > n.getBoundingClientRect().top + n.offsetHeight / 2; n = nextOf(el)) drag.y0 += swap(el, n, false);
    el.style.transform = `translateY(${drag.y - drag.y0 + drag.base}px)`;
  }
  body.addEventListener('pointermove', e => { if (!drag || e.pointerId !== drag.id) return; drag.y = e.clientY; move(); });
  const drop = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const { el } = drag; drag = null; clearInterval(scrollIv);
    el.style.transition = 'transform .2s var(--ease)'; el.style.transform = '';
    setTimeout(() => { el.classList.remove('dragging'); el.style.transition = ''; }, 200);
    body.classList.remove('sorting'); saveOrder();
  };
  body.addEventListener('pointerup', drop); body.addEventListener('pointercancel', drop);
  body.addEventListener('keydown', e => {
    const g = e.target.closest('.grip'); if (!g || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const el = g.closest('.sps'), sib = e.key === 'ArrowUp' ? prevOf(el) : nextOf(el);
    if (sib) { swap(el, sib, e.key === 'ArrowUp'); slide(el, 0); saveOrder(); g.focus(); }
  });

  // Widgets: the user picks which sections show (most people use only a few)
  const WIDGETS = { pages: ['🧭', 'Pages', 'Every page, even ones not on the bottom bar'], search: ['🔎', 'Search everything', 'Tasks, trips, savings goals, friends and pages'], today: ['✅', "Today's progress", 'How much of today is done'], stats: ['📊', 'This week', 'Your week at a glance'],
    cal: ['📅', 'Calendar', 'A small month calendar'], filter: ['🧹', 'Filter tasks', 'Show only some types or people'], up: ['⏰', 'Upcoming deadlines', 'The next 5 deadlines'],
    cd: ['⏳', 'Countdowns', 'Days left until your events'], late: ['⚠️', 'Overdue', 'Tasks past their deadline'], timer: ['⏱', 'Focus timer', 'Pomodoro or a custom timer'], clock: ['🕒', 'Clock', 'The time here or anywhere, full screen too'], fin: ['🐷', 'Savings', 'Your savings goals and what’s free to spend'], trip: ['🧳', 'Next trip', 'Your next trip and its coming plans'],
    arch: ['🗄', 'Archive', 'Done tasks after 7 days'], friends: ['👥', 'Friends', "Show or hide friends' tasks"] };
  let wOn = load('doo.spw', null);
  if (!Array.isArray(wOn)) wOn = SP_DEF;
  else if (!load('doo.spw.ck', false)) { if (!wOn.includes('clock')) wOn = [...wOn, 'clock']; keep('doo.spw', wOn); } // the new clock shows up once; remove it like any widget
  keep('doo.spw.ck', true);
  if (!load('doo.spw.pg', false)) { wOn = [...new Set(['pages', ...wOn, 'trip'])]; keep('doo.spw', wOn); keep('doo.spw.pg', true); } // the new Pages and Next trip widgets show up once
  if (!load('doo.spw.fn', false)) { if (!wOn.includes('fin')) wOn = [...wOn, 'fin']; keep('doo.spw', wOn); keep('doo.spw.fn', true); } // the new Savings widget shows up once
  function applyW() {
    $$('.sps', body).forEach(s => s.classList.toggle('off', !wOn.includes(s.dataset.s)));
    $('#wList').innerHTML = Object.entries(WIDGETS).map(([k, [i, t, d]]) => `<button type="button" class="w-row tog" role="switch" data-w="${k}" aria-checked="${wOn.includes(k)}"><span class="w-i" aria-hidden="true">${i}</span><span class="w-t"><b>${esc(t)}</b><small>${esc(d)}</small></span><i aria-hidden="true"></i></button>`).join('');
    body.classList.toggle('w-empty', !wOn.length);
  }
  const setW = (k, on) => { wOn = on ? [...new Set([...wOn, k])] : wOn.filter(x => x !== k); keep('doo.spw', wOn); applyW(); if (on) render(); };
  // a small × on each widget to remove it
  $$('.sps', body).forEach(s => s.querySelector('.sps-t').insertAdjacentHTML('beforeend', `<button class="plain spx" type="button" data-wx="${s.dataset.s}" aria-label="Remove the ${esc(WIDGETS[s.dataset.s]?.[1] || '')} tool" title="Remove from sidebar">&times;</button>`));
  body.insertAdjacentHTML('afterbegin', '<p class="hint w-hint">No tools yet. Tap “Add sidebar tool” below.</p>');
  body.addEventListener('click', e => { const x = e.target.closest('[data-wx]'); if (x) setW(x.dataset.wx, false); });
  $('#wList').addEventListener('click', e => { const b = e.target.closest('[data-w]'); if (b) setW(b.dataset.w, b.getAttribute('aria-checked') !== 'true'); });
  $('#spAddW').onclick = () => { applyW(); api.show($('#wDlg')); };
  applyW();

  // Collapsible sections
  const fold = load('doo.sps', {});
  $$('.sps').forEach(s => {
    const h = s.querySelector('.sps-h'), b = s.querySelector('.sps-b'); if (!h) return;
    const set = open => { h.setAttribute('aria-expanded', String(open)); b.hidden = !open; };
    set(!fold[s.dataset.s]);
    h.onclick = () => { const o = h.getAttribute('aria-expanded') !== 'true'; set(o); fold[s.dataset.s] = !o; keep('doo.sps', fold); };
  });

  const when = d => { const n = diff(d, T.today); return n < 0 ? `${-n} day${n === -1 ? '' : 's'} late` : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `in ${n} days`; };
  const dot = t => { const k = tone(t); return `<i class="sd ${k ? 't-' + k : ''}"${k === 'ev-custom' ? ` style="--evc:${evColor(t)}"` : ''}></i>`; };
  const row = (o, d, right) => `<div class="sr">${dot(o.t)}<button class="plain sr-m" data-k="${esc(api.keyOf(o))}" data-o="${d ? ymd(d) : ''}"><b>${esc(o.t.name)}</b><small>${esc(label(o.t))}${d ? ' · ' + when(d) : ''}${o.t.time ? ' · ' + fmtTime(o.t.time) : ''}</small></button>${right || ''}</div>`;
  sp.addEventListener('click', e => {
    const m = e.target.closest('.sr-m'); if (m) { close(); api.openTask(m.dataset.k, m.dataset.o); return; }
    const d = e.target.closest('[data-late]'); if (d) { const o = api.pool().find(x => api.keyOf(x) === d.dataset.late); if (o) api.askDone(o, ''); }
    const u = e.target.closest('[data-unarch]'); if (u) { const o = api.byKey(u.dataset.unarch); if (o) api.setArchived(o, false); }
  });

  // Search: the box opens the search-everything panel (search.js), carrying anything already typed
  const spQ = $('#spQ');
  const toSearch = () => { const v = spQ.value; spQ.value = ''; spQ.blur(); api.search?.open(v); };
  spQ.readOnly = true; // a tap opens the panel; no phone keyboard pops up under the sidebar first
  spQ.addEventListener('click', toSearch);
  spQ.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ' || e.key.length === 1) { e.preventDefault(); if (e.key.length === 1 && e.key !== ' ') spQ.value = e.key; toSearch(); } });

  // Today's progress
  function renderProgress() {
    const os = api.pool().filter(o => o.src !== 'fr' && markable(o.t) && occs(o.t, T.today, T.today, 1).length);
    const done = os.filter(o => doneAt(o.t, T.today)).length, n = os.length;
    $('#progT').innerHTML = n ? `<b>${done}</b> of <b>${n}</b> done today${done === n ? ' 🎉' : ''}` : 'Nothing due today 🎉';
    $('#progBar').style.width = (n ? Math.round(done / n * 100) : 100) + '%';
  }

  // Mini calendar
  $$('[data-mc]').forEach(b => (b.onclick = () => { mc = new Date(mc.getFullYear(), mc.getMonth() + +b.dataset.mc, 1); renderMini(); }));
  $('#mc').addEventListener('click', e => { const b = e.target.closest('[data-day]'); if (b) { close(); api.goDay(parse(b.dataset.day)); } });
  function renderMini() {
    const a = mc, b = new Date(a.getFullYear(), a.getMonth() + 1, 0), busy = new Set();
    for (const { t } of api.pool().filter(api.fPass)) for (const d of occs(t, a, b, 31)) if (!doneAt(t, d)) busy.add(d.getDate());
    $('#mcLabel').textContent = MONTHS[a.getMonth()] + ' ' + a.getFullYear();
    let h = ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(x => `<span class="mh">${x}</span>`).join('') + '<i></i>'.repeat(a.getDay());
    for (let i = 1; i <= b.getDate(); i++) {
      const d = new Date(a.getFullYear(), a.getMonth(), i), sel = S.range === 'day' && +d === +S.dd;
      h += `<button class="plain md${+d === +T.today ? ' now' : ''}${sel ? ' sel' : ''}${busy.has(i) ? ' has' : ''}" data-day="${ymd(d)}">${i}</button>`;
    }
    $('#mc').innerHTML = h;
  }

  // Filters
  const PRIS = [[1, 'High'], [2, 'Incoming'], [3, 'None']], STATES = [['all', 'All'], ['todo', 'To do'], ['done', 'Done']], SRCS = [['own', 'Mine'], ['sh', 'Set tasks'], ['fr', "Friends'"]];
  const chip = (attr, v, l, on) => `<button type="button" class="chip" ${attr}="${esc(v)}" aria-pressed="${on}">${esc(l)}</button>`;
  const toggle = (arr, v) => (arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v]);
  function renderFilters() {
    const f = S.flt, tasks = api.pool().map(o => o.t);
    $('#ftType').innerHTML = catsFrom(tasks).map(([c, l]) => chip('data-ty', c, l, f.types.includes(c))).join('');
    $('#ftPri').innerHTML = PRIS.map(([p, l]) => chip('data-pr', p, l, f.pri.includes(p))).join('');
    $('#ftState').innerHTML = STATES.map(([s, l]) => chip('data-stt', s, l, f.state === s)).join('');
    $('#ftSrc').innerHTML = SRCS.map(([s, l]) => chip('data-src', s, l, f.src.includes(s))).join('');
    $('#ftSrc').hidden = $('#ftSrcL').hidden = !social.on;
    $('#ftFrom').value = f.from; $('#ftTo').value = f.to;
    $$('#ftSpanQ [data-q]').forEach(b => { const [x, y] = span(+b.dataset.q); b.setAttribute('aria-pressed', String(f.from === x && f.to === y)); });
    $('#ftClear').disabled = !(f.types.length || f.pri.length || f.from || f.to || f.state !== 'all' || f.src.length);
  }
  const span = n => [ymd(T.today), ymd(addD(T.today, Math.max(0, n - 1)))];
  $('.sps[data-s=filter] .sps-b').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const f = { ...S.flt };
    if (b.dataset.ty) f.types = toggle(f.types, b.dataset.ty);
    else if (b.dataset.pr) f.pri = toggle(f.pri, +b.dataset.pr);
    else if (b.dataset.stt) f.state = b.dataset.stt;
    else if (b.dataset.src) f.src = toggle(f.src, b.dataset.src);
    else if (b.dataset.q) { const [x, y] = span(+b.dataset.q); [f.from, f.to] = f.from === x && f.to === y ? ['', ''] : [x, y]; }
    else if (b.id === 'ftClear') { api.setFilters({}); api.toast('Filters cleared'); return; }
    else return;
    api.setFilters(f);
  });
  for (const id of ['#ftFrom', '#ftTo']) $(id).addEventListener('change', () => {
    let from = $('#ftFrom').value, to = $('#ftTo').value;
    if (from && to && to < from) [from, to] = [to, from];
    api.setFilters({ ...S.flt, from, to });
  });

  // Upcoming & overdue
  function renderDue() {
    const end = addD(T.today, 60), up = [], late = [];
    for (const o of api.pool()) {
      if (!o.t.due) continue;
      if (!repeats(o.t) && !o.t.done && o.src !== 'fr' && markable(o.t) && parse(o.t.due) < T.today) late.push(o);
      const k = pick(o.t, T.today, end);
      if (k.d && (!k.done || !markable(o.t)) && k.d >= T.today && occs(o.t, T.today, end, 1).length) up.push({ o, d: k.d });
    }
    up.sort((x, y) => x.d - y.d || (x.o.t.time || '~').localeCompare(y.o.t.time || '~'));
    $('#spUp').innerHTML = up.length ? up.slice(0, 5).map(x => row(x.o, x.d)).join('') : '<p class="hint left">No deadlines in the next 60 days.</p>';
    late.sort((x, y) => x.t.due.localeCompare(y.t.due));
    $('#lateN').textContent = late.length; $('#lateN').hidden = !late.length;
    $('#spLate').innerHTML = late.length ? late.slice(0, 8).map(o => row(o, parse(o.t.due), `<button class="ic okb" data-late="${esc(api.keyOf(o))}" aria-label="Mark ${esc(o.t.name)} as done" title="Mark as done"><svg><use href="#i-check"/></svg></button>`)).join('')
      : '<p class="hint left">Nothing overdue 👍</p>';
  }

  // Countdowns: the user's own events / days / activities (kept in prefs, so they follow the account)
  const cds = () => (store.prefs.cds || []).filter(c => /^\d{4}-\d{2}-\d{2}$/.test(c.date));
  function renderCd() {
    const list = cds().map(c => ({ ...c, n: diff(parse(c.date), T.today) }))
      .sort((a, b) => (a.n < 0) - (b.n < 0) || (a.n < 0 ? b.n - a.n : a.n - b.n));
    $('#spCd').innerHTML = list.length ? list.map(c => `<div class="cd-row${c.n < 0 ? ' past' : c.n === 0 ? ' now' : ''}"><span class="cd-e" aria-hidden="true">${esc(c.emoji || '⏳')}</span>`
      + `<span class="cd-t"><b>${esc(c.name)}</b><small>${esc(fmt(parse(c.date), { weekday: 'short', month: 'short', day: 'numeric', year: parse(c.date).getFullYear() === T.today.getFullYear() ? undefined : 'numeric' }))}</small></span>`
      + `<b class="cd-n">${c.n > 0 ? `${c.n.toLocaleString('en-US')}<small>day${c.n === 1 ? '' : 's'} left</small>` : c.n === 0 ? 'Today! 🎉' : `<small>${(-c.n).toLocaleString('en-US')} day${c.n === -1 ? '' : 's'} ago</small>`}</b>`
      + `<button class="ic x" type="button" data-cdx="${esc(c.id)}" aria-label="Delete countdown ${esc(c.name)}">&times;</button></div>`).join('')
      : '<p class="hint left">Count down to anything: a trip, an exam, a concert…</p>';
  }
  if (!$('#cdAddD').value) $('#cdAddD').value = ymd(addD(T.today, 7));
  $('#cdAddF').addEventListener('submit', e => {
    e.preventDefault();
    const name = $('#cdAddN').value.trim().slice(0, 40), date = $('#cdAddD').value;
    if (!name) return $('#cdAddN').focus();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return $('#cdAddD').focus();
    const emoji = [...$('#cdAddE').value.trim()].slice(0, 2).join('') || '⏳';
    store.setPrefs({ cds: [...(store.prefs.cds || []), { id: Date.now().toString(36), name, emoji, date }].slice(-30) });
    $('#cdAddN').value = ''; $('#cdAddE').value = ''; $('#cdAddD').value = ymd(addD(T.today, 7));
    api.toast(`Counting down to ${name}`);
  });
  $('#spCd').addEventListener('click', async e => {
    const b = e.target.closest('[data-cdx]'); if (!b) return;
    const all = store.prefs.cds || [], i = all.findIndex(x => x.id === b.dataset.cdx), c = all[i]; if (!c) return;
    store.setPrefs({ cds: all.filter(x => x.id !== c.id) });
    api.toast(`Countdown to ${c.name} deleted`, { label: 'Undo', fn: () => { const now = (store.prefs.cds || []).filter(x => x.id !== c.id); now.splice(Math.min(i, now.length), 0, c); store.setPrefs({ cds: now }); } });
  });

  // Friends quick list
  $('#spFr').addEventListener('click', e => { const b = e.target.closest('[data-fid]'); if (b) api.setShow(b.dataset.fid, b.getAttribute('aria-pressed') !== 'true'); });
  function renderFriends() {
    const s = social.s; $('#spsFr').hidden = !s;
    if (!s) return;
    const fr = [...s.friends].filter(([, f]) => f.status === 'friends').map(([fid]) => ({ fid, p: s.profiles.get(fid) || { name: '…' }, show: !!s.notes.get(fid)?.show }))
      .sort((a, b) => a.p.name.localeCompare(b.p.name));
    $('#spFr').innerHTML = fr.length ? fr.map(x => `<button class="plain qfb" data-fid="${esc(x.fid)}" aria-pressed="${x.show}" title="${x.show ? 'Showing' : 'Hiding'} ${esc(x.p.name)}'s tasks">${avS(x.p, 'lg')}<span class="qn">${esc(x.p.name)}</span></button>`).join('')
      : '<p class="hint left">No friends yet.</p>';
  }

  // Focus timer (solo, or a shared session with friends)
  const MODES = { focus: [25, 'Focus · 25 min'], short: [5, 'Break · 5 min'], long: [15, 'Long break · 15 min'], custom: [45, ''] };
  // Custom timer: any length from 1 to 240 minutes (remembered); it counts as focus time
  const setCust = n => { n = Math.min(240, Math.max(1, Math.round(+n) || 45)); MODES.custom = [n, `Custom · ${n} min`]; keep('doo.tmc', n); return n; };
  setCust(load('doo.tmc', 45));
  // Break lengths can be changed too (full-screen Edit time), remembered per break kind
  const tmb = load('doo.tmb', {});
  const setBrk = (m, n) => { n = Math.min(120, Math.max(1, Math.round(+n) || MODES[m][0])); MODES[m] = [n, `${m === 'short' ? 'Break' : 'Long break'} · ${n} min`]; tmb[m] = n; keep('doo.tmb', tmb); return n; };
  ['short', 'long'].forEach(m => tmb[m] && setBrk(m, tmb[m]));
  const isFocus = m => m === 'focus' || m === 'custom';
  let tm = load('doo.timer', null);
  if (!tm || !MODES[tm.mode]) tm = { mode: 'focus', left: 1500e3, endAt: 0, running: false };
  let iv = null;
  const total = () => tm.len || MODES[tm.mode][0] * 60e3;
  const leftNow = () => (tm.running ? Math.max(0, tm.endAt - Date.now()) : tm.left);
  const mmss = ms => { const s = Math.ceil(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
  let lastF = load('doo.tmfm', 'focus'); // which focus kind (25 min or custom) "Start" goes back to after a break
  const fresh = (mode = 'focus') => {
    if (isFocus(mode) && mode !== lastF) keep('doo.tmfm', lastF = mode);
    return { mode, left: MODES[mode][0] * 60e3, endAt: 0, running: false, task: tm.task || '' };
  };
  // Log focus minutes not yet counted (focus mode only)
  function logElapsed(all) {
    if (!isFocus(tm.mode)) return;
    const spent = all ? total() : total() - leftNow(), m = Math.floor((spent - (tm.logged || 0)) / 60e3);
    if (m >= 1) { tm.logged = (tm.logged || 0) + m * 60e3; api.logFocus(m, tm.task); }
  }
  const sesDoc = () => social.s?.sessions.find(x => x.id === tm.sid);
  // Clock face (picked in the full-screen Edit card): the sidebar gets a compact version of the same face
  const KIND_N = { focus: 'Focus', custom: 'Focus', short: 'Break', long: 'Long break' };
  const clkAct = a => {
    if (a === 'ok') return $('#tmGo').onclick();
    if (tm.sid || tm.running || leftNow() < total()) return api.toast('Stop the timer to change its length.');
    const n = Math.round(total() / 60e3) + (a === 'up' ? 1 : -1);
    if (isFocus(tm.mode)) { setCust(n); tm = fresh('custom'); } else { setBrk(tm.mode, n); tm = fresh(tm.mode); }
    run();
  };
  const ck = makeClock($('#tmClk'), true, clkAct), fck = makeClock($('#tmFsClk'), false, clkAct);
  const setClock = k => { keep('doo.clock', k); ck.set(k); fck.set(k); drawTimer(); };
  ck.set(load('doo.clock', 'original')); fck.set(load('doo.clock', 'original'));
  const clockSt = l => ({ l, T: total(), lbl: tm.sid ? `Together · ${Math.round(total() / 60e3)} min` : MODES[tm.mode][1], name: tm.sid ? 'Together' : KIND_N[tm.mode], min: Math.round(total() / 60e3), running: tm.running });
  function drawTimer() {
    const l = leftNow();
    ck.draw(clockSt(l));
    $('#tmGo').textContent = tm.sid ? (tm.host ? 'End for all' : 'Leave') : tm.running ? 'Pause' : l < total() ? 'Resume' : 'Start';
    $('#tmReset').hidden = !!tm.sid || !(tm.running || l < total()); // Stop: only once a timer has started
    $('#tmMode').hidden = !!tm.sid;
    const ppl = social.on && (tm.sid ? !!tm.host : !tm.running); // with friends: before a timer starts, or the host adds people mid-session
    for (const b of [$('#tmFriends'), $('#tmFsPpl')]) { b.hidden = !ppl; b.textContent = tm.sid ? '👥 Add people' : '📚 Focus with friends'; }
    $$('#tmMode [data-m]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.m === tm.mode)));
    $('#tmCust').hidden = tm.mode !== 'custom' || !!tm.sid || tm.running; if (document.activeElement !== $('#tmCustN')) $('#tmCustN').value = MODES.custom[0];
    $$('#tmQuick [data-q]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.q === MODES.custom[0])));
    const chip = $('#tChip'); chip.hidden = !tm.running; chip.textContent = (tm.sid ? '📚 ' : '⏱ ') + mmss(l);
    // Who is in the session
    const x = sesDoc(), who = x ? Object.keys(x.joined || {}).filter(u => x.joined[u]) : [];
    $('#tmWho').hidden = !tm.sid;
    if (tm.sid) $('#tmWho').innerHTML = who.map(u => (u === api.S.user?.uid ? avS(api.S.user, 'mini') : avS(social.s.profiles.get(u) || { name: '…' }, 'mini'))).join('') + `<small>${who.length} focusing together${x && x.members.length > who.length ? ` · ${x.members.length - who.length} invited` : ''}</small>`;
    $('#tmFsWho').hidden = !tm.sid; if (tm.sid) $('#tmFsWho').innerHTML = $('#tmWho').innerHTML;
    // The host ended it early
    if (tm.sid && social.s && !x && Date.now() - (tm.at || 0) > 8000 && l > 3000) { logElapsed(); tm = fresh(); run(); api.autoStatus(false); api.toast('The focus session ended'); return; }
    if (!$('#tmFs').hidden) drawFs(l);
    if (tm.running && l <= 0) finish();
  }
  function run() { clearInterval(iv); if (tm.running) { arm(); iv = setInterval(drawTimer, 500); } else rest(); drawTimer(); keep('doo.timer', tm); }
  function finish() {
    const was = tm.mode, sid = tm.sid, host = tm.host;
    logElapsed(true);
    if (sid && host) social.endSession(sid).catch(() => {});
    ring(); // before run(), which lets the sound sleep when nothing is playing
    tm = fresh(isFocus(was) ? 'short' : 'focus'); run();
    api.autoStatus(false);
    navigator.vibrate?.([200, 100, 200]);
    api.toast(isFocus(was) ? (sid ? 'Session done! Nice work together 🎉' : 'Focus done! Take a 5-minute break ☕') : 'Break over. Back to focus 💪');
  }
  // A timer that was already running when the app opened: the first tap or key gets its sound ready
  for (const ev of ['click', 'keydown']) document.addEventListener(ev, () => { if (tm.running) arm(); });
  $('#tmGo').onclick = async () => {
    if (tm.sid) {
      if (tm.host && !(await ask('End the session for everyone?'))) return;
      const sid = tm.sid, host = tm.host; logElapsed();
      (host ? social.endSession(sid) : social.joinSession(sid, false)).catch(() => {});
      tm = fresh(); run(); api.autoStatus(false); api.toast(host ? 'Session ended' : 'You left the session'); return;
    }
    if (tm.running) { tm.left = leftNow(); tm.running = false; logElapsed(); api.autoStatus(false); }
    else { tm.endAt = Date.now() + (tm.left > 0 ? tm.left : total()); tm.running = true; if (isFocus(tm.mode)) api.autoStatus(true); }
    run();
  };
  const stopTimer = () => { logElapsed(); tm = fresh(tm.mode); run(); api.autoStatus(false); };
  $('#tmReset').onclick = stopTimer;
  $('#tmMode').addEventListener('click', async e => { const b = e.target.closest('[data-m]'); if (!b || tm.running && !(await ask('Stop the running timer?'))) return; logElapsed(); tm = fresh(b.dataset.m); run(); api.autoStatus(false); });
  const custTo = n => { if (tm.running) return; setCust(n); tm = fresh('custom'); run(); };
  $('#tmCustN').addEventListener('change', e => custTo(e.target.value));
  $('#tmQuick').addEventListener('click', e => { const b = e.target.closest('[data-q]'); if (b) { e.preventDefault(); custTo(b.dataset.q); } });
  $('#tmTask').addEventListener('change', e => { tm.task = e.target.value; keep('doo.timer', tm); });
  $('#tmFriends').onclick = () => { if (tm.sid) return api.openSession(tm.sid); close(); setTimeout(() => api.openSession(), 200); };
  $('#tmFsPpl').onclick = () => api.openSession(tm.sid || null);
  function joinSession({ id, endAt, min, host }) {
    logElapsed();
    tm = { mode: 'focus', len: min * 60e3, left: min * 60e3, endAt, running: true, sid: id, host: !!host, at: Date.now(), task: tm.task || '' };
    run(); api.autoStatus(true);
  }
  // Full-screen timer: just the clock, Start | Break | Long break, Edit time, and Style & color theme
  const fs = $('#tmFs'), FS_KIND = { focus: 'Focus', custom: 'Focus', short: 'Break', long: 'Long break' };
  let wake = null, fsBack = null;
  function drawFs(l) {
    fck.draw(clockSt(l));
    const state = tm.running ? 'Pause' : l < total() ? 'Resume' : '';
    $$('#tmFsMode [data-fm]').forEach(b => {
      const m = b.dataset.fm, on = m === 'focus' ? isFocus(tm.mode) : tm.mode === m;
      b.setAttribute('aria-pressed', String(on));
      b.textContent = on && state ? state : m === 'focus' ? 'Start' : FS_KIND[m];
      b.disabled = !!tm.sid && m !== 'focus';
    });
    fs.classList.toggle('run', tm.running);
    $('#tmFsTimeS').hidden = !!tm.sid; // a shared session's length is the host's
    $('#tmFsStop').hidden = !!tm.sid || !(tm.running || l < total());
  }
  // One Edit card: Time first, then Looks (clock, style, color theme, background). fsPanel() toggles it, fsPanel(false) closes it.
  const fsPanel = open => { const p = $('#tmFsEditP'), show = open ?? p.hidden; p.hidden = !show; $('#tmFsEdit').setAttribute('aria-expanded', String(show)); return show; };
  function fsOpen() {
    close(); fsBack = document.activeElement;
    fs.hidden = false; document.body.classList.add('tmfs-on');
    api.bgfx(document.documentElement.dataset.bg, fs);
    drawTimer();
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    navigator.wakeLock?.request('screen').then(w => { wake = w; }).catch(() => {}); // keep the screen on while the clock is up
    $('#tmFsX').focus();
  }
  function fsClose() {
    fs.hidden = true; fsPanel(false); fs.classList.remove('bare'); document.body.classList.remove('tmfs-on');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    wake?.release().catch(() => {}); wake = null;
    fsBack?.focus?.();
  }
  $('#tmFsGo').onclick = fsOpen;
  // Keep the Edit card inside the part of the screen the keyboard leaves visible
  const vv = window.visualViewport;
  const fitVV = () => { if (!vv || fs.hidden) return; fs.style.setProperty('--vvh', vv.height + 'px'); fs.style.setProperty('--vvt', vv.offsetTop + 'px'); };
  vv?.addEventListener('resize', fitVV); vv?.addEventListener('scroll', fitVV);
  $('#tmFsEdit').addEventListener('click', fitVV);
  fs.addEventListener('pointerdown', e => { if (!e.target.closest('.tmfs-p,#tmFsEdit,[data-ia],.fs-eye')) fsPanel(false); }); // tap anywhere else to close the card
  $('#tmFsX').onclick = fsClose;
  $('#tmFsStop').onclick = () => { stopTimer(); $('#tmFsMode [data-fm]').focus(); };
  fs.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); $('#tmFsEditP').hidden ? fsClose() : (fsPanel(false), $('#tmFsEdit').focus()); } });
  document.addEventListener('visibilitychange', () => { if (!fs.hidden && !document.hidden && !wake) navigator.wakeLock?.request('screen').then(w => { wake = w; }).catch(() => {}); });
  $('#tmFsMode').addEventListener('click', async e => {
    const b = e.target.closest('[data-fm]'); if (!b || b.disabled) return;
    const m = b.dataset.fm;
    if (tm.sid || (m === 'focus' ? isFocus(tm.mode) : tm.mode === m)) return $('#tmGo').onclick(); // same kind: start, pause or resume
    if (tm.running && !(await ask('Stop the running timer?'))) return;
    logElapsed(); tm = fresh(m === 'focus' ? lastF : m);
    tm.endAt = Date.now() + total(); tm.running = true;
    api.autoStatus(isFocus(tm.mode)); run();
  });
  $('#tmFsClock').innerHTML = CLOCKS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
  $('#tmFsEdit').onclick = () => {
    $('#tmFsMinL').textContent = `${FS_KIND[tm.mode]} minutes`;
    $('#tmFsMin').max = isFocus(tm.mode) ? 240 : 120;
    $('#tmFsMin').value = Math.round(total() / 60e3);
    $('#tmFsClock').value = load('doo.clock', 'original');
    $('#tmFsStyle').innerHTML = $('#styleSel').innerHTML; $('#tmFsStyle').value = $('#styleSel').value;
    $('#tmFsTheme').innerHTML = $('#themeSel').innerHTML; $('#tmFsTheme').value = $('#themeSel').value;
    $('#tmFsBg').innerHTML = $('#bgSel').innerHTML; $('#tmFsBg').value = $('#bgSel').value;
    $('#tmFsPre').innerHTML = $('#preSel').innerHTML; $('#tmFsPre').value = $('#preSel').value;
    if (fsPanel() && !matchMedia('(pointer: coarse)').matches) (tm.sid ? $('#tmFsClock') : $('#tmFsMin')).focus({ preventScroll: true }); // phones: no keyboard until they tap the field
  };
  const setLook = (src, sel) => { $(sel).value = src.value; $(sel).dispatchEvent(new Event('change')); };
  $('#tmFsClock').onchange = e => setClock(e.target.value);
  $('#tmFsStyle').onchange = e => setLook(e.target, '#styleSel');
  $('#tmFsTheme').onchange = e => setLook(e.target, '#themeSel');
  $('#tmFsBg').onchange = e => setLook(e.target, '#bgSel');
  $('#tmFsPre').onchange = e => setLook(e.target, '#preSel'); // applies it, or opens New / Edit or delete
  $('#tmFsQuick').addEventListener('click', e => { const b = e.target.closest('[data-q]'); if (b) $('#tmFsMin').value = b.dataset.q; });
  $('#tmFsEditP').addEventListener('submit', async e => {
    e.preventDefault();
    const n = +$('#tmFsMin').value; if (!(n >= 1)) return $('#tmFsMin').focus();
    if (tm.running && !(await ask('Stop the running timer?'))) return;
    logElapsed();
    if (isFocus(tm.mode)) { setCust(n); tm = fresh('custom'); } else { setBrk(tm.mode, n); tm = fresh(tm.mode); }
    run(); api.autoStatus(false); fsPanel(false);
  });
  let taskSig = '';
  function renderTimerExtras() {
    const list = api.pool().filter(o => o.src !== 'fr' && markable(o.t) && !o.t.done).sort((a, b) => (a.t.due || '9999').localeCompare(b.t.due || '9999')).slice(0, 40);
    if (tm.task && !list.some(o => o.t.id === tm.task)) { const o = api.byId(tm.task); if (o) list.unshift(o); }
    const sig = list.map(o => o.t.id + o.t.name).join('|') + tm.task;
    if (sig !== taskSig) {
      taskSig = sig;
      $('#tmTask').innerHTML = '<option value="">Focusing on: anything</option>' + list.map(o => `<option value="${esc(o.t.id)}">${esc(o.t.name)}</option>`).join('');
      $('#tmTask').value = tm.task || '';
    }
    const f = store.prefs.focus || {}, [a] = weekOf(T.today);
    const today = f[ymd(T.today)] || 0, wk = Array.from({ length: 7 }, (_, i) => f[ymd(addD(a, i))] || 0).reduce((x, y) => x + y, 0);
    $('#tmToday').textContent = today || wk ? `Focused today: ${hm(today)} · this week: ${hm(wk)}` : '';
  }
  const hm = m => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ' ' + (m % 60) + 'm' : ''}` : m + ' min');
  run();


  // ---------- Hide-buttons eye (full-screen timer and clock) ----------
  // Tap the eye: every button fades so only the clock and background show. The eye itself fades after 4 s;
  // desktop: move the mouse near the bottom-right corner to bring it back; phones: swipe up from the lower part of the screen.
  function eyeFor(ov, onHide) {
    const eye = ov.querySelector('.fs-eye'); let t = 0, sy = null;
    const peek = () => {
      eye.classList.remove('gone'); clearTimeout(t);
      t = setTimeout(() => { if (!eye.matches(':hover') && document.activeElement !== eye) eye.classList.add('gone'); }, 4000);
    };
    const bare = on => {
      ov.classList.toggle('bare', on);
      eye.setAttribute('aria-pressed', String(on)); eye.setAttribute('aria-label', on ? 'Show buttons' : 'Hide buttons'); eye.title = on ? 'Show buttons' : 'Hide buttons';
      eye.querySelector('use').setAttribute('href', on ? '#i-eyeoff' : '#i-eye');
      if (on) onHide?.();
      peek();
    };
    eye.onclick = () => bare(!ov.classList.contains('bare'));
    eye.addEventListener('mouseleave', peek); eye.addEventListener('blur', peek);
    ov.addEventListener('mousemove', e => { if (innerWidth - e.clientX < 170 && innerHeight - e.clientY < 170) peek(); });
    ov.addEventListener('keydown', e => { if (e.key === 'Tab') peek(); });
    ov.addEventListener('touchstart', e => { const y = e.touches[0].clientY; sy = y > innerHeight * 0.55 ? y : null; }, { passive: true });
    ov.addEventListener('touchmove', e => { if (sy !== null && sy - e.touches[0].clientY > 36) { sy = null; peek(); } }, { passive: true });
    return { reset: () => bare(false), peek };
  }
  const tmEye = eyeFor(fs, () => fsPanel(false));

  // ---------- Clock widget ----------
  // Clock presets (synced in prefs.clocks): { id, n, tz, h24, sec, face, s, t, b }. 'sys' is Default (system): this device's own time zone.
  // s/t/b are an optional look (style, color theme, background) put on when you switch to that clock; '' keeps your current look.
  const SYS_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const SYS_24 = /h2[34]/.test(new Intl.DateTimeFormat([], { hour: 'numeric' }).resolvedOptions().hourCycle || '');
  const CK_MAX = 12, DEF = { id: 'sys', n: 'Default (system)', tz: '', h24: SYS_24, sec: false, face: 'digital', s: '', t: '', b: '' };
  const okFace = f => (WALL.some(([k]) => k === f) ? f : 'digital');
  function cps() {
    const a = Array.isArray(store.prefs.clocks) ? store.prefs.clocks : [], sys = a.find(x => x?.id === 'sys') || {};
    return [{ ...DEF, ...sys, id: 'sys', n: DEF.n, tz: '' }, ...a.filter(x => x && x.id !== 'sys' && x.n && x.tz).slice(0, CK_MAX)].map(p => ({ ...p, face: okFace(p.face) }));
  }
  const saveCps = list => store.setPrefs({ clocks: list.map(({ id, n, tz, h24, sec, face, s, t, b }) => ({ id, n, tz, h24: !!h24, sec: !!sec, face, s: s || '', t: t || '', b: b || '' })) });
  const curCk = () => { const id = load('doo.ckSel', 'sys'); return cps().find(p => p.id === id) || cps()[0]; };
  const tzOk = tz => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } };
  const city = tz => (tz || SYS_TZ).split('/').pop().replace(/_/g, ' ');
  const offOf = (tz, d = new Date()) => { try { return new Intl.DateTimeFormat('en', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(d).find(x => x.type === 'timeZoneName')?.value || ''; } catch { return ''; } };
  // Everything a face needs to show the time in a preset's zone
  function wallSt(p) {
    const tz = p.tz && tzOk(p.tz) ? p.tz : SYS_TZ, d = new Date();
    const P = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', second: '2-digit', hourCycle: p.h24 ? 'h23' : 'h12', weekday: 'short', day: '2-digit', month: 'short' }).formatToParts(d).map(x => [x.type, x.value]));
    const hh = p.h24 ? P.hour.padStart(2, '0') : String(+P.hour), mm = P.minute, ss = P.second, sec = !!p.sec;
    const ampm = p.h24 ? '' : (P.dayPeriod || '').toUpperCase(), name = p.id === 'sys' ? 'Local' : p.n;
    const wds = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const H = +P.hour % (p.h24 ? 24 : 12) + (!p.h24 && ampm === 'PM' ? 12 : 0);
    return {
      wall: true, sec, str: [hh, mm, ...(sec ? [ss] : [])].join(':'), pair: [hh, mm, ...(sec ? [ss] : [])], p: +ss / 60,
      h: H, m: +mm, s: +ss, ampm, name, wd: wds.indexOf(P.weekday), dow: P.weekday.toUpperCase(), dd: P.day, mon: P.month.toUpperCase(),
      lbl: `${P.weekday}, ${P.month} ${+P.day}${ampm ? ' · ' + ampm : ''}`, tzl: `${city(tz)} · ${offOf(tz, d)}`,
      say: `${hh}:${mm}${ampm ? ' ' + ampm : ''} in ${p.id === 'sys' ? 'your time zone' : p.n}, ${P.weekday} ${P.month} ${+P.day}`,
    };
  }
  const ckS = makeClock($('#ckClk'), true), ckF = makeClock($('#ckFsClk'), false);
  const cfs = $('#ckFs'), ckSec = $('.sps[data-s="clock"]');
  function tickClock() {
    const p = curCk(), showS = !sp.hidden && !ckSec.classList.contains('off') && !ckSec.querySelector('.sps-b').hidden;
    if (showS) { ckS.set(p.face); ckS.draw(wallSt(p)); }
    if (!cfs.hidden) {
      ckF.set(p.face); const st = wallSt(p); ckF.draw(st);
      const z = p.id !== 'sys' && p.n.toLowerCase() === city(p.tz).toLowerCase() ? st.tzl : `${p.id === 'sys' ? 'Local time' : p.n} · ${st.tzl}`; if ($('#ckFsZ').textContent !== z) $('#ckFsZ').textContent = z;
    }
  }
  // One tick a second, lined up with the clock's own second
  (function loop() { tickClock(); setTimeout(loop, 1000 - (Date.now() % 1000) + 8); })();
  // The Clock time dropdowns (sidebar and the Edit card): presets, then New / Edit or delete
  function drawCkSel() {
    const ps = cps(), cur = curCk();
    const html = ps.map(p => `<option value="${esc(p.id)}">${esc(p.id === 'sys' || p.n.toLowerCase() === city(p.tz).toLowerCase() ? p.n : `${p.n} · ${city(p.tz)}`)}</option>`).join('')
      + '<option disabled>──────────</option><option value="+new">＋ New clock preset…</option><option value="+manage">✎ Edit or delete clock presets…</option>';
    for (const el of [$('#ckSelS'), $('#ckSel')]) { if (el.innerHTML !== html) el.innerHTML = html; el.value = cur.id; }
    $$('#ckFmt [data-h24]').forEach(b => b.setAttribute('aria-pressed', String(!!cur.h24 === (b.dataset.h24 === '1'))));
    $$('#ckSec [data-sec]').forEach(b => b.setAttribute('aria-pressed', String(!!cur.sec === (b.dataset.sec === '1'))));
    $('#ckFace').value = cur.face;
    $('#ckFsNote').textContent = cur.id === 'sys' ? `Following this device: ${city(SYS_TZ)} · ${offOf(SYS_TZ)}` : `Follows ${city(cur.tz)} · ${offOf(cur.tz)}`;
    if (!$('#ckpDlg').hidden && $('#ckpDlg').open) drawCkList();
  }
  const look = (sel, v) => { if (v && $(sel).value !== v) { $(sel).value = v; $(sel).dispatchEvent(new Event('change')); } };
  function useCk(id, quiet) {
    const p = cps().find(x => x.id === id); if (!p) return;
    keep('doo.ckSel', id); look('#styleSel', p.s); look('#themeSel', normT(p.t)); look('#bgSel', p.b);
    drawCkSel(); tickClock(); syncCkLooks();
    if (!quiet) api.toast(p.id === 'sys' ? 'Clock: this device’s time' : `Clock: ${p.n}`);
  }
  function onCkSel(el) {
    const v = el.value; drawCkSel();
    if (v === '+new') return openCkEd(null);
    if (v === '+manage') return openCkList();
    if (v !== curCk().id) useCk(v);
  }
  $('#ckSelS').addEventListener('change', e => onCkSel(e.target));
  $('#ckSel').addEventListener('change', e => onCkSel(e.target));
  // Quick edits from the Edit card change the clock preset that's on
  const patchCur = patch => { const ps = cps(), i = ps.findIndex(p => p.id === curCk().id); ps[i] = { ...ps[i], ...patch }; saveCps(ps); drawCkSel(); tickClock(); };
  $('#ckFmt').addEventListener('click', e => { const b = e.target.closest('[data-h24]'); if (b) patchCur({ h24: b.dataset.h24 === '1' }); });
  $('#ckSec').addEventListener('click', e => { const b = e.target.closest('[data-sec]'); if (b) patchCur({ sec: b.dataset.sec === '1' }); });
  $('#ckFace').innerHTML = WALL.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
  $('#ckFace').onchange = e => patchCur({ face: e.target.value });
  // Looks: the app's style, color theme, background and look presets (same as the timer's Edit card)
  const ckLooks = [['#ckStyle', '#styleSel'], ['#ckTheme', '#themeSel'], ['#ckBg', '#bgSel'], ['#ckLook', '#preSel']];
  function syncCkLooks() { for (const [a, b] of ckLooks) { $(a).innerHTML = $(b).innerHTML; $(a).value = $(b).value; } }
  for (const [a, b] of ckLooks) $(a).onchange = e => { $(b).value = e.target.value; $(b).dispatchEvent(new Event('change')); setTimeout(syncCkLooks, 700); };

  // Full screen clock
  const ckPanel = open => { const p = $('#ckFsEditP'), show = open ?? p.hidden; p.hidden = !show; $('#ckFsEdit').setAttribute('aria-expanded', String(show)); return show; };
  const ckEye = eyeFor(cfs, () => ckPanel(false));
  let ckWake = null, ckBack = null;
  function ckOpen() {
    close(); ckBack = document.activeElement;
    cfs.hidden = false; document.body.classList.add('tmfs-on');
    api.bgfx(document.documentElement.dataset.bg, cfs);
    ckEye.reset(); drawCkSel(); tickClock();
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    navigator.wakeLock?.request('screen').then(w => { ckWake = w; }).catch(() => {});
    $('#ckFsX').focus();
  }
  function ckClose() {
    cfs.hidden = true; ckPanel(false); cfs.classList.remove('bare'); document.body.classList.remove('tmfs-on');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    ckWake?.release().catch(() => {}); ckWake = null;
    ckBack?.focus?.();
  }
  $('#ckFsGo').onclick = ckOpen;
  $('#ckFsX').onclick = ckClose;
  $('#ckFsEdit').onclick = () => { syncCkLooks(); drawCkSel(); if (ckPanel() && !matchMedia('(pointer: coarse)').matches) $('#ckSel').focus({ preventScroll: true }); fitCk(); };
  const fitCk = () => { if (!vv || cfs.hidden) return; cfs.style.setProperty('--vvh', vv.height + 'px'); cfs.style.setProperty('--vvt', vv.offsetTop + 'px'); };
  vv?.addEventListener('resize', fitCk); vv?.addEventListener('scroll', fitCk);
  cfs.addEventListener('pointerdown', e => { if (!e.target.closest('.tmfs-p,#ckFsEdit,.fs-eye')) ckPanel(false); });
  cfs.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
    e.preventDefault(); $('#ckFsEditP').hidden ? ckClose() : (ckPanel(false), $('#ckFsEdit').focus());
  });
  document.addEventListener('visibilitychange', () => { if (!cfs.hidden && !document.hidden && !ckWake) navigator.wakeLock?.request('screen').then(w => { ckWake = w; }).catch(() => {}); });
  $('#tmFsGo').addEventListener('click', () => tmEye.reset());

  // Clock presets card: Use, Edit, Delete (Default can be edited but not deleted or moved to another zone)
  function drawCkList() {
    const ps = cps(), cur = curCk();
    $('#ckpNew').disabled = ps.length > CK_MAX;
    $('#ckpList').innerHTML = ps.map(p => {
      const on = p.id === cur.id, st = wallSt(p);
      return `<div class="pre-it ckp-it${on ? ' on' : ''}" role="listitem">`
        + `<span class="ckp-t" aria-hidden="true">${esc(st.pair.slice(0, 2).join(':'))}<small>${esc(st.ampm)}</small></span>`
        + `<div class="pre-tx"><b>${esc(p.n)}${on ? ' <small class="pre-on">On now</small>' : ''}</b><small>${esc(st.tzl)} · ${esc(CLOCKS.find(([k]) => k === p.face)?.[1] || '')}${p.s || p.t || p.b ? ' · own look' : ''}</small></div>`
        + `<div class="pre-act"><button type="button" class="btn sm" data-cuse="${esc(p.id)}"${on ? ' disabled' : ''}>Use</button>`
        + `<button type="button" class="ic" data-cedit="${esc(p.id)}" aria-label="Edit ${esc(p.n)}" title="Edit"><svg aria-hidden="true"><use href="#i-pen"/></svg></button>`
        + (p.id === 'sys' ? '<span class="ckp-lock" title="Default can\'t be deleted" aria-hidden="true"></span>'
          : `<button type="button" class="ic pre-del" data-cdel="${esc(p.id)}" aria-label="Delete ${esc(p.n)}" title="Delete"><svg aria-hidden="true"><use href="#i-trash"/></svg></button>`) + '</div></div>';
    }).join('');
  }
  function openCkList() { drawCkList(); api.show($('#ckpDlg')); }
  $('#ckpNew').onclick = () => openCkEd(null);
  $('#ckpList').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.cuse) { useCk(b.dataset.cuse); drawCkList(); }
    else if (b.dataset.cedit) openCkEd(b.dataset.cedit);
    else if (b.dataset.cdel) {
      const ps = cps(), p = ps.find(x => x.id === b.dataset.cdel); if (!p) return;
      const i = ps.indexOf(p), was = curCk().id === p.id;
      if (was) keep('doo.ckSel', 'sys');
      saveCps(ps.filter(x => x.id !== p.id)); drawCkSel(); drawCkList(); tickClock();
      api.toast(`Clock preset “${p.n}” deleted`, { label: 'Undo', fn: () => {
        const now = cps().filter(x => x.id !== p.id); now.splice(Math.min(i, now.length), 0, p); saveCps(now);
        if (was) keep('doo.ckSel', p.id);
        drawCkSel(); drawCkList(); tickClock();
      } });
    }
  });
  // Editor: name and time zone (not for Default), format, seconds, clock face and an optional look
  let ckEd = null, tzList = null;
  const tzAll = () => tzList || (tzList = (Intl.supportedValuesOf?.('timeZone') || [SYS_TZ, 'UTC']).map(tz => ({ tz, c: city(tz), r: tz.split('/')[0], o: offOf(tz) })).sort((a, b) => a.c.localeCompare(b.c)));
  function drawTz(keepSel) {
    const q = $('#ckpQ').value.trim().toLowerCase(), cur = keepSel ?? $('#ckpTz').value;
    const hits = tzAll().filter(z => !q || z.tz.toLowerCase().replace(/_/g, ' ').includes(q) || z.o.toLowerCase().includes(q)).slice(0, 250);
    if (cur && !hits.some(z => z.tz === cur)) { const z = tzAll().find(x => x.tz === cur); if (z) hits.unshift(z); }
    $('#ckpTz').innerHTML = hits.length ? hits.map(z => `<option value="${esc(z.tz)}">${esc(z.c)} · ${esc(z.r.replace(/_/g, ' '))} · ${esc(z.o)}</option>`).join('') : '<option value="" disabled>No match. Try a bigger city nearby</option>';
    $('#ckpTz').value = cur && hits.some(z => z.tz === cur) ? cur : hits[0]?.tz || '';
  }
  const keepOpt = (sel, label) => `<option value="">${label}</option>` + $(sel).innerHTML;
  function ckDraft() { return { id: ckEd?.id || 'new', n: $('#ckpName').value.trim() || 'Untitled', tz: ckEd?.id === 'sys' ? '' : $('#ckpTz').value, h24: $('#ckpFmt').value === '1', sec: $('#ckpSec').value === '1', face: $('#ckpFace').value, s: $('#ckpSt').value, t: $('#ckpTh').value, b: $('#ckpBg').value }; }
  function drawCkPrev() {
    const p = ckDraft(); if (!p.tz && p.id !== 'sys') return ($('#ckpPrev').textContent = 'Pick a time zone');
    const st = wallSt(p);
    $('#ckpPrev').innerHTML = `<b>${esc(st.str)}</b><small>${esc(st.ampm)}</small><span>${esc(p.id === 'sys' ? 'Default (system)' : p.n)} · ${esc(st.tzl)}</span>`;
  }
  function openCkEd(id) {
    const ps = cps(), p = id ? ps.find(x => x.id === id) : null;
    if (!p && ps.length > CK_MAX) return api.toast(`You can keep up to ${CK_MAX} clock presets. Delete one first.`);
    ckEd = p; const d = p || { ...DEF, id: '', n: '', tz: SYS_TZ, face: curCk().face, h24: curCk().h24 };
    $('#ckpEdT').textContent = !p ? 'New clock preset' : p.id === 'sys' ? 'Edit Default (system)' : 'Edit clock preset';
    $('#ckpOk').textContent = p ? 'Save changes' : 'Save preset';
    $('#ckpWhere').hidden = p?.id === 'sys';
    $('#ckpName').value = d.n; $('#ckpQ').value = ''; drawTz(d.tz || SYS_TZ);
    $('#ckpFmt').value = d.h24 ? '1' : '0'; $('#ckpSec').value = d.sec ? '1' : '0';
    $('#ckpFace').innerHTML = WALL.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join(''); $('#ckpFace').value = d.face;
    $('#ckpSt').innerHTML = keepOpt('#styleSel', 'Keep my current style'); $('#ckpSt').value = d.s || '';
    $('#ckpTh').innerHTML = keepOpt('#themeSel', 'Keep my current color theme'); $('#ckpTh').value = normT(d.t) || '';
    $('#ckpBg').innerHTML = keepOpt('#bgSel', 'Keep my current background'); $('#ckpBg').value = d.b || '';
    $('#ckpForm .err').textContent = ''; drawCkPrev();
    api.show($('#ckpEdDlg'));
    if (!matchMedia('(pointer: coarse)').matches) (p?.id === 'sys' ? $('#ckpFmt') : $('#ckpName')).focus();
  }
  $('#ckpQ').addEventListener('input', () => { drawTz($('#ckpQ').value.trim() ? '' : undefined); drawCkPrev(); }); // a search picks its best match
  for (const id of ['#ckpTz', '#ckpFmt', '#ckpSec', '#ckpFace', '#ckpSt', '#ckpTh', '#ckpBg']) $(id).addEventListener('change', drawCkPrev);
  $('#ckpName').addEventListener('input', drawCkPrev);
  setInterval(() => { if ($('#ckpEdDlg').open) drawCkPrev(); if ($('#ckpDlg').open) drawCkList(); }, 1000);
  $('#ckpForm').addEventListener('submit', e => {
    e.preventDefault();
    const err = $('#ckpForm .err'), ps = cps(), d = ckDraft(), sys = ckEd?.id === 'sys';
    if (!sys) {
      d.n = $('#ckpName').value.replace(/\s+/g, ' ').trim();
      if (!d.n) { err.textContent = 'Give your clock a name.'; return $('#ckpName').focus(); }
      if (ps.some(p => p.id !== ckEd?.id && p.n.toLowerCase() === d.n.toLowerCase())) { err.textContent = 'You already have a clock with that name.'; return $('#ckpName').focus(); }
      if (!d.tz || !tzOk(d.tz)) { err.textContent = 'Pick a time zone.'; return $('#ckpQ').focus(); }
    }
    if (ckEd) { const i = ps.findIndex(p => p.id === ckEd.id); ps[i] = { ...ps[i], ...d, id: ckEd.id, n: sys ? DEF.n : d.n, tz: sys ? '' : d.tz }; }
    else { if (ps.length > CK_MAX) return (err.textContent = `You can keep up to ${CK_MAX} clock presets. Delete one first.`); ps.push({ ...d, id: Math.random().toString(36).slice(2, 10) }); }
    saveCps(ps); api.close($('#ckpEdDlg'));
    const id = ckEd ? ckEd.id : ps[ps.length - 1].id;
    if (!ckEd || ckEd.id === curCk().id) useCk(id, true); // a new clock goes on right away; editing the one that's on updates it
    drawCkSel(); if ($('#ckpDlg').open) drawCkList();
    api.toast(ckEd ? `“${sys ? 'Default (system)' : d.n}” updated` : `Clock “${d.n}” saved and on`);
  });
  drawCkSel();

  // This week: finished, on time, busiest day, focus
  function renderStats() {
    const [a] = weekOf(T.today), days = Array.from({ length: 7 }, (_, i) => addD(a, i)), ks = days.map(ymd);
    const log = (store.prefs.log || []).filter(x => x.d >= ks[0] && x.d <= ks[6]);
    const due = log.filter(x => x.due), onTime = due.filter(x => x.d <= x.due).length;
    const per = ks.map(k => log.filter(x => x.d === k).length), max = Math.max(1, ...per);
    const busy = days.map(d => api.pool().filter(o => o.src !== 'fr' && markable(o.t) && occs(o.t, d, d, 1).length).length), bi = busy.indexOf(Math.max(...busy));
    const f = store.prefs.focus || {}, focus = ks.reduce((s, k) => s + (f[k] || 0), 0);
    const tile = (n, l) => `<div class="stat"><b>${n}</b><small>${l}</small></div>`;
    $('#stats').innerHTML = tile(log.length, 'finished') + tile(due.length ? Math.round(onTime / due.length * 100) + '%' : '—', 'on time')
      + tile(busy[bi] ? fmt(days[bi], { weekday: 'short' }) : '—', busy[bi] ? `busiest (${busy[bi]})` : 'busiest day') + tile(focus ? hm(focus) : '0', 'focused');
    $('#wbars').innerHTML = per.map((n, i) => `<div class="wb${+days[i] === +T.today ? ' now' : ''}" title="${n} finished on ${fmt(days[i], { weekday: 'long' })}"><i style="height:${Math.round(n / max * 100)}%"></i><span>${DOW[i][0]}</span></div>`).join('');
  }

  // Archive
  function renderArch() {
    const list = api.archived().sort((x, y) => (y.t.doneTs || 0) - (x.t.doneTs || 0));
    $('#archN').textContent = list.length;
    $('#spArch').innerHTML = list.length ? list.slice(0, 40).map(o => row(o, o.t.due ? parse(o.t.due) : null, `<button class="ic okb" data-unarch="${esc(api.keyOf(o))}" aria-label="Restore ${esc(o.t.name)}" title="Restore">↩</button>`)).join('')
      : '<p class="hint left">Nothing archived yet.</p>';
  }

  function render() {
    if (!isOpen() && sp.hidden) return;
    api.sbBoxes?.();
    renderProgress(); renderStats(); renderMini(); renderFilters(); renderDue(); renderCd(); renderArch(); renderFriends(); renderTimerExtras(); drawTimer(); drawCkSel(); tickClock();
  }
  return { render, open, close, isOpen: () => !sp.hidden, joinSession, session: () => (tm.sid && tm.running ? tm : null) };
}
