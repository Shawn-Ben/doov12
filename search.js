// Search everything: tasks, trips and plans, funds and bills, the Love page, folders, friends, and pages.
// One panel that drops from the top (the bottom bar's Search, the sidebar's search box, Ctrl+K or /).
// Each source gives { key, ic, t, sub, go }; go() opens the thing and the panel closes first.
import { social } from './social.js';
import { $, esc, low, label, fmt, fmtTime, ymd, pick, addD, T, SHORT, avS } from './util.js';

const PER = 5; // rows per group before "Show all"
const GROUPS = [['pages', 'Pages'], ['tasks', 'Tasks'], ['plans', 'Plans'], ['fin', 'Finance'], ['love', 'Love'], ['folders', 'Portfolio'], ['friends', 'Friends']];

export function initSearch(api, { pages, trips, fin, love, folders }) {
  const { show, close } = api;
  const dlg = $('#srchDlg'), q = $('#srchQ'), res = $('#srchRes');
  let hits = [], sel = 0, more = new Set();
  const has = (s, w) => low(s).includes(w);
  // every word typed has to appear somewhere in the item ("dsa quiz" finds "DSA long quiz")
  const all = (w, ...xs) => w.every(x => xs.some(s => has(s, x)));
  const when = d => { const n = Math.round((d - T.today) / 864e5); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : fmt(d, d.getFullYear() === T.today.getFullYear() ? SHORT : { ...SHORT, year: 'numeric' }); };

  function find(text) {
    const w = low(text).split(/\s+/).filter(Boolean); if (!w.length) return [];
    const out = { pages: [], tasks: [], plans: [], fin: [], love: [], folders: [], friends: [] };
    // pages: the name counts most; a short query ("a") only matches the start of a word in the name, not the description
    const short = w.join('').length < 3, start = (s, x) => low(s).split(/\s+/).some(y => y.startsWith(x));
    for (const p of pages()) {
      const r = w.every(x => start(p.t, x)) ? 0 : !short && all(w, p.t) ? 1 : !short && all(w, p.t, p.sub, p.words || '') ? 2 : -1;
      if (r >= 0) out.pages.push({ ...p, rank: r });
    }
    out.pages.sort((a, b) => a.rank - b.rank);
    for (const o of api.pool(true)) {
      const t = o.t, d = t.due ? pick(t, T.today, addD(T.today, 800)).d : null;
      const who = o.src === 'fr' ? api.fname(o.fid) + "'s · " : o.src === 'sh' ? 'Set task · ' : '';
      const sub = who + label(t) + (d ? ' · ' + when(d) : '') + (t.time ? ' · ' + fmtTime(t.time) : '') + (t.archived ? ' · Archived' : '');
      // the line under the name counts too, so "exam dec 20" or "tomorrow" find it
      if (!all(w, t.name, sub, t.location, t.notes, ...(t.subs || []).map(s => s.text || s.name))) continue;
      out.tasks.push({ key: 't:' + api.keyOf(o), ic: t.archived ? '🗄️' : t.event ? '📅' : '📝', t: t.name, sub,
        rank: (t.archived ? 2 : 0) + (d && d < T.today ? 1 : 0), go: () => api.openTask(api.keyOf(o), d ? ymd(d) : '') });
    }
    out.tasks.sort((a, b) => a.rank - b.rank);
    for (const r of trips?.find(w, all) || []) out.plans.push(r);
    for (const r of fin?.find(w, all) || []) out.fin.push(r);
    for (const r of love?.find(w, all) || []) out.love.push(r);
    for (const r of folders?.find(w, all) || []) out.folders.push(r);
    const s = social.s;
    if (s) for (const [fid, f] of s.friends) {
      if (f.status !== 'friends') continue;
      const p = s.profiles.get(fid) || {}; if (!all(w, p.name, p.user, p.nick)) continue;
      out.friends.push({ key: 'f:' + fid, av: avS(p), t: p.nick || p.name || 'Friend', sub: p.user ? '@' + p.user : 'Friend', go: () => api.openCard(fid) });
    }
    return out;
  }

  function draw() {
    const text = q.value.trim(), g = find(text);
    hits = [];
    if (!text) {
      res.innerHTML = `<p class="hint srch-tip">Search tasks, trips and plans, savings goals, bills, ${love?.paired() ? 'your Love page, ' : ''}folders, friends and pages.${matchMedia('(hover:hover) and (pointer:fine)').matches ? '<br>Tip: press <kbd>Ctrl</kbd> <kbd>K</kbd> or <kbd>/</kbd> from anywhere.' : ''}</p>`;
      return;
    }
    let h = '';
    for (const [k, name] of GROUPS) {
      const list = g[k]; if (!list.length) continue;
      const open = more.has(k), shown = open ? list : list.slice(0, PER);
      h += `<section class="srch-g" aria-label="${name}"><h3 class="srch-h">${name}<small>${list.length}</small></h3>`;
      for (const r of shown) {
        const i = hits.push(r) - 1;
        h += `<button type="button" class="plain srch-r" role="option" id="srch-${i}" data-i="${i}">`
          + (r.av ? r.av : `<span class="srch-ic" aria-hidden="true">${r.svg ? `<svg><use href="#${r.svg}"/></svg>` : esc(r.ic || '•')}</span>`)
          + `<span class="srch-m"><b>${mark(r.t, text)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span></button>`;
      }
      if (list.length > PER) h += `<button type="button" class="plain srch-more" data-more="${k}">${open ? 'Show less' : `Show all ${list.length}`}</button>`;
      h += '</section>';
    }
    res.innerHTML = h || `<p class="hint srch-tip">Nothing matches “${esc(text)}”.</p>`;
    sel = Math.min(sel, Math.max(0, hits.length - 1)); hilite();
  }
  // bold the typed words inside a title
  function mark(s, text) {
    const w = low(text).split(/\s+/).filter(Boolean).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!w.length) return esc(s);
    return String(s).split(new RegExp(`(${w.join('|')})`, 'gi')).map((p, i) => (i % 2 ? `<mark>${esc(p)}</mark>` : esc(p))).join('');
  }
  function hilite(scroll) {
    res.querySelectorAll('.srch-r').forEach(b => b.classList.toggle('on', +b.dataset.i === sel));
    const b = res.querySelector(`#srch-${sel}`);
    q.setAttribute('aria-activedescendant', b ? b.id : '');
    if (scroll && b) b.scrollIntoView({ block: 'nearest' });
  }
  function go(i) {
    const r = hits[i]; if (!r) return;
    close(dlg); setTimeout(() => r.go(), 170); // let the panel leave before the next window opens
  }

  q.addEventListener('input', () => { sel = 0; more.clear(); draw(); });
  q.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (hits.length) { sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; hilite(true); } }
    else if (e.key === 'Enter') { e.preventDefault(); go(sel); }
  });
  res.addEventListener('click', e => {
    const m = e.target.closest('[data-more]');
    if (m) { const k = m.dataset.more; more.has(k) ? more.delete(k) : more.add(k); draw(); return; }
    const b = e.target.closest('.srch-r'); if (b) go(+b.dataset.i);
  });
  $('#srchX').onclick = () => { if (q.value) { q.value = ''; draw(); q.focus(); } else close(dlg); };

  function open(text = '') {
    api.sb?.close?.();
    q.value = text; sel = 0; more.clear(); draw();
    show(dlg); setTimeout(() => { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 30);
  }
  // Ctrl+K / Cmd+K anywhere, / when not typing
  document.addEventListener('keydown', e => {
    if (document.body.dataset.auth !== 'in') return;
    const k = e.key.toLowerCase();
    if (k === 'k' && (e.ctrlKey || e.metaKey) && !e.altKey) { e.preventDefault(); dlg.open ? q.select() : open(); return; }
    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && !e.target.isContentEditable && !document.querySelector('dialog[open]')) { e.preventDefault(); open(); }
  });
  return { open, refresh: () => dlg.open && draw() };
}
