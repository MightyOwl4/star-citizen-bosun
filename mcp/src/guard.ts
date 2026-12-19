// The tool boundary (security audit 2026-12-18, F-34 / SVC-12): how long
// an argument may be, and what a failure may say to the client.
//
// A client is somebody's AI chat. What a tool throws must never carry
// what the database said — table names, column names, policy text —
// so a failure answers with one fixed sentence and the detail goes to
// the server's own log (`wrangler tail` on the Worker, stderr on stdio).

/** Longest name, name fragment or uuid a tool takes. The longest name
 * in the game data is well under half of this; a uuid is 36. */
export const MAX_TEXT = 200;

/** Most per-slot inputs craft_outcome takes — no blueprint comes close. */
export const MAX_SLOT_INPUTS = 32;

/** Longest timestamp argument (an ISO 8601 instant with offset is 35). */
export const MAX_TIMESTAMP = 40;

/** Largest request body the Worker reads. A tool call is a few hundred
 * bytes, an initialize a couple of thousand. */
export const MAX_BODY_BYTES = 64 * 1024;

export const text = (value: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(value, null, 1) }],
});

/** A failure whose message was written for the client and says nothing
 * about the inside: it is shown as it is. Everything else is not. */
export class PublicError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PublicError';
  }
}

export const GENERIC_FAILURE =
  'The Bosun Catalog could not answer this just now — a read behind the tool failed. Try again in a moment. Nothing about the failure is shown here; it is in the server log.';

type Log = (line: string) => void;

/** One line for the server's log. Never the arguments (they are the
 * player's question) and never a token — neither is on an error. */
export function describeFailure(tool: string, e: unknown): string {
  const err = e instanceof Error ? e : new Error(String(e));
  const extra = e as { status?: unknown; detail?: unknown };
  return JSON.stringify({
    at: 'bosun-mcp',
    tool,
    error: err.name,
    message: err.message,
    ...(typeof extra?.status === 'number' ? { status: extra.status } : {}),
    ...(typeof extra?.detail === 'string' ? { detail: extra.detail } : {}),
  });
}

/** Run a tool. Its value is the answer; a PublicError is an answer too;
 * anything else is logged here and answered with the fixed sentence. */
export async function guarded(
  tool: string,
  fn: () => Promise<unknown>,
  log: Log = (line) => console.error(line),
) {
  try {
    return text(await fn());
  } catch (e) {
    if (e instanceof PublicError) return { ...text({ error: e.message }), isError: true };
    log(describeFailure(tool, e));
    return { content: [{ type: 'text' as const, text: GENERIC_FAILURE }], isError: true };
  }
}
