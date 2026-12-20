/**
 * Posts a desktop release to the Discord #announcements channel: the
 * version's notes from desktop/CHANGELOG.md, then the download link
 * and the SHA-256. Zero dependencies. Without a section for the
 * version it still posts, with the link and the hash only.
 *
 * Usage: node discord-desktop-post.mjs <version> [--dry-run]
 * Env:   DISCORD_WEBHOOK_URL — the #announcements webhook
 *        SHA256              — of bosun-setup-<version>.exe
 * --dry-run prints the payload and posts nothing.
 */
import { notesFor } from './desktop-release-notes.mjs';

const version = process.argv[2];
const dryRun = process.argv.includes('--dry-run');
const webhook = process.env.DISCORD_WEBHOOK_URL;
const sha256 = process.env.SHA256 ?? '';
if (!version) throw new Error('usage: discord-desktop-post.mjs <version> [--dry-run]');
if (!webhook && !dryRun) throw new Error('DISCORD_WEBHOOK_URL is not set');

const releaseUrl = `https://github.com/MightyOwl4/star-citizen-bosun/releases/tag/${version}`;
const notes = notesFor(version);

// the tail is never trimmed: the download and the hash must survive
const tail =
  `Download: [bosun-setup-${version}.exe](${releaseUrl})` +
  (sha256 ? `\n\n**SHA-256**\n\`\`\`\n${sha256}\n\`\`\`` : '');

// Discord caps an embed description at 4096
const LIMIT = 3800 - tail.length;
let body = notes?.body
  ? notes.body.replace(/^###\s+(.+)$/gm, '**$1**')
  : 'The Windows companion app — hotkey/file refinery capture straight into your ledger.';
if (body.length > LIMIT) {
  body = body.slice(0, LIMIT).replace(/\s+\S*$/, '') + `\n\n… trimmed — [full notes](${releaseUrl})`;
}

const title = notes?.title ? `Bosun desktop ${version} — ${notes.title}` : `Bosun desktop ${version}`;
const payload = {
  embeds: [
    {
      title,
      url: releaseUrl,
      description: `${body}\n\n${tail}`,
      color: 0xd97706, // Bosun amber
      footer: { text: 'sc-bosun.space' },
    },
  ],
};

if (dryRun) {
  console.log(JSON.stringify(payload, null, 2));
} else {
  const res = await fetch(webhook, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Discord webhook responded ${res.status}: ${await res.text()}`);
  console.log(`posted ${title} to Discord`);
}
