/**
 * The desktop app's release notes for one version, read from
 * desktop/CHANGELOG.md: the section whose heading starts with the
 * version ("## 0.4.1" or "## 0.4.1 — A title"), up to the next "## ".
 * Zero dependencies.
 *
 * As a script it prints the section's body (nothing, exit 0, when the
 * version has no section — a release must not fail for missing notes):
 *   node desktop-release-notes.mjs <version>
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const CHANGELOG = new URL('../../desktop/CHANGELOG.md', import.meta.url);

/** HTML comments out, repeated until nothing changes: one pass can
 *  leave a new "<!--" behind where a comment sat inside another's
 *  opening mark. */
function withoutComments(text) {
  let before;
  do {
    before = text;
    text = text.replace(/<!--[\s\S]*?-->/g, '');
  } while (text !== before);
  return text;
}

/** → { title: string | null, body: string } or null when absent */
export function notesFor(version, markdown = readFileSync(CHANGELOG, 'utf8')) {
  const lines = withoutComments(markdown.replace(/\r\n/g, '\n')).split('\n');
  const isHead = (l) => /^##\s/.test(l);
  const start = lines.findIndex((l) => {
    const m = /^##\s+(\S+)/.exec(l);
    return m !== null && m[1] === version;
  });
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(isHead);
  const body = (end === -1 ? rest : rest.slice(0, end)).join('\n').trim();
  const title = /^##\s+\S+\s+[—–-]\s+(.+)$/.exec(lines[start])?.[1].trim() ?? null;
  return { title, body };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const version = process.argv[2];
  if (!version) throw new Error('usage: desktop-release-notes.mjs <version>');
  const notes = notesFor(version);
  if (notes === null) console.error(`no section for ${version} in desktop/CHANGELOG.md`);
  else process.stdout.write(notes.body + '\n');
}
