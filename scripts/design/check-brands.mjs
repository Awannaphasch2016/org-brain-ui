// Brand check. Runs before every build (package.json "prebuild") and in CI.
//
// Every brand file in src/brand must:
//   - set all colour roles, as #rrggbb, and the fonts, mark, radius and rule;
//   - give body text (foreground on background) at least 4.5:1 contrast (WCAG AA);
//   - keep primary apart from every status colour, so the main action never reads as a status.
//
// Run: node scripts/design/check-brands.mjs
import fs from "node:fs";
import path from "node:path";
import { ROOT, error, finish, hexToRgb, info } from "./lib.mjs";

const ROLES = [
  "background", "surface", "foreground", "primary", "primary-foreground", "muted", "muted-foreground",
  "accent", "accent-foreground", "border", "input", "destructive", "danger-soft", "success", "success-soft",
  "warning", "warning-soft", "info-soft", "attention",
];
const STATUS = ["destructive", "success", "warning", "attention"];
const MIN_BODY_CONTRAST = 4.5;

function luminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const lin = (c) => {
    const x = c / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const dir = path.join(ROOT, "src/brand");
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));
if (!files.length) error("src/brand has no brand files.");
for (const file of files) {
  const where = `src/brand/${file}`;
  const brand = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
  const color = brand.color ?? {};
  for (const role of ROLES) {
    if (!/^#[0-9a-f]{6}$/i.test(color[role] ?? "")) error(`${where}: colour "${role}" must be #rrggbb (is ${JSON.stringify(color[role])}).`);
  }
  for (const role of Object.keys(color)) if (!ROLES.includes(role)) error(`${where}: "${role}" is not a colour role.`);
  for (const k of ["conversation", "interface", "exact"]) if (!brand.font?.[k]) error(`${where}: font.${k} is missing.`);
  if (!brand.mark?.name) error(`${where}: mark.name is missing.`);
  if (brand.mark?.logo && !fs.existsSync(path.join(ROOT, "public", brand.mark.logo))) error(`${where}: mark.logo ${brand.mark.logo} is not a file in public/.`);
  if (!brand.radius) error(`${where}: radius is missing.`);
  if (!brand.rule?.weight || !ROLES.includes(brand.rule?.color)) error(`${where}: rule needs a weight and a colour role.`);
  if (color.foreground && color.background) {
    const ratio = contrast(color.foreground, color.background);
    if (ratio < MIN_BODY_CONTRAST) error(`${where}: body text contrast is ${ratio.toFixed(2)}:1 (foreground ${color.foreground} on background ${color.background}); it must be at least ${MIN_BODY_CONTRAST}:1.`);
    else info(`${where}: body text contrast ${ratio.toFixed(2)}:1.`);
  }
  for (const s of STATUS) {
    if (color.primary && color[s] && color.primary.toLowerCase() === color[s].toLowerCase()) error(`${where}: primary (${color.primary}) equals the status colour "${s}".`);
  }
}
finish("Brands");
