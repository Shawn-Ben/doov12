// Which server features are switched on (the app hides the rest)
import { hasAdmin, hasPush, send } from './_server.js';

export default function handler(req, res) {
  send(res, 200, { server: hasAdmin(), push: hasPush(), vapid: hasPush() ? process.env.VAPID_PUBLIC_KEY : '' });
}
