// Reminders: "due soon" pushes for timed tasks, the user's own reminders, and at 7:00 local time a morning digest
// (tasks, bills and fund payments) plus monthsaries and anniversaries coming up
import { admin, hasPush, pushTo, profile, tasksOf, localNow, send, FieldValue } from './_server.js';
import { occs, doneAt, ymd, markable, addD } from '../util.js';
import { moneySoon } from '../dues.js';
import { remDue, specialDays } from '../remind.js';

const fmt12 = hm => { const [h, m] = hm.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };

// Birthday, status and schedule moved from the public profile to the friends-only card. The app moves each person's own when they open it;
// this does it for people who haven't. Cards only exist once the rules that protect them are published, so it waits for the first one.
const CARD = ['status', 'statusText', 'statusEmoji', 'bday', 'sched'];
export async function moveCards(db) {
  if ((await db.collection('cards').limit(1).get()).empty) return 0;
  let n = 0;
  for (const d of (await db.collection('profiles').get()).docs) {
    const p = d.data(), ks = CARD.filter(k => k in p); if (!ks.length) continue;
    await db.batch().set(db.doc(`cards/${d.id}`), Object.fromEntries(ks.map(k => [k, p[k]])), { merge: true })
      .update(d.ref, Object.fromEntries(ks.map(k => [k, FieldValue.delete()]))).commit();
    n++;
  }
  return n;
}

// Push addresses to use: a device belongs to whoever used it last (someone else may have signed in on it since)
export function lastOwner(docs) {
  const at = d => d.data().at || 0, best = new Map();
  for (const d of docs) { const b = best.get(d.id); if (!b || at(d) > at(b)) best.set(d.id, d); }
  return { keep: [...best.values()], stale: docs.filter(d => best.get(d.id) !== d) };
}

// Timed tasks starting within the next `span` minutes, also just past midnight: [{ t, k (task + day) }]
export function dueSoon(tasks, today, mins, span = 60) {
  const out = [];
  for (const t of tasks) {
    if (!t.due || !/^\d{2}:\d{2}$/.test(t.time || '')) continue;
    const [h, m] = t.time.split(':').map(Number);
    for (const n of [0, 1]) {
      const d = addD(today, n), at = n * 1440 + h * 60 + m;
      if (at > mins && at - mins <= span && occs(t, d, d, 1).length && !doneAt(t, d)) out.push({ t, k: `${t.id}:${ymd(d)}` });
    }
  }
  return out;
}

// Bills and fund payments of mine that are close (see moneySoon)
async function moneyOf(db, uid, prefs, today) {
  const mine = c => db.collection(c).where('members', 'array-contains', uid).get().then(s => s.docs.map(d => ({ ...d.data(), id: d.id })));
  const [bills, funds] = await Promise.all([mine('bills'), mine('funds')]), put = {};
  await Promise.all(funds.map(async f => {
    const s = await db.collection(`funds/${f.id}/contribs`).where('uid', '==', uid).get();
    put[f.id] = Math.round(s.docs.reduce((a, d) => a + (+d.data().amt || 0), 0) * 100) / 100;
  }));
  return moneySoon({ bills, funds, put, hide: Array.isArray(prefs.fin?.bhide) ? prefs.fin.bhide : [] }, uid, today);
}
// Monthsaries and anniversaries: the Love page's date, and every day counter I'm in (see specialDays)
const HOW = { friends: 'as friends', lovers: '' };
async function specialsOf(db, uid, today) {
  const mine = c => db.collection(c).where('members', 'array-contains', uid).get().then(s => s.docs.map(d => ({ ...d.data(), id: d.id })));
  const [love, ctrs] = await Promise.all([mine('love'), mine('counters')]), list = [];
  for (const p of love.filter(x => x.members.every(m => x.ok?.[m]))) {
    const m = (await db.doc(`love/${p.id}/items/meta`).get()).data();
    if (m?.since) list.push({ id: 'love', other: p.members.find(x => x !== uid), since: m.since, months: true, url: '/?open=love' });
  }
  for (const c of ctrs) if (c.kind !== 'countdown') list.push({ id: c.id, other: c.owner === uid ? c.friend : c.owner, since: c.since, months: !!c.monthsary,
    how: HOW[c.kind] ?? (c.label || 'together'), memories: c.memories, url: '/?open=friends' });
  // Look names up only for the ones that matter today
  const hit = new Set(specialDays(list.map(c => ({ ...c, name: '' })), today).map(e => e.k.split(':')[0])), near = list.filter(c => hit.has(c.id)), names = {};
  for (const o of new Set(near.map(c => c.other))) {
    const [p, n] = await Promise.all([profile(db, o), db.doc(`users/${uid}/notes/${o}`).get()]);
    names[o] = n.data()?.nick || p.nick || p.name || 'your friend';
  }
  return specialDays(near.map(c => ({ ...c, name: names[c.other] })), today);
}

// Open-later letters from my partner whose day is today (only the envelope is read, never what's inside)
export async function lettersOf(db, uid, key) {
  const love = (await db.collection('love').where('members', 'array-contains', uid).get()).docs.find(d => d.data().members.every(m => d.data().ok?.[m])); if (!love) return [];
  const l = (await love.ref.collection('items').where('sec', '==', 'letter').get()).docs.map(d => ({ ...d.data(), id: d.id })).filter(x => x.by !== uid && x.date === key && !x.seen); if (!l.length) return [];
  const [p, n] = await Promise.all([profile(db, l[0].by), db.doc(`users/${uid}/notes/${l[0].by}`).get()]), nm = n.data()?.nick || p.nick || p.name || 'your partner';
  return l.map(x => ({ k: 'letter-' + x.id, title: `💌 A letter from ${nm} can be opened today`, body: x.title, url: '/?open=love' }));
}

