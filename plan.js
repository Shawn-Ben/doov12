// Planning tools: quick add, week time grid, drag to reschedule, calendar compare, export / backup
import { store } from './store.js';
import { social } from './social.js';
import { parseQuick, quickBits } from './quick.js';
import { buildICS } from './ics.js';
import {
  $, $$, esc, ymd, parse, addD, diff, fmt, fmtTime, T, occs, doneAt, tone, evColor, label, catOf, SHORT, DOW, timeSpan, endTime, newId, markable,
 ask, spanList, spanAt, spanText, fixedDays, shiftDue } from './util.js';

export function initPlan(api) {
  const { S, toast, oops, show, close, busy } = api;

  /* ---------- Quick add ---------- */
  const quick = (qa, qprev, after) => {
  qa.q.addEventListener('input', () => {
    const v = qa.q.value.trim();
    if (!v) return (qprev.hidden = true);
    const q = parseQuick(v, T.today), bits = quickBits(q);
    qprev.hidden = false;
    qprev.innerHTML = `<b>${esc(q.name || '…')}</b>` + bits.map(b => `<span>${esc(b)}</span>`).join('');
  });
  qa.addEventListener('submit', e => {
    e.preventDefault();
    const v = qa.q.value.trim(); if (!v) return qa.q.focus();
    const q = parseQuick(v, T.today);
    if (!q.name) return toast('Add a name, like "math quiz fri 3pm"');
    const ev = q.type === 'Birthday' ? 'birthday' : q.type === 'Holiday' ? 'holiday' : '';
    const due = q.due || (S.sec === 'today' ? ymd(T.today) : S.sec === 'tasks' && S.range === 'day' ? ymd(S.dd) : '');
    const t = api.newTask({
      name: q.name.slice(0, 80), type: q.type || 'Activity', event: ev, due, time: q.time,
      repeat: due ? (ev === 'birthday' && q.repeat === 'never' ? 'yearly' : q.repeat) : 'never', days: q.days, every: q.every, priority: q.priority,
    });
    store.put(t);
    qa.reset(); qprev.hidden = true; after?.();
    toast(`Added "${t.name}"${due ? ' · ' + fmt(parse(due), SHORT) : ''}`, { label: 'Edit', fn: () => { const o = api.byId(t.id); if (o) api.openForm(o); } });
  });
  };
  quick($('#qaForm'), $('#qaPrev'));
  quick($('#adQa'), $('#adPrev'), () => api.close($('#adDlg'))); // the + menu

  /* ---------- Week time grid ---------- */
  const HH = 46, DAY = 1440; // HH: px per hour
  const toMin = hm => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
  // el: the grid to draw into (#tg on Tasks, #ctg for the Calendar's week time grid, #ptg on Plans)
  // opts.head(d, i): a day's header; opts.scroll: the minute it first opens at (default an hour before now)
  function renderGrid(list, a, b, el = $('#tg'), opts = {}) {
    const N = diff(b, a) + 1, days = Array.from({ length: N }, (_, i) => addD(a, i));
    el.style.setProperty('--n', N); el.classList.toggle('day1', N === 1);
    const timed = [], allDay = days.map(() => []), bars = [];
    // One entry per occurrence (repeats show on each day); a multi-day span is one bar across its days
    for (const x of list) {
      for (const sp of spanList(x.t)) {
        if (sp.e === sp.f || sp.e < ymd(days[0]) || sp.f > ymd(days[N - 1])) continue;
        const f = parse(sp.f), e = parse(sp.e), i0 = Math.max(0, diff(f, days[0])), i1 = Math.min(N - 1, diff(e, days[0]));
        bars.push({ ...x, d: f, sp, i: i0, i1, cl: f < days[0], cr: e > days[N - 1], done: markable(x.t) && doneAt(x.t, f) });
      }
      for (const d of occs(x.t, days[0], days[N - 1], N)) {
        const sp = spanAt(x.t, d); if (sp && sp.e > sp.f) continue; // drawn as a bar
        const i = diff(d, days[0]), done = markable(x.t) && doneAt(x.t, d), e = { ...x, d, done, i };
        if (/^\d{2}:\d{2}$/.test(x.t.time || '')) {
          // A task that runs past midnight stops at the bottom of its day (ov: the minutes it spills into the next)
          const s = toMin(x.t.time), full = +x.t.dur || 30, ov = Math.max(0, s + full - DAY);
          timed.push({ ...e, s, len: Math.max(20, full - ov), ov });
        } else allDay[i].push(e);
      }
      // ...and the part after midnight shows at the top of the next day (including from the day before the grid)
      const s0 = /^\d{2}:\d{2}$/.test(x.t.time || '') ? toMin(x.t.time) : 0;
      if (s0 && s0 + (+x.t.dur || 0) > DAY) {
        for (const d of occs(x.t, addD(days[0], -1), addD(days[N - 1], -1), N + 1)) {
          const sp = spanAt(x.t, d); if (sp && sp.e > sp.f) continue;
          timed.push({ ...x, d, done: markable(x.t) && doneAt(x.t, d), i: diff(d, days[0]) + 1, s: 0, len: Math.max(20, s0 + +x.t.dur - DAY), tail: true });
        }
      }
    }
    const h0 = 0, h1 = 24; // always the whole day, 12 AM to midnight (it opens scrolled to about an hour before now)
    // Side-by-side columns for overlapping items
    for (let i = 0; i < N; i++) {
      const col = timed.filter(e => e.i === i).sort((x, y) => x.s - y.s);
      let group = [], end = -1;
      const flush = () => { const lanes = []; group.forEach(e => { let k = lanes.findIndex(l => l <= e.s); if (k < 0) k = lanes.length; lanes[k] = e.s + e.len; e.k = k; }); group.forEach(e => (e.n = lanes.length)); group = []; };
      for (const e of col) { if (e.s >= end) flush(); group.push(e); end = Math.max(end, e.s + e.len); }
      flush();
    }
    const nowM = new Date().getHours() * 60 + new Date().getMinutes();
    // Items you can reschedule get .mv, a keyboard hint, and (timed ones) top/bottom edges to stretch with a mouse
    const mvA = e => (api.drag?.why(e) ? '' : ' aria-keyshortcuts="Shift+ArrowUp Shift+ArrowDown Shift+ArrowLeft Shift+ArrowRight Control+Shift+ArrowUp Control+Shift+ArrowDown" aria-description="Drag to move it. Drag the top or bottom edge to change the time. Keyboard: Shift and arrow keys move it, Control Shift up or down changes the end time."');
    const blk = e => {
      const k = tone(e.t), top = (e.s - h0 * 60) / 60 * HH, h = Math.max(22, e.len / 60 * HH - 2), mv = !e.tail && !api.drag?.why(e);
      const when = timeSpan(e.t), sub = e.tail ? `till ${fmtTime(endTime(e.t.time, e.t.dur))}` : when;
      return `<button class="plain tgb p${e.p}${k ? ' t-' + k : ''}${e.done ? ' done' : ''}${h < 40 ? ' one' : ''}${mv ? ' mv' : ''}${e.ov ? ' ov' : ''}${e.tail ? ' tail' : ''} src-${e.src}" data-k="${esc(api.keyOf(e))}" data-o="${ymd(e.d)}" data-s="${e.s}" data-len="${e.len}" data-i="${e.i}"${e.ov ? ` data-ov="${e.ov}"` : ''}${e.tail ? '' : mvA(e)} style="top:${top}px;height:${h}px;left:calc(${e.k} * 100% / ${e.n});width:calc(100% / ${e.n} - 2px)${k === 'ev-custom' ? ';--evc:' + evColor(e.t) : ''}" title="${esc(e.t.name)} · ${esc(when)}">${mv ? '<i class="tg-rz top" aria-hidden="true"></i>' : ''}<b>${esc(e.t.name)}</b><small${+e.t.dur > 0 && !e.tail ? ' class="rg"' : ''}>${esc(sub)}</small>${mv ? '<i class="tg-rz bot" aria-hidden="true"></i>' : ''}</button>`;
    };
    let h = `<div class="tg-top"><div class="tg-h"><span></span>${days.map((d, i) => (opts.head ? opts.head(d, i) : `<span class="${+d === +T.today ? 'now' : ''}">${DOW[d.getDay()]}<b>${d.getDate()}</b></span>`)).join('')}</div>`;
    // Bars take lanes on top of the All day row (first come, first lane), then each day's own items sit below them
    bars.sort((x, y) => x.i - y.i || y.i1 - x.i1);
    const lanes = []; bars.forEach(b => { let k = lanes.findIndex(l => l < b.i); if (k < 0) k = lanes.length; lanes[k] = b.i1; b.lane = k; });
    const L = lanes.length;
    const bar = b => {
      const k = tone(b.t), mv = !api.drag?.why(b), days2 = diff(parse(b.sp.e), parse(b.sp.f)) + 1;
      const when = `${spanText(b.sp)}${b.t.time ? ' · ' + fmtTime(b.t.time) : ''}`;
      return `<button class="plain tga tgs p${b.p}${k ? ' t-' + k : ''}${b.done ? ' done' : ''}${mv ? ' mv' : ''}${b.cl ? ' cl' : ''}${b.cr ? ' cr' : ''} src-${b.src}" data-k="${esc(api.keyOf(b))}" data-o="${b.sp.f}" data-i="${b.i}"${mvA(b)}`
        + ` style="grid-column:${b.i + 2} / ${b.i1 + 3};grid-row:${b.lane + 1}${k === 'ev-custom' ? ';--evc:' + evColor(b.t) : ''}" title="${esc(b.t.name)} · ${esc(when)} (${days2} days)">`
        + `${b.cl ? '<i aria-hidden="true">‹</i>' : ''}<b>${esc(b.t.name)}</b><small>${esc(when)}</small>${b.cr ? '<i aria-hidden="true">›</i>' : ''}</button>`;
    };
    h += `<div class="tg-ad${L ? ' has-bars' : ''}"><span class="tg-l"${L ? ` style="grid-row:1 / ${L + 2}"` : ''}>All day</span>${bars.map(bar).join('')}${allDay.map((l, i) => `<div${L ? ` style="grid-row:${L + 1};grid-column:${i + 2}"` : ''}>${l.map(e => { const k = tone(e.t); return `<button class="plain tga p${e.p}${k ? ' t-' + k : ''}${e.done ? ' done' : ''}${api.drag?.why(e) ? '' : ' mv'} src-${e.src}" data-k="${esc(api.keyOf(e))}" data-o="${ymd(e.d)}" data-i="${e.i}"${mvA(e)}${k === 'ev-custom' ? ` style="--evc:${evColor(e.t)}"` : ''}>${esc(e.t.name)}</button>`; }).join('')}</div>`).join('')}</div></div>`;
    h += `<div class="tg-b" style="height:${(h1 - h0) * HH}px"><div class="tg-hrs">${Array.from({ length: h1 - h0 }, (_, i) => `<span style="top:${i * HH}px">${fmtTime(`${h0 + i}:00`).replace(':00', '')}</span>`).join('')}</div>`;
    h += days.map((d, i) => `<div class="tg-c${+d === +T.today ? ' now' : ''}">${+d === +T.today && nowM >= h0 * 60 && nowM <= h1 * 60 ? `<i class="tg-now" style="top:${(nowM - h0 * 60) / 60 * HH}px"></i>` : ''}${timed.filter(e => e.i === i).map(blk).join('')}</div>`).join('');
    h += '</div>';
    el.innerHTML = h;
    Object.assign(el.dataset, { a: ymd(days[0]), n: N, h0, h1 });
    if (el.id === 'tg') $('#empty').hidden = list.length > 0;
    const w = el.parentElement;
    if (!w.dataset.scrolled) { w.dataset.scrolled = '1'; const at = opts.scroll ?? nowM - 60; requestAnimationFrame(() => { w.scrollTop = Math.max(0, (at / 60 - h0) * HH); }); }
    api.drag?.decorate(el);
  }
  $('#tg').addEventListener('click', e => { if (api.drag?.busy()) return; const b = e.target.closest('[data-k]'); if (b) api.openTask(b.dataset.k, b.dataset.o); });

  /* ---------- Drag a calendar day onto another day ---------- */
  const cal = $('#calGrid');
  let dr = null, justDropped = 0;
  // A day in the Week or Month view, or a date in the Year view
  const DAYS = '.day, .yd';
  const dayEl = (x, y) => document.elementFromPoint(x, y)?.closest?.('#calGrid .day, #calGrid .yd');
  const dateOf = el => parse(el.dataset.date);
  const movable = d => api.pool().filter(api.fPass).filter(o => o.src !== 'fr' && o.t.due === ymd(d) && !fixedDays(o.t) && (!o.t.done || !markable(o.t)));
  const fixed = d => api.pool().filter(api.fPass).filter(o => o.src !== 'fr' && fixedDays(o.t) && occs(o.t, d, d, 1).length && !doneAt(o.t, d));
  // chip: a single task in the Week view (moves just that one)
  function start(el, x, y, chip) {
    const from = dateOf(el);
    let list;
    if (chip) {
      const o = api.byKey(chip.dataset.k), why = api.drag.why(o || { src: chip.dataset.k.split(':')[0] }, true);
      if (why) { toast(why); return false; }
      list = [o]; el = chip;
    } else {
      list = movable(from);
      if (!list.length) { if (fixed(from).length) toast("Repeating tasks keep their days. Edit the task to change them."); return false; }
    }
    dr = { from, el, list, over: null, ghost: document.createElement('div') };
    dr.ghost.className = 'drag-ghost'; dr.name = list.length === 1 ? list[0].t.name : `${list.length} tasks`; dr.ghost.textContent = dr.name;
    document.body.appendChild(dr.ghost); el.classList.add('lifted'); document.body.classList.add('dragging');
    navigator.vibrate?.(15); move(x, y); return true;
  }
  function move(x, y) {
    if (!dr) return;
    dr.ghost.style.transform = `translate(${x + 12}px, ${y - 30}px)`;
    const t = dayEl(x, y);
    if (t !== dr.over) {
      dr.over?.classList.remove('drop'); dr.over = t && t !== dr.el ? t : null; dr.over?.classList.add('drop');
      const to = dr.over && dateOf(dr.over); // live preview of where it lands
      dr.ghost.textContent = to && +to !== +dr.from ? `${dr.name} → ${fmt(to, { weekday: 'short', month: 'short', day: 'numeric' })}` : dr.name;
    }
  }
  function end(cancel) {
    if (!dr) return;
    const { over, from, list, el, ghost } = dr; dr = null; justDropped = Date.now();
    ghost.remove(); el.classList.remove('lifted'); over?.classList.remove('drop'); document.body.classList.remove('dragging');
    if (cancel || !over) return;
    const to = dateOf(over); if (+to === +from) return;
    if (list.length === 1) return moveTasks(list, to);
    openMove(list, from, to);
  }
  async function moveTasks(list, to) {
    const due = ymd(to), prev = list.map(o => [o, o.t.due]);
    let ok = 0; for (const o of list) if (await api.saveTask(o, shiftDue(o.t, due))) ok++; // multi-day tasks move whole
    if (!ok) return;
    toast(`Moved ${ok === 1 ? `"${list[0].t.name}"` : ok + ' tasks'} to ${fmt(to, SHORT)}`, { label: 'Undo', fn: async () => {
      for (const [o, d] of prev) { const cur = api.byId(o.t.id); if (cur) await api.saveTask(cur, shiftDue(cur.t, d)); }
      toast('Moved back');
    } });
  }
  // More than one task on that day: pick which ones move
  let mv = null;
  function openMove(list, from, to) {
    mv = { list, to };
    $('#moveSub').textContent = `${fmt(from, SHORT)} → ${fmt(to, SHORT)}`;
    $('#moveList').innerHTML = list.map((o, i) => `<label class="chk left"><input type="checkbox" data-i="${i}" checked><span>${esc(o.t.name)} <small>· ${esc(label(o.t))}</small></span></label>`).join('');
    const n = fixed(from).length;
    $('#moveNote').textContent = n ? `${n} repeating task${n > 1 ? 's' : ''} on this day stay${n > 1 ? '' : 's'} put. Edit ${n > 1 ? 'them' : 'it'} to change the schedule.` : '';
    show($('#moveDlg'));
  }
  $('#moveGo').onclick = async () => {
    const pickd = $$('#moveList input:checked').map(i => mv.list[+i.dataset.i]);
    close($('#moveDlg')); if (pickd.length) moveTasks(pickd, mv.to);
  };
  // Touch: press and hold, then drag. Mouse: drag right away.
  let hold = null, t0 = null;
  cal.addEventListener('touchstart', e => {
    const el = e.target.closest(DAYS), chip = e.target.closest('.wkc[data-k]'); if (!el || e.touches.length > 1) return;
    const { clientX: x, clientY: y } = e.touches[0]; t0 = { x, y };
    clearTimeout(hold); hold = setTimeout(() => { hold = null; start(el, x, y, chip); }, 420);
  }, { passive: true });
  cal.addEventListener('touchmove', e => {
    const { clientX: x, clientY: y } = e.touches[0];
    if (dr) { e.preventDefault(); move(x, y); return; }
    if (hold && t0 && Math.hypot(x - t0.x, y - t0.y) > 10) { clearTimeout(hold); hold = null; }
  }, { passive: false });
  cal.addEventListener('touchend', e => { clearTimeout(hold); hold = null; if (dr) { e.preventDefault(); const c = e.changedTouches[0]; move(c.clientX, c.clientY); end(); } });
  cal.addEventListener('touchcancel', () => { clearTimeout(hold); hold = null; end(true); });
  let md = null;
  cal.addEventListener('mousedown', e => { if (e.button) return; const el = e.target.closest(DAYS); if (el) md = { el, chip: e.target.closest('.wkc[data-k]'), x: e.clientX, y: e.clientY }; });
  addEventListener('mousemove', e => {
    if (dr) return move(e.clientX, e.clientY);
    if (md && Math.hypot(e.clientX - md.x, e.clientY - md.y) > 8) { const m = md; md = null; start(m.el, e.clientX, e.clientY, m.chip); }
  });
  addEventListener('mouseup', () => { md = null; if (dr) end(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && dr) end(true); });
  const dragging = () => !!dr || Date.now() - justDropped < 400;

  /* ---------- Compare calendars with a friend ---------- */
  function compare(fid) {
    if (S.cmp && S.cmp !== fid) social.watch(S.cmp, false);
    S.cmp = fid || null;
    $('#cmpBar').hidden = !fid; $('#cmpStop').setAttribute('aria-checked', String(!!fid));
    if (!fid) { if (S.sec === 'calendar') api.render(); return; }
    if (!social.s?.inbound.get(fid)?.share) { S.cmp = null; $('#cmpBar').hidden = true; return toast(`${api.fname(fid)} isn't sharing tasks with you, so there's nothing to compare yet.`); }
    social.watch(fid, true);
    $('#cmpTxt').textContent = `Comparing with ${api.fname(fid)}`; $('#cmpWho').textContent = api.fname(fid);
    api.setSec('calendar');
  }
  $('#cmpStop').onclick = () => compare(null); // the switch in the bar turns compare off (the bar then hides)
  function cmpDays(a, b) {
    const fid = S.cmp; if (!fid || !social.s) return null;
    const me = new Set(), them = new Set();
    for (const o of api.pool()) if (o.src !== 'fr') for (const d of occs(o.t, a, b, 31)) if (!doneAt(o.t, d)) me.add(d.getDate());
    for (const t of social.s.ftasks.get(fid) || []) if (!t.archived) for (const d of occs(t, a, b, 31)) if (!doneAt(t, d)) them.add(d.getDate());
    return { me, them, p: social.s.profiles.get(fid) };
  }

  /* ---------- Export & backup ---------- */
  const dl = (name, text, type) => { const u = URL.createObjectURL(new Blob([text], { type })), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30e3); };
  const mine = () => api.pool(true).filter(o => o.src !== 'fr').map(o => o.t);
  async function openExport() {
    $('#feedBox').hidden = true;
    show($('#expDlg'));
    const { serverCfg } = await import('./auth.js');
    if (social.on && (await serverCfg()).server) { $('#feedBox').hidden = false; showFeed(await social.feed().catch(() => '')); }
  }
  const feedUrl = tok => (tok ? `${location.origin}/api/ics?u=${encodeURIComponent(S.user.uid)}&k=${tok}` : '');
  function showFeed(tok) {
    $('#feedUrl').value = feedUrl(tok); $('#feedUrl').placeholder = 'No link yet';
    $('#feedMake').hidden = !!tok; $('#feedCopy').hidden = $('#feedOpen').hidden = $('#feedReset').hidden = !tok;
    $('#feedOpen').href = tok ? feedUrl(tok).replace(/^https?:/, 'webcal:') : '#';
  }
  const tokNew = () => [...crypto.getRandomValues(new Uint8Array(24))].map(b => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[b % 62]).join('');
  $('#feedMake').onclick = () => busy($('#feedMake'), async () => { const t = tokNew(); try { await social.setFeed(t); showFeed(t); } catch { oops(); } });
  $('#feedReset').onclick = async () => { if (!(await ask('Reset the link? Calendars using the old link stop updating.'))) return; busy($('#feedReset'), async () => { const t = tokNew(); try { await social.setFeed(t); showFeed(t); toast('New link made'); } catch { oops(); } }); };
  $('#feedCopy').onclick = () => navigator.clipboard?.writeText($('#feedUrl').value).then(() => toast('Link copied'), () => $('#feedUrl').select());
  $('#expIcs').onclick = () => { dl('bukas-tasks.ics', buildICS(mine(), { name: `Bukas · ${S.user.name}`, host: location.host }), 'text/calendar'); toast('Calendar file downloaded'); };
  // Settings in a backup: everything except the picture (too big) and which Inbox rows were seen
  const SKIP = ['pic', 'ibx'], backPrefs = p => Object.fromEntries(Object.entries(p || {}).filter(([k, v]) => /^[a-z]\w{0,20}$/i.test(k) && !SKIP.includes(k) && v != null));
  // Put a backup's settings back beside what's here: lists are joined, and what you have now wins
  const idOf = x => (x && typeof x === 'object' ? (x.id ? x.id + '|' + (x.o ?? '') : String(x.name ?? x.n ?? JSON.stringify(x)).toLowerCase()) : String(x));
  const CAPS = { types: 50, circles: 30, looks: 12, cds: 30, ftypes: 12, log: 400, rems: 30 };
  function joinPrefs(now, old) {
    const out = {};
    for (const [k, v] of Object.entries(backPrefs(old))) {
      const c = now[k];
      if (c == null) out[k] = v;
      else if (Array.isArray(c) && Array.isArray(v)) {
        const have = new Set(c.map(idOf)), add = v.filter(x => !have.has(idOf(x))); if (!add.length) continue;
        out[k] = k === 'log' ? [...add, ...c].slice(-CAPS.log) : [...c, ...add].slice(0, CAPS[k] || 500);
      } else if (typeof c === 'object' && typeof v === 'object' && !Array.isArray(c) && !Array.isArray(v)) {
        if (Object.keys(v).some(x => !(x in c))) out[k] = { ...v, ...c };
      }
    }
    return out;
  }
  $('#expJson').onclick = () => {
    const p = store.prefs;
    dl(`bukas-backup-${ymd(T.today)}.json`, JSON.stringify({ app: 'doo', v: 2, at: new Date().toISOString(), user: S.user.name, tasks: S.tasks, prefs: backPrefs(p),
      folders: social.on ? (social.s.folders || []).filter(f => f.owner === S.user.uid) : [], counters: social.on ? (social.s.counters || []).filter(c => c.owner === S.user.uid) : [],
      money: api.fin.money.all(), bills: social.on ? [] : api.fin.localBills.all() }, null, 1), 'application/json');
    toast('Backup downloaded');
  };
  // Folders, day counters and the money log: only the ones that aren't here anymore. They come back private.
  async function restoreMore(j) {
    const s = social.s, me = S.user.uid, arr = k => (Array.isArray(j[k]) ? j[k] : []).filter(x => x && typeof x.id === 'string' && /^[\w-]{1,80}$/.test(x.id)).slice(0, 5000);
    const todo = [], miss = (k, have) => { const h = new Set(have.map(x => x.id)); return arr(k).filter(x => !h.has(x.id)); };
    if (social.on) {
      miss('folders', s.folders).forEach(f => todo.push(() => social.putFolder({ ...f, owner: me, members: [me] })));
      miss('counters', s.counters).filter(c => api.isFriend(c.friend)).forEach(c => todo.push(() => social.putCounter({ ...c, owner: me, members: [me] })));
    } else if (arr('folders').length) {
      const have = store.prefs.folders || [], add = miss('folders', have).map(f => ({ ...f, owner: me, members: [me] }));
      if (add.length) todo.push(async () => store.setPrefs({ folders: [...have, ...add] }));
    }
    miss('money', api.fin.money.all()).forEach(x => todo.push(() => api.fin.money.put(x)));
    if (!social.on) { const b = miss('bills', api.fin.localBills.all()); if (b.length) todo.push(async () => api.fin.localBills.save([...api.fin.localBills.all(), ...b])); }
    let ok = 0;
    for (const f of todo) await f().then(() => ok++, e => console.warn('[Bukas] restore', e));
    return ok;
  }
  $('#impJson').onclick = () => $('#impFile').click();
  $('#impFile').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    let j; try { j = JSON.parse(await f.text()); } catch { return toast("That file isn't a Bukas (or Doo) backup."); }
    const list = Array.isArray(j) ? j : j?.tasks;
    if (!Array.isArray(list)) return toast("That file isn't a Bukas (or Doo) backup.");
    const ok = list.filter(t => t && typeof t.id === 'string' && typeof t.name === 'string' && t.id.length < 80);
    if (!(await ask(`Restore ${ok.length} task${ok.length === 1 ? '' : 's'}? Tasks you already have stay; newer copies win. Settings, folders, day counters and money in the file are added beside yours.`, { title: 'Restore backup', ok: 'Restore' }))) return;
    let n = 0;
    for (const t of ok) {
      const cur = store.get(t.id);
      if (cur && (cur.updated || 0) >= (t.updated || 0)) continue;
      const { members, by, mdone, ...rest } = t;
      store.put({ ...api.newTask({}), ...rest, id: t.id.replace(/[^A-Za-z0-9_-]/g, '') || newId(), cat: catOf(rest) }); n++;
    }
    const ps = joinPrefs(store.prefs, j.prefs); if (Object.keys(ps).length) store.setPrefs(ps);
    const more = await restoreMore(j);
    close($('#expDlg')); toast(`Restored ${n} task${n === 1 ? '' : 's'}${more ? ` and ${more} other thing${more === 1 ? '' : 's'}` : ''}`);
  };

  return { renderGrid, dragging, compare, cmpDays, openExport };
}
