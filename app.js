import { store } from './store.js';
import { auth, serverCfg, USER_RE, COLORS } from './auth.js';
import { social } from './social.js';
import { initSidebar } from './sidebar.js';
import { initPlan } from './plan.js';
import { initPeople } from './people.js';
import { initCounters } from './counters.js';
import { initTour } from './tour.js';
import { initFolders } from './folders.js';
import { initLove } from './love.js';
import { initFinance } from './finance.js';
import { initTrips } from './trips.js';
import { initInbox } from './inbox.js';
import { initSearch } from './search.js';
import { initFriendsHome } from './frhome.js';
import { initDrag } from './drag.js';
import { pushState, enablePush, disablePush, refreshPush, notify, localNote } from './push.js';
import {
  $, $$, TYPES, EVENTS, EVC, STATUS, STEMO, stText, MONTHS, DOW, PRI, PNAME, HEX, IMG, LONG, LONGW, SHORT,
  esc, low, mid, parse, ymd, addD, diff, fmt, fmtTime, newId, weekOf, T, repeats, occs, doneAt, pick, prio,
  tone, evColor, label, catOf, catsFrom, dueText, av, avS, bdayIn, asMine, doneState, safeUrl, hostOf, endTime, durFrom, timeSpan, markable,
 ask, classNow, spanAt, spanList, spanText, occKey, oneSpan } from './util.js';
import { miniCal } from './minical.js';
import { initTypes } from './types.js';
import { initReminders } from './reminders.js';
import { themeOf, themeCss, themeName, normT, altOf, lum, hexOf, isGoth } from './colors.js';
import { SCENES, startScene } from './scenes.js';
import { pic } from './pic.js';
import { initLook } from './look.js';
import { initUpdate } from './update.js';
import { initCrop } from './crop.js';
import { initToday } from './today.js';
import { initStudyLoad } from './studyload.js';
import { parseQuick } from './quick.js';

// Constants
const PLURAL = { Activity: 'activities', Homework: 'homework', Quiz: 'quizzes', Study: 'study sessions', Defence: 'defences', Personal: 'personal tasks' };
const one = t => (t === 'Study' ? 'study session' : t === 'Personal' ? 'personal task' : String(t).toLowerCase());
const many = t => PLURAL[t] || String(t).toLowerCase() + (/s$/i.test(t) ? '' : 's');
const RLBL = { never: 'Never', daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' };
const RELS = ['Friend', 'Sibling', 'Parent', 'Boyfriend', 'Girlfriend', 'Relative', 'Cousin', 'Grandparent', 'Boss', 'Coworker', 'Classmate', 'Project manager'];
const NUDGES = ['Did you finish it? 👀', 'You got this! 💪', "Let's study together 📚", "Don't forget the deadline ⏰", 'Good luck! 🍀'];
const QUIET = ['dnd', 'sleeping']; // statuses that hold nudges and pop-ups
const PAGE = 12, DPAGE = 6, FPAGE = 8, MAXF = 7, ARCH_DAYS = 7;
let folders = null, love = null, fin = null, trips = null, ibx = null, srch = null, rems = null, day = null, frs = null; // Portfolio, Love, Finance, Plans, Inbox, Today and Friends pages, and the Reminders window (set up after the api exists)
const F0 = { types: [], pri: [], from: '', to: '', state: 'all', src: [] };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

// State
const ui = load('doo.ui', {});
// Opening Bukas starts on Today; a reload (an update, the reload button) stays on the page you were on
let opened = false; try { opened = !!sessionStorage.getItem('bukas.open'); sessionStorage.setItem('bukas.open', '1'); } catch {}
const S = {
  sec: opened && ['tasks', 'calendar', 'friends', 'portfolio', 'love', 'plans', 'look', 'settings'].includes(ui.sec) ? ui.sec : 'today', range: ['day', 'week', 'month', 'year'].includes(ui.range) ? ui.range : 'week',
  sort: ui.sort === 'asc' ? 'asc' : 'desc', tview: !!ui.tview, wk: 0, dd: T.today,
  nmin: !!ui.nmin, hmin: !!ui.hmin, ctg: !!ui.ctg, cview: ['week', 'year'].includes(ui.cview) ? ui.cview : 'month', cw: weekOf(T.today)[0],
  y: T.today.getFullYear(), m: T.today.getMonth(), yy: T.today.getFullYear(), cy: T.today.getFullYear(), cm: T.today.getMonth(),
  page: 1, fpage: 1, tasks: [], soc: null, edit: null, det: null, user: null, fr: null, flt: { ...F0, ...load('doo.flt', {}) },
};
const saveUI = () => keep('doo.ui', { sec: S.sec, range: S.range, sort: S.sort, tview: S.tview, cview: S.cview, ctg: S.ctg, nmin: S.nmin, hmin: S.hmin });

const grid = $('#grid'), cal = $('#calGrid'), form = $('#itemForm'), F = form.elements;
const itemDlg = $('#itemDlg'), detDlg = $('#detDlg'), frDlg = $('#frDlg'), fltDlg = $('#fltDlg'), picDlg = $('#picDlg'), pwDlg = $('#pwDlg'), unDlg = $('#unDlg');
const doneDlg = $('#doneDlg'), nudgeDlg = $('#nudgeDlg'), inDlg = $('#inDlg'), bdDlg = $('#bdDlg');

// Task pool: mine, Set tasks (with my own done state), friends' shared tasks. Archived items are left out.
const fname = uid => S.soc?.profiles.get(uid)?.name || 'Friend';
const others = t => (t.members || []).filter(m => m !== S.user?.uid);
const withNames = t => others(t).map(fname).join(', ') || 'nobody else';
const isFriend = fid => S.soc?.friends.get(fid)?.status === 'friends';
function pool(withArch = false) {
  const out = S.tasks.filter(t => withArch || !t.archived).map(t => ({ t, src: 'own' }));
  const s = S.soc; if (!s) return out;
  s.shared.forEach(r => { const t = asMine(r, S.user?.uid); if (withArch || !t.archived) out.push({ t, raw: r, src: 'sh', fid: others(r)[0] }); });
  for (const [fid, list] of s.ftasks) {
    const n = s.notes.get(fid) || {}, c = Array.isArray(n.showCats) ? n.showCats : ['*'];
    if (n.show && isFriend(fid)) list.forEach(t => !t.archived && (c.includes('*') || c.includes(t.cat || catOf(t))) && out.push({ t, src: 'fr', fid }));
  }
  return out;
}
const archived = () => pool(true).filter(o => o.src !== 'fr' && o.t.archived);
// The calendar also shows class times from Course folders (only when the folder has "Show on my calendar" on)
const calPool = () => [...pool().filter(fPass), ...(folders?.classes() || []), ...(fin?.dues() || []), ...(trips?.calItems() || []), ...(rems?.items() || [])];
const keyOf = o => `${o.src}:${o.fid || ''}:${o.t.id}`;
// Trip plans: 'trip:' keys are plans on the Plans page (they move), 'trp:' ones the same plans on Calendar and Tasks (view only)
const byKey = k => (/^rem:/.test(k) ? rems?.byKey(k) : /^(trip|trp):/.test(k) ? trips?.byKey(k) : pool(true).find(o => keyOf(o) === k)) || null;
const byId = id => pool(true).find(o => o.t.id === id) || trips?.byId(id) || null;
const owner = o => (o.src === 'sh' ? { sh: o.t.id } : { uid: o.src === 'fr' ? o.fid : S.user.uid });

// Filters
const fOn = () => !!(S.flt.types.length || S.flt.pri.length || S.flt.from || S.flt.to || S.flt.state !== 'all' || S.flt.src.length);
const fPass = o => (!S.flt.types.length || S.flt.types.includes(catOf(o.t))) && (!S.flt.src.length || S.flt.src.includes(o.src));
const fSpan = (a, b) => {
  if (S.flt.from) { const f = parse(S.flt.from); if (f > a) a = f; }
  if (S.flt.to) { const x = parse(S.flt.to); if (x < b) b = x; }
  return [a, b];
};
function setFilters(f) { S.flt = { ...F0, ...f }; keep('doo.flt', S.flt); S.page = 1; render(); }
function items(a, b) {
  const [a2, b2] = fSpan(a, b), span = !!(S.flt.from || S.flt.to);
  return pool().filter(fPass).filter(o => (o.t.due ? occs(o.t, a2, b2, 1).length : !span))
    .map(o => { const k = pick(o.t, a2, b2); return { ...o, d: k.d, done: markable(o.t) && k.done, n: k.d ? diff(k.d, T.today) : null, p: prio(o.t, k.d) }; })
    .filter(x => (!S.flt.pri.length || S.flt.pri.includes(x.p)) && (S.flt.state === 'all' || (S.flt.state === 'done') === x.done));
}

// Generic UI
function pager(el, page, pages, go) {
  el.hidden = pages <= 1;
  el.innerHTML = pages <= 1 ? '' :
    `<button data-p="${page - 1}" ${page <= 1 ? 'disabled' : ''} aria-label="Previous page"><svg class="arw l" aria-hidden="true"><use href="#i-arw"/></svg></button><span>${page} / ${pages}</span><button data-p="${page + 1}" ${page >= pages ? 'disabled' : ''} aria-label="Next page"><svg class="arw" aria-hidden="true"><use href="#i-arw"/></svg></button>`;
  el.onclick = e => { const b = e.target.closest('[data-p]'); if (b && !b.disabled) go(+b.dataset.p); };
}
function slide(el, dir) { el.classList.remove('slide-l', 'slide-r'); void el.offsetWidth; el.classList.add(dir > 0 ? 'slide-l' : 'slide-r'); }
function swipe(el, fn) {
  let x0 = null, y0 = 0;
  let el0 = null;
  el.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; el0 = e.target; }, { passive: true });
  el.addEventListener('touchend', e => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) fn(dx < 0 ? 1 : -1, el0);
  }, { passive: true });
}
let toastT, shutCard = () => {}; // shutCard: put back a task card that's showing its swipe-left actions (set further down)
// toast(msg) or toast(msg, { label: 'Undo', fn })
function toast(msg, act) {
  const t = $('#toast');
  t.innerHTML = esc(msg) + (act ? ` <button class="plain tact" type="button">${esc(act.label)}</button>` : '');
  if (act) t.querySelector('.tact').onclick = () => { t.classList.remove('on'); clearTimeout(toastT); act.fn(); };
  t.classList.toggle('has-act', !!act); t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), act ? 6000 : 1800);
}
const busy = async (btn, fn) => { btn.disabled = true; try { return await fn(); } finally { btn.disabled = false; } };
const oops = () => toast("Couldn't save. Check your connection.");

function show(d) { shutCard(); if (!d.open) d.showModal(); }
function close(d) {
  if (!d.open || d.classList.contains('closing')) return;
  d.classList.add('closing');
  setTimeout(() => { d.classList.remove('closing'); d.close(); if (d === detDlg) S.det = null; if (d === frDlg) S.fr = null; popups(); }, 160);
}
for (const d of $$('dialog')) {
  let down = false;
  d.addEventListener('pointerdown', e => { down = e.target === d; });
  d.addEventListener('click', e => { if (e.target === d && down) close(d); if (e.target.closest('[data-close]')) close(d); });
  d.addEventListener('cancel', e => { e.preventDefault(); close(d); });
}
// Phones: pop-ups are bottom sheets (styles.css). Drag the handle, or the top of a sheet that's scrolled to the top,
// down to close it; it follows the finger and springs back if let go early.
{
  const PHONE = matchMedia('(max-width: 640px)'), FIELD = /^(INPUT|SELECT|TEXTAREA)$/;
  const sheets = $$('dialog.dlg').filter(d => !d.classList.contains('srch'));
  for (const d of sheets) d.insertAdjacentHTML('afterbegin', '<div class="sh-grip" aria-hidden="true"><i></i></div>');
  let g = null; // { d, body, y0, x0, t0, dy, on, last, lastT }
  const reset = d => { d.style.removeProperty('transform'); d.style.removeProperty('transition'); d.style.removeProperty('--bd'); d.classList.remove('sh-drag'); };
  document.addEventListener('touchstart', e => {
    g = null; if (!PHONE.matches || e.touches.length > 1) return;
    const d = e.target.closest?.('dialog.dlg[open]'); if (!d || !sheets.includes(d) || d.classList.contains('closing')) return;
    const body = d.querySelector(':scope > .dlg-body'), grip = e.target.closest('.sh-grip');
    // from the body: only when it's scrolled to the top and the finger isn't on a field or a horizontal scroller
    if (!grip && (body.scrollTop > 0 || FIELD.test(e.target.tagName) || e.target.isContentEditable || e.target.closest('.sh-noswipe'))) return;
    const y = e.touches[0].clientY;
    g = { d, body, grip: !!grip, y0: y, x0: e.touches[0].clientX, dy: 0, on: false, last: y, lastT: e.timeStamp, v: 0 };
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!g) return;
    const y = e.touches[0].clientY, dy = y - g.y0, dx = e.touches[0].clientX - g.x0;
    if (!g.on) {
      if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return;
      if (dy <= 0 || Math.abs(dx) > dy || (!g.grip && g.body.scrollTop > 0)) { g = null; return; } // a scroll or a sideways swipe: let it be
      g.on = true; g.d.classList.add('sh-drag'); g.d.style.transition = 'none';
    }
    e.preventDefault(); // the sheet moves, the page under it doesn't
    g.v = (y - g.last) / Math.max(1, e.timeStamp - g.lastT); g.last = y; g.lastT = e.timeStamp;
    g.dy = Math.max(0, dy);
    g.d.style.transform = `translateY(${g.dy}px)`;
    g.d.style.setProperty('--bd', String(Math.max(0, 1 - g.dy / (g.d.offsetHeight || 1))));
  }, { passive: false });
  const end = () => {
    if (!g) return; const { d, dy, on, v } = g; g = null; if (!on) return;
    const h = d.offsetHeight || 1;
    if (dy > Math.min(160, h * .35) || (v > .5 && dy > 30)) {
      // out: finish the slide, then close it the usual way (same as Escape, so every window cleans up as it should)
      d.style.transition = 'transform .2s cubic-bezier(.3,.6,.4,1)'; d.style.transform = 'translateY(100%)'; d.style.setProperty('--bd', '0');
      setTimeout(() => {
        d.classList.add('sh-out'); d.dispatchEvent(new Event('cancel', { cancelable: true }));
        setTimeout(() => { if (d.open && !d.classList.contains('closing')) { reset(d); d.classList.remove('sh-out'); } }, 300); // a window that chose to stay open comes back
      }, 190);
    } else {
      d.style.transition = 'transform .32s cubic-bezier(.2,1.25,.35,1)'; d.style.transform = 'translateY(0)'; d.style.removeProperty('--bd');
      setTimeout(() => { if (!g || g.d !== d) reset(d); }, 340);
    }
  };
  document.addEventListener('touchend', end, { passive: true });
  document.addEventListener('touchcancel', end, { passive: true });
  for (const d of sheets) d.addEventListener('close', () => { reset(d); d.classList.remove('sh-out'); });
}
function picker(el, type) {
  const w = document.createElement('label'); w.className = el.className + ' fpk'; el.className = 'f fpk-in'; el.before(w); w.append(el);
  w.addEventListener('click', e => { if (e.target === w && el.type === type) try { el.showPicker(); } catch {} });
  el.addEventListener('focus', () => { if (el.type !== type) { el.type = type; try { el.showPicker(); } catch {} } });
  el.addEventListener('blur', () => { if (!el.value) el.type = 'text'; });
  return v => { el.type = v ? type : 'text'; el.value = v || ''; };
}
const waitFor = (fn, ms = 4000) => new Promise(res => { const t0 = Date.now(); (function go() { const v = fn(); if (v || Date.now() - t0 > ms) return res(v); setTimeout(go, 250); })(); });

