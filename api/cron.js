// GET /api/cron?key=CRON_SECRET  — call every 10–15 minutes (e.g. cron-job.org) for "due soon" reminders.
import { runCron } from './_cron.js';
export default (req, res) => runCron(req, res, 'auto');
