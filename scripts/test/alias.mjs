// Lets `node --test` load the app's TypeScript modules: maps the "@/" path alias to src/
// and resolves extensionless relative imports to .ts/.tsx, as Next.js does.
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const src = fileURLToPath(new URL("../../src/", import.meta.url));
const exts = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

registerHooks({
  resolve(specifier, context, next) {
    let base = null;
    if (specifier.startsWith("@/")) base = src + specifier.slice(2);
    else if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) base = fileURLToPath(new URL(specifier, context.parentURL));
    if (base) {
      for (const e of exts) {
        const p = base + e;
        if (existsSync(p) && !p.endsWith("/")) {
          try {
            return next(pathToFileURL(p).href, context);
          } catch {}
        }
      }
    }
    return next(specifier, context);
  },
});
