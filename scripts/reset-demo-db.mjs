// Deletes the DEMO database so the next server start re-creates it with the
// fictional sample data. It refuses to touch anything that is not the demo
// database, so it can never wipe a connected (real) database.
import fs from "node:fs";
import path from "node:path";

const target = path.resolve(process.cwd(), process.env.DEMO_DATABASE_PATH ?? "data/stall-demo.sqlite");
if (!path.basename(target).includes("demo")) {
  console.error(`Refusing: ${target} does not look like a demo database (its file name must contain "demo").`);
  process.exit(1);
}
let removed = 0;
for (const suffix of ["", "-wal", "-shm"]) {
  const file = target + suffix;
  if (fs.existsSync(file)) {
    fs.rmSync(file);
    removed++;
  }
}
console.log(removed ? `Removed ${target}. Sample data is re-created the next time the app starts in demo mode.` : `Nothing to remove at ${target}.`);