// Sections & ranges
function setSec(sec) {
  S.sec = sec; saveUI();
  $$('.sec[data-sec]').forEach(b => b.setAttribute('aria-selected', b.dataset.sec === sec));
  for (const s of ['today', 'settings', 'tasks', 'calendar', 'friends', 'portfolio', 'love', 'finance', 'plans', 'inbox', 'look']) $('#' + s).hidden = sec !== s;
  $('#ibxBtn').setAttribute('aria-current', sec === 'inbox' ? 'page' : 'false');
  $('#setBtn').setAttribute('aria-current', sec === 'settings' ? 'page' : 'false');
  if (sec !== 'look') preMode = false;
  if (sec === 'settings') { $('#setFind').value = ''; findSet(); renderSet(); drawPresets(); updPushLbl(); }
  if (sec !== 'portfolio') folders?.reset();
  fin?.reset(); trips?.home(); love?.home(); day?.home(); frs?.home(); // back to their widgets, not arranging
  scrollTo(0, 0);
  render();
}
function setRange(r, keepPos) {
  S.range = r; S.page = 1; saveUI();
  if (!keepPos) { S.y = S.yy = T.today.getFullYear(); S.m = T.today.getMonth(); S.dd = T.today; S.wk = 0; }
  $$('.range').forEach(b => b.setAttribute('aria-selected', b.dataset.range === r));
  if (S.sec === 'tasks') renderTasks();
}
const timeGrid = () => (S.range === 'week' || S.range === 'day') && S.tview;
function range() {
  if (S.range === 'day') return [S.dd, S.dd];
  if (S.range === 'week') { // cards: this week plus the next 7 days, so Fri/Sat still show what's coming up
    const w = weekOf(addD(T.today, timeGrid() ? S.wk * 7 : 0));
    return timeGrid() ? w : [w[0], new Date(Math.max(+w[1], +addD(T.today, 6)))];
  }
  if (S.range === 'month') return [new Date(S.y, S.m, 1), new Date(S.y, S.m + 1, 0)];
  return [new Date(S.yy, 0, 1), new Date(S.yy, 11, 31)];
}
function shift(dir) {
  if (S.range === 'day') S.dd = addD(S.dd, dir);
  else if (S.range === 'month') { const d = new Date(S.y, S.m + dir, 1); S.y = d.getFullYear(); S.m = d.getMonth(); }
  else if (S.range === 'year') S.yy += dir;
  else if (timeGrid()) S.wk += dir;
  else { const p = S.page + dir; if (p < 1 || p > Math.ceil(S.list / PAGE)) return; S.page = p; renderTasks(dir); return; }
  S.page = 1; renderTasks(dir);
}
function goDay(d) { S.dd = mid(d); setRange('day', true); setSec('tasks'); }
function calGo(y, m) {
  const d = new Date(y, m, 1), dir = Math.sign((d.getFullYear() - S.cy) * 12 + d.getMonth() - S.cm);
  if (!dir) return;
  S.cy = d.getFullYear(); S.cm = d.getMonth(); renderCal(dir);
}
// Week view: keep the month/year pickers on the month most of the week is in
function calWeek(d, dir) { S.cw = weekOf(d)[0]; const m = addD(S.cw, 3); S.cy = m.getFullYear(); S.cm = m.getMonth(); renderCal(dir); }
function calShift(dir) {
  if (S.cview === 'week') return calWeek(addD(S.cw, 7 * dir), dir);
  if (S.cview === 'year') { S.cy += dir; return renderCal(dir); }
  calGo(S.cy, S.cm + dir);
}
function setCview(v) {
  if (v === S.cview) return;
  if (v === 'week') { const here = T.today.getFullYear() === S.cy && T.today.getMonth() === S.cm; calWeek(here ? T.today : new Date(S.cy, S.cm, 1)); }
  S.cview = v; saveUI(); renderCal();
}
const cM = $('#cMonth'), cY = $('#cYear');
cM.innerHTML = MONTHS.map((m, i) => `<option value="${i}">${m}</option>`).join('');
let yLo = 0, yHi = -1;
function syncPicks() {
  if (S.cy < yLo || S.cy > yHi) {
    const Y = T.today.getFullYear(); yLo = Math.min(Y, S.cy) - 10; yHi = Math.max(Y, S.cy) + 10;
    cY.innerHTML = Array.from({ length: yHi - yLo + 1 }, (_, i) => `<option>${yLo + i}</option>`).join('');
  }
  cM.value = S.cm; cY.value = S.cy;
  const wk = S.cview === 'week', b = addD(S.cw, 6);
  cM.hidden = wk; $('#cWk').hidden = !wk; $('#picks .mp').hidden = S.cview === 'year';
  if (wk) $('#cWk').textContent = `${fmt(S.cw, SHORT)} – ${fmt(b, b.getMonth() === S.cw.getMonth() ? { day: 'numeric' } : SHORT)}`;
  $$('#cvSeg [data-cv]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.cv === S.cview)));
}
function render() {
  const on = fOn();
  $('#fDot').hidden = !on; $('#fBar').hidden = !on; $('#fBarC').hidden = !on;
  if (S.sec === 'tasks') renderTasks(); else if (S.sec === 'calendar') renderCal(); else if (S.sec === 'friends') renderFriends();
  else if (S.sec === 'portfolio') folders?.render(); else if (S.sec === 'finance') fin?.render(); else if (S.sec === 'plans') trips?.render(); else if (S.sec === 'look') drawLook(); else if (S.sec === 'today') day?.render(); else if (S.sec === 'love') love?.render();
  ibx?.render(); // the Inbox page, or just its badge in the top bar
  drawPages(); // the sidebar's own parts (with the Finance and Plans boxes) are drawn by sb.render() only while it's open
  if (S.sec !== 'love') love?.render(); // keeps the partner's page listener in step even when the page is closed
  sb.render();
}

// Tasks view
function card(x, i, prev) {
  const t = x.t, k = tone(t), who = x.src !== 'own' ? S.soc?.profiles.get(x.fid) : null, g = x.done ? 0 : x.p;
  const extra = x.src === 'sh' ? progText(x) : ''; // the friend's name is in the pill now
  const sp = x.d && spanAt(t, x.d), long = sp && sp.e > sp.f; // a multi-day task shows its days
  const due = (long ? spanText(sp) : dueText(x.d, x.n)) + (t.time ? ', ' + fmtTime(t.time) : '');
  const subs = t.subs?.length ? ` · ☑ ${t.subs.filter(s => s.done).length}/${t.subs.length}` : '';
  const sw = (x.src !== 'fr' && markable(t) ? ` data-sw` : '') + (x.src === 'own' || x.src === 'sh' ? ' data-sl' : '')
    + (x.src !== 'fr' && (markable(t) || x.src === 'own' || x.src === 'sh') ? ` aria-description="${markable(t) ? `Swipe right to mark ${x.done ? 'not done' : 'done'}` : ''}${markable(t) && (x.src === 'own' || x.src === 'sh') ? '; ' : ''}${x.src === 'own' || x.src === 'sh' ? 'swipe left for Tomorrow, Edit and Delete' : ''}"` : '');
  // Friend's task: their avatar + name in a pill, so it's obvious where it came from
  const from = who ? `<span class="from">${av(who, 'mini')}<i>${x.src === 'sh' ? 'With ' : ''}${esc(x.src === 'sh' ? withNames(t) : fname(x.fid))}</i></span>` : '';
  return `<button class="card p${x.p}${k ? ' t-' + k : ''} src-${x.src}${x.done ? ' done' : ''}${prev && g !== (prev.done ? 0 : prev.p) ? ' brk' : ''}" data-k="${esc(keyOf(x))}" data-o="${x.d ? ymd(x.d) : ''}"${sw} style="--i:${i}${k === 'ev-custom' ? ';--evc:' + evColor(t) : ''}">`
    + from + (x.done ? '<span class="tag ok"><svg><use href="#i-check"/></svg>Done</span>' : k && x.p < 3 ? `<span class="tag">${PNAME[x.p]}</span>` : '')
    + `<span class="ct">${esc(t.name)}</span><span class="cm">${esc(label(t))} · ${x.done ? 'Done' : due}${subs}${extra}</span></button>`;
}
// Set tasks: how many members are done with this occurrence
function progress(o, d) {
  const r = o.raw || o.t, ms = r.members || [];
  return ms.map(uid => ({ uid, done: doneAt(asMine(r, uid), d) }));
}
const progText = x => { if (!x.raw?.mdone || !markable(x.t)) return ''; const p = progress(x, x.d); return ` · ${p.filter(m => m.done).length}/${p.length} done`; };
function renderTasks(dir) {
  shutCard();
  const [a, b] = range(), Y = T.today.getFullYear(), sd = S.sort === 'asc' ? -1 : 1;
  const list = items(a, b).sort((x, y) => x.done - y.done || sd * (x.p - y.p) || (x.d && y.d ? x.d - y.d : !x.d - !y.d)
    || (x.t.time || '~').localeCompare(y.t.time || '~') || x.t.name.localeCompare(y.t.name));
  S.list = list.length;
  const todo = list.filter(x => !x.done && markable(x.t)).length, dn = list.filter(x => x.done).length;
  const mLabel = MONTHS[S.m] + (S.y !== Y ? ' ' + S.y : '');
  const isToday = +S.dd === +T.today, tg = timeGrid();
  const what = S.range === 'day' ? (isToday ? 'today' : 'on ' + fmt(S.dd, SHORT)) : S.range === 'week' ? (S.wk && tg ? `${fmt(a, SHORT)} – ${fmt(b, SHORT)}` : !tg && +b > +weekOf(T.today)[1] ? 'until ' + fmt(b, { weekday: 'short', month: 'short', day: 'numeric' }) : 'this week')
    : S.range === 'month' ? (S.y === Y && S.m === T.today.getMonth() ? 'this month' : 'in ' + mLabel) : S.yy === Y ? 'this year' : 'in ' + S.yy;
  $('#count').innerHTML = `To do ${esc(what)}: <b class="num">${todo}</b> item${todo === 1 ? '' : 's'}${dn ? ` <small class="dn"><svg><use href="#i-check"/></svg>${dn} done</small>` : ''}`;
  $('#rNav').hidden = S.range === 'week' && !tg;
  $('#rLabel').textContent = S.range === 'day' ? (isToday ? 'TODAY' : fmt(S.dd, { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase())
    : S.range === 'month' ? mLabel.toUpperCase() : S.range === 'week' ? (S.wk ? `${fmt(a, SHORT)} – ${fmt(b, SHORT)}`.toUpperCase() : 'THIS WEEK') : S.yy;
  $('#sortBtn span').textContent = S.sort === 'asc' ? 'None → High' : 'High → None';
  $('#sortBtn').title = S.sort === 'asc' ? 'Ascending: no priority first' : 'Descending: high priority first';
  $('#sortBtn').hidden = tg;
  $('#tgBtn').hidden = S.range !== 'week' && S.range !== 'day';
  $('#tgBtn span').textContent = tg ? 'Cards' : 'Time grid';
  $('.legend').hidden = tg;

  grid.hidden = tg; $('#tgWrap').hidden = !tg;
  $('#empty').hidden = list.length > 0;
  $('#empty').textContent = fOn() ? 'No tasks match your filters.' : 'Nothing to do here. Tap + to add an item.';
  $('#tgTip').hidden = !list.length;
  $('#tgTip').textContent = tg
    ? `Tip: drag a task to move it, or drag its top or bottom edge to change the time.${S.range === 'day' ? ' Drop it on a day in the strip below to change the day.' : ''} On a phone, press and hold it first. Keyboard: Shift + arrow keys.`
    : 'Tip: drag a card onto a day to move it (on a phone, press and hold it first). Keyboard: Shift + ← or →.';
  if (tg) { // trips and their plans show here too (view only)
    const tl = (trips?.calItems() || []).filter(o => occs(o.t, a, b, 1).length).map(o => ({ ...o, d: pick(o.t, a, b).d, p: 3 }));
    $('#pager').hidden = true; plan.renderGrid([...list, ...tl], a, b); if (dir) slide($('#tg'), dir); return;
  }
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  S.page = Math.min(S.page, pages);
  const page = list.slice((S.page - 1) * PAGE, S.page * PAGE);
  grid.innerHTML = page.map((x, i) => card(x, i, page[i - 1])).join('');
  pager($('#pager'), S.page, pages, p => { const d = p - S.page; S.page = p; renderTasks(d); });
  if (dir) slide(grid, dir);
}

// Calendar view: week / month / year
// Items per day that aren't done (after filters): { ty: {label: n}, p: [_, high, incoming, none], ev, list: [{ o, p }] }
function dayMap(a, b) {
  const [a2, b2] = fSpan(a, b), map = {};
  for (const o of calPool()) if (o.src !== 'rem' || S.cview !== 'year') for (const d of occs(o.t, a2, b2, 400)) { // a daily reminder would color the whole year
    const t = o.t;
    if (markable(t) && doneAt(t, d)) continue;
    const p = d < T.today && repeats(t) ? 3 : prio(t, d);
    if (S.flt.pri.length && !S.flt.pri.includes(p)) continue;
    const c = (map[ymd(d)] ||= { ty: {}, p: [0, 0, 0, 0], ev: new Map(), list: [] });
    const l = label(t); c.ty[l] = (c.ty[l] || 0) + 1;
    if (EVENTS[t.event]) c.ev.set(t.event, ''); else if (t.event === 'custom') c.ev.set('c' + evColor(t), evColor(t));
    c.p[p]++; c.list.push({ o, p });
  }
  return map;
}
const evDots = c => (c ? [...c.ev] : []).map(([k, col]) => (col ? `<i class="dot-custom" style="--evc:${col}"></i>` : `<i class="dot-${k}"></i>`)).join('');
// Compare-with-a-friend marks (today and later)
function cmpMark(cmp, d) {
  if (!cmp || d < T.today) return ['', '', false];
  const me = cmp.me.has(d.getDate()), them = cmp.them.has(d.getDate());
  return [me && them ? ' c-both' : me ? ' c-me' : them ? ' c-them' : ' c-free', them ? `<span class="c-av">${av(cmp.p, 'mini')}</span>` : '', !me && !them];
}
const calTG = () => S.cview === 'week' && S.ctg; // Calendar week as a time grid
const CAL_TIPS = {
  grid: 'Tip: drag a task to move it, or drag its top or bottom edge to change the time. On a phone, press and hold it first. Keyboard: Shift + arrow keys.',
  week: 'Tip: drag a task to another day, or press and hold a day and drag it to move all its tasks.',
  day: 'Tip: press and hold a day, then drag it to another day to move its tasks.',
};
function renderCal(dir) {
  syncPicks();
  const tg = calTG(); $('#calendar').dataset.cv = S.cview;
  $('#ctgBtn').hidden = S.cview !== 'week';
  $('#ctgBtn span').textContent = tg ? 'Day list' : 'Time grid'; $('#ctgBtn').setAttribute('aria-pressed', String(tg));
  cal.hidden = tg; $('#ctgWrap').hidden = !tg; $('#calendar').classList.toggle('ctg-on', tg);
  $('#calTip').textContent = CAL_TIPS[tg ? 'grid' : S.cview === 'week' ? 'week' : 'day'];
  if (tg) {
    const a = S.cw, b = addD(a, 6);
    const list = calPool().map(o => { const d = pick(o.t, a, b).d; return { ...o, d, p: prio(o.t, d) }; }).filter(x => !S.flt.pri.length || S.flt.pri.includes(x.p));
    plan.renderGrid(list, a, b, $('#ctg'));
    if (dir) slide($('#ctg'), dir);
    return;
  }
  cal.className = 'cal-grid cv-' + S.cview;
  if (S.cview === 'year') renderYear(); else if (S.cview === 'week') renderWeek(); else renderMonth();
  if (dir) slide(cal, dir);
}
function renderMonth() {
  const a = new Date(S.cy, S.cm, 1), b = new Date(S.cy, S.cm + 1, 0), map = dayMap(a, b), cmp = plan.cmpDays(a, b);
  let h = '<i></i>'.repeat(a.getDay());
  for (let i = 1; i <= b.getDate(); i++) {
    const d = new Date(S.cy, S.cm, i), c = map[ymd(d)], e = c ? Object.entries(c.ty).sort((x, y) => (TYPES.indexOf(x[0]) + 99) % 99 - (TYPES.indexOf(y[0]) + 99) % 99) : [];
    const n = e.reduce((s, x) => s + x[1], 0);
    const lines = e.slice(0, 3).map(([t, k]) => `<span>${k} ${esc(k > 1 ? many(t) : one(t))}</span>`).join('') + (e.length > 3 ? `<span>+${e.length - 3} more</span>` : '');
    const pr = c ? [1, 2, 3].filter(p => c.p[p]) : [];
    const badges = pr.map(p => `<span class="b${p}">${c.p[p]}</span>`).join('');
    const we = d.getDay() === 0 || d.getDay() === 6, dots = evDots(c);
    const lbl = pr.map(p => `${c.p[p]} ${PNAME[p].toLowerCase()} priority`).join(', ');
    const [cc, ca, free] = cmpMark(cmp, d);
    h += `<button class="day${+d === +T.today ? ' today' : ''}${we ? ' we' : ''}${cc}" data-d="${i}" data-date="${ymd(d)}" aria-label="${MONTHS[S.cm]} ${i}${n ? `, ${lbl}` : ''}${free ? ', both free' : ''}"><b>${i}</b>${dots ? `<span class="evs">${dots}</span>` : ''}${ca}${n ? `<span class="sum">${lines}</span><span class="badges">${badges}</span>` : ''}</button>`;
  }
  cal.innerHTML = h;
}
function renderWeek() {
  const a = S.cw, b = addD(a, 6), map = dayMap(a, b), cmp = plan.cmpDays(a, b);
  let h = '';
  for (let i = 0; i < 7; i++) {
    const d = addD(a, i), k = ymd(d), c = map[k], dots = evDots(c);
    const list = (c?.list || []).sort((x, y) => x.p - y.p || (x.o.t.time || '~').localeCompare(y.o.t.time || '~') || x.o.t.name.localeCompare(y.o.t.name));
    const chips = list.slice(0, 8).map(({ o, p }) => {
      const tn = tone(o.t);
      return `<span class="wkc p${p}${tn ? ' t-' + tn : ''}${o.src === 'fr' ? ' src-fr' : ''}${api.drag.why(o, true) ? '' : ' mv'}" data-k="${esc(keyOf(o))}"${tn === 'ev-custom' ? ` style="--evc:${evColor(o.t)}"` : ''}>${o.t.time ? `<small>${fmtTime(o.t.time)}</small> ` : ''}${esc(o.t.name)}</span>`;
    }).join('') + (list.length > 8 ? `<span class="wkm">+${list.length - 8} more</span>` : '');
    const [cc, ca, free] = cmpMark(cmp, d);
    h += `<button class="day wk${+d === +T.today ? ' today' : ''}${i === 0 || i === 6 ? ' we' : ''}${cc}" data-d="${d.getDate()}" data-date="${k}" aria-label="${fmt(d, LONGW)}${list.length ? `, ${list.length} item${list.length > 1 ? 's' : ''}` : ''}${free ? ', both free' : ''}">`
      + `<span class="wk-d"><b>${d.getDate()}</b><small>${fmt(d, { weekday: 'short' })}${i === 0 || d.getDate() === 1 ? ' · ' + MONTHS[d.getMonth()].slice(0, 3) : ''}</small></span>`
      + `${dots ? `<span class="evs">${dots}</span>` : ''}${ca}<span class="wkl">${chips}</span></button>`;
  }
  cal.innerHTML = h;
}
function renderYear() {
  const y = S.cy, map = dayMap(new Date(y, 0, 1), new Date(y, 11, 31));
  let h = '';
  for (let m = 0; m < 12; m++) {
    const first = new Date(y, m, 1), n = new Date(y, m + 1, 0).getDate();
    let g = '<i></i>'.repeat(first.getDay()), cnt = 0;
    for (let i = 1; i <= n; i++) {
      const d = new Date(y, m, i), c = map[ymd(d)], top = c ? [1, 2, 3].find(p => c.p[p]) : 0;
      if (c) cnt += c.list.length;
      g += `<button class="plain yd${+d === +T.today ? ' now' : ''}${top ? ' h' + top : ''}${c?.ev.size ? ' ev' : ''}" data-date="${ymd(d)}" aria-label="${MONTHS[m]} ${i}${c ? `, ${c.list.length} item${c.list.length > 1 ? 's' : ''}` : ''}">${i}</button>`;
    }
    h += `<div class="ym${y === T.today.getFullYear() && m === T.today.getMonth() ? ' cur' : ''}"><button class="plain ym-t" data-ym="${m}" aria-label="Open ${MONTHS[m]}">${MONTHS[m]}${cnt ? ` <small>${cnt}</small>` : ''}</button>`
      + `<div class="ym-g">${DOW.map(x => `<span>${x[0]}</span>`).join('')}${g}</div></div>`;
  }
  cal.innerHTML = h;
}

// Details modal
function openDay(d) { S.det = { date: d, page: 1 }; renderDet(); show(detDlg); }
function openTask(k, occ) { S.det = { k, occ, page: 1 }; renderDet(); show(detDlg); }
function renderDet() {
  const D = S.det; if (!D) return;
  let list;
  if (D.date) {
    const seen = new Set(), once = o => o.src !== 'rem' || (!seen.has(o.fd) && seen.add(o.fd)); // a reminder's card lists all its times
    list = calPool().filter(o => occs(o.t, D.date, D.date, 1).length && once(o))
      .map(o => ({ o, d: D.date, done: markable(o.t) && doneAt(o.t, D.date) })).sort((x, y) => x.done - y.done);
  } else {
    const o = byKey(D.k); list = o ? [{ o, d: D.occ ? parse(D.occ) : o.t.due ? pick(o.t, T.today, addD(T.today, 800)).d : null }] : [];
    list.forEach(x => (x.done = markable(x.o.t) && doneAt(x.o.t, x.d)));
  }
  if (!D.date && !list.length) return close(detDlg);
  $('#detSub').textContent = D.date ? fmt(D.date, LONGW) : '';
  $('#goTasks').hidden = $('#detAdd').hidden = !D.date;
  const pages = Math.max(1, Math.ceil(list.length / DPAGE));
  D.page = Math.min(D.page, pages);
  const top = $('#detList').scrollTop;
  $('#detList').innerHTML = list.length
    ? list.slice((D.page - 1) * DPAGE, D.page * DPAGE).map(dcard).join('')
    : '<div class="none"><p>Nothing due on this day.</p></div>';
  $('#detList').scrollTop = D.keepScroll ? top : 0; D.keepScroll = false;
  pager($('#detPager'), D.page, pages, p => { D.page = p; renderDet(); });
}
const repLabel = t => {
  const r = t.repeat || 'never';
  if (r === 'dates') { // picked dates and multi-day spans
    const l = spanList(t), days = s => Math.round((parse(s.e) - parse(s.f)) / 864e5) + 1;
    if (l.length === 1) return l[0].e > l[0].f ? `${spanText(l[0])} (${days(l[0])} days)` : 'Once, ' + spanText(l[0]);
    return `${l.length} picked dates: ` + l.slice(0, 4).map(spanText).join(', ') + (l.length > 4 ? '…' : '');
  }
  const ev = Math.max(1, +t.every || 1); // a number, whatever a shared task holds: this goes into the page
  let s = r === 'custom' ? `Every ${ev} day${ev > 1 ? 's' : ''}`
    : r === 'days' ? 'Every ' + ([...(t.days || [])].sort().map(i => DOW[i]).join(', ') || 'week') : RLBL[r] || 'Never';
  if (r !== 'never' && t.until) s += ' · stops ' + fmt(parse(t.until), SHORT);
  return s;
};
const mins = n => { const m = Math.max(0, Math.round(+n || 0)); return (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60 ? (m % 60) + 'm' : ''}`.trim() : m + ' min'); };
const fsize = n => (n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB');
function dcard({ o, d, done }) {
  if (o.src === 'fin') return fin.dcard(o); // a fund payment day or goal date: read only
  if (o.src === 'rem') return rems.dcard(o); // one of my reminders: edited in its own window
  if (o.src === 'trp') return trips.dcard(o); // a trip or one of its plans: read only here
  if (o.src === 'cls') { // a class time from a Course folder: read only
    const f = folders.byId(o.fd);
    return `<article class="dcard cls"><h3>📚 ${esc(o.t.name)}</h3>${folders.badge({ folder: o.fd })}<p>Class: ${fmtTime(o.t.time)} – ${fmtTime(o.t.clsTo)}${o.t.location ? ' · ' + esc(o.t.location) : ''}</p>${f?.teacher ? `<p>Professor: ${esc(f.teacher)}</p>` : ''}`
      + `<p class="ev-note">From your ${esc(f?.type || 'Course')} folder · change it in Portfolio</p><button class="btn sm" data-fopen="${esc(o.fd)}">Open folder</button></article>`;
  }
  const t = o.t, k = keyOf(o), occ = d ? ymd(d) : '', mine = o.src !== 'fr', me = S.user?.uid;
  const notes = String(t.notes || '').split('\n').map(s => s.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean);
  const tn = tone(t);
  const chip = tn ? `<span class="ev-chip t-${tn}"${tn === 'ev-custom' ? ` style="--evc:${evColor(t)}"` : ''}>${esc(label(t))}</span>` : esc(label(t));
  const origin = o.src === 'fr' ? `<p class="origin">${av(S.soc?.profiles.get(o.fid), 'mini')}From ${esc(fname(o.fid))} · view only</p>`
    : o.src === 'sh' ? `<p class="origin">${av(S.soc?.profiles.get(o.fid), 'mini')}Set task with ${esc(withNames(t))}${t.by && t.by !== me ? ` · set by ${esc(fname(t.by))}` : ''}</p>` : '';
  const top = mine ? `<button class="ic pen" data-edit="${esc(k)}" aria-label="Edit ${esc(t.name)}"><svg><use href="#i-pen"/></svg></button>`
    : `<button class="ic pen" data-copy="${esc(k)}" aria-label="Copy to my tasks" title="Copy to my tasks"><svg><use href="#i-copy"/></svg></button>`;
  // Set-task progress: each member checks it off for themselves
  let prog = '';
  if (o.src === 'sh' && o.raw?.mdone && markable(t)) {
    const p = progress(o, d);
    prog = `<div class="mprog"><span>Done: <b>${p.filter(m => m.done).length} of ${p.length}</b></span>${p.map(m => `<span class="mpa${m.done ? ' ok' : ''}" title="${esc(m.uid === me ? 'You' : fname(m.uid))}${m.done ? ' · done' : ''}">${av(m.uid === me ? S.user : S.soc?.profiles.get(m.uid), 'mini')}</span>`).join('')}</div>`;
  }
  const subs = (t.subs || []).map(s => {
    const who = s.who ? (s.who === me ? S.user : S.soc?.profiles.get(s.who)) : null;
    const claim = o.src === 'sh' ? `<button class="plain claim" data-claim="${esc(k)}" data-sid="${esc(s.id)}">${s.who === me ? 'Unclaim' : s.who ? '' : 'Claim'}</button>` : '';
    return `<li class="subi${s.done ? ' on' : ''}"><button class="plain sbx" ${mine ? `data-sub="${esc(k)}" data-sid="${esc(s.id)}"` : 'disabled'} aria-pressed="${!!s.done}"><i></i><span>${esc(s.text)}</span></button>${who ? `<span class="sw-who" title="${esc(who.name)}">${av(who, 'mini')}</span>` : ''}${claim}</li>`;
  }).join('');
  const links = (t.links || []).map(safeUrl).filter(Boolean).map(u => `<li><a href="${esc(u)}" target="_blank" rel="noopener noreferrer"><svg><use href="#i-link"/></svg>${esc(hostOf(u))}</a></li>`).join('');
  const files = (t.files || []).map(f => `<button class="chip fchip" data-file="${esc(k)}" data-fid="${esc(f.id)}"><svg><use href="#i-clip"/></svg>${esc(f.name)} <small>${fsize(f.size)}</small></button>`).join('');
  const isBy = o.src === 'sh' && (!t.by || t.by === me), mk = markable(t);
  const acts = mine
    ? '<div class="dc-act">' + (mk ? `<button class="btn sm${done ? '' : ' ok'}" data-done="${esc(k)}" data-o="${occ}"><svg><use href="#i-check"/></svg>${done ? 'Undo done' : 'Mark as done'}</button>` : '')
      + (mk && done && !repeats(t) ? `<button class="btn sm" data-arch="${esc(k)}">${t.archived ? 'Restore' : 'Archive'}</button>` : '')
      + (o.src === 'sh' ? `<button class="btn sm" data-com="${esc(k)}"><svg><use href="#i-chat"/></svg>Comments</button>` : '')
      + (o.src === 'sh' && !isBy ? `<button class="btn sm danger" data-del="${esc(k)}">Leave</button>` : `<button class="btn sm danger" data-del="${esc(k)}"><svg><use href="#i-trash"/></svg>${o.src === 'sh' ? 'Delete for everyone' : 'Delete'}</button>`)
      + '</div>'
    : `<button class="btn wide" data-copy="${esc(k)}">Copy to my tasks</button>`;
  return `<article class="dcard${done ? ' is-done' : ''}">${top}${origin}
<h3>${esc(t.name)}${done ? ' <span class="tag ok in"><svg><use href="#i-check"/></svg>Done</span>' : ''}</h3>${folders?.badge(t) || ''}${prog}<p>Type: ${chip}</p><p>Location: ${esc(t.location) || '—'}</p>
<p>Deadline: ${d ? fmt(d, LONG) : 'None'}${t.time ? ' · ' + timeSpan(t) : ''}</p><p>Repeat: ${repLabel(t)}</p>
<p>Priority: ${PNAME[prio(t, d)]}${t.priority ? '' : ' (auto)'}${t.escalate && PRI[t.priority] > 1 ? ' · turns High 1 day before the deadline' : ''}</p>${mk ? '' : '<p class="ev-note">📅 Event · nothing to mark as done</p>'}
${+t.focus > 0 ? `<p>Focused: ${mins(t.focus)} ⏱</p>` : ''}
${subs ? `<p>Subtasks: ${(t.subs || []).filter(s => s.done).length}/${t.subs.length}</p><ul class="subl">${subs}</ul>` : ''}
<p>Notes:${notes.length ? '' : ' —'}</p>${notes.length ? `<ul>${notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
${links ? `<p>Links:</p><ul class="linkl">${links}</ul>` : ''}${files ? `<div class="chips fl">${files}</div>` : ''}${acts}</article>`;
}

// Saving
// patch: fields to change. Own tasks are stored whole; Set tasks get a field update (keeps others' done state).
async function saveTask(o, patch) {
  const at = Date.now();
  if (o.src === 'sh') { try { await social.patchShared(o.t.id, { ...patch, updated: at }); return true; } catch { oops(); return false; } }
  if (o.src === 'own') { store.put({ ...o.t, ...patch, updated: at }); return true; }
  if (o.src === 'trip') return trips.savePlan(o, patch);
  return false;
}
// Done state: own tasks in the task, Set tasks per member in mdone[uid]
let pend = null;
function askDone(o, occ) {
  if (occ && repeats(o.t)) occ = occKey(o.t, parse(occ)); // a multi-day task is checked off once, under its first day
  const done = doneAt(o.t, occ ? parse(occ) : null);
  if (done) return setDone(o, occ, false);
  if (!repeats(o.t) || oneSpan(o.t)) return setDone(o, occ, true);
  pend = { o, occ }; $('#doneSub').textContent = `${o.t.name} · ${fmt(parse(occ), SHORT)}`; show(doneDlg);
}
doneDlg.addEventListener('click', e => { const b = e.target.closest('[data-done]'); if (b && pend) { setDone(pend.o, pend.occ, true, b.dataset.done); pend = null; close(doneDlg); } });
async function setDone(o, occ, val, scope) {
  const t = { ...o.t };
  if (occ && repeats(t)) occ = occKey(t, parse(occ));
  if (!repeats(t)) { t.done = val; t.doneTs = val ? Date.now() : 0; if (!val) t.archived = false; }
  else if (val) {
    if (scope === 'future') t.doneFrom = t.doneFrom && t.doneFrom < occ ? t.doneFrom : occ;
    else t.doneOn = [...new Set([...(t.doneOn || []), occ])];
  } else {
    t.doneOn = (t.doneOn || []).filter(x => x !== occ);
    if (t.doneFrom && occ >= t.doneFrom) {
      const kept = occs(t, parse(t.doneFrom), addD(parse(occ), -1)).map(d => occKey(t, d));
      t.doneOn = [...new Set([...t.doneOn, ...kept])]; t.doneFrom = ymd(addD(parse(occ), 1));
    }
  }
  const st = doneState(t);
  if (o.src === 'sh') {
    try {
      if (o.raw && !o.raw.mdone) { // first per-member write: keep everyone's old shared state
        const legacy = doneState(o.raw), md = Object.fromEntries((o.raw.members || []).map(m => [m, legacy]));
        await social.patchShared(t.id, { mdone: { ...md, [S.user.uid]: st } });
      } else await social.setMyDone(t.id, st);
    } catch { return oops(); }
  } else if (o.src === 'own') store.put({ ...o.t, ...st, updated: Date.now() });
  toast(val ? (scope === 'future' ? 'Done for this and future days' : 'Marked as done ✓') : 'Marked as not done');
  logDone(o, occ, val);
}
// Completion log (weekly stats) + activity feed
async function logDone(o, occ, val) {
  const log = [...(store.prefs.log || [])], o2 = occ || '';
  if (!val) {
    const gone = log.filter(x => x.id === o.t.id && x.o === o2);
    gone.forEach(x => x.act && social.on && social.unpost(x.act).catch(() => {}));
    return store.setPrefs({ log: log.filter(x => !(x.id === o.t.id && x.o === o2)) });
  }
  const e = { id: o.t.id, o: o2, d: ymd(T.today), due: occ || o.t.due || '', ty: o.t.type || '' };
  if (social.on) e.act = await social.post({ kind: 'done', name: o.t.name, type: label(o.t), cat: o.t.cat || catOf(o.t) }).catch(() => '');
  const kept = log.filter(x => !(x.id === e.id && x.o === e.o)), next = [...kept, e];
  // A plain new entry is sent on its own; replacing one or trimming the list sends the list
  store.setPrefs({ log: next.slice(-400) }, kept.length === log.length && next.length <= 400 ? { log: e } : undefined);
}
function setArchived(o, on) {
  if (o.src === 'sh') return social.setMyDone(o.t.id, { ...doneState(o.t), archived: on }).then(() => toast(on ? 'Archived' : 'Restored'), oops);
  if (o.src === 'own') { store.put({ ...o.t, archived: on, updated: Date.now() }); toast(on ? 'Archived' : 'Restored'); }
}
// Delete (own: undo for 6 s) · Set tasks: the creator deletes for everyone, others leave
const fileCleanup = (own, files, still) => { if (files?.length) setTimeout(() => { if (!still()) files.forEach(f => social.delFile(own, f.id).catch(() => {})); }, 9000); };
async function delTask(o) {
  if (!o || o.src === 'fr') return false;
  if (o.src === 'sh') {
    const by = !o.t.by || o.t.by === S.user.uid;
    if (!by) {
      if (!(await ask(`Leave "${o.t.name}"? It's removed from your tasks. ${withNames(o.t)} keep it.`))) return false;
      try { await social.leaveShared(o.t.id); } catch { oops(); return false; }
      toast('You left the Set task'); return true;
    }
    if (!(await ask(`Delete "${o.t.name}" for everyone in it?`))) return false;
    const raw = o.raw;
    try { await social.removeShared(raw.id); } catch { oops(); return false; }
    toast('Set task deleted', { label: 'Undo', fn: () => social.putShared(raw).then(() => toast('Restored'), oops) });
    fileCleanup({ sh: raw.id }, raw.files, () => S.soc?.shared.some(x => x.id === raw.id));
    return true;
  }
  const t = o.t; store.remove(t.id);
  toast(repeats(t) ? 'Deleted with all its repeats' : 'Item deleted', { label: 'Undo', fn: () => { store.put(t); toast('Restored'); } });
  if (social.on) fileCleanup({ uid: S.user.uid }, t.files, () => !!store.get(t.id));
  return true;
}

// Add / edit form
const setDue = picker(F.due, 'date'), setTime = picker(F.time, 'time'), setEnd = picker(F.end, 'time');
// End time: only with a start time (clearing the start clears it); stored as dur, the minutes from start to end
const HM = /^\d{2}:\d{2}$/;
function syncEnd() {
  const on = HM.test(F.time.value);
  if (!on && F.end.value) setEnd('');
  F.end.disabled = !on; F.end.placeholder = on ? 'End (optional)' : 'End time'; F.end.parentElement.title = on ? '' : 'Set a start time first';
  F.end.classList.remove('bad'); $('#endHint').hidden = true;
}
F.time.addEventListener('input', syncEnd); F.time.addEventListener('change', syncEnd);
F.end.addEventListener('input', () => { F.end.classList.remove('bad'); $('#endHint').hidden = true; });
let tyCol = EVC[0], shareSel = new Set(), subEd = [], fileEd = { keep: [], add: [] };
const syncPri = () => { $('#escRow').hidden = !(PRI[F.priority.value] > 1); };
F.priority.addEventListener('change', syncPri);
$('#tyPal').innerHTML = EVC.map(c => `<button type="button" role="radio" class="sw" data-c="${c}" style="--sw:${c}" aria-label="Color ${c}"></button>`).join('');
$('#dayPick').innerHTML = DOW.map((d, i) => `<button type="button" class="chip" data-dw="${i}" aria-pressed="false">${d}</button>`).join('');
// cur: the value the task already has (a hidden built-in still shows for a task that uses it)
function typeOptions(extra, cur = '') {
  const saved = [...store.types]; if (extra && !saved.some(c => low(c.name) === low(extra.name))) saved.push(extra);
  const hid = new Set(store.prefs.hideTypes || []), on = (name, v) => !hid.has(name) || v === cur;
  F.type.innerHTML = '<option value="">Type: Auto (from the name)</option>'
    + TYPES.filter(x => on(x, x)).map(x => `<option>${x}</option>`).join('')
    + (on('Birthday', '__b') ? '<option value="__b">Birthday</option>' : '') + (on('Holiday', '__h') ? '<option value="__h">Holiday</option>' : '')
    + saved.map(c => `<option value="c:${esc(c.name)}">${esc(c.name)}</option>`).join('') + '<option value="__c">Custom…</option>';
}
const savedType = name => store.types.find(c => low(c.name) === low(name));
function syncType() {
  const v = F.type.value, c = v === '__c' || v.startsWith('c:');
  $('#custBox').hidden = !c; F.typeC.hidden = v !== '__c'; $('#tyForget').hidden = !v.startsWith('c:') || !savedType(v.slice(2));
  $$('#tyPal .sw').forEach(b => b.setAttribute('aria-checked', String(b.dataset.c === tyCol)));
  F.type.dataset.ev = v === '__b' ? 'birthday' : v === '__h' ? 'holiday' : c ? 'custom' : '';
  F.type.style.setProperty('--evc', tyCol);
}
F.type.addEventListener('change', () => {
  const v = F.type.value;
  if (v.startsWith('c:')) tyCol = savedType(v.slice(2))?.color || tyCol;
  if (v === '__b' && F.repeat.value === 'never') { F.repeat.value = 'yearly'; syncRepeat(); }
  F.markable.checked = !(v === '__b' || v === '__h');
  syncType(); if (v === '__c') F.typeC.focus();
});
$('#tyPal').addEventListener('click', e => { const b = e.target.closest('.sw'); if (b) { tyCol = b.dataset.c; syncType(); } });
// Same choices as in the Task types window: move its tasks to a built-in type, or keep the label on them
$('#tyForget').onclick = () => {
  const n = F.type.value.slice(2);
  types.remove(n, () => { typeOptions(null, F.type.value); if (![...F.type.options].some(x => x.value === 'c:' + n)) F.type.value = ''; syncType(); });
};

// Repeat: the mini calendar previews the repeats (tap a day = the last one) or, for Pick dates, holds the picked days
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const ruleNow = () => ({ due: ISO.test(F.due.value) ? F.due.value : '', repeat: F.repeat.value, every: +F.every.value || 1, days: $$('#dayPick [aria-pressed=true]').map(b => +b.dataset.dw) });
// Dots on the mini calendar: your tasks and Set tasks on those days (not the one being edited)
function calMarks(a, b) {
  const m = new Map(), id = S.edit?.t?.id;
  for (const o of pool()) {
    if (o.src === 'fr' || o.t.id === id) continue;
    for (const d of occs(o.t, a, b, 31)) { const k = ymd(d); if (!m.has(k)) m.set(k, []); m.get(k).push(o.t.name); }
  }
  return m;
}
const mc = miniCal($('#mcal'), {
  marks: calMarks,
  onPick() {
    $('#mcal').classList.remove('bad'); $('#repHint').hidden = true;
    if (F.repeat.value === 'dates') { const f = mc.first(); if (f && f !== F.due.value) setDue(f); F.until.value = mc.last(); }
    else F.until.value = mc.until();
  },
});
function syncRepeat() {
  const r = F.repeat.value;
  F.every.hidden = r !== 'custom'; $('#dayPick').hidden = r !== 'days'; $('#mcal').hidden = r === 'never';
  if (r === 'days' && !$('#dayPick [aria-pressed=true]')) { const d = ISO.test(F.due.value) ? parse(F.due.value).getDay() : T.today.getDay(); $(`#dayPick [data-dw="${d}"]`).setAttribute('aria-pressed', 'true'); }
  $('#repHint').hidden = true; $('#mcal').classList.remove('bad');
  if (r === 'dates') {
    // Switching to Pick dates starts from the deadline
    if (!mc.dates().length && ISO.test(F.due.value)) mc.set({ mode: 'dates', dates: [F.due.value] });
    else mc.set({ mode: 'dates' });
    F.until.value = mc.last();
  } else if (r !== 'never') {
    if (F.until.value && ISO.test(F.due.value) && F.until.value < F.due.value) F.until.value = '';
    mc.set({ mode: 'rule', rule: ruleNow(), until: F.until.value });
  }
}
F.repeat.addEventListener('change', syncRepeat);
$('#dayPick').addEventListener('click', e => { const b = e.target.closest('[data-dw]'); if (!b) return; b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); if (!$('#mcal').hidden) mc.set({ rule: ruleNow() }); });
F.every.addEventListener('input', () => { if (F.repeat.value === 'custom') mc.set({ rule: ruleNow() }); });
// A new deadline moves the calendar's preview (a Pick dates task with nothing picked yet starts there)
F.due.addEventListener('change', () => {
  const r = F.repeat.value; if (r === 'never') return;
  if (r === 'dates') { if (!mc.dates().length && ISO.test(F.due.value)) { mc.set({ dates: [F.due.value], at: F.due.value }); F.until.value = mc.last(); } return; }
  if (F.until.value && ISO.test(F.due.value) && F.until.value < F.due.value) F.until.value = '';
  mc.set({ rule: ruleNow(), until: F.until.value, ...(ISO.test(F.due.value) ? { at: F.due.value } : {}) });
});
form.addEventListener('input', e => e.target.classList?.remove('bad'));
// Share picker: circles select their members
const circles = () => (store.prefs.circles || []).map(c => ({ ...c, members: (c.members || []).filter(isFriend) })).filter(c => c.members.length);
// Circles in every invite picker: a row of circle chips above the friends. Tapping one adds the circle's friends who can
// still be added (or takes them all off when they're all on). No circles yet: one chip that makes one.
function cirRow(pool, isOn) {
  if (!social.on) return '';
  if (!circles().length) return '<div class="chips cir-row"><button type="button" class="chip cchip cir-new" data-cir-new>◎ Make a circle <small>to invite a group in one tap</small></button></div>';
  const cs = circles().map(c => ({ ...c, ms: c.members.filter(m => pool.includes(m)) })).filter(c => c.ms.length);
  return cs.length ? `<div class="chips cir-row" role="group" aria-label="Circles">${cs.map(c => `<button type="button" class="chip cchip" data-icir="${esc(c.id)}" aria-pressed="${c.ms.every(isOn)}">◎ ${esc(c.name)} <small>${c.ms.length}</small></button>`).join('')}</div>` : '';
}
const cirPool = (id, pool) => (circles().find(c => c.id === id)?.members || []).filter(m => pool.includes(m));
const cirName = id => circles().find(c => c.id === id)?.name || 'the circle';
document.addEventListener('click', e => { if (e.target.closest('[data-cir-new]')) people.openCircle(); });
// In a Set task someone else made, the people already in it stay: you can add your friends, only its maker removes
const inAlready = () => (S.edit?.src === 'sh' && S.edit.t.by && S.edit.t.by !== S.user?.uid ? new Set(others(S.edit.t)) : new Set());
function renderShare(t) {
  const lock = inAlready(), maker = lock.size ? fname(S.edit.t.by) : '';
  $('#shareNote').hidden = !lock.size; $('#shareNote').textContent = lock.size ? `You can add your friends. Only ${maker} can remove people.` : '';
  const s = S.soc, box = $('#shareBox');
  const fr = s ? [...s.friends].filter(([, f]) => f.status === 'friends').map(([fid]) => fid) : [];
  const ids = [...new Set([...fr, ...(t ? others(t) : []), ...shareSel])];
  box.hidden = !social.on || !ids.length;
  $('#sharePick').innerHTML = ids.map(id => lock.has(id) ? `<button type="button" class="chip pchip in" aria-pressed="true" disabled title="Already in this task">${av(s?.profiles.get(id), 'mini')}${esc(fname(id))} ✓</button>`
    : `<button type="button" class="chip pchip" data-u="${esc(id)}" aria-pressed="${shareSel.has(id)}">${av(s?.profiles.get(id), 'mini')}${esc(fname(id))}</button>`).join('');
  const cs = circles(); $('#cirPick').hidden = !social.on;
  $('#cirPick').innerHTML = !cs.length ? cirRow(ids, () => false) : cs.map(c => `<button type="button" class="chip cchip" data-cir="${esc(c.id)}" aria-pressed="${c.members.every(m => shareSel.has(m))}">◎ ${esc(c.name)} <small>${c.members.length}</small></button>`).join('');
}
$('#sharePick').addEventListener('click', e => {
  const b = e.target.closest('[data-u]'); if (!b) return;
  if (!shareSel.has(b.dataset.u) && shareSel.size >= MAXF) return toast(`A Set task can have up to ${MAXF} friends`);
  shareSel.has(b.dataset.u) ? shareSel.delete(b.dataset.u) : shareSel.add(b.dataset.u); renderShare(S.edit?.t);
});
$('#cirPick').addEventListener('click', e => {
  const b = e.target.closest('[data-cir]'); if (!b) return;
  const c = circles().find(x => x.id === b.dataset.cir); if (!c) return;
  const lock = inAlready();
  if (c.members.every(m => shareSel.has(m))) c.members.forEach(m => lock.has(m) || shareSel.delete(m));
  else { c.members.forEach(m => shareSel.add(m)); if (shareSel.size > MAXF) { shareSel = new Set([...shareSel].slice(0, MAXF)); toast(`A Set task can have up to ${MAXF} friends`); } }
  renderShare(S.edit?.t);
});
// Subtasks editor
function renderSubEd(focusLast) {
  $('#subList').innerHTML = subEd.map(s => `<div class="sub-row"><input class="f" data-sid="${esc(s.id)}" value="${esc(s.text)}" maxlength="120" placeholder="Subtask" aria-label="Subtask"><button type="button" class="ic x" data-rm="${esc(s.id)}" aria-label="Remove subtask">&times;</button></div>`).join('');
  if (focusLast) $('#subList .sub-row:last-child input')?.focus();
}
const readSubs = () => { $$('#subList [data-sid]').forEach(i => { const s = subEd.find(x => x.id === i.dataset.sid); if (s) s.text = i.value; }); };
$('#subAdd').onclick = () => { readSubs(); if (subEd.length >= 30) return; subEd.push({ id: newId().slice(0, 8), text: '', done: false, who: '' }); renderSubEd(true); };
$('#subList').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { readSubs(); subEd = subEd.filter(s => s.id !== b.dataset.rm); renderSubEd(); } });
$('#subList').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-sid]')) { e.preventDefault(); $('#subAdd').click(); } });
// Attachments (Firebase only): images are shrunk; files up to ~650 KB each, 5 per task
const MAXB = 650e3;
function renderFiles() {
  $('#fileBox').hidden = !social.on;
  const all = [...fileEd.keep, ...fileEd.add];
  $('#fileList').innerHTML = all.map(f => `<span class="chip fchip">${esc(f.name)} <small>${fsize(f.size)}</small><button type="button" class="plain" data-frm="${esc(f.id)}" aria-label="Remove ${esc(f.name)}">&times;</button></span>`).join('');
  $('#fileAdd').hidden = all.length >= 5;
  $('#fileHint').textContent = all.length ? '' : 'Photos, PDFs and documents up to 650 KB each.';
}
const readAsData = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
async function shrink(file) {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) || file.size < 250e3) return { data: await readAsData(file), type: file.type, size: file.size };
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) return { data: await readAsData(file), type: file.type, size: file.size };
  const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const data = c.toDataURL('image/jpeg', 0.8);
  return { data, type: 'image/jpeg', size: Math.round(data.length * 0.75) };
}
$('#fileAdd').onclick = () => $('#fileIn').click();
$('#fileIn').onchange = async e => {
  const list = [...e.target.files]; e.target.value = '';
  for (const f of list) {
    if (fileEd.keep.length + fileEd.add.length >= 5) { toast('Up to 5 files per task'); break; }
    try {
      const r = await shrink(f);
      if (r.data.length > MAXB * 1.37) { toast(`"${f.name}" is too big (max 650 KB)`); continue; }
      fileEd.add.push({ id: newId().slice(0, 12).replace(/[^A-Za-z0-9]/g, ''), name: f.name.slice(0, 80), type: r.type, size: r.size, data: r.data });
    } catch { toast(`Couldn't read "${f.name}"`); }
  }
  renderFiles();
};
$('#fileList').addEventListener('click', e => { const b = e.target.closest('[data-frm]'); if (!b) return; fileEd.keep = fileEd.keep.filter(f => f.id !== b.dataset.frm); fileEd.add = fileEd.add.filter(f => f.id !== b.dataset.frm); renderFiles(); });

