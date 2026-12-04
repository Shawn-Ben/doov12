// Reminders: "due soon" pushes for timed tasks, and a morning digest at 7:00 local time
import { admin, hasPush, pushTo, tasksOf, localNow, send } from './_server.js';
import { occs, doneAt, ymd, markable } from '../util.js';

const fmt12 = hm => { const [h, m] = hm.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };

// mode: 'auto' (every ~15 min: due-soon + digest when it's 7am local), 'digest' (send today's digest now)
export async function runCron(req, res, mode) {
  const secret = process.env.CRON_SECRET;
  const got = String(req.headers.authorization || '').replace(/^Bearer /, '') || req.query.key;
  if (!secret || got !== secret) return send(res, 401, { error: 'Not allowed.' });
  if (!hasPush()) return send(res, 503, { error: 'Push is not set up.' });
  const { db } = admin();
  const subs = await db.collectionGroup('push').get();
  const users = new Map();
  for (const d of subs.docs) { const uid = d.ref.parent.parent.id; if (!users.has(uid) || (d.data().at || 0) > users.get(uid).at) users.set(uid, { at: d.data().at || 0, tz: d.data().tz }); }
  let soon = 0, digests = 0;
  for (const [uid, { tz }] of users) {
    try {
      const now = localNow(tz), today = new Date(now.y, now.m - 1, now.d), key = ymd(today), mins = now.h * 60 + now.min;
      const metaRef = db.doc(`users/${uid}/meta/notify`), meta = (await metaRef.get()).data() || {};
      const tasks = await tasksOf(db, uid);
      const todays = tasks.filter(t => t.due && occs(t, today, today, 1).length && !doneAt(t, today));
      const patch = {};
      // Due within the next hour (tasks with a time)
      const sent = new Set(meta.sent || []);
      for (const t of todays) {
        if (!/^\d{2}:\d{2}$/.test(t.time || '')) continue;
        const [h, m] = t.time.split(':').map(Number), at = h * 60 + m, k = `${t.id}:${key}`;
        if (at > mins && at - mins <= 60 && !sent.has(k)) {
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
  }
  send(res, 200, { users: users.size, soon, digests });
}
