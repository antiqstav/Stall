/**
 * Privacy-conscious structured logging. Only pass event names, ids and
 * non-sensitive metadata. Never log access codes, emails, tokens, passwords,
 * request bodies or precise user coordinates.
 */
const REDACT_KEYS = /code|email|password|token|secret|lat|lng|cookie|authorization/i;

function scrub(meta: Record<string, unknown> = {}) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) out[k] = REDACT_KEYS.test(k) ? "[redacted]" : v;
  return out;
}

export const log = {
  info(event: string, meta?: Record<string, unknown>) {
    if (process.env.NODE_ENV === "test") return;
    console.log(JSON.stringify({ level: "info", event, ...scrub(meta), at: new Date().toISOString() }));
  },
  error(event: string, err: unknown, meta?: Record<string, unknown>) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(JSON.stringify({ level: "error", event, message, ...scrub(meta), at: new Date().toISOString() }));
  },
};