// o: existing own/Set item; opts.share: preselected friend uids; opts.preset: field values for a new item
function openForm(o = null, date = '', opts = {}) {
  const t = o?.t || null;
  S.edit = o; form.reset();
  $('#itemTitle').textContent = t ? (o.src === 'sh' ? 'Edit Set task:' : 'Edit item:') : opts.share?.length ? 'Set a task:' : 'Add an item:';
  $('#delBtn').hidden = !t;
  $('#delBtn').textContent = o?.src === 'sh' && o.t.by && o.t.by !== S.user.uid ? 'Leave' : 'Delete';
  const v = t || { name: '', type: '', location: '', repeat: 'never', notes: '', priority: '', escalate: false, event: '', ...opts.preset };
  let tv = v.type, extra = null; tyCol = EVC[0];
  if (v.event === 'birthday') tv = '__b';
  else if (v.event === 'holiday') tv = '__h';
  else if (v.event === 'custom' || (v.type && !TYPES.includes(v.type))) {
    const n = v.event === 'custom' ? v.eventName || v.type : v.type;
    tyCol = HEX.test(v.eventColor) ? v.eventColor : savedType(n)?.color || EVC[0]; extra = { name: n, color: tyCol }; tv = 'c:' + n;
  }
  typeOptions(extra, tv); F.type.value = tv; F.typeC.value = '';
  F.name.value = v.name; F.location.value = v.location || '';
  F.priority.value = v.priority || ''; F.escalate.checked = !!v.escalate; syncPri();
  // "Every N days" is gone from the menu; a task that already uses it keeps it (shown only for that task)
  F.repeat.querySelector('[data-legacy]')?.remove();
  if (v.repeat === 'custom') { const op = new Option('Repeat: Every N days', 'custom'); op.dataset.legacy = '1'; F.repeat.add(op); }
  F.repeat.value = REP_OK.includes(v.repeat) ? v.repeat : 'never'; F.every.value = v.every || ''; F.notes.value = v.notes || '';
  F.links.value = (v.links || []).join('\n');
  F.markable.checked = markable(v);
  $$('#dayPick [data-dw]').forEach(b => b.setAttribute('aria-pressed', String((v.days || []).includes(+b.dataset.dw))));
  setDue(t ? t.due || '' : v.due || date); setTime(v.time || ''); syncEnd(); setEnd(HM.test(v.time || '') && +v.dur > 0 ? endTime(v.time, v.dur) : ''); F.until.value = v.until || '';
  mc.set({ mode: v.repeat === 'dates' ? 'dates' : 'rule', dates: v.repeat === 'dates' ? v.dates || [] : [], until: v.until || '', rule: null, at: ISO.test(F.due.value) ? F.due.value : ymd(T.today) });
  shareSel = new Set(t ? others(t) : opts.share || []); renderShare(t);
  F.folder.innerHTML = folders.options(v.folder || ''); F.folder.value = folders.byId(v.folder) ? v.folder : ''; syncSec(v.fsec || '');
  subEd = (v.subs || []).map(s => ({ ...s })); renderSubEd();
  fileEd = { keep: [...(v.files || [])], add: [] }; renderFiles();
  $$('.f', form).forEach(el => el.classList.remove('bad'));
  syncType(); syncRepeat();
  // Extra fields stay folded unless something in them is already filled in (or a share/folder was preset)
  setMore((moreCount() > 0 && !!(t || opts.share?.length || opts.preset?.folder)) || F.repeat.value !== 'never' || F.type.value === '__c');
  show(itemDlg);
}
// The form asks for a name, date and time. "More options": type, repeat, priority, folder, location, sharing, subtasks, notes, links, files
const moreCount = () => [F.folder.value, F.location.value.trim(), !F.markable.checked, shareSel.size, subEd.length, F.notes.value.trim(), F.links.value.trim(), fileEd.keep.length + fileEd.add.length].filter(Boolean).length;
function setMore(open) {
  $('#moreBox').hidden = !open; $('#moreT').setAttribute('aria-expanded', String(open));
  const n = moreCount(), ty = F.type.value; // what's folded away, in a few words
  $('#moreSum').textContent = open ? '' : [ty ? F.type.selectedOptions[0]?.textContent : '', F.repeat.value !== 'never' && F.repeat.selectedOptions[0].textContent.replace('Repeat: ', ''), F.priority.value && F.priority.selectedOptions[0].textContent.replace('Priority: ', '') + ' priority', n && `${n} filled`].filter(Boolean).join(' · ') || 'type, repeat, folder, notes…';
}
$('#moreT').onclick = () => setMore($('#moreBox').hidden);
// Sections of the picked folder
function syncSec(cur) {
  const ss = folders.sections(F.folder.value); F.fsec.hidden = !ss.length;
  F.fsec.innerHTML = '<option value="">Section: None</option>' + ss.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
  F.fsec.value = ss.some(s => s.id === cur) ? cur : '';
}
// Picking a shared folder offers its members as the task's share list
F.folder.addEventListener('change', () => {
  syncSec('');
  const f = folders.byId(F.folder.value), add = (f?.members || []).filter(m => m !== S.user?.uid && isFriend(m) && !shareSel.has(m));
  if (!add.length || !social.on) return;
  add.slice(0, Math.max(0, MAXF - shareSel.size)).forEach(m => shareSel.add(m)); renderShare(S.edit?.t);
  toast(`Shared with the folder's members: ${add.map(fname).join(', ')}`);
});
const REP_OK = ['never', 'daily', 'weekly', 'monthly', 'yearly', 'days', 'dates', 'custom'];
// Build a full task from fields (quick add, birthday shortcut, imports)
function newTask(f) {
  const now = Date.now();
  const t = { id: newId(), name: '', type: 'Activity', location: '', due: '', time: '', repeat: 'never', every: null, days: [], dates: [], until: '', priority: '', escalate: false,
    event: '', eventName: '', eventColor: '', notes: '', subs: [], links: [], files: [], dur: 0, created: now, updated: now, done: false, doneOn: [], doneFrom: '', doneTs: 0, ...f };
  t.cat = catOf(t); return t;
}
// Move a task's files when it switches between "mine" and "Set task"
async function moveFiles(from, to, files, cat) {
  for (const f of files) {
    const d = await social.getFile(from, f.id).catch(() => null);
    if (!d) continue;
    const { cat: _, ...rest } = d;
    await social.putFile(to, f.id, to.uid ? { ...rest, cat } : rest);
    await social.delFile(from, f.id).catch(() => {});
  }
}

form.addEventListener('submit', async e => {
  e.preventDefault();
  let ty = F.type.value;
  if (!ty) { // Auto: "math quiz" is a Quiz, "Ana's birthday" a Birthday, anything else an Activity
    ty = parseQuick(F.name.value, T.today).type || 'Activity';
    if (ty === 'Birthday' || ty === 'Holiday') { if (ty === 'Birthday' && F.repeat.value === 'never' && ISO.test(F.due.value)) F.repeat.value = 'yearly'; F.markable.checked = false; ty = ty === 'Birthday' ? '__b' : '__h'; }
  }
  const r = F.repeat.value, picked = r === 'dates' ? mc.dates() : [];
  // Pick dates: the deadline is the first picked day and the last one ends the repeats
  const d = r === 'dates' ? mc.first() : /^\d{4}-\d{2}-\d{2}$/.test(F.due.value) ? F.due.value : '';
  const until = r === 'dates' ? mc.last() : r !== 'never' && /^\d{4}-\d{2}-\d{2}$/.test(F.until.value) ? F.until.value : '';
  const bad = [];
  if (!F.name.value.trim()) bad.push(F.name);
  if (ty === '__c' && !F.typeC.value.trim()) bad.push(F.typeC);
  if (r === 'dates' && !d) { bad.push($('#mcal')); $('#repHint').textContent = 'Pick at least one day on the calendar.'; $('#repHint').hidden = false; }
  else if (r !== 'never' && !d) { bad.push(F.due); $('#repHint').textContent = 'Repeats need a date.'; $('#repHint').hidden = false; }
  if (until && d && until < d) bad.push($('#mcal'));
  const tm = HM.test(F.time.value) ? F.time.value : '', en = tm && HM.test(F.end.value) ? F.end.value : '';
  if (en && en === tm) { bad.push(F.end); $('#endHint').textContent = 'The end time must be different from the start time.'; $('#endHint').hidden = false; }
  $$('.f', form).forEach(el => el.classList.toggle('bad', bad.includes(el)));
  $('#mcal').classList.toggle('bad', bad.includes($('#mcal')));
  if (bad.length) { const b = bad[0]; if (b !== F.name) setMore(true); return b.id === 'mcal' ? (b.querySelector('.mc-d[tabindex="0"]') || b).focus() : b.focus(); }
  // An end before the start: run past midnight, or did they mean the times the other way round?
  let dur = en && en !== tm ? durFrom(tm, en) : 0;
  if (en && en < tm) {
    const a = await ask(`The end time (${fmtTime(en)}) is earlier than the start time (${fmtTime(tm)}).`, {
      title: 'End before start', ok: `Continue until tomorrow, ${fmtTime(en)}`, alt: `I meant ${fmtTime(en)} – ${fmtTime(tm)}`, no: 'Go back' });
    if (!a) return F.end.focus();
    if (a === 'alt') { setTime(en); setEnd(tm); dur = durFrom(en, tm); }
  }

  // Type → fields
  let type = ty, event = '', eventName = '', eventColor = '';
  if (ty === '__b') { type = 'Birthday'; event = 'birthday'; }
  else if (ty === '__h') { type = 'Holiday'; event = 'holiday'; }
  else if (ty === '__c' || ty.startsWith('c:')) {
    const n = ty === '__c' ? F.typeC.value.trim() : ty.slice(2), std = TYPES.find(x => low(x) === low(n));
    if (std) type = std;
    else {
      type = eventName = n; event = 'custom'; eventColor = tyCol;
      const list = store.types.filter(c => low(c.name) !== low(n));
      const old = savedType(n); if (!old || old.color !== tyCol) store.setTypes([...list, { name: n, color: tyCol }]);
    }
  }
  readSubs();
  const prev = S.edit?.t, raw = S.edit?.raw, now = Date.now(), wasShared = S.edit?.src === 'sh';
  const t = {
    id: prev?.id || newId(), name: F.name.value.trim(), type, location: F.location.value.trim(), due: d,
    time: HM.test(F.time.value) ? F.time.value : '', dur,
    repeat: d ? r : 'never', every: r === 'custom' ? Math.min(365, Math.max(1, +F.every.value || 1)) : null,
    days: r === 'days' ? $$('#dayPick [aria-pressed=true]').map(b => +b.dataset.dw) : [], dates: d ? picked : [], until: d ? until : '',
    priority: F.priority.value, escalate: PRI[F.priority.value] > 1 && F.escalate.checked, event, eventName, eventColor, markable: F.markable.checked,
    notes: F.notes.value.trim(), subs: subEd.filter(s => s.text.trim()).map(s => ({ id: s.id, text: s.text.trim().slice(0, 120), done: !!s.done, who: s.who || '' })),
    links: [...new Set(F.links.value.split(/\s*\n\s*/).map(safeUrl).filter(Boolean))].slice(0, 10),
    files: [...fileEd.keep, ...fileEd.add.map(({ data, ...m }) => m)], focus: prev?.focus || 0, folder: folders.byId(F.folder.value) ? F.folder.value : '', fsec: folders.sections(F.folder.value).some(s => s.id === F.fsec.value) ? F.fsec.value : '',
    created: prev?.created || now, updated: now,
    done: !!prev?.done, doneOn: prev?.doneOn || [], doneFrom: prev?.doneFrom || '', doneTs: prev?.doneTs || 0, archived: !!prev?.archived,
  };
  t.cat = catOf(t);
  const bad2 = F.links.value.split(/\n/).map(x => x.trim()).filter(x => x && !safeUrl(x));
  if (bad2.length) { F.links.classList.add('bad'); return toast('Links must start with http:// or https://'); }
  const toShared = shareSel.size > 0;
  const oldOwn = prev ? (wasShared ? { sh: prev.id } : { uid: S.user.uid }) : null, newOwn = toShared ? { sh: t.id } : { uid: S.user.uid };
  const dropped = (prev?.files || []).filter(f => !t.files.some(x => x.id === f.id));
  const btn = form.querySelector('[type=submit]');
  await busy(btn, async () => {
    try {
      if (toShared) {
        const members = [S.user.uid, ...shareSel], { done, doneOn, doneFrom, doneTs, archived, ...rest } = t;
        // Editing keeps everyone's own check-offs (merge); new Set tasks start with mine
        const legacy = raw && !raw.mdone ? doneState(raw) : null;
        const mdone = !raw ? { [S.user.uid]: doneState(t) } : legacy ? Object.fromEntries((raw.members || []).map(m => [m, legacy])) : null;
        await social.putShared({ ...rest, members, by: raw?.by || S.user.uid, ...(mdone ? { mdone } : {}) }, !!raw);
        if (prev && !wasShared) { await moveFiles(oldOwn, newOwn, fileEd.keep, t.cat); store.remove(prev.id); }
        if (!prev || !wasShared || members.some(m => !(raw?.members || []).includes(m))) notify({ kind: 'shared', id: t.id });
      } else {
        if (wasShared) {
          if (!(await ask('No friends picked: this becomes your own task and is removed for the others. Continue?'))) return;
          await moveFiles(oldOwn, newOwn, fileEd.keep, t.cat);
          await social.removeShared(prev.id);
        }
        store.put(t);
      }
      for (const f of fileEd.add) await social.putFile(newOwn, f.id, { name: f.name, type: f.type, size: f.size, data: f.data, ...(newOwn.uid ? { cat: t.cat } : {}) });
      dropped.forEach(f => social.delFile(oldOwn || newOwn, f.id).catch(() => {}));
    } catch (x) { console.warn(x); return oops(); }
    close(itemDlg); toast(prev ? 'Changes saved' : toShared ? 'Set task added' : 'Item added');
  });
});
$('#delBtn').addEventListener('click', async () => { if (await delTask(S.edit)) close(itemDlg); });
function copyTask(k) {
  const o = byKey(k); if (!o) return;
  const { members, by, mdone, files, focus, ...rest } = o.t, now = Date.now();
  store.put({ ...rest, id: newId(), created: now, updated: now, done: false, doneOn: [], doneFrom: '', doneTs: 0, archived: false, subs: (rest.subs || []).map(s => ({ ...s, done: false, who: '' })), cat: catOf(rest) });
  toast('Copied to your tasks');
}
// Open an attachment
async function openFile(k, fid) {
  const o = byKey(k), f = o?.t.files?.find(x => x.id === fid); if (!o || !f) return;
  toast('Opening…');
  const d = await social.getFile(owner(o), fid).catch(() => null);
  if (!d?.data) return toast("Couldn't open that file.");
  if (!/^data:/.test(d.data)) return toast("Couldn't open that file.");
  let blob = await (await fetch(d.data)).blob();
  // Web pages and scripts are only ever saved, never opened inside Bukas
  if (!/^image\//.test(d.type) && /html|xml|svg|script/i.test(blob.type)) blob = new Blob([blob], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  if (/^image\//.test(d.type)) { $('#imgName').textContent = f.name; $('#imgView').src = url; $('#imgSave').href = url; $('#imgSave').download = f.name; show($('#imgDlg')); return; }
  const a = document.createElement('a'); a.href = url; a.download = f.name; a.target = '_blank'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60e3);
}

// Friends
const relOf = n => (n?.rel === 'Custom' ? n.relCustom || 'Custom' : n?.rel || 'Friend');
$('#frRel').innerHTML = [...RELS, 'Custom'].map(r => `<option>${r}</option>`).join('');
// Status picker (dropdown + custom)
const stOpts = '<option value="">Status: None</option>' + Object.keys(STATUS).map(k => `<option value="${k}">${STEMO[k]} ${k === 'custom' ? 'Custom…' : STATUS[k]}</option>`).join('');
function mountStatus(box) {
  box.innerHTML = `<select class="f stsel" aria-label="Status">${stOpts}</select><div class="stc" hidden><input class="f emo-in" maxlength="8" placeholder="😀" aria-label="Emoji"><input class="f stt" maxlength="24" placeholder="What are you up to?" aria-label="Status text"><button type="button" class="btn sm">Set</button></div>`;
  const sel = box.querySelector('select'), row = box.querySelector('.stc'), [em, tx] = row.querySelectorAll('input');
  sel.onchange = () => {
    if (sel.value !== 'custom') { row.hidden = true; delete row.dataset.open; return setStatus(sel.value); }
    row.hidden = false; row.dataset.open = '1'; em.value = S.user.statusEmoji || ''; tx.value = S.user.statusText || ''; tx.focus();
  };
  const go = () => {
    const e = firstChar(em.value.trim()), t = tx.value.trim();
    if (!e && !t) { tx.classList.add('bad'); return tx.focus(); }
    setStatus('custom', { statusEmoji: e, statusText: t });
  };
  row.querySelector('button').onclick = go;
  tx.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
  tx.addEventListener('input', () => tx.classList.remove('bad'));
}
const firstChar = v => { try { return [...new Intl.Segmenter().segment(v)][0]?.segment || ''; } catch { return [...v][0] || ''; } };
function syncStatus(box) {
  const sel = box.querySelector('select'), row = box.querySelector('.stc');
  if (!sel) return;
  if (row.dataset.open) { sel.value = 'custom'; row.hidden = false; return; }
  sel.value = S.user?.status || ''; row.hidden = true;
}
mountStatus($('#stBox')); mountStatus($('#youSt'));
function renderYou() {
  const u = S.user; if (!u) return;
  const bd = bdayIn(u.bday);
  $('#youAv').innerHTML = avS(u, 'lg');
  // Card color: any app color theme (animated ones animate here); friends see the color on your row
  const th = cardTh(u.card);
  $('#fYou').className = 'frow you' + (th ? ' fth-' + th : '');
  if ($('#youTh').value !== th) $('#youTh').value = th;
  if ($('#fYou').dataset.fx !== th) { $('#fYou').dataset.fx = th; bgfx(th, $('#fYou'), true); }
  $('#youName').innerHTML = `${esc(u.nick || u.name)} <small class="you-t">(you)</small>`;
  $('#youSub').textContent = [stText(u), classNow(u.sched), bd !== null ? `🎂 in ${bd} day${bd === 1 ? '' : 's'}` : '', QUIET.includes(u.status) ? 'Nudges are held until you change your status' : ''].filter(Boolean).join(' · ') || 'Set a status so friends know what you are up to';
  syncStatus($('#youSt'));
}

// Bottom-bar friends
const pinned = () => { const s = S.soc; if (!s) return []; return [...s.friends].filter(([fid, f]) => f.status === 'friends' && s.notes.get(fid)?.pin).sort((a, b) => (s.notes.get(a[0]).pinAt || 0) - (s.notes.get(b[0]).pinAt || 0)).map(([fid]) => fid).slice(0, 3); };
function renderNav() {
  const ids = S.user ? pinned() : [], el = $('#nPins');
  el.hidden = !ids.length; $('.bnav').classList.toggle('pinned', !!ids.length);
  const html = ids.map(fid => { const p = S.soc.profiles.get(fid) || { name: '…' }, st = stText(p);
    return `<button class="plain npin" data-fid="${esc(fid)}" aria-label="${esc(p.name)}${st ? ', ' + esc(st) : ''}" title="${esc(p.name)}${st ? ' · ' + esc(st) : ''}">${avS(p, 'nb')}</button>`; }).join('');
  if (el.innerHTML !== html) el.innerHTML = html;
}
$('#nPins').addEventListener('click', e => { const b = e.target.closest('[data-fid]'); if (b) openCard(b.dataset.fid); });
$('#frPin').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const fid = S.fr, on = b.dataset.v === '1', ps = pinned();
  if (!on) return ps.includes(fid) && saveNote(fid, { pin: false }, 'Removed from the bottom bar');
  if (ps.includes(fid)) return;
  if (ps.length >= 3) return openPinSwap(fid);
  saveNote(fid, { pin: true, pinAt: Date.now() }, 'Added to the bottom bar');
});
let pinNew = null;
function openPinSwap(fid) {
  pinNew = fid; $('#pinNew').textContent = fname(fid);
  $('#pinList').innerHTML = pinned().map(id => { const p = S.soc.profiles.get(id) || { name: '…' }; return frow(p, stText(p) || 'In the bottom bar', `<button class="btn sm" data-swap="${esc(id)}">Replace</button>`); }).join('');
  show($('#pinDlg'));
}
$('#pinList').addEventListener('click', e => {
  const b = e.target.closest('[data-swap]'); if (!b) return;
  busy(b, async () => {
    try { await Promise.all([social.setNote(b.dataset.swap, { pin: false }), social.setNote(pinNew, { pin: true, pinAt: Date.now() })]); close($('#pinDlg')); toast(`${fname(pinNew)} is now in the bottom bar`); }
    catch { oops(); }
  });
});

// Birthday shortcut: add a friend's birthday to my calendar (yearly)
const hasBday = fid => S.tasks.some(t => t.bdayOf === fid);
function addBday(fid) {
  const p = S.soc?.profiles.get(fid); if (!p?.bday || hasBday(fid)) return;
  const [m, d] = p.bday.split('-').map(Number), n = bdayIn(p.bday), next = addD(T.today, n);
  if (next.getMonth() !== m - 1 || next.getDate() !== d) return;
  store.put(newTask({ name: `${p.name}'s birthday`, type: 'Birthday', event: 'birthday', due: ymd(next), repeat: 'yearly', bdayOf: fid }));
  toast(`Added ${p.name}'s birthday to your calendar 🎂`);
}

// The Friends page: widgets first (frhome.js), and the full page each one opens
const bdays = s => [...s.friends].filter(([, f]) => f.status === 'friends').map(([fid]) => ({ fid, p: s.profiles.get(fid) || { name: '…' } })).map(r => ({ ...r, n: bdayIn(r.p.bday) })).filter(r => r.n !== null).sort((a, b) => a.n - b.n);
const bday = r => { const [m, d] = r.p.bday.split('-').map(Number); return `${MONTHS[m - 1].slice(0, 3)} ${d}`; };
const reqRow = r => frow(r.p, r.f.status === 'incoming' ? 'Wants to be your friend' : 'Request sent',
  r.f.status === 'incoming' ? `<button class="btn sm" data-acc="${r.fid}">Accept</button><button class="btn sm danger" data-rem="${r.fid}" data-q="decline">Decline</button>`
    : `<button class="btn sm danger" data-rem="${r.fid}" data-q="cancel">Cancel</button>`);
