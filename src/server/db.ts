import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { getConfig } from "./config";
import { MIGRATIONS } from "./migrations";

/**
 * One async database API over two Postgres engines:
 *  - Supabase (or any Postgres) via `postgres` when DATABASE_URL is set;
 *  - PGlite (embedded Postgres) for demo mode and tests, so they need no setup.
 * Queries use `?` placeholders; they are rewritten to `$1, $2…` here.
 */

export type SqlValue = string | number | null;
type QueryResult<T> = { rows: T[]; count: number };
type Conn = { query<T>(sql: string, params: SqlValue[]): Promise<QueryResult<T>> };
type Driver = Conn & { transaction<T>(fn: (c: Conn) => Promise<T>): Promise<T>; close(): Promise<void> };

type Globals = { __stallDb?: { key: string; ready: Promise<Driver> } };
const g = globalThis as unknown as Globals;
const txStore = new AsyncLocalStorage<Conn>();

/** Rewrites `?` to `$n`, leaving quoted strings and dollar-quoted blocks alone. */
export function toPg(sql: string): string {
  let out = "";
  let n = 0;
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i];
    if (ch === "'" || ch === '"') {
      const close = sql.indexOf(ch, i + 1);
      const j = close < 0 ? sql.length : close + 1;
      out += sql.slice(i, j);
      i = j;
    } else if (ch === "$" && sql[i + 1] === "$") {
      const close = sql.indexOf("$$", i + 2);
      const j = close < 0 ? sql.length : close + 2;
      out += sql.slice(i, j);
      i = j;
    } else if (ch === "?") {
      out += `$${++n}`;
      i++;
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

// bigint (COUNT, SUM) and numeric (AVG) come back as strings by default.
const toNumber = (v: string) => Number(v);

async function openPglite(dir: string | null): Promise<Driver> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (dir) fs.mkdirSync(dir, { recursive: true });
  const pg = new PGlite(dir ?? undefined, { parsers: { 20: toNumber, 1700: toNumber } });
  const wrap = (q: { query: typeof pg.query }): Conn => ({
    async query<T>(sql: string, params: SqlValue[]) {
      const r = await q.query<T>(toPg(sql), params);
      return { rows: r.rows, count: r.affectedRows ?? 0 };
    },
  });
  return {
    ...wrap(pg),
    transaction: (fn) => pg.transaction((tx) => fn(wrap(tx))),
    close: () => pg.close(),
  };
}

async function openPostgres(url: string): Promise<Driver> {
  const { default: postgres } = await import("postgres");
  const numeric = { serialize: (x: number) => String(x), parse: toNumber };
  const sql = postgres(url, {
    // Supabase's transaction pooler doesn't support prepared statements.
    prepare: false,
    max: 5,
    idle_timeout: 20,
    onnotice: () => {},
    types: {
      int8: { to: 20, from: [20], ...numeric },
      numeric: { to: 1700, from: [1700], ...numeric },
    },
  });
  type Unsafe = Pick<typeof sql, "unsafe">;
  const wrap = (q: Unsafe): Conn => ({
    async query<T>(text: string, params: SqlValue[]) {
      const r = await q.unsafe(toPg(text), params);
      return { rows: [...r] as T[], count: r.count ?? 0 };
    },
  });
  return {
    ...wrap(sql),
    transaction: <T,>(fn: (c: Conn) => Promise<T>) => sql.begin((t) => fn(wrap(t))) as Promise<T>,
    close: () => sql.end({ timeout: 5 }),
  };
}

async function open(): Promise<Driver> {
  const cfg = getConfig();
  const driver = cfg.databaseUrl ? await openPostgres(cfg.databaseUrl) : await openPglite(cfg.pgliteDir);
  await migrate(driver);
  return driver;
}

/** Applies pending migrations under an advisory lock, so concurrent cold starts don't race. */
export async function migrate(d: Driver) {
  await d.transaction(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(7311001)", []);
    await c.query("CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL)", []);
    const done = new Set((await c.query<{ id: string }>("SELECT id FROM schema_migrations", [])).rows.map((r) => r.id));
    for (const m of MIGRATIONS) {
      if (done.has(m.id)) continue;
      for (const stmt of splitStatements(m.sql)) await c.query(stmt, []);
      await c.query("INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)", [m.id, new Date().toISOString()]);
    }
  });
}

/** Splits a migration into statements (the pooler runs one statement per query). */
function splitStatements(sql: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inDollar = false;
  for (let i = 0; i < sql.length; i++) {
    if (sql[i] === "$" && sql[i + 1] === "$") {
      inDollar = !inDollar;
      cur += "$$";
      i++;
      continue;
    }
    if (sql[i] === ";" && !inDollar) {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
      continue;
    }
    cur += sql[i];
  }
  if (cur.trim()) out.push(cur.trim());
  return out.filter((s) => !/^(--[^\n]*\n?\s*)+$/.test(s + "\n"));
}

function driver(): Promise<Driver> {
  const cfg = getConfig();
  const key = cfg.databaseUrl ?? `pglite:${cfg.pgliteDir ?? "memory"}`;
  if (!g.__stallDb || g.__stallDb.key !== key) {
    const prev = g.__stallDb;
    g.__stallDb = { key, ready: open() };
    // Don't keep a broken connection cached forever.
    g.__stallDb.ready.catch(() => {
      if (g.__stallDb?.key === key) g.__stallDb = undefined;
    });
    prev?.ready.then((d) => d.close()).catch(() => {});
  }
  return g.__stallDb.ready;
}

async function conn(): Promise<Conn> {
  return txStore.getStore() ?? (await driver());
}

/** Test helper: close and forget the current database. */
export async function closeDbForTests() {
  const cur = g.__stallDb;
  g.__stallDb = undefined;
  if (cur) await cur.ready.then((d) => d.close()).catch(() => {});
}

/**
 * Run `fn` in a transaction. Write transactions are serialized with a
 * transaction-scoped advisory lock (the same guarantee SQLite's single writer
 * gave): check-then-write logic inside can't interleave with another request.
 * Nested calls join the outer transaction.
 */
export async function tx<T>(fn: () => Promise<T>): Promise<T> {
  if (txStore.getStore()) return fn();
  const d = await driver();
  return d.transaction(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(7311002)", []);
    return txStore.run(c, fn);
  });
}

export async function one<T>(sql: string, ...params: SqlValue[]): Promise<T | undefined> {
  return (await (await conn()).query<T>(sql, params)).rows[0];
}
export async function all<T>(sql: string, ...params: SqlValue[]): Promise<T[]> {
  return (await (await conn()).query<T>(sql, params)).rows;
}
export async function run(sql: string, ...params: SqlValue[]): Promise<{ changes: number }> {
  return { changes: (await (await conn()).query(sql, params)).count };
}

const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";
/** Short, URL-safe, dash-free random id. */
export function newId(len = 12): string {
  const bytes = randomBytes(len);
  let out = "";
  for (let i = 0; i < len; i++) out += ALPHABET[bytes[i] % 36];
  return out;
}

let clockOverride: (() => Date) | null = null;
export function now(): Date {
  return clockOverride ? clockOverride() : new Date();
}
export function nowIso(): string {
  return now().toISOString();
}
/** Test helper. */
export function setClockForTests(fn: (() => Date) | null) {
  clockOverride = fn;
}

export const bool = (b: boolean | undefined | null) => (b ? 1 : 0);

/** Resolves a directory under the project for embedded data. */
export function projectPath(p: string) {
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), p);
}
