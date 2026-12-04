// POST /api/recover { name, code, password } — reset a forgotten password with a recovery code.
// recovery/{uid} holds { salt, hash } (written by the owner, never readable by clients). Codes are single-use.
import { createHash, timingSafeEqual } from 'node:crypto';
import { admin, hasAdmin, send } from './_server.js';

const NOPE = "That username and recovery code don't match.";

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  if (!hasAdmin()) return send(res, 503, { error: "Password recovery isn't set up on this server yet." });
  const { name, code, password } = req.body || {};
  if (typeof name !== 'string' || !/^[a-z0-9_.-]{3,20}$/.test(name) || typeof code !== 'string' || !/^[A-Z0-9]{16}$/.test(code)) return send(res, 400, { error: NOPE });
  if (typeof password !== 'string' || password.length < 6 || password.length > 128) return send(res, 400, { error: 'Password must be at least 6 characters.' });
  const { db, auth } = admin();
  const u = (await db.doc(`usernames/${name}`).get()).data();
  if (!u?.uid) return send(res, 403, { error: NOPE });
  const ref = db.doc(`recovery/${u.uid}`), r = (await ref.get()).data();
  if (!r?.hash) return send(res, 403, { error: NOPE });
  if (r.lockUntil && r.lockUntil > Date.now()) return send(res, 429, { error: 'Too many tries. Wait an hour and try again.' });
  const got = createHash('sha256').update(r.salt + ':' + code).digest(), want = Buffer.from(r.hash, 'hex');
  if (got.length !== want.length || !timingSafeEqual(got, want)) {
    const fails = (r.fails || 0) + 1;
    await ref.set(fails >= 10 ? { fails: 0, lockUntil: Date.now() + 3600e3 } : { fails }, { merge: true });
    return send(res, 403, { error: NOPE });
  }
  await auth.updateUser(u.uid, { password });
  await auth.revokeRefreshTokens(u.uid); // sign out other devices
  await ref.delete();
  send(res, 200, { ok: true });
}
