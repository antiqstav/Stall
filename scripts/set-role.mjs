// Grants or removes the moderator role for an existing account (by email).
// Usage: node scripts/set-role.mjs <email> <moderator|member> [database path]
// Run it on the server that holds the database, with the app's DATABASE_PATH.
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const [email, role, dbArg] = process.argv.slice(2);
if (!email || !["moderator", "member"].includes(role ?? "")) {
  console.error("Usage: node scripts/set-role.mjs <email> <moderator|member> [database path]");
  process.exit(1);
}
const dbPath = path.resolve(process.cwd(), dbArg ?? process.env.DATABASE_PATH ?? "data/stall.sqlite");
const db = new DatabaseSync(dbPath);
const res = db
  .prepare("UPDATE users SET role = ? WHERE lower(email) = lower(?) AND deleted_at IS NULL AND is_demo = 0")
  .run(role, email.trim());
if (res.changes === 0) {
  console.error(`No active, non-demo account with that email in ${dbPath}.`);
  process.exit(1);
}
console.log(`Set role "${role}" for that account in ${dbPath}. It applies on the user's next request.`);
