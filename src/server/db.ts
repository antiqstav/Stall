import "server-only";
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { getConfig } from "./config";
import { MIGRATIONS } from "./migrations";

type Globals = { __stallDb?: { path: string; db: DatabaseSync } };
const g = globalThis as unknown as Globals;

export type Params = Record<string, SQLInputValue> | SQLInputValue[];

function open(dbPath: string): DatabaseSync {
  if (dbPath !== ":memory:") fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  if (dbPath !== ":memory:") db.exec("PRAGMA journal_mode = WAL;");
  migrate(db);
  return db;
}

export function migrate(db: DatabaseSync) {
  db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
  const done = new Set(
    (db.prepare("SELECT id FROM schema_migrations").all() as { id: string }[]).map((r) => r.id),
  );
  for (const m of MIGRATIONS) {
    if (done.has(m.id)) continue;
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(m.sql);
      db.prepare("INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)").run(m.id, new Date().toISOString());
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }
}

export function getDb(): DatabaseSync {
  const { databasePath } = getConfig();
  if (!g.__stallDb || g.__stallDb.path !== databasePath) {
    g.__stallDb?.db.close();
    g.__stallDb = { path: databasePath, db: open(databasePath) };
  }
  return g.__stallDb.db;
}

/** Test helper: close and forget the current connection. */
export function closeDbForTests() {
  g.__stallDb?.db.close();
  g.__stallDb = undefined;
}

let txDepth = 0;
/**
 * Run `fn` in a write transaction. `fn` must be synchronous so no other request
 * can interleave; BEGIN IMMEDIATE also serializes against other processes.
 */
export function tx<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb();
  if (txDepth > 0) return fn(db);
  db.exec("BEGIN IMMEDIATE");
  txDepth++;
  try {
    const result = fn(db);
    db.exec("COMMIT");
    return result;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  } finally {
    txDepth--;
  }
}

export function one<T>(sql: string, ...params: SQLInputValue[]): T | undefined {
  return getDb().prepare(sql).get(...params) as T | undefined;
}
export function all<T>(sql: string, ...params: SQLInputValue[]): T[] {
  return getDb().prepare(sql).all(...params) as T[];
}
export function run(sql: string, ...params: SQLInputValue[]) {
  return getDb().prepare(sql).run(...params);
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
