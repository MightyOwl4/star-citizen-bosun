/**
 * Say one notice through the box's reporter (052) — for the things
 * that happen OUTSIDE the daemon, the self-update above all:
 *   tsx scripts/harbor-notice.mts <info|warning|error> <key> <message>
 * Goes to the log always and to Sentry when SENTRY_DSN is set. Exits 0
 * even when Sentry could not be reached: a complaint that cannot be
 * delivered must not fail what sent it.
 */
import { makeReporter } from '../src/report.ts';

const [level, key, ...words] = process.argv.slice(2);
const message = words.join(' ');
if ((level !== 'info' && level !== 'warning' && level !== 'error') || !key || !message) {
  console.error('usage: harbor-notice.mts <info|warning|error> <key> <message>');
  process.exit(2);
}
await makeReporter(process.env.SENTRY_DSN).say({ level, key, message, extra: { from: 'harbor-update' } });
