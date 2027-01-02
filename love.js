// Love page: shared with one partner (a friend) after they accept. Its widgets open the full cards; what's in them is shared,
// but each of you arranges your own page: prefs.lov { on: [{ k, s: small | wide | medium | large }], off: [k] }
// The Lovers counter widget shows one of your day counters with your partner (counters.js); prefs.lovCtr: which one
//   love/{pairId}          members[2], by, ok{uid: true}, at      pairId = both uids sorted, so a pair has one page
//   love/{pairId}/items/x  kind: movie | game | date | idea | bucket | link   the built-in cards
//                                item (sec = a custom card's id) | card (a custom card) | folder (sec = its card, folder = the folder it's inside) | meta (id "meta": since)
//                          title, date, note, rating, status, url, photo, folder, done, doneOn, emoji, type, pl, by, at
//                          To go! places are saved as kind item with sec "togo"; type: Dinner, Beach or your own; pl: "tripId/planId" once added to Plans
//                          Year Wrapped entries are kind item with sec "wrap": title (the place), date, note
//                          Open-later letters have sec "letter" (the envelope; see letters.js)
//                          Photobooth strips have sec "booth" (see booth.js)
import { social } from './social.js';
import { store } from './store.js';
import { initGrid, nextSize, sizeOf } from './widgets.js';
import { initBooth } from './booth.js';
import { initLetters } from './letters.js';
import { squeeze } from './crop.js';
import { $, $$, esc, newId, ymd, parse, fmt, addM, LONG, MONTHS, T, avS, safeUrl, hostOf, ask, diff, IMG } from './util.js';

const HEARTS = '<svg class="lv-logo" viewBox="0 0 64 48" aria-hidden="true"><path d="M22 44C10 34 3 27 3 17A10 10 0 0 1 22 12a10 10 0 0 1 19 5c0 10-7 17-19 27z" fill="#F06292"/><path d="M42 44C30 34 23 27 23 17a10 10 0 0 1 19-5 10 10 0 0 1 19 5c0 10-7 17-19 27z" fill="none" stroke="#E2336B" stroke-width="3.5"/></svg>';
// Built-in cards. tabs: two lists (like Watched / Want to watch); rate: hearts; check: tick off when done
const BUILT = {
  movie: { t: 'Movies watched', i: '🎬', one: 'Movie or show', ph: 'Title', tabs: ['Watched', 'Want to watch'], rate: true, date: true, empty: ['Nothing logged yet. Movie night? 🍿', 'Add movies you both want to see.'] },
  game: { t: 'Games', i: '🎮', one: 'Game', ph: 'Game title', tabs: ['Played', 'Want to play'], rate: true, date: true, empty: ['No games yet. Co-op night? 🕹️', 'Add games you want to play together.'] },
  date: { t: 'Our dates', i: '💑', one: 'Date', ph: 'Where did you go?', date: true, note: true, photo: true, empty: ['Log your dates here: where you went and a photo.'] },
  togo: { t: 'To go!', i: '📍', one: 'Place', ph: 'Where to? e.g. Ramen place in BGC', as: 'item', date: true, soon: true, note: true, link: true, type: true, empty: ['Places you two want to go: dinner, the beach, anywhere.'] },
  idea: { t: 'Date ideas jar', i: '🫙', one: 'Idea', ph: 'e.g. Picnic at the park', empty: ['Drop date ideas in the jar, then let it pick one.'] },
  bucket: { t: 'Bucket list', i: '🪣', one: 'Bucket list item', ph: 'e.g. Watch the sunrise in Batanes', check: true, empty: ['Things to do together someday. Tick them off as you go.'] },
  link: { t: 'Docs & links', i: '🔗', one: 'Link', ph: 'Name (e.g. Our trip plan)', url: true, empty: ['Keep your shared Google Docs, playlists and lists here.'] },
  wrap: { t: 'Year Wrapped', i: '🎁', one: 'Place', ph: 'e.g. El Poco Cantina, Taft', as: 'item', date: true, need: true, note: true, own: true }, // own: drawn by wrapped()
  letter: { t: 'Open-later letters', s: 'Letters', i: '💌', one: 'Letter', as: 'item', own: true }, // drawn by letters.js
};
// Widgets: the page to start with, and what the Add widget list says
const START = [['days', 'small'], ['ctr', 'medium'], ['wrap', 'small'], ['booth', 'large'], ['togo', 'small'], ['date', 'medium'], ['movie', 'small'], ['game', 'small'], ['idea', 'small'], ['bucket', 'medium'], ['link', 'medium'], ['letter', 'small']];
const ABOUT = { days: 'How long you two have been together', ctr: 'One of your day counters, with its theme and photo', booth: 'One photo strip a month, 0/12 to 12/12', wrap: 'The places you went to, by year and month', togo: 'Places you want to go', date: 'Your dates, with photos', movie: 'Watched and want to watch', game: 'Played and want to play', idea: 'Date ideas, and one picked for you', bucket: 'Things to do together someday', link: 'Shared docs, playlists and lists', letter: 'Notes that stay sealed until a day you pick' };
// Types of date for To go! (a typed one works too). food: goes to Plans as a meal
const TYPES = { Dinner: '🍽️', Lunch: '🥪', Coffee: '☕', Movie: '🎬', Beach: '🏖️', 'Out of town': '🚗', 'Stay in': '🏠' };
const PLAN_KIND = { Dinner: 'food', Lunch: 'food', Coffee: 'food', Beach: 'sight', 'Out of town': 'sight' };
const tagOf = x => (x.type ? `<span class="lv-tag"><span aria-hidden="true">${TYPES[x.type] || '💕'}</span> ${esc(x.type)}</span>` : '');
const FOLDER_PH = { togo: 'e.g. Dinner, Baguio, Anniversary', movie: 'e.g. Horror, Anime, Rom-coms', game: 'e.g. Co-op, Horror, Switch', date: 'e.g. 2025, 2026, Anniversaries', idea: 'e.g. Rainy day, Cheap dates', bucket: 'e.g. Travel, Food', link: 'e.g. Trips, School' };
const FPER = 4; // folders per page

