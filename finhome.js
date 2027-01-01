// Finance's first screen, made of widgets: free to spend, add an expense, what's coming up and more. Each one opens its full page.
// finance.js has the numbers and the windows and hands them over as F; this file only draws them.
// Your arrangement is synced: prefs.finw { on: [{ k, s: small | wide | medium | large, o: { its own settings } }] }
import { store } from './store.js';
import { initGrid, nextSize, SIZES, sizeOf, ZN, fitRows, tools, seg } from './widgets.js';
import { $, $$, esc } from './util.js';

const W = {
  free: { t: 'Free to spend', i: '👛', d: 'What\'s left this month after the bills and savings still due' },
  add: { t: 'Add expense', i: '✏️', d: 'Log what you spend, and repeat the usual ones in one tap' },
  due: { t: 'Coming up', i: '📆', d: 'Bills and savings payments by date, ready to mark paid', o: [['d', 'How far ahead', [[7, '7 days'], [14, '14 days'], [30, '30 days']], 14]] },
  recent: { t: 'Recent spending', i: '📒', d: 'What you logged last' },
  goals: { t: 'Savings goals', i: '🐷', d: 'How far along each goal is' },
  where: { t: 'Where it went', i: '🍩', d: 'This month\'s spending by category' },
  lim: { t: 'Limits', i: '🚦', d: 'How close you are to your monthly limits' },
  bills: { t: 'Bills', i: '🧾', d: 'What\'s paid and what isn\'t this month' },
};
const START = [['free', 'wide'], ['add', 'wide'], ['due', 'large'], ['recent', 'medium'], ['goals', 'medium'], ['where', 'medium'], ['lim', 'small'], ['bills', 'small']];
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const PLUS = '<svg aria-hidden="true"><use href="#i-plus"/></svg>';

