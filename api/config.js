// Which server features are switched on (the app hides the rest)
import { admin, hasAdmin, hasPush, send } from './_server.js';

// cron: is something calling /api/cron regularly? Without it, reminders at a set time only show while Bukas is open
const running = async () => Date.now() - ((await admin().db.doc('server/cron').get()).data()?.at || 0) < 2 * 3600e3;

export default async function handler(req, res) {
  const cron = hasPush() ? await running().catch(() => false) : false;
  // read: can pictures of study loads be read? (api/studyload.js)
  send(res, 200, { server: hasAdmin(), push: hasPush(), cron, read: hasAdmin() && !!process.env.GEMINI_API_KEY, vapid: hasPush() ? process.env.VAPID_PUBLIC_KEY : '' });
}