// mode: 'auto' (every ~15 min: due-soon + digest when it's 7am local), 'digest' (send today's digest now)
export async function runCron(req, res, mode) {
  const secret = process.env.CRON_SECRET;
  const got = String(req.headers.authorization || '').replace(/^Bearer /, '') || req.query.key;
  if (!secret || got !== secret) return send(res, 401, { error: 'Not allowed.' });
  if (!hasPush()) return send(res, 503, { error: 'Push is not set up.' });
  const { db } = admin();
  const subs = await db.collectionGroup('push').get();
  const users = new Map();
  const { keep, stale } = lastOwner(subs.docs);
  await Promise.all(stale.map(d => d.ref.delete().catch(() => {})));
  if (mode === 'digest') await moveCards(db).catch(e => console.warn('cards', e));
  for (const d of keep) { const uid = d.ref.parent.parent.id; if (!users.has(uid) || (d.data().at || 0) > users.get(uid).at) users.set(uid, { at: d.data().at || 0, tz: d.data().tz }); }
  if (mode === 'auto') await db.doc('server/cron').set({ at: Date.now() }).catch(() => {}); // the app says whether reminders arrive while it's closed
  let soon = 0, digests = 0, rems = 0, dates = 0;
  const one = async ([uid, { tz }]) => {
    try {
      const now = localNow(tz), today = new Date(now.y, now.m - 1, now.d), key = ymd(today), mins = now.h * 60 + now.min;
      const metaRef = db.doc(`users/${uid}/meta/notify`), meta = (await metaRef.get()).data() || {};
      const [tasks, prefs] = await Promise.all([tasksOf(db, uid), db.doc(`users/${uid}/meta/prefs`).get().then(d => d.data() || {})]);
      const todays = tasks.filter(t => t.due && occs(t, today, today, 1).length && !doneAt(t, today));
      const patch = {};
      // Due within the next hour (tasks with a time)
      const sent = new Set(meta.sent || []);
      for (const { t, k } of dueSoon(tasks, today, mins)) {
        if (!sent.has(k)) {
          await pushTo(db, uid, { title: `Due at ${fmt12(t.time)}`, body: t.name, tag: 'due-' + t.id, url: '/?open=task&id=' + t.id });
          sent.add(k); soon++;
        }
      }
      if (sent.size !== (meta.sent || []).length) patch.sent = [...sent].slice(-60);
      // The user's own reminders ("Brush teeth"). meta.rem keeps the last time sent for each one
      const last = meta.rem || {}, due = remDue(prefs.rems, today, mins, Date.now()).filter(x => last[x.r.id] !== x.k);
      if (due.length) {
        for (const { r } of due) { await pushTo(db, uid, { title: `🔔 ${r.name}`, body: 'Your reminder', tag: 'rem-' + r.id, url: '/?open=reminders' }); rems++; }
        const have = new Set(prefs.rems.map(r => r.id));
        patch.rem = Object.fromEntries([...Object.entries(last).filter(([id]) => have.has(id)), ...due.map(x => [x.r.id, x.k])]);
      }
      // Morning digest
      if ((mode === 'digest' || now.h === 7) && meta.digest !== key) {
        const todo = todays.filter(markable);
        const late = tasks.filter(t => markable(t) && t.due && (t.repeat || 'never') === 'never' && !t.done && t.due < key).length;
        const safe = p => p.catch(e => { console.warn('digest', uid, e); return []; }); // one part failing doesn't hold back the rest
        const [cash, days, mail] = await Promise.all([safe(moneyOf(db, uid, prefs, today)), safe(specialsOf(db, uid, today)), safe(lettersOf(db, uid, key))]);
        if (todo.length || late || cash.length) {
          const names = todo.slice(0, 3).map(t => t.name).join(', ') + (todo.length > 3 ? ` +${todo.length - 3} more` : '');
          const line = [todo.length ? `${todo.length} due today: ${names}` : '', late ? `${late} overdue` : ''].filter(Boolean).join(' · ');
          const body = [line, ...cash.slice(0, 3).map(c => c.text), cash.length > 3 ? `+${cash.length - 3} more in Finance` : ''].filter(Boolean).join('\n');
          await pushTo(db, uid, { title: 'Good morning ☀️', body, tag: 'digest', url: line ? '/?open=today' : '/?open=finance' });
          digests++;
        }
        for (const e of days) { await pushTo(db, uid, { title: e.title, body: e.body, tag: 'day-' + e.k, url: e.url }); dates++; }
        for (const e of mail) { await pushTo(db, uid, { title: e.title, body: e.body, tag: e.k, url: e.url }); dates++; }
        patch.digest = key;
      }
      if (Object.keys(patch).length) await metaRef.set(patch, { mergeFields: Object.keys(patch) }); // whole fields, so removed reminders leave meta.rem
    } catch (e) { console.warn('cron', uid, e); }
  };
  // A few people at a time, so one slow device doesn't hold up everyone after it
  const queue = [...users];
  await Promise.all(Array.from({ length: 8 }, async () => { while (queue.length) await one(queue.shift()); }));
  send(res, 200, { users: users.size, soon, digests, rems, dates });
}
