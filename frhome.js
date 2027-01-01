// The Friends page's first screen, made of widgets: your friends, adding one, your status, day counters, activity and more.
// Requests waiting for you sit on top of them. Each widget opens its full page (the [data-fp] parts in index.html, filled in by app.js, people.js and counters.js).
// app.js has the friends and the windows and hands them over as F; this file draws the widgets and switches pages.
// Your arrangement is synced: prefs.frw { on: [{ k, s: small | wide | medium | large }] }
import { store } from './store.js';
import { initGrid, nextSize, SIZES, sizeOf, ZN, fitRows, tools, seg } from './widgets.js';
import { $, $$, esc, avS, STATUS, STEMO } from './util.js';

const W = {
  list: { t: 'Your friends', i: '👥', d: 'Everyone and their status; tap someone to open their card' },
  add: { t: 'Add a friend', i: '➕', d: 'Search a username, or send your link or QR code' },
  you: { t: 'Your status', i: '💬', d: 'What friends see about you, changed in one tap' },
  ctr: { t: 'Day counters', i: '💞', d: 'Days together, countdowns and monthsaries' },
  act: { t: 'Activity', i: '🎉', d: 'What friends finished, and you too' },
  bd: { t: 'Birthdays', i: '🎂', d: 'Whose birthday is next' },
  cir: { t: 'Circles', i: '◎', d: 'Groups you can share with in one tap' },
};
const START = [['list', 'large'], ['add', 'wide'], ['you', 'wide'], ['ctr', 'medium'], ['act', 'medium'], ['bd', 'wide'], ['cir', 'wide']];
const PAGES = { list: 'Your friends', act: 'Activity', ctr: 'Day counters', bd: 'Birthdays', cir: 'Circles', you: 'Your status' };
const QUICK = ['free', 'studying', 'busy', 'inclass', 'dnd', 'away']; // the status buttons
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const PLUS = '<svg aria-hidden="true"><use href="#i-plus"/></svg>', QR = '<svg aria-hidden="true"><use href="#i-qr"/></svg>';

