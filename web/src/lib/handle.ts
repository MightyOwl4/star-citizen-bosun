/**
 * The handle — the one name of an account that other players see: on
 * share links ("shared stock by …") and in an organisation's roster.
 * The player chooses it (066, migration 00118); the rule here is the
 * database trigger's, said before the round trip.
 */
export const HANDLE_MIN = 2;
export const HANDLE_MAX = 32;

/** what the database will store: inner runs of white space become one
 * space, the ends are trimmed */
export function tidyHandle(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** why this text cannot be a handle, or null when it can */
export function handleProblem(text: string): string | null {
  const handle = tidyHandle(text);
  // code points, as char_length counts them
  const length = [...handle].length;
  if (length < HANDLE_MIN || length > HANDLE_MAX) return `A handle is ${HANDLE_MIN} to ${HANDLE_MAX} characters.`;
  if (/\p{Cc}/u.test(handle)) return 'A handle is plain text on one line.';
  return null;
}

/** the one sentence of advice, wherever a handle is asked for */
export const HANDLE_ADVICE = 'We suggest your in-game name or a nickname rather than your real name.';