export function initFinHome(api, F, view) {
  const { show, close, toast } = api;
  let last = '', editing = false;

  // ---------- Your arrangement ----------
  function layout() {
    const seen = new Set();
    return (store.prefs.finw?.on || START.map(([k, s]) => ({ k, s }))).filter(w => w && Object.hasOwn(W, w.k) && !seen.has(w.k) && seen.add(w.k)).map(w => ({ k: w.k, s: sizeOf(w.s), o: w.o || {} }));
  }
  const save = l => { store.setPrefs({ finw: { on: l.map(({ k, s, o }) => ({ k, s, o })) } }); render(); };
  const change = (k, patch) => save(layout().map(w => (w.k === k ? { ...w, ...patch } : w)));
  const undo = (was, msg) => toast(msg, { label: 'Undo', fn: () => { store.setPrefs({ finw: was }); render(); } });
  const refocus = (k, sel) => $(`.hw[data-k="${k}"] ${sel}`, view)?.focus({ preventScroll: true });
  const grid = initGrid(view, {
    editing: () => editing,
    start: () => { // no redraw while it's held
      editing = true; last = ''; $('.td-home', view).classList.add('editing'); $('#fwEdit').textContent = 'Done';
      $$('.hw-in', view).forEach(e => { e.inert = true; });
    },
    save: (keys, focus) => { const l = layout(); last = ''; save(keys.map(k => l.find(w => w.k === k)).filter(Boolean)); if (focus) refocus(focus, '.hw-ed'); },
  });

  // ---------- Widgets ----------
  const head = (k, page, at = '') => `<button type="button" class="plain hw-h" data-fpage="${page}"${at && ` data-at="${at}"`}><h3>${W[k].t}</h3><svg class="arw" aria-hidden="true"><use href="#i-arw"/></svg></button>`;
  const none = (x, act = '') => `<div class="hw-none fw-none"><p>${x}</p>${act}</div>`;
  const list = (k, rows, page, empty, at) => `${head(k, page, at)}<div class="hw-rows">${rows.join('') || empty}</div><button type="button" class="plain hw-more" data-fpage="${page}"${at ? ` data-at="${at}"` : ''} hidden></button>`;
  const small = (k, main, sub, extra = '') => `<span class="lw-t">${W[k].t}</span>${main}${extra}<span class="lw-s">${sub}</span>`;
  // An amount as big as its box allows
  const amount = (txt, cls = '') => `<span class="lw-n fw-n${cls}" style="--l:${Math.max(5, txt.length)}">${txt}</span>`;

  // Something due: tap the name to open it, the button to mark it paid (or to add money to a goal)
  function dueRow(x, big) {
    const act = big ? `<button type="button" class="btn sm ok" ${x.at}>${x.act}</button>`
      : `<button type="button" class="plain td-ck${x.goal ? ' fw-plus' : ''}" ${x.at} aria-label="${x.act}: ${esc(x.t)}"><svg aria-hidden="true"><use href="#${x.goal ? 'i-plus' : 'i-check'}"/></svg></button>`;
    return `<div class="pf-row td-row"><button type="button" class="plain pf-t" data-fgo="${esc(x.id)}"><b>${big ? x.ic + ' ' : ''}${esc(x.t)}</b><small>${x.amt} · ${x.late ? `<em class="td-late">${x.when}</em>` : x.when}</small></button>${act}</div>`;
  }
  const signed = (s, n, m) => (n ? s : '') + m(n); // no sign on 0
  const sums = x => [['Money in', signed('+', x.inn, x.m)], ['Spent', signed('−', x.out, x.m)], ['Still due', signed('−', x.due, x.m)]];
  const bar = x => { const top = Math.max(x.inn, x.out + x.due, 1), w = n => (n / top * 100).toFixed(1); return `<span class="fw-bar" aria-hidden="true"><i class="s" style="width:${w(x.out)}%"></i><i class="d" style="width:${w(x.due)}%"></i></span>`; };

  // Each gives { h: what's inside, page (and at) or go: where a tap on the whole widget leads (none: only what's inside can be tapped) }
  const DRAW = {
    free(z) {
      const x = F.spend(); x.m = n => F.money(n, x.cur);
      const say = !x.inn ? 'Tap to add your allowance' : x.free < 0 ? 'More is due than you have left' : x.days > 1 ? `About ${x.m(x.day)} a day until ${x.end}` : 'Until the end of today';
      const num = x.inn ? amount(x.m(x.free), x.free < 0 ? ' neg' : '') : `<span class="hw-nm">No money in yet</span>`;
      if (z === 'small') return { h: small('free', num, x.inn ? (x.due ? `after ${x.m(x.due)} still due` : say) : say, x.inn ? bar(x) : ''), page: 'free' };
      const rows = `<span class="lw-rows fw-sums">${sums(x).map(([a, b], i) => `<span><b>${z === 'large' ? a : ['In', 'Spent', 'Due'][i]}</b><small>${b}</small></span>`).join('')}</span>`;
      if (z === 'wide') return { h: `<h3>Free to spend</h3><span class="hw-tx">${num}<span class="lw-s">${say}</span></span>${rows}`, page: 'free', cls: ' hw-two' };
      const more = z === 'large' && x.list.length ? `<span class="lw-rows fw-sums fw-duel">${x.list.slice(0, 2).map(d => `<span><b>${d.ic} ${esc(d.t)}</b><small>${x.m(d.amt)}</small></span>`).join('')}</span>` : '';
      return { h: `<h3>Free to spend</h3>${num}<span class="lw-s">${say}</span>${bar(x)}${rows}${more}`, page: 'free' };
    },
    add(z) {
      const r = F.recents({ small: 1, wide: 3, medium: 4, large: 6 }[z]);
      const chips = r.map(x => `<button type="button" class="chip fw-rep" data-rep="${esc(x.id)}" aria-label="Log ${esc(x.t)}, ${x.amt}, again today"><span>${x.ic} ${esc(x.t)}</span><b>${x.amt}</b></button>`).join('');
      const tip = z === 'small' ? '' : '<p class="fw-tip">What you log shows up here, ready to repeat in one tap.</p>';
      return { h: `<div class="fw-adds"><button type="button" class="btn fw-add" data-entnew="out">${PLUS}<span>Add expense</span></button>${z === 'large' ? `<button type="button" class="btn fw-add" data-entnew="in">${PLUS}<span>Add money in</span></button>` : ''}</div>${chips ? `<div class="fw-reps" role="group" aria-label="Log again">${chips}</div>` : tip}`, cls: ' fw-quick' };
    },
    due(z, o) {
      const d = +o.d || 14, l = F.coming(d);
      if (z === 'small') return { h: l.length ? small('due', `<span class="hw-nm">${esc(l[0].t)}</span>`, `${l[0].amt} · ${l[0].when}`) : small('due', '<span class="lw-n">✓</span>', `Nothing due in ${d} days`), page: 'due' };
      return { h: list('due', l.map(x => dueRow(x, z === 'large')), 'due', none(`Nothing due in the next ${d} days.`, z === 'large' ? '<button type="button" class="btn sm" data-bnew>Add a bill</button>' : '')) };
    },
    recent(z) {
      const l = F.entries(12);
      if (z === 'small') return { h: l.length ? small('recent', `<span class="hw-nm">${l[0].ic} ${esc(l[0].t)}</span>`, `${l[0].sign}${l[0].amt} · ${l[0].when}`) : small('recent', '<span class="hw-nm">Nothing yet</span>', 'Tap to see your budget'), page: 'budget' };
      return { h: list('recent', l.map(x => `<button type="button" class="plain pf-row td-row" data-ent="${esc(x.id)}"><span class="pf-t"><b>${x.ic} ${esc(x.t)}</b><small>${z === 'medium' || z === 'wide' ? `${x.sign}${x.amt} · ` : ''}${x.when}</small></span>${z === 'large' ? `<span class="fin-amt ${x.kind}">${x.sign}${x.amt}</span>` : ''}</button>`), 'budget', none('Nothing logged yet.')) };
    },
    goals(z) {
      if (!F.sync()) return { h: z === 'small' ? small('goals', '<span class="lw-n">🐷</span>', 'Needs sync') : `<h3>Savings goals</h3>${none('Savings goals need sync. Turn it on in Settings.')}`, page: 'funds' };
      const l = F.goals();
      if (!l.length) return z === 'small' ? { h: small('goals', '<span class="lw-n">🐷</span>', 'Start your first one'), page: 'funds' } : { h: `${head('goals', 'funds')}${none('Save for a trip, a laptop, anything.', '<button type="button" class="btn sm" data-fnew>New goal</button>')}` };
      return z === 'small' ? { h: small('goals', `<span class="lw-n">${l[0].pct}<i>%</i></span>`, `${esc(l[0].name)} · ${esc(l[0].sub)}`, `<span class="fin-bar" aria-hidden="true"><i style="width:${l[0].pct}%"></i></span>`), go: l[0].id }
        : { h: list('goals', l.map(f => `<button type="button" class="plain fin-wr" data-fgo="${esc(f.id)}">${f.ring}<span><b>${esc(f.name)}</b><small>${f.pct}% · ${esc(f.sub)}</small></span></button>`), 'funds', '') };
    },
    where(z) {
      const x = F.where();
      if (!x.list.length) return { h: z === 'small' ? small('where', '<span class="hw-nm">Nothing spent</span>', 'this month') : `<h3>Where it went</h3>${none('No spending logged this month.')}`, page: 'budget', at: 'where' };
      const a = x.list[0];
      if (z === 'small') return { h: small('where', `<span class="hw-nm">${a.ic} ${esc(a.k)}</span>`, `${a.amt} of ${x.total}`), page: 'budget', at: 'where' };
      const pie = `<span class="hw-dial fw-pie">${x.svg}<span><b style="--l:${Math.max(5, x.total.length)}">${x.total}</b><small>spent</small></span></span>`;
      return { h: z === 'medium' ? `<h3>Where it went</h3>${pie}<span class="lw-s">Most: ${a.ic} ${esc(a.k)}, ${a.pct}%</span>`
        : `<h3>Where it went</h3><span class="hw-split">${pie}<span class="lw-rows">${x.list.slice(0, z === 'wide' ? 3 : 6).map(c => `<span><i class="fw-dot" style="background:${c.col}"></i><b>${esc(c.k)}</b><small>${c.amt}</small></span>`).join('')}</span></span>`, page: 'budget', at: 'where', cls: ' hw-done' };
    },
    lim(z) {
      const l = F.limits();
      if (!l.length) return { h: z === 'small' ? small('lim', '<span class="hw-nm">No limits yet</span>', 'Tap to set one') : `<h3>Limits</h3>${none('Set a monthly limit for Food or anything else, and see how close you get.')}`, lim: 1 };
      const b = x => `<span class="fin-bar ${x.st}" aria-hidden="true"><i style="width:${x.pct}%"></i></span>`;
      if (z === 'small') return { h: small('lim', `<span class="hw-nm">${l[0].ic} ${esc(l[0].k)}</span>`, l[0].txt, b(l[0])), page: 'budget', at: 'lim' };
      return { h: list('lim', l.map(x => `<div class="fw-lim"><span><b>${x.ic} ${esc(x.k)}</b><small>${x.txt}</small></span>${b(x)}</div>`), 'budget', '', 'lim') };
    },
    bills(z) {
      const x = F.bills();
      if (!x.list.length) return z === 'small' ? { h: small('bills', '<span class="lw-n">🧾</span>', 'Add rent, WiFi, Netflix…'), page: 'bills' } : { h: `${head('bills', 'bills')}${none('Rent, WiFi, subscriptions: see them coming.', '<button type="button" class="btn sm" data-bnew>Add a bill</button>')}` };
      if (z === 'small') return { h: small('bills', `<span class="lw-n">${x.paid}<i> of ${x.n} paid</i></span>`, x.n ? (x.left ? `${x.left} left this month` : 'All paid this month 🎉') : 'None due this month'), page: 'bills' };
      return { h: list('bills', x.list.map(b => `<button type="button" class="plain pf-row td-row" data-fgo="${esc(b.id)}"><span class="pf-t"><b>${b.ic} ${esc(b.t)}</b><small>${esc(b.sub)}</small></span></button>`), 'bills', '') };
    },
  };

  function tile({ k, s: z, o }) {
    const x = F.ready() ? DRAW[k](z, o) : { h: `<h3>${W[k].t}</h3><div class="hw-none"><p role="status">Loading…</p></div>` }, cls = `hw-in${x.cls || ''}`, off = editing ? ' inert' : '';
    const tap = x.page ? `data-fpage="${x.page}"${x.at ? ` data-at="${x.at}"` : ''}` : x.go ? `data-fgo="${esc(x.go)}"` : x.lim ? 'data-lim' : '';
    return `<section class="fin-card lw hw fw ${z}" data-k="${k}">${tap ? `<button type="button" class="plain ${cls}" ${tap}${off}>${x.h}</button>` : `<div class="${cls}"${off}>${x.h}</div>`}${tools(k, W[k].t, z)}</section>`;
  }

  const ro = new ResizeObserver(() => fitRows(view));
  function render() {
    if (view.hidden) { editing = false; return; }
    if (grid.busy()) return; // a widget is in the air; dropping it draws the page again
    const l = layout();
    const html = `<div class="lw-home td-home td fw-home${editing ? ' editing' : ''}"><div class="fin-head"><h2>Finance</h2><button type="button" class="btn sm" id="fwEdit" aria-pressed="${editing}">${editing ? 'Done' : 'Edit'}</button><button type="button" class="ic" data-fset aria-label="Finance settings" title="Finance settings"><svg><use href="#i-gear"/></svg></button></div>`
      + F.invites() + '<p class="hint lw-tip">Hold and drag to move. Tap a widget to change it, − removes it. The corner changes its size.</p>'
      + (l.length ? `<div class="lw-grid">${l.map(tile).join('')}</div>` : `<p class="td-none td-bare">No widgets here. ${editing ? 'Add one below.' : 'Tap Edit, then Add widget.'}</p>`)
      + '<button type="button" class="lv-newcard lw-add" id="fwAdd">＋ Add widget</button>'
      + `<nav class="fw-pages" aria-label="Finance pages">${[['budget', '📒 Budget'], ['bills', '🧾 Bills'], ['funds', '🐷 Savings goals']].map(([p, t]) => `<button type="button" class="btn sm" data-fpage="${p}">${t}</button>`).join('')}</nav></div>`;
    if (html === last && view.firstChild) return;
    last = html; const a = document.activeElement, inside = view.contains(a), id = inside && a.id;
    const back = inside && ['rep', 'fgo', 'ent', 'wed', 'wrs', 'fpage', 'entnew'].map(k => a.dataset[k] && `[data-${k}="${CSS.escape(a.dataset[k])}"]`).find(Boolean);
    view.innerHTML = html; fitRows(view); ro.disconnect(); $$('.hw-rows', view).forEach(e => ro.observe(e));
    (back ? $(back, view) : id ? document.getElementById(id) : null)?.focus({ preventScroll: true });
  }

  // ---------- Full pages drawn here: the math behind Free to spend, and everything coming up ----------
  function freePage() {
    const x = F.spend(), m = n => F.money(n, x.cur), bills = x.list.filter(d => !d.goal), goals = x.list.filter(d => d.goal), sum = l => l.reduce((a, d) => a + d.amt, 0);
    const line = (t, v, sub = '', cls = '') => `<li class="${cls}"><span><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</span><b class="fw-v">${v}</b></li>`;
    const each = l => l.map(d => `<li class="fw-in"><button type="button" class="plain" data-fgo="${esc(d.id)}"><span>${d.ic} ${esc(d.t)} <small>${d.sub}</small></span><span class="fw-v">${m(d.amt)}</span></button></li>`).join('');
    const say = !x.inn ? 'Add your allowance or salary, and this shows what\'s safe to use.' : x.free < 0 ? `Bills and savings still due come to more than you have left.` : x.days > 1 ? `That's about <b>${m(x.day)}</b> a day for the ${x.days} days until ${x.end}.` : 'That\'s for the rest of today.';
    return `<section class="fin-card fw-sum"><span class="fw-big${x.free < 0 ? ' neg' : ''}">${m(x.free)}</span><p>${say}</p></section>
      <section class="fin-card"><h4>How it adds up<small>${x.month}</small></h4><ul class="fw-math">${line('Money in', signed('+', x.inn, m))}${line('Spent so far', signed('−', x.out, m))}${line('Bills still due', signed('−', sum(bills), m))}${each(bills)}${line('Savings still due', signed('−', sum(goals), m))}${each(goals)}${line('Free to spend', m(x.free), '', 'tot')}</ul>
      ${[...x.notes, 'This counts only this month. Money left over from before isn\'t in it.'].map(n => `<p class="hint left">${n}</p>`).join('')}</section>
      <div class="fin-acts"><button type="button" class="btn" data-entnew="out">${PLUS}Expense</button><button type="button" class="btn" data-entnew="in">${PLUS}Money in</button></div>`;
  }
  function duePage() {
    const l = F.coming(60), g = [['Late', l.filter(x => x.late)], ['Next 7 days', l.filter(x => !x.late && x.n <= 7)], ['Later', l.filter(x => !x.late && x.n > 7)]].filter(([, r]) => r.length);
    return (g.map(([t, r]) => `<section class="fin-card td fw-due"><h4>${t}<small>${plural(r.length, 'payment')}</small></h4>${r.map(x => dueRow(x, true)).join('')}</section>`).join('')
      || '<div class="fin-card fin-empty"><p class="fin-big">📆</p><h3>Nothing coming up</h3><p>Bills and savings payments for the next 60 days show here.</p></div>')
      + `<div class="fin-acts"><button type="button" class="btn" data-bnew>${PLUS}New bill</button>${F.sync() ? `<button type="button" class="btn" data-fnew>${PLUS}New savings goal</button>` : ''}</div>`;
  }

  // ---------- Add widget, and one widget's settings ----------
  const lib = $('#fwDlg'), ed = $('#fwEd'); let edK = '';
  function drawLib() {
    const l = layout(), miss = Object.keys(W).filter(k => !l.some(w => w.k === k));
    $('#fwList').innerHTML = miss.map(k => `<li><span aria-hidden="true">${W[k].i}</span><div><b>${W[k].t}</b><small>${W[k].d}</small></div><button type="button" class="btn sm" data-wadd="${k}" aria-label="Add ${W[k].t}">Add</button></li>`).join('');
    $('#fwNone').hidden = !!miss.length; $('#fwReset').hidden = !store.prefs.finw;
  }
  lib.addEventListener('click', e => {
    const a = e.target.closest('[data-wadd]');
    if (a) { const k = a.dataset.wadd; save([...layout(), { k, s: START.find(([x]) => x === k)[1], o: {} }]); drawLib(); ($('[data-wadd]', lib) || $('[data-close]', lib)).focus(); return; }
    if (e.target.closest('#fwReset')) { const was = store.prefs.finw; store.setPrefs({ finw: null }); render(); close(lib); undo(was, 'Back to how it started'); }
  });
  function drawEd() {
    const w = layout().find(x => x.k === edK); if (!w) return close(ed);
    $('#fwEdT').textContent = W[edK].t; $('#fwEdD').textContent = W[edK].d + '.';
    $('#fwEdB').innerHTML = seg('size', 'Size', SIZES.map(z => [z, ZN[z]]), w.s) + (W[edK].o || []).map(([n, t, c, def]) => seg(n, t, c, w.o[n] || def)).join('');
  }
  ed.addEventListener('click', e => {
    const b = e.target.closest('[data-set]');
    if (b) { const { set, v } = b.dataset; change(edK, set === 'size' ? { s: v } : { o: { ...layout().find(w => w.k === edK).o, [set]: +v } }); drawEd(); $(`[data-set="${set}"][data-v="${v}"]`, ed)?.focus(); }
    else if (e.target.closest('#fwRm')) { close(ed); remove(edK); }
  });
  function remove(k) {
    const was = store.prefs.finw || null, l = layout(), i = l.findIndex(w => w.k === k), next = l[i + 1] || l[i - 1];
    save(l.filter(w => w.k !== k)); if (next) refocus(next.k, '.hw-ed'); else $('#fwAdd')?.focus();
    undo(was, `${W[k].t} removed`);
  }

  // Clicks that arrange the page; true when handled (finance.js does the rest)
  function click(b, d) {
    if (b.id === 'fwEdit') { editing = !editing; render(); }
    else if (b.id === 'fwAdd') { drawLib(); show(lib); }
    else if (d.wrm) remove(d.wrm);
    else if (d.wrs) { navigator.vibrate?.(8); change(d.wrs, { s: nextSize(layout().find(x => x.k === d.wrs).s) }); }
    else if (d.wed) { edK = d.wed; drawEd(); show(ed); }
    else return editing && !!b.closest('.hw');
    return true;
  }
  return { render, click, freePage, duePage, left() { last = ''; editing = false; }, get editing() { return editing; }, stop() { editing = false; render(); $('#fwEdit')?.focus(); } };
}
