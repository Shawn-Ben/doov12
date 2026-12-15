// Reminders: "due soon" pushes for timed tasks, and a morning digest at 7:00 local time
import { admin, hasPush, pushTo, tasksOf, localNow, send, FieldValue } from './_server.js';
import { occs, doneAt, ymd, markable, addD } from '../util.js';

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
  let soon = 0, digests = 0;
  const one = async ([uid, { tz }]) => {
    try {
      const now = localNow(tz), today = new Date(now.y, now.m - 1, now.d), key = ymd(today), mins = now.h * 60 + now.min;
      const metaRef = db.doc(`users/${uid}/meta/notify`), meta = (await metaRef.get()).data() || {};
      const tasks = await tasksOf(db, uid);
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
      // Morning digest
      if ((mode === 'digest' || now.h === 7) && meta.digest !== key) {
        const todo = todays.filter(markable);
        const late = tasks.filter(t => markable(t) && t.due && (t.repeat || 'never') === 'never' && !t.done && t.due < key).length;
        if (todo.length || late) {
          const names = todo.slice(0, 3).map(t => t.name).join(', ') + (todo.length > 3 ? ` +${todo.length - 3} more` : '');
          const body = [todo.length ? `${todo.length} due today: ${names}` : '', late ? `${late} overdue` : ''].filter(Boolean).join(' · ');
          await pushTo(db, uid, { title: 'Good morning ☀️', body, tag: 'digest', url: '/?open=today' });
          digests++;
        }
        patch.digest = key;
      }
      if (Object.keys(patch).length) await metaRef.set(patch, { merge: true });
    } catch (e) { console.warn('cron', uid, e); }
  };
  // A few people at a time, so one slow device doesn't hold up everyone after it
  const queue = [...users];
  await Promise.all(Array.from({ length: 8 }, async () => { while (queue.length) await one(queue.shift()); }));
  send(res, 200, { users: users.size, soon, digests });
}
