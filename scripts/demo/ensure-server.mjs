/**
 * Makes sure the WeWebPlus dev server is running on DEMO_URL (default
 * http://localhost:3000), starting it in the background if needed, then
 * requests the main routes once so they are compiled before recording.
 */
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const BASE = process.env.DEMO_URL ?? "http://localhost:3000";

async function up() {
  try {
    const r = await fetch(BASE, { signal: AbortSignal.timeout(5000) });
    return r.ok;
  } catch {
    return false;
  }
}

if (!(await up())) {
  console.log("Starting the WeWebPlus dev server…");
  const child = spawn(process.execPath, [join(root, "node_modules", "next", "dist", "bin", "next"), "dev", "--port", new URL(BASE).port || "3000"], {
    cwd: root,
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.unref();
  const deadline = Date.now() + 180_000;
  while (!(await up())) {
    if (Date.now() > deadline) {
      console.error("The dev server did not start within 3 minutes.");
      process.exit(1);
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
}

console.log("Preparing pages (first run can take a minute)…");
const routes = [
  "/",
  "/waiting",
  "/projects/new",
  "/projects/warmup",
  "/projects/warmup/stages/intake",
  "/projects/warmup/documents/warmup",
  "/projects/warmup/inputs/warmup",
  "/projects/warmup/settings",
  "/preview/runtime.html",
];
for (const r of routes) {
  await fetch(BASE + r, { signal: AbortSignal.timeout(120_000) }).catch(() => {});
}
console.log(`Ready: ${BASE}`);
