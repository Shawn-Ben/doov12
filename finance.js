// Finance: sinking funds (personal, or with friends: roles, contributions, a schedule; from TaraG), a personal budget,
// and bills & subscriptions (personal, or shared with friends: split evenly or one payer).
//   funds live in funds/{id} (see social.js); a fund's quota is split evenly between its members.
//   Budget entries live in users/{uid}/money (or this device without sync); settings in prefs.fin { cur, fc, lim{cat: amount} }.
import { social } from './social.js';
import { store } from './store.js';
import { localNote } from './push.js';
import { $, $$, esc, newId, ymd, parse, fmt, addD, addM, diff, T, avS, ask, MONTHS, LONG, SHORT } from './util.js';

const ROLES = ['Owner', 'Admin', 'Treasurer', 'Member'];
const ROLE_D = { Owner: 'Runs the fund. Can do everything.', Admin: 'Changes the plan, invites, manages members.', Treasurer: 'Logs and removes contributions for anyone.', Member: 'Logs their own contributions.' };
const canManage = r => r === 'Owner' || r === 'Admin';
const canRecord = r => !!r && r !== 'Member';
function assignable(actor, target) {
  if (target === 'Owner') return [];
  if (actor === 'Owner') return ROLES;
  if (actor === 'Admin' && target !== 'Admin') return ['Treasurer', 'Member'];
  return [];
}
const canKick = (a, t) => t !== 'Owner' && (a === 'Owner' || (a === 'Admin' && t !== 'Admin'));
// Codes like "B7WX4Q": no lookalikes (0/O, 1/I/L)
const CODE_CH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => CODE_CH[b % CODE_CH.length]).join('');

const CURS = [['PHP', 'Philippine peso'], ['USD', 'US dollar'], ['EUR', 'Euro'], ['JPY', 'Japanese yen'], ['KRW', 'Korean won'], ['SGD', 'Singapore dollar'],
  ['HKD', 'Hong Kong dollar'], ['GBP', 'British pound'], ['AUD', 'Australian dollar'], ['CAD', 'Canadian dollar'], ['CNY', 'Chinese yuan'], ['INR', 'Indian rupee'],
  ['IDR', 'Indonesian rupiah'], ['MYR', 'Malaysian ringgit'], ['THB', 'Thai baht'], ['VND', 'Vietnamese dong'], ['AED', 'UAE dirham'], ['SAR', 'Saudi riyal']];
const OUT = [['Food', '🍜'], ['Transport', '🚌'], ['Bills', '💡'], ['Shopping', '🛍️'], ['School', '📚'], ['Fun', '🎮'], ['Health', '💊'], ['Savings', '🐷'], ['Other', '📦']];
const IN = [['Allowance', '💵'], ['Salary', '💼'], ['Gift', '🎁'], ['Sales', '🏷️'], ['Other', '💰']];
// Mid-tone hues: they read on light and dark panels alike (the legend text carries the meaning)
const CCOL = { Food: '#E0A43B', Transport: '#4C78D8', Bills: '#E06A5A', Shopping: '#E2719F', School: '#8E6CEF', Fun: '#2BB3B1', Health: '#3EA866', Savings: '#C98A4B', Other: '#7A8699' };
const emo = (kind, cat) => ((kind === 'in' ? IN : OUT).find(c => c[0] === cat) || ['', kind === 'in' ? '💰' : '📦'])[1];

