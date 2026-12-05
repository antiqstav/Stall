// Grants or removes the moderator role for an existing account (by email).
// Usage: node --env-file=.env.local scripts/set-role.mjs <email> <moderator|member>
// Uses DATABASE_URL (your Supabase connection string). The person must have
// signed in at least once so their Stall profile exists.
import postgres from "postgres";

const [email, role] = process.argv.slice(2);
if (!email || !["moderator", "member"].includes(role ?? "")) {
  console.error("Usage: node --env-file=.env.local scripts/set-role.mjs <email> <moderator|member>");
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set. Run with --env-file=.env.local, or set it in your shell.");
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 1 });
try {
  const rows = await sql`
    UPDATE users SET role = ${role}, updated_at = ${new Date().toISOString()}
     WHERE lower(email) = lower(${email.trim()}) AND deleted_at IS NULL AND is_demo = 0
     RETURNING id`;
  if (rows.length === 0) {
    console.error("No active account with that email. Sign in to Stall once with it first, then rerun.");
    process.exitCode = 1;
  } else {
    console.log(`Set role "${role}" for that account. It applies on their next request.`);
  }
} finally {
  await sql.end();
}
