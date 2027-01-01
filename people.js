// People tools: activity feed, circles, block / report, invite link + QR, Set-task comments, study sessions
import { store } from './store.js';
import { social } from './social.js';
import { $, $$, esc, av, avS, ago, newId , ask} from './util.js';

const REACTS = ['🎉', '🔥', '👏', '💪'];

export function initPeople(api) {
  const { S, toast, oops, show, close, busy, fname } = api;
  const prof = uid => (uid === S.user?.uid ? S.user : social.s?.profiles.get(uid)) || { name: '…' };

  /* ---------- Activity feed (newest 20, 5 to a page) ---------- */
  const APAGE = 5; let apage = 1, apages = 1;
  const goAct = p => { const n = Math.min(Math.max(1, p), apages); if (n === apage) return; apage = n; renderFeed(); };
  api.swipe($('#fAct'), d => goAct(apage + d));
  const feed = () => [...(social.s?.acts.values() || [])].flat().filter(a => a.owner === S.user.uid || (api.isFriend(a.owner) && !social.s.blocked.has(a.owner))).sort((a, b) => b.at - a.at).slice(0, 20);
  function renderFeed() {
    if (!social.s) return;
    const all = feed();
    $('#fActNone').hidden = !!all.length;
    apages = Math.max(1, Math.ceil(all.length / APAGE)); apage = Math.min(apage, apages); // new activity keeps you on the page you're reading
    $('#fAct').innerHTML = all.slice((apage - 1) * APAGE, apage * APAGE).map(a => {
      const mine = a.owner === S.user.uid, p = prof(a.owner), r = a.reacts || {}, my = r[S.user.uid];
      const counts = REACTS.map(e => [e, Object.values(r).filter(x => x === e).length]);
      const btns = mine ? counts.filter(([, n]) => n).map(([e, n]) => `<span class="rx on">${e} ${n}</span>`).join('') || '<small class="rx-h">Friends can react to this</small>'
        : counts.map(([e, n]) => `<button class="plain rx${my === e ? ' on' : ''}" data-rx="${esc(e)}" data-owner="${esc(a.owner)}" data-id="${esc(a.id)}" aria-pressed="${my === e}">${e}${n ? ' ' + n : ''}</button>`).join('');
      return `<div class="act">${avS(p)}<div class="fi"><b>${mine ? 'You' : esc(p.name)} finished <em>${esc(a.name)}</em></b><small>${esc(a.type || '')}${a.type ? ' · ' : ''}${ago(a.at)}</small><div class="rxs">${btns}</div></div></div>`;
    }).join('');
    api.pager($('#fActPager'), apage, apages, goAct);
  }
  $('#fAct').addEventListener('click', e => {
    const b = e.target.closest('[data-rx]'); if (!b) return;
    const on = b.getAttribute('aria-pressed') === 'true';
    social.react(b.dataset.owner, b.dataset.id, on ? '' : b.dataset.rx).catch(oops);
  });

  /* ---------- Circles (saved groups of friends, synced in prefs) ---------- */
  const all = () => store.prefs.circles || [];
  let cirEdit = null, cirSel = new Set();
  function renderCircles() {
    $('#fCir').innerHTML = api.circles().map(c => `<button class="chip cchip" data-cid="${esc(c.id)}">◎ ${esc(c.name)} <small>${c.members.length}</small></button>`).join('')
      + '<button class="chip" id="cirNew" type="button">+ New circle</button>';
  }
  function openCircle(id) {
    const c = all().find(x => x.id === id);
    cirEdit = c ? c.id : null; cirSel = new Set((c?.members || []).filter(api.isFriend));
    $('#cirTitle').textContent = c ? 'Edit circle' : 'New circle'; $('#cirName').value = c?.name || ''; $('#cirDel').hidden = !c;
    renderCirPick(); show($('#cirDlg')); if (!c) $('#cirName').focus();
  }
  function renderCirPick() {
    const fr = [...social.s.friends].filter(([, f]) => f.status === 'friends').map(([fid]) => fid).sort((a, b) => fname(a).localeCompare(fname(b)));
    $('#cirPick2').innerHTML = fr.length ? fr.map(id => `<button type="button" class="chip pchip" data-u="${esc(id)}" aria-pressed="${cirSel.has(id)}">${av(prof(id), 'mini')}${esc(fname(id))}</button>`).join('') : '<p class="hint left">Add friends first.</p>';
  }
  $('#fCir').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; openCircle(b.dataset.cid); });
  $('#cirPick2').addEventListener('click', e => {
    const b = e.target.closest('[data-u]'); if (!b) return;
    if (!cirSel.has(b.dataset.u) && cirSel.size >= 7) return toast('Up to 7 friends per circle');
    cirSel.has(b.dataset.u) ? cirSel.delete(b.dataset.u) : cirSel.add(b.dataset.u); renderCirPick();
  });
  $('#cirSave').onclick = () => {
    const name = $('#cirName').value.trim();
    if (!name) { $('#cirName').classList.add('bad'); return $('#cirName').focus(); }
    if (!cirSel.size) return toast('Pick at least one friend');
    const c = { id: cirEdit || newId().slice(0, 10), name, members: [...cirSel] };
    store.setPrefs({ circles: [...all().filter(x => x.id !== c.id), c].slice(0, 30) });
    close($('#cirDlg')); toast(cirEdit ? 'Circle saved' : `Circle "${name}" made`);
    setTimeout(() => document.dispatchEvent(new Event('bukas:circles')), 50); // open invite pickers redraw with it
  };
  $('#cirName').addEventListener('input', () => $('#cirName').classList.remove('bad'));
  $('#cirDel').onclick = async () => { if (!(await ask('Delete this circle? Your friends stay.'))) return; store.setPrefs({ circles: all().filter(x => x.id !== cirEdit) }); close($('#cirDlg')); toast('Circle deleted'); setTimeout(() => document.dispatchEvent(new Event('bukas:circles')), 50); };

  /* ---------- Block & report ---------- */
  function renderBlocked() {
    const b = [...(social.s?.blocked || [])];
    $('#fBlkWrap').hidden = !b.length;
    $('#fBlk').innerHTML = b.map(id => `<div class="frow">${av(prof(id))}<div class="fi"><b>${esc(prof(id).name)}</b><small>Can't send you requests or see your tasks</small></div><div class="fa"><button class="btn sm" data-unblock="${esc(id)}">Unblock</button></div></div>`).join('');
  }
  async function block(fid) {
    const who = fname(fid), ts = social.ties(fid), names = how => {
      const l = [...new Set(ts.filter(t => t.how === how).map(t => t.what))], m = l.slice(0, 4);
      return m.length ? m.join(', ') + (l.length > 4 ? ` and ${l.length - 4} more` : '') : '';
    };
    const [end, out, go] = ['end', 'out', 'go'].map(names);
    const more = [end && `• Ends: ${end}`, out && `• Takes them out of: ${out}`, go && `• You leave: ${go}`].filter(Boolean);
    if (!(await ask(`You stop being friends, and they can't send you requests or nudges.${more.length ? '\n\nIt also undoes what you share:\n' + more.join('\n') : ''}`,
      { title: `Block ${who}?`, ok: 'Block', danger: true }))) return;
    try { const left = await social.block(fid); close($('#frDlg')); toast(left ? `${who} is blocked, but ${left} shared thing${left > 1 ? 's' : ''} couldn't be undone` : `${who} is blocked`); } catch { oops(); }
  }
  let repFor = null;
  function report(fid) { repFor = fid; const f = $('#repForm'); f.reset(); f.querySelector('.err').textContent = ''; $('#repSub').textContent = fname(fid); show($('#repDlg')); }
  $('#repForm').addEventListener('submit', e => {
    e.preventDefault(); const f = e.target;
    busy(f.querySelector('[type=submit]'), async () => {
      try {
        await social.report(repFor, f.reason.value, f.text.value.trim());
        if (f.block.checked) await social.block(repFor);
        close($('#repDlg')); close($('#frDlg')); toast(f.block.checked ? 'Thanks. Report sent and they are blocked.' : 'Thanks. Report sent.');
      } catch { f.querySelector('.err').textContent = "Couldn't send. Check your connection."; }
    });
  });

  /* ---------- Invite link + QR ---------- */
  let QR = null;
  async function openInvite() {
    const url = `${location.origin}/?add=${encodeURIComponent(S.user.name)}`;
    $('#invUrl').value = url; $('#invShare').hidden = !navigator.share; $('#invQr').innerHTML = '<p class="hint">Making QR code…</p>';
    show($('#invDlg'));
    try {
      QR ||= (await import('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm')).default;
      const q = QR(0, 'M'); q.addData(url); q.make();
      $('#invQr').innerHTML = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
    } catch { $('#invQr').innerHTML = '<p class="hint">QR code needs a connection. You can still copy the link.</p>'; }
  }
  $('#fInvite').onclick = openInvite;
  $('#invCopy').onclick = () => navigator.clipboard?.writeText($('#invUrl').value).then(() => toast('Link copied'), () => $('#invUrl').select());
  $('#invShare').onclick = () => navigator.share?.({ title: 'Add me on Bukas', text: `Add me on Bukas: I'm ${S.user.name}`, url: $('#invUrl').value }).catch(() => {});

  /* ---------- Comments on Set tasks ---------- */
  let comId = null, comOff = null, coms = [];
  function openComments(id) {
    const t = social.s?.shared.find(x => x.id === id); if (!t) return toast("That Set task isn't here anymore.");
    comId = id; $('#comSub').textContent = t.name; $('#comList').innerHTML = '<p class="hint">Loading…</p>'; $('#comForm').reset();
    comOff?.(); comOff = social.comments(id, list => { coms = list; renderComments(list); });
    show($('#comDlg')); setTimeout(() => $('#comForm').text.focus(), 200);
  }
  function renderComments(list) {
    const el = $('#comList');
    el.innerHTML = list.length ? list.map(c => {
      const mine = c.from === S.user.uid, p = prof(c.from);
      return `<div class="com${mine ? ' me' : ''}">${mine ? '' : av(p, 'mini')}<div><small>${mine ? 'You' : esc(p.name)} · ${ago(c.at)}${mine ? ` · <button class="plain lnk" data-cdel="${esc(c.id)}">Delete</button>` : ''}</small><p>${esc(c.text)}</p></div></div>`;
    }).join('') : '<p class="hint">No comments yet. Say hi 👋</p>';
    el.scrollTop = el.scrollHeight;
  }
  $('#comDlg').addEventListener('close', () => { comOff?.(); comOff = null; comId = null; });
  $('#comList').addEventListener('click', e => {
    const b = e.target.closest('[data-cdel]'); if (!b) return;
    const tid = comId, c = coms.find(x => x.id === b.dataset.cdel); if (!c) return;
    social.uncomment(tid, c.id).then(() => toast('Comment deleted', { label: 'Undo', fn: () => social.putComment(tid, c).catch(oops) }), oops);
  });
  $('#comForm').addEventListener('submit', e => {
    e.preventDefault(); const f = e.target, text = f.text.value.trim(); if (!text || !comId) return;
    const id = comId;
    busy(f.querySelector('[type=submit]'), async () => {
      try { const cid = await social.comment(id, text); f.reset(); api.notify({ kind: 'comment', id, cid }); } catch { oops(); }
    });
  });

  /* ---------- Study together ---------- */
  // Start a session with friends, or (the host, mid-session) add more people to the one running: addSid
  let sesLen = 25, sesSel = new Set(), addSid = null, sesIn = new Set();
  const live = x => x.endAt > Date.now();
  const sesMax = () => (addSid ? 8 - sesIn.size : 7); // 8 people in a session at most
  function openSession(sid) {
    if (!social.on) return toast('Focusing with friends needs sync turned on.');
    const x = sid ? social.s.sessions.find(z => z.id === sid && live(z)) : null;
    if (sid && !x) return toast('That session already ended.');
    addSid = x ? x.id : null; sesIn = new Set(x ? x.members : []);
    sesSel = new Set(); $('#sesErr').textContent = ''; $('#sesName').value = '';
    $('#sesH').textContent = x ? 'Add people' : 'Focus with friends';
    $('#sesSub').textContent = x ? 'They get an invite in their Inbox and join the countdown where it is now.' : 'Everyone gets the same countdown, and your status shows 📚 Studying.';
    for (const el of ['#sesLenL', '#sesLen', '#sesName']) $(el).hidden = !!x;
    $('#sesGo').textContent = x ? 'Invite' : 'Start';
    renderSes(); show($('#sesDlg'));
  }
  function renderSes() {
    $$('#sesLen button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.m === sesLen)));
    const fr = [...social.s.friends].filter(([, f]) => f.status === 'friends').map(([fid]) => fid).sort((a, b) => fname(a).localeCompare(fname(b)));
    $('#sesPick').innerHTML = fr.length ? fr.map(id => sesIn.has(id)
      ? `<button type="button" class="chip pchip in" aria-pressed="true" disabled title="Already in this session">${avS(prof(id), 'mini')}${esc(fname(id))} ✓</button>`
      : `<button type="button" class="chip pchip" data-u="${esc(id)}" aria-pressed="${sesSel.has(id)}">${avS(prof(id), 'mini')}${esc(fname(id))}</button>`).join('') : '<p class="hint left">Add friends first.</p>';
    const cs = api.circles();
    $('#sesCir').hidden = false;
    $('#sesCir').innerHTML = !cs.length ? api.cirRow(fr, () => false) : cs.map(c => `<button type="button" class="chip cchip" data-cir="${esc(c.id)}" aria-pressed="${c.members.every(m => sesSel.has(m) || sesIn.has(m))}">◎ ${esc(c.name)}</button>`).join('');
  }
  $('#sesLen').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (b) { sesLen = +b.dataset.m; renderSes(); } });
  $('#sesPick').addEventListener('click', e => {
    const b = e.target.closest('[data-u]'); if (!b) return;
    if (!sesSel.has(b.dataset.u) && sesSel.size >= sesMax()) return toast(addSid ? 'A session holds 8 people at most' : 'Up to 7 friends');
    sesSel.has(b.dataset.u) ? sesSel.delete(b.dataset.u) : sesSel.add(b.dataset.u); renderSes();
  });
  $('#sesCir').addEventListener('click', e => {
    const b = e.target.closest('[data-cir]'); if (!b) return;
    const c = api.circles().find(x => x.id === b.dataset.cir); if (!c) return;
    const ms = c.members.filter(m => !sesIn.has(m));
    ms.every(m => sesSel.has(m)) ? ms.forEach(m => sesSel.delete(m)) : ms.forEach(m => sesSel.add(m));
    sesSel = new Set([...sesSel].slice(0, sesMax())); renderSes();
  });
  $('#sesGo').onclick = () => {
    if (!sesSel.size) return ($('#sesErr').textContent = 'Invite at least one friend.');
    if (addSid) return busy($('#sesGo'), async () => {
      const n = sesSel.size;
      try { await social.addToSession(addSid, [...sesSel]); close($('#sesDlg')); toast(n === 1 ? `Invited ${fname([...sesSel][0])} 📚` : `Invited ${n} friends 📚`); }
      catch (err) { console.warn('[Bukas] add to session', err); $('#sesErr').textContent = "Couldn't invite. Check your connection."; }
    });
    busy($('#sesGo'), async () => {
      try {
        const id = await social.startSession([...sesSel], sesLen, $('#sesName').value.trim().slice(0, 40));
        api.sb.joinSession({ id, endAt: Date.now() + sesLen * 60e3, min: sesLen, host: true });
        api.notify({ kind: 'session', id });
        close($('#sesDlg')); toast(`Focus session started · ${sesLen} min 📚`);
      } catch { $('#sesErr').textContent = "Couldn't start. Check your connection."; }
    });
  };
  // Invitations: pop up once per session (held during Do not disturb / Sleeping)
  const seen = new Set(JSON.parse(sessionStorage.getItem('doo.sesSeen') || '[]'));
  let inv = null;
  function checkSessions(forceId) {
    const s = social.s; if (!s || document.body.dataset.auth !== 'in') return;
    const me = S.user.uid;
    const x = s.sessions.find(z => live(z) && z.by !== me && !z.joined?.[me] && (forceId ? z.id === forceId : !seen.has(z.id)));
    if (!x || (!forceId && (api.quiet() || document.querySelector('dialog[open]'))) || api.sb.session()) return;
    if (forceId && document.querySelector('dialog[open]')) return;
    inv = x; seen.add(x.id); sessionStorage.setItem('doo.sesSeen', JSON.stringify([...seen].slice(-30)));
    const p = prof(x.by), left = Math.max(1, Math.round((x.endAt - Date.now()) / 60e3));
    $('#sesInAv').innerHTML = avS(p, 'xl'); $('#sesInTitle').textContent = `${p.name} is focusing 📚`;
    $('#sesInText').textContent = `${x.name ? x.name + ' · ' : ''}${left} min left. Join the session?`;
    show($('#sesInDlg'));
  }
  $('#sesInNo').onclick = () => close($('#sesInDlg'));
  $('#sesInJoin').onclick = () => {
    const x = inv; close($('#sesInDlg')); if (!x || !live(x)) return toast('That session already ended.');
    joinSession(x);
  };
  function joinSession(x) {
    if (!x || !live(x)) return toast('That session already ended.');
    social.joinSession(x.id, true).then(() => { api.sb.joinSession({ id: x.id, endAt: x.endAt, min: x.min }); api.sb.open(); toast('Joined · focus time 📚'); }, oops);
  }

  function onSocial() {
    if (S.sec === 'friends') renderFriendsExtras();
    if ($('#comDlg').open && comId && !social.s?.shared.some(x => x.id === comId)) close($('#comDlg'));
  }
  function renderFriendsExtras() { if (!social.s) return; renderFeed(); renderCircles(); renderBlocked(); }

  document.addEventListener('bukas:circles', () => { if ($('#sesDlg').open) renderSes(); });
  return { renderFriendsExtras, block, report, openInvite, openComments, openSession, joinSession, checkSessions, onSocial, openCircle: id => openCircle(id),
    acts: () => feed().map(a => ({ p: prof(a.owner), who: a.owner === S.user.uid ? 'You' : prof(a.owner).name, t: a.name, when: ago(a.at) })) };
}
