// Inbox: one page for everything waiting on you. Friend and partner requests, fund, bill and trip invites,
// live focus sessions, nudges, and Set tasks a friend added you to. It is built from data the app already
// listens to (see social.js), so nothing new is stored in Firestore except what you've seen and cleared:
//   prefs.ibx { seen: [key], x: [key] (cleared notes), np: [nudge id] (nudges that already popped up) }
import { social } from './social.js';
import { store } from './store.js';
import { $, esc, avS, ago, ask } from './util.js';

const PER = 8, CAP = 200, NEW_DAYS = 21;
// kind: [emoji, page name, filter]
const KIND = {
  fr: ['👋', 'Friends', 'inv'], lv: ['💞', 'Love', 'inv'], fi: ['🐷', 'Finance · savings goal', 'inv'], bi: ['🧾', 'Finance · bill', 'inv'],
  ti: ['🧳', 'Plans', 'inv'], ss: ['📚', 'Focus session', 'inv'], nz: ['👉', 'Nudge', 'nz'], sh: ['✅', 'Set task', 'sh'],
};
const FILTERS = [['all', 'All'], ['inv', 'Invites'], ['nz', 'Nudges'], ['sh', 'Set tasks']];

export function initInbox(api) {
  const { S, toast, oops, busy, setSec } = api;
  const view = $('#inbox');
  const me = () => S.user?.uid;
  const P = () => ({ seen: [], x: [], np: [], ...(store.prefs.ibx || {}) });
  const save = patch => store.setPrefs({ ibx: { ...P(), ...patch } });
  const who = uid => social.s?.profiles.get(uid) || { name: '…' };
  const nm = uid => who(uid).name || 'A friend', name = uid => esc(nm(uid));
  const friend = uid => social.s?.friends.get(uid)?.status === 'friends';
  const live = x => x.endAt > Date.now();
  let page = 1, filt = 'all', fresh = new Set(), wasOpen = false;

  // Everything waiting, newest first. Each: { key, kind, at, by, html, sub, acts, x (can be cleared) }
  function items() {
    const s = social.s, u = me(); if (!s || !u) return [];
    const out = [], P0 = P(), gone = new Set(P0.x);
    const add = it => { if (!gone.has(it.key)) out.push(it); };
    for (const [fid, f] of s.friends) if (f.status === 'incoming' && !s.blocked.has(fid))
      add({ key: `fr:${fid}:${f.since || 0}`, kind: 'fr', at: f.since || 0, by: fid, id: fid, html: `<b>${name(fid)}</b> wants to be your friend`,
        acts: [['acc', 'Accept', 'ok'], ['dec', 'Decline']] });
    for (const p of s.love || []) if (p.by !== u && !p.ok?.[u])
      add({ key: `lv:${p.id}:${p.at || 0}`, kind: 'lv', at: p.at || 0, by: p.by, id: p.id, html: `<b>${name(p.by)}</b> wants to set you as their partner`,
        sub: 'You share a Love page once you accept', acts: [['acc', 'Accept', 'ok'], ['dec', 'Decline']] });
    for (const f of s.finv || []) if (!(f.members || []).includes(u)) {
      const by = Object.entries(f.roles || {}).find(([, r]) => r === 'Owner')?.[0];
      add({ key: `fi:${f.id}`, kind: 'fi', at: f.updated || f.at || 0, by, id: f.id, html: `<b>${name(by)}</b> invited you to save for <b>${esc(f.name)}</b>`,
        sub: `${(f.members || []).length} in it`, acts: [['acc', 'Join', 'ok'], ['dec', 'Decline']] });
    }
    for (const b of s.binv || []) if (!(b.members || []).includes(u))
      add({ key: `bi:${b.id}`, kind: 'bi', at: b.updated || b.at || 0, by: b.owner, id: b.id, html: `<b>${name(b.owner)}</b> added you to the bill <b>${esc(b.name)}</b>`,
        sub: `${(b.members || []).length} in it`, acts: [['acc', 'Join', 'ok'], ['dec', 'Decline']] });
    for (const t of s.tinv || []) if (!(t.members || []).includes(u))
      add({ key: `ti:${t.id}`, kind: 'ti', at: t.updated || t.at || 0, by: t.owner, id: t.id, html: `<b>${name(t.owner)}</b> invited you to the trip <b>${esc(t.name)}</b>`,
        sub: `${t.dest ? esc(t.dest) + ' · ' : ''}${(t.members || []).length} going`, acts: [['acc', 'Join', 'ok'], ['dec', 'Decline']] });
    for (const x of s.sessions || []) if (live(x) && x.by !== u && !x.joined?.[u]) {
      const left = Math.max(1, Math.round((x.endAt - Date.now()) / 60e3));
      add({ key: `ss:${x.id}`, kind: 'ss', at: x.at || 0, by: x.by, id: x.id, html: `<b>${name(x.by)}</b> asked you to focus together${x.name ? ` on <b>${esc(x.name)}</b>` : ''}`,
        sub: `${left} min left`, acts: [['acc', 'Join', 'ok']] });
    }
    for (const n of s.nudges || []) if (!s.blocked.has(n.from) && !s.notes.get(n.from)?.mute)
      add({ key: `nz:${n.id}`, kind: 'nz', at: n.at || 0, by: n.from, id: n.id, html: `<b>${name(n.from)}</b> nudged you`, quote: n.text,
        acts: friend(n.from) ? [['rep', 'Reply']] : [], x: 1 });
    const old = Date.now() - NEW_DAYS * 864e5;
    for (const t of s.shared || []) if (t.by && t.by !== u && (t.created || 0) > old && !t.mdone?.[u]?.done)
      add({ key: `sh:${t.id}`, kind: 'sh', at: t.created || 0, by: t.by, id: t.id, html: `<b>${name(t.by)}</b> added you to <b>${esc(t.name || 'a task')}</b>`,
        acts: [['open', 'Open']], x: 1 });
    return out.sort((a, b) => b.at - a.at);
  }
  const unread = () => { const seen = new Set(P().seen); return items().filter(i => !seen.has(i.key)).length; };

  function badge() {
    const n = S.sec === 'inbox' ? 0 : unread(), b = $('#ibxN');
    b.hidden = !n; b.textContent = n > 9 ? '9+' : n;
    $('#ibxBtn').setAttribute('aria-label', n ? `Inbox, ${n} new` : 'Inbox');
    $('#ibxBtn').title = n ? `Inbox · ${n} new` : 'Inbox';
    $('#hdrMin').classList.toggle('ibx-dot', !!n); // a minimized top bar still shows that something is new
  }

  // Seeing the page marks everything on it as seen; what was new this visit keeps its "New" mark until you leave
  function markSeen(list) {
    const seen = new Set(P().seen), add = list.filter(i => !seen.has(i.key));
    if (!add.length) return;
    add.forEach(i => fresh.add(i.key));
    const keys = new Set(list.map(i => i.key));
    // keep keys still waiting first, then older ones (a list that is still loading shouldn't make old ones new again)
    const next = [...keys, ...P().seen.filter(k => !keys.has(k))].slice(0, CAP);
    queueMicrotask(() => save({ seen: next })); // after this render finishes (saving re-renders)
  }

  function row(i) {
    const [emo, where] = KIND[i.kind];
    const btns = i.acts.map(([a, l, c]) => `<button type="button" class="btn sm${c ? ' ' + c : ''}" data-ia="${a}" data-k="${esc(i.key)}">${l}</button>`).join('')
      + (i.x ? `<button type="button" class="ic x ibx-x" data-ia="clr" data-k="${esc(i.key)}" aria-label="Clear this" title="Clear">&times;</button>` : '');
    return `<div class="frow ibx-row${fresh.has(i.key) ? ' new' : ''}" data-kind="${i.kind}">`
      + `<button type="button" class="plain ibx-open" data-ia="go" data-k="${esc(i.key)}" aria-label="${esc(where)}: open">`
      + `<span class="ibx-av">${avS(who(i.by))}<i aria-hidden="true">${emo}</i></span>`
      + `<span class="fi"><span class="ibx-t">${i.html}</span>${i.quote ? `<q class="ibx-q">${esc(i.quote)}</q>` : ''}`
      + `<small>${fresh.has(i.key) ? '<em class="ibx-new">New</em>' : ''}${esc(where)}${i.sub ? ' · ' + i.sub : ''} · ${ago(i.at || Date.now())}</small></span></button>`
      + `<div class="fa">${btns}</div></div>`;
  }

  function render(dir) {
    badge();
    if (S.sec !== 'inbox') { if (wasOpen) { fresh = new Set(); page = 1; } wasOpen = false; return; }
    wasOpen = true;
    if (!social.on) {
      view.innerHTML = `<div class="panel fpanel ibx"><div class="panel-top"><h2>Inbox</h2></div>
        <div class="ibx-empty"><span aria-hidden="true">📭</span><b>The Inbox needs sync</b><p>Invites, requests and nudges come from your friends, so Bukas needs Firebase to connect you. Turn on sync in Settings.</p></div></div>`;
      return;
    }
    const all = items(); markSeen(all);
    const counts = { all: all.length, inv: 0, nz: 0, sh: 0 }; all.forEach(i => counts[KIND[i.kind][2]]++);
    if (filt !== 'all' && !counts[filt]) filt = 'all';
    const list = filt === 'all' ? all : all.filter(i => KIND[i.kind][2] === filt);
    const pages = Math.max(1, Math.ceil(list.length / PER)); page = Math.min(page, pages);
    const clr = all.filter(i => i.x).length;
    view.innerHTML = `<div class="panel fpanel ibx">
      <div class="panel-top"><h2>Inbox</h2>${clr ? `<button type="button" class="btn sm ibx-clr" data-ia="all">Clear nudges and tasks</button>` : ''}</div>
      <p class="ibx-sub">Invites, requests and nudges from everywhere in Bukas. Accept here, or tap one to open its page.</p>
      ${all.length ? `<div class="seg ibx-f" role="group" aria-label="Show">${FILTERS.filter(([k]) => k === 'all' || counts[k]).map(([k, l]) => `<button type="button" data-f="${k}" aria-pressed="${filt === k}">${l} <span class="ibx-c">${counts[k]}</span></button>`).join('')}</div>` : ''}
      ${list.length ? `<div class="frow-list ibx-list" id="ibxList">${list.slice((page - 1) * PER, page * PER).map(row).join('')}</div><div class="pager" id="ibxPager" hidden></div>`
        : `<div class="ibx-empty"><span aria-hidden="true">📭</span><b>You're all caught up</b><p>Friend requests, partner requests, savings, bill and trip invites, focus sessions, nudges and Set tasks show up here.</p></div>`}
    </div>`;
    if (list.length) {
      api.pager($('#ibxPager'), page, pages, p => { const d = p - page; page = p; render(d); });
      if (dir) api.slide?.($('#ibxList'), dir);
    }
  }

  // Actions
  const find = k => items().find(i => i.key === k);
  const later = fn => setTimeout(fn, 0);
  async function act(a, i, b) {
    const s = social.s, u = me();
    if (a === 'go') return go(i);
    if (a === 'clr') { save({ x: [i.key, ...P().x].slice(0, CAP) }); if (i.kind === 'nz') social.dismiss(i.id).catch(() => {}); return toast('Cleared'); }
    if (a === 'rep') return api.openNudge(i.by);
    if (a === 'open') return go(i);
    const run = (fn, ok) => busy(b, async () => { try { await fn(); if (ok) toast(ok); } catch (x) { console.warn('[Bukas] inbox', x); oops(); } });
    if (i.kind === 'fr') {
      if (a === 'acc') { await run(() => social.accept(i.id), `You and ${nm(i.id)} are now friends`); api.notify({ kind: 'accept', to: i.id }); }
      else await run(() => social.remove(i.id), 'Request declined');
    } else if (i.kind === 'lv') {
      if (a === 'acc') {
        if ((s.love || []).some(p => p.id !== i.id && (p.members || []).every(m => p.ok?.[m]))) return toast('You already have a partner. Remove them first.');
        await run(() => social.acceptLove(i.id), "You're partners now 💞");
      } else if (await ask(`Decline ${nm(i.by)}'s partner request?`, { ok: 'Decline' })) await run(() => social.endLove(i.id), 'Request declined');
    } else if (i.kind === 'fi') {
      if (a === 'acc') await run(() => social.joinFund(i.id), 'You joined the savings goal 🎉');
      else if (await ask('Decline this invite? They can invite you again later.', { ok: 'Decline' })) await run(() => social.declineFund(i.id), 'Invite declined');
    } else if (i.kind === 'bi') {
      if (a === 'acc') await run(() => social.joinBill(i.id), 'You joined the bill 🎉');
      else if (await ask('Decline this bill? They can add you again later.', { ok: 'Decline' })) await run(() => social.declineBill(i.id), 'Invite declined');
    } else if (i.kind === 'ti') {
      if (a === 'acc') await run(() => social.joinTrip(i.id), 'You joined the trip 🧳');
      else if (await ask('Decline this trip? They can invite you again later.', { ok: 'Decline' })) await run(() => social.declineTrip(i.id), 'Invite declined');
    } else if (i.kind === 'ss') {
      const x = (s.sessions || []).find(z => z.id === i.id);
      if (!x || !live(x)) return toast('That session already ended.');
      api.joinSession(x);
    }
  }
  function go(i) {
    const s = social.s;
    if (i.kind === 'fr') setSec('friends');
    else if (i.kind === 'lv') setSec('love');
    else if (i.kind === 'fi') { setSec('finance'); api.fin?.openId(null); }
    else if (i.kind === 'bi') { setSec('finance'); api.fin?.openId('b:'); }
    else if (i.kind === 'ti') setSec('plans');
    else if (i.kind === 'ss') act('acc', i);
    else if (i.kind === 'nz') { if (friend(i.by)) api.openCard(i.by); else setSec('friends'); }
    else if (i.kind === 'sh') { const o = api.byId(i.id); if (!o || !s) return toast("That task isn't here anymore."); api.openTask(api.keyOf(o)); }
  }
  view.addEventListener('click', async e => {
    const f = e.target.closest('[data-f]');
    if (f) { filt = f.dataset.f; page = 1; return render(); }
    const b = e.target.closest('[data-ia]'); if (!b) return;
    if (b.dataset.ia === 'all') {
      const xs = items().filter(i => i.x); if (!xs.length) return;
      if (!(await ask(`Clear ${xs.length} nudge${xs.length === 1 ? '' : 's'} and task note${xs.length === 1 ? '' : 's'}? Invites and requests stay until you answer them.`, { ok: 'Clear' }))) return;
      save({ x: [...xs.map(i => i.key), ...P().x].slice(0, CAP) });
      xs.filter(i => i.kind === 'nz').forEach(i => social.dismiss(i.id).catch(() => {}));
      return toast('Cleared');
    }
    const i = find(b.dataset.k); if (!i) return later(render);
    act(b.dataset.ia, i, b);
  });
  api.swipe(view, (d, el) => {
    if (S.sec !== 'inbox' || !el?.closest?.('#ibxList')) return;
    const p = $('#ibxPager'); if (!p || p.hidden) return;
    const btn = p.querySelector(`[data-p="${page + d}"]`); if (btn && !btn.disabled) btn.click();
  });
  $('#ibxBtn').onclick = () => { if (S.sec === 'inbox') return scrollTo({ top: 0, behavior: 'smooth' }); setSec('inbox'); };

  // Nudges pop up once (unless you're in Do not disturb or Sleeping); after that they wait in the Inbox
  const popped = id => P().np.includes(id);
  const pop = id => save({ np: [id, ...P().np.filter(x => x !== id)].slice(0, CAP) });
  // Nudges older than a month clear themselves
  let swept = false;
  function sweep() {
    const s = social.s; if (swept || !s) return; swept = true;
    const old = Date.now() - 30 * 864e5;
    (s.nudges || []).filter(n => (n.at || 0) < old).forEach(n => social.dismiss(n.id).catch(() => {}));
  }

  return { render, badge, items, unread, popped, pop, sweep, reset: () => { swept = false; } };
}
