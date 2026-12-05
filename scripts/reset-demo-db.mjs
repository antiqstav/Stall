// Deletes the DEMO database (embedded PGlite folder) so the next start
// re-creates it with fictional sample data. It only ever touches the demo
// folder; your Supabase database is never affected.
import fs from "node:fs";
import path from "node:path";

const target = path.resolve(process.cwd(), process.env.DEMO_PGLITE_DIR ?? "data/pglite-demo");
if (!path.basename(target).includes("demo")) {
  console.error(`Refusing: ${target} does not look like the demo database (its folder name must contain "demo").`);
  process.exit(1);
}
if (fs.existsSync(target)) {
  fs.rmSync(target, { recursive: true, force: true });
  console.log(`Removed ${target}. Sample data is re-created the next time the app starts in demo mode.`);
} else {
  console.log(`Nothing to remove at ${target}.`);
}
