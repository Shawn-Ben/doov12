// Plans: travel itineraries. A trip runs from its start to its end date; each day holds plans (a time, an activity, a place)
// drawn on the same time grid as Tasks, where you drag a plan to another time or day and stretch its top or bottom edge.
// Personal trips work without sync (this device); with sync a trip can be shared with friends, and everyone in it edits.
//   trips/{id}, trips/{id}/plans/{pid} (see social.js) · this device: doo.trips.<uid>, doo.tplans.<uid>
//   settings in prefs.trp { hide: [tripId] (trips hidden from the calendar), go: [tripId] (trips whose checklist is put away) }
// The page starts with every trip as a card. A trip opens on its widgets (triphome.js), or on today while it's running; each widget opens a full page here.
import { social } from './social.js';
import { store } from './store.js';
import { initTripHome } from './triphome.js';
import { balances, settle } from './settle.js';
import { parsePlan, guessKind } from './quick.js';
import { $, $$, esc, newId, ymd, parse, fmt, addD, diff, T, avS, ask, DOW, SHORT, fmtTime, timeSpan, durFrom, endTime, safeUrl, hostOf } from './util.js';

// kind: [emoji, name, color (white text reads on it), Finance category]
export const KINDS = {
  travel: ['✈️', 'Travel', '#3A62BD', 'Transport'], food: ['🍜', 'Food', '#A2560B', 'Food'], stay: ['🏨', 'Stay', '#6C48CC', 'Other'],
  sight: ['📸', 'Sightseeing', '#17736E', 'Fun'], act: ['🎟️', 'Activity', '#B9304C', 'Fun'], shop: ['🛍️', 'Shopping', '#A03C7D', 'Shopping'],
};
const TRIPC = '#2F5AA8', MAXD = 30, HH = 46;
const kindOf = p => KINDS[p?.kind] || KINDS.act;
const PACK = ['🛂 Passport or ID', '🔌 Charger', '🔋 Power bank', '🪥 Toiletries', '💊 Medicine', '👕 Clothes', '☂️ Umbrella', '💵 Cash'];
const r2 = n => Math.round(n * 100) / 100;
const NF = new Map();
function money(n, cur) {
  const c = cur || 'PHP', frac = Math.abs(n % 1) > 1e-9, k = c + frac;
  if (!NF.has(k)) { try { NF.set(k, new Intl.NumberFormat('en-US', { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol', minimumFractionDigits: frac ? 2 : 0, maximumFractionDigits: 2 })); } catch { NF.set(k, new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })); } }
  return NF.get(k).format(n);
}
const sym = cur => money(0, cur).replace(/[\d.,\s]/g, '') || cur;
export const mapsUrl = (place, to) => (to ? `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(place || '')}&destination=${encodeURIComponent(to)}`
  : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`);

export function initTrips(api) {
  const { S, toast, oops, show, close, busy, fname } = api;
  const me = () => S.user?.uid;
  const view = $('#plans'), top = $('#tpHead'), main = $('#tpMain'), gwrap = $('#ptgWrap'), pg = $('#ptg'), list = $('#tpList'), low = $('#tpLow');
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  let sel = '', open = false, hold = false, pastAll = false; // the trip that's open (open: false shows every trip); hold: a trip was just picked, so arriving here keeps it open
  let listY = 0, mode = load('doo.trp.days', 'list') === 'grid' ? 'grid' : 'list';
  let tab = '', fresh = true; // the page that's open ('' = the widgets); fresh: just arrived, so the trip picks its first page
  let dsel = '', all = false, homeY = 0, qText = '', topWas = ''; // the day picked, or every day; how far the widgets were scrolled; what's typed in quick add

  // ---------- Data ----------
  const TK = () => 'doo.trips.' + (store.uid || 'local'), PK = () => 'doo.tplans.' + (store.uid || 'local');
  const rd = k => { const v = load(k, []); return Array.isArray(v) ? v : []; };
  const local = () => !social.on;
  const trips = () => (local() ? rd(TK()) : social.s?.trips || []);
  const ready = () => local() || !!social.s?.tripsReady;
  const tripById = id => trips().find(t => t.id === id) || null;
  const plansOf = id => (local() ? rd(PK()).filter(p => p.trip === id) : social.s?.tplans.get(id) || []);
  const invites = () => (local() ? [] : (social.s?.tinv || []).filter(t => !(t.members || []).includes(me())));
  const sorted = () => trips().slice().sort((a, b) => (a.start || '').localeCompare(b.start || '') || (a.at || 0) - (b.at || 0));
  const today = () => ymd(T.today);
  const daysOf = t => { const a = parse(t.start), n = Math.max(1, Math.min(MAXD, diff(parse(t.end), a) + 1)); return Array.from({ length: n }, (_, i) => addD(a, i)); };
  const inTrip = (t, day) => day >= t.start && day <= t.end && diff(parse(day), parse(t.start)) < MAXD;
  const dayNo = (t, day) => diff(parse(day), parse(t.start)) + 1;
  const changed = () => { api.render(); return Promise.resolve(); };
  const ops = {
    create: t => (local() ? (keep(TK(), [...rd(TK()), { ...t, owner: me(), members: [me()], invited: [], at: Date.now(), updated: Date.now() }]), changed()) : social.createTrip(t)),
    patch: (id, p) => (local() ? (keep(TK(), rd(TK()).map(t => (t.id === id ? { ...t, ...p, updated: Date.now() } : t))), changed()) : social.patchTrip(id, p)),
    del: id => (local() ? (keep(TK(), rd(TK()).filter(t => t.id !== id)), keep(PK(), rd(PK()).filter(p => p.trip !== id)), changed()) : social.deleteTrip(id)),
    put: (tid, p) => { const { trip, ...x } = p; return local() ? (keep(PK(), [...rd(PK()).filter(y => y.id !== x.id), { ...x, trip: tid }]), changed()) : social.putPlan(tid, x); },
    rm: (tid, pid) => (local() ? (keep(PK(), rd(PK()).filter(y => y.id !== pid)), changed()) : social.delPlan(tid, pid)),
  };
  const who = uid => (uid === me() ? S.user : social.s?.profiles.get(uid)) || { name: 'Member' };
  const nm = uid => (uid === me() ? 'You' : social.s?.profiles.get(uid)?.name || 'A member');
  const setn = () => ({ hide: [], ...(store.prefs.trp || {}) });
  const hiddenCal = () => new Set(setn().hide || []);
  const byTime = (a, b) => (a.time || '').localeCompare(b.time || '') || (a.at || 0) - (b.at || 0);
  const current = () => (open ? tripById(sel) : null); // the trip that's open
  const enter = () => { saveNotes(true); fresh = true; tab = ''; dsel = qText = ''; all = false; homeY = 0; gwrap.dataset.scrolled = ''; home.left(); };
  const pick = id => { enter(); sel = id; open = !!id; hold = open; setTimeout(() => { hold = false; }); };
  // Coming to Plans from another page: every trip, unless one was just picked (search, Home, the calendar…)
  const arrive = () => { enter(); if (!hold) { open = false; listY = 0; } };
  const toAll = () => { pick(''); render(); scrollTo(0, listY); };

  // Finance: a plan's cost can be logged as an expense in my own budget (only in my currency)
  const fin = () => api.fin?.money;
  const MID = pid => 'tp_' + pid;
  const logged = pid => !!fin()?.all().some(m => m.id === MID(pid));
  async function syncMoney(tr, p, want) {
    const f = fin(); if (!f) return;
    const has = logged(p.id), ok = want && +p.cost > 0 && (tr.cur || f.cur()) === f.cur();
    if (ok) await f.put({ id: MID(p.id), kind: 'out', amt: r2(+p.cost), cat: kindOf(p)[3], note: p.name.slice(0, 80), date: p.day, tp: `${tr.id}/${p.id}`, at: Date.now() }).catch(() => {});
    else if (has) await f.del(MID(p.id)).catch(() => {});
  }

  // ---------- Grid items ----------
  // src 'trip': a plan on the Plans page (can be dragged). src 'trp': the same plan, or the trip itself, on the Calendar and Tasks (view only).
  function item(tr, p, src = 'trip') {
    const k = kindOf(p);
    return { src, fid: tr.id, fd: tr.id, pl: p.id, p: 3, t: {
      id: (src === 'trip' ? '' : 'tpl-') + p.id, name: `${k[0]} ${p.name}`, due: p.day, time: p.time || '', dur: p.time ? +p.dur || 0 : 0, repeat: 'never', markable: false,
      event: 'custom', eventName: k[1], eventColor: k[2], priority: 'none', type: 'Activity', notes: [p.place, p.to].filter(Boolean).join(' → '), subs: [], links: [], files: [] } };
  }
  const tripBar = tr => ({ src: 'trp', fid: tr.id, fd: tr.id, p: 3, t: {
    id: 'trip-' + tr.id, name: `🧳 ${tr.name}`, due: tr.start, repeat: 'dates', dates: [tr.end > tr.start ? `${tr.start}~${tr.end}` : tr.start], until: tr.end, markable: false,
    event: 'custom', eventName: 'Trip', eventColor: TRIPC, priority: 'none', type: 'Activity', notes: tr.dest || '', subs: [], links: [], files: [] } });
  // Everything Calendar and Tasks show: each trip as a bar across its days, and its plans
  function calItems() {
    const h = hiddenCal();
    return trips().filter(t => !h.has(t.id)).flatMap(tr => [tripBar(tr), ...plansOf(tr.id).filter(p => inTrip(tr, p.day)).map(p => item(tr, p, 'trp'))]);
  }
  function byKey(k) {
    const [src, tid, id] = String(k).split(':'); if (src !== 'trip' && src !== 'trp') return null;
    if (src === 'trp') return calItems().find(o => o.fid === tid && o.t.id === id) || null;
    const tr = tripById(tid), p = tr && plansOf(tid).find(x => x.id === id);
    return p ? item(tr, p) : null;
  }
  function byId(id) {
    for (const tr of trips()) { const p = plansOf(tr.id).find(x => x.id === id); if (p) return item(tr, p); }
    return null;
  }
  // Drag and the keyboard save through here (patch: due, time, dur)
  async function savePlan(o, patch) {
    const tr = tripById(o.fid), p = tr && plansOf(tr.id).find(x => x.id === o.pl);
    if (!tr || !p) return false;
    const n = { ...p };
    if ('due' in patch) {
      if (!inTrip(tr, patch.due)) { toast(`${fmt(parse(patch.due), { weekday: 'short', ...SHORT })} isn't one of the trip's days.`); return false; }
      n.day = patch.due;
    }
    if ('time' in patch) n.time = patch.time || '';
    if ('dur' in patch) n.dur = Math.max(0, Math.min(1439, +patch.dur || 0));
    if (!n.time) n.dur = 0;
    try {
      await ops.put(tr.id, { ...n, updated: Date.now() });
      if (n.day !== p.day && logged(p.id)) syncMoney(tr, n, true);
      return true;
    } catch (err) { console.warn('[Bukas] plan', err); oops(); return false; }
  }

  // ---------- Page ----------
  const when = t => {
    const a = diff(parse(t.start), T.today), z = diff(parse(t.end), T.today), n = daysOf(t).length;
    if (z < 0) return `Ended ${fmt(parse(t.end), SHORT)}`;
    if (a > 0) return a === 1 ? 'Starts tomorrow' : `Starts in ${a} days`;
    return `Day ${1 - a} of ${n} · today`;
  };
  const span = t => { const a = parse(t.start), z = parse(t.end), n = daysOf(t).length;
    return `${fmt(a, { weekday: 'short', ...SHORT })}${n > 1 ? ' – ' + fmt(z, { weekday: 'short', ...SHORT }) : ''}${z.getFullYear() !== T.today.getFullYear() ? ', ' + z.getFullYear() : ''} · ${n} day${n === 1 ? '' : 's'}`; };

  const PAGES = { days: 'Days', pack: 'Packing', cost: 'Costs', notes: 'Bookings and notes', who: "Who's going", set: 'Trip details' };
  const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const over = t => t.end < today();
  const dayOf = t => (dsel && inTrip(t, dsel) ? dsel : inTrip(t, today()) ? today() : t.start); // the day shown in the tabs
  const mapA = p => (p.place || p.to ? `<a class="btn sm tp-map" aria-label="Open ${esc(p.place || p.to)} in Google Maps" href="${esc(mapsUrl(p.place || p.to, p.place && p.to ? p.to : ''))}" target="_blank" rel="noopener">📍 ${p.place && p.to ? 'Route' : 'Maps'}</a>` : '');
  const dayTxt = (t, k) => `Day ${dayNo(t, k)} · ${fmt(parse(k), { weekday: 'short', ...SHORT })}`;

  const backBtn = (attr, txt) => `<button type="button" class="btn sm" ${attr}><svg class="arw l" aria-hidden="true"><use href="#i-arw"/></svg> <span>${txt}</span></button>`;
  // The main page's title and invites, or the bar above a trip's widgets
  function headHtml(t) {
    if (t) return `<div class="fw-top tp-nav">${backBtn('data-tall', 'All trips')}<button type="button" class="btn sm" id="pwEdit" aria-pressed="${home.editing}">${home.editing ? 'Done' : 'Edit'}</button></div>`;
    const inv = invites().map(x => `<div class="fin-inv">${avS(who(x.owner), 'mini')}<span class="fin-inv-t"><span><b>${esc(fname(x.owner))}</b> invited you to <b>${esc(x.name)}</b></span><small>${esc(span(x))}${x.dest ? ' · ' + esc(x.dest) : ''} · ${(x.members || []).length} going</small></span>`
      + `<span class="fin-inv-b"><button type="button" class="btn sm" data-tjoin="${esc(x.id)}">Join</button><button type="button" class="btn sm" data-tdecl="${esc(x.id)}">Decline</button></span></div>`).join('');
    return `<div class="fin-head"><h2>Plans</h2>${trips().length ? '<button type="button" class="btn sm tp-newb" data-tnew><svg aria-hidden="true"><use href="#i-plus"/></svg>New trip</button>' : ''}</div>${inv}`;
  }
  // ---------- Main page: every trip as a card ----------
  function cardHtml(t) {
    const ps = plansOf(t.id).filter(p => inTrip(t, p.day)), pack = packOf(t), n = (t.members || []).length, a = diff(parse(t.start), T.today), on = inTrip(t, today()), end = over(t);
    const big = end ? ['✓', 'done'] : on ? [`Day ${1 - a}`, `of ${daysOf(t).length}`] : [a, a === 1 ? 'day to go' : 'days to go'];
    const x = on ? nowNext(t) : null, p = on ? x.now || (x.next?.day === today() ? x.next : null) : null, first = !on && !end && ahead(t, 1)[0];
    const bits = [ps.length ? many(ps.length, 'plan') : end ? '' : 'No plans yet', pack.length && !end ? `${pack.filter(y => y.done).length} of ${pack.length} packed` : '', n > 1 ? `${n} going` : ''].filter(Boolean).join(' · ');
    return `<article class="fin-card tp-card${on ? ' on' : ''}${end ? ' past' : ''}"><button type="button" class="plain tp-open" data-tsel="${esc(t.id)}"><span class="tp-ct"><b>${esc(t.name)}</b><span>${esc(span(t))}${t.dest ? ' · ' + esc(t.dest) : ''}</span>${bits ? `<small>${bits}</small>` : ''}</span><span class="tp-cd"><b>${big[0]}</b><small>${big[1]}</small></span></button>`
      + (p ? `<div class="tp-cn"><span><small>${x.now ? 'Happening now' : 'Next up'}</small><b>${kindOf(p)[0]} ${esc(p.name)}</b><small>${x.now ? until(p) : inWhen(t, p)}</small></span>${mapA(p)}</div>` : first ? `<p class="tp-cf">First up: ${kindOf(first)[0]} ${esc(first.name)}${first.time ? `, ${fmtTime(first.time)}` : ''}</p>` : '') + '</article>';
  }
  function tripsHtml() {
    const l = sorted(), on = l.filter(t => inTrip(t, today())), up = l.filter(t => t.start > today()), past = l.filter(t => over(t)).reverse(), few = pastAll ? past : past.slice(0, 3);
    const sec = (h, x, more = '') => (x.length ? `<section class="tp-sec"><h3>${h}</h3><div class="tp-cards">${x.map(cardHtml).join('')}</div>${more}</section>` : '');
    return sec('On now', on) + sec('Coming up', up) + sec('Past trips', few, past.length > 3 ? `<button type="button" class="btn sm" data-tpast aria-expanded="${pastAll}">${pastAll ? 'Show fewer' : `Show all ${past.length}`}</button>` : '');
  }
  const pageHead = t => `<div class="fw-top">${backBtn('data-thome', esc(t.name))}</div>
    <div class="fin-head"><h2>${PAGES[tab]}</h2>${tab === 'days' ? `<button type="button" class="btn sm" data-tview="${mode === 'grid' ? 'list' : 'grid'}">${mode === 'grid' ? '📋 List' : '🗓 Time grid'}</button>` : tab === 'who' && t.owner === me() && !local() ? '<button type="button" class="btn sm" data-tinv>Invite</button>' : ''}</div>`;

  const emptyHtml = () => `<div class="fin-card fin-empty"><p class="fin-big" aria-hidden="true">🧳</p><h3>Where to next?</h3><p>Name a trip and pick its days. Then type your plans, like “lunch 12pm Good Taste”, and each one lands on its day.</p>`
    + '<div class="fin-acts"><button type="button" class="btn" data-tnew><svg aria-hidden="true"><use href="#i-plus"/></svg>New trip</button></div></div>';

  const titleHtml = t => `<section class="fin-card tp-tt"><div><h3>${esc(t.name)}</h3><p>${esc(span(t))}${t.dest ? ' · ' + esc(t.dest) : ''}</p><span class="fin-pill">${esc(when(t))}</span></div><button type="button" class="ic" data-tpage="set" aria-label="Trip details" title="Trip details"><svg aria-hidden="true"><use href="#i-gear"/></svg></button></section>`;

  // Get started: goes away when everything is ticked, or with ×
  function goHtml(t, ps) {
    if (over(t) || (setn().go || []).includes(t.id)) return '';
    const L = [['Add your first plan', 'Type it in the box above', ps.length > 0, 'data-tpq'], ['Start a packing list', 'Tap the usual things to add them', packOf(t).length > 0, 'data-tpage="pack"'],
      ...(t.owner === me() && !local() ? [['Invite friends', 'They can add plans too', (t.members || []).length > 1 || (t.invited || []).length > 0, 'data-tinv']] : [])];
    const n = L.filter(x => x[2]).length; if (n === L.length) return '';
    return `<section class="fin-card tp-go" aria-label="Get started"><h4>Get started<small>${n} of ${L.length} done</small><button type="button" class="ic x" data-tgohide aria-label="Hide this list" title="Hide">&times;</button></h4>`
      + L.map(([a, b, ok, act]) => `<button type="button" class="plain tp-gs${ok ? ' ok' : ''}" ${act}${ok ? ' disabled' : ''}><i aria-hidden="true">${ok ? '✓' : ''}</i><span><b>${a}</b>${ok ? '' : `<small>${b}</small>`}</span>${ok ? '' : '<svg class="arw" aria-hidden="true"><use href="#i-arw"/></svg>'}</button>`).join('') + '</section>';
  }

  // ---------- Quick add: "lunch 12pm Good Taste" ----------
  const qDay = t => (tab === 'days' && all ? (inTrip(t, today()) ? today() : t.start) : dayOf(t)); // where a plan without a day goes
  function qPrev(t) {
    const q = parsePlan(qText, t.start, t.end, T.today), day = q.day || qDay(t);
    if (!q.name) return `Goes on ${fmt(parse(day), { weekday: 'short', ...SHORT })}${t.end > t.start ? '. Also try “day 2”' : '. Also try “7pm”'} or ${money(350, t.cur)}.`;
    return [`${kindOf(q)[0]} ${q.name}`, dayTxt(t, day), q.time && timeSpan(q), q.place && '📍 ' + (q.to ? `${q.place} → ${q.to}` : q.place), q.cost && money(q.cost, t.cur)].filter(Boolean).join(' · ');
  }
  const quickHtml = t => `<form class="fin-card tp-q" data-qform autocomplete="off"><div><input class="f" id="tpQ" maxlength="200" placeholder="lunch 12pm Good Taste" aria-label="Add a plan" aria-describedby="tpQP" enterkeyhint="done" value="${esc(qText)}"><button class="btn" type="submit">Add</button></div><p class="tp-qp" id="tpQP" aria-live="polite">${esc(qPrev(t))}</p></form>`;
  async function quickAdd(t) {
    const text = qText, q = parsePlan(text, t.start, t.end, T.today), el = $('#tpQ');
    if (!q.name) { $('#tpQP').textContent = 'Type what the plan is, like “lunch 12pm Good Taste”.'; return el.focus(); }
    const day = q.day || qDay(t), p = { id: newId().replace(/-/g, '').slice(0, 20), name: q.name, kind: q.kind || 'act', day, time: q.time, dur: q.time ? q.dur : 0, place: q.place, to: q.to, url: '', cost: r2(q.cost), booked: false, note: '', by: me(), at: Date.now(), updated: Date.now() };
    qText = ''; el.value = ''; dsel = day;
    try {
      await ops.put(t.id, p); render();
      toast(`${p.name} added to Day ${dayNo(t, day)}${p.time ? ' · ' + fmtTime(p.time) : ''}`, { label: 'Add details', fn: () => { const x = tripById(t.id), y = x && plansOf(x.id).find(z => z.id === p.id); if (y) openPlan(x, y, null, true); } });
    } catch (err) { console.warn('[Bukas] plan', err); qText = text; render(); oops(); }
  }
  view.addEventListener('input', e => { if (e.target.id !== 'tpQ') return; qText = e.target.value; const t = current(); if (t) $('#tpQP').textContent = qPrev(t); });

  // ---------- Days ----------
  // withAll: a first tab that shows every day
  function tabsHtml(t, ps, withAll) {
    const on = dayOf(t); if (t.end === t.start) return '';
    return `<div class="tp-tabs" role="group" aria-label="Pick a day">${withAll ? `<button type="button" class="chip" data-tday="all" aria-pressed="${all}"><b>All</b><small>${many(ps.length, 'plan')}</small></button>` : ''}`
      + daysOf(t).map((d, i) => { const k = ymd(d), n = ps.filter(p => p.day === k).length; return `<button type="button" class="chip${k === today() ? ' now' : ''}" data-tday="${k}" aria-pressed="${!(withAll && all) && k === on}" aria-label="Day ${i + 1}, ${fmt(d, { weekday: 'long', ...SHORT })}, ${many(n, 'plan')}"><b>Day ${i + 1}</b><small>${k === today() ? 'Today' : fmt(d, { weekday: 'short', day: 'numeric' })}${n ? ` · ${n}` : ''}</small></button>`; }).join('') + '</div>';
  }
  const nowM = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); }, minsOf = p => +p.time.slice(0, 2) * 60 + +p.time.slice(3);
  const gone = p => p.day < today() || (p.day === today() && !!p.time && minsOf(p) + (+p.dur || 30) <= nowM());
  // What's on right now, and what's after it
  function nowNext(t) {
    const now = plansOf(t.id).filter(p => p.day === today() && inTrip(t, p.day) && p.time && minsOf(p) <= nowM() && !gone(p)).sort(byTime).pop() || null;
    const l = ahead(t, 99), next = l.find(p => p.day === l[0].day && p.time) || l[0] || null;
    return { now, next };
  }
  function inWhen(t, p) {
    if (p.day !== today()) return `${dayNo(t, p.day) ? `Day ${dayNo(t, p.day)}` : ''} · ${p.time ? fmtTime(p.time) : 'any time'}`;
    if (!p.time) return 'Today, any time';
    const m = minsOf(p) - nowM(); return m <= 0 ? 'now' : `in ${m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`} · ${fmtTime(p.time)}`;
  }
  const until = p => (+p.dur > 0 ? `until ${fmtTime(endTime(p.time, p.dur))}` : `started ${fmtTime(p.time)}`);
  // During the trip: today's page starts with what's on and what's next
  function todayHtml(t) {
    const { now, next } = nowNext(t), nx = next?.day === today() ? next : null;
    const big = (p, k, w) => `<div class="tw-next"><button type="button" class="plain td-next" data-pedit="${esc(p.id)}"><small>${k}</small><b>${kindOf(p)[0]} ${esc(p.name)}</b><span>${w}${p.place ? ' · ' + esc(p.place) : ''}</span></button>${mapA(p)}</div>`;
    return `<section class="fin-card td tp-now" aria-label="Today"><h4>Today<small>Day ${dayNo(t, today())} of ${daysOf(t).length}</small></h4>${now ? big(now, 'Happening now', until(now)) : ''}${nx ? big(nx, 'Next up', inWhen(t, nx)) : `<p class="tp-rest">${now ? 'Nothing else planned today.' : plansOf(t.id).some(p => p.day === today()) ? 'That\'s everything for today 🎉' : 'Nothing planned today. Enjoy the free day!'}${next ? ` Next: ${esc(next.name)}, ${inWhen(t, next)}.` : ''}</p>`}</section>`;
  }
  // One block per day; on its own, a day doesn't need the "DAY n" band down the side
  function listHtml(t, ps, ds) {
    const solo = ds.length === 1;
    return ds.map(d => {
      const k = ymd(d), i = dayNo(t, k), day = ps.filter(p => p.day === k).sort(byTime), cost = r2(day.reduce((a, p) => a + (+p.cost || 0), 0));
      const rows = day.map(p => {
        const kd = kindOf(p), place = [p.place, p.to].filter(Boolean).join(' → '), url = safeUrl(p.url || '');
        return `<li${k === today() && gone(p) ? ' class="past"' : ''}><button type="button" class="plain tp-row" data-pedit="${esc(p.id)}" style="--evc:${kd[2]}"><span class="tp-time">${p.time ? esc(timeSpan({ time: p.time, dur: p.dur })) : 'Any time'}</span>`
          + `<span class="tp-act"><b><span aria-hidden="true">${kd[0]}</span> ${esc(p.name)}</b><small>${[p.booked ? '✓ Booked' : '', +p.cost > 0 ? esc(money(+p.cost, t.cur)) : '', p.note ? esc(p.note) : ''].filter(Boolean).join(' · ')}</small></span>`
          + `<span class="tp-place">${place ? esc(place) : ''}</span></button>`
          + `<span class="tp-links">${place ? `<a class="ic tp-a" href="${esc(mapsUrl(p.place || p.to, p.place && p.to ? p.to : ''))}" target="_blank" rel="noopener" aria-label="Open ${esc(place)} in Google Maps" title="Google Maps">📍</a>` : ''}${url ? `<a class="ic tp-a" href="${esc(url)}" target="_blank" rel="noopener" aria-label="Open the link (${esc(hostOf(url))})" title="${esc(hostOf(url))}"><svg aria-hidden="true"><use href="#i-link"/></svg></a>` : ''}</span></li>`;
      }).join('');
      return `<section class="tp-day${k === today() ? ' now' : ''}${solo ? ' solo' : ''}" aria-label="Day ${i}">${solo ? '' : `<div class="tp-band" aria-hidden="true"><b>Day ${i}</b></div>`}<div class="tp-dbody">`
        + `<h4>${fmt(d, { weekday: 'long', ...SHORT })}${k === today() ? ' · Today' : ''}<small>${many(day.length, 'plan')}${cost ? ' · ' + money(cost, t.cur) : ''}</small></h4>`
        + (rows ? `<ul class="tp-rows">${rows}</ul>` : `<p class="fin-none">Nothing planned yet.${solo ? ' Type your first one in the box above.' : ''}</p>`)
        + `<button type="button" class="plain tp-dadd" data-padd="${k}"><svg aria-hidden="true"><use href="#i-plus"/></svg>${solo ? 'Add with more details' : `Add a plan to day ${i}`}</button></div></section>`;
    }).join('');
  }

  // ---------- The other full pages ----------
  function packHtml(t) {
    const pack = packOf(t), left = pack.filter(x => !x.done).length, sug = PACK.filter(s => !pack.some(x => x.t === s)).slice(0, 8);
    return `<section class="fin-card tp-pack"><h4>🎒 Packing list${pack.length ? `<small>${left ? `${pack.length - left} of ${pack.length} packed` : 'All packed 🎉'}</small>` : ''}</h4>`
      + `<form class="tp-pkf" data-pkform autocomplete="off"><input class="f" id="tpPkIn" maxlength="60" placeholder="Add something to pack" aria-label="Add something to pack"><button class="btn sm" type="submit">Add</button></form>`
      + (sug.length ? `<div class="chips sm tp-sug">${sug.map(s => `<button type="button" class="chip" data-pks="${esc(s)}">+ ${esc(s)}</button>`).join('')}</div>` : '')
      + (pack.length ? `<ul class="tp-checks">${pack.map(x => `<li><button type="button" class="plain tp-ck" role="checkbox" aria-checked="${!!x.done}" data-pk="${esc(x.id)}"><i aria-hidden="true">${x.done ? '✓' : ''}</i><span>${esc(x.t)}</span></button><button type="button" class="ic x" data-pkx="${esc(x.id)}" aria-label="Remove ${esc(x.t)}">&times;</button></li>`).join('')}</ul>` : '<p class="fin-none">Nothing on the list yet. Tap a suggestion or type your own.</p>') + '</section>';
  }
  const planLi = (t, p, v, more = '') => `<li><button type="button" class="plain tp-li" data-pedit="${esc(p.id)}"><span><b>${kindOf(p)[0]} ${esc(p.name)}</b><small>${esc(dayTxt(t, p.day))}${p.time ? ' · ' + fmtTime(p.time) : ''}${more ? ' · ' + more : ''}</small></span><span class="tp-v">${v}</span></button></li>`;
  const inOrder = ps => ps.slice().sort((a, b) => a.day.localeCompare(b.day) || byTime(a, b));
  function notesHtml(t, ps) {
    const b = inOrder(ps.filter(p => p.booked)), todo = inOrder(ps.filter(p => !p.booked && (p.kind === 'stay' || p.kind === 'travel')));
    return `<section class="fin-card tp-notes"><h4>📝 Notes<small id="tpNotesSt" aria-live="polite"></small></h4><textarea class="f" id="tpNotes" data-trip="${esc(t.id)}" maxlength="2000" rows="6" placeholder="Hotel address, booking codes, emergency contacts…" aria-label="Notes">${esc(t.notes || '')}</textarea></section>`
      + `<section class="fin-card"><h4>✓ Booked<small>${b.length || 'none yet'}</small></h4>${b.length ? `<ul class="fin-rows">${b.map(p => planLi(t, p, esc(p.note || ''))).join('')}</ul>` : '<p class="fin-none">Open a plan and turn on Booked to see it here.</p>'}</section>`
      + (todo.length ? `<section class="fin-card"><h4>Not booked yet<small>travel and stays</small></h4><ul class="fin-rows">${todo.map(p => planLi(t, p, '')).join('')}</ul></section>` : '');
  }
  function costs(t, ps) {
    const l = inOrder(ps.filter(p => +p.cost > 0)), total = r2(l.reduce((a, p) => a + +p.cost, 0)), by = {}, n = (t.members || []).length;
    for (const p of l) { const k = KINDS[p.kind] ? p.kind : 'act'; by[k] = r2((by[k] || 0) + +p.cost); }
    return { l, total, n: l.length, each: n > 1 && total ? money(Math.ceil(total / n * 100) / 100, t.cur) : '', kinds: Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ ic: KINDS[k][0], name: KINDS[k][1], amt: money(v, t.cur), pct: v / total * 100, col: KINDS[k][2] })) };
  }
  // ---------- Who owes whom (settle.js does the math) ----------
  const paidOf = t => (Array.isArray(t.paid) ? t.paid : []);
  const amt = (c, t) => money(c / 100, t.cur);
  const verb = (u, one, many) => (u === me() ? one : many); // "You owe", "Sam owes"
  function settled(t, ps) {
    const b = balances(ps, t.members || [me()], paidOf(t)), pays = settle(b.people), mine = b.people.get(me())?.net || 0;
    return { ...b, pays, mine, on: (t.members || []).length > 1 || pays.length > 0 || paidOf(t).length > 0, any: ps.some(p => +p.cost > 0 && p.payer) };
  }
  const owes = (t, s) => (s.mine < 0 ? `You owe ${amt(-s.mine, t)}` : s.mine > 0 ? `You get back ${amt(s.mine, t)}` : '');
  function oweHtml(t, ps) {
    const s = settled(t, ps); if (!s.on) return '';
    const openSum = money(r2(s.open.reduce((a, p) => a + +p.cost, 0)), t.cur), hist = paidOf(t);
    const todo = s.open.length ? `<p class="gr-note">${s.any ? '' : 'Open a plan below and pick who paid, and this works out who owes whom. '}${openSum} in ${many(s.open.length, 'cost')} ${s.open.length === 1 ? 'has' : 'have'} no payer yet.</p>` : '';
    return `<section class="fin-card" id="tpOwe"><h4>Who owes whom</h4>${s.any || hist.length ? `<p class="so-me">${s.mine ? `<b>${owes(t, s)}</b>` : s.pays.length ? 'You\'re settled' : 'Everyone is settled 🎉'}</p>` : ''}`
      + (s.pays.length ? `<ul class="so-list">${s.pays.map(x => `<li${x.f === me() || x.t === me() ? ' class="me"' : ''}>${avS(who(x.f), 'mini')}<span>${esc(nm(x.f))} ${verb(x.f, 'give', 'gives')} ${esc(x.t === me() ? 'you' : nm(x.t))} <b>${money(x.a, t.cur)}</b></span><button type="button" class="btn sm" data-tpaid="${esc(`${x.f}|${x.t}|${x.a}`)}" aria-label="Mark as paid: ${esc(nm(x.f))} to ${esc(x.t === me() ? 'you' : nm(x.t))}, ${money(x.a, t.cur)}">Mark paid</button></li>`).join('')}</ul>` : '')
      + todo + '</section>'
      + (s.any ? `<section class="fin-card"><h4>Each person</h4><ul class="fin-rows">${[...s.people].sort((a, b) => b[1].paid - a[1].paid || nm(a[0]).localeCompare(nm(b[0]))).map(([u, x]) => `<li class="so-p">${avS(who(u), 'mini')}<span><b>${esc(nm(u))}</b><small>Share: ${amt(x.share, t)}</small></span><span class="tp-v"><b>${amt(x.paid, t)}</b><small>paid</small></span></li>`).join('')}</ul></section>` : '')
      + (hist.length ? `<section class="fin-card"><h4>Paid back<small>${hist.length}</small></h4><ul class="fin-rows">${hist.slice().reverse().map(x => `<li><span><b>${esc(nm(x.f))} → ${esc(x.t === me() ? 'you' : nm(x.t))}</b><small>${fmt(new Date(x.at || 0), SHORT)}</small></span><span class="fin-amt">${money(+x.a || 0, t.cur)}</span><button type="button" class="ic x" data-tpaidx="${esc(x.id)}" aria-label="Remove this payment">&times;</button></li>`).join('')}</ul></section>` : '');
  }
  // Add or take out one payment; Undo does the opposite to the list as it is by then, so nobody else's payment gets lost
  async function setPaid(t, x, add, undoing) {
    const now = tripById(t.id), list = now && paidOf(now).filter(y => y.id !== x.id); if (!now) return;
    // Two taps, or two people marking the same one: only the first counts
    if (add && !undoing && !settled(now, plansOf(t.id)).pays.some(y => y.f === x.f && y.t === x.t && Math.round(y.a * 100) === Math.round(x.a * 100))) { render(); return toast('That changed just now. Check the amounts again.'); }
    if (add && list.length >= 200) return toast('That\'s the most payments a trip can keep.');
    try { await ops.patch(t.id, { paid: add ? [...list, x] : list }); } catch (err) { console.warn('[Bukas] settle', err); return oops(); }
    if (undoing) return;
    toast(add ? `${money(x.a, t.cur)} marked as paid` : 'Payment removed', { label: 'Undo', fn: () => setPaid(t, x, !add, true) });
  }
  function costHtml(t, ps) {
    const c = costs(t, ps);
    if (!c.n) return '<div class="fin-card fin-empty"><p class="fin-big" aria-hidden="true">💸</p><h3>No costs yet</h3><p>Add a price when you type a plan, like “bus 6am ₱650”, or add one here.</p><div class="fin-acts"><button type="button" class="btn" data-tcost>＋ Add a cost</button></div></div>' + (paidOf(t).length ? oweHtml(t, ps) : '');
    return `<section class="fin-card fw-sum"><span class="fw-big">${money(c.total, t.cur)}</span><p>${c.each ? `${c.each} each if ${t.members.length} people split it evenly` : 'for the whole trip so far'}</p></section>`
      + oweHtml(t, ps)
      + `<section class="fin-card"><h4>By kind</h4><div class="tp-kn">${c.kinds.map(k => `<div><span><b>${k.ic} ${k.name}</b><b class="tp-v">${k.amt}</b></span><span class="fin-bar" aria-hidden="true"><i style="width:${k.pct.toFixed(1)}%"></i></span></div>`).join('')}</div></section>`
      + `<section class="fin-card"><h4>By plan<small>${c.n}</small></h4><ul class="fin-rows">${c.l.map(p => planLi(t, p, money(+p.cost, t.cur), (t.members || []).length > 1 || p.payer ? (p.payer ? `Paid by ${esc(nm(p.payer) === 'You' ? 'you' : nm(p.payer))}` : 'Who paid?') : '')).join('')}</ul><button type="button" class="lv-addb" data-tcost>＋ Add a cost</button></section>`;
  }
  function whoHtml(t) {
    const own = t.owner === me(), mem = t.members || [me()], inv = t.invited || [];
    return `<section class="fin-card"><h4>${mem.length > 1 ? `👥 Going · ${mem.length}` : '🙋 Just you'}</h4><ul class="fin-rows">`
      + mem.slice().sort((x, y) => (y === t.owner) - (x === t.owner) || nm(x).localeCompare(nm(y))).map(m => `<li>${avS(who(m), 'mini')}<span><b>${esc(nm(m))}</b><small>${m === t.owner ? 'Made the trip' : 'Can add and change plans'}</small></span>${m === t.owner ? '<span class="fin-role r-owner">Owner</span>' : ''}`
        + (own && m !== me() ? `<button type="button" class="ic x" data-tkick="${esc(m)}" aria-label="Remove ${esc(nm(m))} from the trip" title="Remove from trip">&times;</button>` : '') + '</li>').join('')
      + (own ? inv.map(m => `<li>${avS(who(m), 'mini')}<span><b>${esc(nm(m))}</b><small>Invited · waiting for them</small></span></li>`).join('') : '') + '</ul>'
      + (local() ? '<p class="fin-none">Turn on sync to plan this trip with friends.</p>' : own ? '<button type="button" class="btn sm wide" data-tinv>Invite friends or circles</button>' : '') + '</section>';
  }
  function setHtml(t, ps) {
    const row = (k, v, ph) => `<div class="tp-ln"><dt>${k}</dt><dd>${v ? esc(v) : `<span class="tp-ph">${ph}</span>`}</dd></div>`, cal = !hiddenCal().has(t.id);
    return `<section class="fin-card"><dl class="tp-lines">${row('Name', t.name)}${row('Dates', span(t))}${row('Destination', t.dest, 'Add it in Edit trip')}${row('Arrival', t.arrive, 'Flight, bus or time you arrive')}${row('Plans', `${ps.length} · ${ps.filter(p => p.booked).length} booked`)}</dl></section>`
      + `<section class="fin-card fin-bset"><button type="button" class="w-row tog" role="switch" data-tcal aria-checked="${cal}"><span class="w-t"><b>Show on calendar</b><small>The trip and its plans show on your Calendar and on the Tasks time grid</small></span><i aria-hidden="true"></i></button>`
      + `<div class="fin-acts"><button type="button" class="btn sm" data-tedit><svg aria-hidden="true"><use href="#i-pen"/></svg>Edit trip</button><button type="button" class="btn sm danger" data-tleave>${t.owner === me() ? 'Delete trip' : 'Leave trip'}</button></div></section>`;
  }

  // Plans whose day is outside the trip (its dates changed): offer to bring them back in
  function strayHtml(t, ps) {
    const out = ps.filter(p => !inTrip(t, p.day));
    if (!out.length) return '';
    return `<div class="fin-inv tp-stray"><span class="fin-inv-t"><span><b>${out.length} plan${out.length === 1 ? ' is' : 's are'} outside the trip's dates</b></span><small>${out.slice(0, 3).map(p => esc(p.name)).join(', ')}${out.length > 3 ? '…' : ''}</small></span>`
      + '<span class="fin-inv-b"><button type="button" class="btn sm" data-tstray>Move into the trip</button></span></div>';
  }

  // ---------- What the widgets show (triphome.js) ----------
  const seen = (t, p, long) => ({ id: p.id, ic: kindOf(p)[0], name: p.name, place: p.place || p.to || '', past: p.day === today() && gone(p), time: long ? `Day ${dayNo(t, p.day)} · ${p.time ? fmtTime(p.time) : 'any time'}` : p.time ? fmtTime(p.time) : 'Any time' });
  const C = f => (...a) => f(current(), ...a);
  const home = initTripHome(api, {
    render: () => render(),
    next: C(t => { const { now, next } = nowNext(t), p = now || next; return p && { ...seen(t, p), now: !!now, when: now ? until(now) : inWhen(t, p), map: mapA(p) }; }),
    ahead: C((t, n) => ahead(t, n).map(p => seen(t, p, true))),
    over: C(over), total: C(t => plansOf(t.id).filter(p => inTrip(t, p.day)).length), days: C(t => daysOf(t).length),
    day: C(t => { const k = dayOf(t); return { n: dayNo(t, k), label: fmt(parse(k), { weekday: 'short', ...SHORT }), plans: plansOf(t.id).filter(p => p.day === k).sort(byTime).map(p => seen(t, p)) }; }),
    tabs: C(t => tabsHtml(t, plansOf(t.id), false)),
    count: C(t => { const a = diff(parse(t.start), T.today), n = daysOf(t).length; return over(t) ? { n: '✓', sub: `Ended ${fmt(parse(t.end), SHORT)}` } : a > 0 ? { n: a, u: a === 1 ? 'day to go' : 'days to go', sub: `Starts ${fmt(parse(t.start), { weekday: 'short', ...SHORT })}` } : { n: `Day ${1 - a}`, sub: n > 1 ? `of ${n} days` : 'Today is the day' }; }),
    cost: C(t => { const c = costs(t, plansOf(t.id)), s = settled(t, plansOf(t.id)); return { ...c, owe: s.on ? owes(t, s) || (s.any && !s.open.length && !s.pays.length ? 'Everyone is settled' : '') : '', total: money(c.total, t.cur) }; }),
    pack: C(t => packOf(t)), notes: C(t => (t.notes || '').trim()), booked: C(t => inOrder(plansOf(t.id).filter(p => p.booked)).map(p => seen(t, p, true))),
    who: C(t => (t.members || [me()]).map(m => ({ name: nm(m), av: avS(who(m), 'mini'), me: m === me(), owner: m === t.owner }))),
    invited: C(t => (t.invited || []).length), canInvite: C(t => t.owner === me() && !local()),
  }, main);

  function render() {
    if (view.hidden) return;
    const t = ready() ? current() : null;
    if (t && fresh) { fresh = false; if (inTrip(t, today())) { tab = 'days'; dsel = today(); } } // on the trip: straight to today
    // keep what you're typing and where you are (the page redraws when a trip member changes something)
    const a = document.activeElement, inside = a && view.contains(a), fid = inside && a.id ? a.id : '', fv = fid ? a.value : null, s0 = a?.selectionStart, s1 = a?.selectionEnd;
    const back = inside && !fid && ['tday', 'pk', 'pedit', 'tpage', 'padd', 'tview', 'tsel'].map(k => a.dataset[k] && `[data-${k}="${CSS.escape(a.dataset[k])}"]`).find(Boolean), slide = $('#tpMain > .tp-tabs')?.scrollLeft;
    const head = t && tab ? pageHead(t) : headHtml(t); if (head !== topWas || !top.firstChild) top.innerHTML = topWas = head;
    const days = !!t && tab === 'days', grid = days && mode === 'grid';
    gwrap.hidden = !grid; list.hidden = !days || grid; low.innerHTML = '';
    if (!t) { home.left(); main.innerHTML = !ready() ? '<p class="fin-load" role="status">Loading your trips…</p>' : trips().length ? tripsHtml() : emptyHtml(); if (back && !a.isConnected) $(back, view)?.focus({ preventScroll: true }); return; }
    const ps = plansOf(t.id);
    if (!tab) home.render(titleHtml(t) + strayHtml(t, ps) + (over(t) ? '' : quickHtml(t)) + goHtml(t, ps));
    else {
      home.left();
      main.innerHTML = days ? tabsHtml(t, ps, true) + (!all && dayOf(t) === today() ? todayHtml(t) : '') + strayHtml(t, ps) + quickHtml(t)
        : tab === 'pack' ? packHtml(t) : tab === 'notes' ? notesHtml(t, ps) : tab === 'cost' ? costHtml(t, ps) : tab === 'who' ? whoHtml(t) : setHtml(t, ps);
      const ds = all ? daysOf(t) : [parse(dayOf(t))];
      if (grid) { drawGrid(t, ps, ds); low.innerHTML = '<p class="hint tp-tip">Hold a plan, then drag it, or drag its top or bottom edge to change the time. Tap an empty spot to add a plan there.</p>'; } else if (days) list.innerHTML = listHtml(t, ps, ds);
      const tabs = $('#tpMain > .tp-tabs'), on = tabs && $('[aria-pressed=true]', tabs);
      if (on) { tabs.scrollLeft = slide || 0; const l = on.offsetLeft - tabs.offsetLeft; if (l < tabs.scrollLeft || l + on.offsetWidth > tabs.scrollLeft + tabs.clientWidth) tabs.scrollLeft = l - 40; }
    }
    if (!inside || a.isConnected) return;
    const n = back ? $(back, view) : fid && document.getElementById(fid); if (!n) return;
    if (fid && fv != null && 'value' in n && n.tagName !== 'BUTTON') n.value = fid === 'tpQ' ? qText : fv;
    n.focus({ preventScroll: true }); if (fid) try { n.setSelectionRange(s0, s1); } catch {}
  }
  let gDay = ''; // the first day on the time grid
  function drawGrid(t, ps, ds) {
    if (api.drag?.active()) return; // a plan is being dragged: redraw when it's dropped
    gDay = ymd(ds[0]);
    const shown = ps.filter(p => inTrip(t, p.day) && p.day >= gDay && p.day <= ymd(ds[ds.length - 1])), timed = shown.filter(p => p.time).map(minsOf);
    api.renderGrid(shown.map(p => ({ ...item(t, p), d: parse(p.day) })), ds[0], ds[ds.length - 1], pg, {
      head: d => `<span class="${ymd(d) === today() ? 'now' : ''}"><i class="tp-dn">Day ${dayNo(t, ymd(d))}</i>${DOW[d.getDay()]}<b>${d.getDate()}</b></span>`,
      scroll: timed.length ? Math.min(...timed) - 30 : 7 * 60,
    });
  }
  // Move between the widgets and the full pages
  function go(page) {
    saveNotes(true); if (!tab) homeY = scrollY;
    tab = page; all = false; qText = ''; gwrap.dataset.scrolled = ''; render(); scrollTo(0, page ? 0 : homeY);
  }
  function openDay(t, day) { pick(t.id); if (S.sec !== 'plans') api.setSec('plans'); fresh = false; tab = 'days'; dsel = day; render(); }
  view.addEventListener('keydown', e => { if (e.key !== 'Escape' || $('dialog[open]')) return; if (home.editing) home.stop(); else if (tab) go(''); else if (open) toAll(); });
  setInterval(() => { if (!view.hidden && !document.hidden && !$('dialog[open]') && (open ? [current()] : trips()).some(t => t && inTrip(t, today()))) render(); }, 60000); // "in 40 min" stays right

  // ---------- Trip window ----------
  const tdlg = $('#tpTripDlg');
  // "More details" in the trip and plan windows
  const fold = (b, open) => { b.setAttribute('aria-expanded', String(open)); $('#' + b.getAttribute('aria-controls')).hidden = !open; };
  for (const s of ['#tpTMoreT', '#tpPMoreT']) $(s).onclick = e => { const b = e.currentTarget; fold(b, b.getAttribute('aria-expanded') !== 'true'); };
  let TE = null, TS = null; // the trip being changed; a place from the Love page waiting for its new trip
  function openTrip(t, seed) {
    TE = t || null; TS = seed || null;
    $('#tpTripT').textContent = t ? 'Edit trip' : 'New trip';
    $('#tpTOk').textContent = t ? 'Save' : 'Create trip';
    $('#tpTName').value = t?.name || ''; $('#tpTDest').value = t?.dest || ''; $('#tpTArr').value = t?.arrive || '';
    $('#tpTStart').value = t?.start || ymd(addD(T.today, 7)); $('#tpTEnd').value = t?.end || ymd(addD(T.today, 9));
    if (TS) { $('#tpTName').value = TS.place.slice(0, 60); $('#tpTDest').value = TS.place.slice(0, 80); $('#tpTStart').value = $('#tpTEnd').value = TS.day >= today() ? TS.day : ymd(addD(T.today, 7)); }
    fold($('#tpTMoreT'), !!(t || TS)); $('#tpTErr').textContent = ''; prevTrip();
    show(tdlg); if (!t) setTimeout(() => $('#tpTName').focus(), 60);
  }
  function readTrip() {
    const name = $('#tpTName').value.trim(), dest = $('#tpTDest').value.trim(), arrive = $('#tpTArr').value.trim(), start = $('#tpTStart').value, end = $('#tpTEnd').value;
    let err = '';
    if (!name) err = 'Give the trip a name.';
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) err = 'Pick the first day of the trip.';
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) err = 'Pick the last day of the trip.';
    else if (end < start) err = 'The last day has to be on or after the first day.';
    else if (diff(parse(end), parse(start)) >= MAXD) err = `A trip can be up to ${MAXD} days. Split a longer one into two trips.`;
    return { name, dest, arrive, start, end, err };
  }
  function prevTrip() {
    const v = readTrip();
    if (v.err && !/^(Give)/.test(v.err)) { $('#tpTPrev').textContent = v.err; return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.start) || !/^\d{4}-\d{2}-\d{2}$/.test(v.end)) { $('#tpTPrev').textContent = ''; return; }
    const n = diff(parse(v.end), parse(v.start)) + 1;
    $('#tpTPrev').innerHTML = `<b>${n} day${n === 1 ? '' : 's'}</b>: Day 1 is ${esc(fmt(parse(v.start), { weekday: 'long', ...SHORT }))}${n > 1 ? `, Day ${n} is ${esc(fmt(parse(v.end), { weekday: 'long', ...SHORT }))}` : ''}.`
      + (TE && v.start !== TE.start ? ' Plans keep their day number and move with the dates.' : '');
  }
  ['#tpTStart', '#tpTEnd', '#tpTName'].forEach(s => $(s).addEventListener('input', () => { $('#tpTErr').textContent = ''; prevTrip(); }));
  $('#tpTripForm').addEventListener('submit', e => {
    e.preventDefault();
    const v = readTrip();
    if (v.err) { $('#tpTErr').textContent = v.err; return; }
    busy($('#tpTOk'), async () => {
      try {
        const fields = { name: v.name.slice(0, 60), dest: v.dest.slice(0, 80), arrive: v.arrive.slice(0, 120), start: v.start, end: v.end };
        if (TE) {
          // Plans keep their day number when the trip moves; ones past a shorter end move to the last day (after asking)
          const shift = diff(parse(v.start), parse(TE.start)), ps = plansOf(TE.id);
          const moved = ps.map(p => ({ p, day: ymd(addD(parse(p.day), shift)) }));
          const past = moved.filter(x => x.day > v.end && inTrip(TE, x.p.day));
          if (past.length && !(await ask(`${past.length} plan${past.length === 1 ? ' is' : 's are'} on days past the new last day. Move ${past.length === 1 ? 'it' : 'them'} to Day ${diff(parse(v.end), parse(v.start)) + 1}?`, { ok: 'Move and save', title: 'Shorter trip' }))) return;
          await ops.patch(TE.id, fields);
          for (const x of moved) {
            const day = x.day > v.end && inTrip(TE, x.p.day) ? v.end : x.day;
            if (day !== x.p.day) await ops.put(TE.id, { ...x.p, day, updated: Date.now() });
          }
          toast('Trip saved');
        } else {
          const id = newId().replace(/-/g, '').slice(0, 20);
          const nt = { id, ...fields, notes: '', pack: [], cur: fin()?.cur() || 'PHP' }, seed = TS;
          await ops.create(nt);
          pick(id);
          if (seed) { close(tdlg); api.render(); return openPlan(nt, null, seed); }
          toast(`${v.name} is ready 🧳`, S.sec === 'plans' ? null : { label: 'Open', fn: () => { pick(id); api.setSec('plans'); } }); if (S.sec === 'plans') scrollTo(0, 0);
        }
        close(tdlg); api.render();
      } catch (err) { console.warn('[Bukas] trip', err); $('#tpTErr').textContent = "Couldn't save. Check your connection."; }
    });
  });

  // ---------- Plan window ----------
  const pdlg = $('#tpPlanDlg');
  let PE = null, PT = null, PS = null, pKind = 'act', kAuto = false, pFin = false, pBook = false, pPay = '', pFor = new Set(), pWas = []; // kAuto: the kind follows the name until you pick one
  const setStart = api.picker($('#tpPTime'), 'time'), setEnd = api.picker($('#tpPEnd'), 'time');
  const HM = /^\d{2}:\d{2}$/;
  function drawKinds() {
    $('#tpKinds').innerHTML = Object.entries(KINDS).map(([k, [i, n]]) => `<button type="button" class="chip" data-kind="${k}" aria-pressed="${k === pKind}"><span aria-hidden="true">${i}</span> ${n}</button>`).join('');
    $('#tpPToW').hidden = pKind !== 'travel';
    $('#tpPPlaceL').textContent = pKind === 'travel' ? 'From' : 'Place';
    $('#tpPPlace').placeholder = pKind === 'travel' ? 'e.g. NAIA Terminal 3' : pKind === 'stay' ? 'e.g. the hotel or Airbnb' : 'e.g. Burnham Park';
  }
  const sw = (el, v) => el.setAttribute('aria-checked', String(v));
  function syncFin() {
    const f = fin(), c = +$('#tpPCost').value > 0, same = !!f && (PT?.cur || f.cur()) === f.cur();
    $('#tpFinSw').hidden = !c || !same; sw($('#tpFinSw'), pFin);
    $('#tpFinSw small').textContent = `Adds it to your budget as ${kindOf({ kind: pKind })[3]} on the plan's day. Only you see it.`;
  }
  function syncEnd() {
    const on = HM.test($('#tpPTime').value);
    $('#tpPEnd').disabled = !on; if (!on && $('#tpPEnd').value) setEnd('');
    $('#tpPEnd').parentElement.title = on ? '' : 'Set a start time first';
  }
  function mapsHint() {
    const pl = $('#tpPPlace').value.trim(), to = pKind === 'travel' ? $('#tpPTo').value.trim() : '';
    const h = $('#tpMaps');
    h.hidden = !pl && !to;
    if (!h.hidden) { h.href = mapsUrl(pl || to, pl && to ? to : ''); h.textContent = pl && to ? '📍 Directions in Google Maps' : '📍 Find it in Google Maps'; }
  }
  // t: the trip; p: a plan to change (null: a new one); at: { day, time } for a new plan
  function openPlan(t, p, at, more) { // more: open with every field showing
    PT = t; PE = p || null; PS = !p && at?.place ? at : null; // PS: a place from the Love page, filled in below
    const ds = daysOf(t);
    $('#tpPlanT').textContent = p ? 'Edit plan' : 'New plan';
    $('#tpPSub').textContent = t.name;
    $('#tpPOk').textContent = p ? 'Save' : 'Add plan';
    $('#tpPName').value = p?.name || PS?.name || '';
    pKind = p?.kind || PS?.kind || 'act'; kAuto = !p && !PS; drawKinds();
    const day = p?.day && inTrip(t, p.day) ? p.day : at?.day && inTrip(t, at.day) ? at.day : inTrip(t, today()) ? today() : t.start;
    $('#tpPDay').innerHTML = ds.map((d, i) => `<option value="${ymd(d)}">Day ${i + 1} · ${esc(fmt(d, { weekday: 'short', ...SHORT }))}</option>`).join('');
    $('#tpPDay').value = day;
    const tm = p ? p.time || '' : at?.time || '';
    setStart(tm); setEnd(tm && (p ? +p.dur > 0 : true) ? endTime(tm, p ? p.dur : 60) : ''); syncEnd();
    $('#tpPPlace').value = (p || PS)?.place || ''; $('#tpPTo').value = p?.to || ''; $('#tpPUrl').value = (p || PS)?.url || '';
    $('#tpPCost').value = +p?.cost > 0 ? p.cost : ''; $('#tpCur').textContent = sym(t.cur || fin()?.cur());
    $('#tpPNote').value = (p || PS)?.note || '';
    pPay = p?.payer || ''; pWas = p?.split || []; pFor = new Set(p?.all ? [] : pWas); drawPay();
    pBook = !!p?.booked; sw($('#tpBookSw'), pBook);
    pFin = p ? logged(p.id) : false; syncFin(); mapsHint();
    $('#tpPDel').hidden = !p; $('#tpPErr').textContent = ''; fold($('#tpPMoreT'), !!more || !!p || !!PS);
    show(pdlg); if (!p) setTimeout(() => $('#tpPName').focus(), 60);
  }
  // Who paid, and who it's for (nobody picked: everyone on the trip)
  const payers = () => { const t = PT && tripById(PT.id); return [...new Set([...(t?.members || []), pPay, ...pWas].filter(Boolean))]; }; // someone who left stays on the costs they're part of
  function drawPay() {
    const l = payers(), cost = r2(+$('#tpPCost').value || 0), all = !pFor.size || pFor.size === l.length, chip = (u, on) => `<button type="button" class="chip pchip" data-u="${esc(u)}" aria-pressed="${on}">${avS(who(u), 'mini')}${esc(nm(u))}</button>`;
    $('#tpPayW').hidden = l.length < 2 || !(cost > 0); if ($('#tpPayW').hidden) return;
    const f = document.activeElement?.closest?.('#tpPay,#tpFor') && [document.activeElement.parentElement.id, document.activeElement.dataset.u];
    $('#tpPay').innerHTML = l.map(u => chip(u, u === pPay)).join('');
    $('#tpFor').innerHTML = l.map(u => chip(u, all || pFor.has(u))).join('');
    $('#tpFor').hidden = $('#tpForL').hidden = !pPay;
    const n = all ? l.length : pFor.size, cur = PT && tripById(PT.id)?.cur;
    $('#tpPayH').textContent = !pPay ? 'Pick who paid to see who owes whom in Costs.' : `${money(Math.ceil(cost / n * 100 - 1e-6) / 100, cur)} each for ${n} ${n === 1 ? 'person' : 'people'}`;
    if (f) $(`#${f[0]} [data-u="${CSS.escape(f[1])}"]`)?.focus({ preventScroll: true });
  }
  $('#tpPay').addEventListener('click', e => { const b = e.target.closest('[data-u]'); if (b) { pPay = pPay === b.dataset.u ? '' : b.dataset.u; drawPay(); } });
  $('#tpFor').addEventListener('click', e => {
    const b = e.target.closest('[data-u]'); if (!b) return;
    const l = payers(), on = new Set(pFor.size ? pFor : l), u = b.dataset.u;
    if (on.has(u)) { if (on.size < 2) return toast('A cost has to be for someone.'); on.delete(u); } else on.add(u);
    pFor = on.size === l.length ? new Set() : on; drawPay();
  });
  $('#tpKinds').addEventListener('click', e => { const b = e.target.closest('[data-kind]'); if (b) { kAuto = false; pKind = b.dataset.kind; drawKinds(); syncFin(); mapsHint(); } });
  $('#tpPName').addEventListener('input', () => { const k = kAuto && (guessKind($('#tpPName').value) || 'act'); if (k && k !== pKind) { pKind = k; drawKinds(); syncFin(); mapsHint(); } });
  $('#tpPTime').addEventListener('input', syncEnd); $('#tpPTime').addEventListener('change', syncEnd);
  ['#tpPPlace', '#tpPTo'].forEach(s => $(s).addEventListener('input', mapsHint));
  $('#tpPCost').addEventListener('input', () => { syncFin(); drawPay(); });
  $('#tpFinSw').onclick = () => { pFin = !pFin; sw($('#tpFinSw'), pFin); };
  $('#tpBookSw').onclick = () => { pBook = !pBook; sw($('#tpBookSw'), pBook); };
  $('#tpPlanForm').addEventListener('submit', e => {
    e.preventDefault();
    const t = PT && tripById(PT.id); if (!t) return close(pdlg);
    const name = $('#tpPName').value.trim(), day = $('#tpPDay').value, tm = HM.test($('#tpPTime').value) ? $('#tpPTime').value : '', en = tm && HM.test($('#tpPEnd').value) ? $('#tpPEnd').value : '';
    let url = $('#tpPUrl').value.trim(); if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
    const cost = r2(+$('#tpPCost').value || 0);
    let err = '';
    if (!name) err = 'Say what the plan is, like "Lunch at Café by the Ruins".';
    else if (!inTrip(t, day)) err = 'Pick one of the trip\'s days.';
    else if (en && en === tm) err = 'The end time must be different from the start time.';
    else if (url && !safeUrl(url)) err = 'That link doesn\'t look right. It should start with https://';
    else if (cost < 0 || cost > 1e9) err = 'Enter a cost of 0 or more.';
    if (err) { if (/link|cost/.test(err)) fold($('#tpPMoreT'), true); $('#tpPErr').textContent = err; return; }
    busy($('#tpPOk'), async () => {
      try {
        const p = { ...(PE || {}), id: PE?.id || newId().replace(/-/g, '').slice(0, 20), name: name.slice(0, 80), kind: pKind, day, time: tm, dur: en ? durFrom(tm, en) % 1440 : 0,
          place: $('#tpPPlace').value.trim().slice(0, 120), to: pKind === 'travel' ? $('#tpPTo').value.trim().slice(0, 120) : '', url: url ? safeUrl(url).slice(0, 500) : '',
          cost, payer: cost ? pPay : '', split: cost && pPay ? (pFor.size ? [...pFor] : payers()) : [], all: !!(cost && pPay && !pFor.size), booked: pBook, note: $('#tpPNote').value.trim().slice(0, 500), by: PE?.by || me(), at: PE?.at || Date.now(), updated: Date.now() };
        delete p.trip;
        await ops.put(t.id, p);
        await syncMoney(t, p, pFin && !$('#tpFinSw').hidden);
        close(pdlg); if (S.sec === 'plans' && !all && p.day !== dsel) { dsel = p.day; render(); }
        if (PS) { PS.done(`${t.id}/${p.id}`); return toast(`Added to ${t.name}, Day ${dayNo(t, day)} 🧳`, { label: 'See it', fn: () => seePlan(`${t.id}/${p.id}`, false) }); }
        toast(PE ? 'Plan saved' : `Added to Day ${dayNo(t, day)}${tm ? ' · ' + fmtTime(tm) : ''}`);
      } catch (err2) { console.warn('[Bukas] plan', err2); $('#tpPErr').textContent = "Couldn't save. Check your connection."; }
    });
  });
  $('#tpPDel').onclick = async () => {
    const t = PT && tripById(PT.id), p = PE; if (!t || !p) return;
    close(pdlg);
    const had = logged(p.id), m = had ? fin().all().find(x => x.id === MID(p.id)) : null;
    try {
      await ops.rm(t.id, p.id); if (had) await fin().del(MID(p.id)).catch(() => {});
      toast(`“${p.name}” deleted`, { label: 'Undo', fn: async () => { try { await ops.put(t.id, p); if (m) await fin().put(m); toast('Put back'); } catch { oops(); } } });
    } catch (err) { console.warn('[Bukas] plan', err); oops(); }
  };

  // ---------- From the Love page (To go!) ----------
  const byRef = ref => { const [tid, pid] = String(ref || '').split('/'), t = tid && tripById(tid), p = t && pid && plansOf(tid).find(x => x.id === pid); return p ? { t, p } : null; };
  function seePlan(ref, edit = true) {
    const r = byRef(ref); if (!r) return;
    openDay(r.t, r.p.day); if (edit) openPlan(r.t, r.p);
  }
  let TO = null;
  // seed: { name, place, kind, day, url, note }; fid: the partner; done(ref) once it's in a trip
  function addFrom(seed, fid, done) {
    TO = { ...seed, done };
    const fits = t => !!seed.day && inTrip(t, seed.day), l = sorted().filter(t => t.end >= today()).sort((a, b) => fits(b) - fits(a)), who2 = fname(fid);
    $('#tpToSub').textContent = seed.place + (seed.day ? ` · ${fmt(parse(seed.day), { weekday: 'short', ...SHORT })}` : '');
    $('#tpToList').innerHTML = (l.length ? '<p class="lbl">Pick a trip</p>' : '') + l.map(t => `<button type="button" class="lv-ctr" data-to="${esc(t.id)}"><span aria-hidden="true">🧳</span><b>${esc(t.name)}</b><small>${esc(span(t))} · ${(t.members || []).includes(fid) ? `with ${esc(who2)}` : `${esc(who2)} isn't on it`}${fits(t) ? ' · your day fits' : ''}</small></button>`).join('')
      + `<button type="button" class="lv-ctr" data-to=""><span aria-hidden="true">＋</span><b>New trip</b><small>Can be one day. Invite ${esc(who2)} to it from Plans.</small></button>`;
    show($('#tpToDlg'));
  }
  $('#tpToList').addEventListener('click', e => {
    const b = e.target.closest('[data-to]'); if (!b || !TO) return;
    const t = b.dataset.to && tripById(b.dataset.to); if (b.dataset.to && !t) return close($('#tpToDlg'));
    close($('#tpToDlg')); if (t) openPlan(t, null, TO); else openTrip(null, TO);
  });

  // ---------- Invite friends ----------
  const idlg = $('#tpInvDlg');
  let TI = null;
  function drawInv() {
    const t = tripById(TI); if (!t) return close(idlg);
    $('#tpInvSub').textContent = t.name;
    const fr = [...(social.s?.friends || [])].filter(([fid, x]) => x.status === 'friends' && !(t.members || []).includes(fid)).sort((a, b) => fname(a[0]).localeCompare(fname(b[0])));
    $('#tpInvCir').innerHTML = api.cirRow(fr.map(x => x[0]), m => (t.invited || []).includes(m));
    $('#tpInv').innerHTML = fr.length ? fr.map(([fid]) => {
      const on = (t.invited || []).includes(fid);
      return `<li>${avS(who(fid), 'mini')}<span><b>${esc(fname(fid))}</b><small>${on ? 'Invited · waiting for them' : ''}</small></span><button type="button" class="btn sm${on ? '' : ' ok'}" data-tinvf="${esc(fid)}" data-on="${on ? 0 : 1}">${on ? 'Cancel' : 'Invite'}</button></li>`;
    }).join('') : '<li class="fin-none">All your friends are on it already, or add friends first.</li>';
  }
  $('#tpInv').addEventListener('click', e => {
    const b = e.target.closest('[data-tinvf]'), t = tripById(TI); if (!b || !t) return;
    busy(b, async () => {
      try { await social.inviteTrip(t.id, b.dataset.tinvf, b.dataset.on === '1'); toast(b.dataset.on === '1' ? `Invited ${fname(b.dataset.tinvf)}` : 'Invite taken back'); }
      catch (err) { console.warn('[Bukas] trip invite', err); oops(); }
    });
  });

  $('#tpInvCir').addEventListener('click', e => {
    const b = e.target.closest('[data-icir]'), t = tripById(TI); if (!b || !t) return;
    const pool = [...(social.s?.friends || [])].filter(([fid, x]) => x.status === 'friends' && !(t.members || []).includes(fid)).map(x => x[0]);
    const inv = new Set(t.invited || []), ms = api.cirPool(b.dataset.icir, pool), off = ms.every(m => inv.has(m)), todo = ms.filter(m => inv.has(m) === off);
    busy(b, async () => {
      try { for (const m of todo) await social.inviteTrip(t.id, m, !off); toast(off ? `Invites to ${api.cirName(b.dataset.icir)} taken back` : `Invited ${todo.length} from ${api.cirName(b.dataset.icir)}`); }
      catch (err) { console.warn('[Bukas] trip circle invite', err); oops(); }
    });
  });
  document.addEventListener('bukas:circles', () => idlg.open && drawInv());

  // ---------- Packing list and notes ----------
  const packOf = t => (Array.isArray(t.pack) ? t.pack : []);
  const setPack = (t, pack) => ops.patch(t.id, { pack }).catch(oops);
  function addPack(t, text) {
    const v = String(text || '').trim().slice(0, 60); if (!v) return;
    const pack = packOf(t);
    if (pack.length >= 100) return toast('The packing list is full (100 things).');
    if (pack.some(x => x.t.toLowerCase() === v.toLowerCase())) return toast(`“${v}” is already on the list`);
    setPack(t, [...pack, { id: newId().slice(0, 8), t: v, done: false }]);
  }
  let noteT = 0;
  function saveNotes(now) {
    clearTimeout(noteT);
    const go = () => {
      const el = $('#tpNotes'), t = el && tripById(el.dataset.trip); if (!t) return;
      const v = el.value.slice(0, 2000); if (v === (t.notes || '')) return;
      $('#tpNotesSt').textContent = 'Saving…';
      ops.patch(t.id, { notes: v }).then(() => { const s = $('#tpNotesSt'); if (s) s.textContent = 'Saved ✓'; }, () => { const s = $('#tpNotesSt'); if (s) s.textContent = "Couldn't save"; });
    };
    if (now) go(); else noteT = setTimeout(go, 900);
  }
  view.addEventListener('input', e => { if (e.target.id === 'tpNotes') { $('#tpNotesSt').textContent = ''; saveNotes(false); } });
  view.addEventListener('focusout', e => { if (e.target.id === 'tpNotes') saveNotes(true); });
  view.addEventListener('submit', e => {
    const t = current(); if (e.target.closest('[data-qform]')) { e.preventDefault(); if (t) quickAdd(t); return; }
    if (!e.target.closest('[data-pkform]')) return;
    e.preventDefault();
    const i = $('#tpPkIn'); if (!t || !i) return;
    addPack(t, i.value); i.value = '';
  });

  // ---------- Clicks ----------
  view.addEventListener('click', async e => {
    const g = e.target.closest('#ptg');
    if (g) return gridClick(e);
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset, t = current();
    if (t && !tab && home.click(b, d)) return;
    if (d.tsel) { listY = scrollY; pick(d.tsel); render(); scrollTo(0, 0); }
    else if ('tall' in d) toAll();
    else if ('tpast' in d) { pastAll = !pastAll; render(); $('[data-tpast]', view)?.focus({ preventScroll: true }); }
    else if ('tnew' in d) openTrip(null);
    else if (d.tjoin) busy(b, async () => { try { const x = invites().find(y => y.id === d.tjoin); await social.joinTrip(d.tjoin); pick(d.tjoin); render(); toast(`You joined ${x?.name || 'the trip'} 🧳`); } catch (err) { console.warn('[Bukas] trip join', err); oops(); } });
    else if (d.tdecl) { if (await ask('Decline this trip? They can invite you again later.', { ok: 'Decline' })) social.declineTrip(d.tdecl).catch(oops); }
    else if (!t) return;
    else if (d.tpage) go(d.tpage);
    else if ('thome' in d) go('');
    else if (d.tday) { all = d.tday === 'all'; if (!all) dsel = d.tday; gwrap.dataset.scrolled = ''; render(); }
    else if ('tpq' in d) { const q = $('#tpQ'); q.focus(); q.scrollIntoView({ block: 'center' }); }
    else if ('tgohide' in d) { const was = setn(); store.setPrefs({ trp: { ...was, go: [...(was.go || []), t.id].slice(-60) } }); render(); toast('Checklist hidden', { label: 'Undo', fn: () => { store.setPrefs({ trp: { ...setn(), go: (setn().go || []).filter(x => x !== t.id) } }); render(); } }); }
    else if (d.tview) { mode = d.tview; keep('doo.trp.days', mode); gwrap.dataset.scrolled = ''; render(); }
    else if (d.padd !== undefined) openPlan(t, null, d.padd ? { day: d.padd } : null);
    else if (d.tpaid) { const [f, to, a] = d.tpaid.split('|'); setPaid(t, { id: newId().replace(/-/g, '').slice(0, 12), f, t: to, a: +a, by: me(), at: Date.now() }, true); }
    else if (d.tpaidx) { const x = paidOf(t).find(y => y.id === d.tpaidx); if (x) setPaid(t, x, false); }
    else if ('tcost' in d) openPlan(t, null, null, true);
    else if (d.pedit) { const p = plansOf(t.id).find(x => x.id === d.pedit); if (p) openPlan(t, p); }
    else if ('tedit' in d) openTrip(t);
    else if ('tinv' in d) { TI = t.id; drawInv(); show(idlg); }
    else if ('tcal' in d) { const h = hiddenCal(); if (h.has(t.id)) h.delete(t.id); else h.add(t.id); store.setPrefs({ trp: { ...setn(), hide: [...h] } }); api.render(); toast(h.has(t.id) ? 'Hidden from your calendar' : 'The trip shows on your calendar'); }
    else if (d.tkick) { if (await ask(`Remove ${nm(d.tkick)} from ${t.name}? The plans stay.`, { ok: 'Remove' })) social.kickTrip(t.id, d.tkick).then(() => toast(`${nm(d.tkick)} was removed`), oops); }
    else if ('tstray' in d) {
      const out = plansOf(t.id).filter(p => !inTrip(t, p.day));
      try { for (const p of out) await ops.put(t.id, { ...p, day: p.day < t.start ? t.start : daysOf(t).map(ymd).pop(), updated: Date.now() }); toast(`Moved ${out.length} plan${out.length === 1 ? '' : 's'} into the trip`); } catch { oops(); }
    }
    else if ('tleave' in d) {
      const own = t.owner === me(), grp = (t.members || []).length > 1;
      if (own) {
        if (!(await ask(grp ? `Delete “${t.name}” for everyone on it? All its plans go too.` : `Delete “${t.name}” and all its plans?`, { ok: 'Delete', title: 'Delete trip' }))) return;
        try {
          const mine = plansOf(t.id).filter(p => logged(p.id));
          await ops.del(t.id); toAll();
          toast(mine.length ? `${t.name} deleted. Costs you logged stay in Finance.` : `${t.name} deleted`);
        } catch (err) { console.warn('[Bukas] trip', err); oops(); }
      } else {
        if (!(await ask(`Leave “${t.name}”? You can be invited again.`, { ok: 'Leave' }))) return;
        try { await social.leaveTrip(t.id); toAll(); toast(`You left ${t.name}`); } catch (err) { console.warn('[Bukas] trip', err); oops(); }
      }
    }
    else if (d.pk) { const pack = packOf(t).map(x => (x.id === d.pk ? { ...x, done: !x.done } : x)); setPack(t, pack); }
    else if (d.pkx) { const pack = packOf(t), x = pack.find(y => y.id === d.pkx); setPack(t, pack.filter(y => y.id !== d.pkx)); if (x) toast(`Removed “${x.t}”`, { label: 'Undo', fn: () => { const n = tripById(t.id); if (n && !packOf(n).some(y => y.id === x.id)) setPack(n, [...packOf(n), x]); } }); }
    else if (d.pks) addPack(t, d.pks);
  });
  // Time grid: a plan opens its window; an empty spot adds a plan there
  function gridClick(e) {
    if (api.drag?.busy()) return;
    const t = current(); if (!t) return;
    const b = e.target.closest('[data-k]');
    if (b) { const o = byKey(b.dataset.k); const p = o && plansOf(t.id).find(x => x.id === o.pl); if (p) openPlan(t, p); return; }
    const c = e.target.closest('.tg-c');
    if (c) {
      const i = [...pg.querySelectorAll('.tg-c')].indexOf(c), r = c.getBoundingClientRect();
      const m = Math.max(0, Math.min(23 * 60 + 30, Math.floor((e.clientY - r.top) / HH * 2) * 30));
      openPlan(t, null, { day: ymd(addD(parse(gDay), i)), time: `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` });
      return;
    }
    const ad = e.target.closest('.tg-ad > div');
    if (ad) { const i = [...pg.querySelectorAll('.tg-ad > div')].indexOf(ad); openPlan(t, null, { day: ymd(addD(parse(gDay), i)) }); }
  }

  // ---------- Calendar card ----------
  function dcard(o) {
    const tr = tripById(o.fid); if (!tr) return '';
    const btn = `<button class="btn sm" data-tpopen="${esc(tr.id)}">Open in Plans</button>`;
    if (!o.pl) return `<article class="dcard cls"><h3>${esc(o.t.name)}</h3><p>${esc(span(tr))}${tr.dest ? ' · ' + esc(tr.dest) : ''}</p>`
      + `<p class="ev-note">${esc(when(tr))}${tr.arrive ? ' · Arrival: ' + esc(tr.arrive) : ''} · ${plansOf(tr.id).length} plans</p>${btn}</article>`;
    const p = plansOf(tr.id).find(x => x.id === o.pl); if (!p) return '';
    const place = [p.place, p.to].filter(Boolean).join(' → ');
    return `<article class="dcard cls"><h3>${esc(o.t.name)}</h3><p>Day ${dayNo(tr, p.day)} of ${esc(tr.name)} · ${p.time ? esc(timeSpan({ time: p.time, dur: p.dur })) : 'Any time'}</p>`
      + (place ? `<p><a href="${esc(mapsUrl(p.place || p.to, p.place && p.to ? p.to : ''))}" target="_blank" rel="noopener">📍 ${esc(place)}</a></p>` : '')
      + `<p class="ev-note">${esc(kindOf(p)[1])}${p.booked ? ' · ✓ Booked' : ''}${+p.cost > 0 ? ' · ' + esc(money(+p.cost, tr.cur)) : ''}${p.note ? ' · ' + esc(p.note) : ''} · from Plans</p>${btn}</article>`;
  }

  // ---------- Sidebar widget: the next or current trip ----------
  const soonest = () => sorted().find(x => x.end >= today());
  function ahead(t, n = 3) { // the next plans of a trip
    const ps = plansOf(t.id).filter(p => inTrip(t, p.day)), now = new Date(), nowM = now.getHours() * 60 + now.getMinutes();
    return ps.filter(p => p.day > today() || (p.day === today() && (!p.time || +p.time.slice(0, 2) * 60 + +p.time.slice(3) >= nowM))).sort((a, b) => a.day.localeCompare(b.day) || byTime(a, b)).slice(0, n);
  }
  function widget() {
    const el = $('#tpW'); if (!el) return;
    const t = soonest();
    if (!t) { el.innerHTML = '<button type="button" class="plain fin-wb" data-wtrip=""><span><b>No trip coming up</b></span><small>Plan one in Plans</small></button>'; return; }
    const next = ahead(t);
    el.innerHTML = `<button type="button" class="plain fin-wb" data-wtrip="${esc(t.id)}"><span><b>🧳 ${esc(t.name)}</b><b>${esc(when(t).replace(' · today', ''))}</b></span><small>${esc(span(t))}${t.dest ? ' · ' + esc(t.dest) : ''}</small></button>`
      + next.map(p => `<button type="button" class="plain fin-wr" data-wtrip="${esc(t.id)}"><span class="tp-wi" aria-hidden="true">${kindOf(p)[0]}</span><span><b>${esc(p.name)}</b><small>Day ${dayNo(t, p.day)}${p.time ? ' · ' + esc(fmtTime(p.time)) : ''}${p.place ? ' · ' + esc(p.place) : ''}</small></span></button>`).join('');
  }
  $('#tpW')?.addEventListener('click', e => {
    const b = e.target.closest('[data-wtrip]'); if (!b) return;
    api.sb?.close?.();
    if (b.dataset.wtrip) pick(b.dataset.wtrip);
    api.setSec('plans');
  });

  return {
    // the home page's Next trip widget
    next() { const t = soonest(); return t ? { id: t.id, name: t.name, when: when(t).replace(' · today', ''), span: span(t), dest: t.dest || '', plans: ahead(t).map(p => ({ i: kindOf(p)[0], name: p.name, sub: `Day ${dayNo(t, p.day)}${p.time ? ' · ' + fmtTime(p.time) : ''}` })) } : null; },
    render, home: arrive, calItems, dcard, widget, byKey, byId, savePlan, addFrom, seePlan, hasPlan: ref => !!byRef(ref),
    badge: () => invites().length,
    // trips you and this friend are both on (Friend card)
    together: fid => sorted().filter(t => (t.members || []).includes(fid) && (t.members || []).includes(me())).map(t => ({ ic: '🧳', t: t.name,
      sub: [t.dest, t.start && t.end ? `${fmt(parse(t.start), SHORT)} – ${fmt(parse(t.end), SHORT)}` : ''].filter(Boolean).join(' · '), go: () => { pick(t.id); api.setSec('plans'); } })),
    openId(id) { if (id) pick(id); render(); },
    // Search: trips by name or place, and each trip's plans (opens the plan to edit when you can)
    find(w, all) {
      const out = [];
      for (const tr of sorted()) {
        const days = tr.start && tr.end ? `${fmt(parse(tr.start), SHORT)} – ${fmt(parse(tr.end), SHORT)}` : '';
        if (all(w, tr.name, tr.dest)) out.push({ key: 'tr:' + tr.id, ic: '🧳', t: tr.name, sub: [tr.dest, days].filter(Boolean).join(' · '), go: () => { pick(tr.id); api.setSec('plans'); } });
        for (const p of plansOf(tr.id)) if (all(w, p.name, p.place, p.to, kindOf(p)[1])) {
          const d = p.day && fmt(parse(p.day), SHORT);
          out.push({ key: 'tp:' + p.id, ic: kindOf(p)[0], t: p.name, sub: [tr.name, d, p.time && fmtTime(p.time), p.place].filter(Boolean).join(' · '),
            go: () => { openDay(tr, p.day); openPlan(tr, p); } });
        }
      }
      return out;
    },
    names: () => sorted(),
    add: () => openTrip(null), // the + menu
  };
}
