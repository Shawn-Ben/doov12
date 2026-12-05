// Love page: shared with one partner (a friend) after they accept.
//   love/{pairId}          members[2], by, ok{uid: true}, at      pairId = both uids sorted, so a pair has one page
//   love/{pairId}/items/x  kind: movie | date | idea | link, title, date, note, rating, status, url, photo, by, at
import { social } from './social.js';
import { $, $$, esc, newId, ymd, parse, fmt, LONG, T, avS, safeUrl, hostOf , ask} from './util.js';

const HEARTS = '<svg class="lv-logo" viewBox="0 0 64 48" aria-hidden="true"><path d="M22 44C10 34 3 27 3 17A10 10 0 0 1 22 12a10 10 0 0 1 19 5c0 10-7 17-19 27z" fill="#F06292"/><path d="M42 44C30 34 23 27 23 17a10 10 0 0 1 19-5 10 10 0 0 1 19 5c0 10-7 17-19 27z" fill="none" stroke="#E2336B" stroke-width="3.5"/></svg>';
const KIND = {
  movie: { t: 'Movies watched', i: '🎬', add: 'Add a movie or show' },
  date: { t: 'Our dates', i: '💑', add: 'Add a date' },
  idea: { t: 'Date ideas jar', i: '🫙', add: 'Add an idea' },
  link: { t: 'Docs & links', i: '🔗', add: 'Add a link' },
};