function renderFriends() {
  renderYou();
  const s = (S.soc = social.s), on = !!s;
  $('#frLocal').hidden = on; $('#frBody').hidden = !on;
  if (!on) return frs?.render();
  const rows = [...s.friends].map(([fid, f]) => ({ fid, f, p: s.profiles.get(fid) || { name: '…' } }));
  const req = rows.filter(r => r.f.status !== 'friends').sort((a, b) => (a.f.status > b.f.status ? 1 : -1));
  $('#fReqWrap').hidden = !req.length;
  $('#fReq').innerHTML = req.map(reqRow).join('');
  const fr = rows.filter(r => r.f.status === 'friends').sort((a, b) => a.p.name.localeCompare(b.p.name));
  const bds = bdays(s);
  $('#fBd').hidden = !bds.length; $('#fBdNone').hidden = !!bds.length;
  $('#fBd').innerHTML = bds.map(r => `<div class="bd${r.n === 0 ? ' now' : ''}">${avS(r.p)}<b>${esc(r.p.name)}</b><small>${bday(r)}</small><em>${r.n === 0 ? 'Today! 🎉' : r.n === 1 ? 'Tomorrow' : `in ${r.n} days`}</em>`
      + (hasBday(r.fid) ? '<small class="bd-in">✓ In your calendar</small>' : `<button class="btn sm bd-add" data-bd="${esc(r.fid)}">+ Calendar</button>`) + '</div>').join('');
  counters.render(fr);
  $('#fCount').textContent = fr.length;
  const pages = Math.max(1, Math.ceil(fr.length / FPAGE)); S.fpage = Math.min(S.fpage, pages);
  $('#fList').innerHTML = fr.slice((S.fpage - 1) * FPAGE, S.fpage * FPAGE).map(r => {
    const n = s.notes.get(r.fid) || {};
    const calls = (s.inbound.get(r.fid) || {}).nick;
    const sub = [r.p.nicked ? r.p.real : '', relOf(n), calls ? `Calls you “${calls}”` : '', stText(r.p), classNow(r.p.sched), n.pin ? '📌 In bar' : '', n.mute ? '🔕 Muted' : '', r.f.share ? 'You share' : 'Not sharing', n.show ? 'Showing theirs' : 'Theirs hidden'].filter(Boolean).map(esc).join(' · ');
    return frow(r.p, sub, `<button class="btn sm danger" data-rem="${r.fid}" data-q="remove">Remove</button><button class="ic gear2" data-set="${r.fid}" aria-label="Settings for ${esc(r.p.name)}" title="Settings"><svg><use href="#i-gear"/></svg></button>`, true, r.fid);
  }).join('');
  $('#fEmpty').hidden = fr.length > 0;
  pager($('#fPager'), S.fpage, pages, p => { S.fpage = p; renderFriends(); });
  people.renderFriendsExtras();
  frs?.render();
  if (S.fr && frDlg.open) renderFrDlg();
  if (S.fc && fcDlg.open) renderCard();
}
const frow = (p, sub, btns, raw, fid) => { const who = `${avS(p)}<div class="fi"><b>${esc(p.name)}</b><small>${raw ? sub : esc(sub)}</small></div>`;
  return `<div class="frow${cardTh(p.card) && ' fth-' + cardTh(p.card)}">${fid ? `<button class="plain frow-open" type="button" data-card="${esc(fid)}" aria-label="Open ${esc(p.name)}'s card">${who}</button>` : who}<div class="fa">${btns}</div></div>`; };

let qT, qN = 0;
async function search(q) {
  const res = $('#fRes'), n = ++qN; q = q.trim();
  if (!q) return (res.innerHTML = '');
  if (!USER_RE.test(q)) return (res.innerHTML = '<p class="hint">Usernames are 3–20 letters, numbers, _ . or -</p>');
  res.innerHTML = '<p class="hint">Searching…</p>';
  let p; try { p = await auth.lookup(q); } catch { p = undefined; }
  if (n !== qN) return;
  if (p === undefined) return (res.innerHTML = `<p class="hint">Couldn't search right now. Check your connection.</p>`);
  if (!p) return (res.innerHTML = `<p class="hint">No account named “${esc(q)}”.</p>`);
  const f = S.soc?.friends.get(p.uid)?.status;
  const btn = p.uid === S.user.uid ? '<small class="st">That’s you</small>'
    : S.soc?.blocked.has(p.uid) ? `<small class="st">Blocked</small><button class="btn sm" data-unblock="${p.uid}">Unblock</button>`
      : f === 'friends' ? '<small class="st">Already friends</small>' : f === 'outgoing' ? '<small class="st">Request sent</small>'
        : f === 'incoming' ? `<button class="btn sm" data-acc="${p.uid}">Accept</button>` : `<button class="btn sm" data-add-f="${p.uid}">Add friend</button>`;
  res.innerHTML = frow(p, '@' + p.name, btn);
}
$('#fSearch').addEventListener('submit', e => { e.preventDefault(); clearTimeout(qT); search(e.target.q.value); });
$('#fSearch').q.addEventListener('input', e => { clearTimeout(qT); qT = setTimeout(() => search(e.target.value), 450); });
$('#friends').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  const run = (fn, ok) => busy(b, async () => { try { await fn(); toast(ok); } catch (x) { console.warn(x); toast("Couldn't do that. Check your connection."); } });
  if (b.dataset.addF) { const to = b.dataset.addF; await run(() => social.request(to), 'Friend request sent'); notify({ kind: S.soc?.friends.get(to)?.status === 'friends' ? 'accept' : 'request', to }); search($('#fSearch').q.value); }
  else if (b.dataset.acc) { const to = b.dataset.acc; await run(() => social.accept(to), 'You are now friends'); notify({ kind: 'accept', to }); search($('#fSearch').q.value); }
  else if (b.dataset.rem) {
    const q = b.dataset.q, nm = fname(b.dataset.rem);
    if (q === 'remove' && !(await ask(`Remove ${nm} from your friends?`))) return;
    await run(() => social.remove(b.dataset.rem), q === 'remove' ? 'Friend removed' : q === 'decline' ? 'Request declined' : 'Request canceled');
  } else if (b.dataset.set) openFriend(b.dataset.set);
  else if (b.dataset.card) openCard(b.dataset.card);
  else if (b.dataset.bd) addBday(b.dataset.bd);
  else if (b.dataset.unblock) { await run(() => social.unblock(b.dataset.unblock), 'Unblocked'); search($('#fSearch').q.value); }
});

function openFriend(fid) { S.fr = fid; renderFrDlg(); show(frDlg); }
// Friend card: tap a friend to see their photo, status and the card style they picked (animated scenes animate here too)
const fcDlg = $('#fcDlg');
function openCard(fid) { S.fc = fid; renderCard(); show(fcDlg); }
function renderCard() {
  const fid = S.fc, s = S.soc, f = s?.friends.get(fid);
  if (!f || f.status !== 'friends') return close(fcDlg);
  const p = s.profiles.get(fid) || { name: 'Friend' }, th = cardTh(p.card), card = $('#fcCard');
  card.className = 'frow frcard' + (th ? ' fth-' + th : '');
  if (card.dataset.fx !== th) { card.dataset.fx = th; bgfx(th, card, true); }
  $('#fcAv').innerHTML = avS(p, 'xl');
  $('#fcName').textContent = p.name;
  $('#fcUser').textContent = [p.nicked ? p.real : '', p.user && p.user !== p.name ? '@' + p.user : ''].filter(Boolean).join(' · '); $('#fcUser').hidden = !$('#fcUser').textContent;
  const calls = (s.inbound.get(fid) || {}).nick; $('#fcCalls').hidden = !calls; $('#fcCalls').textContent = calls ? `${p.real || p.name} calls you “${calls}” 💕` : '';
  renderTogether(fid);
  const st = stText(p); $('#fcSt').textContent = st || 'No status set'; $('#fcSt').classList.toggle('none', !st);
  $('#fcSince').textContent = [classNow(p.sched), f.since ? 'Friends since ' + fmt(new Date(f.since), LONG) : ''].filter(Boolean).join(' · ');
  $('#fcSet').setAttribute('aria-label', `Settings for ${p.name}`);
}
$('#fcSet').onclick = () => { const fid = S.fc; close(fcDlg); setTimeout(() => openFriend(fid), 170); };
// Together: your day counters with them, and every group you're both in (funds, bills, trips, your circles). Each one opens its page.
let togGo = [];
function renderTogether(fid) {
  togGo = [];
  const row = (ic, t, sub, go) => { const i = togGo.push(go) - 1; return `<button type="button" class="plain tog-r" data-tog="${i}"><span class="tog-i" aria-hidden="true">${ic}</span><span class="tog-m"><b>${esc(t)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span><svg class="tog-c" aria-hidden="true"><use href="#i-chev"/></svg></button>`; };
  const sec = (h, items) => (items.length ? `<div class="tog-g"><h3 class="tog-h">${h}</h3>${items.join('')}</div>` : '');
  const ctrs = counters.chipsFor(fid);
  const groups = [...(fin?.together(fid) || []), ...(trips?.together(fid) || [])].map(x => row(x.ic, x.t, x.sub, x.go));
  const cirs = (store.prefs.circles || []).filter(c => (c.members || []).includes(fid)).map(c => row('◎', c.name, `${(c.members || []).length} in it · tap to edit`, () => people.openCircle(c.id)));
  const name = esc(fname(fid));
  $('#fcTog').innerHTML = `<h3 class="tog-title">You and ${name}</h3>`
    + `<div class="tog-g"><h3 class="tog-h">Day counters</h3><div class="chips tog-ctr">${ctrs}</div></div>`
    + sec('Savings goals, bills and trips', groups) + sec('Your circles', cirs)
    + (!groups.length && !cirs.length ? `<p class="hint left tog-none">No savings goals, bills, trips or circles with ${name} yet.</p>` : '');
}
$('#fcTog').addEventListener('click', e => {
  const b = e.target.closest('[data-tog]'); if (!b) return;
  const go = togGo[+b.dataset.tog]; close(fcDlg); setTimeout(() => go?.(), 170);
});

function renderFrDlg() {
  const fid = S.fr, s = S.soc, f = s?.friends.get(fid);
  if (!f || f.status !== 'friends') return close(frDlg);
  const n = s.notes.get(fid) || {}, p = s.profiles.get(fid) || { name: 'Friend' }, inb = s.inbound.get(fid) || {};
  $('#frCmp').setAttribute('aria-checked', String(S.cmp === fid));
  $('#frAv').innerHTML = avS(p, 'lg');
  $('#frName').textContent = p.name;
  if (document.activeElement !== $('#frNick')) $('#frNick').value = n.nick || '';
  $$('#frNickV button').forEach(b => b.setAttribute('aria-pressed', String(!!n.nickShare === (b.dataset.v === '1'))));
  $('#frNickV').hidden = !n.nick;
  $('#frSince').textContent = [stText(p), classNow(p.sched), f.since ? 'Friends since ' + fmt(new Date(f.since), LONG) : ''].filter(Boolean).join(' · ');
  counters.renderFor(fid);
  $$('#frDlg .fn').forEach(x => (x.textContent = p.name));
  $$('#frNickV .fn').forEach(x => (x.textContent = p.real || p.name));
  const rel = RELS.includes(n.rel) || n.rel === 'Custom' ? n.rel : 'Friend';
  $('#frRel').value = rel; $('#frRelC').hidden = rel !== 'Custom';
  if (document.activeElement !== $('#frRelC')) $('#frRelC').value = n.relCustom || '';
  $$('#frShare button').forEach(b => b.setAttribute('aria-pressed', String(!!f.share === (b.dataset.v === '1'))));
  $$('#frShow button').forEach(b => b.setAttribute('aria-pressed', String(!!n.show === (b.dataset.v === '1'))));
  $$('#frPin button').forEach(b => b.setAttribute('aria-pressed', String(!!n.pin === (b.dataset.v === '1'))));
  $$('#frMute button').forEach(b => b.setAttribute('aria-pressed', String(!!n.mute === (b.dataset.v === '1'))));
  $('#frNote').textContent = !n.show ? `${p.name}'s tasks are hidden from your Calendar and Tasks.`
    : !inb.share ? `${p.name} isn't sharing tasks with you yet.` : `Showing ${p.name}'s shared tasks in your Calendar and Tasks.`;
}
const saveNote = (fid, patch, msg) => social.setNote(fid, patch).then(() => msg && toast(msg), oops);
// Nickname: private in your notes; when shared, also on your friendship record, which that friend can read
async function saveNick(fid, nick, share) {
  nick = String(nick || '').trim().slice(0, 24);
  try {
    await social.setNote(fid, { nick, nickShare: !!share && !!nick });
    await social.setShare(fid, { nick: share && nick ? nick : '' });
    toast(!nick ? 'Nickname removed' : share ? `Nickname saved · ${S.soc?.profiles.get(fid)?.real || 'they'} can see it` : 'Nickname saved · only you see it');
  } catch (e) { console.warn('[Bukas] nickname', e); oops(); }
}
$('#frNick').addEventListener('change', e => saveNick(S.fr, e.target.value, !!S.soc?.notes.get(S.fr)?.nickShare));
$('#frNick').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
$('#frNickV').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) saveNick(S.fr, $('#frNick').value, b.dataset.v === '1'); });
$('#frRel').addEventListener('change', e => { $('#frRelC').hidden = e.target.value !== 'Custom'; saveNote(S.fr, { rel: e.target.value }, 'Relationship saved'); if (e.target.value === 'Custom') $('#frRelC').focus(); });
$('#frRelC').addEventListener('change', e => saveNote(S.fr, { relCustom: e.target.value.trim() }, 'Relationship saved'));
$('#frShare').addEventListener('click', e => { const b = e.target.closest('button'); if (b) social.setShare(S.fr, { share: b.dataset.v === '1' }).then(() => toast(b.dataset.v === '1' ? 'Sharing your tasks' : 'Stopped sharing'), oops); });
$('#frShow').addEventListener('click', e => { const b = e.target.closest('button'); if (b) saveNote(S.fr, { show: b.dataset.v === '1' }, b.dataset.v === '1' ? 'Showing their tasks' : 'Their tasks are hidden'); });
$('#frMute').addEventListener('click', e => { const b = e.target.closest('button'); if (b) saveNote(S.fr, { mute: b.dataset.v === '1' }, b.dataset.v === '1' ? `Nudges from ${fname(S.fr)} are muted` : 'Nudges allowed'); });
$('#frSet').onclick = () => { const fid = S.fr; close(frDlg); setTimeout(() => openForm(null, '', { share: [fid] }), 170); };
$('#frNudge').onclick = () => openNudge(S.fr);
// Compare calendars: a switch. On shows both-free days on your calendar; tap again (here or in the calendar bar) to turn it off.
$('#frCmp').onclick = () => {
  const fid = S.fr, on = S.cmp !== fid;
  plan.compare(on ? fid : null);
  $('#frCmp').setAttribute('aria-checked', String(S.cmp === fid));
  if (S.cmp === fid) close(frDlg); else toast('Compare is off');
};
$('#frBlock').onclick = () => people.block(S.fr);
$('#frReport').onclick = () => people.report(S.fr);

let flt = null;
$('#frFilter').onclick = () => {
  const fid = S.fr, s = S.soc, f = s.friends.get(fid), n = s.notes.get(fid) || {};
  flt = { fid, share: new Set(Array.isArray(f.shareCats) ? f.shareCats : ['*']), show: new Set(Array.isArray(n.showCats) ? n.showCats : ['*']) };
  $$('#fltDlg .fn').forEach(x => (x.textContent = fname(fid)));
  $('#fltSub').textContent = f.share ? '' : 'Sharing is off — these apply once you turn it on.';
  renderFlt(); show(fltDlg);
};
function chips(el, set, opts) {
  el.innerHTML = [['*', 'All'], ...opts].map(([c, l]) => `<button type="button" class="chip" data-c="${esc(c)}" aria-pressed="${set.has('*') ? c === '*' : set.has(c)}">${esc(l)}</button>`).join('');
}
function renderFlt() {
  chips($('#fltShare'), flt.share, catsFrom(S.tasks));
  chips($('#fltShow'), flt.show, catsFrom(S.soc.ftasks.get(flt.fid) || []));
}
for (const [id, k] of [['#fltShare', 'share'], ['#fltShow', 'show']]) $(id).addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return;
  const s = flt[k], c = b.dataset.c;
  if (c === '*') { s.clear(); s.add('*'); } else { s.delete('*'); s.has(c) ? s.delete(c) : s.add(c); if (!s.size) s.add('*'); }
  renderFlt();
});
$('#fltSave').onclick = () => busy($('#fltSave'), async () => {
  try {
    await Promise.all([social.setShare(flt.fid, { shareCats: [...flt.share].slice(0, 30) }), social.setNote(flt.fid, { showCats: [...flt.show] })]);
    close(fltDlg); toast('Filters saved');
  } catch { oops(); }
});

// Nudges
const sentAt = {};
let nudgeTo = null, nudgePre = '';
function openNudge(fid) {
  nudgeTo = fid; nudgePre = NUDGES[0]; $('#nudgeForm').reset(); $('#nudgeForm .err').textContent = '';
  $('#nudgeSub').textContent = 'to ' + fname(fid); renderNudgePre(); show(nudgeDlg);
}
const renderNudgePre = () => { $('#nudgePre').innerHTML = NUDGES.map(n => `<button type="button" class="chip" data-n="${esc(n)}" aria-pressed="${n === nudgePre}">${esc(n)}</button>`).join(''); };
$('#nudgePre').addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (b) { nudgePre = b.dataset.n; $('#nudgeForm').text.value = ''; renderNudgePre(); } });
$('#nudgeForm').text.addEventListener('input', e => { if (e.target.value.trim() && nudgePre) { nudgePre = ''; renderNudgePre(); } });
$('#nudgeForm').addEventListener('submit', e => {
  e.preventDefault(); const f = e.target, text = f.text.value.trim() || nudgePre, err = f.querySelector('.err');
  if (!text) return (err.textContent = 'Pick a message or write one.');
  if (Date.now() - (sentAt[nudgeTo] || 0) < 20000) return (err.textContent = 'Give them a moment before nudging again.');
  const p = S.soc?.profiles.get(nudgeTo);
  busy(f.querySelector('[type=submit]'), async () => {
    try {
      const id = newId().replace(/[^A-Za-z0-9]/g, '');
      await social.nudge(nudgeTo, text, id); sentAt[nudgeTo] = Date.now(); notify({ kind: 'nudge', to: nudgeTo, id });
      close(nudgeDlg); toast(QUIET.includes(p?.status) ? `Sent. ${fname(nudgeTo)} will see it when they're back 💤` : `Nudged ${fname(nudgeTo)} 👋`);
    } catch { err.textContent = "Couldn't send. Check your connection."; }
  });
});
let inNow = null;
const seenN = new Set();
// Show waiting pop-ups (nudges, study invites) unless I'm in Do not disturb / Sleeping
function popups() { checkNudges(); people.checkSessions(); counters.check(); ibx?.sweep(); }
// A nudge pops up once; after that it waits in the Inbox until it's cleared there
function checkNudges() {
  const all = (S.soc?.nudges || []).filter(n => !seenN.has(n.id));
  all.filter(n => S.soc.notes.get(n.from)?.mute || S.soc.blocked.has(n.from)).forEach(n => { seenN.add(n.id); social.dismiss(n.id).catch(() => {}); });
  const z = all.filter(n => !seenN.has(n.id) && !ibx?.popped(n.id));
  if (document.body.dataset.auth !== 'in' || inNow || !z.length || document.querySelector('dialog[open]') || QUIET.includes(S.user?.status)) return;
  inNow = z[0]; seenN.add(inNow.id); const p = S.soc.profiles.get(inNow.from) || { name: 'A friend' };
  $('#inAv').innerHTML = avS(p, 'xl'); $('#inTitle').textContent = `${p.name} nudged you 👋`; $('#inText').textContent = inNow.text;
  $('#inReply').hidden = !isFriend(inNow.from);
  show(inDlg);
}
async function dismissNudge() { const n = inNow; if (!n) return; inNow = null; ibx?.pop(n.id); } // it stays in the Inbox
$('#inOk').onclick = async () => { close(inDlg); await dismissNudge(); };
$('#inReply').onclick = async () => { const from = inNow?.from; close(inDlg); await dismissNudge(); setTimeout(() => openNudge(from), 180); };
inDlg.addEventListener('close', () => { if (inNow) dismissNudge(); });

// Events
$$('.sec[data-sec]').forEach(b => b.addEventListener('click', () => setSec(b.dataset.sec)));
$$('.range').forEach(b => b.addEventListener('click', () => setRange(b.dataset.range)));
$('#rPrev').onclick = () => shift(-1);
$('#rNext').onclick = () => shift(1);
$('#rLabel').onclick = () => {
  if (S.range === 'day' && +S.dd !== +T.today) { S.dd = T.today; renderTasks(); }
  else if (timeGrid() && S.wk) { S.wk = 0; renderTasks(); }
};
$('#sortBtn').onclick = () => { S.sort = S.sort === 'asc' ? 'desc' : 'asc'; saveUI(); renderTasks(); };
$('#tgBtn').onclick = () => { S.tview = !S.tview; S.wk = 0; saveUI(); renderTasks(); };
$('#fBarClear').onclick = $('#fBarCClear').onclick = () => { setFilters(F0); toast('Filters cleared'); };
cM.onchange = () => calGo(S.cy, +cM.value);
cY.onchange = () => {
  const y = +cY.value;
  if (S.cview === 'week') return calWeek(new Date(y, S.cw.getMonth(), S.cw.getDate()), Math.sign(y - S.cw.getFullYear()));
  if (S.cview === 'year') { const dir = Math.sign(y - S.cy); S.cy = y; return renderCal(dir); }
  calGo(y, S.cm);
};
$('#picks').addEventListener('click', e => {
  const b = e.target.closest('.pa'); if (!b) return;
  if (S.cview === 'week') return b.dataset.m ? calShift(+b.dataset.m) : calWeek(new Date(S.cw.getFullYear() + +b.dataset.y, S.cw.getMonth(), S.cw.getDate()), +b.dataset.y);
  if (S.cview === 'year') return calShift(+(b.dataset.y || b.dataset.m));
  b.dataset.m ? calGo(S.cy, S.cm + +b.dataset.m) : calGo(S.cy + +b.dataset.y, S.cm);
});
$('#cvSeg').addEventListener('click', e => { const b = e.target.closest('[data-cv]'); if (b) setCview(b.dataset.cv); });
$('#addBtn').onclick = () => openForm(null, S.range === 'day' ? ymd(S.dd) : '');
grid.addEventListener('click', e => { const c = e.target.closest('.card'); if (cardSwiped) { cardSwiped = false; return; } if (api.drag.busy()) return; if (c) openTask(c.dataset.k, c.dataset.o); });
$('#ctgBtn').onclick = () => { S.ctg = !S.ctg; saveUI(); renderCal(); };
// Calendar time grid: tasks open their details; class times and fund dates open that day
$('#ctg').addEventListener('click', e => {
  const b = e.target.closest('[data-k]'); if (!b || api.drag.busy()) return;
  if (byKey(b.dataset.k)) openTask(b.dataset.k, b.dataset.o); else openDay(parse(b.dataset.o));
});
const dayAt = e => { const d = e.target.closest('[data-date]'); return d && parse(d.dataset.date); };
cal.addEventListener('click', e => {
  if (plan.dragging()) return;
  const ym = e.target.closest('[data-ym]'); // year view: month name opens that month
  if (ym) { S.cm = +ym.dataset.ym; S.cview = 'month'; saveUI(); return renderCal(); }
  const d = dayAt(e); if (d) openDay(d);
});
cal.addEventListener('contextmenu', e => { const d = dayAt(e); if (d) { e.preventDefault(); if (!plan.dragging()) openDay(d); } });
$('#detList').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.edit) return openForm(byKey(b.dataset.edit));
  if (b.dataset.copy) return copyTask(b.dataset.copy);
  if (b.dataset.done) { const o = byKey(b.dataset.done); if (o) askDone(o, b.dataset.o); return; }
  if (b.dataset.del) { await delTask(byKey(b.dataset.del)); return; }
  if (b.dataset.arch) { const o = byKey(b.dataset.arch); if (o) setArchived(o, !o.t.archived); return; }
  if (b.dataset.com) { const o = byKey(b.dataset.com); if (o) people.openComments(o.t.id); return; }
  if (b.dataset.file) return openFile(b.dataset.file, b.dataset.fid);
  if (b.dataset.sub || b.dataset.claim) {
    const o = byKey(b.dataset.sub || b.dataset.claim); if (!o) return;
    const me = S.user.uid, subs = (o.t.subs || []).map(s => s.id !== b.dataset.sid ? s
      : b.dataset.sub ? { ...s, done: !s.done } : { ...s, who: s.who === me ? '' : me });
    S.det.keepScroll = true; saveTask(o, { subs });
  }
});
$('#detList').addEventListener('click', e => { const b = e.target.closest('[data-fopen]'); if (!b) return; close(detDlg); setSec('portfolio'); folders.openId(b.dataset.fopen); });
$('#detList').addEventListener('click', e => { const b = e.target.closest('[data-finopen]'); if (!b) return; close(detDlg); setSec('finance'); fin.openId(b.dataset.finopen); });
$('#detList').addEventListener('click', e => { const b = e.target.closest('[data-tpopen]'); if (!b) return; close(detDlg); trips.openId(b.dataset.tpopen); setSec('plans'); });
$('#detAdd').onclick = () => { const k = ymd(S.det.date); close(detDlg); setTimeout(() => openForm(null, k), 170); };
$('#goTasks').onclick = () => { const d = S.det?.date; close(detDlg); if (d) goDay(d); };
swipe($('#calendar'), (d, el) => {
  if (plan.dragging() || api.drag.busy()) return;
  const w = $('#ctgWrap'); // the week time grid scrolls sideways on small screens
  if (el?.closest?.('#ctgWrap') && w.scrollWidth > w.clientWidth + 2) return;
  calShift(d);
});
// Bottom bar: minimize to a thin line with an up arrow (remembered), tap or swipe up to bring it back
const bnav = $('.bnav');
function setNav(min) {
  S.nmin = min; saveUI();
  bnav.classList.toggle('mini', min); document.body.classList.toggle('nav-mini', min);
  const b = $('#navMin'); b.setAttribute('aria-expanded', String(!min));
  b.setAttribute('aria-label', min ? 'Show navigation bar' : 'Minimize navigation bar'); b.title = min ? 'Show' : 'Minimize';
}
setNav(S.nmin);
const hdr = $('.hdr');
function setHdr(min) {
  S.hmin = min; saveUI();
  hdr.classList.toggle('mini', min); document.body.classList.toggle('hdr-mini', min);
  const b = $('#hdrMin'); b.setAttribute('aria-expanded', String(!min));
  b.setAttribute('aria-label', min ? 'Show top bar' : 'Minimize top bar'); b.title = min ? 'Show' : 'Minimize';
}
setHdr(S.hmin);
$('#hdrMin').addEventListener('click', e => { e.stopPropagation(); setHdr(!S.hmin); });
$('#navMin').addEventListener('click', e => { e.stopPropagation(); setNav(!S.nmin); });
bnav.addEventListener('click', e => { if (S.nmin && !e.target.closest('#navMin')) setNav(false); });
{
  let y0 = null;
  bnav.addEventListener('touchstart', e => { y0 = e.touches[0].clientY; }, { passive: true });
  bnav.addEventListener('touchend', e => {
    if (y0 === null) return; const dy = e.changedTouches[0].clientY - y0; y0 = null;
    if (dy > 30 && !S.nmin) setNav(true); else if (dy < -20 && S.nmin) setNav(false);
  }, { passive: true });
}

// iPhones can leave the screen's measurements shifted after the keyboard closes (WebKit bug 297779), so the fixed bar sits too high,
// mostly when scrolling up. Measure by how much and move the bar (and messages) back: --vs. It's 0 whenever the numbers agree.
{
  const vv = window.visualViewport, root = document.documentElement;
  const typing = () => document.activeElement?.matches?.('input:not([type=checkbox],[type=radio],[type=range],[type=button],[type=file]),textarea,select,[contenteditable=true]');
  let raf = 0, was = 0;
  const fix = () => {
    raf = 0; if (!vv) return;
    let n = typing() || Math.abs(vv.scale - 1) > .01 ? 0 : Math.round(vv.offsetTop + vv.height - innerHeight);
    if (n < 2 || n > 140) n = 0;
    if (n !== was) { was = n; root.style.setProperty('--vs', n + 'px'); }
  };
  const ask = () => { raf ||= requestAnimationFrame(fix); };
  vv?.addEventListener('resize', ask); vv?.addEventListener('scroll', ask); addEventListener('scroll', ask, { passive: true });
  // Once the keyboard is gone, a one-pixel nudge makes the iPhone measure again
  const nudge = () => { if (!typing() && vv && vv.scale < 1.01 && vv.offsetTop > 1) { const y = scrollY; scrollTo(scrollX, y > 0 ? y - 1 : 1); scrollTo(scrollX, y); } ask(); };
  document.addEventListener('focusout', () => { setTimeout(nudge, 350); setTimeout(nudge, 900); });
}

