// Day counters: cards, the Customize dialog, effects, and milestone / monthsary / memory pop-ups.
// Stored in counters/{id}: private (members = [owner]) or shared with the friend (both can edit).
import { social } from './social.js';
import { specialDays } from './remind.js';
import { squeeze } from './crop.js';
import {
  $, $$, esc, avS, ymd, parse, fmt, T, newId, LONG, IMG, ctrInfo, ctrCount, monthsary, ordinal, CTR,
 ask} from './util.js';

const KINDS = { friends: ['🤝', 'Days as friends'], lovers: ['💞', 'Days as lovers'], custom: ['⭐', 'Custom'], countdown: ['⏳', 'Countdown'] };
const STYLES = [['auto', 'Years + days'], ['days', 'Days'], ['ymd', 'Years, months, days'], ['weeks', 'Weeks'], ['live', 'Live clock']];
const THEMES = [['auto', 'Default'], ['rose', 'Rose'], ['sunset', 'Sunset'], ['ocean', 'Ocean'], ['forest', 'Forest'], ['night', 'Night'], ['lavender', 'Lavender']];
// Effects: n particles, m = motion, ch = characters (or a CSS shape)
const FX = {
  hearts: { g: 'Romantic', l: 'Floating hearts', i: '💗', n: 9, m: 'rise', ch: ['💗', '💖', '💕', '❤️'], t: 7 },
  petals: { g: 'Romantic', l: 'Falling petals', i: '🌸', n: 11, m: 'fall', shape: 'petal', t: 9 },
  heartbeat: { g: 'Romantic', l: 'Heartbeat glow', i: '💓', special: 1 },
  butterflies: { g: 'Romantic', l: 'Butterflies', i: '🦋', n: 3, m: 'flutter', ch: ['🦋'], t: 11 },
  letters: { g: 'Romantic', l: 'Love letters', i: '💌', n: 5, m: 'rise', ch: ['💌', '💌', '💗'], t: 10 },
  roses: { g: 'Romantic', l: 'Rose bloom', i: '🌹', n: 5, m: 'bloom', ch: ['🌹'], t: 8 },
  cupid: { g: 'Romantic', l: "Cupid's arrows", i: '💘', n: 3, m: 'arrow', ch: ['💘'], t: 6 },
  kisses: { g: 'Romantic', l: 'Kiss marks', i: '💋', n: 6, m: 'pop', ch: ['💋'], t: 5 },
  sparkles: { g: 'Magical', l: 'Sparkles', i: '✨', n: 14, m: 'twinkle', ch: ['✦', '✧', '✦'], t: 3 },
  stars: { g: 'Magical', l: 'Stars + shooting star', i: '🌠', special: 1 },
  fireflies: { g: 'Magical', l: 'Fireflies', i: '🪲', n: 10, m: 'wander', shape: 'glow', t: 9 },
  aurora: { g: 'Magical', l: 'Aurora shimmer', i: '🌌', special: 1 },
  fairydust: { g: 'Magical', l: 'Fairy dust', i: '🧚', n: 16, m: 'swoop', ch: ['✦', '·', '✧'], t: 5 },
  orbs: { g: 'Magical', l: 'Glowing orbs', i: '🔮', n: 6, m: 'breathe', shape: 'orb', t: 12 },
  galaxy: { g: 'Magical', l: 'Galaxy swirl', i: '🌀', special: 1 },
  moon: { g: 'Magical', l: 'Moon phases', i: '🌙', special: 1 },
  confetti: { g: 'Fun', l: 'Confetti', i: '🎊', n: 18, m: 'fall', shape: 'conf', t: 6 },
  balloons: { g: 'Fun', l: 'Balloons', i: '🎈', n: 5, m: 'rise', ch: ['🎈'], t: 12 },
  bubbles: { g: 'Fun', l: 'Bubbles', i: '🫧', n: 10, m: 'rise', shape: 'bubble', t: 9 },
  emoji: { g: 'Fun', l: 'Emoji rain', i: '🌧️', n: 10, m: 'fall', ch: null, t: 8 },
  snow: { g: 'Seasonal', l: 'Snow', i: '❄️', n: 20, m: 'fall', shape: 'flake', t: 10 },
  leaves: { g: 'Seasonal', l: 'Autumn leaves', i: '🍂', n: 9, m: 'fall', ch: ['🍂', '🍁', '🍂'], t: 9 },
  rain: { g: 'Seasonal', l: 'Rain', i: '🌧️', n: 24, m: 'rain', shape: 'drop', t: 1.1 },
  sunrays: { g: 'Seasonal', l: 'Sun rays', i: '☀️', special: 1 },
};
const GROUPS = ['Romantic', 'Magical', 'Fun', 'Seasonal'];
const CONF = ['#F06292', '#FFD54F', '#4FC3F7', '#81C784', '#BA68C8', '#FF8A65'];

