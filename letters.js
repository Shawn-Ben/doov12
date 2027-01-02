// Open-later letters, a widget on the Love page: a letter stays sealed until the day you pick.
// Two documents per letter, so the words themselves never reach your partner's device early:
//   love/{pairId}/items/{id}    the envelope both of you see: kind item, sec "letter", title (written on it), date, open (ms, midnight of that date), by, at, seen (ms, when it was read)
//   love/{pairId}/letters/{id}  what's inside: by, text, open. firestore.rules lets only the writer read it until then, and nobody change it after
import { social } from './social.js';
import { $, $$, esc, ymd, parse, fmt, addD, addM, diff, T, LONG, ask } from './util.js';

const MAX = 5000;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const denied = e => /permission|insufficient/i.test(`${e?.code} ${e?.message}`);

// F: what the Love page hands over { me, pair (its id, or ''), partner (uid), list (the envelopes), put, del, render, id, days: [[label, date]] }
export function initLetters(api, F) {
  const { toast, oops, show, close, busy, fname } = api;
  const rdlg = $('#ltDlg'), wdlg = $('#ltEd');
  const mine = x => x.by === F.me(), ready = x => Date.now() >= (+x.open || 0);
  const when = d => fmt(parse(d), { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  const all = () => F.list().filter(x => YMD.test(x.date || ''));
  const soon = (a, b) => a.date.localeCompare(b.date) || a.at - b.at;
  const waiting = () => all().filter(x => !mine(x) && ready(x) && !x.seen).sort(soon); // for me, and I can open them now
  const away = x => { const n = diff(parse(x.date), T.today); return n <= 0 ? 'Opens today' : n === 1 ? 'Opens tomorrow' : n < 60 ? `Opens in ${n} days` : `Opens ${when(x.date)}`; };

  // ---------- Widget ----------
  function tile(s) {
    const l = all(), open = waiting(), next = l.filter(x => !ready(x)).sort(soon), sealed = next.length, nm = esc(fname(F.partner()));
    const big = open.length ? `${open.length}<i> to open</i>` : `${sealed}<i> sealed</i>`;
    const sub = open.length ? `From ${nm} 💌` : sealed ? `Next: ${esc(away(next[0]).replace('Opens ', ''))}` : l.length ? 'Write the next one' : 'Write one for later';
    if (s === 'small') return `<span class="lw-n">${big}</span><span class="lw-s">${sub}</span>`;
    const rows = [...open, ...next].slice(0, { wide: 2, medium: 5, large: 7 }[s]);
    return `<span class="lw-s"><b>${open.length || sealed}</b> ${open.length ? `to open · from ${nm}` : 'sealed'}</span><span class="lw-rows">${rows.map(x => `<span><b>${open.includes(x) ? '💌' : '🔒'} ${esc(x.title)}</b><small>${open.includes(x) ? 'Open it' : fmt(parse(x.date), { month: 'short', day: 'numeric' })}</small></span>`).join('') || '<span class="lw-s">Tap to write one for later.</span>'}</span>`;
  }

  // ---------- Page ----------
  function env(x) {
    const me = mine(x), rd = ready(x), fresh = !me && rd && !x.seen;
    const st = me ? (!rd ? `${away(x)} · you can still change it` : x.seen ? `Opened ${fmt(new Date(x.seen), { month: 'short', day: 'numeric', year: 'numeric' })}` : 'Not opened yet') : !rd ? away(x) : x.seen ? when(x.date) : 'Tap to open it';
    return `<li><button type="button" class="plain lt-env${rd ? ' rd' : ''}${fresh ? ' new' : ''}${x.seen ? ' seen' : ''}" data-it="${esc(x.id)}"><span class="lt-flap" aria-hidden="true"></span><span class="lt-seal" aria-hidden="true">${!rd ? '🔒' : fresh ? '💌' : '♥'}</span><span class="lt-t"><b>${esc(x.title)}</b><small>${esc(st)}</small></span></button></li>`;
  }
  function page() {
    const l = all(), nm = esc(fname(F.partner())), to = l.filter(x => !mine(x)).sort((a, b) => (waiting().includes(b) - waiting().includes(a)) || ready(a) - ready(b) || (ready(a) ? soon(b, a) : soon(a, b))), from = l.filter(mine).sort((a, b) => ready(a) - ready(b) || (ready(a) ? soon(b, a) : soon(a, b)));
    const part = (h, x) => (x.length ? `<h4 class="lt-h">${h} <small>${x.length}</small></h4><ul class="lt-list">${x.map(env).join('')}</ul>` : '');
    return `<section class="lv-card lt" data-kind="letter"><div class="lv-ct"><h3>💌 Open-later letters</h3></div>${part('For you', to)}${part(`For ${nm}`, from)}`
      + (l.length ? '' : `<p class="lv-none">Write something for ${nm} to open later: on your anniversary, a birthday, or a hard day in finals week. It stays sealed until the date you pick.</p>`)
      + `<button type="button" class="lv-addb" data-ltnew>＋ Write a letter</button></section>`;
  }

  // ---------- Reading ----------
  let R = 0; // which opening is the latest, so a slow one can't replace it
  async function read(x) {
    const k = ++R, me = mine(x), pair = F.pair();
    $('#ltT').textContent = x.title; $('#ltBy').textContent = `From ${me ? 'you' : fname(x.by)} · written ${fmt(new Date(x.at), LONG)}`;
    $('#ltBody').textContent = 'Opening…'; $('#ltDel').hidden = !me; $('#ltDel').onclick = () => remove(x, rdlg); rdlg.classList.remove('un'); show(rdlg);
    let d; try { d = await social.getLetter(pair, x.id); } catch (e) {
      if (k !== R) return; console.warn('[Bukas] letter', e);
      $('#ltBody').textContent = denied(e) ? 'It isn\'t time for this one yet.' : 'Connect to the internet to open this letter.'; return;
    }
    if (k !== R || F.pair() !== pair) return;
    $('#ltBody').textContent = d?.text || 'This letter is empty now.'; if (d?.text) rdlg.classList.add('un');
    if (!me && !x.seen && d?.text) { navigator.vibrate?.(12); F.put({ ...x, seen: Date.now() }); }
  }

  // ---------- Writing ----------
  let E = null;
  const count = () => { const n = $('#ltText').value.length; $('#ltN').textContent = n > MAX - 500 ? `${MAX - n} characters left` : ''; };
  const days = () => { const v = $('#ltDate').value; $$('#ltDays [data-d]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.d === v))); };
  async function write(x) {
    const min = ymd(addD(T.today, 1)), nm = fname(F.partner()); E = x || null;
    $('#ltEdT').textContent = x ? 'Edit letter' : `A letter for ${nm}`; $('#ltTitle').value = x?.title || ''; $('#ltText').value = ''; $('#ltText').disabled = !!x; $('#ltText').placeholder = x ? 'Loading…' : 'Write anything. Only you can read it until the day it opens.';
    $('#ltDate').min = min; $('#ltDate').max = ymd(addM(T.today, 600)); $('#ltDate').value = x?.date || ''; $('#ltEdErr').textContent = ''; $('#ltEdDel').hidden = !x; $('#ltOk').disabled = !!x;
    $('#ltDays').innerHTML = F.days().filter(([, d]) => d >= min).map(([t, d]) => `<button type="button" class="chip" data-d="${d}" aria-pressed="false">${esc(t)}</button>`).join('');
    count(); days(); show(wdlg); if (!x) return setTimeout(() => $('#ltTitle').focus(), 60);
    try { const d = await social.getLetter(F.pair(), x.id); if (E !== x) return; $('#ltText').value = d?.text || ''; $('#ltText').disabled = $('#ltOk').disabled = false; $('#ltText').placeholder = ''; count(); }
    catch (e) { console.warn('[Bukas] letter', e); if (E === x) $('#ltEdErr').textContent = 'Connect to the internet to change this letter.'; }
  }
  $('#ltText').addEventListener('input', count); $('#ltDate').addEventListener('input', days);
  $('#ltDays').addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (b) { $('#ltDate').value = b.dataset.d; days(); } });
  $('#ltForm').addEventListener('submit', e => {
    e.preventDefault(); const pair = F.pair(); if (!pair) return close(wdlg);
    const err = (m, el) => { $('#ltEdErr').textContent = m; el?.focus(); }, title = $('#ltTitle').value.trim().slice(0, 80), text = $('#ltText').value.trim().slice(0, MAX), date = $('#ltDate').value;
    if (!title) return err('Write something on the envelope, like “For our anniversary”.', $('#ltTitle'));
    if (!text) return err('The letter is still empty.', $('#ltText'));
    if (!YMD.test(date) || date <= ymd(T.today)) return err('Pick a day after today.', $('#ltDate'));
    const was = E, open = +parse(date), id = was?.id || F.id();
    busy($('#ltOk'), async () => {
      try { await social.putLetter(pair, id, { by: F.me(), text, open: new Date(open) }); }
      catch (x) { console.warn('[Bukas] letter', x); return err(denied(x) ? (was ? 'This one is open already, so it can\'t be changed.' : 'Letters can\'t be locked yet: the newest Firestore rules need to be published first.') : 'Couldn\'t save. Check your connection.'); }
      if (!(await F.put({ id, kind: 'item', sec: 'letter', title, date, open, by: F.me(), at: was?.at || Date.now() }))) { if (!was) social.delLetter(pair, id).catch(() => {}); return err('Couldn\'t save. Check your connection.'); }
      close(wdlg); toast(was ? 'Letter saved' : `Sealed until ${when(date)} 💌`);
    });
  });
  async function remove(x, dlg) {
    if (!(await ask(`Delete “${x.title}”? ${ready(x) ? 'It goes for both of you.' : `${fname(F.partner())} won't be able to open it.`} This can't be undone.`, { ok: 'Delete' }))) return;
    try { await social.delLetter(F.pair(), x.id); await F.del(x.id); close(dlg); toast('Letter deleted'); } catch (e) { console.warn('[Bukas] letter', e); oops(); }
  }
  $('#ltEdDel').onclick = () => E && remove(E, wdlg);

  // ---------- Clicks on the page: true when it was ours ----------
  function click(t) {
    if (t.closest('[data-ltnew]')) { write(null); return true; }
    const b = t.closest('.lt-env'); if (!b) return false;
    const x = all().find(y => y.id === b.dataset.it); if (!x) return true;
    if (mine(x) && !ready(x)) write(x);
    else if (ready(x)) read(x);
    else { navigator.vibrate?.(8); b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); toast(`Still sealed. It opens on ${when(x.date)}.`); }
    return true;
  }
  // While Bukas is open: say so once when a letter for me can be opened (the server sends it in the morning when notifications are on)
  function remind() {
    if (!F.pair()) return;
    const KEY = 'doo.ltsent'; let sent; try { sent = JSON.parse(localStorage.getItem(KEY)) || []; } catch { sent = []; }
    const l = waiting().filter(x => !sent.includes(x.id)); if (!l.length) return;
    try { localStorage.setItem(KEY, JSON.stringify([...sent, ...l.map(x => x.id)].slice(-100))); } catch {}
    for (const x of l) { const t = `💌 A letter from ${fname(x.by)} can be opened now`; api.note(t, x.title, 'letter-' + x.id, './?open=love', t); }
  }
  return { tile, page, click, remind, waiting: () => waiting().length };
}