export function initLove(api) {
  const { S, toast, oops, show, close, busy, fname } = api;
  const me = () => S.user?.uid;
  const view = $('#love'), dlg = $('#lvDlg');
  let items = [], unsub = null, pairOn = '', ed = null, pick = null;
  const fsel = {}, fpage = {}, tab = {}; // per card: open folder, folder page, list tab (0/1)
  const wr = { by: 'year', y: T.today.getFullYear(), m: T.today.getMonth() }; // Year Wrapped: what's showing
  let openK = '', homeY = 0, editing = false, last = ''; // the widget that's open, where the page was scrolled, arranging, what's drawn

  // ---------- Data helpers ----------
  const cards = () => items.filter(x => x.kind === 'card').sort((a, b) => a.at - b.at);
  const cfg = k => BUILT[k] || (c => c && { t: c.title, i: c.emoji || '⭐', one: 'Item', ph: 'Title', date: true, note: true, custom: true, empty: ['Nothing here yet. Tap ＋ to add.'] })(cards().find(c => c.id === k));
  const secOf = x => (x.kind === 'item' || x.kind === 'folder' ? x.sec : x.kind);
  const folders = k => items.filter(x => x.kind === 'folder' && x.sec === k).sort((a, b) => a.at - b.at);
  // Folders can sit inside folders (folder.folder = the one it's in). up: that folder, or nothing if it's gone or would go round in a circle
  const fById = (k, id) => (id && folders(k).find(f => f.id === id)) || null;
  function up(k, f) {
    const fs = new Map(folders(k).map(x => [x.id, x])), p = fs.get(f.folder) || null, seen = new Set();
    for (let x = p; x && !seen.has(x.id); x = fs.get(x.folder)) { if (x.id === f.id) return null; seen.add(x.id); }
    return p;
  }
  const subs = (k, id) => folders(k).filter(f => (up(k, f)?.id || '') === (id || ''));
  const trail = (k, f) => { const out = []; for (let x = f; x && !out.includes(x); x = up(k, x)) out.unshift(x); return out; }; // from the outside in, ending with f
  // Every folder of a card in order, each followed by what's inside it. skip: leave out this one and everything in it
  const tree = (k, skip, id = '', seen = new Set()) => subs(k, id).flatMap(f => (f.id === skip || seen.has(f.id) ? [] : (seen.add(f.id), [f, ...tree(k, skip, f.id, seen)])));
  const fOpts = (k, none, skip, pre = '') => `<option value="">${none}</option>` + tree(k, skip).map(f => `<option value="${esc(f.id)}">${pre}📁 ${trail(k, f).map(x => esc(x.title)).join(' › ')}</option>`).join('');
  // Inside a folder: its items. Outside: only items that aren't in a folder (folders are listed above them).
  const inF = (k, x) => (fsel[k] ? x.folder === fsel[k] : !x.folder || !folders(k).some(f => f.id === x.folder));
  const entries = k => items.filter(x => x.kind !== 'folder' && x.kind !== 'card' && x.kind !== 'meta' && secOf(x) === k);
  const meta = () => items.find(x => x.id === 'meta' && x.kind === 'meta');

  const pairs = () => social.s?.love || [];
  const active = () => pairs().find(p => p.members.every(m => p.ok?.[m]));
  const outgoing = () => pairs().find(p => p.by === me() && !p.ok?.[p.members.find(m => m !== me())]);
  const incoming = () => pairs().filter(p => p.by !== me() && !p.ok?.[me()]);
  const partner = p => p.members.find(m => m !== me());

  // Keep the items listener on the active pair only
  function watch() {
    const p = active(), id = p?.id || '';
    if (id === pairOn) return;
    unsub?.(); unsub = null; items = []; pairOn = id;
    if (id) unsub = social.loveItems(id, list => { items = list; render(); });
  }

  // ---------- Days together + next monthsary / anniversary ----------
  function days() {
    const m = meta(), s = m && /^\d{4}-\d{2}-\d{2}$/.test(m.since || '') ? parse(m.since) : null;
    if (!s || s > T.today) return null;
    const day = s.getDate(), at = (y, mo) => new Date(y, mo, Math.min(day, new Date(y, mo + 1, 0).getDate()));
    let nx = at(T.today.getFullYear(), T.today.getMonth()); if (nx < T.today) nx = at(T.today.getFullYear(), T.today.getMonth() + 1);
    const months = (nx.getFullYear() - s.getFullYear()) * 12 + nx.getMonth() - s.getMonth(), left = diff(nx, T.today), ann = months % 12 === 0;
    const what = !months ? '' : ann ? `${months / 12}-year anniversary` : `${months}-month monthsary`;
    return { n: diff(T.today, s), left, short: ann ? 'Anniversary' : 'Monthsary', next: !what ? 'Day one 💕' : left === 0 ? `Happy ${what}! 🎉` : `${what[0].toUpperCase() + what.slice(1)} in ${left} day${left === 1 ? '' : 's'}` };
  }

  // ---------- Render ----------
  const paint = html => { const now = html.replace(/(data-live[^>]*>)[^<]*/g, '$1'); if (now !== last || !view.firstChild) { view.innerHTML = html; last = now; return true; } }; // unchanged: leave it, so photos don't flicker (a live clock ticks by itself, so it doesn't count)
  function render() {
    watch();
    if (view.hidden) { openK = ''; editing = false; return; }
    if (grid.busy()) return; // a widget is in the air; dropping it draws the page again
    if (!social.on) return paint(`<div class="lv-head">${HEARTS}<h2>Love</h2></div><p class="empty">The Love page needs sync, so you and your partner see the same page.</p>`);
    const p = active();
    if (!p) { openK = ''; editing = false; return renderSetup(); }
    if (openK && !names(openK)) openK = ''; // your partner deleted that card
    if (openK) {
      const at = $('.lv-wrl', view), was = at?.dataset.p, top = at?.scrollTop;
      if (paint(`<div class="lw-back"><button type="button" class="btn sm" id="lwBack"><svg class="arw l" aria-hidden="true"><use href="#i-arw"/></svg> Love</button></div><div class="lw-open">${openK === 'ctr' ? ctrPage() : openK === 'booth' ? booth.wall() : openK === 'wrap' ? wrapped() : openK === 'letter' ? letters.page() : card(openK)}</div>`)) {
        const now = $('.lv-wrl', view); if (now && now.dataset.p === was) now.scrollTop = top; // stay in place after an edit
      }
      return;
    }
    const pt = social.s.profiles.get(partner(p)) || { name: '…' };
    paint(`<div class="lw-home${editing ? ' editing' : ''}"><div class="lv-head">${HEARTS}<h2>You &amp; ${esc(pt.name)}</h2><span class="lv-avs">${avS(S.user)}${avS(pt)}</span><button type="button" class="btn sm" id="lwEdit" aria-pressed="${editing}">${editing ? 'Done' : 'Edit'}</button></div>
      <p class="hint lw-tip">Hold and drag to move. − removes a widget but keeps what's in it. The corner changes its size.</p>
      <div class="lw-grid">${layout().on.map(tile).join('') || '<p class="lv-none">No widgets here. Tap Edit, then Add widget.</p>'}</div>
      <button type="button" class="lv-newcard lw-add" id="lwAdd">＋ Add widget</button>
      <p class="lv-foot"><button class="plain lv-x" id="lvEnd" type="button">Remove partner</button></p></div>`);
  }

  // ---------- Widgets ----------
  const names = k => (k === 'days' ? { t: 'Days together', i: '💞' } : k === 'ctr' ? { t: 'Lovers counter', i: '💘' } : k === 'booth' ? { t: 'Photobooth of the month', s: 'Photobooth', i: '📸' } : cfg(k));
  const every = () => [...START.map(([k]) => k), ...cards().map(c => c.id)];
  // What's on my page. Widgets I never placed (a new card, or a new kind) go at the end.
  function layout() {
    const p = store.prefs.lov, all = every(), off = p?.off || [], seen = new Set();
    const on = (p?.on || START.map(([k, s]) => ({ k, s }))).filter(w => w && all.includes(w.k) && !seen.has(w.k) && seen.add(w.k)).map(w => ({ k: w.k, s: sizeOf(w.s) }));
    for (const k of all) if (!seen.has(k) && !off.includes(k)) on.push({ k, s: k === 'ctr' ? 'medium' : 'small' });
    return { on, off: off.filter(k => !seen.has(k)) };
  }
  function saveLayout(on, off) {
    const all = every(), lost = (store.prefs.lov?.on || []).filter(w => !all.includes(w.k) && !on.some(o => o.k === w.k)).slice(-20); // cards that haven't loaded yet keep their place
    store.setPrefs({ lov: { on: [...on, ...lost], off } }); render();
  }
  const refocus = (k, sel = '.lw-in') => $(`.lw[data-k="${CSS.escape(k)}"] ${sel}`, view)?.focus({ preventScroll: true });
  const setEdit = on => { editing = on; render(); };
  const grid = initGrid(view, {
    editing: () => editing,
    start: () => { editing = true; last = ''; $('.lw-home', view).classList.add('editing'); $('#lwEdit').textContent = 'Done'; }, // no redraw while it's held
    save: (keys, focus) => { const { on, off } = layout(); last = ''; saveLayout(keys.map(k => on.find(w => w.k === k)).filter(Boolean), off); if (focus) refocus(focus); },
  });

  function tile({ k, s }) {
    const c = names(k), ct = k === 'ctr' && ctr(), t = esc(s === 'small' ? c.s || c.t : c.t);
    return `<div class="lw lv-card ${s}${k === 'days' ? ' pink' : ct ? ' cx' : ''}" data-k="${esc(k)}"><button type="button" class="plain lw-in">${ct ? api.counters.cardHTML(ct, 'span') : `<span class="lw-t"><span aria-hidden="true">${esc(c.i)}</span> ${t}</span>`}${ct ? '' : k === 'ctr' ? `<span class="lw-s">${ctrs().length ? 'Tap to pick one of your counters' : 'Tap to add one'}</span>` : k === 'days' ? daysTile(s) : k === 'booth' ? booth.tile(s) : k === 'letter' ? letters.tile(s) : listTile(k, c, s)}</button>
      <button type="button" class="plain lw-tool rm" data-wrm="${esc(k)}" aria-label="Remove ${esc(c.t)}"><i aria-hidden="true">−</i></button><button type="button" class="plain lw-tool rs" data-wrs="${esc(k)}" aria-label="Change the size of ${esc(c.t)}, now ${s}"><i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></i></button></div>`;
  }
  // Lovers counter: the day counter you picked. Until you pick, your "as lovers" one with your partner, if there is one
  const ctrs = () => { const p = active(); return p ? api.counters.with(partner(p)).sort((a, b) => (b.kind === 'lovers') - (a.kind === 'lovers') || a.since.localeCompare(b.since)) : []; };
  const ctr = () => { const l = ctrs(); return l.find(c => c.id === store.prefs.lovCtr) || l.find(c => c.kind === 'lovers'); };
  const useCtr = id => { store.setPrefs({ lovCtr: id }); render(); };
  function ctrPage() {
    const cur = ctr(), l = ctrs(), nm = esc(fname(partner(active())));
    return `<section class="lv-card lv-cx" data-kind="ctr"><div class="lv-ct"><h3>💘 Lovers counter</h3></div>${cur ? api.counters.cardHTML(cur, 'div') + `<button type="button" class="btn sm" data-cedt="${esc(cur.id)}">Customize</button>` : ''}
      ${l.length > 1 || (l.length && !cur) ? `<div class="lv-ctrs"><p class="lbl">Use one of your counters with ${nm}</p>${l.map(c => ctrBtn(c, `data-cuse="${esc(c.id)}"`, c === cur)).join('')}</div>` : l.length ? '' : `<p class="lv-none">No day counters with ${nm} yet. Make one and it shows here and on the Friends page.</p>`}
      <button type="button" class="lv-addb" data-cnew>＋ New lovers counter</button></section>`;
  }
  function ctrBtn(c, attr, on) {
    const cd = c.kind === 'countdown', what = c.kind === 'custom' ? c.label || 'Custom' : cd ? c.label || 'Countdown' : c.kind === 'lovers' ? 'Days as lovers' : 'Days as friends';
    return `<button type="button" class="lv-ctr" ${attr} aria-pressed="${on}"><span>${esc(c.emoji || (cd ? '⏳' : c.kind === 'lovers' ? '💞' : c.kind === 'friends' ? '🤝' : '⭐'))}</span><b>${esc(what)}</b><small>with ${esc(fname(c.owner === me() ? c.friend : c.owner) || '…')} · ${cd ? 'on' : 'since'} ${esc(fmt(parse(c.since), { month: 'short', day: 'numeric', year: 'numeric' }))}</small></button>`;
  }
  function daysTile(s) {
    const d = days(); if (!d) return '<span class="lw-s">Tap to set the day you got together</span>';
    return `${s === 'small' ? '' : `<span class="lw-art" aria-hidden="true">${HEARTS}</span>`}<span class="lw-n">${d.n.toLocaleString('en-US')}<i> day${d.n === 1 ? '' : 's'}</i></span><span class="lw-s">${s === 'small' && d.left ? `${d.short} in ${d.left} day${d.left === 1 ? '' : 's'}` : d.next}</span>`;
  }
  // The number that matters, one line about it, and the newest (or next) entries when there's room
  function listTile(k, c, s) {
    const sd = d => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? fmt(parse(d), { month: 'short', day: 'numeric' }) : ''), yr = String(T.today.getFullYear());
    const all = entries(k), newest = (a, b) => (b.date || '').localeCompare(a.date || '') || b.at - a.at;
    let n = all.length, list = [...all].sort(newest), sub = '', long = '';
    if (c.tabs) { list = list.filter(x => x.status !== 'want'); n = list.length; const w = all.length - n; sub = w ? `${w} ${c.tabs[1].toLowerCase()}` : c.tabs[0].toLowerCase(); if (w) long = `${c.tabs[0].toLowerCase()} · ${sub}`; }
    else if (k === 'wrap') { list = wrapList().filter(x => x.date.startsWith(yr)).reverse(); n = list.length; sub = `place${n === 1 ? '' : 's'} in ${yr}`; }
    else if (k === 'togo') { list.sort((a, b) => (a.date || '9').localeCompare(b.date || '9') || a.at - b.at); const nx = list.find(x => x.date >= ymd(T.today)); sub = nx ? `Next: ${esc(nx.title)}, ${sd(nx.date)}` : `place${n === 1 ? '' : 's'} to go`; if (nx) long = `to go · ${sub}`; }
    else if (k === 'bucket') { const dn = all.filter(x => x.done).length; list = all.filter(x => !x.done).sort((a, b) => a.at - b.at); n = `${dn}<i>/${all.length}</i>`; sub = 'done together'; }
    else if (k === 'date') { long = `date${n === 1 ? '' : 's'}`; sub = list[0]?.date ? `Last: ${sd(list[0].date)}` : long; }
    else if (k === 'idea') sub = `idea${n === 1 ? '' : 's'} in the jar`;
    else sub = `${k === 'link' ? 'link' : 'item'}${n === 1 ? '' : 's'}`;
    if (s === 'small') return `<span class="lw-n">${n}</span><span class="lw-s">${sub}</span>`;
    const rows = list.slice(0, { wide: 2, medium: 5, large: 7 }[s]);
    return `<span class="lw-s"><b>${n}</b> ${long || sub}</span><span class="lw-rows">${rows.map(x => `<span>${k === 'date' && IMG.test(x.photo || '') ? `<img src="${x.photo}" alt="">` : ''}<b>${esc(x.title || hostOf(x.url || ''))}</b><small>${sd(x.date)}</small></span>`).join('') || '<span class="lw-s">Tap to add the first one.</span>'}</span>`;
  }

  function openW(k) {
    if (k === 'days') return edit('meta', meta() || null);
    openK = k; homeY = scrollY; render(); scrollTo(0, 0); $('#lwBack')?.focus({ preventScroll: true });
  }
  function home(y = homeY) { const k = openK; openK = ''; render(); scrollTo(0, y); if (k) refocus(k); }

  // Add widget: what isn't on the page, and making your own card
  const lib = $('#lwDlg');
  function drawLib() {
    const { on } = layout(), miss = every().filter(k => !on.some(w => w.k === k));
    $('#lwList').innerHTML = miss.map(k => { const c = names(k), n = k === 'days' ? 0 : entries(k).filter(x => k !== 'booth' || x.photo).length;
      return `<li><span aria-hidden="true">${esc(c.i)}</span><div><b>${esc(c.t)}</b><small>${ABOUT[k] || 'Your own card'}${n ? ` · ${n} inside` : ''}</small></div><button type="button" class="btn sm" data-wadd="${esc(k)}" aria-label="Add ${esc(c.t)}">Add</button></li>`; }).join('');
    $('#lwNone').hidden = !!miss.length; $('#lwReset').hidden = !store.prefs.lov;
  }
  lib.addEventListener('click', e => {
    const a = e.target.closest('[data-wadd]');
    if (a) { const { on, off } = layout(), k = a.dataset.wadd; saveLayout([...on, { k, s: START.find(([x]) => x === k)?.[1] || 'small' }], off.filter(x => x !== k)); drawLib(); ($('[data-wadd]', lib) || $('#lwNew')).focus(); return; }
    if (e.target.closest('#lwNew')) { close(lib); return edit('card'); }
    if (e.target.closest('#lwReset')) { const was = store.prefs.lov; store.setPrefs({ lov: null }); render(); close(lib); toast('Back to how it started', { label: 'Undo', fn: () => { store.setPrefs({ lov: was }); render(); } }); }
  });

  // ---------- Year Wrapped: where the two of you went, a numbered list per year, split by month ----------
  const wrapList = () => entries('wrap').filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x.date || '')).sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at);
  const wrapEnd = () => { const last = wrapList().at(-1)?.date || '', now = ymd(T.today); return last > now ? last : now; }; // the arrows stop here
  function wrapped() {
    const c = BUILT.wrap, all = wrapList(), year = all.filter(x => +x.date.slice(0, 4) === wr.y), mon = wr.by === 'month';
    const end = wrapEnd(), here = mon ? `${wr.y}-${String(wr.m + 1).padStart(2, '0')}` : String(wr.y);
    const num = new Map(year.map((x, i) => [x.id, i + 1])); // numbers count through the year in both views
    const months = (mon ? [wr.m] : MONTHS.map((_, i) => i)).map(m => [m, year.filter(x => +x.date.slice(5, 7) === m + 1)]).filter(([, l]) => l.length);
    const shown = months.flatMap(([, l]) => l), name = mon ? `${MONTHS[wr.m]} ${wr.y}` : String(wr.y);
    const times = new Map(); for (const x of shown) { const k = x.title.trim().toLowerCase(), t = times.get(k) || { n: 0, title: x.title }; t.n++; times.set(k, t); }
    const best = [...times.values()].sort((a, b) => b.n - a.n)[0];
    const sum = shown.length ? `${shown.length} ${shown.length === 1 ? 'entry' : 'entries'}${best.n > 1 ? ` · most visited: <b>${esc(best.title)}</b> (${best.n}×)` : ''}` : '';
    const arrow = (d, l) => `<button type="button" class="ic" data-wn="${d}" aria-label="${l} ${mon ? 'month' : 'year'}"${(d > 0 ? here >= end.slice(0, here.length) : here <= '2000-01') ? ' disabled' : ''}><svg class="arw${d < 0 ? ' l' : ''}" aria-hidden="true"><use href="#i-arw"/></svg></button>`;
    return `<section class="lv-card lv-wr" data-kind="wrap"><div class="lv-ct"><h3>${c.i} ${c.t}</h3></div>
      <div class="lv-wrh"><div class="chips sm lv-tabs">${[['year', 'Year'], ['month', 'Month']].map(([v, l]) => `<button type="button" class="chip" data-wv="${v}" aria-pressed="${wr.by === v}">${l}</button>`).join('')}</div>
        <div class="lv-wrn">${arrow(-1, 'Previous')}<b aria-live="polite">${name}</b>${arrow(1, 'Next')}</div></div>
      ${sum ? `<p class="lv-wrs">${sum}</p>` : ''}
      ${shown.length ? `<div class="lv-wrl" data-p="${wr.by}${here}">${months.map(([m, l]) => `<h4>${MONTHS[m]} <small>${l.length}</small></h4><ol start="${num.get(l[0].id)}">${l.map(x => `<li><button class="plain lv-it" data-it="${esc(x.id)}"><i>${num.get(x.id)}.</i><time datetime="${x.date}">${fmt(parse(x.date), { month: 'short', day: 'numeric' })}</time><span><b>${esc(x.title)}</b>${x.note ? `<small>${esc(x.note)}</small>` : ''}</span></button></li>`).join('')}</ol>`).join('')}</div>`
        : `<p class="lv-none">Nothing in ${name} yet. Add the places you two went to and look back on the year. 🍽️</p>`}
      <button type="button" class="lv-addb" data-add="wrap">＋ Add place</button></section>`;
  }
  // A new entry starts on today, or on the last date used in the year or month you're looking at
  function wrapDay() {
    const pre = wr.by === 'month' ? `${wr.y}-${String(wr.m + 1).padStart(2, '0')}` : String(wr.y), now = ymd(T.today);
    return now.startsWith(pre) ? now : wrapList().filter(x => x.date.startsWith(pre)).at(-1)?.date || (wr.by === 'month' ? pre + '-01' : pre + '-01-01');
  }

  function card(k) {
    const c = cfg(k); if (!c) return '';
    if (fsel[k] && !folders(k).some(f => f.id === fsel[k])) fsel[k] = '';
    tab[k] ||= 0;
    let list = entries(k).filter(x => inF(k, x));
    if (c.tabs) list = list.filter(x => (x.status === 'want' ? 1 : 0) === tab[k]);
    list.sort(c.soon ? (a, b) => (a.date || '9').localeCompare(b.date || '9') || a.at - b.at : c.check ? (a, b) => !!a.done - !!b.done || a.at - b.at : c.date ? (a, b) => (b.date || '').localeCompare(a.date || '') || b.at - a.at : (a, b) => a.at - b.at);
    const empty = fsel[k] ? (subs(k, fsel[k]).length ? '' : 'This folder is empty.') : folders(k).length ? '' : c.empty[c.tabs ? tab[k] : 0];
    const tabs = c.tabs ? `<div class="chips sm lv-tabs">${c.tabs.map((l, i) => `<button type="button" class="chip" data-tab="${esc(k)}" data-i="${i}" aria-pressed="${tab[k] === i}">${l}</button>`).join('')}</div>` : '';
    let body = '';
    if (k === 'idea') {
      const pk = pick && list.find(x => x.id === pick);
      if (pk) body += `<div class="lv-pick"><button type="button" class="ic lv-pickx" id="lvPickX" aria-label="Close tonight's idea">&times;</button><small>Tonight's idea</small><b>${esc(pk.title)}</b><div><button type="button" class="btn sm ok" id="lvDid">We did it! 💕</button><button type="button" class="btn sm" id="lvAgain">Another</button></div></div>`;
    }
    body += list.length ? `<ul class="${k === 'date' ? 'lv-tl' : 'lv-list'}">${list.map(x => row(k, c, x)).join('')}</ul>` : empty ? `<p class="lv-none">${empty}</p>` : '';
    if (k === 'idea' && list.length > 1) body += '<button type="button" class="btn sm wide" id="lvSurprise">🎲 Surprise me</button>';
    const head = c.custom ? `<button class="ic lv-cedit" data-cedit="${esc(k)}" aria-label="Edit the ${esc(c.t)} card">✎</button>` : '';
    return `<section class="lv-card" data-kind="${esc(k)}"><div class="lv-ct"><h3>${esc(c.i)} ${esc(c.t)}</h3>${head}</div>${tabs}${fRow(k)}${body}`
      + `<button type="button" class="lv-addb" data-add="${esc(k)}">＋ Add ${esc(c.one.toLowerCase())}${fsel[k] ? ' here' : ''}</button></section>`;
  }
  function row(k, c, x) {
    const when = d => (d ? fmt(parse(d), { month: 'short', day: 'numeric', year: 'numeric' }) : '');
    if (c.url) return `<li class="lv-link"><a href="${esc(safeUrl(x.url) || '#')}" target="_blank" rel="noopener noreferrer"><b>${esc(x.title || hostOf(x.url))}</b><small>${esc(hostOf(x.url))}</small></a><button class="ic" data-it="${esc(x.id)}" aria-label="Edit ${esc(x.title || 'link')}">✎</button></li>`;
    if (k === 'togo') {
      const day = x.date && (x.date === ymd(T.today) ? 'Today' : when(x.date)), sub = [day, x.note && esc(x.note)].filter(Boolean).join(' · '), url = safeUrl(x.url), inP = api.trips?.hasPlan(x.pl);
      return `<li class="lv-go"><div class="lv-got"><button class="plain lv-it" data-it="${esc(x.id)}"><b>${esc(x.title)}</b>${tagOf(x)}${sub ? `<small>${sub}</small>` : ''}</button>`
        + (url ? `<a class="lv-gol" href="${esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="Open the link for ${esc(x.title)}">${esc(hostOf(url))}</a>` : '')
        + `</div><div class="lv-goa"><button type="button" class="btn sm" data-plan="${esc(x.id)}" aria-label="${inP ? 'See' : 'Add'} ${esc(x.title)} in Plans">${inP ? '✓ In Plans' : 'Add to Plans'}</button><button type="button" class="btn sm" data-went="${esc(x.id)}" aria-label="We went to ${esc(x.title)}">💕 We went!</button></div></li>`;
    }
    if (c.check) return `<li class="lv-chk${x.done ? ' on' : ''}"><button type="button" class="plain lv-box" data-chk="${esc(x.id)}" aria-pressed="${!!x.done}" aria-label="${x.done ? 'Not done yet' : 'Mark as done'}: ${esc(x.title)}"><i></i></button><button class="plain lv-it" data-it="${esc(x.id)}"><b>${esc(x.title)}</b>${x.done ? `<small>✓ Done ${esc(when(x.doneOn))}</small>` : ''}</button></li>`;
    if (k === 'date') return `<li><button class="plain lv-it" data-it="${esc(x.id)}">${IMG.test(x.photo || '') ? `<img src="${x.photo}" alt="">` : '<i></i>'}<span><b>${esc(x.title)}</b>${tagOf(x)}<small>${x.date ? fmt(parse(x.date), LONG) : ''}${x.note ? ' · ' + esc(x.note) : ''}</small></span></button></li>`;
    const sub = c.tabs ? (x.status === 'want' ? '' : [x.rating ? '❤️'.repeat(Math.min(5, +x.rating || 0)) : '', when(x.date)].filter(Boolean).join(' · ')) : [when(x.date), x.note ? esc(x.note) : ''].filter(Boolean).join(' · ');
    return `<li><button class="plain lv-it" data-it="${esc(x.id)}"><b>${esc(x.title)}</b>${sub ? `<small>${sub}</small>` : ''}</button></li>`;
  }
  // Folders: a vertical list with pages; tapping one opens it (back arrow + name + edit), with the folders inside it listed the same way
  const pkey = k => `${k}/${fsel[k] || ''}`; // each open folder remembers its own page
  function fRow(k) {
    const open = fById(k, fsel[k]); if (!open) return fList(k);
    const par = up(k, open), over = trail(k, open).slice(0, -1);
    const crumbs = over.length ? `<nav class="lv-crumbs" aria-label="Folders this one is in"><button type="button" class="plain" data-fsel="" data-sec="${esc(k)}">${esc(cfg(k).t)}</button>${over.map(f => `<i aria-hidden="true">›</i><button type="button" class="plain" data-fsel="${esc(f.id)}" data-sec="${esc(k)}">${esc(f.title)}</button>`).join('')}</nav>` : '';
    return crumbs + `<div class="lv-fhead"><button type="button" class="ic" data-fsel="${esc(par?.id || '')}" data-sec="${esc(k)}" aria-label="Back to ${par ? esc(par.title) : 'all folders'}"><svg class="arw l" aria-hidden="true"><use href="#i-arw"/></svg></button><span class="lv-fic" aria-hidden="true"></span><b>${esc(open.title)}</b><button type="button" class="ic" data-fed="${esc(open.id)}" aria-label="Rename, move or delete ${esc(open.title)}">✎</button></div>${fList(k)}`;
  }
  function fList(k) {
    const fs = subs(k, fsel[k]), pk = pkey(k), pages = Math.max(1, Math.ceil(fs.length / FPER)), at = fpage[pk] = Math.min(fpage[pk] || 0, pages - 1);
    const shown = fs.slice(at * FPER, at * FPER + FPER), num = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    return `<div class="lv-fl">${shown.map(f => { const n = entries(k).filter(x => x.folder === f.id).length, m = subs(k, f.id).length;
        return `<button type="button" class="lv-frow" data-fsel="${esc(f.id)}" data-sec="${esc(k)}"><span class="lv-fic" aria-hidden="true"></span><b>${esc(f.title)}</b><small>${[m && num(m, 'folder'), (n || !m) && num(n, 'item')].filter(Boolean).join(' · ')}</small><i aria-hidden="true"><svg class="arw" aria-hidden="true"><use href="#i-arw"/></svg></i></button>`; }).join('')}
      ${pages > 1 ? `<div class="lv-pg"><button type="button" class="ic" data-fpg="${esc(k)}" data-d="-1" aria-label="Previous folders"${at ? '' : ' disabled'}><svg class="arw l" aria-hidden="true"><use href="#i-arw"/></svg></button><span>${at + 1} / ${pages}</span><button type="button" class="ic" data-fpg="${esc(k)}" data-d="1" aria-label="More folders"${at < pages - 1 ? '' : ' disabled'}><svg class="arw" aria-hidden="true"><use href="#i-arw"/></svg></button></div>` : ''}
      <button type="button" class="lv-fnew" data-fnew="${esc(k)}">＋ New folder${fsel[k] ? ' inside' : ''}</button></div>`;
  }

  function renderSetup() {
    const out = outgoing(), inc = incoming();
    const fr = [...social.s.friends].filter(([, f]) => f.status === 'friends').map(([fid]) => fid);
    paint(`<div class="lv-head">${HEARTS}<h2>Love</h2></div>
      ${inc.map(p => `<div class="lv-card lv-inv">${avS(social.s.profiles.get(p.by), 'lg')}<p><b>${esc(fname(p.by))}</b> wants to set you as their partner 💞</p><div><button class="btn sm ok" data-acc="${esc(p.id)}">Accept</button><button class="btn sm" data-dec="${esc(p.id)}">Decline</button></div></div>`).join('')}
      ${out ? `<div class="lv-card lv-inv"><p>Waiting for <b>${esc(fname(partner(out)))}</b> to accept… 💌</p><button class="btn sm" data-dec="${esc(out.id)}">Cancel</button></div>`
        : `<div class="lv-card"><p class="lv-intro">A little shared space for the two of you: movies, games, dates, places to go, date ideas, a bucket list, your docs, letters to open later, a photobooth wall and a Year Wrapped. Pick your partner from your friends; they'll need to accept.</p>
          ${fr.length ? `<div class="lv-pickfr">${fr.map(fid => `<button type="button" class="chip pchip" data-ask="${esc(fid)}">${avS(social.s.profiles.get(fid), 'mini')}${esc(fname(fid))}</button>`).join('')}</div>` : '<p class="hint">Add a friend first.</p>'}</div>`}`);
  }

  view.addEventListener('keydown', e => { if (e.key === 'Escape' && (editing || openK) && !$('dialog[open]')) { if (editing) { setEdit(false); $('#lwEdit')?.focus(); } else home(); } });

  // ---------- Clicks ----------
  const save = async x => { const p = active(); if (!p) return false; try { await social.putLoveItem(p.id, x); return true; } catch (y) { console.warn(y); oops(); return false; } };
  view.addEventListener('click', async e => {
    const t = e.target;
    const askB = t.closest('[data-ask]');
    if (askB) {
      if (active() || outgoing()) return;
      const fid = askB.dataset.ask;
      if (!(await ask(`Ask ${fname(fid)} to be your partner on the Love page?`))) return;
      try { await social.askLove(fid); toast(`Sent to ${fname(fid)} 💌`); } catch (x) { console.warn(x); oops(); }
      return;
    }
    const acc = t.closest('[data-acc]');
    if (acc) { if (active()) return toast('You already have a partner. Remove them first.'); try { await social.acceptLove(acc.dataset.acc); toast('You\'re partners now 💞'); } catch (x) { console.warn(x); oops(); } return; }
    const dec = t.closest('[data-dec]');
    if (dec) { try { await social.endLove(dec.dataset.dec); } catch (x) { console.warn(x); oops(); } return; }
    if (t.closest('#lvEnd')) {
      const p = active(); if (!p) return;
      if (!(await ask(`Remove ${fname(partner(p))} as your partner? This deletes the Love page for both of you, including everything on it.`))) return;
      try { for (const x of items) { if (x.sec === 'letter') await social.delLetter(p.id, x.id); await social.delLoveItem(p.id, x.id); } await social.endLove(p.id); toast('Partner removed'); } catch (x) { console.warn(x); oops(); }
      return;
    }
    if (t.closest('#lwEdit')) return setEdit(!editing), $('#lwEdit').focus();
    if (t.closest('#lwAdd')) { drawLib(); return show(lib); }
    if (t.closest('#lwBack')) return home();
    const rm = t.closest('[data-wrm]');
    if (rm) {
      const { on, off } = layout(), k = rm.dataset.wrm, was = store.prefs.lov, i = on.findIndex(w => w.k === k), next = on[i + 1] || on[i - 1];
      saveLayout(on.filter(w => w.k !== k), [...off, k]); if (next) refocus(next.k, '.rm'); else $('#lwAdd').focus();
      return toast(`${names(k).t} removed. What's in it is kept.`, { label: 'Undo', fn: () => { store.setPrefs({ lov: was || null }); render(); } });
    }
    const rs = t.closest('[data-wrs]');
    if (rs) { const { on, off } = layout(), k = rs.dataset.wrs; saveLayout(on.map(w => (w.k === k ? { k, s: nextSize(w.s) } : w)), off); return refocus(k, '.rs'); }
    const w = t.closest('.lw'); if (w) { if (!editing) openW(w.dataset.k); return; }
    if (booth.click(t) || letters.click(t)) return;
    const cu = t.closest('[data-cuse]'); if (cu) { useCtr(cu.dataset.cuse); return $(`[data-cuse="${CSS.escape(cu.dataset.cuse)}"]`, view)?.focus({ preventScroll: true }); }
    const cc = t.closest('[data-cedt]'); if (cc) return api.counters.open(cc.dataset.cedt);
    if (t.closest('[data-cnew]')) { const p = active(); return p && api.counters.open(null, partner(p), { kind: 'lovers', since: meta()?.since, done: useCtr }); }
    const ce = t.closest('[data-cedit]'); if (ce) return edit('card', items.find(x => x.id === ce.dataset.cedit));
    const wv = t.closest('[data-wv]'); if (wv) { wr.by = wv.dataset.wv; render(); return $(`[data-wv=${wr.by}]`, view)?.focus(); }
    const wn = t.closest('[data-wn]');
    if (wn) {
      const d = +wn.dataset.wn;
      if (wr.by === 'year') wr.y += d; else { const n = new Date(wr.y, wr.m + d, 1); wr.y = n.getFullYear(); wr.m = n.getMonth(); }
      render(); const b = $(`[data-wn="${d}"]`, view); return (b?.disabled ? $(`[data-wn="${-d}"]`, view) : b)?.focus();
    }
    const tb = t.closest('[data-tab]'); if (tb) { tab[tb.dataset.tab] = +tb.dataset.i; return render(); }
    const fs = t.closest('[data-fsel]'); if (fs) { fsel[fs.dataset.sec] = fs.dataset.fsel; pick = null; render(); return ($('.lv-fhead .ic', view) || $('.lv-frow,.lv-fnew', view))?.focus({ preventScroll: true }); }
    const fe = t.closest('[data-fed]'); if (fe) { const f = items.find(x => x.id === fe.dataset.fed); if (f) edit('folder', f); return; }
    const pg = t.closest('[data-fpg]'); if (pg) { fpage[pkey(pg.dataset.fpg)] += +pg.dataset.d; return render(); }
    const fn = t.closest('[data-fnew]'); if (fn) return edit('folder', null, fn.dataset.fnew);
    const ck = t.closest('[data-chk]');
    if (ck) { const x = items.find(i => i.id === ck.dataset.chk); if (x) { const done = !x.done; if (await save({ ...x, done, doneOn: done ? ymd(T.today) : '' }) && done) toast('Ticked off together 💕'); } return; }
    const pl = t.closest('[data-plan]'); if (pl) return toPlans(items.find(x => x.id === pl.dataset.plan));
    const wt = t.closest('[data-went]');
    if (wt) { // the place becomes a date
      const p = active(), x = items.find(i => i.id === wt.dataset.went); if (!p || !x) return;
      const d = { id: lid(), kind: 'date', title: x.title, date: ymd(T.today), note: x.note || '', ...(x.type ? { type: x.type } : {}), by: me(), at: Date.now() };
      try {
        await Promise.all([social.putLoveItem(p.id, d), social.delLoveItem(p.id, x.id)]);
        toast('Moved to Our dates 💕', { label: 'Undo', fn: () => Promise.all([social.putLoveItem(p.id, x), social.delLoveItem(p.id, d.id)]).catch(oops) });
      } catch (y) { console.warn(y); oops(); }
      return;
    }
    const add = t.closest('[data-add]'); if (add) return edit('new', null, add.dataset.add);
    const it = t.closest('[data-it]'); if (it) return edit('item', items.find(x => x.id === it.dataset.it));
    if (t.closest('#lvPickX')) { pick = null; return render(); }
    if (t.closest('#lvSurprise') || t.closest('#lvAgain')) {
      const ideas = entries('idea').filter(x => inF('idea', x) && x.id !== pick);
      pick = ideas.length ? ideas[Math.floor(Math.random() * ideas.length)].id : pick; return render();
    }
    if (t.closest('#lvDid')) { // the idea becomes a date
      const p = active(), x = items.find(i => i.id === pick); if (!p || !x) return;
      try { await social.putLoveItem(p.id, { id: lid(), kind: 'date', title: x.title, date: ymd(T.today), note: '', by: me(), at: Date.now() }); await social.delLoveItem(p.id, x.id); pick = null; toast('Added to your dates 💕'); } catch (y) { console.warn(y); oops(); }
    }
  });

  const booth = initBooth(api, {
    items: () => entries('booth'), look: () => items.find(x => x.id === 'booth-look'), save, render: () => render(), names: () => `${S.user?.name || 'Me'} & ${social.s?.profiles.get(partner(active() || { members: [] }))?.name || 'you'}`,
    del: async id => { const p = active(); if (!p) return false; try { await social.delLoveItem(p.id, id); return true; } catch (y) { console.warn(y); oops(); return false; } },
  });

  // Days worth a letter: the next monthsary and anniversary, your partner's birthday, and a year from now
  function letterDays() {
    const m = meta()?.since, out = [], s = /^\d{4}-\d{2}-\d{2}$/.test(m || '') ? parse(m) : null, after = (from, step) => { for (let i = step; i < 2400; i += step) { const d = addM(from, i); if (d > T.today) return ymd(d); } };
    if (s && s <= T.today) { const mo = after(s, 1), yr = after(s, 12); if (mo && mo !== yr) out.push(['Next monthsary', mo]); if (yr) out.push(['Anniversary', yr]); }
    const p = active(), b = p && social.s?.profiles.get(partner(p))?.bday; // 'MM-DD'
    if (/^\d{2}-\d{2}$/.test(b || '')) { const y = T.today.getFullYear(), at = n => { const d = new Date(n, +b.slice(0, 2) - 1, +b.slice(3)); return d.getMonth() === +b.slice(0, 2) - 1 ? d : new Date(n, 1, 28); }; out.push(['Their birthday', ymd(at(y) > T.today ? at(y) : at(y + 1))]); }
    return [...out, ['In a year', ymd(addM(T.today, 12))]];
  }
  const letters = initLetters(api, {
    me, pair: () => active()?.id || '', partner: () => partner(active() || { members: [] }), list: () => entries('letter'), put: x => save(x), del: id => social.delLoveItem(active().id, id), id: () => lid(), days: letterDays,
  });

  // To go! → Plans: pick a trip (or start one), then the usual plan window opens, filled in
  function toPlans(x) {
    const p = active(); if (!p || !x || !api.trips) return;
    if (api.trips.hasPlan(x.pl)) return api.trips.seePlan(x.pl);
    const kind = PLAN_KIND[x.type] || 'act';
    api.trips.addFrom({ name: (kind === 'food' ? `${x.type} at ${x.title}` : x.title).slice(0, 80), place: x.title, kind, day: x.date || '', url: safeUrl(x.url), note: x.note || '' }, partner(p), ref => {
      const now = active()?.id === p.id && items.find(i => i.id === x.id); // it may have been changed or removed meanwhile
      if (now) save({ ...now, pl: ref });
    });
  }

  // ---------- One dialog for everything: items, folders, custom cards, the day you got together ----------
  const lid = () => newId().replace(/[^A-Za-z0-9]/g, '').slice(0, 20);
  const showOnly = ids => ['#lvName', '#lvEmoji', '#lvType', '#lvUrl', '#lvMv', '#lvFolder', '#lvDateRow', '#lvNote', '#lvPhotoRow', '#lvCtrs'].forEach(s => ($(s).hidden = !ids.includes(s)));
  $('#lvCtrs').addEventListener('click', e => {
    const b = e.target.closest('[data-since]'); if (!b) return;
    $('#lvDate').value = b.dataset.since; $$('#lvCtrs [data-since]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  });
  $('#lvDate').addEventListener('input', () => $$('#lvCtrs [data-since]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.since === $('#lvDate').value))));
  // Type of date: tap one (again to clear it) or type your own
  let type = '';
  const drawType = () => { $('#lvTypes').innerHTML = Object.entries(TYPES).map(([n, i]) => `<button type="button" class="chip" data-ty="${n}" aria-pressed="${n === type}"><span aria-hidden="true">${i}</span> ${n}</button>`).join(''); };
  const setType = (v, typed) => { type = Object.keys(TYPES).find(n => n.toLowerCase() === v.toLowerCase()) || v; if (!typed) $('#lvTypeOwn').value = TYPES[type] ? '' : type; $$('#lvTypes [data-ty]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.ty === type))); };
  drawType();
  $('#lvTypes').addEventListener('click', e => { const b = e.target.closest('[data-ty]'); if (b) setType(b.dataset.ty === type ? '' : b.dataset.ty); });
  $('#lvTypeOwn').addEventListener('input', e => setType(e.target.value.trim(), true));
  function edit(mode, x = null, sec = '') {
    $('#lvErr').textContent = ''; $('#lvDel').hidden = !x; $('#lvDateLbl').textContent = 'Date';
    if (mode === 'meta') {
      ed = { id: 'meta', kind: 'meta', title: '', since: x?.since || '', by: me(), at: x?.at || Date.now() };
      $('#lvTitle').textContent = 'The day you got together'; showOnly(['#lvDateRow']);
      $('#lvDateLbl').textContent = 'We got together on'; $('#lvDate').value = ed.since; $('#lvDate').max = ymd(T.today);
      // Or take the date from one of your day counters (counters with your partner first)
      const pid = partner(active() || { members: [] }), other = c => (c.owner === me() ? c.friend : c.owner);
      const cs = (social.s?.counters || []).filter(c => c.kind !== 'countdown' && /^\d{4}-\d{2}-\d{2}$/.test(c.since || '') && c.since <= ymd(T.today))
        .sort((a, b) => (other(b) === pid) - (other(a) === pid) || a.since.localeCompare(b.since));
      $('#lvCtrs').hidden = !cs.length;
      $('#lvCtrs').innerHTML = cs.length ? '<p class="lbl">Or use a day counter</p>' + cs.map(c => ctrBtn(c, `data-since="${esc(c.since)}"`, c.since === ed.since)).join('') : '';
      $('#lvDel').hidden = true; return show(dlg);
    }
    $('#lvDate').removeAttribute('max');
    if (mode === 'card') {
      ed = x ? { ...x } : { id: lid(), kind: 'card', title: '', emoji: '', by: me(), at: Date.now() };
      $('#lvTitle').textContent = x ? 'Edit card' : 'New card'; showOnly(['#lvName', '#lvEmoji']);
      $('#lvName').value = ed.title; $('#lvName').placeholder = 'Card name (e.g. Restaurants, Songs, Places)'; $('#lvEmoji').value = ed.emoji || '';
      $('#lvDel').textContent = 'Delete card'; show(dlg); return setTimeout(() => $('#lvName').focus(), 50);
    }
    if (mode === 'folder') {
      ed = x ? { ...x } : { id: lid(), kind: 'folder', sec, folder: fsel[sec] || '', title: '', by: me(), at: Date.now() };
      const par = up(ed.sec, ed), where = tree(ed.sec, ed.id).length;
      $('#lvTitle').textContent = x ? 'Edit folder' : par ? `New folder in ${par.title}` : `New folder · ${cfg(ed.sec)?.t || ''}`; showOnly(['#lvName', where && '#lvFolder']);
      $('#lvFolder').innerHTML = fOpts(ed.sec, 'Inside: no other folder', ed.id, 'Inside: '); $('#lvFolder').value = par?.id || '';
      $('#lvName').value = ed.title; $('#lvName').placeholder = FOLDER_PH[ed.sec] || 'Folder name';
      $('#lvDel').textContent = 'Delete folder'; show(dlg); return setTimeout(() => $('#lvName').focus(), 50);
    }
    const k = x ? secOf(x) : sec, c = cfg(k); if (!c) return;
    ed = x ? { ...x } : { id: lid(), kind: BUILT[k] && !c.as ? k : 'item', ...(BUILT[k] && !c.as ? {} : { sec: k }), title: '', date: k === 'wrap' ? wrapDay() : c.date && !c.custom && !c.soon ? ymd(T.today) : '', note: '', rating: 0, status: c.tabs && tab[k] ? 'want' : '', url: '', photo: '', folder: fsel[k] || '', by: me(), at: Date.now() };
    $('#lvTitle').textContent = (x ? 'Edit · ' : '') + c.one;
    const ty = !!(c.type || ed.type); setType(ed.type || ''); // a date that came from To go! keeps its type
    showOnly(['#lvName', ty && '#lvType', (c.url || c.link) && '#lvUrl', c.tabs && '#lvMv', folders(k).length && '#lvFolder', c.date && '#lvDateRow', c.note && '#lvNote', c.photo && '#lvPhotoRow'].filter(Boolean));
    $('#lvName').value = ed.title || ''; $('#lvName').placeholder = c.ph;
    $('#lvFolder').innerHTML = fOpts(k, 'Folder: None');
    $('#lvFolder').value = folders(k).some(f => f.id === ed.folder) ? ed.folder : '';
    $('#lvDate').value = ed.date || ''; if (c.custom) $('#lvDateLbl').textContent = 'Date (optional)'; if (c.soon) $('#lvDateLbl').textContent = 'Planned date (optional)';
    $('#lvNote').value = ed.note || ''; $('#lvUrl').value = ed.url || ''; $('#lvUrl').placeholder = c.link ? 'Map or menu link (optional)' : 'https://docs.google.com/…';
    if (c.tabs) $$('#lvStatus [data-v]').forEach((b, i) => { b.textContent = c.tabs[i]; b.setAttribute('aria-pressed', String(b.dataset.v === (ed.status === 'want' ? 'want' : 'seen'))); });
    $$('#lvRate [data-v]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.v <= (ed.rating || 0))));
    pic = null; drawPhoto();
    $('#lvDel').textContent = 'Delete';
    show(dlg);
  }
  $('#lvStatus').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; ed.status = b.dataset.v === 'want' ? 'want' : 'seen'; $$('#lvStatus [data-v]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); });
  $('#lvRate').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; ed.rating = ed.rating === +b.dataset.v ? 0 : +b.dataset.v; $$('#lvRate [data-v]').forEach(x => x.setAttribute('aria-pressed', String(+x.dataset.v <= ed.rating))); });
  // Photos are cropped, then shrunk to about 640 px so they fit in the database
  let pic = null; // { src, cut } of the photo just added, so it can be cropped again from the original
  const drawPhoto = () => { $('#lvPhotoX').hidden = $('#lvCrop').hidden = !ed.photo; $('#lvPhotoPrev').innerHTML = ed.photo ? `<img src="${esc(ed.photo)}" alt="">` : ''; };
  async function cropPic(src, cut) {
    const mine = ed;
    try { const r = await api.crop(src, { cut }); if (r && mine === ed) { ed.photo = squeeze(r.canvas, 390000, [[640, .72], [560, .6]]); pic = { src, cut: r.cut }; drawPhoto(); } }
    catch (x) { console.warn(x); toast("Couldn't read that photo"); }
  }
  $('#lvCrop').onclick = () => (pic ? cropPic(pic.src, pic.cut) : cropPic(ed.photo));
  $('#lvPhoto').onclick = () => $('#lvPhotoIn').click();
  $('#lvPhotoIn').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f && (!f.type || f.type.startsWith('image/'))) cropPic(f); };
  $('#lvPhotoX').onclick = () => { ed.photo = ''; pic = null; drawPhoto(); };
  $('#lvForm').addEventListener('submit', e => {
    e.preventDefault();
    const p = active(); if (!p) return close(dlg);
    const btn = e.submitter || $('#lvForm [type=submit]'), err = (m, el) => { $('#lvErr').textContent = m; el?.focus(); };
    const put = (x, after) => busy(btn, async () => { if (await save(x)) { close(dlg); after?.(); } });
    const name = $('#lvName').value.trim();
    if (ed.kind === 'meta') {
      const d = $('#lvDate').value; if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d > ymd(T.today)) return err('Pick a date (today or earlier).', $('#lvDate'));
      return put({ ...ed, since: d });
    }
    if (ed.kind === 'card') {
      if (!name) return err('Give the card a name.', $('#lvName'));
      return put({ id: ed.id, kind: 'card', title: name.slice(0, 40), emoji: [...$('#lvEmoji').value.trim()].slice(0, 2).join(''), by: ed.by || me(), at: ed.at || Date.now() });
    }
    if (ed.kind === 'folder') {
      if (!name) return err('Give the folder a name.', $('#lvName'));
      const to = $('#lvFolder').value, f = { kind: 'folder', id: ed.id, sec: ed.sec, folder: tree(ed.sec, ed.id).some(x => x.id === to) ? to : '', title: name.slice(0, 40), by: ed.by || me(), at: ed.at || Date.now() };
      return put(f, () => { fsel[f.sec] = f.id; render(); });
    }
    const k = secOf(ed), c = cfg(k), raw = $('#lvUrl').value.trim(), url = c?.url ? safeUrl(raw) : c?.link && raw ? safeUrl(/^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : 'https://' + raw) : '';
    if (!name && !c?.url) return err(k === 'togo' ? 'Where do you want to go?' : 'Add a name first.', $('#lvName'));
    if ((c?.url || (c?.link && raw)) && !url) return err('Links must start with http:// or https://', $('#lvUrl'));
    const d = /^\d{4}-\d{2}-\d{2}$/.test($('#lvDate').value) ? $('#lvDate').value : '';
    if (c?.need && !d) return err('Pick the date you went.', $('#lvDate'));
    put({ ...ed, title: name.slice(0, 120), url, date: c?.date ? d : '', note: c?.note ? $('#lvNote').value.trim().slice(0, 200) : '', status: c?.tabs ? ed.status || 'seen' : '', ...(c?.type || ed.type ? { type: type.slice(0, 30) } : {}),
      folder: folders(k).some(f => f.id === $('#lvFolder').value) ? $('#lvFolder').value : '' }, () => { if (k === 'wrap') { wr.y = +d.slice(0, 4); wr.m = +d.slice(5, 7) - 1; render(); } }); // show where it landed
  });
  $('#lvDel').onclick = async () => {
    const p = active(); if (!p || !ed) return;
    try {
      if (ed.kind === 'card') { // the card goes with everything on it
        const inside = items.filter(x => x.sec === ed.id);
        if (!(await ask(`Delete the "${ed.title}" card${inside.length ? ` and the ${inside.length} thing${inside.length === 1 ? '' : 's'} on it` : ''}? This can't be undone.`))) return;
        for (const x of inside) await social.delLoveItem(p.id, x.id);
        await social.delLoveItem(p.id, ed.id); close(dlg); return;
      }
      if (ed.kind === 'folder') { // the folder goes; what was in it (folders too) moves out one level
        const k = ed.sec, par = up(k, ed), to = par?.id || '';
        if (!(await ask(`Delete the folder "${ed.title}"? What's inside ${par ? `moves to "${par.title}"` : 'stays, just outside the folder'}.`))) return;
        for (const x of items.filter(i => i.folder === ed.id)) await social.putLoveItem(p.id, { ...x, folder: to });
        await social.delLoveItem(p.id, ed.id); fsel[k] = to; close(dlg); render(); return;
      }
      const gone = { ...ed }, lid = p.id;
      await social.delLoveItem(lid, gone.id); close(dlg);
      toast(`“${gone.title || 'It'}” deleted`, { label: 'Undo', fn: () => social.putLoveItem(lid, gone).catch(oops) });
    } catch (x) { console.warn(x); oops(); }
  };

  // The day we got together, for monthsary and anniversary notices
  const since = () => { const p = active(), s = meta()?.since; return p && s ? { other: partner(p), since: s } : null; };

  // The + menu: this month's photobooth
  const addPhoto = () => { if (!active()) return; openK = 'booth'; render(); scrollTo(0, 0); booth.now(); };

  // Search: the lists by name, then what's in them (title, note, type, link, its folders and its day)
  function find(w, all) {
    if (!social.on || !active()) return [];
    const open = (k, x) => { api.setSec('love'); openK = k; if (x) { fsel[k] = folders(k).some(f => f.id === x.folder) ? x.folder : ''; tab[k] = x.status === 'want' ? 1 : 0; } last = ''; render(); scrollTo(0, 0); const el = x && $(`[data-it="${CSS.escape(x.id)}"]`, view); if (el) { el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); } };
    const day = d => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? fmt(parse(d), { month: 'short', day: 'numeric', year: 'numeric' }) : ''), out = [];
    for (const k of every()) if (k !== 'days' && k !== 'ctr') { const c = names(k); if (all(w, c.t, 'love page')) out.push({ key: 'lv:' + k, ic: c.i, t: c.t, sub: 'Love page', rank: 0, go: () => open(k) }); }
    for (const x of items) {
      if (x.kind === 'card' || x.kind === 'meta') continue;
      const k = secOf(x), c = names(k); if (!c) continue;
      if (x.kind === 'folder') { if (all(w, x.title)) out.push({ key: 'lv:' + x.id, ic: '📁', t: x.title, sub: `Folder in ${c.t}`, rank: 1, go: () => open(k, { folder: x.id }) }); continue; }
      if (k === 'booth') { const m = day(x.date); if (x.photo && all(w, 'photobooth', x.note, m)) out.push({ key: 'lv:' + x.id, ic: c.i, t: x.note || 'Photobooth', sub: `${c.t} · ${fmt(parse(x.date), { month: 'long', year: 'numeric' })}`, rank: 2, go: () => open(k) }); continue; }
      const d = day(x.date), fs = trail(k, fById(k, x.folder)).map(f => f.title), t = x.title || hostOf(x.url || '');
      if (!all(w, t, c.t, x.note, x.type, x.url && hostOf(x.url), d, ...fs)) continue;
      const sub = [c.tabs && x.status === 'want' ? c.tabs[1] : c.t, d, c.check && x.done ? 'Done' : '', fs.length ? '📁 ' + fs.join(' › ') : ''].filter(Boolean).join(' · ');
      out.push({ key: 'lv:' + x.id, ic: c.i, t, sub, rank: all(w, t) ? 1 : 2, at: x.date || '', go: () => { if (k === 'wrap') { wr.y = +x.date.slice(0, 4); wr.m = +x.date.slice(5, 7) - 1; } open(k, x); } });
    }
    return out.sort((a, b) => a.rank - b.rank || (b.at || '').localeCompare(a.at || ''));
  }

  return { render, since, find, remind: () => { if (active()) letters.remind(); }, paired: () => social.on && !!active(), addPhoto, home() { openK = ''; editing = false; homeY = 0; booth.home(); }, stop() { unsub?.(); unsub = null; pairOn = ''; items = []; openK = ''; editing = false; last = ''; } };
}