const r2 = n => Math.round(n * 100) / 100;
const up2 = n => Math.ceil(n * 100 - 1e-6) / 100;
const pct = (a, b) => (b > 0 ? Math.min(100, Math.floor(a / b * 100)) : 0);
const NF = new Map();
function money(n, cur) {
  const c = cur || 'PHP', frac = Math.abs(n % 1) > 1e-9, k = c + frac;
  if (!NF.has(k)) { try { NF.set(k, new Intl.NumberFormat('en-US', { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol', minimumFractionDigits: frac ? 2 : 0, maximumFractionDigits: 2 })); } catch { NF.set(k, new Intl.NumberFormat('en-US', { minimumFractionDigits: frac ? 2 : 0, maximumFractionDigits: 2 })); } }
  return NF.get(k).format(n).replace('-', '−');
}
const sym = cur => money(0, cur).replace(/[\d.,\s−]/g, '') || cur;

// Contribution schedule (TaraG): every date from the first contribution up to, not including, the goal date.
// Monthly keeps the day of the month, clamped for short months (Jan 31 → Feb 28).
export function payDates(f) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.start || '') || !/^\d{4}-\d{2}-\d{2}$/.test(f.target || '')) return [];
  const s = parse(f.start), e = parse(f.target), out = [];
  for (let k = 0; k < 600; k++) { const d = f.freq === 'Monthly' ? addM(s, k) : addD(s, 7 * k); if (d >= e) break; out.push(d); }
  return out;
}

export function initFinance(api) {
  const { S, toast, oops, show, close, busy, fname } = api;
  const me = () => S.user?.uid;
  const view = $('#finance');
  let tab = (() => { try { const v = localStorage.getItem('doo.fin.tab'); return v === 'budget' || v === 'bills' ? v : 'funds'; } catch { return 'funds'; } })();
  let bopen = null, open = null, bm = 0, FE = null, CF = null, EE = null, ME = null, HF = null, entKind = 'out', entCat = 'Food', freq = 'Weekly', also = true;

  // ---------- Settings and data ----------
  const setn = () => ({ cur: 'PHP', fc: true, lim: {}, ...(store.prefs.fin || {}) });
  const putSet = p => store.setPrefs({ fin: { ...setn(), ...p } });
  const myCur = () => setn().cur;
  const funds = () => (social.on ? social.s?.funds || [] : []).slice().sort((a, b) => (a.target || '').localeCompare(b.target || '') || (a.at || 0) - (b.at || 0));
  const fundById = id => funds().find(f => f.id === id) || null;
  const invites = () => (social.on ? social.s?.finv || [] : []).filter(f => !(f.members || []).includes(me()));
  const hid = new Set(); // contributions waiting out their Undo window
  const cons = id => (social.s?.fcon.get(id) || []).filter(c => !hid.has(c.id));
  const LKEY = () => 'doo.money.' + (store.uid || 'local');
  const localMoney = () => { try { return JSON.parse(localStorage.getItem(LKEY())) || []; } catch { return []; } };
  const moneyAll = () => (social.on ? social.s?.money || [] : localMoney());
  async function putMoney(x) {
    if (social.on) return social.putMoney(x);
    const l = localMoney().filter(y => y.id !== x.id); l.push(x);
    try { localStorage.setItem(LKEY(), JSON.stringify(l)); } catch {}
    render(); api.render();
  }
  async function delMoney(id) {
    if (social.on) return social.delMoney(id);
    try { localStorage.setItem(LKEY(), JSON.stringify(localMoney().filter(y => y.id !== id))); } catch {}
    render(); api.render();
  }
  const who = uid => (uid === me() ? S.user : social.s?.profiles.get(uid)) || { name: 'Member' };
  const nm = uid => (uid === me() ? 'You' : social.s?.profiles.get(uid)?.name || 'A member');

  // Everything a fund card shows, worked out from its contributions
  function sum(f) {
    const cs = cons(f.id), n = Math.max(1, (f.members || []).length), u = me();
    const total = r2(cs.reduce((a, c) => a + (+c.amt || 0), 0)), mine = r2(cs.filter(c => c.uid === u).reduce((a, c) => a + (+c.amt || 0), 0));
    const share = up2(f.quota / n), dates = payDates(f), upc = dates.filter(d => d >= T.today);
    const owe = Math.max(0, r2(share - mine)), per = upc.length ? up2(owe / upc.length) : owe;
    const gOwe = Math.max(0, r2(f.quota - total)), gPer = upc.length ? up2(gOwe / upc.length) : gOwe;
    return { cs, n, total, mine, share, dates, upc, next: upc[0] || null, owe, per, gOwe, gPer, pct: pct(total, f.quota), mpct: pct(mine, share), role: f.roles?.[u] || 'Member', days: diff(parse(f.target), T.today) };
  }
  const when = d => { const n = diff(d, T.today); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n < 7 ? fmt(d, { weekday: 'long' }) : fmt(d, SHORT); };
  const left = n => (n < 0 ? `${-n} day${n === -1 ? '' : 's'} ago` : n === 0 ? 'today' : `in ${n} day${n === 1 ? '' : 's'}`);
  function status(f, s) {
    if (s.owe <= 0) return '✓ Your share is fully paid';
    if (s.next) return `${money(s.per, f.cur)} due ${when(s.next)}`;
    return s.days < 0 ? `Goal date passed · ${money(s.owe, f.cur)} left` : `${money(s.owe, f.cur)} left to pay`;
  }

  // Progress ring: drawn in the text color, so it reads on every theme
  function ring(p, size, label) {
    const sw = Math.max(5, Math.round(size * .11)), r = (size - sw) / 2, c = 2 * Math.PI * r, v = Math.min(100, Math.max(0, p)), h = size / 2;
    return `<span class="fin-ring" style="--s:${size}px" role="img" aria-label="${esc(label || v + '% saved')}"><svg viewBox="0 0 ${size} ${size}" aria-hidden="true">`
      + `<circle cx="${h}" cy="${h}" r="${r}" fill="none" stroke="currentColor" stroke-opacity=".18" stroke-width="${sw}"/>`
      + (v ? `<circle cx="${h}" cy="${h}" r="${r}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${(c * v / 100).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 ${h} ${h})"/>` : '')
      + `</svg><b>${v}%</b></span>`;
  }

  // ---------- Page ----------
  function head() {
    const nInv = invites().length, nB = binvites().length;
    return `<div class="fin-head"><h2>Finance</h2><button type="button" class="ic" data-fset aria-label="Finance settings" title="Finance settings"><svg><use href="#i-gear"/></svg></button></div>
      <div class="seg fin-tabs" role="tablist" aria-label="Finance">
        <button type="button" role="tab" data-ftab="funds" aria-selected="${tab === 'funds'}" aria-pressed="${tab === 'funds'}">🐷 Funds${nInv ? ` <span class="fin-n">${nInv}</span>` : ''}</button>
        <button type="button" role="tab" data-ftab="budget" aria-selected="${tab === 'budget'}" aria-pressed="${tab === 'budget'}">📒 Budget</button>
        <button type="button" role="tab" data-ftab="bills" aria-selected="${tab === 'bills'}" aria-pressed="${tab === 'bills'}">🧾 Bills &amp; subscriptions${nB ? ` <span class="fin-n">${nB}</span>` : ''}</button></div>`
      + (tab === 'funds' && !open ? '<p class="fin-card fin-desc">Sinking funds: put aside a set amount on a schedule for something you know is coming, like a trip or a new laptop. Alone, or with your barkada.</p>'
        : tab === 'bills' && !bopen ? "<p class=\"fin-card fin-desc\">Rent, WiFi, your phone plan and subscriptions that come back every week, month, quarter or year. Tick each one off when it's paid, alone or shared with your barkada.</p>" : '');
  }
  function render() {
    if (view.hidden) return;
    const f = open && fundById(open);
    if (open && !f && social.s?.fundsReady) open = null;
    const bl = bopen && billById(bopen);
    if (bopen && !bl && bReady()) bopen = null;
    const body = tab === 'budget' ? budgetHtml() : tab === 'bills' ? (bl ? billHtml(bl) : billsHtml()) : f ? fundHtml(f) : fundsHtml();
    view.innerHTML = head() + `<div class="fin-body">${body}</div>`;
    if (ME && $('#fnMemDlg').open) drawMembers();
    if (HF && $('#fnHistDlg').open) drawHist();
    if (BI && $('#fnBillInvDlg').open) drawBillInv();
  }

  // ---------- Funds list ----------
  const HOW = [['🐷', 'Start a fund', 'For you alone, or a group goal like a trip. Pick the goal, the date and weekly or monthly payments.'],
    ['👥', 'Bring your barkada', 'Invite friends from Bukas, or share the 6-letter group code. The goal splits evenly.'],
    ['📅', 'Pay on schedule', 'Payment days show on your calendar, and Bukas reminds you the day before.']];
  function fundsHtml() {
    if (!social.on) return `<div class="fin-card fin-empty"><p class="fin-big">🐷</p><h3>Sinking funds need sync</h3><p>So everyone in a fund sees the same numbers. Turn on sync in Profile Management. The Budget tab works on this device without it.</p></div>`;
    if (!social.s?.fundsReady) return '<p class="fin-load" role="status">Loading your funds…</p>';
    const inv = invites().map(f => {
      const by = Object.entries(f.roles || {}).find(([, r]) => r === 'Owner')?.[0];
      return `<div class="fin-inv">${avS(who(by), 'mini')}<span class="fin-inv-t"><span><b>${esc(fname(by))}</b> invited you to <b>${esc(f.name)}</b></span><small>Goal ${money(f.quota, f.cur)} by ${fmt(parse(f.target), LONG)} · ${(f.members || []).length} in it</small></span>`
        + `<span class="fin-inv-b"><button type="button" class="btn sm" data-fjoin="${esc(f.id)}">Join</button><button type="button" class="btn sm" data-fdecl="${esc(f.id)}">Decline</button></span></div>`;
    }).join('');
    const list = funds();
    const acts = `<div class="fin-acts"><button type="button" class="btn" data-fnew><svg aria-hidden="true"><use href="#i-plus"/></svg>New fund</button><button type="button" class="btn" data-fcode><svg aria-hidden="true"><use href="#i-key"/></svg>Enter group code</button></div>`;
    if (!list.length) {
      return inv + `<div class="fin-card fin-empty"><p class="fin-big">🐷</p><h3>No funds yet</h3><p>Save up for something on your own, or with friends for a trip. Each person's share and payment show up for you.</p>${acts}</div>`
        + `<ol class="fin-how">${HOW.map(([i, t, d]) => `<li class="fin-card"><span aria-hidden="true">${i}</span><b>${t}</b><small>${d}</small></li>`).join('')}</ol>`;
    }
    return inv + `<div class="fin-grid">${list.map(f => {
      const s = sum(f), grp = s.n > 1;
      // name and progress on top; then three clear rows: saved, you, goal date
      return `<button type="button" class="fin-fund${s.owe <= 0 ? ' paid' : ''}" data-fund="${esc(f.id)}">`
        + `<span class="ff-top"><span class="ff-n"><b>${esc(f.name)}</b><small>${grp ? `👥 ${s.n} people` : '🙋 Personal'}</small></span>${ring(s.pct, 62, `${s.pct}% of the goal saved`)}</span>`
        + `<span class="ff-rows"><span class="ff-r"><small>Saved</small><b>${money(s.total, f.cur)} <i>of ${money(f.quota, f.cur)}</i></b></span>`
        + `<span class="ff-r ff-you"><small>${grp ? 'You' : 'Next'}</small><b>${esc(status(f, s))}</b></span>`
        + `<span class="ff-r"><small>Goal</small><b>${fmt(parse(f.target), SHORT)}, ${fmt(parse(f.target), { year: 'numeric' })} <i>· ${left(s.days)}</i></b></span></span></button>`;
    }).join('')}</div>` + acts;
  }

  // ---------- One fund ----------
  function fundHtml(f) {
    const s = sum(f), mgr = canManage(s.role), grp = s.n > 1, c = f.cur, u = me();
    const others = (f.members || []).filter(m => m !== u);
    const canMembers = mgr || others.some(m => assignable(s.role, f.roles?.[m]).length || canKick(s.role, f.roles?.[m]));
    const nextLine = (d, amt, sub) => (d ? `<dd class="fin-date">${fmt(d, { weekday: 'short', ...SHORT, ...(d.getFullYear() !== T.today.getFullYear() ? { year: 'numeric' } : {}) })}</dd><dd class="fin-sub">${amt} ${sub}</dd>` : '<dd class="fin-date">No more payment days</dd>');
    const yours = s.owe <= 0 ? '<dd class="fin-date">Fully paid ✓</dd><dd class="fin-sub">Paid in advance</dd>' : s.next ? nextLine(s.next, money(s.per, c), 'per payment') : `<dd class="fin-date">${money(s.owe, c)} left to pay</dd>`;
    const stats = grp
      ? `<dl class="fin-stats"><div><dt>Group goal</dt><dd class="fin-v">${money(f.quota, c)}</dd></div><div><dt>Group saved</dt><dd class="fin-v">${money(s.total, c)}</dd></div><div><dt>Group's next</dt>${nextLine(s.next, money(s.gPer, c), `${f.freq.toLowerCase()} for everyone`)}</div></dl>`
        + `<div class="fin-mid">${ring(s.pct, 132, `${s.pct}% of the group goal saved`)}<button type="button" class="btn" data-fadd><svg aria-hidden="true"><use href="#i-plus"/></svg>Add contribution</button></div>`
        + `<dl class="fin-stats"><div><dt>Your share</dt><dd class="fin-v">${money(s.share, c)}</dd></div><div><dt>You've put in</dt><dd class="fin-v">${money(s.mine, c)}</dd></div><div><dt>Your next payment</dt>${yours}</div></dl>`
      : `<dl class="fin-stats"><div><dt>Goal</dt><dd class="fin-v">${money(f.quota, c)}</dd></div><div><dt>Saved</dt><dd class="fin-v">${money(s.total, c)}</dd></div><div><dt>Left to save</dt><dd class="fin-v">${money(s.owe, c)}</dd></div></dl>`
        + `<div class="fin-mid">${ring(s.pct, 132, `${s.pct}% saved`)}<button type="button" class="btn" data-fadd><svg aria-hidden="true"><use href="#i-plus"/></svg>Add money</button></div>`
        + `<dl class="fin-stats"><div><dt>Next payment</dt>${yours}</div><div><dt>Payment days left</dt><dd class="fin-v">${s.upc.length}</dd></div><div><dt>How often</dt><dd class="fin-v">${f.freq}</dd></div></dl>`;
    const recent = s.cs.slice(0, 5).map(x => `<li>${avS(who(x.uid), 'mini')}<span><b>${esc(nm(x.uid))}</b><small>${fmt(new Date(x.at), SHORT)}${x.note ? ' · ' + esc(x.note) : ''}</small></span><span class="fin-amt">+${money(x.amt, c)}</span></li>`).join('');
    const mem = (f.members || []).slice().sort((a, b) => ROLES.indexOf(f.roles?.[a]) - ROLES.indexOf(f.roles?.[b]) || nm(a).localeCompare(nm(b)))
      .map(m => { const t = r2(s.cs.filter(x => x.uid === m).reduce((a, x) => a + x.amt, 0)); return `<li>${avS(who(m), 'mini')}<span><b>${esc(nm(m))}</b><small>${money(t, c)} of ${money(s.share, c)}</small></span><span class="fin-role r-${(f.roles?.[m] || 'Member').toLowerCase()}">${f.roles?.[m] || 'Member'}</span></li>`; }).join('');
    const code = grp || mgr ? `<div class="fin-code"><small>Group code</small><button type="button" class="plain" data-fcopy="${esc(f.code)}" aria-label="Copy the group code ${esc(f.code.split('').join(' '))}">${esc(f.code)}<svg aria-hidden="true"><use href="#i-copy"/></svg></button></div>` : '';
    return `<button type="button" class="plain fin-back" data-fback><svg aria-hidden="true"><use href="#i-chev"/></svg>All funds</button>
      <div class="fin-title"><div><h3>${esc(f.name)}</h3><span class="fin-pill">🎯 Goal date: ${fmt(parse(f.target), LONG)} · ${left(s.days)}</span>${grp ? `<span class="fin-pill">You're ${s.role === 'Owner' ? 'the' : /^[AEIOU]/.test(s.role) ? 'an' : 'a'} ${s.role}</span>` : ''}</div>${code}</div>
      <section class="fin-card fin-sum${grp ? '' : ' solo'}" aria-label="Fund progress">${stats}</section>
      <div class="fin-lower">
        <section class="fin-card"><h4>Recent contributions</h4>${recent ? `<ul class="fin-rows">${recent}</ul>` : `<p class="fin-none">Nothing yet. ${grp ? 'Be the first!' : 'Add your first one.'}</p>`}
          ${s.cs.length ? `<button type="button" class="btn sm wide" data-fhist>All ${s.cs.length} contribution${s.cs.length === 1 ? '' : 's'}</button>` : ''}</section>
        <section class="fin-card"><h4>${grp ? `Members · ${s.n}` : 'Just you'}</h4><ul class="fin-rows">${mem}</ul>
          ${!grp && mgr ? '<p class="fin-none">Invite friends to turn this into a group fund. The goal then splits evenly.</p>' : ''}
          ${canMembers ? `<button type="button" class="btn sm wide" data-fmem>${mgr ? 'Members and invites' : 'Manage members'}</button>` : ''}</section>
      </div>
      <div class="fin-acts">${mgr ? '<button type="button" class="btn sm" data-fedit><svg aria-hidden="true"><use href="#i-pen"/></svg>Edit plan</button>' : ''}
        <button type="button" class="btn sm danger" data-fleave>${s.role === 'Owner' ? 'Delete fund' : 'Leave fund'}</button></div>`;
  }

  // ---------- Create / edit a fund ----------
  const fdlg = $('#fnFundDlg');
  const setFreq = v => { freq = v; $$('#fnFreq [data-v]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v))); prevFund(); };
  function openFund(f) {
    FE = f || null;
    $('#fnFundT').textContent = f ? 'Edit plan' : 'New sinking fund';
    $('#fnFundOk').textContent = f ? 'Save plan' : 'Create fund';
    $('#fnName').value = f?.name || ''; $('#fnQuota').value = f ? f.quota : '';
    $('#fnStart').value = f?.start || ymd(T.today); $('#fnStart').disabled = !!f;
    $('#fnStartH').hidden = !f;
    $('#fnTarget').value = f?.target || ymd(addM(T.today, 3));
    $('#fnCur1').textContent = sym(f?.cur || myCur());
    $('#fnFundErr').textContent = '';
    setFreq(f?.freq || 'Weekly');
    show(fdlg); if (!f) setTimeout(() => $('#fnName').focus(), 60);
  }
  function readFund() {
    const name = $('#fnName').value.trim(), quota = r2(+$('#fnQuota').value), start = $('#fnStart').value, target = $('#fnTarget').value;
    let err = '';
    if (!name) err = 'Give the fund a name.';
    else if (!(quota > 0) || quota > 1e9) err = 'Enter a goal amount above 0.';
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) err = 'Pick the first contribution date.';
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(target)) err = 'Pick the goal date.';
    else if (target <= ymd(T.today)) err = 'The goal date has to be in the future.';
    else if (target <= start) err = 'The goal date has to come after the first contribution.';
    else if (target > ymd(new Date(T.today.getFullYear() + 20, 0, 1))) err = 'Pick a goal date within the next 20 years.';
    return { name, quota, start, target, err };
  }
  function prevFund() {
    const v = readFund(), n = FE ? Math.max(1, (FE.members || []).length) : 1, cur = FE?.cur || myCur();
    if (v.err || !v.quota) { $('#fnPrev').textContent = ''; return; }
    const ds = payDates({ start: v.start, target: v.target, freq }).filter(d => d >= T.today || !FE), k = ds.length;
    $('#fnPrev').innerHTML = !k ? 'No payment days fit before the goal date.'
      : `${k} ${freq === 'Weekly' ? 'weekly' : 'monthly'} payment${k === 1 ? '' : 's'}${FE ? ' left' : ''}: about <b>${money(up2(v.quota / k), cur)}</b> each`
        + (n > 1 ? `, or <b>${money(up2(v.quota / n / k), cur)}</b> per person for ${n} people.` : '.') + (FE || n > 1 ? '' : ' Invite friends later to split it.');
  }
  ['#fnName', '#fnQuota', '#fnStart', '#fnTarget'].forEach(s => $(s).addEventListener('input', prevFund));
  $('#fnFreq').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) setFreq(b.dataset.v); });
  $('#fnFundForm').addEventListener('submit', e => {
    e.preventDefault();
    const v = readFund();
    if (v.err) { $('#fnFundErr').textContent = v.err; return; }
    busy($('#fnFundOk'), async () => {
      try {
        if (FE) {
          await social.planFund(FE, { name: v.name, quota: v.quota, target: v.target, freq });
          toast('Plan saved');
        } else {
          const id = newId().replace(/-/g, '').slice(0, 20);
          for (let i = 0; ; i++) { // retry if the random code is taken
            try { await social.createFund({ id, name: v.name, quota: v.quota, cur: myCur(), freq, start: v.start, target: v.target, code: newCode() }); break; }
            catch (err) { if (i >= 3) throw err; }
          }
          open = id; tab = 'funds';
          toast(`${v.name} is ready 🐷`);
        }
        close(fdlg); render();
      } catch (err) { console.warn('[Bukas] fund', err); $('#fnFundErr').textContent = "Couldn't save. Check your connection."; }
    });
  });

  // ---------- Join with a code ----------
  const jdlg = $('#fnJoinDlg');
  $('#fnJoinForm').addEventListener('submit', e => {
    e.preventDefault();
    const code = $('#fnCode').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    $('#fnCode').value = code;
    if (code.length !== 6) { $('#fnJoinErr').textContent = 'Group codes have 6 letters and numbers.'; return; }
    busy($('#fnJoinOk'), async () => {
      try {
        const hit = await social.lookupCode(code);
        if (!hit) { $('#fnJoinErr').textContent = "No fund has that code. Check it with your group's admin."; return; }
        if (fundById(hit.fund)) { close(jdlg); open = hit.fund; tab = 'funds'; render(); return toast("You're already in this fund"); }
        close(jdlg);
        if (!(await ask(`Join “${hit.name}”? You'll share its goal evenly with everyone in it.`, { ok: 'Join', title: 'Join a fund' }))) return;
        await social.joinFund(hit.fund, code);
        open = hit.fund; tab = 'funds'; render();
        toast(`You joined ${hit.name} 🎉`);
      } catch (err) {
        console.warn('[Bukas] join', err);
        const msg = err?.code === 'permission-denied' ? "You can't join this fund. It may be full, or you were removed from it." : "Couldn't join. Check your connection.";
        if (jdlg.open) $('#fnJoinErr').textContent = msg; else toast(msg);
      }
    });
  });
  $('#fnCode').addEventListener('input', () => { $('#fnJoinErr').textContent = ''; });

  // ---------- Add a contribution ----------
  const adlg = $('#fnAddDlg');
  const setAlso = v => { also = v; $('#fnAlso').setAttribute('aria-checked', String(v)); };
  function syncAlso() {
    const f = CF, mine = !$('#fnForW').hidden ? $('#fnFor').value === me() : true, same = (f?.cur || 'PHP') === myCur();
    $('#fnAlso').hidden = !mine || !same;
  }
  function openAdd(f) {
    CF = f; const s = sum(f), rec = canRecord(s.role) && s.n > 1;
    $('#fnAddT').textContent = s.n > 1 ? 'Add contribution' : 'Add money';
    $('#fnAddSub').textContent = f.name;
    $('#fnCur2').textContent = sym(f.cur);
    $('#fnAmt').value = ''; $('#fnNote').value = ''; $('#fnAddErr').textContent = '';
    $('#fnForW').hidden = !rec;
    if (rec) $('#fnFor').innerHTML = (f.members || []).map(m => `<option value="${esc(m)}"${m === me() ? ' selected' : ''}>${esc(m === me() ? 'Me' : nm(m))}</option>`).join('');
    const chips = [];
    if (s.per > 0) chips.push([s.per, `This payment · ${money(s.per, f.cur)}`]);
    if (s.owe > 0 && s.owe !== s.per) chips.push([s.owe, `All I owe · ${money(s.owe, f.cur)}`]);
    $('#fnQuick').innerHTML = chips.map(([v, l]) => `<button type="button" class="chip" data-amt="${v}">${esc(l)}</button>`).join('');
    $('#fnQuick').hidden = !chips.length;
    setAlso(setn().fc !== false); syncAlso();
    show(adlg); setTimeout(() => $('#fnAmt').focus(), 60);
  }
  $('#fnQuick').addEventListener('click', e => { const b = e.target.closest('[data-amt]'); if (b) { $('#fnAmt').value = b.dataset.amt; $('#fnAddErr').textContent = ''; } });
  $('#fnFor').addEventListener('change', () => {
    syncAlso();
    const f = CF, s = f && sum(f), uid = $('#fnFor').value;
    if (!s) return;
    const theirs = r2(s.cs.filter(x => x.uid === uid).reduce((a, x) => a + x.amt, 0)), owe = Math.max(0, r2(s.share - theirs)), per = s.upc.length ? up2(owe / s.upc.length) : owe;
    const chips = []; if (per > 0) chips.push([per, `This payment · ${money(per, f.cur)}`]); if (owe > 0 && owe !== per) chips.push([owe, `All ${uid === me() ? 'I owe' : 'they owe'} · ${money(owe, f.cur)}`]);
    $('#fnQuick').innerHTML = chips.map(([v, l]) => `<button type="button" class="chip" data-amt="${v}">${esc(l)}</button>`).join(''); $('#fnQuick').hidden = !chips.length;
  });
  $('#fnAlso').onclick = () => setAlso(!also);
  $('#fnAddForm').addEventListener('submit', e => {
    e.preventDefault();
    const f = CF, amt = r2(+$('#fnAmt').value), uid = !$('#fnForW').hidden ? $('#fnFor').value : me(), note = $('#fnNote').value.trim().slice(0, 80);
    if (!f) return;
    if (!(amt > 0) || amt > 1e9) { $('#fnAddErr').textContent = 'Enter an amount above 0.'; return; }
    const before = sum(f).pct;
    busy($('#fnAddOk'), async () => {
      try {
        const cid = newId().replace(/-/g, '').slice(0, 20), date = ymd(T.today);
        await social.addContrib(f.id, { id: cid, uid, by: me(), amt, date, at: Date.now(), ...(note ? { note } : {}) });
        if (uid === me() && also && !$('#fnAlso').hidden) await putMoney({ id: 'fc_' + cid, kind: 'out', amt, cat: 'Savings', note: f.name.slice(0, 80), date, fc: f.id + '/' + cid, at: Date.now() }).catch(() => {});
        if (setn().fc !== also && !$('#fnAlso').hidden) putSet({ fc: also });
        close(adlg);
        const after = pct(sum(f).total + amt, f.quota);
        toast(before < 100 && after >= 100 ? `${f.name} reached its goal! 🎉` : `${money(amt, f.cur)} added${uid === me() ? '' : ' for ' + nm(uid)} 🐷`);
      } catch (err) { console.warn('[Bukas] contribution', err); $('#fnAddErr').textContent = "Couldn't save. Check your connection."; }
    });
  });

  // ---------- History ----------
  const hdlg = $('#fnHistDlg');
  function drawHist() {
    const f = fundById(HF); if (!f) return close(hdlg);
    const s = sum(f), u = me();
    $('#fnHistSub').textContent = `${f.name} · ${money(s.total, f.cur)} in total`;
    $('#fnHist').innerHTML = s.cs.length ? s.cs.map(x => {
      const del = (x.uid === u && x.by === u) || canRecord(s.role);
      return `<li>${avS(who(x.uid), 'mini')}<span><b>${esc(nm(x.uid))}</b><small>${fmt(new Date(x.at), { weekday: 'short', ...SHORT, year: 'numeric' })}${x.by !== x.uid ? ` · logged by ${esc(nm(x.by))}` : ''}${x.note ? ' · ' + esc(x.note) : ''}</small></span>`
        + `<span class="fin-amt">+${money(x.amt, f.cur)}</span>${del ? `<button type="button" class="ic x" data-cdel="${esc(x.id)}" aria-label="Remove ${esc(money(x.amt, f.cur))} from ${esc(nm(x.uid))}">&times;</button>` : ''}</li>`;
    }).join('') : '<li class="fin-none">No contributions yet.</li>';
  }
  $('#fnHist').addEventListener('click', async e => {
    const b = e.target.closest('[data-cdel]'), f = fundById(HF); if (!b || !f) return;
    const x = cons(f.id).find(c => c.id === b.dataset.cdel); if (!x) return;
    // Hide it now; remove it for real once the Undo toast is gone (anyone's contribution can come back this way)
    hid.add(x.id); render(); api.render();
    let undone = false;
    const commit = async () => {
      clearTimeout(t); removeEventListener('pagehide', commit);
      if (undone || !hid.has(x.id)) return;
      try {
        await social.delContrib(f.id, x.id);
        if (x.uid === me() && moneyAll().some(m => m.id === 'fc_' + x.id)) await delMoney('fc_' + x.id).catch(() => {});
      } catch (err) { console.warn('[Bukas] remove contribution', err); oops(); }
      hid.delete(x.id); render(); api.render();
    };
    const t = setTimeout(commit, 6500);
    addEventListener('pagehide', commit);
    toast(`${money(x.amt, f.cur)} contribution removed`, { label: 'Undo', fn: () => { undone = true; clearTimeout(t); removeEventListener('pagehide', commit); hid.delete(x.id); render(); api.render(); } });
  });

  // ---------- Members, roles, invites ----------
  const mdlg = $('#fnMemDlg');
  function drawMembers() {
    const f = fundById(ME); if (!f) return close(mdlg);
    const s = sum(f), u = me(), mgr = canManage(s.role);
    $('#fnMemSub').textContent = f.name;
    $('#fnMem').innerHTML = (f.members || []).slice().sort((a, b) => ROLES.indexOf(f.roles?.[a]) - ROLES.indexOf(f.roles?.[b]) || nm(a).localeCompare(nm(b))).map(m => {
      const r = f.roles?.[m] || 'Member', opts = m === u ? [] : assignable(s.role, r);
      const role = opts.length ? `<select class="f fin-rsel" data-rsel="${esc(m)}" aria-label="Role for ${esc(nm(m))}">${[...new Set([r, ...opts])].map(o => `<option${o === r ? ' selected' : ''}>${o}</option>`).join('')}</select>`
        : `<span class="fin-role r-${r.toLowerCase()}">${r}</span>`;
      const kick = m !== u && canKick(s.role, r) ? `<button type="button" class="ic x" data-kick="${esc(m)}" aria-label="Remove ${esc(nm(m))} from the fund" title="Remove from fund">&times;</button>` : '';
      return `<li>${avS(who(m), 'mini')}<span><b>${esc(nm(m))}</b><small>${esc(ROLE_D[r])}</small></span>${role}${kick}</li>`;
    }).join('');
    $('#fnInvW').hidden = !mgr;
    if (mgr) {
      const fr = [...(social.s?.friends || [])].filter(([fid, x]) => x.status === 'friends' && !(f.members || []).includes(fid))
        .sort((a, b) => fname(a[0]).localeCompare(fname(b[0])));
      $('#fnInvCir').innerHTML = api.cirRow(fr.filter(([fid]) => !(f.banned || []).includes(fid)).map(x => x[0]), m => (f.invited || []).includes(m));
      $('#fnInv').innerHTML = fr.length ? fr.map(([fid]) => {
        const on = (f.invited || []).includes(fid), ban = (f.banned || []).includes(fid);
        return `<li>${avS(who(fid), 'mini')}<span><b>${esc(fname(fid))}</b><small>${ban ? 'Was removed from this fund' : on ? 'Invited · waiting for them' : ''}</small></span>`
          + (ban ? '' : `<button type="button" class="btn sm${on ? '' : ' ok'}" data-inv="${esc(fid)}" data-on="${on ? 0 : 1}">${on ? 'Cancel' : 'Invite'}</button>`) + '</li>';
      }).join('') : '<li class="fin-none">All your friends are in it already, or add friends first.</li>';
      $('#fnMemCode').textContent = f.code;
    }
  }
  $('#fnMem').addEventListener('change', async e => {
    const sel = e.target.closest('[data-rsel]'), f = fundById(ME); if (!sel || !f) return;
    const uid = sel.dataset.rsel, role = sel.value;
    if (role === 'Owner' && !(await ask(`Make ${nm(uid)} the Owner? You'll become an Admin, and only they can delete the fund.`, { ok: 'Make Owner', title: 'Hand over the fund' }))) return drawMembers();
    try { await social.setFundRole(f, uid, role); toast(`${nm(uid)} is now ${/^[AEIOU]/.test(role) ? 'an' : 'a'} ${role}`); } catch (err) { console.warn('[Bukas] role', err); oops(); drawMembers(); }
  });
  $('#fnMem').addEventListener('click', async e => {
    const b = e.target.closest('[data-kick]'), f = fundById(ME); if (!b || !f) return;
    const uid = b.dataset.kick;
    if (!(await ask(`Remove ${nm(uid)} from ${f.name}? They can't rejoin with the code. What they put in stays in the group total.`, { ok: 'Remove' }))) return;
    try { await social.kickFund(f.id, uid); toast(`${nm(uid)} was removed`); } catch (err) { console.warn('[Bukas] kick', err); oops(); }
  });
  $('#fnInv').addEventListener('click', e => {
    const b = e.target.closest('[data-inv]'), f = fundById(ME); if (!b || !f) return;
    busy(b, async () => {
      try { await social.inviteFund(f.id, b.dataset.inv, b.dataset.on === '1'); toast(b.dataset.on === '1' ? `Invited ${fname(b.dataset.inv)}` : 'Invite taken back'); }
      catch (err) { console.warn('[Bukas] invite', err); oops(); }
    });
  });
  $('#fnMemCopy').onclick = () => copy($('#fnMemCode').textContent);
  async function copy(code) {
    try { await navigator.clipboard.writeText(code); toast(`Copied ${code}. Share it with your group.`); } catch { toast(`The code is ${code}`); }
  }

  // ---------- Budget ----------
  const monthOf = () => new Date(T.today.getFullYear(), T.today.getMonth() + bm, 1);
  const inMonth = () => { const k = ymd(monthOf()).slice(0, 7); return moneyAll().filter(x => (x.date || '').slice(0, 7) === k); };
  function totals(list) {
    const inn = r2(list.filter(x => x.kind === 'in').reduce((a, x) => a + x.amt, 0)), out = r2(list.filter(x => x.kind === 'out').reduce((a, x) => a + x.amt, 0));
    const by = {}; list.filter(x => x.kind === 'out').forEach(x => { by[x.cat] = r2((by[x.cat] || 0) + x.amt); });
    return { inn, out, left: r2(inn - out), by };
  }
  function pie(by, total, cur) {
    const ks = Object.keys(by).filter(k => by[k] > 0).sort((a, b) => by[b] - by[a]);
    if (!total || !ks.length) return '<p class="fin-none">No spending this month yet.</p>';
    const size = 150, sw = 26, r = (size - sw) / 2, c = 2 * Math.PI * r, h = size / 2;
    let off = 0;
    const arcs = ks.map(k => {
      const len = c * by[k] / total, gap = ks.length > 1 ? Math.min(2, len / 3) : 0;
      const a = `<circle cx="${h}" cy="${h}" r="${r}" fill="none" stroke="${CCOL[k] || CCOL.Other}" stroke-width="${sw}" stroke-dasharray="${(len - gap).toFixed(2)} ${(c - len + gap).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 ${h} ${h})"/>`;
      off += len; return a;
    }).join('');
    const top = ks[0];
    return `<div class="fin-pie"><span class="fin-pie-c" role="img" aria-label="${esc(ks.map(k => `${k} ${pct(by[k], total)}%`).join(', '))}"><svg viewBox="0 0 ${size} ${size}" aria-hidden="true">${arcs}</svg><b>${money(total, cur)}</b><small>spent</small></span>`
      + `<ul class="fin-leg">${ks.map(k => `<li><i style="background:${CCOL[k] || CCOL.Other}"></i><span>${emo('out', k)} ${esc(k)}</span><b>${money(by[k], cur)}</b><small>${Math.round(by[k] / total * 100)}%</small></li>`).join('')}</ul></div>`
      + `<p class="fin-tip">Most of it went to <b>${emo('out', top)} ${esc(top)}</b> this month.</p>`;
  }
  function limits(by, cur) {
    const lim = setn().lim || {}, ks = OUT.map(c => c[0]).filter(k => lim[k] > 0);
    if (!ks.length) return '<p class="fin-none">Set a monthly cap for a category, like Food, and watch how close you get.</p>';
    return `<ul class="fin-lims">${ks.map(k => {
      const sp = by[k] || 0, cap = lim[k], p = sp / cap, st = p >= 1 ? 'over' : p >= .8 ? 'warn' : 'ok';
      const txt = p >= 1 ? `Over by ${money(r2(sp - cap), cur)}` : `${money(r2(cap - sp), cur)} left`;
      return `<li class="${st}"><span><b>${emo('out', k)} ${esc(k)}</b><small>${money(sp, cur)} of ${money(cap, cur)}</small></span><span class="fin-bar" role="progressbar" aria-label="${esc(k)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, Math.round(p * 100))}"><i style="width:${Math.min(100, p * 100).toFixed(1)}%"></i></span><small class="fin-lt">${st === 'warn' ? '⚠️ ' : st === 'over' ? '🚨 ' : ''}${txt}</small></li>`;
    }).join('')}</ul>`;
  }
  function budgetHtml() {
    const cur = myCur(), m = monthOf(), list = inMonth().sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.at || 0) - (a.at || 0)), t = totals(list);
    const days = [...new Set(list.map(x => x.date))];
    const rows = days.map(d => {
      const xs = list.filter(x => x.date === d), net = r2(xs.reduce((a, x) => a + (x.kind === 'in' ? x.amt : -x.amt), 0));
      return `<li class="fin-day"><h5><span>${fmt(parse(d), { weekday: 'short', ...SHORT })}</span>${xs.length > 1 ? `<small>${net >= 0 ? '+' : ''}${money(net, cur)}</small>` : ''}</h5><ul>${xs.map(x =>
        `<li><button type="button" class="plain fin-ent" data-ent="${esc(x.id)}"><span class="fin-emo" aria-hidden="true">${emo(x.kind, x.cat)}</span><span><b>${esc(x.note || x.cat)}</b><small>${esc(x.cat)}${x.fc ? ' · from a fund' : x.bl ? ' · from a bill' : x.tp ? ' · from a trip plan' : ''}</small></span><span class="fin-amt ${x.kind}">${x.kind === 'in' ? '+' : '−'}${money(x.amt, cur)}</span></button></li>`).join('')}</ul></li>`;
    }).join('');
    const now = bm === 0;
    return `<div class="fin-month"><button type="button" class="ic" data-bm="-1" aria-label="Previous month"><svg><use href="#i-chev"/></svg></button><b>${MONTHS[m.getMonth()]} ${m.getFullYear()}</b>`
      + `<button type="button" class="ic" data-bm="1" aria-label="Next month"${bm >= 12 ? ' disabled' : ''}><svg><use href="#i-chev"/></svg></button>${now ? '' : '<button type="button" class="plain fin-now" data-bm="0">This month</button>'}</div>`
      + `<div class="fin-tiles"><div class="fin-card fin-tile"><small>Money in</small><b class="in">+${money(t.inn, cur)}</b></div><div class="fin-card fin-tile"><small>Money out</small><b class="out">−${money(t.out, cur)}</b></div>`
      + `<div class="fin-card fin-tile${t.left < 0 ? ' neg' : ''}"><small>${t.left < 0 ? 'Overspent' : 'Left'}</small><b>${money(t.left, cur)}</b></div></div>`
      + `<div class="fin-acts"><button type="button" class="btn" data-entnew="out"><svg aria-hidden="true"><use href="#i-plus"/></svg>Expense</button><button type="button" class="btn" data-entnew="in"><svg aria-hidden="true"><use href="#i-plus"/></svg>Income</button></div>`
      + `<div class="fin-bgrid"><section class="fin-card"><h4>Where it went</h4>${pie(t.by, t.out, cur)}</section>`
      + `<section class="fin-card"><h4>Monthly limits<button type="button" class="plain fin-h-btn" data-lim>Edit</button></h4>${limits(t.by, cur)}</section></div>`
      + `<section class="fin-card"><h4>${now ? 'This month' : MONTHS[m.getMonth()]}<small>${list.length} entr${list.length === 1 ? 'y' : 'ies'}</small></h4>${rows ? `<ul class="fin-days">${rows}</ul>` : `<p class="fin-none">Nothing logged ${now ? 'yet. Add what you spend or get, and it adds up here' : 'for this month'}.</p>`}</section>`
      + (social.on ? '' : '<p class="fin-none">Saved on this device only. Turn on sync to keep it on all your devices.</p>');
  }

  // Budget entry editor
  const edlg = $('#fnEntDlg');
  function setKind(k) {
    entKind = k;
    $$('#fnKind [data-v]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === k)));
    const cats = k === 'in' ? IN : OUT;
    if (!cats.some(c => c[0] === entCat)) entCat = cats[0][0];
    $('#fnCats').innerHTML = cats.map(([c, i]) => `<button type="button" class="chip" data-cat="${esc(c)}" aria-pressed="${c === entCat}">${i} ${esc(c)}</button>`).join('');
    $('#fnEntOk').textContent = EE ? 'Save' : k === 'in' ? 'Add income' : 'Add expense';
  }
  function openEnt(x, kind) {
    EE = x || null;
    $('#fnEntT').textContent = x ? 'Edit entry' : kind === 'in' ? 'Money in' : 'Money out';
    entCat = x?.cat || (kind === 'in' ? 'Allowance' : 'Food');
    $('#fnCur3').textContent = sym(myCur());
    $('#fnEAmt').value = x ? x.amt : ''; $('#fnENote').value = x?.note || '';
    const m = monthOf(), d = bm === 0 ? T.today : m;
    $('#fnEDate').value = x?.date || ymd(d);
    $('#fnEntDel').hidden = !x; $('#fnEntErr').textContent = '';
    $('#fnEntFc').hidden = !x?.fc;
    setKind(x?.kind || kind || 'out');
    show(edlg); if (!x) setTimeout(() => $('#fnEAmt').focus(), 60);
  }
  $('#fnKind').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { setKind(b.dataset.v); $('#fnEntT').textContent = EE ? 'Edit entry' : b.dataset.v === 'in' ? 'Money in' : 'Money out'; } });
  $('#fnCats').addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (b) { entCat = b.dataset.cat; $$('#fnCats [data-cat]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); } });
  $('#fnEntForm').addEventListener('submit', e => {
    e.preventDefault();
    const amt = r2(+$('#fnEAmt').value), date = $('#fnEDate').value, note = $('#fnENote').value.trim().slice(0, 80);
    if (!(amt > 0) || amt > 1e9) { $('#fnEntErr').textContent = 'Enter an amount above 0.'; return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { $('#fnEntErr').textContent = 'Pick a date.'; return; }
    busy($('#fnEntOk'), async () => {
      try {
        const x = { ...(EE || {}), id: EE?.id || newId().replace(/-/g, '').slice(0, 20), kind: entKind, amt, cat: entCat, note, date, at: EE?.at || Date.now() };
        await putMoney(x);
        close(edlg);
        if (date.slice(0, 7) !== ymd(monthOf()).slice(0, 7)) { const d = parse(date); bm = (d.getFullYear() - T.today.getFullYear()) * 12 + d.getMonth() - T.today.getMonth(); render(); }
        const lim = setn().lim?.[entCat], spent = totals(inMonth()).by[entCat] || 0;
        toast(entKind === 'out' && lim > 0 && spent > lim ? `Saved. ${entCat} is over this month's limit 🚨` : entKind === 'out' && lim > 0 && spent >= lim * .8 ? `Saved. ${entCat} is close to its limit ⚠️` : EE ? 'Entry saved' : `${entKind === 'in' ? '+' : '−'}${money(amt, myCur())} logged`);
      } catch (err) { console.warn('[Bukas] budget', err); $('#fnEntErr').textContent = "Couldn't save. Check your connection."; }
    });
  });
  $('#fnEntDel').onclick = async () => {
    const x = EE; if (!x) return;
    close(edlg);
    try { await delMoney(x.id); toast('Entry deleted', { label: 'Undo', fn: () => putMoney(x).catch(oops) }); } catch (err) { console.warn('[Bukas] budget', err); oops(); }
  };

  // Limits
  const ldlg = $('#fnLimDlg');
  function openLim() {
    const lim = setn().lim || {}, s = sym(myCur());
    $('#fnLims').innerHTML = OUT.map(([c, i]) => `<label class="fin-lrow"><span>${i} ${esc(c)}</span><span class="fin-money"><span>${esc(s)}</span><input class="f" type="number" inputmode="decimal" min="0" step="0.01" data-lim="${esc(c)}" value="${lim[c] > 0 ? lim[c] : ''}" placeholder="No limit" aria-label="${esc(c)} monthly limit"></span></label>`).join('');
    show(ldlg);
  }
  $('#fnLimForm').addEventListener('submit', e => {
    e.preventDefault();
    const lim = {};
    $$('#fnLims [data-lim]').forEach(i => { const v = r2(+i.value); if (v > 0 && v <= 1e9) lim[i.dataset.lim] = v; });
    putSet({ lim }); close(ldlg); render(); toast('Limits saved');
  });

  // Settings
  const sdlg = $('#fnSetDlg');
  $('#fnCurSel').innerHTML = CURS.map(([c, n]) => `<option value="${c}">${sym(c)} ${c} · ${n}</option>`).join('');
  function openSet() {
    $('#fnCurSel').value = myCur();
    $('#fnFcSw').setAttribute('aria-checked', String(setn().fc !== false));
    $('#fnBbSw').setAttribute('aria-checked', String(setn().bb !== false));
    show(sdlg);
  }
  $('#fnCurSel').onchange = () => { putSet({ cur: $('#fnCurSel').value }); render(); toast(`Budget now in ${$('#fnCurSel').value}. New funds use it too.`); };
  $('#fnFcSw').onclick = () => { const v = $('#fnFcSw').getAttribute('aria-checked') !== 'true'; $('#fnFcSw').setAttribute('aria-checked', String(v)); putSet({ fc: v }); };
  $('#fnBbSw').onclick = () => { const v = $('#fnBbSw').getAttribute('aria-checked') !== 'true'; $('#fnBbSw').setAttribute('aria-checked', String(v)); putSet({ bb: v }); };

  // ---------- Bills & subscriptions ----------
  // A bill repeats from its start (a due date) every cycle. Shared bills split evenly, or one person pays and the others send them
  // their share. paid{'YYYY-MM-DD_uid': true}: split, each ticks their own share; one payer, the payer ticks the bill as paid
  // (their own key) and the others tick their share as sent (the payer can tick it as received). Personal bills work without sync.
  const CYC = { Weekly: [0, 7], Monthly: [1, 0], Quarterly: [3, 0], Yearly: [12, 0] };
  const PERMO = { Weekly: 52 / 12, Monthly: 1, Quarterly: 1 / 3, Yearly: 1 / 12 };
  const BK = { bill: ['🧾', 'Bill', '#E06A5A'], sub: ['🔁', 'Subscription', '#8E6CEF'] };
  const BKEY = () => 'doo.bills.' + (store.uid || 'local');
  const localBills = () => { try { return JSON.parse(localStorage.getItem(BKEY())) || []; } catch { return []; } };
  const saveLocal = l => { try { localStorage.setItem(BKEY(), JSON.stringify(l)); } catch {} render(); api.render(); };
  const billsAll = () => (social.on ? social.s?.bills || [] : localBills());
  const billById = id => billsAll().find(b => b.id === id) || null;
  const binvites = () => (social.on ? social.s?.binv || [] : []).filter(b => !(b.members || []).includes(me()));
  const bReady = () => !social.on || !!social.s?.billsReady;
  const hiddenCal = () => new Set(setn().bhide || []);
  const bOps = {
    create: b => (social.on ? social.createBill(b) : (saveLocal([...localBills(), { ...b, owner: me(), payer: me(), members: [me()], invited: [], paid: {}, at: Date.now(), updated: Date.now() }]), Promise.resolve())),
    plan: (id, p) => (social.on ? social.planBill(id, p) : (saveLocal(localBills().map(b => (b.id === id ? { ...b, ...p, updated: Date.now() } : b))), Promise.resolve())),
    tick: (id, key, on) => {
      if (social.on) return social.tickBill(id, key, on);
      saveLocal(localBills().map(b => { if (b.id !== id) return b; const paid = { ...(b.paid || {}) }; if (on) paid[key] = true; else delete paid[key]; return { ...b, paid }; }));
      return Promise.resolve();
    },
    del: id => (social.on ? social.delBill(id) : (saveLocal(localBills().filter(b => b.id !== id)), Promise.resolve())),
  };

  // Due dates between a and z (Dates). Monthly kinds keep the start's day of the month (clamped in short months).
  function billDates(b, a, z, max = 400) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.start || '') || !CYC[b.cycle]) return [];
    const s = parse(b.start), [m, d] = CYC[b.cycle], out = [];
    let k = 0;
    if (a > s) k = d ? Math.floor(diff(a, s) / d) : Math.max(0, Math.floor(((a.getFullYear() - s.getFullYear()) * 12 + a.getMonth() - s.getMonth()) / m) - 1);
    for (let i = 0; i < 3000 && out.length < max; i++, k++) { const x = d ? addD(s, d * k) : addM(s, m * k); if (x > z) break; if (x >= a) out.push(x); }
    return out;
  }
  const pk = (d, uid) => `${typeof d === 'string' ? d : ymd(d)}_${uid}`;
  const isPaid = (b, d, uid) => !!b.paid?.[pk(d, uid)];
  // Everything a bill shows for me
  function bsum(b) {
    const u = me(), mem = b.members || [u], n = Math.max(1, mem.length), grp = n > 1, payer = b.mode === 'payer' && grp ? b.payer : '';
    const share = up2(b.amt / n), pay = !grp ? b.amt : payer === u ? b.amt : share;
    // Overdue: unpaid due dates from when the bill was made (or its start, if later), up to yesterday
    const made = b.at ? new Date(new Date(b.at).setHours(0, 0, 0, 0)) : T.today, from = new Date(Math.max(+parse(b.start), +addD(made, 0), +addD(T.today, -180)));
    const late = billDates(b, from, addD(T.today, -1), 60).filter(d => !isPaid(b, d, u));
    const up = billDates(b, T.today, addD(T.today, 400), 60), next = up.find(d => !isPaid(b, d, u)) || null;
    const act = late[0] || next; // the due date a "Mark paid" button is about
    return { u, n, grp, payer, share, pay, late, up, next, act, cur: up[0] || null, kind: BK[b.kind] || BK.bill, own: b.owner === u };
  }
  const payerName = b => nm(b.payer);
  function bStatus(b, s) {
    if (s.late.length) return `⚠️ ${money(s.pay, b.cur)} was due ${fmt(s.late[0], SHORT)}${s.late.length > 1 ? ` (+${s.late.length - 1} more)` : ''}`;
    if (s.cur && isPaid(b, s.cur, s.u)) return `✓ Paid for ${fmt(s.cur, SHORT)}${s.next ? ` · next ${when(s.next)}` : ''}`;
    return s.next ? `${money(s.pay, b.cur)} due ${when(s.next)}` : 'No more due dates';
  }
  const actLabel = (b, s) => (s.payer && s.payer !== s.u ? `Mark sent to ${payerName(b)}` : 'Mark paid');
  const howPays = (b, s) => (!s.grp ? 'Just you' : s.payer ? `${s.payer === s.u ? 'You pay' : payerName(b) + ' pays'} the bill · others send ${money(s.share, b.cur)}` : `Split evenly · ${money(s.share, b.cur)} each`);
  const billsSorted = () => billsAll().slice().sort((x, y) => { const a = bsum(x).act, c = bsum(y).act; return (a ? +a : Infinity) - (c ? +c : Infinity) || x.name.localeCompare(y.name); });

  function billsHtml() {
    if (!bReady()) return '<p class="fin-load" role="status">Loading your bills…</p>';
    const inv = binvites().map(b => `<div class="fin-inv">${avS(who(b.owner), 'mini')}<span class="fin-inv-t"><span><b>${esc(fname(b.owner))}</b> added you to <b>${esc(b.name)}</b></span><small>${money(b.amt, b.cur)} ${b.cycle.toLowerCase()} · ${b.mode === 'payer' ? `${esc(fname(b.payer))} pays, the others send their share` : 'split evenly'} · ${(b.members || []).length} in it</small></span>`
      + `<span class="fin-inv-b"><button type="button" class="btn sm" data-bjoin="${esc(b.id)}">Join</button><button type="button" class="btn sm" data-bdecl="${esc(b.id)}">Decline</button></span></div>`).join('');
    const list = billsSorted(), cur = myCur(), m0 = new Date(T.today.getFullYear(), T.today.getMonth(), 1), m1 = new Date(T.today.getFullYear(), T.today.getMonth() + 1, 0);
    const acts = `<div class="fin-acts"><button type="button" class="btn" data-bnew><svg aria-hidden="true"><use href="#i-plus"/></svg>New bill or subscription</button></div>`;
    if (!list.length) {
      return inv + `<div class="fin-card fin-empty"><p class="fin-big">🧾</p><h3>No bills yet</h3><p>Add rent, WiFi, your phone plan or a streaming subscription. Bukas shows when each one is due and keeps track of what's paid.</p>${acts}</div>`
        + `<ol class="fin-how">${[['🧾', 'Add a bill', 'The amount, how often it comes back, and the next due date.'], ['👥', 'Share it with your barkada', 'Split it evenly, or one person pays and the others send them their share.'], ['📅', 'See it coming', 'Due dates can show on your calendar, and Bukas reminds you the day before.']]
          .map(([i, t, d]) => `<li class="fin-card"><span aria-hidden="true">${i}</span><b>${t}</b><small>${d}</small></li>`).join('')}</ol>`;
    }
    // Tiles: my part this month (same currency as the budget), what's paid of it, and the average month
    let due = 0, paid = 0, avg = 0;
    for (const b of list) {
      if ((b.cur || 'PHP') !== cur) continue;
      const s = bsum(b);
      for (const d of billDates(b, m0, m1)) { due += s.pay; if (isPaid(b, d, s.u)) paid += s.pay; }
      avg += s.pay * (PERMO[b.cycle] || 1);
    }
    const tiles = `<div class="fin-tiles"><div class="fin-card fin-tile"><small>Due this month</small><b>${money(r2(due), cur)}</b></div><div class="fin-card fin-tile"><small>Paid so far</small><b class="in">${money(r2(paid), cur)}</b></div><div class="fin-card fin-tile"><small>About a month</small><b>${money(r2(avg), cur)}</b></div></div>`;
    return inv + tiles + `<div class="fin-grid">${list.map(b => {
      const s = bsum(b), done = !s.act || (!s.late.length && s.cur && isPaid(b, s.cur, s.u));
      return `<div class="fin-bill${s.late.length ? ' late' : ''}"><button type="button" class="plain fin-bill-m" data-bill="${esc(b.id)}"><span class="fin-bill-i" aria-hidden="true">${s.kind[0]}</span>`
        + `<span class="fin-fm"><b>${esc(b.name)}</b><small>${money(b.amt, b.cur)} ${b.cycle.toLowerCase()} · ${s.grp ? `👥 ${s.n} people` : s.kind[1]}</small><small class="fin-st">${esc(bStatus(b, s))}</small></span></button>`
        + (done ? '' : `<button type="button" class="btn sm fin-bill-pay" data-bpay="${esc(b.id)}" data-d="${ymd(s.act)}"><svg aria-hidden="true"><use href="#i-check"/></svg>${esc(actLabel(b, s))}</button>`) + '</div>';
    }).join('')}</div>` + acts;
  }

  function billHtml(b) {
    const s = bsum(b), c = b.cur, mem = b.members || [s.u];
    const shown = [...billDates(b, addD(T.today, -100), addD(T.today, -1)).slice(-2), ...s.up.slice(0, 4)];
    const row = d => {
      const k = ymd(d), past = d < T.today;
      const mine = isPaid(b, d, s.u);
      // who has paid: everyone's share (split), or the bill plus each share sent (one payer)
      const chips = s.grp ? mem.map(m => { const ok = isPaid(b, d, m), lab = s.payer && m === s.payer ? (ok ? 'paid the bill' : "hasn't paid the bill") : s.payer ? (ok ? 'sent their share' : 'not sent yet') : (ok ? 'paid' : 'not paid yet');
        const can = s.payer === s.u && m !== s.u;
        return `<${can ? 'button type="button"' : 'span'} class="fin-who${ok ? ' ok' : ''}"${can ? ` data-brecv="${esc(m)}" data-d="${k}" aria-pressed="${ok}"` : ' role="img"'} title="${esc(nm(m))} ${lab}" aria-label="${esc(nm(m))} ${lab}">${avS(who(m), 'mini')}${ok ? '<i aria-hidden="true">✓</i>' : ''}</${can ? 'button' : 'span'}>`; }).join('') : '';
      const lbl = s.payer && s.payer !== s.u ? (mine ? 'Sent ✓' : 'Mark sent') : mine ? 'Paid ✓' : 'Mark paid';
      return `<li class="${mine ? 'paid' : past ? 'late' : ''}"><span><b>${fmt(d, { weekday: 'short', ...SHORT, ...(d.getFullYear() !== T.today.getFullYear() ? { year: 'numeric' } : {}) })}</b><small>${mine ? 'Done' : past ? 'Overdue' : left(diff(d, T.today))} · ${money(s.pay, c)}</small></span>`
        + (chips ? `<span class="fin-whos">${chips}</span>` : '')
        + `<button type="button" class="btn sm${mine ? '' : ' ok'}" data-btick="${k}" aria-pressed="${mine}">${esc(lbl)}</button></li>`;
    };
    const memRows = mem.slice().sort((x, y) => (y === b.owner) - (x === b.owner) || nm(x).localeCompare(nm(y))).map(m => {
      const tag = [m === b.owner ? 'Owner' : '', s.payer && m === s.payer ? 'Payer' : ''].filter(Boolean);
      const kick = s.own && m !== s.u && m !== s.payer ? `<button type="button" class="ic x" data-bkick="${esc(m)}" aria-label="Remove ${esc(nm(m))} from the bill" title="Remove from bill">&times;</button>` : '';
      return `<li>${avS(who(m), 'mini')}<span><b>${esc(nm(m))}</b><small>${s.payer ? (m === s.payer ? `Pays ${money(b.amt, c)}` : `Sends ${money(s.share, c)} to ${esc(payerName(b))}`) : `${money(s.share, c)} each time`}</small></span>${tag.map(t => `<span class="fin-role${t === 'Owner' ? ' r-owner' : ''}">${t}</span>`).join('')}${kick}</li>`;
    }).join('');
    const invd = (b.invited || []).length;
    const cal = !hiddenCal().has(b.id);
    return `<button type="button" class="plain fin-back" data-bback><svg aria-hidden="true"><use href="#i-chev"/></svg>All bills</button>
      <div class="fin-title"><div><h3>${s.kind[0]} ${esc(b.name)}</h3><span class="fin-pill">${s.kind[1]} · ${b.cycle}</span><span class="fin-pill">${esc(howPays(b, s))}</span></div></div>
      <section class="fin-card" aria-label="Bill summary"><dl class="fin-stats fin-brow"><div><dt>${s.grp ? 'Whole bill' : 'Amount'}</dt><dd class="fin-v">${money(b.amt, c)}</dd></div>`
      + `<div><dt>${s.grp ? (s.payer === s.u ? 'You pay' : 'Your share') : 'How often'}</dt><dd class="fin-v">${s.grp ? money(s.pay, c) : b.cycle}</dd></div>`
      + `<div><dt>Next due</dt><dd class="fin-v">${s.next ? fmt(s.next, SHORT) : '—'}</dd>${s.next ? `<dd class="fin-sub">${left(diff(s.next, T.today))}</dd>` : ''}</div></dl></section>
      <div class="fin-lower">
        <section class="fin-card"><h4>Due dates${s.payer && s.payer === s.u && s.grp ? '<small>Tap a friend to mark their share received</small>' : ''}</h4><ul class="fin-rows fin-bdates">${shown.map(row).join('') || '<li class="fin-none">No due dates.</li>'}</ul></section>
        <section class="fin-card"><h4>${s.grp ? `Members · ${s.n}` : 'Just you'}${invd && s.own ? `<small>${invd} invited</small>` : ''}</h4><ul class="fin-rows">${memRows}</ul>
          ${social.on ? (s.own ? `<button type="button" class="btn sm wide" data-binv>Invite friends or circles</button>` : '') : '<p class="fin-none">Turn on sync to share bills with friends.</p>'}</section>
      </div>
      <section class="fin-card fin-bset"><button type="button" class="w-row tog" role="switch" data-bcal aria-checked="${cal}"><span class="w-t"><b>Show on calendar</b><small>Due dates show on your Calendar and Tasks, and Bukas reminds you the day before</small></span><i aria-hidden="true"></i></button>
        <div class="fin-acts">${s.own ? '<button type="button" class="btn sm" data-bedit><svg aria-hidden="true"><use href="#i-pen"/></svg>Edit bill</button>' : ''}
        <button type="button" class="btn sm danger" data-bleave>${s.own ? 'Delete bill' : 'Leave bill'}</button></div></section>`;
  }

  // Mark a due date paid (or not) for me; with the budget switch on, my payment shows in the Budget as 💡 Bills
  async function tickMine(b, k, on) {
    const s = bsum(b), id = `bl_${b.id}_${k}`;
    await bOps.tick(b.id, pk(k, s.u), on);
    if (on && setn().bb !== false && (b.cur || 'PHP') === myCur()) await putMoney({ id, kind: 'out', amt: s.pay, cat: 'Bills', note: b.name.slice(0, 80), date: ymd(T.today), bl: `${b.id}/${k}`, at: Date.now() }).catch(() => {});
    if (!on && moneyAll().some(m => m.id === id)) await delMoney(id).catch(() => {});
  }
  function payNow(b, k, el) {
    busy(el, async () => {
      try {
        const s = bsum(b), on = !isPaid(b, k, s.u);
        await tickMine(b, k, on);
        const what = s.payer && s.payer !== s.u ? `Share for ${fmt(parse(k), SHORT)} marked sent` : `${b.name} paid for ${fmt(parse(k), SHORT)}`;
        if (on) toast(`${what} ✓`, { label: 'Undo', fn: () => { const x = billById(b.id); if (x) tickMine(x, k, false).then(() => toast('Put back'), oops); } });
        else toast('Marked as not paid');
      } catch (err) { console.warn('[Bukas] bill', err); oops(); }
    });
  }

  // Create / edit a bill
  const bdlg = $('#fnBillDlg');
  let BE = null, bKind = 'bill', bCycle = 'Monthly', bMode = 'split';
  const segSet = (sel, v) => $$(sel + ' [data-v]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.v === v)));
  function syncBillForm() {
    segSet('#fnBKind', bKind); segSet('#fnBCycle', bCycle); segSet('#fnBMode', bMode);
    const mem = BE?.members || [me()];
    $('#fnBWho').hidden = !social.on;
    $('#fnBPayerW').hidden = bMode !== 'payer';
    $('#fnBPayer').innerHTML = mem.map(m => `<option value="${esc(m)}">${esc(m === me() ? 'Me' : nm(m))}</option>`).join('');
    $('#fnBPayer').value = mem.includes(BE?.payer) ? BE.payer : me();
    $('#fnBWhoH').textContent = mem.length > 1 ? '' : 'Invite friends after you save. Until then it is just you.';
    $('#fnBWhoH').hidden = mem.length > 1;
    prevBill();
  }
  function openBill(b) {
    BE = b || null;
    $('#fnBillT').textContent = b ? 'Edit bill' : 'New bill or subscription';
    $('#fnBillOk').textContent = b ? 'Save' : 'Add bill';
    $('#fnBName').value = b?.name || ''; $('#fnBAmt').value = b ? b.amt : '';
    $('#fnBStart').value = b?.start || ymd(T.today);
    $('#fnCur4').textContent = sym(b?.cur || myCur());
    $('#fnBillErr').textContent = '';
    bKind = b?.kind || 'bill'; bCycle = b?.cycle || 'Monthly'; bMode = b?.mode || 'split';
    syncBillForm();
    show(bdlg); if (!b) setTimeout(() => $('#fnBName').focus(), 60);
  }
  function readBill() {
    const name = $('#fnBName').value.trim(), amt = r2(+$('#fnBAmt').value), start = $('#fnBStart').value;
    let err = '';
    if (!name) err = 'Give the bill a name.';
    else if (!(amt > 0) || amt > 1e9) err = 'Enter an amount above 0.';
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) err = 'Pick the next due date.';
    else if (start > ymd(new Date(T.today.getFullYear() + 5, 0, 1))) err = 'Pick a due date within the next 5 years.';
    return { name, amt, start, err };
  }
  function prevBill() {
    const v = readBill(), n = Math.max(1, (BE?.members || [me()]).length), cur = BE?.cur || myCur();
    if (v.err) { $('#fnBPrev').textContent = ''; return; }
    const ds = billDates({ start: v.start, cycle: bCycle }, parse(v.start), addD(parse(v.start), 800), 3);
    $('#fnBPrev').innerHTML = `${money(v.amt, cur)} ${bCycle.toLowerCase()}, due ${ds.map(d => fmt(d, SHORT)).join(', ')}…`
      + (n > 1 ? (bMode === 'payer' ? ` One person pays it; the other ${n - 1} send <b>${money(up2(v.amt / n), cur)}</b> each.` : ` Split ${n} ways: <b>${money(up2(v.amt / n), cur)}</b> each.`) : '');
  }
  ['#fnBName', '#fnBAmt', '#fnBStart'].forEach(x => $(x).addEventListener('input', prevBill));
  $('#fnBKind').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { bKind = b.dataset.v; syncBillForm(); } });
  $('#fnBCycle').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { bCycle = b.dataset.v; syncBillForm(); } });
  $('#fnBMode').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { const p = $('#fnBPayer').value; bMode = b.dataset.v; syncBillForm(); $('#fnBPayer').value = p || me(); } });
  $('#fnBillForm').addEventListener('submit', e => {
    e.preventDefault();
    const v = readBill();
    if (v.err) { $('#fnBillErr').textContent = v.err; return; }
    const mem = BE?.members || [me()], payer = bMode === 'payer' && mem.includes($('#fnBPayer').value) ? $('#fnBPayer').value : BE?.payer && mem.includes(BE.payer) ? BE.payer : me();
    busy($('#fnBillOk'), async () => {
      try {
        if (BE) { await bOps.plan(BE.id, { name: v.name, amt: v.amt, cycle: bCycle, kind: bKind, start: v.start, mode: bMode, payer }); toast('Bill saved'); }
        else {
          const id = newId().replace(/-/g, '').slice(0, 20);
          await bOps.create({ id, name: v.name, amt: v.amt, cur: myCur(), cycle: bCycle, kind: bKind, start: v.start, mode: bMode });
          bopen = id; tab = 'bills';
          toast(`${v.name} added ${BK[bKind][0]}`);
        }
        close(bdlg); render(); api.render();
      } catch (err) { console.warn('[Bukas] bill', err); $('#fnBillErr').textContent = "Couldn't save. Check your connection."; }
    });
  });

  // Invite friends to a bill
  const bidlg = $('#fnBillInvDlg');
  let BI = null;
  function drawBillInv() {
    const b = billById(BI); if (!b) return close(bidlg);
    $('#fnBInvSub').textContent = b.name;
    const fr = [...(social.s?.friends || [])].filter(([fid, x]) => x.status === 'friends' && !(b.members || []).includes(fid)).sort((x, y) => fname(x[0]).localeCompare(fname(y[0])));
    $('#fnBInvCir').innerHTML = api.cirRow(fr.map(x => x[0]), m => (b.invited || []).includes(m));
    $('#fnBInv').innerHTML = fr.length ? fr.map(([fid]) => {
      const on = (b.invited || []).includes(fid);
      return `<li>${avS(who(fid), 'mini')}<span><b>${esc(fname(fid))}</b><small>${on ? 'Invited · waiting for them' : ''}</small></span><button type="button" class="btn sm${on ? '' : ' ok'}" data-binvf="${esc(fid)}" data-on="${on ? 0 : 1}">${on ? 'Cancel' : 'Invite'}</button></li>`;
    }).join('') : '<li class="fin-none">All your friends are in it already, or add friends first.</li>';
  }
  $('#fnBInv').addEventListener('click', e => {
    const x = e.target.closest('[data-binvf]'), b = billById(BI); if (!x || !b) return;
    busy(x, async () => {
      try { await social.inviteBill(b.id, x.dataset.binvf, x.dataset.on === '1'); toast(x.dataset.on === '1' ? `Invited ${fname(x.dataset.binvf)}` : 'Invite taken back'); }
      catch (err) { console.warn('[Bukas] bill invite', err); oops(); }
    });
  });

  // Circles: invite (or take back) a whole circle at once, to a fund or a bill
  async function cirInvite(btn, pool, invited, send) {
    const inv = new Set(invited), ms = api.cirPool(btn.dataset.icir, pool), off = ms.every(m => inv.has(m)), todo = ms.filter(m => inv.has(m) === off);
    busy(btn, async () => {
      try { for (const m of todo) await send(m, !off); toast(off ? `Invites to ${api.cirName(btn.dataset.icir)} taken back` : `Invited ${todo.length} from ${api.cirName(btn.dataset.icir)}`); }
      catch (err) { console.warn('[Bukas] circle invite', err); oops(); }
    });
  }
  const notIn = x => [...(social.s?.friends || [])].filter(([fid, y]) => y.status === 'friends' && !(x.members || []).includes(fid) && !(x.banned || []).includes(fid)).map(y => y[0]);
  $('#fnInvCir').addEventListener('click', e => { const b = e.target.closest('[data-icir]'), f = fundById(ME); if (b && f) cirInvite(b, notIn(f), f.invited || [], (m, on) => social.inviteFund(f.id, m, on)); });
  $('#fnBInvCir').addEventListener('click', e => { const b = e.target.closest('[data-icir]'), x = billById(BI); if (b && x) cirInvite(b, notIn(x), x.invited || [], (m, on) => social.inviteBill(x.id, m, on)); });
  document.addEventListener('bukas:circles', () => { if ($('#fnMemDlg').open) drawMembers(); if (bidlg.open) drawBillInv(); });

  // Bill clicks (from the page's click handler); true when handled
  async function billClick(b, d) {
    const x = bopen && billById(bopen);
    if (d.bill) { bopen = d.bill; render(); scrollTo(0, 0); }
    else if ('bback' in d) { bopen = null; render(); }
    else if ('bnew' in d) openBill(null);
    else if (d.bpay) { const y = billById(d.bpay); if (y) payNow(y, d.d, b); }
    else if (d.bjoin) busy(b, async () => { try { const y = binvites().find(z => z.id === d.bjoin); await social.joinBill(d.bjoin); bopen = d.bjoin; render(); toast(`You joined ${y?.name || 'the bill'} 🎉`); } catch (err) { console.warn('[Bukas] bill join', err); oops(); } });
    else if (d.bdecl) { if (await ask('Decline this bill? They can add you again later.', { ok: 'Decline' })) social.declineBill(d.bdecl).catch(oops); }
    else if (!x) return false;
    else if (d.btick) payNow(x, d.btick, b);
    else if (d.brecv) busy(b, async () => {
      try { const on = !isPaid(x, d.d, d.brecv); await bOps.tick(x.id, pk(d.d, d.brecv), on); toast(on ? `${nm(d.brecv)}'s share for ${fmt(parse(d.d), SHORT)} received ✓` : `${nm(d.brecv)}'s share marked not received`); }
      catch (err) { console.warn('[Bukas] bill', err); oops(); }
    });
    else if ('bcal' in d) { const h = hiddenCal(); if (h.has(x.id)) h.delete(x.id); else h.add(x.id); putSet({ bhide: [...h] }); render(); api.render(); toast(h.has(x.id) ? 'Hidden from your calendar' : 'Due dates show on your calendar'); }
    else if ('binv' in d) { BI = x.id; drawBillInv(); show(bidlg); }
    else if (d.bkick) { if (await ask(`Remove ${nm(d.bkick)} from ${x.name}? The amount then splits between the others.`, { ok: 'Remove' })) social.kickBill(x.id, d.bkick).then(() => toast(`${nm(d.bkick)} was removed`), oops); }
    else if ('bedit' in d) openBill(x);
    else if ('bleave' in d) {
      const s = bsum(x);
      if (s.own) {
        if (!(await ask(s.grp ? `Delete “${x.name}” for everyone in it?` : `Delete “${x.name}”?`, { ok: 'Delete', title: 'Delete bill' }))) return true;
        try { await bOps.del(x.id); toast(`${x.name} deleted. Its budget entries stay.`); bopen = null; render(); api.render(); } catch (err) { console.warn('[Bukas] bill', err); oops(); }
      } else {
        if (s.payer === s.u) { toast(`You pay this bill. Ask ${nm(x.owner)} to pick another payer first.`); return true; }
        if (!(await ask(`Leave “${x.name}”? It then splits between the others.`, { ok: 'Leave' }))) return true;
        try { await social.leaveBill(x.id); toast(`You left ${x.name}`); bopen = null; render(); } catch (err) { console.warn('[Bukas] bill', err); oops(); }
      }
    }
    else return false;
    return true;
  }

  // Calendar items: each due date of the bills I show on my calendar
  function billDues() {
    const h = hiddenCal();
    return billsAll().filter(b => !h.has(b.id)).flatMap(b => {
      const s = bsum(b);
      return billDates(b, addD(T.today, -62), addD(T.today, 400), 120).map(d => {
        const k = ymd(d), done = isPaid(b, d, s.u);
        return pt(b, `bill-${b.id}-${k}`, `${s.kind[0]} ${b.name}`, k, s.kind[1] + ' due', s.kind[2], `${money(s.pay, b.cur)}${done ? ' · paid ✓' : ''}`, 'Bill');
      });
    });
  }
  function billCard(o) {
    const b = billById(o.fd); if (!b) return '';
    const s = bsum(b), k = o.t.due, done = isPaid(b, k, s.u);
    return `<article class="dcard cls"><h3>${esc(o.t.name)}</h3><p>${s.kind[1]} due ${fmt(parse(k), LONG)} · ${money(s.pay, b.cur)}${s.grp ? (s.payer && s.payer !== s.u ? ` to ${esc(payerName(b))}` : ' (your share)') : ''}</p>`
      + `<p class="ev-note">${done ? '✓ Paid' : parse(k) < T.today ? '⚠️ Not paid yet' : 'Not paid yet'} · from Finance</p><button class="btn sm" data-finopen="b:${esc(b.id)}">Open bill</button></article>`;
  }
  function billRemind(sent) {
    for (const b of billsAll()) {
      if (hiddenCal().has(b.id)) continue;
      const s = bsum(b); if (!s.next) continue;
      const n = diff(s.next, T.today), k = `b:${b.id}:${ymd(s.next)}:${n}`;
      if ((n === 0 || n === 1) && !sent.has(k)) {
        sent.add(k);
        const t = `${money(s.pay, b.cur)} due ${n ? 'tomorrow' : 'today'}`;
        localNote(`${s.kind[0]} ${t}`, b.name, 'bill-' + b.id, './?open=finance&id=' + encodeURIComponent('b:' + b.id)).then(ok => ok || toast(`${s.kind[0]} ${b.name}: ${t}`));
      }
    }
  }


  // ---------- Page clicks ----------
  view.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset, f = open && fundById(open);
    if (await billClick(b, d)) return;
    if (d.ftab) { tab = d.ftab; bopen = null; try { localStorage.setItem('doo.fin.tab', tab); } catch {} render(); scrollTo(0, 0); }
    else if ('fset' in d) openSet();
    else if (d.fund) { open = d.fund; render(); scrollTo(0, 0); }
    else if ('fback' in d) { open = null; render(); }
    else if ('fnew' in d) openFund(null);
    else if ('fcode' in d) { $('#fnCode').value = ''; $('#fnJoinErr').textContent = ''; show(jdlg); setTimeout(() => $('#fnCode').focus(), 60); }
    else if (d.fjoin) busy(b, async () => { try { const x = invites().find(y => y.id === d.fjoin); await social.joinFund(d.fjoin); open = d.fjoin; render(); toast(`You joined ${x?.name || 'the fund'} 🎉`); } catch (err) { console.warn('[Bukas] join', err); oops(); } });
    else if (d.fdecl) { if (await ask('Decline this invite? They can invite you again later.', { ok: 'Decline' })) social.declineFund(d.fdecl).catch(oops); }
    else if (d.fcopy) copy(d.fcopy);
    else if ('fadd' in d && f) openAdd(f);
    else if ('fhist' in d && f) { HF = f.id; drawHist(); show(hdlg); }
    else if ('fmem' in d && f) { ME = f.id; drawMembers(); show(mdlg); }
    else if ('fedit' in d && f) openFund(f);
    else if ('fleave' in d && f) {
      const own = f.roles?.[me()] === 'Owner', alone = (f.members || []).length <= 1;
      if (own && !alone && !(await ask(`Delete “${f.name}” for everyone in it? All its contributions go too. To leave instead, make someone else the Owner in Members.`, { ok: 'Delete', title: 'Delete fund' }))) return;
      if (own && alone && !(await ask(`Delete “${f.name}” and all its contributions?`, { ok: 'Delete' }))) return;
      if (!own && !(await ask(`Leave “${f.name}”? What you put in stays in the group total.`, { ok: 'Leave' }))) return;
      try {
        if (own) { await social.deleteFund(f); const linked = moneyAll().filter(m => (m.fc || '').startsWith(f.id + '/')); if (linked.length) toast(`${f.name} deleted. Its budget entries stay.`); else toast(`${f.name} deleted`); }
        else { await social.leaveFund(f.id); toast(`You left ${f.name}`); }
        open = null; render();
      } catch (err) { console.warn('[Bukas] fund', err); oops(); }
    }
    else if (d.bm !== undefined) { bm = d.bm === '0' ? 0 : Math.min(12, bm + +d.bm); render(); }
    else if (d.entnew) openEnt(null, d.entnew);
    else if (d.ent) { const x = moneyAll().find(y => y.id === d.ent); if (x) openEnt(x); }
    else if ('lim' in d) openLim();
  });

  // ---------- Calendar, reminders, widget ----------
  const pt = (f, id, name, due, ev, col, note, type = 'Fund') => ({ src: 'fin', fd: f.id, t: {
    id, name, type, due, repeat: 'never', markable: false, event: 'custom', eventName: ev, eventColor: col, priority: 'none', notes: note || '', subs: [], links: [], files: [] } });
  // Payment days (while I still owe) and the goal date of each fund
  function dues() {
    return billDues().concat(funds().flatMap(f => {
      const s = sum(f), out = [];
      if (s.owe > 0) s.upc.slice(0, 120).forEach((d, i) => out.push(pt(f, `fin-${f.id}-${i}`, `🐷 ${f.name}`, ymd(d), 'Fund payment', '#3EA866', `${money(s.per, f.cur)} due`)));
      if (s.days >= 0) out.push(pt(f, `fin-${f.id}-goal`, `🎯 ${f.name}`, f.target, 'Fund goal', '#E0A43B', s.owe > 0 ? `${money(s.owe, f.cur)} left of your share` : 'Your share is fully paid'));
      return out;
    }));
  }
  function dcard(o) {
    if (o.t.id.startsWith('bill-')) return billCard(o);
    const f = fundById(o.fd); if (!f) return '';
    const s = sum(f), goal = o.t.id.endsWith('-goal');
    return `<article class="dcard cls"><h3>${esc(o.t.name)}</h3><p>${goal ? `Goal date · ${s.pct}% of ${money(f.quota, f.cur)} saved` : `Payment day · ${money(s.per, f.cur)} is your share this time`}</p>`
      + `<p class="ev-note">${goal ? esc(o.t.notes) : `${s.pct}% of the goal saved`} · from Finance</p><button class="btn sm" data-finopen="${esc(f.id)}">Open fund</button></article>`;
  }
  const RKEY = 'doo.finrem';
  function remind() {
    if (!S.user) return;
    let sent; try { sent = new Set(JSON.parse(localStorage.getItem(RKEY)) || []); } catch { sent = new Set(); }
    const n0 = sent.size;
    billRemind(sent);
    for (const f of funds()) {
      const s = sum(f), url = './?open=finance&id=' + encodeURIComponent(f.id);
      if (s.owe > 0 && s.next) {
        const n = diff(s.next, T.today), k = `p:${f.id}:${ymd(s.next)}:${n}`;
        if ((n === 0 || n === 1) && !sent.has(k)) {
          sent.add(k);
          const t = `${money(s.per, f.cur)} due ${n ? 'tomorrow' : 'today'}`;
          localNote(`🐷 ${t}`, f.name, 'fin-' + f.id, url).then(ok => ok || toast(`🐷 ${t} for ${f.name}`));
        }
      }
      const k2 = `g:${f.id}:${f.target}`;
      if (s.days >= 0 && s.days <= 7 && !sent.has(k2)) {
        sent.add(k2);
        const t = `${f.name}: goal date ${s.days === 0 ? 'is today' : s.days === 1 ? 'is tomorrow' : `in ${s.days} days`} 🎯`;
        localNote(t, s.owe > 0 ? `You still have ${money(s.owe, f.cur)} to save.` : 'Your share is fully paid ✓', 'fing-' + f.id, url).then(ok => ok || toast(t));
      }
    }
    if (sent.size !== n0) try { localStorage.setItem(RKEY, JSON.stringify([...sent].slice(-200))); } catch {}
  }
  function widget() {
    const el = $('#finW'); if (!el) return;
    const cur = myCur(), t = totals(moneyAll().filter(x => (x.date || '').slice(0, 7) === ymd(T.today).slice(0, 7)));
    const fs = funds().slice(0, 4);
    const rows = fs.map(f => { const s = sum(f); return `<button type="button" class="plain fin-wr" data-wfund="${esc(f.id)}">${ring(s.pct, 34, `${s.pct}% saved`)}<span><b>${esc(f.name)}</b><small>${esc(status(f, s))}</small></span></button>`; }).join('');
    const p = t.inn > 0 ? Math.min(100, t.out / t.inn * 100) : t.out > 0 ? 100 : 0;
    el.innerHTML = (social.on ? rows || '<p class="hint left">No funds yet. Start one in Finance.</p>' : '')
      + `<button type="button" class="plain fin-wb" data-wbud><span><b>${t.left < 0 ? 'Overspent' : 'Left this month'}</b><b>${money(t.left, cur)}</b></span>`
      + `<span class="fin-bar${t.left < 0 ? ' over' : p >= 80 ? ' warn' : ''}" aria-hidden="true"><i style="width:${p.toFixed(1)}%"></i></span><small>${t.inn || t.out ? `${money(t.out, cur)} spent of ${money(t.inn, cur)} in` : 'Nothing logged this month yet'}</small></button>`;
  }
  $('#finW')?.addEventListener('click', e => {
    const b = e.target.closest('[data-wfund],[data-wbud]'); if (!b) return;
    api.sb?.close?.();
    if (b.dataset.wfund) { tab = 'funds'; open = b.dataset.wfund; } else { tab = 'budget'; bm = 0; }
    api.setSec('finance');
  });

  return {
    render, dues, dcard, remind, widget,
    badge: () => invites().length + binvites().length,
    // funds and bills you and this friend are both in (Friend card)
    together: fid => [
      ...funds().filter(f => (f.members || []).includes(fid)).map(f => ({ ic: '🐷', t: f.name, sub: `Fund · ${money(f.quota, f.cur)} goal`, go: () => { api.setSec('finance'); tab = 'funds'; open = f.id; render(); } })),
      ...billsAll().filter(b => (b.members || []).includes(fid)).map(b => ({ ic: (BK[b.kind] || BK.bill)[0], t: b.name, sub: `${(BK[b.kind] || BK.bill)[1]} · ${money(b.amt, b.cur)} ${String(b.cycle || '').toLowerCase()}`, go: () => { api.setSec('finance'); tab = 'bills'; bopen = b.id; render(); } })),
    ],
    // my budget entries, for pages that log into it (Plans: a plan's cost)
    money: { all: moneyAll, put: putMoney, del: delMoney, cur: myCur },
    localBills: { all: localBills, save: saveLocal }, // device-only bills, for backups
    reset() { open = null; bopen = null; },
    // a fund id, or 'b:' + a bill id
    // Search: funds and bills by name (and a bill's kind, "subscription")
    find(w, all) {
      const out = [];
      for (const f of funds()) if (all(w, f.name, 'fund')) out.push({ key: 'fn:' + f.id, ic: '🐷', t: f.name, sub: `Fund · ${money(f.quota, f.cur)}${f.target ? ' by ' + fmt(parse(f.target), SHORT) : ''}`,
        go: () => { api.setSec('finance'); tab = 'funds'; open = f.id; render(); } });
      for (const b of billsAll()) { const k = BK[b.kind] || BK.bill; if (all(w, b.name, k[1], 'bill')) out.push({ key: 'bl:' + b.id, ic: k[0], t: b.name, sub: `${k[1]} · ${money(b.amt, b.cur)} ${String(b.cycle || '').toLowerCase()}`.trim(),
        go: () => { api.setSec('finance'); tab = 'bills'; bopen = b.id; render(); } }); }
      return out;
    },
    openId(id) { if (String(id || '').startsWith('b:')) { tab = 'bills'; bopen = id.slice(2) || null; } else { tab = 'funds'; open = id || null; } render(); },
  };
}