// Minimize arrows: out of the way until wanted. Desktop: they appear when the pointer comes near the top or bottom edge (or over the bar).
// Phones: they appear for a few seconds after a swipe up or down.
{
  const B = document.body, near = (c, on) => B.classList.toggle(c, on);
  let raf = 0, peekT = 0;
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || raf || !matchMedia('(hover: hover)').matches) return;
    raf = requestAnimationFrame(() => { raf = 0; near('near-t', e.clientY < 110); near('near-b', e.clientY > innerHeight - 130); });
  }, { passive: true });
  document.addEventListener('mouseleave', () => { near('near-t', false); near('near-b', false); });
  const peek = () => { near('peek', true); clearTimeout(peekT); peekT = setTimeout(() => near('peek', false), 3000); };
  let ty = null;
  addEventListener('touchstart', e => { ty = e.touches[0].clientY; }, { passive: true });
  addEventListener('touchmove', e => { if (ty !== null && Math.abs(e.touches[0].clientY - ty) > 24) { ty = null; peek(); } }, { passive: true });
  addEventListener('scroll', () => { if (matchMedia('(pointer: coarse)').matches) peek(); }, { passive: true, capture: true });
  for (const b of $$('.nmin')) b.addEventListener('click', () => { if (matchMedia('(pointer: coarse)').matches) { setTimeout(() => b.blur(), 0); peek(); } });
}

// No pull-to-refresh: a downward pull that starts where nothing above can scroll is cancelled (the reload button does this job).
// CSS overscroll-behavior covers Android Chrome; this also covers iOS Safari and browsers that ignore it.
// Only for the page itself in a browser tab: installed apps have no pull-to-refresh, and pop-ups, menus and the sidebar are left alone
// (on iPhones, cancelling the first move of a touch cancels that whole scroll, which froze long forms).
{
  const app = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  let sx = 0, sy = 0, top = false;
  const atTop = el => { for (; el && el !== document.documentElement; el = el.parentElement) { if (el.scrollTop > 0) return false; } return (document.scrollingElement?.scrollTop || 0) <= 0; };
  if (!app) {
    addEventListener('touchstart', e => {
      const t = e.touches[0]; sx = t.clientX; sy = t.clientY;
      top = e.touches.length === 1 && !document.querySelector('dialog[open]') && !e.target.closest?.('dialog, .menu, .sp, input, textarea, select') && (visualViewport?.offsetTop || 0) <= 0 && atTop(e.target);
    }, { passive: true });
    addEventListener('touchmove', e => {
      if (!top || !e.cancelable) return;
      const t = e.touches[0], dy = t.clientY - sy, dx = t.clientX - sx;
      if (dy < 0 || Math.abs(dx) > Math.abs(dy)) { top = false; return; }
      if (dy > 6) e.preventDefault();
    }, { passive: false });
  }
}

// Reload button beside the profile picture: fetch any new version first, then reload (no need to pull down)
$('#rlBtn').onclick = async () => {
  const b = $('#rlBtn'); b.classList.add('spin'); b.disabled = true;
  try {
    const r = await navigator.serviceWorker?.getRegistration();
    if (r) {
      await Promise.race([r.update(), new Promise(z => setTimeout(z, 1500))]);
      if (r.installing || r.waiting) // a new version was found: reload once it is in charge (or after 4 s)
        await new Promise(z => { navigator.serviceWorker.addEventListener('controllerchange', z, { once: true }); setTimeout(z, 4000); });
    }
  } catch {}
  try { sessionStorage.setItem('bukas.ptr', '1'); } catch {} // skip the splash on this reload
  location.reload();
};

// Bottom bar: Today, Calendar, Tasks, More and + to start with. Which buttons it holds and their order can be changed (More → Customize). Pages first; shortcuts open things directly.
const NAVS = {
  today: ['Today', 'i-home'], calendar: ['Calendar', 'i-cal'], tasks: ['Tasks', 'i-list'], portfolio: ['Portfolio', 'i-book'], friends: ['Friends', 'i-users'], love: ['Love', 'i-hearts'], finance: ['Finance', 'i-coin'], plans: ['Plans', 'i-bag'], look: ['Theme Editor', 'i-brush'], settings: ['Settings', 'i-gear'],
  timer: ['Focus timer', 'i-clock', () => $('#tmFsGo').click()],
  search: ['Search', 'i-search', () => srch.open()], side: ['Sidebar', 'i-menu', () => $('#logoBtn').click()],
};
const NAV_DEF = ['today', 'calendar', 'tasks'];
const PHONE_Q = '(max-width: 700px), (max-height: 500px)'; // a phone held sideways is wide but short: it still gets the phone's 4-button bar
const navMax = () => (matchMedia(PHONE_Q).matches ? 4 : 7);
let navSel = load('doo.nav', null), navPend = '';
if (!load('doo.nav.v2', false)) { if (navSel) keep('doo.nav.old', navSel); navSel = null; keep('doo.nav', NAV_DEF); keep('doo.nav.v2', true); } // the simpler bar starts out the same for everyone, once
if (!Array.isArray(navSel) || !navSel.length) navSel = NAV_DEF;
navSel = navSel.filter(k => NAVS[k]);
if (!navSel.length) navSel = NAV_DEF;
function drawNav() {
  const on = navSel.slice(0, navMax()), on6 = on.length > 5;
  for (const b of $$('.bnav .sec[data-sec]')) { const i = on.indexOf(b.dataset.sec); b.hidden = i < 0; b.style.order = i * 2; }
  $$('.bnav .nqa').forEach(b => b.remove());
  on.forEach((k, i) => {
    if (!NAVS[k][2]) return;
    bnav.insertAdjacentHTML('beforeend', `<button class="sec nqa" type="button" data-qa="${k}" aria-label="${NAVS[k][0]}" title="${NAVS[k][0]}" style="order:${i * 2}"><svg aria-hidden="true"><use href="#${NAVS[k][1]}"/></svg></button>`);
  });
  $('#navAdd').style.order = 50; $('#addAny').style.order = 60; bnav.classList.toggle('many', on6); // the + is always last, by the thumb
  // a dot on More when a page that isn't on the bar has something waiting (an invite, a request)
  const off = Object.keys(PAGE_DOT).filter(k => !on.includes(k) && pageDot(k));
  $('#moreN').hidden = !off.length;
  $('#navAdd').setAttribute('aria-label', off.length ? `More (${off.map(k => NAVS[k][0]).join(', ')} ${off.length === 1 ? 'has' : 'have'} something new)` : 'More');
}
bnav.addEventListener('click', e => { const b = e.target.closest('[data-qa]'); if (b) NAVS[b.dataset.qa][2](); });
const saveNav = () => { keep('doo.nav', navSel); drawNav(); drawNavDlg(); };
function drawNavDlg() {
  const max = navMax(), n = navSel.length, full = n >= max;
  $('#navSub').textContent = `Up to ${max} buttons on ${max === 4 ? 'phones' : 'computers'}. The rest are always under More.`;
  const icon = k => `<svg aria-hidden="true"><use href="#${NAVS[k][1]}"/></svg>`;
  $('#navList').innerHTML = navSel.map((k, i) => `<div class="nv-row${i >= max ? ' off' : ''}${navPend ? ' pick' : ''}" data-k="${k}">`
    + (navPend ? `<button type="button" class="plain nv-swap" data-swap="${k}">${icon(k)}<span>${NAVS[k][0]}</span><small>Replace</small></button>`
      : `<span class="nv-i">${icon(k)}</span><span class="nv-t">${NAVS[k][0]}${i >= max ? ' <small>(hidden on this screen)</small>' : ''}</span>`
      + `<button type="button" class="ic" data-mv="-1" aria-label="Move ${NAVS[k][0]} left" ${i ? '' : 'disabled'}><svg><use href="#i-up"/></svg></button>`
      + `<button type="button" class="ic nv-dn" data-mv="1" aria-label="Move ${NAVS[k][0]} right" ${i < n - 1 ? '' : 'disabled'}><svg><use href="#i-up"/></svg></button>`
      + `<button type="button" class="ic x" data-rm aria-label="Remove ${NAVS[k][0]}" ${n > 1 ? '' : 'disabled'}>&times;</button>`)
    + '</div>').join('');
  const left = Object.keys(NAVS).filter(k => !navSel.includes(k));
  $('#navAvail').innerHTML = left.length ? left.map(k => `<button type="button" class="chip nv-chip" data-add="${k}" aria-pressed="${navPend === k}">${icon(k)}${NAVS[k][0]}</button>`).join('')
    : '<p class="hint left">Every button is already on the bar.</p>';
  $('#navHint').hidden = !navPend && !full;
  $('#navHint').textContent = navPend ? `Tap a button above to replace it with ${NAVS[navPend][0]}.` : `The bar is full (${max}). Pick a button below, then choose which one it replaces.`;
}
// More: every page and shortcut, one tap away (the button at the end of the bar, a long press on any
// bar button, a right click on the bar, or the Pages widget in the sidebar)
const PAGE_DOT = { friends: '#reqN', love: '#lvN', finance: '#finN', plans: '#tpN' };
const pageDot = k => { const b = PAGE_DOT[k] && $(PAGE_DOT[k]); return b && !b.hidden ? +b.textContent || 1 : 0; };
const PAGE_D = { today: 'What’s next and what’s left', settings: 'Account, look, notifications', calendar: 'Your month at a glance', tasks: 'Everything to do', portfolio: 'Folders, courses, files', friends: 'Friends and Set tasks', love: 'Your page as a couple', finance: 'Budget, bills, savings goals', plans: 'Trips, day by day', look: 'Style, color and background' };
const USE = { school: 'portfolio', money: 'finance', trips: 'plans', friends: 'friends', love: 'love' }; // what you said you'd use Bukas for (tour.js, prefs.use) and its page
const usePages = () => (Array.isArray(store.prefs.use) ? store.prefs.use : []).map(u => USE[u]).filter(Boolean);
function pagesHtml(short) {
  const mine = usePages(), keys = Object.keys(NAVS), first = ['today', 'calendar', 'tasks', ...mine]; // those come right after the three main pages
  return [...new Set([...first, ...keys])].filter(k => !NAVS[k][2] === !short).map(k => {
    const n = pageDot(k), cur = !short && S.sec === k;
    return `<button type="button" class="plain pg-t${cur ? ' on' : ''}" data-pg="${k}"${cur ? ' aria-current="page"' : ''}><span class="pg-i"><svg aria-hidden="true"><use href="#${NAVS[k][1]}"/></svg>${n ? `<b class="dotn">${n}</b>` : ''}</span>`
      + `<span class="pg-n"><b>${NAVS[k][0]}</b>${short ? '' : `<small>${cur ? 'You are here' : PAGE_D[k]}</small>`}</span></button>`;
  }).join('');
}
function drawPages() {
  const here = !!NAVS[S.sec] && !navSel.slice(0, navMax()).includes(S.sec); // on a page that isn't on the bar: More stands in for it
  $('#navAdd').classList.toggle('here', here); $('#navAdd').title = here ? `${NAVS[S.sec]?.[0] || 'This page'} · More` : 'More pages (or press and hold any button)';
  const w = $('#pgW'); if (w && !$('#sp').hidden) w.innerHTML = pagesHtml(false);
  if ($('#pgDlg').open) { $('#pgGrid').innerHTML = pagesHtml(false); $('#pgShort').innerHTML = pagesHtml(true); }
}
// Put the pages you picked on the bar, after what's already there (on a phone the first one fits, the rest stay under More)
function useBar(from = navSel) { navSel = [...new Set([...from, ...usePages()])].slice(0, 7); keep('doo.nav.use', S.user?.uid || ''); saveNav(); drawPages(); }
function openPages() { show($('#pgDlg')); drawPages(); }
function goPage(k) {
  if (!NAVS[k]) return;
  if (NAVS[k][2]) return NAVS[k][2]();
  setSec(k);
}
$('#pgDlg').addEventListener('click', e => { const b = e.target.closest('[data-pg]'); if (!b) return; close($('#pgDlg')); setTimeout(() => goPage(b.dataset.pg), NAVS[b.dataset.pg][2] ? 170 : 0); });
$('#pgW').addEventListener('click', e => { const b = e.target.closest('[data-pg]'); if (!b) return; sb.close(); setTimeout(() => goPage(b.dataset.pg), NAVS[b.dataset.pg][2] ? 280 : 0); });
$('#pgCustom').onclick = () => { close($('#pgDlg')); navPend = ''; drawNavDlg(); setTimeout(() => show($('#navDlg')), 170); };
$('#navAdd').onclick = e => { e.stopPropagation(); openPages(); };
// Add anything: the + at the end of the bar opens a menu that grows out of it. What fits the page you're on comes first
const ADDS = {
  task: ['Task', 'i-list', 'Homework, a quiz, an errand', () => openForm(null, S.sec === 'today' || (S.sec === 'tasks' && S.range === 'day') ? ymd(S.sec === 'today' ? T.today : S.dd) : '')],
  load: ['Class or study load', 'i-cap', 'From a picture, or typed in', () => api.studyLoad.open()],
  spend: ['Expense', 'i-coin', 'What you spent', () => fin.addEntry()],
  rem: ['Reminder', 'i-bell', 'Every hour, day, week…', () => rems.add()],
  trip: ['Trip', 'i-bag', 'Plan it day by day', () => trips.add()],
  photo: ['Photo', 'i-photo', 'This month’s photobooth', () => { setSec('love'); love.addPhoto(); }],
  folder: ['Folder', 'i-folder', 'Collect tasks in one place', () => folders.add()],
};
const ADD_1ST = { portfolio: 'load', finance: 'spend', plans: 'trip', love: 'photo' };
const adDlg = $('#adDlg');
function openAdd() {
  const f = ADD_1ST[S.sec] || 'task', ok = Object.keys(ADDS).filter(k => k !== 'photo' || love.paired()), first = ok.includes(f) ? f : 'task';
  $('#adGrid').innerHTML = [first, ...ok.filter(k => k !== first)].map((k, i) => `<button type="button" class="plain pg-t${i ? '' : ' ad-1'}" style="--n:${ok.length - 1 - i}" data-ad="${k}"><span class="pg-i"><svg aria-hidden="true"><use href="#${ADDS[k][1]}"/></svg></span><span class="pg-n"><b>${ADDS[k][0]}</b><small>${ADDS[k][2]}</small></span></button>`).join('');
  $('#adQa').reset(); $('#adPrev').hidden = true;
  // The menu's own × lies exactly on the +, so the button seems to turn into it. No + on screen (minimized bar): the corner it'd be in
  const r = $('#addAny').getBoundingClientRect(), s = r.width || 48;
  const x = r.width ? innerWidth - r.right : 16, y = r.width ? innerHeight - r.bottom : 24;
  for (const [k, v] of [['--ax', x], ['--ay', y], ['--as', s]]) adDlg.style.setProperty(k, v + 'px');
  navigator.vibrate?.(8); show(adDlg); $('.dlg-body', adDlg).scrollTop = 0;
  if (matchMedia('(pointer: fine)').matches) $('#adQa').q.focus(); // not on phones, where the keyboard would cover the choices
}
$('#addAny').onclick = openAdd;
addEventListener('resize', () => { if (adDlg.open && $('#addAny').offsetWidth) { const r = $('#addAny').getBoundingClientRect(); adDlg.style.setProperty('--ax', innerWidth - r.right + 'px'); adDlg.style.setProperty('--ay', Math.max(0, innerHeight - r.bottom) + 'px'); } });
$('#adGrid').addEventListener('click', e => { const b = e.target.closest('[data-ad]'); if (!b) return; close(adDlg); setTimeout(ADDS[b.dataset.ad][3], 170); });
{ // press and hold (or right click) a bar button
  let lp = null, fired = 0;
  const stop = () => { clearTimeout(lp?.t); lp = null; };
  bnav.addEventListener('pointerdown', e => {
    const b = e.target.closest('.sec'); if (!b || e.button > 0) return;
    stop(); lp = { x: e.clientX, y: e.clientY, t: setTimeout(() => { lp = null; fired = Date.now(); navigator.vibrate?.(12); openPages(); }, 480) };
  });
  bnav.addEventListener('pointermove', e => { if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 10) stop(); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => bnav.addEventListener(t, stop));
  bnav.addEventListener('click', e => { if (Date.now() - fired < 700) { e.stopPropagation(); e.preventDefault(); } }, true); // the press already opened the list
  bnav.addEventListener('contextmenu', e => { if (!e.target.closest('.sec')) return; e.preventDefault(); stop(); if (Date.now() - fired > 700) openPages(); });
}
$('#navDlg').addEventListener('click', e => {
  const row = e.target.closest('.nv-row'), k = row?.dataset.k, i = navSel.indexOf(k);
  const sw = e.target.closest('[data-swap]'), add = e.target.closest('[data-add]');
  if (sw) { navSel = navSel.map(x => (x === sw.dataset.swap ? navPend : x)); navPend = ''; return saveNav(); }
  if (add) {
    const a = add.dataset.add;
    if (navSel.length < navMax()) { navSel = [...navSel, a]; navPend = ''; return saveNav(); }
    navPend = navPend === a ? '' : a; return drawNavDlg();
  }
  if (e.target.closest('[data-mv]') && k) { const j = i + +e.target.closest('[data-mv]').dataset.mv; [navSel[i], navSel[j]] = [navSel[j], navSel[i]]; navSel = [...navSel]; return saveNav(); }
  if (e.target.closest('[data-rm]') && k && navSel.length > 1) { navSel = navSel.filter(x => x !== k); return saveNav(); }
  if (e.target.closest('#navReset')) { navSel = [...NAV_DEF]; navPend = ''; saveNav(); }
});
matchMedia(PHONE_Q).addEventListener?.('change', () => { drawNav(); if ($('#navDlg').open) drawNavDlg(); });
drawNav();

// Swipe right on a task card to mark it done (or not done). Friends' tasks and events can't be swiped.
// Swipe left on one of your own (or a Set) task to show Tomorrow / Edit / Delete behind it; tap the card or anywhere else to put it back.
let cardSwiped = false;
{
  const GO = 90, TW = 96; // TW: how far a card slides to show its actions
  let c = null, x0 = 0, y0 = 0, dx = 0, lock = '', base = 0;
  let open = null, tray = null; // the card whose actions are showing, and the tray behind it
  const tomorrow = o => { const d = o.t.due && parse(o.t.due); return !d || d <= T.today ? addD(T.today, 1) : addD(d, 1); };
  function shut(now) {
    const el = open, tr = tray; open = tray = null; if (!el) return;
    el.classList.remove('sl'); el.classList.add('sl-snap'); el.style.setProperty('--lx', '0px'); tr?.classList.remove('on');
    setTimeout(() => { el.classList.remove('sl-snap'); el.style.removeProperty('--lx'); tr?.remove(); }, now ? 0 : 260);
  }
  function trayFor(el) {
    const o = byKey(el.dataset.k); if (!o) return null;
    const nxt = tomorrow(o), lbl = +nxt === +addD(T.today, 1) ? 'Tomorrow' : '+1 day';
    const t = document.createElement('div'); t.className = 'cact'; t.dataset.k = el.dataset.k;
    t.style.cssText = `left:${el.offsetLeft}px;top:${el.offsetTop}px;width:${el.offsetWidth}px;height:${el.offsetHeight}px;--tw:${TW}px`;
    t.innerHTML = `<button type="button" class="plain ca-b ca-tm" data-ca="tm" aria-label="Move to ${lbl === 'Tomorrow' ? 'tomorrow' : fmt(nxt, SHORT)}"><svg aria-hidden="true"><use href="#i-cal"/></svg>${lbl}</button>`
      + `<button type="button" class="plain ca-b ca-ed" data-ca="ed"><svg aria-hidden="true"><use href="#i-pen"/></svg>Edit</button>`
      + `<button type="button" class="plain ca-b ca-del" data-ca="del"><svg aria-hidden="true"><use href="#i-trash"/></svg>${o.src === 'sh' && o.t.by && o.t.by !== S.user?.uid ? 'Leave' : 'Delete'}</button>`;
    grid.append(t); return t;
  }
  grid.addEventListener('touchstart', e => {
    if (e.target.closest('.cact')) { c = null; return; }
    const el = e.target.closest('.card[data-sw],.card[data-sl]'); c = null;
    if (open && el !== open) shut();
    if (!el || e.touches.length > 1) return;
    c = el; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; lock = ''; base = el === open ? -TW : 0;
  }, { passive: true });
  grid.addEventListener('touchmove', e => {
    if (!c || api.drag.active()) return; // a held card is being dragged to a day, not swiped
    const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
    if (!lock) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
      const side = Math.abs(mx) > Math.abs(my) * 1.3;
      lock = !side ? 'no' : base ? 'l' : mx > 0 ? (c.hasAttribute('data-sw') ? 'x' : 'no') : (c.hasAttribute('data-sl') ? 'l' : 'no');
      if (lock === 'l' && !tray) { tray = trayFor(c); open = c; if (!tray) { lock = 'no'; open = null; } }
    }
    if (lock === 'x') {
      dx = Math.max(0, mx); const p = Math.min(1, dx / GO);
      c.classList.add('swiping'); c.classList.toggle('sw-go', p >= 1);
      c.style.setProperty('--sx', Math.min(dx, GO * 1.4) + 'px'); c.style.setProperty('--sp', p);
    } else if (lock === 'l') {
      if (!tray) { c = null; return; } // the list redrew or the page scrolled under the finger: drop this swipe
      dx = base + mx; const x = dx > 0 ? 0 : dx < -TW ? -TW - (-TW - dx) * .25 : dx; // a little give past the end
      c.classList.remove('sl-snap'); c.classList.add('sl'); c.style.setProperty('--lx', x + 'px');
      tray.classList.add('on'); tray.style.setProperty('--tp', Math.min(1, -x / TW));
    }
  }, { passive: true });
  const end = () => {
    if (!c) return; const el = c, go = lock === 'x' && dx >= GO; c = null;
    if (lock === 'x' || lock === 'l') { cardSwiped = true; setTimeout(() => (cardSwiped = false), 400); } // the panel's week swipe and the card's click ignore this gesture
    if (lock === 'l') {
      if (!tray || open !== el) return;
      if (dx < -TW / 2) { el.classList.add('sl-snap'); el.style.setProperty('--lx', -TW + 'px'); tray.style.setProperty('--tp', 1); navigator.vibrate?.(8); setTimeout(() => el.classList.remove('sl-snap'), 260); }
      else shut();
      return;
    }
    el.classList.remove('swiping', 'sw-go'); el.style.removeProperty('--sx'); el.style.removeProperty('--sp');
    if (go) { const o = byKey(el.dataset.k); if (o) { navigator.vibrate?.(10); askDone(o, el.dataset.o); } }
  };
  grid.addEventListener('touchend', end, { passive: true });
  grid.addEventListener('touchcancel', end, { passive: true });
  // a tap on the open card puts it back instead of opening it; a tap or scroll anywhere else does too
  grid.addEventListener('click', e => { if (open && e.target.closest('.card') === open) { e.stopImmediatePropagation(); cardSwiped = false; shut(); } }, true);
  document.addEventListener('pointerdown', e => { if (open && !e.target.closest('.cact') && !grid.contains(e.target)) shut(); }, true);
  addEventListener('scroll', () => open && !c && shut(), { passive: true }); // not while the finger is still swiping it
  grid.addEventListener('click', async e => {
    const b = e.target.closest('.cact [data-ca]'); if (!b) return;
    e.stopPropagation();
    const o = byKey(b.closest('.cact').dataset.k), a = b.dataset.ca; shut(true);
    if (!o) return;
    if (a === 'ed') openForm(o);
    else if (a === 'del') delTask(o);
    else { const no = api.drag.why(o, true); if (no) return toast(no); api.drag.moveDay(o, tomorrow(o)); }
  });
  shutCard = () => shut(true); // the list redraws: drop a tray that points at a card that's gone
}

swipe($('#panel'), (d, el) => {
  if (cardSwiped) { cardSwiped = false; return; }
  if (api.drag.busy()) return;
  const w = $('#tgWrap'); // let the time grid scroll sideways on small screens
  if (timeGrid() && el?.closest?.('#tgWrap') && w.scrollWidth > w.clientWidth + 2) return;
  shift(d);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !menu.hidden) return closeMenu(true);
  if (e.key === 'Escape' && sb.isOpen()) return sb.close();
  if (document.body.dataset.auth !== 'in' || document.querySelector('dialog[open]') || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && S.sec !== 'friends' && !e.shiftKey) (S.sec === 'calendar' ? calShift : shift)(e.key === 'ArrowRight' ? 1 : -1); // Shift+arrows reschedule a focused task instead
  else if (e.key === 'n' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); openForm(); }
  else if (e.key === 'q' && !e.ctrlKey && !e.metaKey && S.sec === 'tasks') { e.preventDefault(); $('#qaForm').q.focus(); }
  else if (e.key === 'f' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); toggleFull(); }
});

