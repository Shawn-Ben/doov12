// POST /api/account  (Authorization: Bearer <ID token from a sign-in in the last 5 minutes>)  — delete the caller's account for good.
// Trips, funds, bills, folders and Set tasks other people are in go to another member; everything private is deleted.
// The sign-in itself goes last, so if anything fails halfway the person can simply try again.
import { admin, hasAdmin, token, send, FieldValue } from './_server.js';

const FRESH = 5 * 60; // seconds since the password was typed

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  if (!hasAdmin()) return send(res, 503, { error: "Deleting accounts isn't set up on this server yet." });
  const who = await token(req);
  if (!who) return send(res, 401, { error: 'Sign in again.' });
  if (Date.now() / 1000 - who.auth_time > FRESH) return send(res, 401, { error: 'Enter your password again.' });
  const { db, auth } = admin();
  try { await erase(db, who.uid); await auth.deleteUser(who.uid); }
  catch (e) { console.error('account', who.uid, e); return send(res, 500, { error: 'Something went wrong partway. Please try again.' }); }
  send(res, 200, { ok: true });
}

export async function erase(db, uid) {
  const out = FieldValue.arrayRemove(uid), gone = FieldValue.delete();
  const all = async (c, f = 'members') => (await db.collection(c).where(f, 'array-contains', uid).get()).docs;
  const each = (docs, fn) => Promise.all(docs.map(d => fn(d, d.data(), (d.data().members || []).filter(m => m !== uid))));

  // Invites I haven't answered
  for (const c of ['trips', 'funds', 'bills']) await each(await all(c, 'invited'), d => d.ref.update({ invited: out }));

  // Things with an owner: hand them over, or delete them when nobody else is in
  for (const c of ['trips', 'folders', 'bills']) await each(await all(c), (d, x, left) => {
    if (!left.length) return db.recursiveDelete(d.ref);
    const owner = x.owner === uid ? left[0] : x.owner;
    return d.ref.update({ members: out, owner, ...(x.payer === uid ? { payer: owner } : {}), updated: Date.now() });
  });
  await each(await all('funds'), async (d, x, left) => {
    if (!left.length) { await db.recursiveDelete(d.ref); if (x.code) await db.doc(`fundCodes/${x.code}`).delete(); return; }
    await each((await d.ref.collection('pays').where('by', '==', uid).get()).docs, p => p.ref.delete()); // their payment methods
    const roles = { ...x.roles }, was = roles[uid]; delete roles[uid];
    if (was === 'Owner') roles[left.find(m => roles[m] === 'Admin') || left.find(m => roles[m] === 'Treasurer') || left[0]] = 'Owner';
    return d.ref.update({ members: out, roles, updated: Date.now() });
  });

  // Set tasks: my comments and check-offs go; the task stays with whoever is left
  await each(await all('shared'), async (d, x, left) => {
    if (!left.length) return db.recursiveDelete(d.ref);
    const mine = await d.ref.collection('comments').where('from', '==', uid).get();
    await Promise.all(mine.docs.map(c => c.ref.delete()));
    return d.ref.update({ members: out, ...(x.by === uid ? { by: left[0] } : {}), [`mdone.${uid}`]: gone });
  });
  await each(await all('sessions'), (d, x) => (x.by === uid ? d.ref.delete() : d.ref.update({ members: out, [`joined.${uid}`]: gone })));
  await each(await all('counters'), (d, x) => (x.owner === uid ? d.ref.delete() : d.ref.update({ members: out })));
  await each(await all('love'), d => db.recursiveDelete(d.ref));

  // Friends: leave their lists, and take my nudges and their private notes about me with me
  const fr = await db.collection(`users/${uid}/friends`).get();
  await Promise.all(fr.docs.map(async ({ id }) => {
    const n = await db.collection(`users/${id}/nudges`).where('from', '==', uid).get();
    await Promise.all([db.doc(`users/${id}/friends/${uid}`).delete(), db.doc(`users/${id}/notes/${uid}`).delete(), ...n.docs.map(x => x.ref.delete())]);
  }));

  // Everything that's only mine, then my name
  await db.recursiveDelete(db.doc(`users/${uid}`));
  const names = await db.collection('usernames').where('uid', '==', uid).get();
  await Promise.all([...names.docs.map(n => n.ref.delete()), ...[`profiles/${uid}`, `cards/${uid}`, `recovery/${uid}`, `ratelimits/${uid}`, `ratelimits/${uid}_sl`].map(d => db.doc(d).delete())]);
}
