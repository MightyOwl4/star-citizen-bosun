/**
 * Posts a web release to the Discord #announcements channel via
 * webhook. Zero dependencies: Node 24 type-stripping imports the
 * changelog TS module directly, so the message always carries the
 * same notes the tagged build ships in its /changelog page.
 *
 * Usage: node discord-release-post.mjs <version>   (bare semver)
 * Env:   DISCORD_WEBHOOK_URL — the #announcements webhook.
 */
import { CHANGELOG } from '../../web/src/changelog.ts';

const version = process.argv[2];
const webhook = process.env.DISCORD_WEBHOOK_URL;
if (!version) throw new Error('usage: discord-release-post.mjs <version>');
if (!webhook) throw new Error('DISCORD_WEBHOOK_URL is not set');

const entry = CHANGELOG.find((e) => e.version === version);

// Discord embed description cap is 4096; stay under it and point at
// the changelog page when the notes run long.
const LIMIT = 3800;
const changelogUrl = `https://sc-bosun.space/changelog#v${version}`;

let description = '';
if (entry) {
  const parts = [];
  for (const section of entry.sections) {
    const lines = [];
    if (section.heading) lines.push(`**${section.heading}**`);
    for (const item of section.items) lines.push(`- ${item}`);
    parts.push(lines.join('\n'));
  }
  description = parts.join('\n\n');
  if (description.length > LIMIT) {
    description =
      description.slice(0, LIMIT).replace(/\s+\S*$/, '') +
      `\n\n… trimmed — [full notes](${changelogUrl})`;
  }
} else {
  description = `Release notes: ${changelogUrl}`;
}

const title = entry?.title
  ? `Bosun web ${version} — ${entry.title}`
  : `Bosun web ${version}`;

const res = await fetch(webhook, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    embeds: [
      {
        title,
        url: changelogUrl,
        description,
        color: 0xd97706, // Bosun amber
        // no embed timestamp: it renders in the viewer's timezone
        // ("Today at 03:00" for a midnight-UTC date) and the message
        // header already carries the real post time
        footer: { text: 'sc-bosun.space' },
      },
    ],
  }),
});
if (!res.ok) {
  throw new Error(`Discord webhook responded ${res.status}: ${await res.text()}`);
}
console.log(`posted ${title} to Discord`);