// Profile menu
const menu = $('#menu'), meBtn = $('#meBtn');
function renderMe() {
  const u = S.user; if (!u) return;
  $('#meAv').innerHTML = avS(u);
  $('#menuAv').innerHTML = avS(u, 'lg');
  $('#menuName').textContent = u.nick || u.name;
  if (S.sec === 'settings') renderSet();
  $('#syncMode').textContent = store.mode === 'firebase' ? 'Synced across your devices' : 'This device only';
  $('#miInvite').hidden = !social.on;
  syncStatus($('#stBox'));
  if (S.sec === 'friends') { renderYou(); frs?.render(); }
  renderNav();
}
async function setStatus(st, extra = {}, silent) {
  try {
    const was = S.user.status;
    S.user = { ...S.user, ...(await auth.patch({ status: st, ...extra })) };
    if (!silent) { $$('.stc').forEach(r => { r.hidden = true; delete r.dataset.open; }); document.activeElement?.blur?.(); }
    renderMe(); if (!silent) toast(st ? `Status: ${stText(S.user)}` : 'Status cleared');
    if (QUIET.includes(was) && !QUIET.includes(st)) popups(); // show held nudges
  } catch { if (!silent) oops(); }
}
// While the focus timer runs, show 📚 Studying (only if no other status was set)
async function autoStatus(on) {
  if (!S.user) return;
  const cur = S.user.status || '';
  if (on) { if (cur === '' || cur === 'free') { keep('doo.prevSt', cur || 'none'); await setStatus('studying', {}, true); } }
  else {
    const prev = load('doo.prevSt', null);
    if (prev !== null) { localStorage.removeItem('doo.prevSt'); if (cur === 'studying') await setStatus(prev === 'none' ? '' : prev, {}, true); }
  }
}
async function updPushLbl() {
  const st = await pushState();
  $('#pushLbl').textContent = 'Notifications: ' + ({ on: 'On', local: 'While open', off: 'Off', denied: 'Blocked', 'ios-install': 'Off', unsupported: 'Not supported' })[st];
  $('#miPush').setAttribute('aria-label', $('#pushLbl').textContent);
  return st;
}
function openMenu() {
  delete $('#stBox .stc').dataset.open; renderMe(); menu.hidden = false; menu.classList.remove('closing'); meBtn.setAttribute('aria-expanded', 'true');
  menu.style.top = $('.hdr').getBoundingClientRect().bottom + 6 + 'px';
}
function closeMenu(focus) {
  if (menu.hidden || menu.classList.contains('closing')) return;
  menu.classList.add('closing'); meBtn.setAttribute('aria-expanded', 'false');
  setTimeout(() => { menu.hidden = true; menu.classList.remove('closing'); }, 150);
  if (focus) meBtn.focus();
}
meBtn.onclick = () => (menu.hidden ? openMenu() : closeMenu());
document.addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target) && !meBtn.contains(e.target)) closeMenu(); });
menu.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act; if (a !== 'push') closeMenu();
  doAct(a, b);
});
// Settings: one page for the account, notifications, look, tools and data (the gear, your photo's menu, or More)
const setV = $('#settings');
function renderSet() {
  const u = S.user; if (!u) return;
  $('#setAv').innerHTML = avS(u, 'lg');
  $('#setName').textContent = u.nick || u.name;
  $('#setUser').textContent = '@' + u.name;
  $('#setSync').textContent = store.mode === 'firebase' ? 'Synced across your devices' : 'This device only';
  $('#miInvite').hidden = !social.on;
  $('#settings [data-act=nick]').hidden = !social.on;
  $('#setLux').textContent = lux() ? 'Switch to light mode' : 'Switch to dark mode';
  findSet();
}
// Search: a setting matches by its name or by words people might look for (data-q)
function findSet() {
  const q = low($('#setFind').value).split(/\s+/).filter(Boolean); let n = 0;
  for (const g of $$('.set-g', setV)) {
    const head = low($('h3', g).textContent); let on = 0;
    for (const r of $$('.mi, .set-s', g)) { const t = low(`${head} ${r.dataset.act ? r.textContent : r.firstElementChild.textContent} ${r.dataset.q || ''}`), hit = q.every(w => t.includes(w)); r.classList.toggle('no', !hit); if (hit && !r.hidden) on++; }
    g.hidden = !on; n += on;
  }
  $('#setNone').hidden = !!n;
}
$('#setFind').addEventListener('input', findSet);
$('#setBtn').onclick = () => { closeMenu(); setSec('settings'); };
setV.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) doAct(b.dataset.act, b); });
$('#nickForm').addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target, v = f.nick.value.replace(/\s+/g, ' ').trim();
  if (v.length > 30) return (f.querySelector('.err').textContent = 'Keep it to 30 characters.');
  busy(f.querySelector('[type=submit]'), async () => {
    try { S.user = { ...S.user, ...(await auth.patch({ nick: v })) }; renderMe(); renderSet(); close($('#nickDlg')); toast(v ? 'Display name saved' : 'Friends see your username'); }
    catch (x) { f.querySelector('.err').textContent = x.message; }
  });
});
function doAct(a, b) {
  if (a === 'nick') { $('#nickForm').reset(); $('#nickForm .err').textContent = ''; $('#nickForm').nick.value = S.user.nick || ''; show($('#nickDlg')); }
  else if (a === 'photo') openPic();
  else if (a === 'bday') openBday();
  else if (a === 'pass') { $('#pwForm').reset(); $('#pwForm .err').textContent = ''; show(pwDlg); }
  else if (a === 'name') { $('#unForm').reset(); $('#unForm .err').textContent = ''; $('#unForm').user.value = S.user.name; show(unDlg); }
  else if (a === 'out') signOut();
  else if (a === 'push') togglePush(b);
  else if (a === 'invite') people.openInvite();
  else if (a === 'export') plan.openExport();
  else if (a === 'rec') newRecovery(true);
  else if (a === 'del') {
    $('#delForm').reset(); $('#delForm .err').textContent = ''; $('#delShared').hidden = !social.on; show($('#delDlg'));
  }
  else if (a === 'full') toggleFull();
  else if (a === 'settings') setSec('settings');
  else if (a === 'lux') reveal(b, () => { setLux(!lux()); renderSet(); });
  else if (a === 'nav') { navPend = ''; drawNavDlg(); show($('#navDlg')); }
  else if (a === 'tools') $('#spAddW').click();
  else if (a === 'load') api.studyLoad.open();
  else if (a === 'reload') $('#rlBtn').click();
  else if (a === 'tour') tour.open();
  else if (a === 'types') types.open();
  else if (a === 'rems') rems.open();
  else if (a === 'look') goPage('look');
}
// Full screen (hides the browser's bars). iPhone Safari only allows it for videos, so explain the Home Screen app instead.
const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
const fsOK = () => !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
const isIOS = /iP(hone|od)/.test(navigator.userAgent);
const isApp = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
function toggleFull() {
  if (fsEl()) return (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  if (!fsOK()) {
    if (isIOS && isApp()) return toast("Bukas is already full screen. iPhone keeps the clock and battery bar.");
    if (isIOS) return toast('iPhone only allows full screen for videos. Tap Share → Add to Home Screen, then open Bukas from there: no Safari bars.');
    return toast("This browser doesn't allow full screen.");
  }
  const el = document.documentElement;
  // Must run straight from the tap
  Promise.resolve(el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen()).catch(() => toast("Couldn't switch to full screen."));
}
function updFull() {
  const on = !!fsEl();
  $('#fullLbl').textContent = on ? 'Exit full screen' : 'Full screen';
  $('#miFull').setAttribute('aria-label', $('#fullLbl').textContent);
  $('#miFull use').setAttribute('href', on ? '#i-shrink' : '#i-expand');
  $('#fsBtn').setAttribute('aria-label', $('#fullLbl').textContent); $('#fsBtn').title = $('#fullLbl').textContent;
  $('#fsBtn use').setAttribute('href', on ? '#i-shrink' : '#i-expand');
}
$('#fsBtn').onclick = () => toggleFull(); // desktop quick access in the top bar
document.addEventListener('fullscreenchange', updFull); document.addEventListener('webkitfullscreenchange', updFull);
async function togglePush(b) {
  const st = await pushState();
  if (st === 'ios-install') return toast('On iPhone: tap Share → Add to Home Screen, open Bukas from there, then turn this on.');
  if (st === 'unsupported') return toast("This browser can't show notifications.");
  if (st === 'denied') return toast('Notifications are blocked. Allow them for Bukas in your settings.');
  await busy(b, async () => {
    try {
      if (st === 'on') { await disablePush(); toast('Notifications off'); }
      else if (st === 'local') toast('Reminders show while Bukas is open. Push needs the server set up (see README).');
      else { const r = await enablePush(); toast(r === 'on' ? 'Notifications on 🔔' : 'Reminders on while Bukas is open 🔔'); }
    } catch (x) { toast(x.message || "Couldn't turn on notifications."); }
    updPushLbl();
  });
}

// Recovery code
async function newRecovery(conf) {
  if (conf && !(await ask('Make a new recovery code? Your old code (if any) stops working.'))) return;
  try { const code = await auth.newRecovery(); $('#recCode').textContent = code; show($('#recDlg')); }
  catch (x) { if (conf) toast(x.message || "Couldn't make a code."); }
}
$('#recCopy').onclick = () => navigator.clipboard?.writeText($('#recCode').textContent).then(() => toast('Copied'), () => toast('Select the code and copy it'));
$('#forgotBtn').onclick = () => { const f = $('#fgForm'); f.reset(); f.querySelector('.err').textContent = ''; f.user.value = AF.user.value; show($('#fgDlg')); };
$('#fgForm').addEventListener('submit', e => {
  e.preventDefault(); const f = e.target, err = f.querySelector('.err');
  const msg = !USER_RE.test(f.user.value.trim()) ? 'Enter your username.' : f.code.value.replace(/[^a-z0-9]/gi, '').length !== 16 ? 'Recovery codes have 16 letters and numbers.'
    : f.next.value.length < 6 ? 'New password must be at least 6 characters.' : f.next.value !== f.next2.value ? "New passwords don't match." : '';
  if (msg) return (err.textContent = msg);
  busy(f.querySelector('[type=submit]'), async () => {
    try { await auth.recover(f.user.value.trim(), f.code.value, f.next.value); close($('#fgDlg')); AF.user.value = f.user.value.trim(); AF.pass.value = ''; AF.pass.focus(); toast('Password changed. Log in with your new password.'); }
    catch (x) { err.textContent = x.message; }
  });
});

// Birthday
const bdF = $('#bdForm');
bdF.m.innerHTML = MONTHS.map((m, i) => `<option value="${String(i + 1).padStart(2, '0')}">${m}</option>`).join('');
bdF.d.innerHTML = Array.from({ length: 31 }, (_, i) => `<option>${String(i + 1).padStart(2, '0')}</option>`).join('');
function openBday() {
  const [m, d] = (S.user.bday || '01-01').split('-'); bdF.m.value = m; bdF.d.value = d;
  $('#bdClear').hidden = !S.user.bday; show(bdDlg);
}
const saveBday = (bday, msg) => auth.patch({ bday }).then(u => { S.user = { ...S.user, ...u }; renderMe(); close(bdDlg); toast(msg); }, oops);
bdF.addEventListener('submit', e => {
  e.preventDefault(); const m = +bdF.m.value, d = +bdF.d.value;
  if (d > new Date(2024, m, 0).getDate()) return toast(`${MONTHS[m - 1]} has only ${new Date(2024, m, 0).getDate()} days`);
  saveBday(`${bdF.m.value}-${bdF.d.value}`, 'Birthday saved 🎂');
});
$('#bdClear').onclick = () => saveBday('', 'Birthday removed');

// Profile photo
const crop = $('#crop'), cImg = $('#cropImg'), zoom = $('#cropZoom');
let ci = null, picTab = 'photo', picCol = COLORS[0];
$('#picPal').innerHTML = COLORS.map(c => `<button type="button" role="radio" class="sw" data-c="${c}" style="--sw:${c}" aria-label="Color ${c}"></button>`).join('');
function openPic() {
  ci = null; cImg.removeAttribute('src'); cImg.hidden = true; $('#cropHint').hidden = false; zoom.disabled = true; zoom.value = 1;
  $('#picErr').textContent = ''; picCol = S.user.color; setPicTab(IMG.test(S.user.photo) ? 'photo' : 'color');
  if (IMG.test(S.user.photo)) { cImg.src = S.user.photo; cImg.hidden = false; $('#cropHint').hidden = true; Object.assign(cImg.style, { width: '100%', height: '100%', transform: 'translate(-50%,-50%)' }); }
  $('#picRemove').hidden = !S.user.photo;
  show(picDlg);
}
function setPicTab(t) {
  picTab = t; $('#picPhoto').hidden = t !== 'photo'; $('#picColor').hidden = t !== 'color';
  $$('#picTab button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === t)));
  $('#picPrev').innerHTML = av({ name: S.user.name, color: picCol }, 'xl');
  $$('#picPal .sw').forEach(b => b.setAttribute('aria-checked', String(b.dataset.c === picCol)));
}
$('#picTab').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) setPicTab(b.dataset.tab); });
$('#picPal').addEventListener('click', e => { const b = e.target.closest('.sw'); if (b) { picCol = b.dataset.c; setPicTab('color'); } });
$('#picPick').onclick = () => $('#picFile').click();
$('#picFile').onchange = e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  if (!f.type.startsWith('image/')) return ($('#picErr').textContent = 'Please choose an image file.');
  const url = URL.createObjectURL(f);
  cImg.onerror = () => { $('#picErr').textContent = "That image couldn't be opened. Try a JPG or PNG."; URL.revokeObjectURL(url); };
  cImg.onload = () => {
    $('#picErr').textContent = ''; cImg.hidden = false; $('#cropHint').hidden = true;
    const C = crop.clientWidth; ci = { w: cImg.naturalWidth, h: cImg.naturalHeight, z: 1, x: 0, y: 0 };
    ci.s0 = Math.max(C / ci.w, C / ci.h); zoom.disabled = false; zoom.value = 1; drawCrop();
  };
  cImg.src = url;
};
function drawCrop() {
  if (!ci) return;
  const C = crop.clientWidth, s = ci.s0 * ci.z, mx = Math.max(0, (ci.w * s - C) / 2), my = Math.max(0, (ci.h * s - C) / 2);
  ci.x = Math.min(mx, Math.max(-mx, ci.x)); ci.y = Math.min(my, Math.max(-my, ci.y));
  Object.assign(cImg.style, { width: ci.w * s + 'px', height: ci.h * s + 'px', transform: `translate(calc(-50% + ${ci.x}px), calc(-50% + ${ci.y}px))` });
}
zoom.oninput = () => { if (ci) { ci.z = +zoom.value; drawCrop(); } };
crop.addEventListener('wheel', e => { if (!ci) return; e.preventDefault(); ci.z = Math.min(4, Math.max(1, ci.z - e.deltaY / 500)); zoom.value = ci.z; drawCrop(); }, { passive: false });
let drag = null;
crop.addEventListener('pointerdown', e => { if (!ci) return; drag = { x: e.clientX, y: e.clientY }; crop.setPointerCapture(e.pointerId); crop.classList.add('grab'); });
crop.addEventListener('pointermove', e => { if (!drag) return; ci.x += e.clientX - drag.x; ci.y += e.clientY - drag.y; drag = { x: e.clientX, y: e.clientY }; drawCrop(); });
const endDrag = () => { drag = null; crop.classList.remove('grab'); };
crop.addEventListener('pointerup', endDrag); crop.addEventListener('pointercancel', endDrag);
function exportCrop() {
  const out = 256, c = document.createElement('canvas'); c.width = c.height = out;
  const g = c.getContext('2d'), C = crop.clientWidth, k = out / C, s = ci.s0 * ci.z;
  g.fillStyle = '#fff'; g.fillRect(0, 0, out, out);
  g.drawImage(cImg, (C / 2 + ci.x - ci.w * s / 2) * k, (C / 2 + ci.y - ci.h * s / 2) * k, ci.w * s * k, ci.h * s * k);
  return c.toDataURL('image/jpeg', 0.85);
}
async function saveLook(look, msg) {
  try { S.user = { ...S.user, ...(await auth.patch(look)) }; renderMe(); close(picDlg); toast(msg); }
  catch (x) { $('#picErr').textContent = x.message; }
}
$('#picSave').onclick = () => busy($('#picSave'), () => picTab === 'color' ? saveLook({ photo: '', color: picCol }, 'Profile color saved')
  : ci ? saveLook({ photo: exportCrop(), color: S.user.color }, 'Profile photo saved') : ($('#picErr').textContent = 'Choose a photo first, or pick a color.'));
$('#picRemove').onclick = () => busy($('#picRemove'), () => saveLook({ photo: '', color: S.user.color }, 'Photo removed'));

// Password / username
$('#pwForm').addEventListener('submit', e => {
  e.preventDefault(); const f = e.target, err = f.querySelector('.err'), btn = f.querySelector('[type=submit]');
  const msg = !f.cur.value ? 'Enter your current password.' : f.next.value.length < 6 ? 'New password must be at least 6 characters.' : f.next.value !== f.next2.value ? "New passwords don't match." : '';
  if (msg) return (err.textContent = msg);
  busy(btn, async () => { try { await auth.changePassword(f.cur.value, f.next.value); close(pwDlg); toast('Password changed'); } catch (x) { err.textContent = x.message; } });
});
$('#unForm').addEventListener('submit', e => {
  e.preventDefault(); const f = e.target, err = f.querySelector('.err'), btn = f.querySelector('[type=submit]'), v = f.user.value.trim();
  if (!USER_RE.test(v)) return (err.textContent = 'Use 3–20 letters, numbers, _ . or -');
  if (v === S.user.name) return close(unDlg);
  busy(btn, async () => { try { S.user = { ...S.user, ...(await auth.rename(v)) }; renderMe(); greet(); close(unDlg); toast('Username changed'); } catch (x) { err.textContent = x.message; } });
});

