// GET /api/ics?u=<uid>&k=<token> — calendar subscription feed (Google / Apple Calendar).
// The token lives in users/{uid}/meta/feed and can be reset from the app.
import { timingSafeEqual } from 'node:crypto';
import { admin, hasAdmin, tasksOf } from './_server.js';
import { buildICS } from '../ics.js';

export default async function handler(req, res) {
  const { u, k } = req.query;
  if (!hasAdmin()) return res.status(503).send('Calendar feeds are not set up.');
  if (typeof u !== 'string' || !/^[A-Za-z0-9]{10,64}$/.test(u) || typeof k !== 'string' || !/^[A-Za-z0-9]{20,64}$/.test(k)) return res.status(404).send('Not found');
  const { db } = admin();
  const tok = (await db.doc(`users/${u}/meta/feed`).get()).data()?.token || '';
  if (tok.length !== k.length || !timingSafeEqual(Buffer.from(tok), Buffer.from(k))) return res.status(404).send('Not found');
  const name = (await db.doc(`profiles/${u}`).get()).data()?.name;
  const body = buildICS(await tasksOf(db, u), { name: name ? `Bukas · ${name}` : 'Bukas', host: req.headers.host || 'doo.app' });
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Cache-Control', 'private, max-age=900');
  res.status(200).send(body);
}
