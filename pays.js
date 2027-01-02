// Payment methods of a savings goal: where to send the money (GCash, a bank account, or anything else), with a QR picture and a short description.
//   funds/{id}/pays/{pid}: kind (gcash | bank | other), name (the bank or app), no (number or account), holder, qr (JPEG data URL), note, by, at, updated
// Everyone in the goal sees them and adds their own. Only who added one, or the goal's Owner, Admins and Treasurer, can change or remove it (firestore.rules).
import { social } from './social.js';
import { squeeze } from './crop.js';
import { $, $$, esc, newId, ask } from './util.js';

const KINDS = { gcash: ['GCash', '📱', 'GCash number', 'e.g. 0917 123 4567'], bank: ['Bank', '🏦', 'Bank account number', 'e.g. 1234 5678 9012'], other: ['Other', '💳', 'Number or account', 'e.g. a Maya number or an email'] };
const MAX = 10, QR = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const denied = e => /permission|insufficient/i.test(`${e?.code} ${e?.message}`);
// "+63 917 123 4567", "917-123-4567" → "09171234567"
export const phNo = v => { const d = String(v).replace(/\D/g, ''); return /^639\d{9}$/.test(d) ? '0' + d.slice(2) : /^9\d{9}$/.test(d) ? '0' + d : d; };
const pretty = p => (p.kind === 'gcash' && /^09\d{9}$/.test(p.no) ? `${p.no.slice(0, 4)} ${p.no.slice(4, 7)} ${p.no.slice(7)}` : p.no);
const bare = p => (p.kind === 'other' ? p.no : p.no.replace(/[\s-]/g, '')); // what gets copied: banks and GCash want the digits only
const label = p => (p.kind === 'gcash' ? 'GCash' : p.name || KINDS[p.kind]?.[0] || 'Payment method');

