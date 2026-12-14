// Friends data layer (Firebase only)
//   users/{uid}/friends/{fid}   status, since, share, shareCats
//   users/{uid}/notes/{fid}     rel, relCustom, show, showCats, pin, pinAt, mute, nick, nickShare (private)
//   users/{uid}/friends/{fid}.nick   the nickname again, only when nickShare is on (the friend can read this doc)
//   users/{uid}/nudges/{id}     from, text, at
//   users/{uid}/activity/{id}   kind, name, cat, at, reacts{uid: emoji}  (newest-first ids)
//   users/{uid}/blocked/{bid}   at
//   users/{uid}/push/{id}       sub, tz, at
//   users/{uid}/files/{fid}     name, type, size, data, cat
//   shared/{id}                 members[], by, mdone{uid: done state}, ...task
//   shared/{id}/comments/{cid}  from, text, at
//   shared/{id}/files/{fid}     name, type, size, data
//   sessions/{id}               by, members[], joined{uid: bool}, min, endAt, at, name
//   reports/{id}                from, about, reason, text, at
//   counters/{id}               owner, friend, members[] (owner only, or both = shared), kind, since, label, emoji, style,
//                               monthsary, memories[], theme, photo, avatars, effect, fxEmoji, updated, by
//   folders/{id}                owner, members[] (owner only, or shared with friends), name, theme, at, updated
//   love/{pairId}               members[2], by, ok{uid: true}, at   (pairId = the two uids sorted, joined by _)
//   love/{pairId}/items/{id}    kind, title, date, note, rating, status, url, photo, by, at
//   funds/{id}                  name, quota, cur, freq, start, target, code, members[], roles{uid: role}, invited[], banned[], rt, jc, at, updated
//   funds/{id}/contribs/{cid}   uid (whose), by (who logged it), amt, date, note, at
//   fundCodes/{code}            fund, name   (look up a group code to join)
//   users/{uid}/money/{id}      kind (in|out), amt, cat, note, date, fc (fundId/cid when it came from a fund), bl (billId/date for a paid bill)
//   bills/{id}                  name, amt, cur, cycle, kind (bill|sub), start, mode (split|payer), payer, owner, members[], invited[],
//                               paid{'YYYY-MM-DD_uid': true}, pk (the key a tick changed), rt, at, updated
//   trips/{id}                  name, dest, start, end, arrive, notes, pack[{id, t, done}], cur, owner, members[], invited[], rt, at, updated
//   trips/{id}/plans/{pid}      day, time, dur, name, kind, place, to, url, cost, booked, note, by, at, updated
import { cleanProfile } from './auth.js';
import { descId } from './util.js';

const subs = new Set(), L = new Map();
let F, db, me, st = null, queued = false;
const watched = new Set(); // friends whose tasks are loaded for calendar compare
const blank = () => ({
  friends: new Map(), notes: new Map(), profiles: new Map(), inbound: new Map(), ftasks: new Map(), shared: [], nudges: [], me: null,
  acts: new Map(), sessions: [], blocked: new Set(), counters: [], ctrReady: false, folders: [], love: [],
  funds: [], finv: [], fcon: new Map(), fundsReady: false, money: [], moneyReady: false, bills: [], binv: [], billsReady: false,
  trips: [], tinv: [], tplans: new Map(), tripsReady: false,
});
const emit = () => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; subs.forEach(f => f(st)); }); };
const ref = (...p) => F.doc(db, ...p);
const col = (...p) => F.collection(db, ...p);
const warn = e => console.warn('[Doo] friends', e);
const listen = (key, target, next) => {
  if (L.has(key)) return;
  L.set(key, F.onSnapshot(target, next, e => { warn(e); drop(key); onDrop(key); }));
};
const drop = key => { L.get(key)?.(); L.delete(key); };
const onDrop = key => {
  const fid = key.split(':')[1];
  if (key.startsWith('t:')) { st?.ftasks.delete(fid); emit(); }
  if (key.startsWith('a:') && fid !== me) { st?.acts.delete(fid); emit(); }
  if (key.startsWith('fc:')) { st?.fcon.delete(fid); emit(); }
  if (key.startsWith('tp:')) { st?.tplans.delete(fid); emit(); }
};
const cats = c => (Array.isArray(c) ? c : ['*']);
// friends see the display name (or the nickname you gave them); .user keeps the username, .real the name they chose
const RAW = new Map();
const shown = p => { RAW.set(p.uid, p); const real = p.nick || p.name, nk = st?.notes.get(p.uid)?.nick; return { ...p, user: p.name, real, name: nk || real, nicked: !!nk }; };
const reshow = () => { for (const [uid, p] of RAW) if (st?.profiles.has(uid)) st.profiles.set(uid, shown(p)); };
const prof = uid => listen('p:' + uid, ref('profiles', uid), s => { st.profiles.set(uid, shown(cleanProfile(s.exists() ? { uid, ...s.data() } : { uid, name: 'Unknown' }))); emit(); });
const byCat = (c, q) => (c.includes('*') ? q : F.query(q, F.where('cat', 'in', c.slice(0, 30))));

