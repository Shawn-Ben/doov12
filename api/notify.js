// POST /api/notify  { kind, to?, id?, cid? }  (Authorization: Bearer <ID token>)
// Sends a push for something the caller just did. Every claim is checked against Firestore.
import { admin, hasPush, caller, send, pushTo, profile } from './_server.js';

const LIMIT = 40, WINDOW = 10 * 60e3; // pushes per sender per 10 minutes

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  if (!hasPush()) return send(res, 503, { error: 'Push is not set up.' });
  const { db } = admin(), from = await caller(req);
  if (!from) return send(res, 401, { error: 'Sign in again.' });
  const { kind, to, id, cid } = req.body || {};
  const str = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v);

  // Rate limit
  const rl = db.doc(`ratelimits/${from}`);
  const ok = await db.runTransaction(async tx => {
    const s = await tx.get(rl), d = s.exists ? s.data() : {}, now = Date.now();
    const fresh = !d.since || now - d.since > WINDOW;
    if (!fresh && d.n >= LIMIT) return false;
    tx.set(rl, fresh ? { since: now, n: 1 } : { since: d.since, n: d.n + 1 });
    return true;
  });
  if (!ok) return send(res, 429, { error: 'Slow down a little.' });

  const me = (await profile(db, from)).name || 'A friend';
  const friendOf = async (a, b) => (await db.doc(`users/${a}/friends/${b}`).get()).data()?.status;
  const blocked = async (a, b) => (await db.doc(`users/${a}/blocked/${b}`).get()).exists; // a blocked b
  // Everyone else in it, without the people who blocked the sender
  const rest = async ms => { const l = ms.filter(m => m !== from), no = await Promise.all(l.map(m => blocked(m, from))); return l.filter((_, i) => !no[i]); };
  const muted = async (a, b) => !!(await db.doc(`users/${a}/notes/${b}`).get()).data()?.mute;
  let sent = 0;

  if (kind === 'nudge' && str(to) && str(id)) {
    const n = (await db.doc(`users/${to}/nudges/${id}`).get()).data();
    if (!n || n.from !== from || (await friendOf(to, from)) !== 'friends' || (await muted(to, from))) return send(res, 403, { error: 'Not allowed.' });
    sent = await pushTo(db, to, { title: `${me} nudged you 👋`, body: n.text, tag: 'nudge-' + from, url: '/?open=nudges' });
  } else if (kind === 'request' && str(to)) {
    if ((await friendOf(to, from)) !== 'incoming') return send(res, 403, { error: 'Not allowed.' });
    sent = await pushTo(db, to, { title: 'New friend request', body: `${me} wants to be your friend`, tag: 'req-' + from, url: '/?open=friends' });
  } else if (kind === 'accept' && str(to)) {
    if ((await friendOf(to, from)) !== 'friends') return send(res, 403, { error: 'Not allowed.' });
    sent = await pushTo(db, to, { title: 'Friend request accepted', body: `You and ${me} are now friends`, tag: 'acc-' + from, url: '/?open=friends' });
  } else if (kind === 'shared' && str(id)) {
    const t = (await db.doc(`shared/${id}`).get()).data();
    if (!t?.members?.includes(from)) return send(res, 403, { error: 'Not allowed.' });
    for (const m of await rest(t.members)) sent += await pushTo(db, m, { title: `${me} set a task with you`, body: t.name, tag: 'sh-' + id, url: '/?open=task&id=' + id });
  } else if (kind === 'comment' && str(id) && str(cid)) {
    const [t, c] = await Promise.all([db.doc(`shared/${id}`).get(), db.doc(`shared/${id}/comments/${cid}`).get()]);
    if (!t.data()?.members?.includes(from) || c.data()?.from !== from) return send(res, 403, { error: 'Not allowed.' });
    for (const m of await rest(t.data().members)) sent += await pushTo(db, m, { title: `${me} on "${t.data().name}"`, body: c.data().text, tag: 'cm-' + id, url: '/?open=comments&id=' + id });
  } else if (kind === 'session' && str(id)) {
    const x = (await db.doc(`sessions/${id}`).get()).data();
    if (x?.by !== from) return send(res, 403, { error: 'Not allowed.' });
    for (const m of await rest(x.members)) sent += await pushTo(db, m, { title: `${me} started a focus session 📚`, body: `${x.min} minutes${x.name ? ' · ' + x.name : ''}. Tap to join.`, tag: 'ses-' + id, url: '/?open=session&id=' + id });
  } else return send(res, 400, { error: 'Unknown notification.' });

  send(res, 200, { sent });
}
