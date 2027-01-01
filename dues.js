// Money rules shared by the Finance page (finance.js) and the morning summary (api/_cron.js), so both always agree.
// Nothing here touches the page, and "today" is always passed in: the server's day isn't the user's day.
import { ymd, parse, addD, addM, diff } from './util.js';

const YMD = /^\d{4}-\d{2}-\d{2}$/;
export const r2 = n => Math.round(n * 100) / 100;
export const up2 = n => Math.ceil(n * 100 - 1e-6) / 100;
const NF = new Map();
export function money(n, cur) {
  const c = cur || 'PHP', frac = Math.abs(n % 1) > 1e-9, k = c + frac;
  if (!NF.has(k)) { try { NF.set(k, new Intl.NumberFormat('en-US', { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol', minimumFractionDigits: frac ? 2 : 0, maximumFractionDigits: 2 })); } catch { NF.set(k, new Intl.NumberFormat('en-US', { minimumFractionDigits: frac ? 2 : 0, maximumFractionDigits: 2 })); } }
  return NF.get(k).format(n).replace('-', '−');
}

// ---------- Funds ----------
// Contribution schedule (TaraG): every date from the first contribution up to, not including, the goal date.
// Monthly keeps the day of the month, clamped for short months (Jan 31 → Feb 28).
export function payDates(f) {
  if (!YMD.test(f.start || '') || !YMD.test(f.target || '')) return [];
  const s = parse(f.start), e = parse(f.target), out = [];
  for (let k = 0; k < 600; k++) { const d = f.freq === 'Monthly' ? addM(s, k) : addD(s, 7 * k); if (d >= e) break; out.push(d); }
  return out;
}
// What's left of one member's share, given what they've put in so far.
// all: every payment day from today on · upc: the ones not covered yet (money put in on or before a payment day counts for it)
// per: what the next one asks for · then: each one after that. Behind schedule, what's missing spreads over the days left.
export function fundOwe(f, mine, today) {
  const share = up2(f.quota / Math.max(1, (f.members || []).length)), dates = payDates(f), all = dates.filter(d => d >= today);
  const owe = Math.max(0, r2(share - mine)), each = dates.length ? share / dates.length : 0, extra = mine - each * (dates.length - all.length); // extra: put in beyond the days gone by
  const done = owe > 0 && each > 0 && extra > 0 ? Math.max(0, Math.min(all.length - 1, Math.floor((extra + .01) / each))) : 0;
  const upc = all.slice(done), n = upc.length, per = n < 2 || !owe ? owe : extra > .01 ? Math.min(owe, up2(each - Math.max(0, extra - done * each))) : up2(owe / n);
  return { share, dates, all, upc, next: upc[0] || null, owe, per, then: n > 1 ? up2(Math.max(0, owe - per) / (n - 1)) : 0 };
}

// ---------- Bills & subscriptions ----------
export const CYC = { Weekly: [0, 7], Monthly: [1, 0], Quarterly: [3, 0], Yearly: [12, 0] };
export const BK = { bill: ['🧾', 'Bill', '#E06A5A'], sub: ['🔁', 'Subscription', '#8E6CEF'] };
// Due dates between a and z (Dates). Monthly kinds keep the start's day of the month (clamped in short months).
export function billDates(b, a, z, max = 400) {
  if (!YMD.test(b.start || '') || !CYC[b.cycle]) return [];
  const s = parse(b.start), [m, d] = CYC[b.cycle], out = [];
  let k = 0;
  if (a > s) k = d ? Math.floor(diff(a, s) / d) : Math.max(0, Math.floor(((a.getFullYear() - s.getFullYear()) * 12 + a.getMonth() - s.getMonth()) / m) - 1);
  for (let i = 0; i < 3000 && out.length < max; i++, k++) { const x = d ? addD(s, d * k) : addM(s, m * k); if (x > z) break; if (x >= a) out.push(x); }
  return out;
}
export const pk = (d, uid) => `${typeof d === 'string' ? d : ymd(d)}_${uid}`;
export const isPaid = (b, d, uid) => !!b.paid?.[pk(d, uid)];
// What one member pays each time
export function billShare(b, uid) {
  const n = Math.max(1, (b.members || [uid]).length), grp = n > 1, payer = b.mode === 'payer' && grp ? b.payer : '', share = up2(b.amt / n);
  return { n, grp, payer, share, pay: !grp ? b.amt : payer === uid ? b.amt : share };
}

// ---------- Morning summary ----------
// Bills and fund payments of mine due today or tomorrow, and goal dates a week, a day and zero days away: [{ n (days away), text }]
// hide: bills the user keeps off their calendar (they aren't reminded about those). put: { fund id: what I've put in }
export function moneySoon({ bills = [], funds = [], hide = [], put = {} }, uid, today) {
  const out = [], when = n => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);
  for (const b of bills) {
    if (hide.includes(b.id)) continue;
    const d = billDates(b, today, addD(today, 1)).find(x => !isPaid(b, x, uid)); if (!d) continue;
    const n = diff(d, today); out.push({ n, text: `${(BK[b.kind] || BK.bill)[0]} ${b.name} ${money(billShare(b, uid).pay, b.cur)} ${when(n)}` });
  }
  for (const f of funds) {
    const s = fundOwe(f, put[f.id] || 0, today), n = s.next ? diff(s.next, today) : 9;
    if (s.owe > 0 && n <= 1) out.push({ n, text: `🐷 ${f.name} ${money(s.per, f.cur)} ${when(n)}` });
    const g = YMD.test(f.target || '') ? diff(parse(f.target), today) : -1;
    if (g === 0 || g === 1 || g === 7) out.push({ n: g, text: `🎯 ${f.name} goal date ${when(g)}${s.owe > 0 ? `, ${money(s.owe, f.cur)} left` : ''}` });
  }
  return out.sort((a, b) => a.n - b.n);
}
