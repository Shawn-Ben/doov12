// Who owes whom on a trip (trips.js draws it). Nothing here touches the page. Everything is counted in cents, so nothing gets lost in rounding.
//   plans: cost, payer (who paid; '' = nobody yet), split [uids] (who it's for; empty = everyone on the trip),
//          all (true: everyone; split is who was on the trip then, so someone who leaves keeps their part and someone who joins gets one)
//   paid: [{ id, f (from), t (to), a (amount), at }], money already given back
const cents = n => Math.round((+n || 0) * 100);
// Who shares a cost, and how much each (in cents). A leftover cent goes to the first ones, so it always adds up
export function shares(p, members) {
  const some = Array.isArray(p.split) ? p.split : [], list = [...new Set(p.all ? [...some, ...members] : some.length ? some : members)].sort(), c = cents(p.cost), n = list.length;
  return new Map(list.map((u, i) => [u, Math.floor(c / n) + (i < c % n ? 1 : 0)]));
}
// → { people: Map(uid → { paid, share, net }) in cents (net above 0: gets money back), open: costs nobody has paid for yet }
export function balances(plans, members, paid = []) {
  const people = new Map(members.map(u => [u, { paid: 0, share: 0, net: 0 }])), open = [];
  const of = u => { if (!people.has(u)) people.set(u, { paid: 0, share: 0, net: 0 }); return people.get(u); };
  for (const p of plans) {
    if (!(+p.cost > 0)) continue;
    if (!p.payer) { open.push(p); continue; }
    const c = cents(p.cost), x = of(p.payer); x.paid += c; x.net += c;
    for (const [u, s] of shares(p, members)) { const y = of(u); y.share += s; y.net -= s; }
  }
  for (const s of Array.isArray(paid) ? paid : []) { const c = cents(s.a); if (!(c > 0) || !s.f || !s.t || s.f === s.t) continue; of(s.f).net += c; of(s.t).net -= c; }
  return { people, open };
}
// The fewest payments that clear everything: [{ f, t, a (amount) }].
// People whose amounts cancel out are settled among themselves, and each such group needs one payment fewer than its people.
const EXACT = 12; // above this many people with money to settle, biggest-first is used instead: still never more than one payment each
export function settle(people) {
  const l = [...people].map(([u, x]) => [u, x.net]).filter(([, n]) => n).sort((a, b) => a[0].localeCompare(b[0]));
  const out = []; for (const g of l.length <= EXACT ? groups(l) : [l]) out.push(...pay(g));
  return out.sort((a, b) => b.a - a.a || a.f.localeCompare(b.f));
}
// Split into as many groups that add up to zero as possible
function groups(l) {
  const n = l.length, full = (1 << n) - 1; if (!n) return [];
  const sum = new Array(full + 1).fill(0), best = new Int8Array(full + 1), from = new Int8Array(full + 1);
  for (let m = 1; m <= full; m++) {
    const low = Math.log2(m & -m); sum[m] = sum[m & (m - 1)] + l[low][1];
    let b = -1; for (let i = 0; i < n; i++) if (m & 1 << i && best[m ^ 1 << i] > b) { b = best[m ^ 1 << i]; from[m] = i; }
    best[m] = b + (sum[m] === 0 ? 1 : 0);
  }
  const out = []; let g = [];
  for (let m = full; m; m ^= 1 << from[m]) { if (sum[m] === 0 && g.length) { out.push(g); g = []; } g.push(l[from[m]]); }
  out.push(g); return out;
}
function pay(g) {
  const owe = g.filter(x => x[1] < 0).map(([u, n]) => [u, -n]), get = g.filter(x => x[1] > 0).map(x => [...x]), out = [], top = (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]);
  while (owe.length && get.length) {
    owe.sort(top); get.sort(top); const a = Math.min(owe[0][1], get[0][1]);
    out.push({ f: owe[0][0], t: get[0][0], a: a / 100 }); owe[0][1] -= a; get[0][1] -= a;
    if (!owe[0][1]) owe.shift(); if (!get[0][1]) get.shift();
  }
  return out;
}
