/**
 * Send one test notice through the box's reporter (052):
 *   SENTRY_DSN=… npm run harbor:test-notice
 * Proves the DSN and the envelope reach Sentry. Prints the HTTP status.
 *
 *   … npm run harbor:test-notice -- --heartbeat
 * also sends one heartbeat. That CREATES the cron monitor, and Sentry
 * will report it missed ~30 minutes later unless the box is running —
 * so only use it on the box, right before starting the daemon.
 */
import { heartbeatUrl, makeReporter, sendHeartbeat } from '../src/report.ts';

if (!process.env.SENTRY_DSN) {
  console.error('[harbor] SENTRY_DSN is not set');
  process.exit(1);
}
let status = 0;
const probe: typeof fetch = async (input, init) => {
  const res = await fetch(input, init);
  status = res.status;
  console.log(`[harbor] sentry answered ${res.status} ${(await res.clone().text()).slice(0, 120)}`);
  return res;
};
await makeReporter(process.env.SENTRY_DSN, probe).say({
  level: 'info',
  key: `test:${Date.now()}`,
  message: 'harbor test notice — delivery check, safe to resolve',
  extra: { sentAt: new Date().toISOString() },
});
if (process.argv.includes('--heartbeat')) {
  try {
    await sendHeartbeat(process.env.SENTRY_DSN);
    console.log(`[harbor] heartbeat accepted (${heartbeatUrl(process.env.SENTRY_DSN)?.replace(/\/[0-9a-f]{20,}\//, '/<key>/')})`);
  } catch (e) {
    console.error(`[harbor] ${String(e)}`);
    process.exit(1);
  }
}
process.exit(status >= 200 && status < 300 ? 0 : 1);
