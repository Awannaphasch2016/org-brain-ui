// Figma provenance check.
//
// design/figma.json records the Figma file and the saved Figma version that the
// code in this commit matches. This check verifies that the version exists in the
// file's version history and, for pull requests that change the UI, that Figma has
// not changed since that version (so the PR's code and Figma agree when it merges).
//
// Run: FIGMA_TOKEN=… node scripts/design/check-figma-provenance.mjs
// In CI, BASE_SHA (the pull request base) decides whether the PR changes the UI.
import { execFileSync } from "node:child_process";
import { addSummary, error, figma, finish, info, readConfig, warning } from "./lib.mjs";

/** Paths whose changes affect what users see, so they must match Figma. */
const UI_PATHS = [/^src\//, /^public\//, /^design\//];

function changedFiles() {
  const base = process.env.BASE_SHA;
  if (!base) return null;
  const out = execFileSync("git", ["diff", "--name-only", `${base}...HEAD`], { encoding: "utf8" });
  return out.split("\n").filter(Boolean);
}

async function findVersion(fileKey, id) {
  let url = `/files/${fileKey}/versions?page_size=50`;
  let latest = null;
  for (let page = 0; url && page < 20; page++) {
    const res = await figma(url);
    latest ??= res.versions[0] ?? null;
    const hit = res.versions.find((v) => v.id === id);
    if (hit) return { hit, latest };
    url = res.pagination?.next_page ?? null;
  }
  return { hit: null, latest };
}

async function main() {
  const cfg = readConfig();
  const { fileKey, version } = cfg;
  const link = `https://www.figma.com/design/${fileKey}`;

  const meta = await figma(`/files/${fileKey}?depth=1`);
  const { hit, latest } = await findVersion(fileKey, version);
  const lastModified = new Date(meta.lastModified);

  if (!hit) {
    error(`design/figma.json names Figma version ${version}, which is not in the version history of ${link}.`);
    return;
  }

  const files = changedFiles();
  const uiChanged = files === null ? true : files.some((f) => UI_PATHS.some((re) => re.test(f)));
  const strict = process.env.GITHUB_EVENT_NAME === "pull_request" ? uiChanged : false;

  const unsaved = lastModified > new Date(latest.created_at);
  const ahead = latest.id !== version;

  addSummary(
    [
      "| | |",
      "|---|---|",
      `| Figma file | [${meta.name}](${link}) (\`${fileKey}\`) |`,
      `| Version this commit matches | \`${version}\` (saved ${hit.created_at}) |`,
      `| Latest saved Figma version | \`${latest.id}\` (saved ${latest.created_at}) |`,
      `| Figma last edited | ${meta.lastModified} |`,
      `| Pull request changes the UI | ${files === null ? "n/a" : uiChanged ? "yes" : "no"} |`,
    ].join("\n"),
  );

  if (!ahead && !unsaved) {
    info(`OK: the code matches Figma version ${version}, and Figma has not changed since.`);
    return;
  }

  const why = unsaved
    ? `Figma was edited at ${meta.lastModified}, after its latest saved version (${latest.id}, ${latest.created_at}). ` +
      "Figma saves a version a while after editing stops; re-run this check once it has."
    : `Figma has a newer saved version (${latest.id}, ${latest.created_at}) than the one this commit records (${version}).`;
  const fix =
    "Make the code and Figma match, then set \"version\" in design/figma.json to Figma's latest saved version, " +
    "taken only once that version was saved at or after Figma's last edit. If design tokens changed, update the token snapshot too.";

  if (strict) error(`${why}\n${fix}`);
  else warning(`${why} This run does not block on it, because ${files === null ? "it is not a pull request" : "the pull request does not change the UI"}.`);
}

/**
 * Brand values taken from another Figma file (design/figma.json "brands") record that
 * file and a saved version of it. That version must exist; the file is a design
 * working file, so later edits to it only warn.
 */
async function brandSources() {
  const { brands = {}, screens = {} } = readConfig();
  for (const [name, b] of [...Object.entries(brands), ...Object.entries(screens).map(([k, v]) => [`screen ${k}`, v])]) {
    if (name.startsWith("$") || !b.fileKey) continue;
    const { hit, latest } = await findVersion(b.fileKey, b.version);
    if (!hit) {
      error(`design/figma.json: ${name} names Figma version ${b.version}, which is not in the version history of https://www.figma.com/design/${b.fileKey}.`);
      continue;
    }
    addSummary(`| ${name} | \`${b.fileKey}\` version \`${b.version}\` (saved ${hit.created_at})${b.mode ? `, mode "${b.mode}"` : ""} |`);
    if (latest && latest.id !== b.version) warning(`${name}: its Figma file has a newer saved version (${latest.id}) than the one its values come from (${b.version}).`);
  }
}

try {
  await main();
  await brandSources();
} catch (e) {
  error(e.message);
}
finish("Figma provenance");