// Keep listeners in step with friends, sharing, Set-task and session members
function sync() {
  if (!st) return;
  const keep = new Set(['f', 'n', 's', 'me', 'z', 'ss', 'b', 'ct', 'fd', 'lv', 'fn', 'fi', 'my', 'bl', 'bi', 'tr', 'ti', 'a:' + me]);
  const people = new Set();
  st.shared.forEach(t => (t.members || []).forEach(m => people.add(m)));
  st.sessions.forEach(x => (x.members || []).forEach(m => people.add(m)));
  st.counters.forEach(x => [x.owner, x.friend].forEach(m => m && people.add(m)));
  st.folders.forEach(x => (x.members || []).forEach(m => people.add(m)));
  st.love.forEach(x => (x.members || []).forEach(m => people.add(m)));
  [...st.funds, ...st.finv].forEach(x => [...(x.members || []), ...Object.keys(x.roles || {})].forEach(m => people.add(m)));
  [...st.bills, ...st.binv].forEach(x => (x.members || []).forEach(m => people.add(m)));
  st.fcon.forEach(list => list.forEach(c => people.add(c.uid)));
  [...st.trips, ...st.tinv].forEach(x => [...(x.members || []), x.owner].forEach(m => m && people.add(m)));
  // Plans of every trip I'm in (they show on the Plans page and the calendar)
  for (const t of st.trips) {
    const key = 'tp:' + t.id; keep.add(key);
    listen(key, F.query(col('trips', t.id, 'plans'), F.limit(500)), s => { st.tplans.set(t.id, s.docs.map(d => ({ ...d.data(), id: d.id }))); emit(); });
  }
  // Contributions of every fund I'm in (they make the totals)
  for (const f of st.funds) {
    const key = 'fc:' + f.id; keep.add(key);
    listen(key, F.query(col('funds', f.id, 'contribs'), F.limit(1000)), s => { st.fcon.set(f.id, s.docs.map(d => ({ ...d.data(), id: d.id })).sort((a, b) => b.at - a.at)); sync(); });
  }
  people.forEach(m => { if (m !== me) { keep.add('p:' + m); prof(m); } });
  for (const [fid, f] of st.friends) {
    keep.add('p:' + fid); prof(fid);
    if (f.status !== 'friends') continue;
    keep.add('i:' + fid);
    listen('i:' + fid, ref('users', fid, 'friends', me), s => { st.inbound.set(fid, s.exists() ? s.data() : {}); sync(); emit(); });
    const inb = st.inbound.get(fid), note = st.notes.get(fid) || {};
    const c = inb?.share ? cats(inb.shareCats) : [];
    if (!c.length) continue;
    if (note.show || watched.has(fid)) {
      const key = `t:${fid}:${c.join('|')}`; keep.add(key);
      listen(key, byCat(c, col('users', fid, 'tasks')), s => { st.ftasks.set(fid, s.docs.map(d => d.data())); emit(); });
    }
    if (note.show) {
      const key = `a:${fid}:${c.join('|')}`; keep.add(key);
      listen(key, F.query(byCat(c, col('users', fid, 'activity')), F.limit(15)), s => { st.acts.set(fid, s.docs.map(d => ({ id: d.id, owner: fid, ...d.data() }))); emit(); });
    }
  }
  for (const k of [...L.keys()]) if (!keep.has(k)) { drop(k); onDrop(k); }
  emit();
}