export function initFriendsHome(api, F) {
  const { show, close, toast } = api, root = $('#friends'), view = $('#frHome'), full = $('#frPage');
  let last = '', editing = false, page = '', homeY = 0;

  // ---------- Your arrangement ----------
  function layout() {
    const seen = new Set();
    return (store.prefs.frw?.on || START.map(([k, s]) => ({ k, s }))).filter(w => w && Object.hasOwn(W, w.k) && !seen.has(w.k) && seen.add(w.k)).map(w => ({ k: w.k, s: sizeOf(w.s) }));
  }
  const save = l => { store.setPrefs({ frw: { on: l.map(({ k, s }) => ({ k, s })) } }); render(); };
  const change = (k, s) => save(layout().map(w => (w.k === k ? { k, s } : w)));
  const undo = (was, msg) => toast(msg, { label: 'Undo', fn: () => { store.setPrefs({ frw: was }); render(); } });
  const refocus = (k, sel) => $(`.hw[data-k="${k}"] ${sel}`, view)?.focus({ preventScroll: true });
  const grid = initGrid(view, {
    editing: () => editing,
    start: () => { // no redraw while it's held
      editing = true; last = ''; $('.td-home', view).classList.add('editing'); $('#rwEdit').textContent = 'Done';
      $$('.hw-in', view).forEach(e => { e.inert = true; });
    },
    save: (keys, focus) => { const l = layout(); last = ''; save(keys.map(k => l.find(w => w.k === k)).filter(Boolean)); if (focus) refocus(focus, '.hw-ed'); },
  });

  // ---------- Widgets ----------
  const head = (k, t = W[k].t) => `<button type="button" class="plain hw-h" data-frgo="${k}"><h3>${t}</h3><svg class="arw" aria-hidden="true"><use href="#i-arw"/></svg></button>`;
  const none = (x, act = '') => `<div class="hw-none fw-none"><p>${x}</p>${act}</div>`;
  const list = (k, rows, empty) => `${head(k)}<div class="hw-rows">${rows.join('') || empty}</div><button type="button" class="plain hw-more" data-frgo="${k}" hidden></button>`;
  const small = (k, main, sub) => `<span class="lw-t">${W[k].t}</span>${main}<span class="lw-s">${sub}</span>`;
  const row = (attr, av, t, sub, end = '') => `<div class="rw-m"><button type="button" class="plain rw-o" ${attr}>${av}<span><b>${t}</b><small>${sub}</small></span></button>${end}</div>`;

  // Each gives { h: what's inside, page: where a tap on the whole widget leads (none: only what's inside can be tapped) }
  const DRAW = {
    list(z) {
      const l = F.friends();
      if (z === 'small') return { h: small('list', `<span class="lw-n">${l.length}</span>`, l.length ? l.slice(0, 3).map(f => esc(f.p.name)).join(', ') : 'Tap to add one'), page: 'list' };
      return { h: list('list', l.map(f => row(`data-card="${esc(f.fid)}"`, avS(f.p), esc(f.p.name), esc(f.sub))), none('Friends you add show here.')) };
    },
    add(z) {
      const b = (at, ic, t) => `<button type="button" class="btn fw-add" ${at}>${ic}<span>${t}</span></button>`;
      return { h: `<div class="fw-adds">${b('data-frfind', PLUS, 'Add a friend')}${z === 'small' ? '' : b('data-frinv', QR, 'Share my link')}</div>`, cls: ' fw-quick' };
    },
    you(z) {
      const y = F.you();
      if (z === 'small') return { h: small('you', `<span class="hw-nm">${esc(y.st || 'No status')}</span>`, y.st ? 'Tap to change it' : 'Tap to set one'), page: 'you' };
      const st = (z === 'large' ? QUICK : QUICK.slice(0, 3)).map(k => `<button type="button" class="chip rw-st" data-frst="${k}" aria-pressed="${y.key === k}"><span aria-hidden="true">${STEMO[k]}</span> ${esc(STATUS[k])}</button>`).join('');
      const me = `<div class="rw-you">${y.av}<span><b>${esc(y.st || 'No status set')}</b><small>${esc(y.sub || 'Friends see this next to your name')}</small></span></div>`;
      return { h: `${head('you')}${me}<div class="rw-sts" role="group" aria-label="Set your status">${st}</div>` };
    },
    ctr(z) {
      const l = F.counters();
      if (z === 'small') return { h: l.length ? small('ctr', `<span class="hw-nm">${esc(l[0].n)}</span>`, `${esc(l[0].t)}`) : small('ctr', '<span class="lw-n">💞</span>', 'Count your days together'), page: 'ctr' };
      return { h: list('ctr', l.map(c => row(`data-frctr="${esc(c.id)}"`, `<i class="rw-e" aria-hidden="true">${esc(c.emo)}</i>`, esc(c.n), esc(c.t))),
        none('Count your days as friends, or down to something.', F.friends().length ? '<button type="button" class="btn sm" data-frctr="">New counter</button>' : '')) };
    },
    act(z) {
      const l = F.acts();
      if (z === 'small') return { h: l.length ? small('act', `<span class="hw-nm">${esc(l[0].t)}</span>`, `${esc(l[0].who)} · ${l[0].when}`) : small('act', '<span class="hw-nm">Nothing yet</span>', 'What friends finish'), page: 'act' };
      return { h: list('act', l.map(a => row('data-frgo="act"', avS(a.p), esc(a.t), `${esc(a.who)} finished it ${a.when}`)), none('When friends who share with you finish something, you can cheer for them here.')) };
    },
    bd(z) {
      const l = F.bdays(), when = b => (b.n === 0 ? 'Today! 🎉' : b.n === 1 ? 'Tomorrow' : `in ${b.n} days`);
      if (z === 'small') return { h: l.length ? small('bd', `<span class="hw-nm">${esc(l[0].p.name)}</span>`, `${l[0].day} · ${when(l[0])}`) : small('bd', '<span class="lw-n">🎂</span>', 'None yet'), page: 'bd' };
      return { h: list('bd', l.map(b => row(`data-card="${esc(b.fid)}"`, avS(b.p), esc(b.p.name), `${b.day} · ${when(b)}`,
        z === 'large' && !b.has ? `<button type="button" class="btn sm" data-bd="${esc(b.fid)}" aria-label="Add ${esc(b.p.name)}'s birthday to my calendar">+ Calendar</button>` : '')), none('Friends who set their birthday in Settings show here.')) };
    },
    cir(z) {
      const l = F.circles();
      if (z === 'small') return { h: l.length ? small('cir', `<span class="lw-n">${l.length}</span>`, l.map(c => esc(c.name)).join(', ')) : small('cir', '<span class="lw-n">◎</span>', 'Make your first group'), page: 'cir' };
      return { h: list('cir', l.map(c => row(`data-cid="${esc(c.id)}"`, '<i class="rw-e" aria-hidden="true">◎</i>', esc(c.name), plural(c.members.length, 'friend'))), none('Barkada, groupmates, family: share with all of them at once.', '<button type="button" class="btn sm" data-cid="">New circle</button>')) };
    },
  };
  function tile({ k, s: z }) {
    const x = DRAW[k](z), cls = `hw-in${x.cls || ''}`, off = editing ? ' inert' : '';
    return `<section class="fin-card lw hw fw rw ${z}" data-k="${k}">${x.page ? `<button type="button" class="plain ${cls}" data-frgo="${x.page}"${off}>${x.h}</button>` : `<div class="${cls}"${off}>${x.h}</div>`}${tools(k, W[k].t, z)}</section>`;
  }

  const ro = new ResizeObserver(() => fitRows(view));
  function render() {
    if (root.hidden) { editing = false; return; }
    const on = F.on(), pg = on ? page : 'you'; // friends need sync; only your own card works without it
    view.hidden = !!pg; full.hidden = !pg;
    if (pg) {
      for (const e of $$('[data-fp]', full)) e.hidden = e.dataset.fp !== pg;
      $('#frPT').textContent = on ? PAGES[pg] : 'Friends'; $('#frBack').hidden = !on; last = ''; return;
    }
    if (grid.busy()) return; // a widget is in the air; dropping it draws the page again
    const req = F.requests(), fresh = !editing && !store.prefs.frw && !F.friends().length, l = fresh ? [{ k: 'you', s: 'wide' }] : layout();
    const html = `<div class="lw-home td-home td fw-home rw-home${editing ? ' editing' : ''}"><div class="fin-head"><h2>Friends</h2>${fresh ? '' : `<button type="button" class="btn sm" id="rwEdit" aria-pressed="${editing}">${editing ? 'Done' : 'Edit'}</button>`}</div>`
      + (req ? `<section class="fin-card rw-req" aria-label="Friend requests"><h3>Friend requests</h3><div class="frow-list">${req}</div></section>` : '')
      + '<p class="hint lw-tip">Hold and drag to move. Tap a widget to change it, − removes it. The corner changes its size.</p>'
      + (fresh ? `<section class="fin-card td-new td-empty"><p class="rw-hi" aria-hidden="true">👋</p><h3>Add your first friend</h3><p>See each other's tasks, do things together and count your days.</p><div><button type="button" class="btn sm ok" data-frfind>Search a username</button><button type="button" class="btn sm" data-frinv>Share my link</button></div>${F.waiting() ? `<p class="hint">Waiting for ${esc(F.waiting())} to accept.</p>` : ''}</section>` : '')
      + (l.length ? `<div class="lw-grid">${l.map(tile).join('')}</div>` : `<p class="td-none td-bare">No widgets here. ${editing ? 'Add one below.' : 'Tap Edit, then Add widget.'}</p>`)
      + '<button type="button" class="lv-newcard lw-add" id="rwAdd">＋ Add widget</button>'
      + (fresh ? '' : `<nav class="fw-pages" aria-label="Friends pages">${[['list', '👥 All friends'], ['ctr', '💞 Day counters'], ['act', '🎉 Activity'], ['bd', '🎂 Birthdays'], ['cir', '◎ Circles']].map(([p, t]) => `<button type="button" class="btn sm" data-frgo="${p}">${t}</button>`).join('')}</nav>`) + '</div>';
    if (html === last && view.firstChild) return;
    last = html; const a = document.activeElement, inside = view.contains(a), id = inside && a.id;
    const back = inside && ['card', 'acc', 'frst', 'frctr', 'cid', 'wed', 'wrs', 'frgo'].map(k => a.dataset[k] && `[data-${k}="${CSS.escape(a.dataset[k])}"]`).find(Boolean);
    view.innerHTML = html; fitRows(view); ro.disconnect(); $$('.hw-rows', view).forEach(e => ro.observe(e));
    (back ? $(back, view) : id ? document.getElementById(id) : null)?.focus({ preventScroll: true });
  }

  // ---------- Pages ----------
  function go(p) {
    if (!page) homeY = scrollY;
    page = Object.hasOwn(PAGES, p) ? p : ''; editing = false; F.render(); scrollTo(0, page ? 0 : homeY);
    if (page) $('#frBack').focus({ preventScroll: true });
  }
  function back() { const was = page; go(''); refocus(was, 'button'); }

  // ---------- Add widget, and one widget's settings ----------
  const lib = $('#rwDlg'), ed = $('#rwEd'); let edK = '';
  function drawLib() {
    const l = layout(), miss = Object.keys(W).filter(k => !l.some(w => w.k === k));
    $('#rwList').innerHTML = miss.map(k => `<li><span aria-hidden="true">${W[k].i}</span><div><b>${W[k].t}</b><small>${W[k].d}</small></div><button type="button" class="btn sm" data-wadd="${k}" aria-label="Add ${W[k].t}">Add</button></li>`).join('');
    $('#rwNone').hidden = !!miss.length; $('#rwReset').hidden = !store.prefs.frw;
  }
  lib.addEventListener('click', e => {
    const a = e.target.closest('[data-wadd]');
    if (a) { const k = a.dataset.wadd; save([...layout(), { k, s: START.find(([x]) => x === k)[1] }]); drawLib(); ($('[data-wadd]', lib) || $('[data-close]', lib)).focus(); return; }
    if (e.target.closest('#rwReset')) { const was = store.prefs.frw; store.setPrefs({ frw: null }); render(); close(lib); undo(was, 'Back to how it started'); }
  });
  function drawEd() {
    const w = layout().find(x => x.k === edK); if (!w) return close(ed);
    $('#rwEdT').textContent = W[edK].t; $('#rwEdD').textContent = W[edK].d + '.';
    $('#rwEdB').innerHTML = seg('size', 'Size', SIZES.map(z => [z, ZN[z]]), w.s);
  }
  ed.addEventListener('click', e => {
    const b = e.target.closest('[data-set]');
    if (b) { change(edK, b.dataset.v); drawEd(); $(`[data-v="${b.dataset.v}"]`, ed)?.focus(); }
    else if (e.target.closest('#rwRm')) { close(ed); remove(edK); }
  });
  function remove(k) {
    const was = store.prefs.frw || null, l = layout(), i = l.findIndex(w => w.k === k), next = l[i + 1] || l[i - 1];
    save(l.filter(w => w.k !== k)); if (next) refocus(next.k, '.hw-ed'); else $('#rwAdd')?.focus();
    undo(was, `${W[k].t} removed`);
  }

  // Accepting a request, opening someone's card and birthdays are app.js's
  root.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (b.id === 'rwEdit') { editing = !editing; render(); $('#rwEdit').focus({ preventScroll: true }); }
    else if (b.id === 'rwAdd') { drawLib(); show(lib); }
    else if (b.id === 'frBack') back();
    else if (d.wrm) remove(d.wrm);
    else if (d.wrs) { navigator.vibrate?.(8); change(d.wrs, nextSize(layout().find(x => x.k === d.wrs).s)); }
    else if (d.wed) { edK = d.wed; drawEd(); show(ed); }
    else if (editing && b.closest('.hw')) { /* only the tools work while arranging */ }
    else if (d.frgo) go(d.frgo);
    else if ('frfind' in d) { go('list'); $('#fSearch').q.focus(); }
    else if ('frinv' in d) F.invite();
    else if (d.frst) { navigator.vibrate?.(8); F.setStatus(b.getAttribute('aria-pressed') === 'true' ? '' : d.frst); }
    else if ('frctr' in d) F.openCounter(d.frctr);
    else if ('cid' in d && view.contains(b)) F.openCircle(d.cid);
  });
  root.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || (!editing && !page) || !F.on() || $('dialog[open]')) return;
    if (editing) { editing = false; render(); $('#rwEdit')?.focus(); } else back();
  });
  return { render, go, home() { page = ''; homeY = 0; editing = false; last = ''; } };
}