// Theme
const THEMES = [...$$('#themeSel option')].map(o => o.value), STYLES = [...$$('#styleSel option')].map(o => o.value);
const ANIM = ['starry', 'sakura', 'waves', 'bamboo', 'christmas', 'hearts', 'kisses', 'sunny', 'rainy', 'moody'];
const BGS = [...$$('#bgSel option')].map(o => o.value);
// Custom color themes ("c-main-accent-l/d", see colors.js) get their CSS rule the first time they're shown; Binary's own color rides along
// in its id ("binary-39ff88"). Both stay plain strings, so presets, clocks and the timer store and compare them like any other.
const custSeen = new Set(), cardTh = t => ((t = normT(t)), THEMES.includes(t) ? t : '');
function needTheme(t) {
  if (custSeen.has(t)) return; custSeen.add(t);
  let el = $('#custCss'); if (!el) { el = document.createElement('style'); el.id = 'custCss'; document.head.append(el); }
  el.append(themeCss(t));
}
THEMES.forEach(needTheme); // the worked-out light or dark versions of the built-in colors
const lux = () => document.documentElement.dataset.lux === 'dark';
const isTheme = t => THEMES.includes(t) || !!themeOf(t), bgBase = v => (/^binary-[0-9a-f]{6}$/.test(v || '') ? 'binary' : v), bgAcc = v => (bgBase(v) !== v ? '#' + v.slice(7) : '');
const thTxt = t => $(`#themeSel option[value="${t}"]`)?.textContent || themeName(t), bgTxt = b => (bgAcc(b) ? 'Binary ' + bgAcc(b).toUpperCase() : optTxt('#bgSel', b));
// Every custom color in use (on now, last made, in a preset or a clock) is listed in the menus, so a menu can always show it
function syncOpts() {
  const c = curLook(), saved = [...presets(), ...(store.prefs.clocks || [])].filter(Boolean), uniq = a => [...new Set(a.filter(Boolean))];
  const put = (sel, ids, txt) => {
    const el = $(sel), html = ids.map(v => `<option value="${v}">${esc(txt(v))}</option>`).join(''); let g = el.querySelector('optgroup[data-my]');
    if ((g?.innerHTML || '') === html) return;
    const v = el.value; if (!g) { g = document.createElement('optgroup'); g.dataset.my = ''; g.label = 'My colors'; el.prepend(g); }
    if (html) g.innerHTML = html; else g.remove(); el.value = v;
  };
  const my = myThemes(); my.forEach(needTheme); put('#themeSel', my, themeName);
  put('#bgSel', uniq([c.b, ...saved.map(p => p.b)]).filter(bgAcc), bgTxt);
}
function myThemes() { return [...new Set([document.documentElement.dataset.theme, store.prefs.mycol, load('doo.mycol', ''), store.prefs.mygoth, load('doo.mygoth', ''), ...presets().map(p => p.t), ...(store.prefs.clocks || []).map(p => p?.t)].filter(themeOf).map(normT))]; }
// The theme's colors as hex, for the canvas scenes
function sceneColors() {
  const cs = getComputedStyle(document.documentElement), v = k => hexOf(cssColor(cs.getPropertyValue(k)));
  const C = { ink: v('--ink'), sheet: v('--sheet'), hdr: v('--hdr'), today: v('--today'), key: v('--k-sel'), pink: v('--ev-b'), green: v('--ev-h') };
  C.dark = lum(C.ink) > .35; return C;
}
// Animated themes draw into a fixed layer behind the sections (seeded, so it looks the same on every open)
function bgfx(t, host = $('main'), small = false) {
  host._fxStop?.(); host._fxStop = null; // a canvas background (dither, constellations) stops its loop
  const old = host.querySelector(':scope > .bgfx'); if (old) old.outerHTML = '';
  const acc = bgAcc(t); t = bgBase(t);
  if (!BGS.includes(t) || t === 'none') return;
  if (SCENES[t] || t === 'photo') { // drawn by scenes.js, or your own picture
    const tile = small && !!host.closest('button'), q = pic.cur;
    if (t === 'photo' && !q) return;
    host.insertAdjacentHTML('afterbegin', `<div class="bgfx bgsc${small ? ' in' : ''} sc-${t}" aria-hidden="true">${t !== 'photo' ? (t === 'vangogh' && tile ? '' : '<canvas class="fxc"></canvas>')
      : `${q.fit === 'whole' ? `<i class="ph-b" style="background-image:url(${q.url})"></i>` : ''}<i class="ph-p${q.fit === 'whole' ? ' whole' : ''}" style="background-image:url(${q.url})"></i><i class="ph-d" style="opacity:${q.dim}"></i>`}</div>`);
    const cv = host.querySelector(':scope > .bgfx > canvas');
    if (cv) { host._fxStop = startScene(t, cv, { ...sceneColors(), acc }, fxLoop, tile); if (!host._fxStop) cv.remove(); } // no WebGL: the still painting underneath shows
    return;
  }
  let s = 7; const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const i = (cls, st, txt = '') => `<i class="${cls}" style="${st}">${txt}</i>`, P = n => (r() * n).toFixed(1);
  let h = '';
  if (t === 'starry') {
    for (let k = 0; k < 46; k++) h += i('star', `left:${(r() * 100).toFixed(1)}%;top:${(r() * 100).toFixed(1)}%;--s:${(1 + r() * 2.2).toFixed(1)}px;--t:${(2 + r() * 4).toFixed(1)}s;--d:-${(r() * 6).toFixed(1)}s`);
    h += i('shoot', '');
  } else if (t === 'sakura') {
    for (let k = 0; k < 14; k++) h += i('petal', `left:${(r() * 100).toFixed(1)}%;--s:${(10 + r() * 9).toFixed(0)}px;--t:${(11 + r() * 9).toFixed(1)}s;--d:-${(r() * 20).toFixed(1)}s`);
  } else if (t === 'waves') {
    // A calm sea: three layers of swell, each its own wave shape, speed and direction, rising and falling slowly. Colored from the theme
    [[1, 150, 52, 0, 9], [2, 112, 38, 1, 7], [3, 78, 27, 0, 5.5]].forEach(([n, ht, sp, rev, bob]) => (h += `<i class="sea s${n}" style="--h:${ht}px;--b:${bob}s"><i class="swell" style="--t:${sp}s${rev ? ';animation-direction:reverse' : ''}"></i></i>`));
    for (let k = 0; k < 4; k++) h += i('bub', `left:${(8 + r() * 84).toFixed(1)}%;--s:${(5 + r() * 6).toFixed(0)}px;--t:${(11 + r() * 7).toFixed(1)}s;--d:-${(r() * 16).toFixed(1)}s`);
  }
  if (t === 'bamboo') [[2, 88], [9, 70], [84, 92], [93, 74]].forEach(([x, hh], k) => (h += i('bam', `left:${x}%;--h:${hh}vh;--t:${(4 + k * .7).toFixed(1)}s;--d:-${k * 1.3}s;--l1:${18 + k * 6}%;--l2:${44 + k * 5}%`)));
  if (t === 'christmas') for (let k = 0; k < 28; k++) h += i('flake', `left:${P(100)}%;--s:${(3 + r() * 5).toFixed(1)}px;--t:${(9 + r() * 9).toFixed(1)}s;--d:-${P(18)}s`);
  if (t === 'hearts') for (let k = 0; k < 10; k++) h += i('heart', `left:${P(100)}%;--s:${(14 + r() * 14).toFixed(0)}px;--t:${(9 + r() * 7).toFixed(1)}s;--d:-${P(16)}s`, ['💗', '💖', '💕', '❤️'][k % 4]);
  if (t === 'kisses') for (let k = 0; k < 7; k++) h += i('kiss', `left:${P(90)}%;top:${(10 + r() * 80).toFixed(1)}%;--s:${(18 + r() * 16).toFixed(0)}px;--t:${(6 + r() * 5).toFixed(1)}s;--d:-${P(10)}s`, '💋');
  if (t === 'sunny') { h += i('sun', ''); for (let k = 0; k < 9; k++) h += i('mote', `left:${P(100)}%;top:${P(100)}%;--s:${(3 + r() * 4).toFixed(1)}px;--t:${(5 + r() * 5).toFixed(1)}s;--d:-${P(8)}s`); }
  if (t === 'rainy') for (let k = 0; k < 36; k++) h += i('rain', `left:${(r() * 130).toFixed(1)}%;--t:${(.7 + r() * .6).toFixed(2)}s;--d:-${P(2)}s`);
  if (t === 'moody') for (let k = 0; k < 5; k++) h += i('fog', `left:${(r() * 80 - 10).toFixed(1)}%;top:${(10 + r() * 75).toFixed(1)}%;--w:${(240 + r() * 220).toFixed(0)}px;--t:${(18 + r() * 14).toFixed(1)}s;--d:-${P(20)}s`);
  // Backgrounds added later: colored from the current theme, so they fit any color theme
  const pal = ['--today', '--k-sel', '--ev-b', '--ev-h'];
  if (t === 'rays') for (let k = 0; k < 7; k++) h += i('ray', `left:${(-6 + k * 16 + r() * 6).toFixed(1)}%;--w:${(9 + r() * 14).toFixed(0)}vw;--a:${(-22 + k * 7 + r() * 5).toFixed(1)}deg;--t:${(7 + r() * 6).toFixed(1)}s;--d:-${P(9)}s;--o:${(.35 + r() * .35).toFixed(2)}`);
  if (t === 'fireflies') for (let k = 0; k < 22; k++) h += i('ffly', `left:${P(100)}%;top:${P(100)}%;--s:${(3 + r() * 3).toFixed(1)}px;--t:${(7 + r() * 7).toFixed(1)}s;--b:${(2 + r() * 3).toFixed(1)}s;--d:-${P(12)}s;--x:${(r() * 120 - 60).toFixed(0)}px;--y:${(r() * 120 - 60).toFixed(0)}px`);
  if (t === 'clouds') h += '<canvas class="fxc sky"></canvas>'; // a WebGL sky (cloudFx); the drawn clouds below are the fallback
  if (t === 'clouds') for (let k = 0; k < 6; k++) h += i('cloud', `top:${(3 + r() * 62).toFixed(1)}%;--w:${(150 + r() * 200).toFixed(0)}px;--t:${(70 + r() * 60).toFixed(0)}s;--d:-${P(130)}s;--o:${(.45 + r() * .35).toFixed(2)}`);
  if (t === 'lava') for (let k = 0; k < 6; k++) h += i('blob', `left:${(r() * 80).toFixed(1)}%;top:${(r() * 80).toFixed(1)}%;--w:${(22 + r() * 18).toFixed(0)}vmax;--c:var(${pal[k % 3]});--t:${(18 + r() * 14).toFixed(1)}s;--d:-${P(20)}s`);
  if (['grain', 'graph', 'grid', 'dots', 'checker'].includes(t)) h += i('pat ' + t, '');
  if (t === 'confetti') for (let k = 0; k < 34; k++) h += i('conf', `left:${P(100)}%;--c:${k % 6 < 4 ? `var(${pal[k % 4]})` : ['#FFC93C', '#7B61FF'][k % 2]};--w:${(6 + r() * 5).toFixed(0)}px;--t:${(6 + r() * 6).toFixed(1)}s;--d:-${P(12)}s;--r:${(r() * 720 - 360).toFixed(0)}deg`);
  if (t === 'leaves') for (let k = 0; k < 14; k++) h += i('leaf', `left:${P(100)}%;--s:${(14 + r() * 12).toFixed(0)}px;--c:${['#D9662B', '#B8432A', '#E3A33A', '#9C6B2F'][k % 4]};--t:${(12 + r() * 9).toFixed(1)}s;--d:-${P(20)}s`);
  if (t === 'dither' || t === 'constellations') h += '<canvas class="fxc"></canvas>';
  host.insertAdjacentHTML('afterbegin', `<div class="bgfx${small ? ' in' : ''}${t === 'dither' ? ' dith' : ''}" aria-hidden="true">${h}</div>`);
  const cv = host.querySelector(':scope > .bgfx > canvas');
  if (cv && t === 'clouds') {
    const stop = cloudFx(cv);
    if (stop) { host._fxStop = stop; host.querySelector(':scope > .bgfx').classList.add('gl'); } else cv.remove(); // no WebGL: keep the drawn clouds
  } else if (cv) host._fxStop = (t === 'dither' ? ditherFx : starsFx)(cv);
}
// Shared loop for canvas backgrounds: pauses while the app is hidden, draws once when motion is reduced.
// Between drawings it sleeps on a timer and asks for a frame only when it's time to draw: asking every frame (60 a second)
// made the browser build a new frame each time, even when the scene draws only 12 to 30 times a second.
function fxLoop(draw, fps) {
  const still = calm() && !document.documentElement.classList.contains('bgmo');
  let on = true, last = 0, id = 0, tm = 0;
  const frame = now => { id = 0; if (!on) return; if (!document.hidden) { last = now; draw(now); } wait(); };
  const wait = () => { tm = setTimeout(() => { tm = 0; if (on) id = requestAnimationFrame(frame); }, Math.max(0, 1000 / fps - (performance.now() - last) - 8)); };
  if (still) draw(0); else id = requestAnimationFrame(frame);
  return () => { on = false; cancelAnimationFrame(id); clearTimeout(tm); };
}
// Any CSS color (hex, hsl, rgb) as [r, g, b], read back through a canvas
const cssColor = (() => { const g = document.createElement('canvas').getContext('2d'); return v => { g.fillStyle = '#000'; g.fillStyle = v.trim() || '#000'; const x = g.fillStyle; if (x[0] === '#') return [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16)); return x.match(/[\d.]+/g).slice(0, 3).map(Number); }; })();
// Dither: an ordered (Bayer) dither of a glowing horizon in the theme's colors, one 4px dot at a time
function ditherFx(cv) {
  const cs = getComputedStyle(document.documentElement), C3 = ['--sheet', '--k-sel', '--today'].map(v => cssColor(cs.getPropertyValue(v)));
  const B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], g = cv.getContext('2d');
  let W = 0, H = 0, im = null, px = null, hz = null;
  // The three colors as whole pixels (written 4 bytes at a time), and the glow's two curves as lookup tables: the same picture for far less work
  const le = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1, P3 = C3.map(([r, gg, b]) => (le ? (255 << 24 | b << 16 | gg << 8 | r) : (r << 24 | gg << 16 | b << 8 | 255)) >>> 0);
  const N = 1024, UP = new Float32Array(N + 1), DN = new Float32Array(N + 1);
  for (let i = 0; i <= N; i++) { UP[i] = Math.pow(i / N, 2.2); DN[i] = Math.pow(i / N, 3) * .9; }
  const size = () => { W = Math.ceil(innerWidth / 4); H = Math.ceil(innerHeight / 4); cv.width = W; cv.height = H; im = g.createImageData(W, H); px = new Uint32Array(im.data.buffer); hz = new Float32Array(W); };
  size(); addEventListener('resize', size);
  const stop = fxLoop(now => {
    const t = now / 1000;
    for (let x = 0; x < W; x++) { const xn = x / W; hz[x] = .64 + .035 * Math.sin(xn * 5.5 + t * .35) + .02 * Math.sin(xn * 13 - t * .5); }
    for (let y = 0, o = 0; y < H; y++) {
      const yn = y / H, row = (y & 3) * 4;
      for (let x = 0; x < W; x++, o++) {
        const h = hz[x], up = yn < h ? UP[Math.round((1 - (h - yn) / h) * N)] : DN[Math.round((1 - Math.min(1, (yn - h) / .22)) * N)];
        const q = up * 2.4 + B[row + (x & 3)] / 16;
        px[o] = P3[q < 1 ? 0 : q < 2 ? 1 : 2];
      }
    }
    g.putImageData(im, 0, 0);
  }, 12);
  return () => { stop(); removeEventListener('resize', size); };
}
// Drifting clouds: a WebGL sky of soft, billowing clouds that slowly drift and change shape.
// Light themes get a daytime blue sky with white clouds; dark themes a deep night sky with dim, moonlit clouds,
// tinted from the theme, so the app's light text stays readable on it. Drawn at half size (clouds are soft) at 30 fps.
function cloudFx(cv) {
  const gl = cv.getContext('webgl', { antialias: false, alpha: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const cs = getComputedStyle(document.documentElement), col = v => cssColor(cs.getPropertyValue(v)).map(x => x / 255);
  const lum = c => c.map(x => (x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)).reduce((a, x, k) => a + x * [.2126, .7152, .0722][k], 0);
  const mix = (a, b, k) => a.map((x, j) => x + (b[j] - x) * k);
  const dark = lum(col('--ink')) > .45, tint = col('--today'), hdr = col('--hdr');
  // [sky top, sky horizon, cloud light, cloud shade]
  const P = dark
    ? [mix([.05, .08, .2], hdr, .35), mix([.16, .22, .42], tint, .18), mix([.42, .47, .6], tint, .1), [.12, .15, .27]]
    : [mix([.27, .56, .9], tint, .12), [.72, .86, .97], [1, 1, 1], mix([.62, .7, .84], tint, .08)];
  const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const FS = `precision mediump float;uniform vec2 R;uniform float T;uniform vec3 A,B,C,D;uniform float K;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float v=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<5;i++){v+=a*n(p);p=m*p;a*=.5;}return v;}
void main(){vec2 uv=gl_FragCoord.xy/R;vec2 p=vec2(uv.x*R.x/R.y,uv.y)*2.2;float t=T*.018;
vec2 q=vec2(fb(p+vec2(t,0.)),fb(p+vec2(5.2,1.3)-vec2(0.,t*.6)));
vec2 w=p+1.6*q+vec2(t*1.4,0.);
float d=fb(w);d=smoothstep(.42,.78,d+.12*(1.-uv.y)-.04);
float l=fb(w+vec2(.18,.24));float lit=clamp(.55+(d-smoothstep(.42,.78,l))*1.6+uv.y*.25,0.,1.);
vec3 sky=mix(B,A,pow(uv.y,.8));vec3 cl=mix(D,C,lit);
gl_FragColor=vec4(mix(sky,cl,d*K),1.);}`;
  const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); return gl.getShaderParameter(x, gl.COMPILE_STATUS) ? x : null; };
  const vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS); if (!vs || !fs) return null;
  const pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const U = k => gl.getUniformLocation(pr, k);
  ['A', 'B', 'C', 'D'].forEach((k, j) => gl.uniform3fv(U(k), P[j]));
  gl.uniform1f(U('K'), dark ? .8 : .97);
  const size = () => { const sc = Math.min(.5, 900 / Math.max(innerWidth, 1)); cv.width = Math.max(2, Math.round(innerWidth * sc)); cv.height = Math.max(2, Math.round(innerHeight * sc)); gl.viewport(0, 0, cv.width, cv.height); gl.uniform2f(U('R'), cv.width, cv.height); };
  size(); addEventListener('resize', size);
  const t0 = performance.now() - 40000; // start mid-drift, not from a blank pattern
  const stop = fxLoop(now => { gl.uniform1f(U('T'), ((now || performance.now()) - t0) / 1000); gl.drawArrays(gl.TRIANGLES, 0, 3); }, 30);
  return () => { stop(); removeEventListener('resize', size); gl.getExtension('WEBGL_lose_context')?.loseContext(); };
}
// Constellations: drifting stars that link up with faint lines when they pass close to each other
function starsFx(cv) {
  const g = cv.getContext('2d'), ink = cssColor(getComputedStyle(document.documentElement).getPropertyValue('--ink')).join(',');
  let W = 0, H = 0, dpr = 1;
  const pts = [], L = 140;
  const size = () => {
    dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr;
    const n = Math.min(80, Math.round(W * H / 22000));
    while (pts.length < n) pts.push({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - .5) * .25, vy: (Math.random() - .5) * .25 });
    pts.length = n;
  };
  size(); addEventListener('resize', size);
  const stop = fxLoop(() => {
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    for (const p of pts) { p.x = (p.x + p.vx + W) % W; p.y = (p.y + p.vy + H) % H; }
    g.lineWidth = 1;
    for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++) {
      const dx = pts[a].x - pts[b].x, dy = pts[a].y - pts[b].y, dd = dx * dx + dy * dy;
      if (dd < L * L) { g.strokeStyle = `rgba(${ink},${(.28 * (1 - Math.sqrt(dd) / L)).toFixed(3)})`; g.beginPath(); g.moveTo(pts[a].x, pts[a].y); g.lineTo(pts[b].x, pts[b].y); g.stroke(); }
    }
    g.fillStyle = `rgba(${ink},.55)`;
    for (const p of pts) { g.beginPath(); g.arc(p.x, p.y, 1.6, 0, 7); g.fill(); }
  }, 30);
  return () => { stop(); removeEventListener('resize', size); };
}
function setTheme(t) {
  t = normT(t); if (!isTheme(t)) t = 'default';
  const r = document.documentElement; needTheme(t); r.dataset.theme = t;
  if (altOf(t, lux())) r.dataset.gen = ''; else delete r.dataset.gen; // a worked-out version is on
  try { localStorage.setItem('doo.theme', t); const c = themeCss(t); if (c) localStorage.setItem('doo.themecss', c); else localStorage.removeItem('doo.themecss'); } catch {} // boot.js paints with it before this script loads
  syncOpts();
  $('#themeSel').value = t; drawPresets();
  setBg(document.documentElement.dataset.bg); // the background (and the full-screen timer's) takes the new theme's colors
  $('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--hdr').trim();
}
// Light or dark for the whole app, kept on this device. Colors, styles, backgrounds and presets never change it
function drawLux() {
  const t = lux() ? 'Switch to light mode' : 'Switch to dark mode';
  $$('[data-luxb]').forEach(b => { if (b.dataset.luxb === 'txt') b.textContent = t; else { b.title = t; b.setAttribute('aria-label', t); } });
}
function setLux(dark) {
  document.documentElement.dataset.lux = dark ? 'dark' : 'light'; try { localStorage.setItem('doo.lux', dark ? 'dark' : 'light'); } catch {}
  drawLux(); setTheme(document.documentElement.dataset.theme);
}
$$('[data-luxb]').forEach(b => b.addEventListener('click', () => reveal(b, () => setLux(!lux())))); drawLux();
// Background: its own menu; "none" leaves just the color theme. Animated color themes used to carry their animation, so that animation is their starting background
function setBg(v) {
  if (!BGS.includes(bgBase(v))) v = 'none';
  document.documentElement.dataset.bg = v; setTone(v);
  try { localStorage.setItem('doo.bg', v); } catch {}
  syncOpts();
  $('#bgSel').value = v; drawPresets();
  bgfx(v);
  for (const fs of [$('#tmFs'), $('#ckFs')]) if (fs && !fs.hidden) bgfx(v, fs); // full-screen timer and clock carry the background too
}
// Backgrounds that paint the whole page themselves: data-scene makes see-through surfaces more solid, and data-tone (dark or light) says
// which text color reads on the picture, for the few words that sit right on it (see "Text on a scene" in styles.css)
function setTone(v) {
  const r = document.documentElement.dataset, b = bgBase(v), q = b === 'photo' ? pic.cur : null, sc = SCENES[b]?.dark || b === 'koi' || q;
  if (sc) r.scene = b; else delete r.scene;
  if (SCENES[b]?.dark) r.tone = 'dark'; else if (q) r.tone = q.lum * (1 - q.dim) ** 2.2 < .26 ? 'dark' : 'light'; else delete r.tone;
  if (r.tone && (r.tone === 'dark') !== sceneColors().dark) r.clash = ''; else delete r.clash; // a dark scene under a light theme, or the other way around
}
// Reduce motion: the device asks for calm, so backgrounds stay still unless the person chooses to play them anyway
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function drawMo() {
  const on = document.documentElement.classList.contains('bgmo');
  $('#bgMo').hidden = !calm();
  $('#bgMoT').textContent = on ? 'Your device is set to reduce motion, but backgrounds are playing.' : 'Your device is set to reduce motion, so backgrounds stay still.';
  $('#bgMoBtn').textContent = on ? 'Keep them still' : 'Play them anyway';
}
$('#bgMoBtn').onclick = () => {
  const on = document.documentElement.classList.toggle('bgmo');
  try { localStorage.setItem('doo.bgmo', on ? '1' : ''); } catch {}
  drawMo(); setBg(document.documentElement.dataset.bg);
};
try { document.documentElement.classList.toggle('bgmo', localStorage.getItem('doo.bgmo') === '1'); } catch {}
matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', drawMo);
drawMo();
// Circle reveal: the new look spreads out from where you tapped (View Transitions where supported, an instant swap elsewhere)
let tapAt = null;
addEventListener('pointerdown', e => { tapAt = { x: e.clientX, y: e.clientY, at: Date.now() }; }, true);
function reveal(el, fn) {
  if (!document.startViewTransition || calm()) return fn();
  const b = el?.getBoundingClientRect(), near = tapAt && Date.now() - tapAt.at < 15000;
  const x = near ? tapAt.x : b?.width ? b.left + b.width / 2 : innerWidth / 2, y = near ? tapAt.y : b?.height ? b.top + b.height / 2 : innerHeight / 2;
  const R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(fn).ready.then(() => document.documentElement.animate(
    { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${R}px at ${x}px ${y}px)`] },
    { duration: 650, easing: 'cubic-bezier(.2,.8,.2,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
}
// A Scene color theme brings its own animation when no background is picked yet
$('#themeSel').addEventListener('change', e => reveal(e.target, () => {
  const t = e.target.value;
  setTheme(t);
  if (ANIM.includes(t) && document.documentElement.dataset.bg === 'none') setBg(t);
}));
$('#bgSel').addEventListener('change', e => reveal(e.target, () => setBg(e.target.value)));
$('#youTh').innerHTML = '<option value="">Card color: default</option>' + [...$$('#themeSel optgroup:not([data-my])')].map(g => `<optgroup label="${esc(g.label)}">${[...g.children].map(o => `<option value="${o.value}">${esc(o.textContent)}</option>`).join('')}</optgroup>`).join('');
$('#youTh').addEventListener('change', e => api.patchMe({ card: e.target.value }).then(() => toast('Card color saved'), oops));
// Style: the app's look (Original, Clean, Pixelated), picked separately from the color theme
const FONTS = { pixel: 'Pixelify+Sans:wght@500', fancy: 'Outfit:wght@300;400;500;600', brutal: 'Archivo:wght@500;600;700;800', industrial: 'JetBrains+Mono:wght@400;500;700', clay: 'Nunito:wght@500;600;700;800', notebook: 'Patrick+Hand', terminal: 'IBM+Plex+Mono:wght@400;500;600', magazine: 'Newsreader:opsz,wght@6..72,400;6..72,500&family=Instrument+Sans:wght@400;500;600', robotic: 'Chakra+Petch:wght@500;600;700', futuristic: 'Michroma&family=Exo+2:wght@400;500;600;700', neon: 'Tilt+Neon&family=Quicksand:wght@500;600;700', gothic: 'Pirata+One&family=EB+Garamond:wght@500;600;700', manga: 'Bangers&family=Comic+Neue:wght@700' };
function loadFont(v) { // fonts load only when their style is picked (or its Theme Editor tile is shown)
  if (FONTS[v] && !$('#font-' + v)) document.head.insertAdjacentHTML('beforeend', `<link id="font-${v}" rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${FONTS[v]}&display=swap">`);
}
// Font: picked on its own (doo.font). Empty means the style's own font, which is how everyone starts
const FONT_IDS = [...$$('#fontSel option')].map(o => o.value);
function setFont(v) {
  if (!FONT_IDS.includes(v)) v = '';
  const r = document.documentElement; if (v) { r.dataset.font = v; loadFont(v); } else delete r.dataset.font;
  try { if (v) localStorage.setItem('doo.font', v); else localStorage.removeItem('doo.font'); } catch {}
  $('#fontSel').value = v; drawPresets();
}
$('#fontSel').addEventListener('change', e => reveal(e.target, () => setFont(e.target.value)));
function setStyle(v) {
  if (!STYLES.includes(v)) v = 'original';
  document.documentElement.dataset.style = v;
  try { localStorage.setItem('doo.style', v); } catch {}
  $('#styleSel').value = v; drawPresets();
  loadFont(v);
  if (v === 'glass') glassFilters();
}
// Glass: SVG filters that bend the backdrop at a surface's rounded edge, splitting red, green and blue a little (chromatic aberration).
// Only Chromium can use an SVG filter as a backdrop-filter, so other browsers keep the plain frost.
function glassFilters() {
  if ($('#lgDefs') || !navigator.userAgentData) return;
  const map = (w, h, r, bev) => { // displacement map: red = x push, green = y push, both outward near the rim
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), im = g.createImageData(w, h), hw = w / 2, hh = h / 2;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const px = x + .5 - hw, py = y + .5 - hh, qx = Math.abs(px) - (hw - r), qy = Math.abs(py) - (hh - r);
      const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r; // signed distance, negative inside
      let nx = 0, ny = 0;
      if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy); nx = Math.sign(px) * qx / l; ny = Math.sign(py) * qy / l; } else if (qx > qy) nx = Math.sign(px); else ny = Math.sign(py);
      const t = Math.max(0, 1 - -out / bev), k = t * t, o = (y * w + x) * 4;
      im.data[o] = 128 + nx * k * 127; im.data[o + 1] = 128 + ny * k * 127; im.data[o + 2] = 128; im.data[o + 3] = 255;
    }
    g.putImageData(im, 0, 0); return c.toDataURL();
  };
  const chan = ['1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0', '0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0', '0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0'];
  const filt = (id, src, s) => `<filter id="${id}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feImage href="${src}" preserveAspectRatio="none" result="m"/>`
    + chan.map((m, i) => `<feDisplacementMap in="SourceGraphic" in2="m" scale="${s + i * 5}" xChannelSelector="R" yChannelSelector="G" result="d${i}"/><feColorMatrix in="d${i}" values="${m}" result="c${i}"/>`).join('')
    + '<feBlend in="c0" in2="c1" mode="screen" result="rg"/><feBlend in="rg" in2="c2" mode="screen"/></filter>';
  document.body.insertAdjacentHTML('beforeend', `<svg id="lgDefs" width="0" height="0" aria-hidden="true" style="position:absolute"><defs>${filt('lg-w', map(300, 100, 50, 34), 30)}${filt('lg-s', map(200, 160, 34, 40), 36)}</defs></svg>`);
  document.documentElement.classList.add('lgx');
}
$('#styleSel').addEventListener('change', e => reveal(e.target, () => setStyle(e.target.value)));
setStyle(document.documentElement.dataset.style); setFont(document.documentElement.dataset.font || '');
// Look presets: a saved style + color theme + background. They live in your synced prefs (users/{uid}/meta/prefs), so every device shares them.
// The Preset dropdown (Settings and the full-screen timer's Edit card) applies one, and ends with New / Edit or delete.
const PRE_MAX = 12, RAD = { original: 10, clean: 8, pixel: 0, square: 3, fancy: 14, glass: 14, brutal: 8, industrial: 6, clay: 16, notebook: 5, terminal: 0, magazine: 0, robotic: 4, futuristic: 3, neon: 12, gothic: 2, manga: 6 };
function presets() {
  const ps = store.prefs.looks ?? load('doo.presets', []); // older presets were saved on the device only
  return (Array.isArray(ps) ? ps : []).filter(p => p && p.n).map(p => ({ ...p, t: normT(p.t) })).slice(0, 12); // 12 = PRE_MAX (runs before the consts below exist)
}
function savePresets(ps) { store.setPrefs({ looks: ps.slice(0, PRE_MAX) }); try { localStorage.removeItem('doo.presets'); } catch {} drawPresets(); }
function optTxt(sel, v) { return $(`${sel} option[value="${v}"]`)?.textContent || v; }
function lookTxt(p) { return `${optTxt('#styleSel', p.s)} · ${thTxt(p.t)} · ${bgTxt(p.b)}${p.f ? ` · ${optTxt('#fontSel', p.f)} font` : ''}`; }
function curLook() { const r = document.documentElement.dataset; return { s: r.style, t: r.theme, b: r.bg, f: r.font || '' }; }
// Presets saved before fonts had their own picker carry no font: they fit any, and leave yours alone
function sameLook(p, c) { return p.s === c.s && p.t === c.t && p.b === c.b && (p.f == null || p.f === c.f); }
// A tiny picture of a preset in its own colors: header bar, page, a key and an accent; corners follow its style
const swatch = (p, big) => (needTheme(p.t), `<span class="pre-sw${big ? ' big' : ''} fth-${esc(isTheme(p.t) ? p.t : 'default')}" style="--swr:${RAD[p.s] ?? 10}px" aria-hidden="true"><i class="sw-h"></i><i class="sw-b"><i class="sw-k"></i><i class="sw-a"></i></i></span>`);
function drawPresets() {
  syncOpts();
  const ps = presets(), c = curLook(), on = ps.findIndex(p => sameLook(p, c));
  const html = `<option value="">${on < 0 ? (ps.length ? 'Custom look (not saved)' : 'No presets yet') : 'Choose a preset'}</option>`
    + ps.map((p, i) => `<option value="${i}">${esc(p.n)}</option>`).join('')
    + '<option disabled>──────────</option><option value="new">＋ New preset…</option>' + (ps.length ? '<option value="manage">✎ Edit or delete presets…</option>' : '');
  for (const el of [$('#preSel'), $('#tmFsPre')]) if (el) { el.innerHTML = html; el.value = on < 0 ? '' : String(on); }
  if (S.sec === 'look') drawLook();
}
function applyPreset(p, el) { reveal(el, () => { setStyle(p.s); if (p.f != null) setFont(p.f); setTheme(p.t); setBg(p.b); }); toast(`Preset “${p.n}” on`); }
// Edit or delete: the cards in the Theme Editor start rocking, each with a trash and a pencil (from Settings or the timer, go there first)
function openPresets() {
  closeMenu(); for (const x of ['#tmFsX', '#ckFsX']) if (!$(x).closest('.tmfs').hidden) $(x).click();
  if (S.sec !== 'look') setSec('look'); setPreMode(true); $('#tePre').scrollIntoView({ block: 'center' }); $('#tePre .te-man')?.focus({ preventScroll: true });
}
function setPreMode(on) { if (preMode === on) return; preMode = on && !!presets().length; drawLook(); }
// Editor: name + its own style, color and background (your current look only changes when you apply it)
let preEd = -1;
function drawPrePrev() {
  const p = { s: $('#preSt').value, t: $('#preTh').value, b: $('#preBg').value, f: $('#preFt').value };
  $('#prePrev').innerHTML = swatch(p, true) + `<span>${esc($('#preName').value.trim() || 'Untitled')}<small>${esc(lookTxt(p))}</small></span>`;
}
function setEd(p) { $('#preSt').value = p.s; $('#preTh').value = p.t; $('#preBg').value = p.b; $('#preFt').value = p.f ?? curLook().f; drawPrePrev(); }
function openPreEd(i) {
  const ps = presets(), p = ps[i];
  if (!p && ps.length >= PRE_MAX) return toast(`You can keep up to ${PRE_MAX} presets. Delete one first.`);
  closeMenu(); preEd = p ? i : -1;
  $('#preSt').innerHTML = $('#styleSel').innerHTML; $('#preTh').innerHTML = $('#themeSel').innerHTML; $('#preBg').innerHTML = $('#bgSel').innerHTML; $('#preFt').innerHTML = $('#fontSel').innerHTML;
  $('#preForm .err').textContent = '';
  $('#preEdT').textContent = p ? 'Edit preset' : 'New preset'; $('#preOk').textContent = p ? 'Save changes' : 'Save preset';
  $('#preName').value = p ? p.n : '';
  setEd(p || curLook()); show($('#preEdDlg'));
  if (!matchMedia('(pointer: coarse)').matches) $('#preName').focus();
}
for (const id of ['#preSt', '#preTh', '#preBg', '#preFt']) $(id).addEventListener('change', drawPrePrev);
$('#preName').addEventListener('input', drawPrePrev);
$('#preCur').onclick = () => { setEd(curLook()); toast('Filled in with your current look'); };
$('#preForm').addEventListener('submit', e => {
  e.preventDefault();
  const err = $('#preForm .err'), n = $('#preName').value.replace(/\s+/g, ' ').trim(), ps = presets();
  if (!n) { err.textContent = 'Give your preset a name.'; return $('#preName').focus(); }
  if (ps.some((p, i) => i !== preEd && p.n.toLowerCase() === n.toLowerCase())) { err.textContent = 'You already have a preset with that name.'; return $('#preName').focus(); }
  const p = { n, s: $('#preSt').value, t: $('#preTh').value, b: $('#preBg').value, f: $('#preFt').value };
  if (preEd < 0) { if (ps.length >= PRE_MAX) return (err.textContent = `You can keep up to ${PRE_MAX} presets. Delete one first.`); ps.push(p); } else ps[preEd] = p;
  savePresets(ps); close($('#preEdDlg')); toast(preEd < 0 ? `Preset “${n}” saved` : `Preset “${n}” updated`);
});
// The dropdowns: pick a preset, or the New / Edit or delete actions at the end
function onPreSel(el) {
  const v = el.value, p = presets()[+v];
  if (v === 'new') { drawPresets(); return openPreEd(-1); }
  if (v === 'manage') { drawPresets(); return openPresets(); }
  if (v === '' || !p) return;
  applyPreset(p, el);
}
$('#preSel').addEventListener('change', e => onPreSel(e.target));
// Theme Editor: its own page. A card shows the look you have on; Style, Color and Background each get their own tab of
// picture tiles, and a tap changes the whole app at once. Your Theme Presets sit above, with Save as preset.
// (var, not let: setStyle and setTheme can reach drawLook while the app boots, before this code has run)
var preMode = false, pdrag = null, teOn = false, teTab = 's', teBuilt = {}, lookUi = null;
try { teTab = localStorage.getItem('doo.tetab') || 's'; } catch {}
const ST_D = { original: 'Rounded and friendly', clean: 'Flat and calm, serif titles', pixel: 'Square pixels, retro type', square: 'Crisp, nearly square corners', fancy: 'Soft, frosted and light', glass: 'Clear glass that bends light', brutal: 'Thick borders, hard shadows', industrial: 'Mono type, utility parts', clay: 'Puffy, soft and squishy', notebook: 'Handwritten, on ruled paper', terminal: 'Thin lines and [ brackets ]', magazine: 'Big serif titles, fine lines', robotic: 'Metal plates, bolts and lights', futuristic: 'Thin glowing lines, wide type', neon: 'Glowing tubes, neon sign titles', gothic: 'Blackletter titles, pointed arches', manga: 'Thick ink, dots, speech bubbles' };
const BG_ART = ['dither', 'constellations', 'clouds']; // drawn on a canvas the size of the screen: their tiles get a picture instead
// the stand-in pictures: constellations get a few linked stars; dither and clouds are drawn in CSS from the theme's colors
const teArt = v => `<div class="bgfx in te-art art-${v}" aria-hidden="true">${v === 'constellations' ? '<svg viewBox="0 0 120 70" preserveAspectRatio="xMidYMid slice"><g class="ln"><path d="M12 52 30 34 52 42 70 18 96 26 108 50M52 42 60 62M70 18 84 8"/></g><g class="st"><circle cx="12" cy="52" r="1.6"/><circle cx="30" cy="34" r="1.8"/><circle cx="52" cy="42" r="1.6"/><circle cx="70" cy="18" r="2"/><circle cx="96" cy="26" r="1.6"/><circle cx="108" cy="50" r="1.8"/><circle cx="60" cy="62" r="1.4"/><circle cx="84" cy="8" r="1.4"/></g></svg>' : v === 'clouds' ? '<i></i><i></i><i></i>' : ''}</div>`;
const optGroups = sel => [...$$(sel + ' optgroup:not([data-my])')].map(g => [g.label, [...g.children].map(o => [o.value, o.textContent])]);
const teName = (b, d) => `<span class="te-n"><b>${esc(b)}</b>${d ? `<small>${esc(d)}</small>` : ''}</span>`;
function teBuild(tab) {
  if (teBuilt[tab]) return; teBuilt[tab] = true;
  if (tab === 's') {
    Object.keys(FONTS).forEach(loadFont); // so every tile shows its own type
    $('#teSG').innerHTML = [...$$('#styleSel option')].map(o => `<button type="button" class="plain te-t te-st" data-ts="${o.value}" aria-pressed="false">`
      + `<span class="te-sm sm-${o.value}" aria-hidden="true"><i class="sm-h"></i><i class="sm-c"><b>Aa</b><i class="sm-l"></i><i class="sm-k"></i></i></span>`
      + teName(o.textContent, ST_D[o.value]) + '</button>').join('');
  } else if (tab === 'f') {
    Object.keys(FONTS).forEach(loadFont);
    $('#teFG').innerHTML = [...$$('#fontSel option')].map(o => `<button type="button" class="plain te-t te-ft" data-tf="${o.value}" aria-pressed="false">`
      + `<span class="te-fs${o.value ? ' ff-' + o.value : ' ff-own'}" aria-hidden="true"><b>Study for exam</b><i>Today, 3:00 PM</i></span>${teName(o.textContent, o.value ? '' : 'Changes with the style')}</button>`).join('');
  } else if (tab === 'c') {
    $('#teCG').innerHTML = optGroups('#themeSel').map(([g, os]) => `<h3 class="te-h">${esc(g)}</h3><div class="te-grid te-cg">${os.map(([v, n]) =>
      `<button type="button" class="plain te-t te-ct" data-tc="${v}" aria-pressed="false">${swatch({ s: 'original', t: v }, true)}${teName(n)}</button>`).join('')}${g === 'Gothic and ink' ? `<button type="button" class="plain te-t te-ct" data-tgoth><span class="te-new te-goth" aria-hidden="true"><i></i></span>${teName('Custom Gothic', 'Pick its accent')}</button>` : ''}</div>`).join('');
  } else {
    const none = ['', [['none', 'None']]];
    $('#teBG').innerHTML = [none, ...optGroups('#bgSel')].map(([g, os]) => `${g ? `<h3 class="te-h">${esc(g)}</h3>` : ''}<div class="te-grid te-bg">${os.map(([v, n]) =>
      `<button type="button" class="plain te-t te-bt" data-tb="${v}" aria-pressed="false"><span class="te-bs" aria-hidden="true">${BG_ART.includes(v) ? teArt(v) : ''}</span>${teName(n)}</button>`).join('')}</div>`).join('');
    $$('#teBG [data-tb]').forEach(b => { const v = b.dataset.tb; if (v !== 'none' && !SCENES[v] && v !== 'photo' && !BG_ART.includes(v)) bgfx(v, b.firstElementChild, true); });
  }
}
function drawTeCard(c) {
  const card = $('#teCard'), ps = presets(), p = ps.find(x => sameLook(x, c));
  if (!card.firstChild) card.innerHTML = '<div class="te-cv" aria-hidden="true"><div class="te-mock"><i class="mk-h"><b>Bukas</b><i class="mk-av"></i></i>'
    + '<span class="mk-card"><span class="mk-t"><b>Study for the exam</b><small>Today · 3:00 PM</small></span><span class="mk-k">Done</span></span>'
    + '<span class="mk-card mk-2"><span class="mk-t"><b>Baguio weekend</b><small>Plans · Dec 26</small></span><i class="mk-dot"></i></span></div></div><div class="te-cap"></div>';
  const cv = card.firstChild;
  const key = c.b + (SCENES[bgBase(c.b)] ? '|' + c.t + lux() : c.b === 'photo' ? '|' + pic.stamp() : ''); // scenes take the theme's colors when they start
  if (cv.dataset.bg !== key) {
    cv.dataset.bg = key;
    if (BG_ART.includes(c.b)) { bgfx('none', cv, true); cv.insertAdjacentHTML('afterbegin', teArt(c.b)); } else bgfx(c.b, cv, true);
  }
  card.lastChild.innerHTML = `<small class="te-k">${p ? 'Theme Preset' : 'Your look'}</small><b class="te-v">${esc(p ? p.n : ps.length ? 'Custom look (not saved)' : 'Custom look')}</b>`
    + `<span class="te-chips"><span><small>Style</small> ${esc(optTxt('#styleSel', c.s))}</span><span><small>Color</small> ${esc(thTxt(c.t))}</span><span><small>Mode</small> ${lux() ? 'Dark' : 'Light'}</span><span><small>Background</small> ${esc(bgTxt(c.b))}</span></span>`;
}
function drawTePre(c) {
  const ps = presets();
  $('#teSave').disabled = ps.length >= PRE_MAX; $('#teSave').title = ps.length >= PRE_MAX ? `You can keep up to ${PRE_MAX} presets` : 'Save the look you have on now';
  if (!ps.length) preMode = false;
  const row = $('#tePre'), on = p => sameLook(p, c), ic = k => `<svg aria-hidden="true"><use href="#i-${k}"/></svg>`;
  const html = !ps.length ? '<p class="hint left te-none">No presets yet. Make a look below, then save it to switch back in one tap (from here or Settings).</p>'
    : ps.map((p, i) => (preMode
      ? `<div class="te-p te-ped" role="group" aria-label="${esc(p.n)}" data-i="${i}"><button type="button" class="ic te-pb" data-pdel="${i}" aria-label="Delete ${esc(p.n)}" title="Delete">${ic('trash')}</button>`
        + `<button type="button" class="ic te-pb" data-pedit="${i}" aria-label="Edit ${esc(p.n)}" title="Edit">${ic('pen')}</button>`
        + `<button type="button" class="plain te-pg" data-pmove="${i}" aria-label="Move ${esc(p.n)}. Use the arrow keys" title="Drag to reorder">${swatch(p)}<span>${esc(p.n)}</span></button></div>`
      : `<button type="button" class="plain te-p" data-tp="${i}" aria-pressed="${on(p)}" title="${esc(lookTxt(p))}">${swatch(p)}<span>${esc(p.n)}</span></button>`)).join('')
      + `<button type="button" class="plain te-p te-man" data-tman aria-pressed="false"><span class="te-man-i" aria-hidden="true">${ic(preMode ? 'check' : 'pen')}</span><span>${preMode ? 'Done' : 'Edit or delete'}</span></button>`;
  $('#tePreTip').hidden = !preMode || ps.length < 2; row.classList.toggle('ed', preMode);
  if (!pdrag && row._html !== html) { row._html = html; row.innerHTML = html; } // only when something changed, so the rocking never jumps
}
// Backgrounds are made for the whole screen, so each tile (and the card) draws a bigger one and shrinks it to fit
function teScale() {
  for (const el of $$('#look .te-bs, #look .te-cv')) {
    if (!el.clientWidth) continue;
    const k = Math.min(1, Math.max(el.clientWidth / innerWidth, .42)); // a close-up, so small things (the sun, rain, fireflies) still show
    el.style.setProperty('--k', k.toFixed(4)); el.style.setProperty('--bw', (el.clientWidth / k).toFixed(1) + 'px'); el.style.setProperty('--bh', (el.clientHeight / k).toFixed(1) + 'px');
  }
}
addEventListener('resize', () => { if (teOn && !$('#look').hidden) teScale(); });
function drawLook() {
  if (!teOn || $('#look').hidden) return;
  const c = curLook();
  drawTeCard(c); drawTePre(c);
  $$('.te-tab').forEach(b => { const on = b.dataset.tab === teTab; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
  for (const [k, id] of [['s', '#teS'], ['f', '#teF'], ['c', '#teC'], ['b', '#teB']]) $(id).hidden = teTab !== k;
  teBuild(teTab);
  $$('#teSG [data-ts]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.ts === c.s)));
  $$('#teFG [data-tf]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tf === c.f)));
  $$('#teCG [data-tc]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tc === c.t)));
  $$('#teBG [data-tb]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tb === bgBase(c.b) && (b.dataset.tb !== 'photo' || !!pic.cur))));
  if (teTab === 'c') drawMyCol(c);
  if (teTab === 'b') drawSceneTiles(c);
  teScale();
  if (teTab === 'b') lookUi?.options(c);
}
// Your own colors: a tile to make one, then every custom color you have
function drawMyCol(c) {
  const my = myThemes(), html = `<button type="button" class="plain te-t te-ct" data-tnew><span class="te-new" aria-hidden="true"><i></i></span>${teName('Pick a color', 'Make your own')}</button>`
    + my.map(v => `<button type="button" class="plain te-t te-ct" data-tc="${v}" aria-pressed="${v === c.t}">${swatch({ s: 'original', t: v }, true)}${teName(themeName(v).replace('Custom ', ''), v === c.t ? 'Tap to edit' : isGoth(v) ? 'Custom Gothic' : 'Custom')}</button>`).join('');
  if ($('#teMine').dataset.k !== my + c.t) { $('#teMine').dataset.k = my + c.t; $('#teMine').innerHTML = html; }
}
// Scene tiles are one still frame each, in your theme's colors (they play while you point at them); redrawn when the theme changes
function drawSceneTiles(c) {
  const bin = bgBase(c.b) === 'binary' ? c.b : load('doo.binc', 'binary');
  $$('#teBG [data-tb]').forEach(b => {
    const v = b.dataset.tb, host = b.firstElementChild, tl = c.t + lux(), k = v === 'binary' ? bin + tl : v === 'photo' ? 'p' + pic.stamp() : tl; if (!(SCENES[v] || v === 'photo') || host.dataset.k === k) return;
    host.dataset.k = k; bgfx(v === 'binary' ? bin : v, host, true);
    if (v === 'photo') host.classList.toggle('te-add', !pic.cur);
  });
}
function teSetTab(t, focus) {
  teTab = t; try { localStorage.setItem('doo.tetab', t); } catch {}
  drawLook(); if (focus) $(`.te-tab[data-tab="${t}"]`).focus();
}
$('.te-tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) teSetTab(b.dataset.tab); });
$('.te-tabs').addEventListener('keydown', e => {
  const order = ['s', 'f', 'c', 'b'], i = order.indexOf(teTab);
  const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: 3 }[e.key]; if (j === undefined) return;
  e.preventDefault(); teSetTab(order[(j + 4) % 4], true);
});
$('#look').addEventListener('click', e => {
  const b = e.target.closest('[data-ts], [data-tf], [data-tc], [data-tb], [data-tp], [data-tman], [data-tnew], [data-tgoth]'); if (!b) return;
  if ('tnew' in b.dataset) return lookUi.color(null);
  if ('tgoth' in b.dataset) return lookUi.color('gothic');
  if ('tman' in b.dataset) { setPreMode(!preMode); $('#tePre .te-man')?.focus({ preventScroll: true }); return; }
  if (b.dataset.tp) { const p = presets()[+b.dataset.tp]; if (p && b.getAttribute('aria-pressed') !== 'true') applyPreset(p, b); return; }
  if (b.getAttribute('aria-pressed') === 'true') { if (themeOf(b.dataset.tc)) lookUi.color(b.dataset.tc); return; }
  if (b.dataset.tb === 'photo' && !pic.cur) return lookUi.photo();
  if (b.dataset.tb === 'binary') return reveal(b, () => setBg(load('doo.binc', 'binary')));
  if (b.dataset.ts) reveal(b, () => setStyle(b.dataset.ts));
  else if ('tf' in b.dataset) reveal(b, () => setFont(b.dataset.tf));
  else if (b.dataset.tc) reveal(b, () => { const t = b.dataset.tc; setTheme(t); if (ANIM.includes(t) && document.documentElement.dataset.bg === 'none') setBg(t); });
  else reveal(b, () => setBg(b.dataset.tb));
});
$('#teSave').onclick = () => openPreEd(-1);
teOn = true;
// Presets while they rock: trash, pencil, drag to reorder (press and hold on a touch screen, so a swipe still scrolls), arrow keys, Esc to finish
{
  const row = $('#tePre'), cards = () => [...row.querySelectorAll('.te-ped')], mv = (el, x, y) => { el.style.translate = `${x}px ${y}px`; };
  const still = () => calm() || !row.animate;
  row.addEventListener('click', async e => {
    const b = e.target.closest('[data-pdel],[data-pedit]'); if (!b) return;
    if (b.dataset.pedit) return openPreEd(+b.dataset.pedit);
    const i = +b.dataset.pdel, p = presets()[i], el = b.closest('.te-ped'); if (!p || el.dataset.gone) return;
    el.dataset.gone = 1; if (!still()) await el.animate({ scale: [1, .6], opacity: [1, 0] }, { duration: 160, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {});
    const ps = presets(), k = ps.findIndex(x => x.n === p.n); if (k < 0) return; ps.splice(k, 1); savePresets(ps);
    (row.querySelector(`[data-pdel="${Math.min(i, ps.length - 1)}"]`) || $('#teSave')).focus({ preventScroll: true });
    toast(`Preset “${p.n}” deleted`, { label: 'Undo', fn: () => { const now = presets(); now.splice(Math.min(i, now.length), 0, p); savePresets(now); } });
  });
  let hold = 0;
  const lift = () => { const d = pdrag; d.on = true; d.el.classList.add('drag'); const q = d.el.getBoundingClientRect(); d.ox = d.x - q.left; d.oy = d.y - q.top; try { d.g.setPointerCapture(d.id); } catch {} if (d.touch) navigator.vibrate?.(12); };
  const place = () => {
    const d = pdrag, el = d.el; mv(el, 0, 0); let q = el.getBoundingClientRect();
    const over = cards().find(x => { if (x === el) return false; const b = x.getBoundingClientRect(); return d.x > b.left && d.x < b.right && d.y > b.top && d.y < b.bottom; });
    if (over && over !== d.last) { // the others slide out of the way
      const all = cards(), was = all.map(x => [x.offsetLeft, x.offsetTop]); over[all.indexOf(over) > all.indexOf(el) ? 'after' : 'before'](el);
      if (!still()) all.forEach((x, k) => { const dx = was[k][0] - x.offsetLeft, dy = was[k][1] - x.offsetTop; if (x !== el && (dx || dy)) x.animate({ translate: [`${dx}px ${dy}px`, '0px 0px'] }, { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' }); });
      q = el.getBoundingClientRect();
    }
    d.last = over; mv(el, d.x - d.ox - q.left, d.y - d.oy - q.top);
  };
  row.addEventListener('pointerdown', e => {
    const g = e.target.closest('.te-pg'); if (!g || e.button > 0 || pdrag) return;
    pdrag = { g, el: g.closest('.te-ped'), id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, touch: e.pointerType !== 'mouse' };
    if (pdrag.touch) hold = setTimeout(() => pdrag && lift(), 260);
  });
  addEventListener('pointermove', e => {
    if (!pdrag || e.pointerId !== pdrag.id) return; pdrag.x = e.clientX; pdrag.y = e.clientY;
    if (!pdrag.on) { if (Math.hypot(e.clientX - pdrag.sx, e.clientY - pdrag.sy) < 7) return; if (pdrag.touch) { clearTimeout(hold); pdrag = null; return; } lift(); }
    place();
  });
  row.addEventListener('touchmove', e => { if (pdrag?.on && e.cancelable) e.preventDefault(); }, { passive: false });
  row.addEventListener('contextmenu', e => { if (preMode && e.target.closest('.te-pg')) e.preventDefault(); });
  const drop = e => {
    if (!pdrag || e.pointerId !== pdrag.id) return; clearTimeout(hold); const d = pdrag; pdrag = null; if (!d.on) return;
    const from = d.el.style.translate, ps = presets(), order = cards().map(x => +x.dataset.i), moved = order.some((v, k) => v !== k), end = () => { d.el.classList.remove('drag'); if (moved) { row._html = ''; savePresets(order.map(k => ps[k]).filter(Boolean)); } };
    d.el.style.translate = ''; if (still()) end(); else d.el.animate({ translate: [from, '0px 0px'] }, { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' }).finished.then(end, end);
  };
  addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
  row.addEventListener('keydown', e => {
    if (e.key === 'Escape' && preMode) { e.stopPropagation(); setPreMode(false); return row.querySelector('.te-man')?.focus(); }
    const g = e.target.closest('.te-pg'), k = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (!g || !k) return;
    e.preventDefault(); const ps = presets(), i = +g.dataset.pmove, j = i + k; if (j < 0 || j >= ps.length) return;
    [ps[i], ps[j]] = [ps[j], ps[i]]; savePresets(ps); row.querySelector(`[data-pmove="${j}"]`)?.focus();
  });
}
drawPresets();

// Login / sign up
const authForm = $('#authForm'), AF = authForm.elements, authBtn = $('#authBtn'), authErr = $('#authErr');
let mode = 'login';
const setAuth = s => { document.body.dataset.auth = s; };
function setMode(m) {
  mode = m; authErr.textContent = '';
  $$('[data-mode]').forEach(b => b.setAttribute('aria-selected', b.dataset.mode === m));
  AF.pass2.hidden = $('#authHint').hidden = m !== 'signup';
  $('#forgotBtn').hidden = m === 'signup';
  AF.pass.autocomplete = m === 'signup' ? 'new-password' : 'current-password';
  authBtn.textContent = m === 'signup' ? 'Sign up' : 'Log in';
  $$('.f', authForm).forEach(el => el.classList.remove('bad'));
}
const greet = () => { $('#hi').textContent = S.user ? `Hi, ${S.user.name}! · ${fmt(T.today, { weekday: 'long', month: 'long', day: 'numeric' })}` : ''; };
async function enter(user) {
  S.user = user; S.det = null;
  const cloud = await auth.cloud();
  store.init(user, cloud); social.start(user, cloud);
  await Promise.race([store.ready, new Promise(r => setTimeout(r, 4000))]); // a new device waits for your settings, so nothing is saved over them
  if (S.user !== user && S.user?.uid !== user.uid) return; // signed out meanwhile
  greet(); renderMe(); setAuth('in'); render();
  refreshPush(); remind(); handleOpen();
  if (usePages().length && load('doo.nav.use', null) !== (user.uid || '') && String(navSel) === String(NAV_DEF)) useBar(); // a new device with the bar it came with
  setTimeout(() => tour.maybe(), 2500); // after the splash and the first sync, so existing users with tasks never see it
}
let leaving = false;
async function signOut() {
  if (leaving) return; leaving = true;
  try {
    if (!(await auth.synced(navigator.onLine ? 4000 : 800)) && !(await ask('Some of your latest changes are still only on this device. Signing out now loses them. Connect to the internet first to keep them.', { title: 'Not saved yet', ok: 'Sign out anyway', no: 'Stay signed in', danger: true }))) return;
    await leave('Signed out');
  } finally { leaving = false; }
}
// Leave this account: its notifications stop here and, for a synced account, its data is cleared from this device
async function leave(msg, wipe = auth.mode === 'firebase') {
  const uid = S.user?.uid;
  await disablePush().catch(e => console.warn('[Doo] push', e));
  for (const d of $$('dialog[open]')) d.close();
  sb.close(); plan.compare(null); store.reset(); social.stop(); love.stop(); folders.reset(); ibx?.reset();
  try { await auth.logout(); } catch (e) { console.warn(e); }
  if (wipe && uid) {
    store.wipe(uid); await pic.forget(uid);
    ['doo.money.' + uid, 'doo.bills.' + uid, 'doo.timer', 'doo.rem', 'doo.finrem', 'doo.flt', 'doo.trp.sel', 'doo.presets'].forEach(k => { try { localStorage.removeItem(k); } catch {} });
    setFilters?.({ ...F0 });
  }
  S.user = null; inNow = null; authForm.reset(); setMode('login'); setAuth('out'); toast(msg);
}
// Delete account
$('#delForm').addEventListener('submit', e => {
  e.preventDefault(); const f = e.target, err = f.querySelector('.err'), pw = f.cur.value; err.textContent = '';
  if (!pw) { err.textContent = 'Enter your password to delete your account.'; return f.cur.focus(); }
  busy(f.querySelector('[type=submit]'), async () => {
    try { await auth.remove(pw); } catch (x) { err.textContent = x.message; return; }
    await leave('Your account is deleted', true);
  });
});
$('#delBackup').onclick = () => $('#expJson').click();
$$('[data-mode]').forEach(b => b.addEventListener('click', () => { setMode(b.dataset.mode); AF.user.focus(); }));
authForm.addEventListener('submit', async e => {
  e.preventDefault();
  if (authBtn.disabled) return;
  const u = AF.user.value.trim(), p = AF.pass.value, up = mode === 'signup';
  const [bad, msg] = !USER_RE.test(u) ? [AF.user, up ? 'Username must be 3–20 letters, numbers, _ . or -' : 'Wrong username or password.']
    : p.length < 6 ? [AF.pass, up ? 'Password must be at least 6 characters.' : 'Wrong username or password.']
    : up && p !== AF.pass2.value ? [AF.pass2, "Passwords don't match."] : [];
  $$('.f', authForm).forEach(el => el.classList.toggle('bad', el === bad));
  if (msg) { authErr.textContent = msg; return bad.focus(); }
  authErr.textContent = ''; authBtn.disabled = true; authBtn.textContent = up ? 'Creating account…' : 'Logging in…';
  try {
    const user = await auth[mode](u, p);
    await enter(user); authForm.reset();
    toast(up ? 'Account created' : `Welcome back, ${user.name}`);
    if (up) newRecovery(false);
  } catch (x) { authErr.textContent = x.message; }
  authBtn.disabled = false; authBtn.textContent = up ? 'Sign up' : 'Log in';
});

// Links into the app: ?add=<username>, ?open=friends|nudges|today|task|comments|session&id=…
const params = new URLSearchParams(location.search);
let opening = params.get('add') || params.get('open') ? { add: params.get('add'), open: params.get('open'), id: params.get('id') } : null;
if (opening) history.replaceState(null, '', location.pathname);
async function handleOpen(o = opening) {
  opening = null;
  if (!o || !S.user) return;
  if (o.add && USER_RE.test(o.add)) {
    setSec('friends');
    if (!social.on) return toast('Adding friends needs sync turned on.');
    frs.go('list'); $('#fSearch').q.value = o.add; search(o.add); return;
  }
  if (o.open === 'friends' || o.open === 'nudges') { setSec('friends'); return popups(); }
  if (o.open === 'today') return setSec('today');
  if (o.open === 'finance') { setSec('finance'); return o.id ? fin?.openId(o.id) : undefined; }
  if (o.open === 'love') return setSec('love');
  if (o.open === 'reminders') return rems.open();
  if (o.open === 'plans') { trips?.openId(o.id || ''); return setSec('plans'); }
  if (o.open === 'session') return people.checkSessions(o.id);
  if (o.open === 'inbox') return setSec('inbox');
  if ((o.open === 'task' || o.open === 'comments') && o.id) {
    const x = await waitFor(() => byId(o.id)); if (!x) return toast("That task isn't here anymore.");
    if (o.open === 'comments') return people.openComments(o.id);
    openTask(keyOf(x));
  }
}
navigator.serviceWorker?.addEventListener('message', e => {
  if (!e.data?.open) return;
  const u = new URL(e.data.open), q = u.searchParams;
  handleOpen({ add: q.get('add'), open: q.get('open'), id: q.get('id') });
});

// Reminders while Bukas is open: 15 minutes before a timed task
function remind() {
  if (!S.user) return;
  const now = new Date(), today = T.today, m0 = now.getHours() * 60 + now.getMinutes(), sent = new Set(load('doo.rem', []));
  for (const o of pool()) {
    const t = o.t;
    if (o.src === 'fr' || !/^\d{2}:\d{2}$/.test(t.time || '')) continue;
    const [h, m] = t.time.split(':').map(Number);
    for (const n of [0, 1]) { // tomorrow too: at 11:50 PM a 12:05 AM task is 15 minutes away
      const d = addD(today, n), at = n * 1440 + h * 60 + m, k = `${t.id}:${ymd(d)}`;
      if (at < m0 || at - m0 > 15 || sent.has(k) || !occs(t, d, d, 1).length || doneAt(t, d)) continue;
      sent.add(k);
      localNote(`Due at ${fmtTime(t.time)}`, t.name, 'due-' + t.id, '/?open=task&id=' + t.id).then(ok => ok || toast(`⏰ ${t.name} is due at ${fmtTime(t.time)}`));
    }
  }
  keep('doo.rem', [...sent].slice(-100));
  fin?.remind(); rems?.remind(); counters.remind(love?.since()); love?.remind();
}
// A notification from the open app. When this device already gets it from the server, it's only a small pop-up in the app, so it never comes twice.
// timed: it needs the server's every-15-minutes schedule (the morning summary doesn't)
async function note(title, body, tag, url, text, timed) {
  const served = (await pushState()) === 'on' && (!timed || (await serverCfg()).cron);
  if (served || !(await localNote(title, body, tag, url))) toast(text);
}
// Done tasks move to the Archive 7 days after they were finished
let archiving = false;
function autoArchive(ts) {
  if (archiving) return;
  const cut = Date.now() - ARCH_DAYS * 864e5, ch = [];
  for (const t of ts) {
    if (!t.done || t.archived || repeats(t)) continue;
    if (!t.doneTs) ch.push({ ...t, doneTs: Date.now() });
    else if (t.doneTs < cut) ch.push({ ...t, archived: true });
  }
  archiving = true; ch.forEach(store.put); archiving = false;
}
function logFocus(min, id) {
  if (min < 1) return;
  const f = { ...(store.prefs.focus || {}) }, k = ymd(T.today), cut = ymd(addD(T.today, -90));
  f[k] = (f[k] || 0) + min; const old = Object.keys(f).filter(d => d < cut); old.forEach(d => delete f[d]);
  store.setPrefs({ focus: f }, old.length ? undefined : { focus: { [k]: min } });
  const t = id && store.get(id); if (t) store.put({ ...t, focus: (t.focus || 0) + min, updated: Date.now() });
}

// Feature modules
const api = {
  S, pool, archived, pager, swipe, keyOf, byKey, byId, items, fPass, setFilters, openTask, askDone, setDone, goDay, goPage, openAdd, signOut, toast, oops, render, setSec,
  saveTask, setArchived, openForm, newTask, fname, isFriend, circles, cirRow, cirPool, cirName, show, close, busy, logFocus, autoStatus, notify, others, bgfx,
  setShow: (fid, show) => saveNote(fid, { show }, show ? `Showing ${fname(fid)}'s tasks` : `${fname(fid)}'s tasks hidden`),
  quiet: () => QUIET.includes(S.user?.status),
  patchMe: p => auth.patch(p).then(u => { S.user = { ...S.user, ...u }; renderMe(); if (S.sec === 'friends') renderFriends(); }),
  openSession: sid => people.openSession(sid),
  openNudge: fid => openNudge(fid), openCard: fid => openCard(fid), slide,
  joinSession: x => people.joinSession(x),
  note, togglePush, picker, renderGrid: (...a) => plan.renderGrid(...a),
  sbBoxes: () => { fin?.widget(); trips?.widget(); drawPages(); }, // the sidebar's Pages, Finance and Plans boxes
};
api.drag = initDrag(api);
api.crop = initCrop(api);
const types = initTypes(api); // Task types window (Settings + Tasks toolbar)
$('#tyBtn').onclick = () => types.open();
const sb = initSidebar(api);
api.sb = sb;
const plan = initPlan(api);
const people = initPeople(api);
const counters = initCounters(api);
api.counters = counters;
folders = initFolders(api);
love = initLove(api);
fin = initFinance(api);
api.fin = fin;
api.folders = folders;
rems = initReminders(api);
api.rems = rems;
trips = initTrips(api);
api.trips = trips;
api.studyLoad = initStudyLoad(api);
// The first thing to do for each use of Bukas (the tour's last card, and Today while it's empty)
const FIRSTS = { add: openAdd, school: () => api.studyLoad.open(), money: () => { setSec('finance'); fin.addIn(); }, trips: () => { setSec('plans'); trips.add(); }, friends: () => { setSec('friends'); if (social.on) frs.go('list'); }, love: () => setSec('love') };
api.startWith = k => FIRSTS[k]?.();
day = initToday(api);
ibx = initInbox(api);
frs = initFriendsHome(api, {
  on: () => !!social.s, render: renderFriends, setStatus, invite: () => people.openInvite(), openCircle: id => people.openCircle(id), openCounter: id => counters.open(id || null), circles,
  requests: () => [...social.s.friends].filter(([, f]) => f.status === 'incoming').map(([fid, f]) => reqRow({ fid, f, p: social.s.profiles.get(fid) || { name: '…' } })).join(''),
  waiting: () => [...social.s.friends].filter(([, f]) => f.status === 'outgoing').map(([fid]) => social.s.profiles.get(fid)?.name).filter(Boolean).join(', '),
  // friends pinned to the bottom bar first, then by name
  friends: () => { const s = social.s, pins = pinned(), at = id => (pins.includes(id) ? pins.indexOf(id) : 9);
    return [...s.friends].filter(([, f]) => f.status === 'friends').map(([fid]) => ({ fid, p: s.profiles.get(fid) || { name: '…' } })).sort((a, b) => at(a.fid) - at(b.fid) || a.p.name.localeCompare(b.p.name))
      .map(r => ({ ...r, sub: stText(r.p) || classNow(r.p.sched) || relOf(s.notes.get(r.fid)) })); },
  you: () => ({ av: avS(S.user, 'lg'), st: stText(S.user), key: S.user?.status || '', sub: classNow(S.user?.sched) || (QUIET.includes(S.user?.status) ? 'Nudges wait until you change it' : '') }),
  counters: () => counters.top(), acts: () => people.acts(),
  bdays: () => bdays(social.s).map(r => ({ ...r, day: bday(r), has: hasBday(r.fid) })),
});
// Search everything: pages and a few settings come from here, the rest from each page's own find()
srch = initSearch(api, {
  trips, fin, love, folders,
  pages: () => [
    ...Object.keys(NAVS).filter(k => k !== 'search').map(k => ({ key: 'pg:' + k, svg: NAVS[k][1], t: NAVS[k][0], sub: NAVS[k][2] ? 'Shortcut' : 'Page · ' + PAGE_D[k], go: () => goPage(k) })),
    { key: 'pg:inbox', svg: 'i-inbox', t: 'Inbox', sub: 'Page · Invites, requests and nudges', go: () => setSec('inbox') },
    { key: 'do:add', svg: 'i-plus', t: 'Add something', sub: 'Task, class, expense, reminder…', go: openAdd },
    ...$$('#settings [data-act]').filter(b => !b.hidden && b.dataset.act !== 'lux').map(b => ({ key: 'set:' + b.dataset.act, svg: $('use', b).getAttribute('href').slice(1), t: b.textContent.trim(), sub: `Settings · ${b.closest('.set-g').querySelector('h3').textContent}`, words: b.dataset.q, go: () => doAct(b.dataset.act, b) })),
    { key: 'set:lux', svg: lux() ? 'i-sun' : 'i-moon', t: lux() ? 'Switch to light mode' : 'Switch to dark mode', sub: 'Settings · light or dark mode, whole app', go: () => reveal(null, () => setLux(!lux())) },
    { key: 'set:font', svg: 'i-brush', t: 'Font', sub: 'Theme Editor · the type used in the whole app', go: () => { setSec('look'); teSetTab('f'); } },
  ],
});
api.search = srch;
lookUi = initLook(api, { reveal, setTheme, setBg, bgBase, bgAcc, curLook });
pic.onchange(() => { if (document.documentElement.dataset.bg === 'photo') setBg('photo'); drawLook(); }); // it arrived, changed or was removed (maybe on another device)

// Boot
{ let b = null; try { b = localStorage.getItem('doo.bg'); } catch {} document.documentElement.dataset.bg = b ?? (ANIM.includes(document.documentElement.dataset.theme) ? document.documentElement.dataset.theme : 'none'); } // (boot.js gives a first visit the Dither background)
setTheme(document.documentElement.dataset.theme || 'default');
setBg(document.documentElement.dataset.bg);
setRange(S.range);
setSec(S.sec);
// Task and sync updates come in bursts (dozens while the app opens), so the data is taken in at once and the page is drawn once per frame
let soonId = 0, soonTasks = false, soonSoc = false;
function soon(tasks, soc) {
  soonTasks ||= tasks; soonSoc ||= soc;
  if (!soonId) soonId = requestAnimationFrame(drawSoon);
}
function drawSoon() {
  const tasks = soonTasks, soc = soonSoc; soonId = 0; soonTasks = soonSoc = false;
  if (soc) socBadges();
  render(); if (S.det && detDlg.open) renderDet();
  if (tasks) { drawPresets(); pic.sync(); } // presets sync with your prefs
  if (soc) { people.onSocial(); counters.onSocial(); popups(); }
}
store.subscribe(ts => {
  S.tasks = ts;
  ts.filter(t => !t.cat).forEach(t => store.put({ ...t, cat: catOf(t) }));
  autoArchive(ts);
  soon(true, false);
});
social.subscribe(st => {
  S.soc = st;
  if (st?.me && S.user) S.user = { ...S.user, ...st.me };
  soon(false, true);
});
function socBadges() {
  const st = S.soc;
  if (st?.me && S.user) { renderMe(); greet(); }
  const n = st ? [...st.friends.values()].filter(f => f.status === 'incoming').length : 0;
  $('#reqN').hidden = !n; $('#reqN').textContent = n;
  const lv = st ? (st.love || []).filter(p => p.by !== S.user?.uid && !p.ok?.[S.user?.uid]).length : 0; // partner invites waiting
  $('#lvN').hidden = !lv; $('#lvN').textContent = lv;
  const fv = fin?.badge() || 0; $('#finN').hidden = !fv; $('#finN').textContent = fv; // fund invites waiting
  const tv = trips?.badge() || 0; $('#tpN').hidden = !tv; $('#tpN').textContent = tv; // trip invites waiting
  drawNav(); // More shows a dot when a page that isn't on the bar has something waiting
  renderNav();
}
setMode('login');
auth.restore().then(u => (u ? enter(u) : setAuth('out'))).catch(e => { console.warn('[Doo]', e); setAuth('out'); });

const tick = () => { const t = mid(new Date()); if (+t !== +T.today) { if (+S.dd === +T.today) S.dd = t; T.today = t; greet(); render(); } else if (S.sec === 'friends') renderFriends(); else if (S.sec === 'today') day.render(); remind(); };
setInterval(tick, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });

// Zoom lock (iOS)
['gesturestart', 'gesturechange'].forEach(t => document.addEventListener(t, e => e.preventDefault(), { passive: false }));

const tour = initTour({
  setSec, prefs: () => store.prefs, page: u => NAVS[USE[u]][0], bar: () => [...navSel], onBar: u => navSel.slice(0, navMax()).includes(USE[u]),
  setUse: (use, from) => { store.setPrefs({ use }); if (from) useBar(from); render(); },
  start: k => api.startWith(k),
  hasTasks: () => S.tasks.length > 0 || (S.soc?.shared.length || 0) > 0, uid: () => S.user?.uid,
});

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) addEventListener('load', () => navigator.serviceWorker.register('sw.js'));
initUpdate({ toast });
