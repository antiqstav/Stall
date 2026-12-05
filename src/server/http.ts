import "server-only";
import type { z } from "zod";
import { fieldErrors } from "@/domain/validation";
import { getConfig } from "./config";
import { AppError, badRequest, forbidden } from "./errors";
import { withRequestContext } from "./auth";
import { log } from "./log";
import { ensureDemoSeeded } from "./seed";

let booted: Promise<void> | null = null;
function boot() {
  if (!booted) {
    booted = ensureDemoSeeded();
    booted.catch(() => (booted = null));
  }
  return booted;
}
/** Test helper. */
export function resetBootForTests() {
  booted = null;
}

type Handler<C> = (req: Request, ctx: C) => Promise<Response> | Response;

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * CSRF defense for cookie-authenticated mutations: SameSite=Lax cookies plus a
 * strict same-origin check on the Origin (or Sec-Fetch-Site) header.
 */
export function assertSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (origin) {
    const allowed = new Set<string>();
    const cfg = getConfig();
    if (cfg.appUrl) allowed.add(new URL(cfg.appUrl).host);
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    if (host) allowed.add(host);
    let originHost = "";
    try {
      originHost = new URL(origin).host;
    } catch {
      /* fallthrough */
    }
    if (!allowed.has(originHost)) throw forbidden("Cross-site request blocked.");
    return;
  }
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") throw forbidden("Cross-site request blocked.");
}

export function route<C = unknown>(handler: Handler<C>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    const { ctx: reqCtx, result } = withRequestContext(req, async () => {
      try {
        await boot();
        if (MUTATING.has(req.method)) assertSameOrigin(req);
        return await handler(req, ctx);
      } catch (err) {
        return errorResponse(err, req);
      }
    });
    const res = await result;
    if (!reqCtx.setCookies.length) return res;
    // Refreshed or cleared auth cookies from Supabase.
    const out = new Response(res.body, res);
    for (const c of reqCtx.setCookies) out.headers.append("Set-Cookie", c);
    out.headers.set("Cache-Control", "private, no-store");
    return out;
  };
}

export function errorResponse(err: unknown, req?: Request): Response {
  if (err instanceof AppError) {
    const headers: Record<string, string> = { "Cache-Control": "no-store" };
    const retry = (err.details as { retryAfterSec?: number } | undefined)?.retryAfterSec;
    if (err.status === 429 && retry) headers["Retry-After"] = String(retry);
    return Response.json({ error: { code: err.code, message: err.message, details: err.details ?? null } }, { status: err.status, headers });
  }
  log.error("unhandled_route_error", err, { path: req ? new URL(req.url).pathname : undefined, method: req?.method });
  return Response.json(
    { error: { code: "server_error", message: "Something went wrong on our side. Your input is still here — please try again." } },
    { status: 500, headers: { "Cache-Control": "no-store" } },
  );
}

export function json(data: unknown, init: { status?: number; headers?: Record<string, string> } = {}) {
  return Response.json(data, { status: init.status ?? 200, headers: { "Cache-Control": "no-store", ...init.headers } });
}

export async function parseJson<S extends z.ZodType>(req: Request, schema: S): Promise<z.output<S>> {
  const text = await req.text();
  if (text.length > 64_000) throw badRequest("Request is too large.");
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    throw badRequest("Request body must be JSON.");
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    const fields = fieldErrors(result.error);
    throw badRequest(Object.values(fields)[0] ?? "Please check the form.", { fields });
  }
  return result.data;
}
