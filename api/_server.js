// Shared server helpers for Vercel functions (files starting with _ are not routes).
// Env: FIREBASE_SERVICE_ACCOUNT (JSON or base64 JSON), VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, CRON_SECRET
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import webpush from 'web-push';
import { asMine } from '../util.js';

const env = process.env;
export const hasAdmin = () => !!env.FIREBASE_SERVICE_ACCOUNT;
export const hasPush = () => hasAdmin() && !!env.VAPID_PUBLIC_KEY && !!env.VAPID_PRIVATE_KEY;
export { FieldValue };

let app;
export function admin() {
  if (!hasAdmin()) return null;
  if (!app) {
    const raw = env.FIREBASE_SERVICE_ACCOUNT.trim();
    const sa = JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
    app = getApps()[0] || initializeApp({ credential: cert(sa) });
  }
  return { db: getFirestore(app), auth: getAuth(app) };
}

let vapidSet = false;
function vapid() {
  if (vapidSet) return;
  const site = env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + env.VERCEL_PROJECT_PRODUCTION_URL : 'https://doo.app';
  webpush.setVapidDetails(env.VAPID_SUBJECT || site, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
  vapidSet = true;
}

export const send = (res, code, body) => { res.status(code).setHeader('Cache-Control', 'no-store'); res.json(body); };

// Signed-in caller from "Authorization: Bearer <Firebase ID token>"
export async function caller(req) {
  const m = String(req.headers.authorization || '').match(/^Bearer (.+)$/);
  if (!m) return null;
  try { return (await admin().auth.verifyIdToken(m[1])).uid; } catch { return null; }
}

// Statuses that hold notifications
export const QUIET = ['dnd', 'sleeping'];
export async function profile(db, uid) { const s = await db.doc(`profiles/${uid}`).get(); return s.exists ? s.data() : {}; }

// Send a push to every device of uid. Expired subscriptions are removed.
export async function pushTo(db, uid, payload, { force = false } = {}) {
  if (!hasPush()) return 0;
  vapid();
  if (!force && QUIET.includes((await profile(db, uid)).status)) return 0;
  const subs = await db.collection(`users/${uid}/push`).get();
  let n = 0;
  await Promise.all(subs.docs.map(async d => {
    try { await webpush.sendNotification(d.data().sub, JSON.stringify(payload), { TTL: 6 * 3600, urgency: 'normal' }); n++; }
    catch (e) { if (e.statusCode === 404 || e.statusCode === 410) await d.ref.delete().catch(() => {}); else console.warn('push', e.statusCode, e.body); }
  }));
  return n;
}

// A user's tasks: own + Set tasks (with their own done state)
export async function tasksOf(db, uid) {
  const [own, sh] = await Promise.all([
    db.collection(`users/${uid}/tasks`).get(),
    db.collection('shared').where('members', 'array-contains', uid).get(),
  ]);
  return [...own.docs.map(d => d.data()), ...sh.docs.map(d => asMine(d.data(), uid))].filter(t => !t.archived);
}

// Local date/time parts in a time zone
export function localNow(tz) {
  let p;
  try { p = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()); }
  catch { return localNow('UTC'); }
  const g = t => +p.find(x => x.type === t).value;
  return { y: g('year'), m: g('month'), d: g('day'), h: g('hour'), min: g('minute') };
}
