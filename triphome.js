// A trip's first screen on the Plans page, made of widgets: what's next, the days, packing, costs and more. Each one opens its full page.
// trips.js has the trip and the windows and hands them over as F; this file only draws them.
// Your arrangement is the same for every trip, synced, and only yours: prefs.trpw { on: [{ k, s: small | wide | medium | large }] }
import { store } from './store.js';
import { initGrid, nextSize, SIZES, sizeOf, ZN, fitRows, tools, seg } from './widgets.js';
import { $, $$, esc } from './util.js';

const W = {
  next: { t: 'Next up', i: '⏭️', d: 'Your next plan, with a button to its place on the map' },
  days: { t: 'Days', i: '🗓', d: 'Each day\'s plans, in order' },
  count: { t: 'Countdown', i: '⏳', d: 'Days to go, or which day you\'re on' },
  cost: { t: 'Costs', i: '💸', d: 'What the trip adds up to, and who owes whom' },
  pack: { t: 'Packing', i: '🎒', d: 'Tick things off as you pack' },
  who: { t: 'Who\'s going', i: '👥', d: 'Everyone on the trip' },
  notes: { t: 'Bookings', i: '📝', d: 'What\'s booked, and your notes' },
};
const START = [['next', 'wide'], ['days', 'large'], ['pack', 'medium'], ['count', 'small'], ['cost', 'small'], ['who', 'small'], ['notes', 'small']];
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function initTripHome(api, F, view) {
  const { show, close, toast } = api;
  let last = '', editing = false;

  // ---------- Your arrangement ----------
  function layout() {
    const seen = new Set();
    return (store.prefs.trpw?.on || START.map(([k, s]) => ({ k, s }))).filter(w => w && Object.hasOwn(W, w.k) && !seen.has(w.k) && seen.add(w.k)).map(w => ({ k: w.k, s: sizeOf(w.s) }));
  }
  const save = l => { store.setPrefs({ trpw: { on: l.map(({ k, s }) => ({ k, s })) } }); F.render(); };
  const change = (k, s) => save(layout().map(w => (w.k === k ? { k, s } : w)));
  const undo = (was, msg) => toast(msg, { label: 'Undo', fn: () => { store.setPrefs({ trpw: was }); F.render(); } });
  const refocus = (k, sel) => $(`.hw[data-k="${k}"] ${sel}`, view)?.focus({ preventScroll: true });
  const grid = initGrid(view, {
    editing: () => editing,
    start: () => { // no redraw while it's held
      editing = true; last = ''; $('.td-home', view).classList.add('editing'); const b = $('#pwEdit'); if (b) b.textContent = 'Done';
      $$('.hw-in', view).forEach(e => { e.inert = true; });
    },
    save: (keys, focus) => { const l = layout(); last = ''; save(keys.map(k => l.find(w => w.k === k)).filter(Boolean)); if (focus) refocus(focus, '.hw-ed'); },
  });

  // ---------- Widgets ----------
  const head = (k, t = W[k].t) => `<button type="button" class="plain hw-h" data-tpage="${k}"><h3>${t}</h3><svg class="arw" aria-hidden="true"><use href="#i-arw"/></svg></button>`;
  const none = (x, act = '') => `<div class="hw-none fw-none"><p>${x}</p>${act}</div>`;
  const list = (k, rows, empty, before = '') => `${head(k)}${before}<div class="hw-rows">${rows.join('') || empty}</div><button type="button" class="plain hw-more" data-tpage="${k}" hidden></button>`;
  const small = (k, main, sub, extra = '') => `<span class="lw-t">${W[k].t}</span>${main}${extra}<span class="lw-s">${sub}</span>`;
  const row = p => `<div class="pf-row td-row${p.past ? ' past' : ''}"><button type="button" class="plain pf-t" data-pedit="${esc(p.id)}"><b>${p.ic} ${esc(p.name)}</b><small>${p.time}${p.place ? ' · ' + esc(p.place) : ''}</small></button></div>`;
  const tick = x => `<button type="button" class="plain tw-pk" role="checkbox" aria-checked="${!!x.done}" data-pk="${esc(x.id)}"><i aria-hidden="true">${x.done ? '✓' : ''}</i><span>${esc(x.t)}</span></button>`;

  // Each gives { h: what's inside, page: where a tap on the whole widget leads (none: only what's inside can be tapped) }
  const DRAW = {
    next(z) {
      const x = F.next();
      if (!x) return z === 'small' ? { h: small('next', '<span class="hw-nm">Nothing yet</span>', F.over() ? 'The trip is over' : 'Add a plan'), page: 'days' }
        : { h: `${head('days', 'Next up')}${none(F.over() ? 'This trip is over. Hope it was a good one!' : F.total() ? 'Nothing else planned.' : 'Your next plan shows here.')}` };
      if (z === 'small') return { h: small('next', `<span class="hw-nm">${x.ic} ${esc(x.name)}</span>`, x.when), page: 'days' };
      const then = z === 'wide' ? '' : F.ahead(z === 'large' ? 4 : 2).filter(p => p.id !== x.id).map(row).join('');
      return { h: `${head('days', x.now ? 'Happening now' : 'Next up')}<div class="tw-next"><button type="button" class="plain td-next" data-pedit="${esc(x.id)}"><b>${x.ic} ${esc(x.name)}</b><span>${x.when}${x.place ? ' · ' + esc(x.place) : ''}</span></button>${x.map}</div>${then ? `<div class="hw-rows">${then}</div><button type="button" class="plain hw-more" data-tpage="days" hidden></button>` : ''}` };
    },
    days(z) {
      const d = F.day();
      if (z === 'small') return { h: small('days', `<span class="lw-n">${F.days()}<i> day${F.days() === 1 ? '' : 's'}</i></span>`, F.total() ? plural(F.total(), 'plan') : 'No plans yet'), page: 'days' };
      const empty = none(`Nothing planned for Day ${d.n} yet.`, z === 'wide' ? '' : `<button type="button" class="btn sm" data-tpq>Add a plan</button>`);
      return { h: list('days', d.plans.map(row), empty, z === 'wide' ? '' : F.tabs(false)).replace('<h3>Days</h3>', `<h3>${z === 'wide' ? `Day ${d.n} · ${d.label}` : 'Days'}</h3>`) };
    },
    count(z) {
      const c = F.count(), u = z === 'small' ? c.u?.replace(' to go', '') : c.u, n = `<span class="lw-n">${c.n}${u ? `<i> ${u}</i>` : ''}</span>`;
      if (z === 'small') return { h: small('count', n, c.sub), page: 'set' };
      return { h: `<h3>Countdown</h3><div class="tw-big">${n}<span class="lw-s">${c.sub}</span></div>`, page: 'set' };
    },
    cost(z) {
      const c = F.cost();
      if (!c.n) return { h: z === 'small' ? small('cost', '<span class="hw-nm">No costs yet</span>', 'Add one to a plan') : `<h3>Costs</h3>${none('Add a cost to any plan, and the trip\'s total shows here.')}`, page: 'cost' };
      const n = `<span class="lw-n fw-n" style="--l:${Math.max(5, c.total.length)}">${c.total}</span>`, sub = c.owe ? c.owe : c.each ? `${c.each} each, split evenly` : plural(c.n, 'plan') + ' with a cost';
      if (z === 'small') return { h: small('cost', n, sub), page: 'cost' };
      const rows = `<span class="lw-rows fw-sums">${c.kinds.slice(0, z === 'large' ? 6 : 3).map(k => `<span><b>${k.ic} ${k.name}</b><small>${k.amt}</small></span>`).join('')}</span>`;
      return z === 'wide' ? { h: `<h3>Costs</h3><span class="hw-tx">${n}<span class="lw-s">${sub}</span></span>${rows}`, page: 'cost', cls: ' hw-two' } : { h: `<h3>Costs</h3>${n}<span class="lw-s">${sub}</span>${rows}`, page: 'cost' };
    },
    pack(z) {
      const l = F.pack(), done = l.filter(x => x.done).length;
      if (z === 'small') return { h: l.length ? small('pack', `<span class="lw-n">${done}<i> of ${l.length}</i></span>`, done === l.length ? 'All packed 🎉' : 'packed', `<span class="fin-bar" aria-hidden="true"><i style="width:${done / l.length * 100}%"></i></span>`) : small('pack', '<span class="lw-n">🎒</span>', 'Start your list'), page: 'pack' };
      const say = l.length ? `<span class="lw-s">${done === l.length ? 'All packed 🎉' : `${done} of ${l.length} packed`}</span>` : '';
      return { h: list('pack', [...l].sort((a, b) => !!a.done - !!b.done).map(tick), none('Nothing on the list yet.', z === 'wide' ? '' : '<button type="button" class="btn sm" data-tpage="pack">Start packing</button>'), z === 'wide' ? '' : say) };
    },
    who(z) {
      const l = F.who(), av = l.slice(0, z === 'small' ? 4 : 8).map(m => m.av).join(''), sub = F.invited() ? `${F.invited()} invited` : l.length > 1 ? esc(l.filter(m => !m.me).map(m => m.name).join(', ')) : F.canInvite() ? 'Tap to invite friends' : 'Your own trip';
      if (z === 'small' || z === 'wide') return { h: small('who', `<span class="hw-nm tw-av">${av}</span>`, l.length > 1 ? `${l.length} going · ${sub}` : `Just you · ${sub}`), page: 'who' };
      return { h: list('who', l.map(m => `<div class="tw-m">${m.av}<span><b>${esc(m.name)}</b><small>${m.owner ? 'Made the trip' : 'Can add plans'}</small></span></div>`), '') };
    },
    notes(z) {
      const b = F.booked(), n = F.notes();
      if (z === 'small') return { h: small('notes', b.length ? `<span class="lw-n">${b.length}<i> booked</i></span>` : '<span class="hw-nm">Nothing booked</span>', n ? esc(n.split('\n')[0]) : 'Codes, address, contacts'), page: 'notes' };
      return { h: list('notes', b.map(row), none(n ? 'No plan is marked Booked yet.' : 'Keep booking codes, the hotel address and contacts here.')) + (n && z !== 'wide' ? `<p class="tw-note">${esc(n)}</p>` : '') };
    },
  };

  function tile({ k, s: z }) {
    const x = DRAW[k](z), cls = `hw-in${x.cls || ''}`, off = editing ? ' inert' : '';
    return `<section class="fin-card lw hw fw tw ${z}" data-k="${k}">${x.page ? `<button type="button" class="plain ${cls}" data-tpage="${x.page}"${off}>${x.h}</button>` : `<div class="${cls}"${off}>${x.h}</div>`}${tools(k, W[k].t, z)}</section>`;
  }

  const ro = new ResizeObserver(() => fitRows(view));
  // before: the trip's title, quick add and checklist, drawn by trips.js
  function render(before) {
    if (grid.busy()) return; // a widget is in the air; dropping it draws the page again
    const l = layout();
    const html = `<div class="lw-home td-home td fw-home tw-home${editing ? ' editing' : ''}">${before}<p class="hint lw-tip">Hold and drag to move. Tap a widget to change it, − removes it. The corner changes its size. Only you see this arrangement.</p>`
      + (l.length ? `<div class="lw-grid">${l.map(tile).join('')}</div>` : `<p class="td-none td-bare">No widgets here. ${editing ? 'Add one below.' : 'Tap Edit, then Add widget.'}</p>`)
      + '<button type="button" class="lv-newcard lw-add" id="pwAdd">＋ Add widget</button>'
      + `<nav class="fw-pages" aria-label="This trip's pages">${[['days', '🗓 Days'], ['pack', '🎒 Packing'], ['cost', '💸 Costs'], ['notes', '📝 Bookings'], ['who', '👥 People'], ['set', '⚙️ Trip details']].map(([p, t]) => `<button type="button" class="btn sm" data-tpage="${p}">${t}</button>`).join('')}</nav></div>`;
    if (html === last && view.firstChild) return;
    last = html; const a = document.activeElement, inside = view.contains(a), id = inside && a.id, scroll = $('.tp-tabs', view)?.scrollLeft;
    const back = inside && ['pk', 'pedit', 'tday', 'wed', 'wrs', 'tpage'].map(k => a.dataset[k] && `[data-${k}="${CSS.escape(a.dataset[k])}"]`).find(Boolean), at = id && a.selectionStart;
    view.innerHTML = html; fitRows(view); ro.disconnect(); $$('.hw-rows', view).forEach(e => ro.observe(e));
    const tabs = $('.tp-tabs', view); if (tabs && scroll != null) tabs.scrollLeft = scroll;
    const to = back ? $(back, view) : id ? document.getElementById(id) : null; to?.focus({ preventScroll: true });
    if (at != null && to?.setSelectionRange) try { to.setSelectionRange(at, at); } catch {}
  }

  // ---------- Add widget, and one widget's settings ----------
  const lib = $('#pwDlg'), ed = $('#pwEd'); let edK = '';
  function drawLib() {
    const l = layout(), miss = Object.keys(W).filter(k => !l.some(w => w.k === k));
    $('#pwList').innerHTML = miss.map(k => `<li><span aria-hidden="true">${W[k].i}</span><div><b>${W[k].t}</b><small>${W[k].d}</small></div><button type="button" class="btn sm" data-wadd="${k}" aria-label="Add ${W[k].t}">Add</button></li>`).join('');
    $('#pwNone').hidden = !!miss.length; $('#pwReset').hidden = !store.prefs.trpw;
  }
  lib.addEventListener('click', e => {
    const a = e.target.closest('[data-wadd]');
    if (a) { const k = a.dataset.wadd; save([...layout(), { k, s: START.find(([x]) => x === k)[1] }]); drawLib(); ($('[data-wadd]', lib) || $('[data-close]', lib)).focus(); return; }
    if (e.target.closest('#pwReset')) { const was = store.prefs.trpw; store.setPrefs({ trpw: null }); F.render(); close(lib); undo(was, 'Back to how it started'); }
  });
  function drawEd() {
    const w = layout().find(x => x.k === edK); if (!w) return close(ed);
    $('#pwEdT').textContent = W[edK].t; $('#pwEdD').textContent = W[edK].d + '.';
    $('#pwEdB').innerHTML = seg('size', 'Size', SIZES.map(z => [z, ZN[z]]), w.s);
  }
  ed.addEventListener('click', e => {
    const b = e.target.closest('[data-set]');
    if (b) { change(edK, b.dataset.v); drawEd(); $(`[data-v="${b.dataset.v}"]`, ed)?.focus(); }
    else if (e.target.closest('#pwRm')) { close(ed); remove(edK); }
  });
  function remove(k) {
    const was = store.prefs.trpw || null, l = layout(), i = l.findIndex(w => w.k === k), next = l[i + 1] || l[i - 1];
    save(l.filter(w => w.k !== k)); if (next) refocus(next.k, '.hw-ed'); else $('#pwAdd')?.focus();
    undo(was, `${W[k].t} removed`);
  }

  // Clicks that arrange the page; true when handled (trips.js does the rest)
  function click(b, d) {
    if (b.id === 'pwEdit') { editing = !editing; F.render(); }
    else if (b.id === 'pwAdd') { drawLib(); show(lib); }
    else if (d.wrm) remove(d.wrm);
    else if (d.wrs) { navigator.vibrate?.(8); change(d.wrs, nextSize(layout().find(x => x.k === d.wrs).s)); }
    else if (d.wed) { edK = d.wed; drawEd(); show(ed); }
    else return editing && !!b.closest('.hw');
    return true;
  }
  return { render, click, left() { last = ''; editing = false; ro.disconnect(); }, get editing() { return editing; }, stop() { editing = false; F.render(); $('#pwEdit')?.focus(); } };
}