export function initLove(api) {
  const { S, toast, oops, show, close, busy, fname } = api;
  const me = () => S.user?.uid;
  const view = $('#love'), dlg = $('#lvDlg');
  let items = [], unsub = null, pairOn = '', ed = null, mvTab = 'seen', pick = null;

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

  function render() {
    watch();
    if (view.hidden) return;
    if (!social.on) { view.innerHTML = `<div class="lv-head">${HEARTS}<h2>Love</h2></div><p class="empty">The Love page needs sync, so you and your partner see the same page.</p>`; return; }
    const p = active();
    if (!p) return renderSetup();
    const pt = social.s.profiles.get(partner(p)) || { name: '…' };
    const by = k => items.filter(x => x.kind === k);
    const movies = by('movie').filter(x => (x.status || 'seen') === mvTab).sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.at - a.at);
    const dates = by('date').sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const ideas = by('idea').sort((a, b) => a.at - b.at), links = by('link').sort((a, b) => a.at - b.at);
    const card = (k, body, extra = '') => `<section class="lv-card" data-kind="${k}"><div class="lv-ct"><h3>${KIND[k].i} ${KIND[k].t}</h3><button class="ic lv-add" data-add="${k}" aria-label="${KIND[k].add}">＋</button></div>${extra}${body}</section>`;
    const none = t => `<p class="lv-none">${t}</p>`;
    view.innerHTML = `<div class="lv-head">${HEARTS}<h2>You &amp; ${esc(pt.name)}</h2><span class="lv-avs">${avS(S.user)}${avS(pt)}</span></div>
      <div class="lv-grid">
      ${card('movie', movies.length ? `<ul class="lv-list">${movies.map(x => `<li><button class="plain lv-it" data-it="${esc(x.id)}"><b>${esc(x.title)}</b><small>${mvTab === 'seen' ? (x.rating ? '❤️'.repeat(x.rating) + ' · ' : '') + (x.date ? fmt(parse(x.date), { month: 'short', day: 'numeric', year: 'numeric' }) : '') : 'Want to watch'}</small></button></li>`).join('')}</ul>` : none(mvTab === 'seen' ? 'Nothing logged yet. Movie night? 🍿' : 'Add movies you both want to see.'),
        `<div class="chips sm lv-tabs"><button type="button" class="chip" data-mv="seen" aria-pressed="${mvTab === 'seen'}">Watched</button><button type="button" class="chip" data-mv="want" aria-pressed="${mvTab === 'want'}">Want to watch</button></div>`)}
      ${card('date', dates.length ? `<ul class="lv-tl">${dates.map(x => `<li><button class="plain lv-it" data-it="${esc(x.id)}">${x.photo ? `<img src="${esc(x.photo)}" alt="">` : '<i></i>'}<span><b>${esc(x.title)}</b><small>${x.date ? fmt(parse(x.date), LONG) : ''}${x.note ? ' · ' + esc(x.note) : ''}</small></span></button></li>`).join('')}</ul>` : none('Log your dates here: where you went and a photo.'))}
      ${card('idea', (pick && ideas.some(x => x.id === pick) ? `<div class="lv-pick"><small>Tonight's idea</small><b>${esc(ideas.find(x => x.id === pick).title)}</b><div><button type="button" class="btn sm ok" id="lvDid">We did it! 💕</button><button type="button" class="btn sm" id="lvAgain">Another</button></div></div>` : '')
        + (ideas.length ? `<ul class="lv-list">${ideas.map(x => `<li><button class="plain lv-it" data-it="${esc(x.id)}"><b>${esc(x.title)}</b></button></li>`).join('')}</ul>` : none('Drop date ideas in the jar, then let it pick one.'))
        + (ideas.length > 1 ? '<button type="button" class="btn sm wide" id="lvSurprise">🎲 Surprise me</button>' : ''))}
      ${card('link', links.length ? `<ul class="lv-list">${links.map(x => `<li class="lv-link"><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer"><b>${esc(x.title || hostOf(x.url))}</b><small>${esc(hostOf(x.url))}</small></a><button class="ic" data-it="${esc(x.id)}" aria-label="Edit ${esc(x.title || 'link')}">✎</button></li>`).join('')}</ul>` : none('Keep your shared Google Docs, playlists and lists here.'))}
      </div>
      <p class="lv-foot"><button class="plain lv-x" id="lvEnd" type="button">Remove partner</button></p>`;
  }

  function renderSetup() {
    const out = outgoing(), inc = incoming();
    const fr = [...social.s.friends].filter(([, f]) => f.status === 'friends').map(([fid]) => fid);
    view.innerHTML = `<div class="lv-head">${HEARTS}<h2>Love</h2></div>
      ${inc.map(p => `<div class="lv-card lv-inv">${avS(social.s.profiles.get(p.by), 'lg')}<p><b>${esc(fname(p.by))}</b> wants to set you as their partner 💞</p><div><button class="btn sm ok" data-acc="${esc(p.id)}">Accept</button><button class="btn sm" data-dec="${esc(p.id)}">Decline</button></div></div>`).join('')}
      ${out ? `<div class="lv-card lv-inv"><p>Waiting for <b>${esc(fname(partner(out)))}</b> to accept… 💌</p><button class="btn sm" data-dec="${esc(out.id)}">Cancel</button></div>`
        : `<div class="lv-card"><p class="lv-intro">A little shared space for the two of you: movies, dates, date ideas and your docs. Pick your partner from your friends; they'll need to accept.</p>
          ${fr.length ? `<div class="lv-pickfr">${fr.map(fid => `<button type="button" class="chip pchip" data-ask="${esc(fid)}">${avS(social.s.profiles.get(fid), 'mini')}${esc(fname(fid))}</button>`).join('')}</div>` : '<p class="hint">Add a friend first.</p>'}</div>`}`;
  }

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
      try { for (const x of items) await social.delLoveItem(p.id, x.id); await social.endLove(p.id); toast('Partner removed'); } catch (x) { console.warn(x); oops(); }
      return;
    }
    const mv = t.closest('[data-mv]'); if (mv) { mvTab = mv.dataset.mv; return render(); }
    const add = t.closest('[data-add]'); if (add) return edit(add.dataset.add);
    const it = t.closest('[data-it]'); if (it) return edit(null, items.find(x => x.id === it.dataset.it));
    if (t.closest('#lvSurprise') || t.closest('#lvAgain')) {
      const ideas = items.filter(x => x.kind === 'idea' && x.id !== pick);
      pick = ideas.length ? ideas[Math.floor(Math.random() * ideas.length)].id : pick; return render();
    }
    if (t.closest('#lvDid')) { // the idea becomes a date
      const p = active(), x = items.find(i => i.id === pick); if (!p || !x) return;
      try { await social.putLoveItem(p.id, { id: lid(), kind: 'date', title: x.title, date: ymd(T.today), note: '', by: me(), at: Date.now() }); await social.delLoveItem(p.id, x.id); pick = null; toast('Added to your dates 💕'); } catch (y) { console.warn(y); oops(); }
    }
  });

  // ---------- Add / edit an item (one simple dialog) ----------
  const lid = () => newId().replace(/[^A-Za-z0-9]/g, '').slice(0, 20);
  function edit(kind, x = null) {
    const k = x?.kind || kind;
    ed = x ? { ...x } : { id: lid(), kind: k, title: '', date: k === 'date' || k === 'movie' ? ymd(T.today) : '', note: '', rating: 0, status: k === 'movie' ? mvTab : '', url: '', photo: '', by: me(), at: Date.now() };
    $('#lvTitle').textContent = (x ? 'Edit · ' : '') + KIND[k].t.replace('Date ideas jar', 'Date idea').replace('Movies watched', 'Movie or show').replace('Our dates', 'Date').replace('Docs & links', 'Link');
    $('#lvName').value = ed.title || ''; $('#lvName').placeholder = { movie: 'Title', date: 'Where did you go?', idea: 'e.g. Picnic at the park', link: 'Name (e.g. Our trip plan)' }[k];
    $('#lvDate').value = ed.date || ''; $('#lvDateRow').hidden = !(k === 'movie' || k === 'date');
    $('#lvNote').value = ed.note || ''; $('#lvNote').hidden = k !== 'date';
    $('#lvUrl').value = ed.url || ''; $('#lvUrl').hidden = k !== 'link';
    $('#lvMv').hidden = k !== 'movie';
    $$('#lvStatus [data-v]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === (ed.status || 'seen'))));
    $$('#lvRate [data-v]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.v <= (ed.rating || 0))));
    $('#lvPhotoRow').hidden = k !== 'date'; $('#lvPhotoX').hidden = !ed.photo; $('#lvPhotoPrev').innerHTML = ed.photo ? `<img src="${esc(ed.photo)}" alt="">` : '';
    $('#lvDel').hidden = !x; $('#lvErr').textContent = '';
    show(dlg);
  }
  $('#lvStatus').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; ed.status = b.dataset.v; $$('#lvStatus [data-v]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); });
  $('#lvRate').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; ed.rating = ed.rating === +b.dataset.v ? 0 : +b.dataset.v; $$('#lvRate [data-v]').forEach(x => x.setAttribute('aria-pressed', String(+x.dataset.v <= ed.rating))); });
  // Photos are shrunk to about 640 px so they fit in the database
  $('#lvPhoto').onclick = () => $('#lvPhotoIn').click();
  $('#lvPhotoIn').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f || !f.type.startsWith('image/')) return;
    try {
      const img = await createImageBitmap(f), s = Math.min(1, 640 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      ed.photo = c.toDataURL('image/jpeg', 0.72);
      $('#lvPhotoPrev').innerHTML = `<img src="${ed.photo}" alt="">`; $('#lvPhotoX').hidden = false;
    } catch { toast("Couldn't read that photo"); }
  };
  $('#lvPhotoX').onclick = () => { ed.photo = ''; $('#lvPhotoPrev').innerHTML = ''; $('#lvPhotoX').hidden = true; };
  $('#lvForm').addEventListener('submit', e => {
    e.preventDefault();
    const p = active(); if (!p) return close(dlg);
    const title = $('#lvName').value.trim().slice(0, 120), url = ed.kind === 'link' ? safeUrl($('#lvUrl').value.trim()) : '';
    if (!title && ed.kind !== 'link') { $('#lvErr').textContent = 'Add a name first.'; return $('#lvName').focus(); }
    if (ed.kind === 'link' && !url) { $('#lvErr').textContent = 'Links must start with http:// or https://'; return $('#lvUrl').focus(); }
    const d = /^\d{4}-\d{2}-\d{2}$/.test($('#lvDate').value) ? $('#lvDate').value : '';
    const x = { ...ed, title, url, date: d, note: $('#lvNote').value.trim().slice(0, 200), status: ed.kind === 'movie' ? ed.status || 'seen' : '' };
    busy(e.submitter || $('#lvForm [type=submit]'), async () => {
      try { await social.putLoveItem(p.id, x); } catch (y) { console.warn(y); return oops(); }
      close(dlg);
    });
  });
  $('#lvDel').onclick = async () => {
    const p = active(); if (!p || !ed) return;
    if (!(await ask(`Delete "${ed.title || 'this'}"?`))) return;
    try { await social.delLoveItem(p.id, ed.id); close(dlg); } catch (x) { console.warn(x); oops(); }
  };

  return { render, stop() { unsub?.(); unsub = null; pairOn = ''; items = []; } };
}
