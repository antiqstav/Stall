// Run the app in demo mode (sample data, one-tap demo sign-in, a local
// throwaway database) even when .env.local is set up for Supabase, so you can
// try changes without touching real data.
//   npm run dev:demo            (port 3000)
//   npm run dev:demo -- -p 3001
import { spawn } from "node:child_process";

const env = { ...process.env, STALL_MODE: "demo", DATABASE_URL: "" };
// An empty DATABASE_URL is kept as-is (Next.js never overrides a variable that's
// already set), so Stall falls back to its embedded database in data/pglite-demo.
delete env.STALL_AUTH;

const child = spawn("npx", ["next", "dev", ...process.argv.slice(2)], { env, stdio: "inherit", shell: process.platform === "win32" });
child.on("exit", (code) => process.exit(code ?? 0));