export const social = {
  get on() { return !!st; },
  get s() { return st; },
  get me() { return me; },
  get fs() { return F; },
  start(user, cloud) {
    social.stop(true);
    if (!cloud) return emit();
    ({ fs: F, db } = cloud); me = user.uid; st = blank();
    listen('f', col('users', me, 'friends'), s => { st.friends = new Map(s.docs.map(d => [d.id, d.data()])); sync(); });
    listen('n', col('users', me, 'notes'), s => { st.notes = new Map(s.docs.map(d => [d.id, d.data()])); reshow(); sync(); });
    listen('s', F.query(col('shared'), F.where('members', 'array-contains', me)), s => { st.shared = s.docs.map(d => d.data()); sync(); });
    listen('ss', F.query(col('sessions'), F.where('members', 'array-contains', me)), s => { st.sessions = s.docs.map(d => ({ id: d.id, ...d.data() })); sync(); });
    listen('me', ref('profiles', me), s => { if (s.exists()) { st.me = cleanProfile({ uid: me, ...s.data() }); emit(); } });
    listen('z', col('users', me, 'nudges'), s => { st.nudges = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.at - b.at); emit(); });
    listen('b', col('users', me, 'blocked'), s => { st.blocked = new Set(s.docs.map(d => d.id)); emit(); });
    listen('ct', F.query(col('counters'), F.where('members', 'array-contains', me)), s => { st.counters = s.docs.map(d => ({ ...d.data(), id: d.id })); st.ctrReady = true; sync(); });
    listen('fd', F.query(col('folders'), F.where('members', 'array-contains', me)), s => { st.folders = s.docs.map(d => ({ ...d.data(), id: d.id })); sync(); });
    listen('lv', F.query(col('love'), F.where('members', 'array-contains', me)), s => { st.love = s.docs.map(d => ({ ...d.data(), id: d.id })); sync(); });
    listen('a:' + me, F.query(col('users', me, 'activity'), F.limit(15)), s => { st.acts.set(me, s.docs.map(d => ({ id: d.id, owner: me, ...d.data() }))); emit(); });
    listen('fn', F.query(col('funds'), F.where('members', 'array-contains', me)), s => { st.funds = s.docs.map(d => ({ ...d.data(), id: d.id })); st.fundsReady = true; sync(); });
    listen('fi', F.query(col('funds'), F.where('invited', 'array-contains', me)), s => { st.finv = s.docs.map(d => ({ ...d.data(), id: d.id })); sync(); });
    listen('bl', F.query(col('bills'), F.where('members', 'array-contains', me)), s => { st.bills = s.docs.map(d => ({ ...d.data(), id: d.id })); st.billsReady = true; sync(); });
    listen('bi', F.query(col('bills'), F.where('invited', 'array-contains', me)), s => { st.binv = s.docs.map(d => ({ ...d.data(), id: d.id })); sync(); });
    listen('tr', F.query(col('trips'), F.where('members', 'array-contains', me)), s => { st.trips = s.docs.map(d => ({ ...d.data(), id: d.id })); st.tripsReady = true; sync(); });
    listen('ti', F.query(col('trips'), F.where('invited', 'array-contains', me)), s => { st.tinv = s.docs.map(d => ({ ...d.data(), id: d.id })); sync(); });
    listen('my', col('users', me, 'money'), s => { st.money = s.docs.map(d => ({ ...d.data(), id: d.id })); st.moneyReady = true; emit(); });
  },
  stop(silent) { L.forEach(u => u()); L.clear(); st = null; watched.clear(); if (!silent) emit(); },
  subscribe(f) { subs.add(f); return () => subs.delete(f); },
  // Load a friend's shared tasks without showing them in Tasks (calendar compare)
  watch(fid, on) { on ? watched.add(fid) : watched.delete(fid); sync(); },

  // Friends
  async request(fid) {
    if (st.friends.get(fid)?.status === 'incoming') return social.accept(fid);
    const b = F.writeBatch(db), since = Date.now();
    b.set(ref('users', me, 'friends', fid), { status: 'outgoing', since, share: false, shareCats: ['*'] });
    b.set(ref('users', fid, 'friends', me), { status: 'incoming', since });
    await b.commit();
  },
  async accept(fid) {
    const b = F.writeBatch(db), since = Date.now();
    b.update(ref('users', me, 'friends', fid), { status: 'friends', since });
    b.update(ref('users', fid, 'friends', me), { status: 'friends', since });
    await b.commit();
  },
  async remove(fid) {
    const b = F.writeBatch(db);
    b.delete(ref('users', me, 'friends', fid)); b.delete(ref('users', fid, 'friends', me)); b.delete(ref('users', me, 'notes', fid));
    await b.commit();
  },
  async block(fid) {
    const b = F.writeBatch(db);
    b.delete(ref('users', me, 'friends', fid)); b.delete(ref('users', fid, 'friends', me)); b.delete(ref('users', me, 'notes', fid));
    b.set(ref('users', me, 'blocked', fid), { at: Date.now() });
    await b.commit();
    // Stop sharing day counters with them
    for (const c of st.counters) {
      if (c.owner === me && c.friend === fid && c.members.length > 1) await social.putCounter({ ...c, members: [me] }).catch(() => {});
      else if (c.owner === fid) await social.leaveCounter(c).catch(() => {});
    }
  },
  unblock: fid => F.deleteDoc(ref('users', me, 'blocked', fid)),
  report: (about, reason, text) => F.setDoc(ref('reports', descId()), { from: me, about, reason, text: String(text || '').slice(0, 500), at: Date.now() }),
  setShare: (fid, patch) => F.updateDoc(ref('users', me, 'friends', fid), patch),
  setNote: (fid, patch) => F.setDoc(ref('users', me, 'notes', fid), patch, { merge: true }),

  // Set tasks
  putShared: (t, merge) => F.setDoc(ref('shared', t.id), t, { merge: !!merge }),
  patchShared: (id, patch) => F.updateDoc(ref('shared', id), patch),
  setMyDone: (id, state) => F.updateDoc(ref('shared', id), { ['mdone.' + me]: state }),
  leaveShared: id => F.updateDoc(ref('shared', id), { members: F.arrayRemove(me), ['mdone.' + me]: F.deleteField() }),
  removeShared: id => F.deleteDoc(ref('shared', id)),
  comments: (id, cb) => F.onSnapshot(F.query(col('shared', id, 'comments'), F.limit(200)), s => cb(s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.at - b.at)), warn),
  async comment(id, text) { const cid = descId(); await F.setDoc(ref('shared', id, 'comments', cid), { from: me, text, at: Date.now() }); return cid; },
  uncomment: (id, cid) => F.deleteDoc(ref('shared', id, 'comments', cid)),
  putComment: (id, c) => F.setDoc(ref('shared', id, 'comments', c.id), { from: c.from, text: c.text, at: c.at }), // Undo a delete

  // Attachments (small files stored as data URLs)
  fileRef: (owner, fid) => (owner.sh ? ref('shared', owner.sh, 'files', fid) : ref('users', owner.uid, 'files', fid)),
  putFile: (owner, fid, f) => F.setDoc(social.fileRef(owner, fid), f),
  getFile: async (owner, fid) => { const s = await F.getDoc(social.fileRef(owner, fid)); return s.exists() ? s.data() : null; },
  delFile: (owner, fid) => F.deleteDoc(social.fileRef(owner, fid)),

  // Nudges
  nudge: (fid, text, id) => F.setDoc(ref('users', fid, 'nudges', id), { from: me, text, at: Date.now() }),
  dismiss: id => F.deleteDoc(ref('users', me, 'nudges', id)),

  // Activity feed
  async post(a) { const id = descId(); await F.setDoc(ref('users', me, 'activity', id), { ...a, at: Date.now(), reacts: {} }); return id; },
  unpost: id => F.deleteDoc(ref('users', me, 'activity', id)),
  react: (owner, id, emo) => F.updateDoc(ref('users', owner, 'activity', id), { ['reacts.' + me]: emo || F.deleteField() }),

  // Study together
  async startSession(members, min, name) {
    const id = descId(), at = Date.now();
    await F.setDoc(ref('sessions', id), { by: me, members: [me, ...members], joined: { [me]: true }, min, at, endAt: at + min * 60e3, name: name || '' });
    return id;
  },
  joinSession: (id, on) => F.updateDoc(ref('sessions', id), { ['joined.' + me]: on }),
  addToSession: (id, fids) => F.updateDoc(ref('sessions', id), { members: F.arrayUnion(...fids) }), // the host invites more mid-session
  endSession: id => F.deleteDoc(ref('sessions', id)),

  // Day counters (private, or shared with the friend: then both can edit)
  putCounter: c => { const { id, ...rest } = c; return F.setDoc(ref('counters', id), { ...rest, updated: Date.now(), by: me }); },
  delCounter: id => F.deleteDoc(ref('counters', id)),
  leaveCounter: c => F.updateDoc(ref('counters', c.id), { members: [c.owner], updated: Date.now(), by: me }),

  // Portfolio folders (private, or shared with friends: all members edit, the owner shares and deletes)
  putFolder: f => { const { id, ...rest } = f; return F.setDoc(ref('folders', id), { ...rest, updated: Date.now() }); },
  delFolder: id => F.deleteDoc(ref('folders', id)),
  leaveFolder: f => F.updateDoc(ref('folders', f.id), { members: F.arrayRemove(me), updated: Date.now() }),

  // Love page: one per pair, active once both accepted
  askLove: fid => { const id = [me, fid].sort().join('_'); return F.setDoc(ref('love', id), { members: [me, fid].sort(), by: me, ok: { [me]: true }, at: Date.now() }); },
  acceptLove: id => F.updateDoc(ref('love', id), { ['ok.' + me]: true }),
  endLove: id => F.deleteDoc(ref('love', id)),
  loveItems: (id, cb) => F.onSnapshot(col('love', id, 'items'), s => cb(s.docs.map(d => ({ ...d.data(), id: d.id }))), warn),
  putLoveItem: (lid, x) => { const { id, ...rest } = x; return F.setDoc(ref('love', lid, 'items', id), rest); },
  delLoveItem: (lid, id) => F.deleteDoc(ref('love', lid, 'items', id)),

  // Finance: sinking funds
  async createFund(f) {
    const { id, ...rest } = f, b = F.writeBatch(db);
    b.set(ref('funds', id), { ...rest, members: [me], roles: { [me]: 'Owner' }, invited: [], banned: [], at: Date.now(), updated: Date.now() });
    b.set(ref('fundCodes', f.code), { fund: id, name: f.name });
    await b.commit();
  },
  async planFund(f, patch) {
    const b = F.writeBatch(db);
    b.update(ref('funds', f.id), { ...patch, updated: Date.now() });
    if (patch.name && patch.name !== f.name) b.set(ref('fundCodes', f.code), { fund: f.id, name: patch.name });
    await b.commit();
  },
  lookupCode: async code => { const s = await F.getDoc(ref('fundCodes', code)); return s.exists() ? s.data() : null; },
  joinFund: (id, code) => F.updateDoc(ref('funds', id), { members: F.arrayUnion(me), ['roles.' + me]: 'Member', invited: F.arrayRemove(me), ...(code ? { jc: code } : {}), updated: Date.now() }),
  declineFund: id => F.updateDoc(ref('funds', id), { invited: F.arrayRemove(me), updated: Date.now() }),
  inviteFund: (id, fid, on) => F.updateDoc(ref('funds', id), { invited: on ? F.arrayUnion(fid) : F.arrayRemove(fid), rt: fid, updated: Date.now() }),
  setFundRole: (f, uid, role) => F.updateDoc(ref('funds', f.id), { ['roles.' + uid]: role, ...(role === 'Owner' ? { ['roles.' + me]: 'Admin' } : {}), rt: uid, updated: Date.now() }),
  kickFund: (id, uid) => F.updateDoc(ref('funds', id), { members: F.arrayRemove(uid), ['roles.' + uid]: F.deleteField(), banned: F.arrayUnion(uid), rt: uid, updated: Date.now() }),
  leaveFund: id => F.updateDoc(ref('funds', id), { members: F.arrayRemove(me), ['roles.' + me]: F.deleteField(), updated: Date.now() }),
  async deleteFund(f) {
    const s = await F.getDocs(col('funds', f.id, 'contribs'));
    for (let i = 0; i < s.docs.length; i += 400) { const b = F.writeBatch(db); s.docs.slice(i, i + 400).forEach(d => b.delete(d.ref)); await b.commit(); }
    const b = F.writeBatch(db);
    b.delete(ref('fundCodes', f.code)); b.delete(ref('funds', f.id));
    await b.commit();
  },
  addContrib: (fid, c) => { const { id, ...rest } = c; return F.setDoc(ref('funds', fid, 'contribs', id), rest); },
  delContrib: (fid, cid) => F.deleteDoc(ref('funds', fid, 'contribs', cid)),
  // Finance: bills & subscriptions
  createBill: b => { const { id, ...rest } = b; return F.setDoc(ref('bills', id), { ...rest, owner: me, payer: me, members: [me], invited: [], paid: {}, at: Date.now(), updated: Date.now() }); },
  planBill: (id, patch) => F.updateDoc(ref('bills', id), { ...patch, updated: Date.now() }),
  inviteBill: (id, fid, on) => F.updateDoc(ref('bills', id), { invited: on ? F.arrayUnion(fid) : F.arrayRemove(fid), rt: fid, updated: Date.now() }),
  joinBill: id => F.updateDoc(ref('bills', id), { members: F.arrayUnion(me), invited: F.arrayRemove(me), updated: Date.now() }),
  declineBill: id => F.updateDoc(ref('bills', id), { invited: F.arrayRemove(me), updated: Date.now() }),
  kickBill: (id, uid) => F.updateDoc(ref('bills', id), { members: F.arrayRemove(uid), rt: uid, updated: Date.now() }),
  leaveBill: id => F.updateDoc(ref('bills', id), { members: F.arrayRemove(me), updated: Date.now() }),
  // key: 'YYYY-MM-DD_uid'
  tickBill: (id, key, on) => F.updateDoc(ref('bills', id), { ['paid.' + key]: on ? true : F.deleteField(), pk: key, updated: Date.now() }),
  delBill: id => F.deleteDoc(ref('bills', id)),
  // Finance: my income and expense log
  putMoney: x => { const { id, ...rest } = x; return F.setDoc(ref('users', me, 'money', id), rest); },
  delMoney: id => F.deleteDoc(ref('users', me, 'money', id)),

  // Plans: trips (personal, or shared with friends: every member edits; the owner invites, removes and deletes)
  createTrip: t => { const { id, ...rest } = t; return F.setDoc(ref('trips', id), { ...rest, owner: me, members: [me], invited: [], at: Date.now(), updated: Date.now() }); },
  patchTrip: (id, patch) => F.updateDoc(ref('trips', id), { ...patch, updated: Date.now() }),
  inviteTrip: (id, fid, on) => F.updateDoc(ref('trips', id), { invited: on ? F.arrayUnion(fid) : F.arrayRemove(fid), rt: fid, updated: Date.now() }),
  joinTrip: id => F.updateDoc(ref('trips', id), { members: F.arrayUnion(me), invited: F.arrayRemove(me), updated: Date.now() }),
  declineTrip: id => F.updateDoc(ref('trips', id), { invited: F.arrayRemove(me), updated: Date.now() }),
  kickTrip: (id, uid) => F.updateDoc(ref('trips', id), { members: F.arrayRemove(uid), rt: uid, updated: Date.now() }),
  leaveTrip: id => F.updateDoc(ref('trips', id), { members: F.arrayRemove(me), updated: Date.now() }),
  async deleteTrip(id) {
    const s = await F.getDocs(col('trips', id, 'plans'));
    for (let i = 0; i < s.docs.length; i += 400) { const b = F.writeBatch(db); s.docs.slice(i, i + 400).forEach(d => b.delete(d.ref)); await b.commit(); }
    await F.deleteDoc(ref('trips', id));
  },
  putPlan: (tid, p) => { const { id, ...rest } = p; return F.setDoc(ref('trips', tid, 'plans', id), rest); },
  delPlan: (tid, pid) => F.deleteDoc(ref('trips', tid, 'plans', pid)),

  // Calendar subscription token
  feed: async () => (await F.getDoc(ref('users', me, 'meta', 'feed'))).data()?.token || '',
  setFeed: token => F.setDoc(ref('users', me, 'meta', 'feed'), { token }),

  // Push subscriptions
  savePush: (id, data) => F.setDoc(ref('users', me, 'push', id), data),
  dropPush: id => F.deleteDoc(ref('users', me, 'push', id)),
};
