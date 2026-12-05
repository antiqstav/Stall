/** Errors that map to honest HTTP responses. Messages are safe to show users. */
export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const unauthorized = () => new AppError(401, "unauthorized", "Please sign in to continue.");
export const forbidden = (msg = "You don't have permission to do that.") => new AppError(403, "forbidden", msg);
export const notFound = (what = "That bathroom") => new AppError(404, "not_found", `${what} couldn't be found.`);
export const badRequest = (msg: string, details?: unknown) => new AppError(400, "invalid", msg, details);
export const conflict = (code: string, msg: string, details?: unknown) => new AppError(409, code, msg, details);
export const tooMany = (retryAfterSec: number) =>
  new AppError(429, "rate_limited", "You're doing that a lot. Please wait a moment and try again.", { retryAfterSec });