// Small seeded random so a card's particles don't jump around on every re-render
const rnd = seed => { let s = seed % 233280; return () => (s = (s * 9301 + 49297) % 233280) / 233280; };
const hash = str => [...String(str)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

// Moon phase today (0 new → .5 full → 1 new) as an SVG
function moonSVG() {
  const p = (((Date.now() - Date.UTC(2000, 0, 6, 18, 14)) / 864e5) % 29.530588853 + 29.530588853) % 29.530588853 / 29.530588853;
  const k = Math.cos(2 * Math.PI * p), rx = Math.abs(k).toFixed(3), wax = p < 0.5;
  const sweep = wax ? (k > 0 ? 0 : 1) : (k > 0 ? 1 : 0);
  return `<svg viewBox="-1.1 -1.1 2.2 2.2"><circle r="1" fill="rgba(255,255,255,.14)"/><path d="M0,-1 A1,1 0 0 ${wax ? 1 : 0} 0,1 A${rx},1 0 0 ${sweep} 0,-1Z" fill="#FFF3C4"/></svg>`;
}
export function fxHTML(c) {
  const f = FX[c.effect]; if (!f) return '';
  const r = rnd(hash(c.id || c.since || 'x'));
  let h = '';
  if (f.special) {
    if (c.effect === 'heartbeat') h = '<b></b>';
    else if (c.effect === 'aurora') h = '<b></b><b></b><b></b>';
    else if (c.effect === 'sunrays') h = '<b></b>';
    else if (c.effect === 'stars' || c.effect === 'moon') {
      for (let i = 0; i < (c.effect === 'stars' ? 28 : 10); i++) h += `<b class="st" style="--x:${(r() * 100).toFixed(1)}%;--y:${(r() * 100).toFixed(1)}%;--d:${(-r() * 4).toFixed(2)}s;--s:${(0.5 + r()).toFixed(2)}"></b>`;
      h += c.effect === 'stars' ? '<b class="shoot"></b>' : `<b class="moon">${moonSVG()}</b>`;
    } else if (c.effect === 'galaxy') {
      let g = '';
      for (let i = 0; i < 60; i++) { const arm = i % 3, t = i / 60 * 3.2, a = t * 2.2 + arm * 2.094, rr = 4 + t * 13; g += `<b style="left:${(50 + Math.cos(a) * rr).toFixed(1)}%;top:${(50 + Math.sin(a) * rr * 0.55).toFixed(1)}%;--s:${(0.4 + r() * 0.9).toFixed(2)}"></b>`; }
      h = `<span class="gx">${g}</span>`;
    }
    return `<i class="fx fx-${c.effect}" aria-hidden="true">${h}</i>`;
  }
  const chars = f.ch || [c.fxEmoji || '🌸'];
  for (let i = 0; i < f.n; i++) {
    const s = (0.7 + r() * 0.8).toFixed(2), t = (f.t * (0.75 + r() * 0.6)).toFixed(2);
    const d = f.m === 'swoop' ? (-(i * 0.07)).toFixed(2) : (-r() * f.t).toFixed(2);
    let x = (r() * 92 + 2).toFixed(1), y = (r() * 80 + 6).toFixed(1);
    if (f.m === 'bloom') { const corner = i % 4; x = corner % 2 ? (82 + r() * 12).toFixed(1) : (2 + r() * 10).toFixed(1); y = corner < 2 ? (4 + r() * 14).toFixed(1) : (60 + r() * 22).toFixed(1); }
    const vars = `--x:${x}%;--y:${y}%;--d:${d}s;--t:${t}s;--s:${s};--ax:${(r() * 60 - 30).toFixed(0)}cqw;--ay:${(r() * 50 - 25).toFixed(0)}cqh;--bx:${(r() * 60 - 30).toFixed(0)}cqw;--by:${(r() * 50 - 25).toFixed(0)}cqh;--c:${CONF[i % CONF.length]}`;
    h += `<b class="${f.shape ? 'sh-' + f.shape : ''}" style="${vars}">${f.shape ? '' : esc(chars[i % chars.length])}</b>`;
  }
  return `<i class="fx fx-${c.effect} m-${f.m}" aria-hidden="true">${h}</i>`;
}

export function initCounters(api) {
  const { S, toast, oops, show, close, busy, fname } = api;
  const me = () => S.user?.uid;
  const other = c => (c.owner === me() ? c.friend : c.owner);
  const prof = uid => (uid === me() ? S.user : social.s?.profiles.get(uid)) || { name: '…' };
  const list = () => (social.s?.counters || []).filter(c => api.isFriend(other(c)) || c.owner === me());
  const kindLbl = c => (c.kind === 'countdown' ? 'until ' + (c.label || 'the big day') : c.kind === 'custom' ? c.label || 'together' : CTR[c.kind]?.[1] || '');

  /* ---------- Card ---------- */
  function cardHTML(c, tag = 'button') {
    const i = ctrInfo(c); if (!i) return '';
    const o = other(c), p = prof(o), shared = c.members?.length > 1;
    const ms = c.monthsary ? monthsary(c) : null;
    const avs = c.avatars === 'both' ? `<span class="ctr-avs">${avS(S.user, 'lg')}${avS(p, 'lg')}</span>` : avS(p, 'lg');
    const lines = [`${i.cd ? 'On' : 'Since'} ${fmt(parse(c.since), LONG)}`];
    if (i.next) lines.push(`Next: ${i.next}`);
    if (ms && ms.m >= 0 && i.n >= 0 && !i.cd) lines.push(ms.today && ms.m % 12 ? `Happy ${ordinal(ms.m)} monthsary today!` : `${ordinal(ms.m + 1)} monthsary in ${ms.inDays} day${ms.inDays === 1 ? '' : 's'}`);
    const mems = [...(c.memories || [])].sort((a, b) => a.date.localeCompare(b.date)).slice(-4);
    const tl = mems.length ? `<span class="ctr-tl">${mems.map(m => `<span><i></i><b>${esc(m.text)}</b><small>${fmt(parse(m.date), { month: 'short', day: 'numeric', year: 'numeric' })}</small></span>`).join('')}</span>` : '';
    const badge = shared ? `<span class="ctr-sh">👥 ${c.owner === me() ? 'Shared with ' + esc(p.name) : 'Shared by ' + esc(p.name)}</span>` : '';
    // Shared counters hold the other person's data: only allow known values in markup
    const ph = c.photo && IMG.test(c.photo) ? ` style="--ph:url('${c.photo}')"` : '';
    const th = THEMES.some(([v]) => v === c.theme) ? c.theme : 'auto', kd = KINDS[c.kind] ? c.kind : 'custom';
    const cls = `ctr-card th-${th} k-${kd}${ph ? ' has-ph' : ''}`;
    const attrs = tag === 'button' ? ` class="plain ${cls}" data-ctr="${esc(c.id)}" aria-label="${esc(i.text)} with ${esc(p.name)}. Customize"` : ` class="${cls}"`;
    return `<${tag}${attrs}${ph}>${fxHTML(c)}${avs}<span class="ctr-i">${badge}<b class="ctr-n"${c.style === 'live' && (i.cd ? i.left > 0 : i.n >= 0) ? ` data-live="${esc(c.since)}"${i.cd ? ' data-cd' : ''}` : ''}>${esc(ctrCount(c, c.style))}</b>`
      + `<span class="ctr-l">${esc(i.emo)} ${i.cd ? (i.left > 0 ? esc(kindLbl(c)) + ' · ' : esc(i.lbl) + ' · ') : i.n < 0 ? '' : esc(kindLbl(c)) + ' '}with ${esc(p.name)}</span><small>${lines.map(esc).join(' · ')}</small>${tl}</span></${tag}>`;
  }
  // Upcoming countdowns first (soonest on top), then counters (longest first)
  function sorted() {
    const key = c => { const i = ctrInfo(c); return !i ? 1e9 : i.cd && i.left >= 0 ? -1e7 + i.left : -i.n; };
    return list().sort((a, b) => key(a) - key(b));
  }
  // Friends → Day counters
  function render(fr) {
    $('#fCtr').hidden = !fr.length; $('#fCtrNone').hidden = !!fr.length; $('#fCtrHint').hidden = !fr.length || !list().length;
    $('#fCtr').innerHTML = sorted().map(c => cardHTML(c)).join('')
      + `<button class="plain ctr-new" id="ctrNew" type="button"><b>＋</b> New day counter</button>`;
  }
  // A friend's settings: their counters + add
  function renderFor(fid) { $('#frCtrs').innerHTML = chipsFor(fid); }
  function chipsFor(fid) {
    const cs = list().filter(c => other(c) === fid);
    return cs.map(c => { const i = ctrInfo(c); return `<button type="button" class="chip" data-ctr="${esc(c.id)}">${esc(i?.emo || '⭐')} ${esc(ctrCount(c, c.style === 'live' ? 'auto' : c.style))}${c.members?.length > 1 ? ' 👥' : ''}</button>`; }).join('')
      + `<button type="button" class="chip" data-ctr-new="${esc(fid)}">＋ New counter</button>`;
  }
  document.addEventListener('click', e => {
    const n = e.target.closest('#ctrNew, [data-ctr-new]');
    if (n) { if (n.dataset.ctrNew) close(n.closest('dialog') || $('#frDlg')); return setTimeout(() => open(null, n.dataset.ctrNew || ''), n.dataset.ctrNew ? 180 : 0); }
    const b = e.target.closest('[data-ctr]'); if (!b || !b.closest('#fCtr, #frCtrs, #fcTog')) return;
    const inDlg = b.closest('#frCtrs, #fcTog'); if (inDlg) close(b.closest('dialog'));
    setTimeout(() => open(b.dataset.ctr), inDlg ? 180 : 0);
  });
  // Live clocks tick every second
  setInterval(() => {
    if (document.hidden) return;
    $$('[data-live]').forEach(el => { const c = { kind: 'cd' in el.dataset ? 'countdown' : 'friends', since: el.dataset.live }; el.textContent = ctrCount(c, 'live'); });
  }, 1000);

  /* ---------- Customize dialog ---------- */
  const dlg = $('#ctrDlg');
  let D = null, isNew = false, from = null; // from: opened from the Love page ({ kind, since, done })
  const friends = () => [...(social.s?.friends || [])].filter(([, f]) => f.status === 'friends').map(([fid]) => fid).sort((a, b) => fname(a).localeCompare(fname(b)));
  $('#cdStyle').innerHTML = STYLES.map(([v, l]) => `<button type="button" class="chip" data-v="${v}">${l}</button>`).join('');
  $('#cdTheme').innerHTML = THEMES.map(([v, l]) => `<button type="button" class="plain cd-th th-${v}" data-v="${v}" aria-label="${l} theme"><span>${l}</span></button>`).join('');
  $('#cdFx').innerHTML = `<div class="chips"><button type="button" class="chip" data-fx="">None</button></div>`
    + GROUPS.map(g => `<p class="lbl">${g}</p><div class="chips">${Object.entries(FX).filter(([, f]) => f.g === g).map(([k, f]) => `<button type="button" class="chip" data-fx="${k}">${f.i} ${f.l}</button>`).join('')}</div>`).join('');

  function open(id, fid = '', opts = null) {
    if (!social.on) return toast('Day counters need sync turned on.');
    const c = id ? list().find(x => x.id === id) : null;
    if (id && !c) return toast("That counter isn't here anymore.");
    const fr = friends(); if (!c && !fr.length) return toast('Add a friend first.');
    isNew = !c; from = opts;
    const f0 = fid || fr[0];
    D = c ? JSON.parse(JSON.stringify(c)) : {
      id: newId().replace(/[^A-Za-z0-9]/g, '').slice(0, 20), owner: me(), friend: f0, members: [me()], kind: 'friends',
      since: S.soc?.friends.get(f0)?.since ? ymd(new Date(S.soc.friends.get(f0).since)) : ymd(T.today),
      label: '', emoji: '', style: 'auto', monthsary: false, memories: [], theme: 'auto', photo: '', avatars: 'one', effect: '', fxEmoji: '',
      ...(from ? { kind: from.kind, since: from.since || ymd(T.today), members: [me(), f0], avatars: 'both' } : {}), // a new one for the two of you
    };
    $('#cdTitle').textContent = isNew ? 'New day counter' : 'Customize counter';
    $('#cdWith').innerHTML = fr.map(x => `<option value="${esc(x)}">With ${esc(fname(x))}</option>`).join('');
    $('#cdErr').textContent = '';
    tab('count'); fill(); show(dlg);
  }
  function fill() {
    const act = document.activeElement;
    $('#cdWithRow').hidden = !isNew || !!from; $('#cdWith').value = D.friend;
    const cd = D.kind === 'countdown';
    $('#cdKind').value = D.kind; $('#cdCustom').hidden = D.kind !== 'custom' && !cd;
    $('#cdLbl').placeholder = cd ? 'Counting down to? e.g. our trip' : 'What are you counting? e.g. since we met';
    $('#cdEmo').placeholder = cd ? '⏳' : '⭐';
    $('#cdSinceLbl').textContent = cd ? 'Counting down to' : 'Counting from';
    $('#cdSince').setAttribute('aria-label', cd ? 'Counting down to' : 'Counting from');
    $('#cdMonthRow').hidden = cd;
    if (act !== $('#cdLbl')) $('#cdLbl').value = D.label || '';
    if (act !== $('#cdEmo')) $('#cdEmo').value = D.emoji || '';
    if (act !== $('#cdSince')) $('#cdSince').value = D.since;
    $$('#cdStyle [data-v]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === (D.style || 'auto'))));
    $('#cdMonth').checked = !!D.monthsary;
    const mem = [...(D.memories || [])].sort((a, b) => a.date.localeCompare(b.date));
    $('#cdMems').innerHTML = mem.length ? mem.map(m => `<div class="cd-mem"><b>${esc(m.text)}</b><small>${fmt(parse(m.date), LONG)}</small><button type="button" class="ic x" data-mrm="${esc(m.id)}" aria-label="Remove ${esc(m.text)}">&times;</button></div>`).join('') : '<p class="hint left">No memories yet. Add your first date, first trip…</p>';
    $$('#cdTheme [data-v]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === (D.theme || 'auto'))));
    $('#cdPhotoX').hidden = $('#cdCrop').hidden = !D.photo;
    $$('#cdAvs [data-v]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === (D.avatars || 'one'))));
    $$('#cdFx [data-fx]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.fx === (D.effect || ''))));
    $('#cdFxEmoRow').hidden = D.effect !== 'emoji'; if (act !== $('#cdFxEmo')) $('#cdFxEmo').value = D.fxEmoji || '';
    const shared = D.members.length > 1, mine = D.owner === me(), nm = fname(D.friend === me() ? D.owner : D.friend);
    $$('#ctrDlg .fn2').forEach(x => (x.textContent = nm));
    $$('#cdShare [data-v]').forEach(b => { b.setAttribute('aria-pressed', String((b.dataset.v === '1') === shared)); b.disabled = !mine; });
    $('#cdShareNote').textContent = !mine ? `${nm} shared this with you. You can both edit it. Remove it to stop seeing it.`
      : shared ? `${nm} sees this counter in their Day counters and can edit it too.` : `Only you can see this counter.`;
    $('#cdDel').hidden = isNew; $('#cdDel').textContent = mine ? 'Delete' : 'Remove from my counters';
    $('#cdPrev').innerHTML = cardHTML(D, 'div');
  }
  function tab(t) {
    $$('#cdTabs [data-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === t)));
    $$('#ctrDlg [data-pane]').forEach(p => (p.hidden = p.dataset.pane !== t));
  }
  $('#cdTabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) tab(b.dataset.tab); });
  const set = patch => { Object.assign(D, patch); fill(); };
  $('#cdWith').onchange = e => { const f = e.target.value, s = S.soc?.friends.get(f)?.since; set({ friend: f, ...(D.kind === 'friends' && s ? { since: ymd(new Date(s)) } : {}) }); };
  $('#cdKind').onchange = e => { // a countdown needs a future date: default to 30 days from now
    const k = e.target.value, fut = k === 'countdown' && D.since <= ymd(T.today);
    set({ kind: k, ...(fut ? { since: ymd(new Date(T.today.getFullYear(), T.today.getMonth(), T.today.getDate() + 30)) } : {}), ...(k === 'countdown' ? { monthsary: false } : {}) });
  };
  $('#cdLbl').oninput = e => set({ label: e.target.value.slice(0, 30) });
  $('#cdEmo').oninput = e => set({ emoji: firstChar(e.target.value.trim()) });
  $('#cdSince').onchange = e => { if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) set({ since: e.target.value }); };
  $('#cdStyle').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) set({ style: b.dataset.v }); });
  $('#cdMonth').onchange = e => set({ monthsary: e.target.checked });
  $('#cdMemAdd').onclick = () => {
    const d = $('#cdMemDate').value, t = $('#cdMemText').value.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !t) return toast('Pick a date and write what happened');
    if ((D.memories || []).length >= 50) return toast('Up to 50 memories');
    set({ memories: [...(D.memories || []), { id: newId().slice(0, 8), date: d, text: t.slice(0, 40) }] });
    $('#cdMemText').value = ''; $('#cdMemDate').value = '';
  };
  $('#cdMems').addEventListener('click', e => { const b = e.target.closest('[data-mrm]'); if (b) set({ memories: D.memories.filter(m => m.id !== b.dataset.mrm) }); });
  $('#cdTheme').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) set({ theme: b.dataset.v }); });
  $('#cdAvs').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) set({ avatars: b.dataset.v }); });
  $('#cdFx').addEventListener('click', e => { const b = e.target.closest('[data-fx]'); if (b) { set({ effect: b.dataset.fx }); if (b.dataset.fx === 'emoji' && !D.fxEmoji) $('#cdFxEmo').focus(); } });
  $('#cdFxEmo').oninput = e => set({ fxEmoji: firstChar(e.target.value.trim()) });
  $('#cdShare').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b && D.owner === me()) set({ members: b.dataset.v === '1' ? [D.owner, D.friend] : [D.owner] }); });
  // Background photo: cropped to the card's shape, at most 900×500, JPEG
  let pic = null; // { src, cut } of the photo just added, so it can be cropped again from the original
  async function cropPic(src, cut) {
    const mine = D?.id;
    try { const r = await api.crop(src, { shapes: ['card'], cut, title: 'Crop for the card' }); if (r && D?.id === mine) { pic = { src, cut: r.cut, id: mine }; set({ photo: squeeze(r.canvas, 380000, [[900, .78], [900, .6], [800, .5]]) }); } }
    catch (x) { console.warn(x); toast("That photo couldn't be opened. Try a JPG or PNG."); }
  }
  $('#cdPhoto').onclick = () => $('#cdPhotoIn').click();
  $('#cdPhotoX').onclick = () => { pic = null; set({ photo: '' }); };
  $('#cdPhotoIn').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) cropPic(f); };
  $('#cdCrop').onclick = () => (pic?.id === D.id ? cropPic(pic.src, pic.cut) : cropPic(D.photo));
  $('#cdSave').onclick = () => {
    if (D.kind === 'custom' && !D.label) { tab('count'); $('#cdLbl').focus(); return ($('#cdErr').textContent = 'Write what you are counting, e.g. "since we met".'); }
    if (D.effect === 'emoji' && !D.fxEmoji) { tab('fx'); return ($('#cdErr').textContent = 'Pick an emoji to rain.'); }
    busy($('#cdSave'), async () => {
      try { await social.putCounter(D); from?.done?.(D.id); close(dlg); toast(isNew ? 'Counter added 💞' : 'Counter saved'); }
      catch (x) { console.warn(x); $('#cdErr').textContent = "Couldn't save. If this keeps happening, publish the latest firestore.rules."; }
    });
  };
  $('#cdDel').onclick = async () => {
    const mine = D.owner === me(), nm = fname(other(D));
    if (!(await ask(mine ? `Delete this counter${D.members.length > 1 ? ` for you and ${nm}` : ''}?` : `Remove this counter? ${nm} keeps it.`))) return;
    busy($('#cdDel'), async () => {
      try { await (mine ? social.delCounter(D.id) : social.leaveCounter(D)); close(dlg); toast(mine ? 'Counter deleted' : 'Removed from your counters'); } catch { oops(); }
    });
  };
  const firstChar = v => { try { return [...new Intl.Segmenter().segment(v)][0]?.segment || ''; } catch { return [...v][0] || ''; } };

  /* ---------- Move old private counters (stored in notes) into counters/ ---------- */
  const moved = new Set();
  async function migrate() {
    const s = social.s; if (!s?.ctrReady) return;
    for (const [fid, n] of s.notes) {
      if (!n.ctr?.kind || moved.has(fid) || !api.isFriend(fid)) continue;
      moved.add(fid);
      const c = { id: newId().replace(/[^A-Za-z0-9]/g, '').slice(0, 20), owner: me(), friend: fid, members: [me()], kind: n.ctr.kind, since: n.ctr.since,
        label: n.ctr.label || '', emoji: n.ctr.emoji || '', style: 'auto', monthsary: false, memories: [], theme: 'auto', photo: '', avatars: 'one', effect: '', fxEmoji: '' };
      try { if (ctrInfo(c)) await social.putCounter(c); await social.setNote(fid, { ctr: null }); } catch (e) { console.warn('[Doo] counter move', e); moved.delete(fid); }
    }
  }

  /* ---------- Pop-ups: milestones, monthsaries, memory anniversaries (once per day each) ---------- */
  let popNow = null;
  function events(c) {
    const i = ctrInfo(c), out = [];
    if (i?.cd) { // countdown day: one pop-up
      if (i.left === 0) out.push({ k: 'cd', emo: i.emo, title: `${i.lbl} is today! 🎉`, text: `The countdown with ${prof(other(c)).name} is over. Enjoy it!` });
      return out;
    }
    if (!i || i.n <= 0) return out;
    const nm = prof(other(c)).name;
    if (i.milestone) out.push({ k: 'm', emo: i.emo, title: i.anniv ? `${i.y}-year anniversary! 🎉` : `${i.n.toLocaleString('en-US')} days ${kindLbl(c)}! 🎉`, text: `Today it's ${i.anniv ? `${i.y} year${i.y > 1 ? 's' : ''}` : `${i.n.toLocaleString('en-US')} days`} ${kindLbl(c)} with ${nm}.` });
    const ms = c.monthsary ? monthsary(c) : null;
    if (ms?.today && ms.m % 12) out.push({ k: 'mo', emo: '🌙', title: `Happy ${ordinal(ms.m)} monthsary! 💞`, text: `${ms.m} month${ms.m > 1 ? 's' : ''} ${kindLbl(c)} with ${nm} today.` });
    const md = ymd(T.today).slice(5);
    for (const m of c.memories || []) {
      const yrs = T.today.getFullYear() - +m.date.slice(0, 4);
      if (m.date.slice(5) === md && yrs > 0) out.push({ k: 'mem' + m.id, emo: '📸', title: `${yrs} year${yrs > 1 ? 's' : ''} since ${m.text}`, text: `${fmt(parse(m.date), LONG)} with ${nm}. Happy anniversary of that day!` });
    }
    return out;
  }
  function check() {
    if (!social.s || popNow || document.body.dataset.auth !== 'in' || document.querySelector('dialog[open]') || api.quiet()) return;
    const day = ymd(T.today), seen = JSON.parse(localStorage.getItem('doo.ms2') || '{}');
    for (const c of list()) {
      const o = other(c); if (!social.s.profiles.has(o)) continue;
      for (const ev of events(c)) {
        const key = c.id + ':' + ev.k; if (seen[key] === day) continue;
        seen[key] = day; localStorage.setItem('doo.ms2', JSON.stringify(seen)); popNow = o;
        $('#msAv').innerHTML = avS(prof(o), 'xl'); $('#msEmo').textContent = ev.emo; $('#msTitle').textContent = ev.title; $('#msText').textContent = ev.text;
        show($('#msDlg')); return;
      }
    }
  }
  // Monthsaries and anniversaries coming up, while Bukas is open (the server sends them in the morning when notifications are on).
  // On the day itself a counter has its own pop-up above. love: { other, since } from the Love page
  function remind(love) {
    if (!social.s || !S.user || api.quiet()) return;
    const nm = o => social.s.profiles.get(o)?.name || '', src = [];
    if (love) src.push({ id: 'love', other: love.other, name: nm(love.other), since: love.since, months: true, url: './?open=love' });
    for (const c of list()) if (c.kind !== 'countdown') src.push({ id: c.id, other: other(c), name: nm(other(c)), since: c.since, months: !!c.monthsary,
      how: c.kind === 'lovers' ? '' : c.kind === 'friends' ? 'as friends' : c.label || 'together', memories: c.memories, url: './?open=friends' });
    const KEY = 'doo.daysent', sent = JSON.parse(localStorage.getItem(KEY) || '[]'), n0 = sent.length;
    for (const e of specialDays(src.filter(c => c.name), T.today)) {
      if (sent.includes(e.k) || (e.n === 0 && !e.k.startsWith('love:'))) continue;
      sent.push(e.k); api.note(e.title, e.body, 'day-' + e.k, e.url, e.title);
    }
    if (sent.length !== n0) try { localStorage.setItem(KEY, JSON.stringify(sent.slice(-100))); } catch {}
  }
  $('#msOk').onclick = () => close($('#msDlg'));
  $('#msNudge').onclick = () => { const fid = popNow; close($('#msDlg')); setTimeout(() => api.openNudge(fid), 180); };
  $('#msDlg').addEventListener('close', () => { popNow = null; });

  function onSocial() { migrate(); if (dlg.open && D && !isNew && !list().some(c => c.id === D.id)) { close(dlg); toast('That counter was removed.'); } }
  return { top: () => sorted().filter(c => ctrInfo(c)).map(c => ({ id: c.id, emo: ctrInfo(c).emo || '⭐', n: ctrCount(c, c.style === 'live' ? 'auto' : c.style), t: `${c.kind === 'countdown' ? '' : kindLbl(c) + ' '}with ${prof(other(c)).name}` })),
    all: () => list().filter(c => ctrInfo(c)).map(c => ({ ...c, name: `${ctrInfo(c).emo || '⭐'} ${c.kind === 'countdown' ? 'Countdown ' : ''}${kindLbl(c)} with ${prof(other(c)).name}` })), with: fid => list().filter(c => other(c) === fid && ctrInfo(c)), render, renderFor, chipsFor, open, check, remind, onSocial, cardHTML };
}
