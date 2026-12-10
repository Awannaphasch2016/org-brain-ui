// Design token check.
//
// design/figma.json holds a snapshot of the Figma colour variables (name, variable
// id, sRGB value) at the recorded Figma version. Two checks use it:
//
//   --css    the snapshot matches the code: src/app/globals.css (:root) and, for
//            tokens mapped to it, the Tailwind palette. No Figma access needed.
//   --figma  the snapshot matches Figma at the recorded version. Figma's variables
//            API needs an Enterprise-only scope, so this reads the file instead:
//            every paint bound to a variable carries that variable's resolved colour.
//
// With no flag, both run. Run: [FIGMA_TOKEN=…] node scripts/design/check-design-tokens.mjs [--css|--figma]
import fs from "node:fs";
import path from "node:path";
import { ROOT, addSummary, channelDelta, cssColorToHex, cssVariables, error, figma, finish, info, readConfig, toHex, warning } from "./lib.mjs";

/** Allowed rounding difference per channel (0..255). */
const TOLERANCE = 1;

function codeValue(name, token, rootVars, tailwind) {
  if (token.code?.startsWith("tailwind:")) {
    const key = `color-${token.code.slice("tailwind:".length)}`;
    return { source: `Tailwind --${key}`, value: tailwind[key] };
  }
  return { source: `globals.css --${name}`, value: rootVars[name] };
}

function checkCss(cfg) {
  const css = fs.readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");
  const rootVars = cssVariables(css, ":root");
  const twPath = path.join(ROOT, "node_modules/tailwindcss/theme.css");
  const tailwind = fs.existsSync(twPath) ? cssVariables(fs.readFileSync(twPath, "utf8"), "@theme default") : {};
  const { variables, codeOnly = [] } = cfg.tokens;
  const rows = ["| Token | Figma | Code | Source |", "|---|---|---|---|"];

  for (const [name, token] of Object.entries(variables)) {
    const { source, value } = codeValue(name, token, rootVars, tailwind);
    if (value === undefined) {
      if (token.code?.startsWith("tailwind:") && !Object.keys(tailwind).length) error(`${source}: node_modules/tailwindcss is missing; run npm ci first.`);
      else error(`Figma token "${name}" has no counterpart in the code (${source}). Add it to the code, or map it with "code" in design/figma.json.`);
      continue;
    }
    const hex = cssColorToHex(value);
    if (!hex) {
      error(`${source} is "${value}", which this check cannot convert (supported: oklch(), #rrggbb).`);
      continue;
    }
    const delta = channelDelta(hex, token.hex);
    rows.push(`| ${name} | \`${token.hex}\` | \`${hex}\` | ${source}${delta > TOLERANCE ? " **differs**" : ""} |`);
    if (delta > TOLERANCE) error(`Token "${name}" differs: Figma ${token.hex}, code ${hex} (${source} = ${value}).`);
  }

  const mapped = new Set(Object.keys(variables));
  for (const [name, value] of Object.entries(rootVars)) {
    if (!cssColorToHex(value) || mapped.has(name) || codeOnly.includes(name)) continue;
    error(`globals.css defines colour --${name}, which is not in Figma. Add it as a Figma variable (and to the snapshot), or list it in tokens.codeOnly in design/figma.json.`);
  }
  addSummary(rows.join("\n"));
  info(`Checked ${Object.keys(variables).length} Figma tokens against the code.`);
}

async function checkFigma(cfg) {
  const { fileKey, version } = cfg;
  const file = await figma(`/files/${fileKey}?version=${version}`);
  const seen = new Map(); // variable id -> Map(hex -> count)
  const walk = (node) => {
    for (const key of ["fills", "strokes"]) {
      for (const p of node[key] ?? []) {
        const id = p.boundVariables?.color?.id;
        if (!id || !p.color) continue;
        if (!seen.has(id)) seen.set(id, new Map());
        const hex = toHex(p.color);
        seen.get(id).set(hex, (seen.get(id).get(hex) ?? 0) + 1);
      }
    }
    for (const c of node.children ?? []) walk(c);
  };
  walk(file.document);

  const byId = new Map(Object.entries(cfg.tokens.variables).map(([name, t]) => [t.id, { name, ...t }]));
  for (const [id, counts] of seen) {
    const token = byId.get(id);
    const [hex, n] = [...counts].sort((a, b) => b[1] - a[1])[0];
    if (!token) {
      error(`Figma variable ${id} (colour ${hex}, used ${n}×) is not in the token snapshot in design/figma.json.`);
      continue;
    }
    if (counts.size > 1) warning(`Figma variable "${token.name}" resolves to several colours (${[...counts].map(([h, c]) => `${h}×${c}`).join(", ")}); using the most common.`);
    if (channelDelta(hex, token.hex) > TOLERANCE) error(`Token "${token.name}" differs: snapshot ${token.hex}, Figma version ${version} ${hex}. Update the snapshot and the code together.`);
  }
  for (const [id, t] of byId) if (!seen.has(id)) warning(`Token "${t.name}" (${id}) is not used by any layer in Figma, so its value cannot be verified there.`);
  info(`Checked ${seen.size} Figma variables at version ${version} against the snapshot.`);
}

const args = new Set(process.argv.slice(2));
const all = !args.has("--css") && !args.has("--figma");
try {
  const cfg = readConfig();
  if (all || args.has("--css")) checkCss(cfg);
  if (all || args.has("--figma")) await checkFigma(cfg);
} catch (e) {
  error(e.message);
}
finish("Design tokens");
