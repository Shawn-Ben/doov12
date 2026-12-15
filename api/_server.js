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

// The service account key. A key whose last lines were damaged when it was pasted still works: only these three values are needed.
export function readKey(json) {
  try { return JSON.parse(json); } catch {}
  const get = k => { const m = json.match(new RegExp(`"${k}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`)); try { return m ? JSON.parse(`"${m[1]}"`) : ''; } catch { return ''; } };
  const sa = { project_id: get('project_id'), client_email: get('client_email'), private_key: get('private_key') };
  if (!sa.project_id || !sa.client_email || !sa.private_key) throw new Error('FIREBASE_SERVICE_ACCOUNT is not a valid key. Paste the whole JSON file again.');
  return sa;
}

let app;
export function admin() {
  if (!hasAdmin()) return null;
  if (!app) {
    const raw = env.FIREBASE_SERVICE_ACCOUNT.trim();
    const sa = readKey(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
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
export async function token(req) {
  const m = String(req.headers.authorization || '').match(/^Bearer (.+)$/);
  if (!m) return null;
  try { return await admin().auth.verifyIdToken(m[1]); } catch { return null; }
}
export const caller = async req => (await token(req))?.uid || null;

// Statuses that hold notifications
export const QUIET = ['dnd', 'sleeping'];
// The public profile plus its friends-only half (status, birthday, schedule)
export async function profile(db, uid) {
  const [p, c] = await db.getAll(db.doc(`profiles/${uid}`), db.doc(`cards/${uid}`));
  return { ...c.data(), ...p.data() };
}

// Browsers' own push services. Anything else isn't a real subscription, so nothing is sent there.
const PUSH_HOST = /(^|\.)(googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/;
const pushHost = ep => { try { const u = new URL(ep); return u.protocol === 'https:' && PUSH_HOST.test(u.hostname); } catch { return false; } };

// Send a push to every device of uid. Expired subscriptions are removed.
export async function pushTo(db, uid, payload, { force = false } = {}) {
  if (!hasPush()) return 0;
  vapid();
  if (!force && QUIET.includes((await profile(db, uid)).status)) return 0;
  const subs = await db.collection(`users/${uid}/push`).get();
  let n = 0;
  await Promise.all(subs.docs.map(async d => {
    if (!pushHost(d.data().sub?.endpoint)) return d.ref.delete().catch(() => {});
    try { await webpush.sendNotification(d.data().sub, JSON.stringify(payload), { TTL: 6 * 3600, urgency: 'normal', timeout: 8000 }); n++; }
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
