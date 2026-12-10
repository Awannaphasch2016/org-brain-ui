// Shared helpers for the design checks (Figma provenance and design tokens).
// No dependencies: Node 22+ (global fetch).
import fs from "node:fs";
import path from "node:path";

export const ROOT = path.resolve(import.meta.dirname, "../..");
export const CONFIG_PATH = path.join(ROOT, "design/figma.json");

export function readConfig() {
  return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
}

let failed = false;
const summary = [];

/** GitHub Actions annotations; plain text locally. */
export function error(msg) {
  failed = true;
  console.log(process.env.GITHUB_ACTIONS ? `::error::${msg.replace(/\n/g, "%0A")}` : `ERROR: ${msg}`);
}
export function warning(msg) {
  console.log(process.env.GITHUB_ACTIONS ? `::warning::${msg.replace(/\n/g, "%0A")}` : `WARNING: ${msg}`);
}
export function info(msg) {
  console.log(msg);
}
export function addSummary(md) {
  summary.push(md);
}
export function finish(title) {
  const out = process.env.GITHUB_STEP_SUMMARY;
  if (out && summary.length) fs.appendFileSync(out, `### ${title}\n\n${summary.join("\n")}\n\n`);
  if (failed) process.exitCode = 1;
}

/** Figma REST API. The token needs file_content:read and file_versions:read. */
export async function figma(apiPath) {
  const token = process.env.FIGMA_TOKEN;
  if (!token) {
    throw new Error(
      "FIGMA_TOKEN is not set. Add a Figma personal access token (scopes: file_content:read, file_versions:read) " +
        "as the repository Actions secret FIGMA_TOKEN. Pull requests from forks never receive secrets, so this check cannot run for them.",
    );
  }
  const url = apiPath.startsWith("http") ? apiPath : `https://api.figma.com/v1${apiPath}`;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { "X-Figma-Token": token } });
    if (res.ok) return res.json();
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      await new Promise((r) => setTimeout(r, attempt * 5000));
      continue;
    }
    const body = (await res.text()).slice(0, 300);
    throw new Error(`Figma API ${new URL(url).pathname}: HTTP ${res.status} ${body}`);
  }
}

// ---- colours ---------------------------------------------------------------

/** "#rrggbb" from 0..1 channels. */
export function toHex({ r, g, b }) {
  return "#" + [r, g, b].map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, "0")).join("");
}

export function hexToRgb(hex) {
  return { r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) };
}

/** Largest per-channel difference between two "#rrggbb" colours, in 0..255 units. */
export function channelDelta(a, b) {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return Math.max(Math.abs(x.r - y.r), Math.abs(x.g - y.g), Math.abs(x.b - y.b));
}

/** CSS colour value (oklch(), #hex) to "#rrggbb" sRGB, as browsers render it (gamut-clipped). */
export function cssColorToHex(value) {
  const v = value.trim();
  const hex = v.match(/^#([0-9a-f]{6})$/i);
  if (hex) return `#${hex[1].toLowerCase()}`;
  const m = v.match(/^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)\s*\)$/i);
  if (!m) return null;
  const L = Number(m[1]) / (m[2] ? 100 : 1);
  const C = Number(m[3]);
  const h = (Number(m[4]) * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s,
  ];
  const enc = (x) => {
    const c = Math.min(1, Math.max(0, x));
    return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  };
  const [r, g, bb] = lin.map(enc);
  return toHex({ r, g, b: bb });
}

/** Custom properties declared in the first `selector { … }` block of a CSS file. */
export function cssVariables(css, selector) {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) return {};
  const block = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries([...block.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}
