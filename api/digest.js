// Daily Vercel cron (vercel.json): today's digest for everyone with notifications on.
import { runCron } from './_cron.js';
export default (req, res) => runCron(req, res, 'digest');