// F: { me(), funds(), fundById(id), nm(uid), boss(f): Owner, Admin or Treasurer of this goal }
export function initPays(api, F) {
  const { toast, oops, show, close, busy } = api, dlg = $('#pyDlg'), qdlg = $('#pyQrDlg');
  const list = id => (social.s?.fpay?.get(id) || []).filter(p => KINDS[p.kind]).sort((a, b) => a.at - b.at);
  const can = (f, p) => p.by === F.me() || F.boss(f);
  const qrOf = p => (QR.test(p.qr || '') ? p.qr : '');

  // ---------- On the goal's page ----------
  function html(f) {
    const l = list(f.id), grp = (f.members || []).length > 1;
    const row = p => `<li><span class="py-i" aria-hidden="true">${KINDS[p.kind][1]}</span><span class="py-t"><b>${esc(label(p))}</b>${p.no ? `<span class="py-no">${esc(pretty(p))}</span>` : ''}`
      + `${p.holder || grp ? `<small>${[p.holder && esc(p.holder), grp && `added by ${p.by === F.me() ? 'you' : esc(F.nm(p.by))}`].filter(Boolean).join(' · ')}</small>` : ''}${p.note ? `<small class="py-d">${esc(p.note)}</small>` : ''}</span>`
      + `<span class="py-a">${qrOf(p) ? `<button type="button" class="plain py-q" data-pyqr="${esc(p.id)}" aria-label="Show the QR code for ${esc(label(p))}"><img src="${esc(p.qr)}" alt=""></button>` : ''}`
      + `${p.no ? `<button type="button" class="ic" data-pycopy="${esc(p.id)}" aria-label="Copy the number for ${esc(label(p))}" title="Copy"><svg aria-hidden="true"><use href="#i-copy"/></svg></button>` : ''}`
      + `${can(f, p) ? `<button type="button" class="ic" data-pyed="${esc(p.id)}" aria-label="Edit ${esc(label(p))}" title="Edit"><svg aria-hidden="true"><use href="#i-pen"/></svg></button>` : ''}</span></li>`;
    return `<section class="fin-card py"><h4>Payment methods${l.length ? `<small>${l.length}</small>` : ''}</h4>${l.length ? `<ul class="fin-rows">${l.map(row).join('')}</ul>` : `<p class="fin-none">Where should the money go? Add a GCash number, a bank account or a QR code${grp ? ' so everyone knows where to send it' : ''}.</p>`}`
      + `${l.length < MAX ? '<button type="button" class="btn sm wide" data-pynew>＋ Add payment method</button>' : ''}</section>`;
  }

  // ---------- Add and edit ----------
  let E = null, pic = null; // E: { f (goal id), p (the one being edited), kind, qr } · pic: the picture just picked, so it can be cropped again
  function setKind(k) {
    E.kind = k; const d = KINDS[k];
    $$('#pyKind [data-v]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === k)));
    $('#pyNameW').hidden = k === 'gcash'; $('#pyNameL').textContent = k === 'bank' ? 'Bank' : 'App or way to pay'; $('#pyName').placeholder = k === 'bank' ? 'e.g. BDO, BPI, UnionBank' : 'e.g. Maya, GoTyme, Cash';
    $('#pyNoL').textContent = d[2]; $('#pyNo').placeholder = d[3]; $('#pyNo').inputMode = k === 'gcash' ? 'tel' : k === 'bank' ? 'numeric' : 'text';
    $('#pyErr').textContent = '';
  }
  const drawQr = () => { $('#pyPrev').innerHTML = E.qr ? `<img src="${esc(E.qr)}" alt="The QR code you added">` : ''; $('#pyCrop').hidden = $('#pyQrX').hidden = !E.qr; $('#pyPickT').textContent = E.qr ? 'Change' : 'Add QR picture'; };
  function fill(p) {
    setKind(p?.kind || 'gcash'); $('#pyName').value = p?.name || ''; $('#pyNo').value = p ? pretty(p) : ''; $('#pyHolder').value = p?.holder || ''; $('#pyNote').value = p?.note || '';
    E.qr = p ? qrOf(p) : ''; pic = null; drawQr();
  }
  const key = p => [p.kind, (p.name || '').toLowerCase(), bare(p), p.no ? '' : p.qr].join('|');
  function open(f, p) {
    E = { f: f.id, p: p || null, kind: 'gcash', qr: '' };
    $('#pyT').textContent = p ? 'Edit payment method' : 'Add payment method'; $('#pySub').textContent = f.name; $('#pyDel').hidden = !p; $('#pyOk').textContent = p ? 'Save' : 'Add';
    fill(p);
    // Mine from my other goals, one tap to fill in
    const seen = new Set(list(f.id).map(key)), mine = p ? [] : F.funds().filter(x => x.id !== f.id).flatMap(x => list(x.id)).filter(x => x.by === F.me() && !seen.has(key(x)) && seen.add(key(x))).slice(0, 8);
    $('#pyUseW').hidden = !mine.length; $('#pyUse').innerHTML = mine.map((x, i) => `<button type="button" class="chip" data-i="${i}">${KINDS[x.kind][1]} ${esc(label(x))}${x.no ? ` ··${esc(bare(x).slice(-4))}` : ''}</button>`).join('');
    $('#pyUse').onclick = e => { const b = e.target.closest('[data-i]'); if (b) fill(mine[+b.dataset.i]); };
    show(dlg);
  }
  $('#pyKind').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b && E) setKind(b.dataset.v); });
  async function crop(src, cut) {
    const mine = E;
    try { const r = await api.crop(src, { shapes: ['free', 'square', 'tall'], cut, title: 'Crop to the QR code' }); if (r && mine === E) { E.qr = squeeze(r.canvas, 290000, [[1000, .86], [800, .84], [640, .8], [480, .76]]); pic = { src, cut: r.cut }; drawQr(); } }
    catch (x) { console.warn('[Bukas] QR', x); toast("Couldn't read that picture"); }
  }
  $('#pyPick').onclick = () => $('#pyIn').click();
  $('#pyIn').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) crop(f); };
  $('#pyCrop').onclick = () => (pic ? crop(pic.src, pic.cut) : crop(E.qr));
  $('#pyQrX').onclick = () => { E.qr = ''; pic = null; drawQr(); };
  $('#pyForm').addEventListener('submit', e => {
    e.preventDefault(); const f = E && F.fundById(E.f); if (!f) return close(dlg);
    $('#pyErr').textContent = '';
    const err = (m, el) => { $('#pyErr').textContent = m; el?.focus(); }, k = E.kind, raw = $('#pyNo').value.trim(), no = k === 'gcash' ? phNo(raw) : raw.slice(0, 60), name = k === 'gcash' ? '' : $('#pyName').value.trim().slice(0, 40);
    if (k === 'gcash' && raw && !/^09\d{9}$/.test(no)) return err('A GCash number has 11 digits, like 0917 123 4567.', $('#pyNo'));
    if (k === 'bank' && raw && (!/^[\d\s-]+$/.test(raw) || raw.replace(/\D/g, '').length < 6)) return err('Check the account number. It should be digits only.', $('#pyNo'));
    if (k === 'bank' && !name) return err('Which bank is it?', $('#pyName'));
    if (k === 'other' && !name) return err('Give it a name, like Maya.', $('#pyName'));
    if (!no && !E.qr && !(k === 'other' && $('#pyNote').value.trim())) return err(k === 'other' ? 'Add a number, a QR picture or a description.' : 'Add the number or a QR picture.', $('#pyNo'));
    const p = E.p, x = { kind: k, name, no, holder: $('#pyHolder').value.trim().slice(0, 60), qr: E.qr, note: $('#pyNote').value.trim().slice(0, 140), by: p?.by || F.me(), at: p?.at || Date.now(), updated: Date.now() };
    busy($('#pyOk'), async () => {
      try { await social.putPay(f.id, p?.id || newId().replace(/-/g, '').slice(0, 20), x); close(dlg); toast(p ? 'Payment method saved' : 'Payment method added'); }
      catch (z) { console.warn('[Bukas] payment method', z); err(denied(z) ? 'Couldn\'t save: the newest Firestore rules need to be published first.' : 'Couldn\'t save. Check your connection.'); }
    });
  });
  $('#pyDel').onclick = async () => {
    const f = E && F.fundById(E.f), p = E?.p; if (!f || !p) return;
    if (!(await ask(`Remove ${label(p)}${p.no ? ` (${pretty(p)})` : ''} from “${f.name}”?`, { ok: 'Remove' }))) return;
    try { await social.delPay(f.id, p.id); close(dlg); toast('Payment method removed'); } catch (x) { console.warn('[Bukas] payment method', x); oops(); }
  };

  // ---------- The QR code, big enough to scan, and a way to save it for the GCash or bank app ----------
  let Q = null;
  function openQr(p) {
    Q = p; $('#pyQrT').textContent = label(p); $('#pyQrImg').src = qrOf(p); $('#pyQrImg').alt = `QR code for ${label(p)}`;
    $('#pyQrH').textContent = [p.no && pretty(p), p.holder].filter(Boolean).join(' · '); $('#pyQrN').textContent = p.note || ''; $('#pyQrN').hidden = !p.note; show(qdlg);
  }
  $('#pyQrSave').onclick = async () => {
    const src = Q && qrOf(Q); if (!src) return;
    const name = `${label(Q).replace(/[^\w -]/g, '').trim() || 'payment'} QR.jpg`, bin = atob(src.slice(src.indexOf(',') + 1)), file = new File([Uint8Array.from(bin, c => c.charCodeAt(0))], name, { type: src.slice(5, src.indexOf(';')) });
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) { try { return await navigator.share({ files: [file] }); } catch (x) { if (x.name === 'AbortError') return; } }
    const u = URL.createObjectURL(file), a = document.createElement('a'); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); toast('QR code saved');
  };
  async function copy(p) {
    try { await navigator.clipboard.writeText(bare(p)); navigator.vibrate?.(8); toast(`${label(p)} number copied`); } catch { toast(pretty(p)); }
  }

  // Clicks on the goal's page: true when it was ours
  function click(d, f) {
    if (!f) return false;
    if ('pynew' in d) { open(f); return true; }
    const id = d.pyed || d.pycopy || d.pyqr; if (!id) return false;
    const p = list(f.id).find(x => x.id === id); if (!p) return true;
    if (d.pyed) open(f, p); else if (d.pycopy) copy(p); else openQr(p);
    return true;
  }
  return { html, click };
}
