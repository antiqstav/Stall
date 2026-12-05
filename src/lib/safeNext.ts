/**
 * Where to send someone after an email link. Only same-site paths are allowed.
 *
 * `raw` is either a relative path ("/b/123") or, from the Supabase email
 * templates, the full redirect URL we asked for ("https://site/auth/callback?next=%2Fb%2F123").
 * In that case the inner `next` is used. Anything off-site falls back to "/".
 */
export function safeNext(raw: string | null | undefined, origin: string): string {
  const fallback = "/";
  if (!raw) return fallback;
  let path = raw;
  if (!raw.startsWith("/")) {
    let u: URL;
    try {
      u = new URL(raw);
    } catch {
      return fallback;
    }
    if (u.origin !== origin) return fallback;
    path = u.pathname === "/auth/callback" ? (u.searchParams.get("next") ?? fallback) : u.pathname + u.search;
  }
  // Relative, same-site only: no "//host", no "/\host", no nested callback loops.
  if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\") || path.startsWith("/auth/callback")) return fallback;
  return path;
}
