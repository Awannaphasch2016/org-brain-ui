# Design checks (Figma ↔ code)

The UI must match the Figma file, and every deployed commit must say which Figma
version it matches. CI enforces both with `.github/workflows/design-checks.yml`,
which runs on pull requests to `master`, on pushes to `master`, and on demand.

## The record: `design/figma.json`

- `fileKey`: the Figma file (`UnYm6jsECQ5dH90Oxy7REe`, "org-brain-ui").
- `version`: the saved Figma version this commit matches, from the file's version history.
- `tokens`: a snapshot of the Figma colour variables at that version (name, variable id, sRGB value).
  It is the WeWebPlus brand. `figmaName` gives the Figma name where it differs (`attention` is `amber-dot` in Figma).
- `screens`: screens built from a design in another Figma file (the file, its saved version, the frames).
  The provenance check confirms each version exists.
- `brands`: where each brand file in `src/brand` takes its colours from. WeWebPlus uses `tokens`;
  Karant.ai records its own Figma file, saved version, collection and mode, with a snapshot of the values.

## Brands

A brand (org-brain `GLOSSARY.md`) is an organization's visual identity: colour roles,
typefaces, corner radius and rules. `src/brand/<brand>.json` holds each one, in the
shape of `Brand` in `src/domain/types.ts`. `globals.css` maps the CSS variables to
Tailwind tokens and sets no colour itself; the root layout writes the default brand
for the first paint, and `BrandProvider` writes the working organization's brand on
`<html>`. Until Org Brain serves `brand` on the organization, `brandOf` picks the file
by organization name. Components use roles (`bg-attention`, `text-warning`), never a
palette colour or a hex value, and never check which organization they are in.

Because the record is committed, the Figma version for any deployment is the
`version` in `design/figma.json` at the deployed commit.

## What CI checks

| Step | Fails when | Needs Figma access |
|---|---|---|
| Brands meet the brand rules (also `npm run build`) | a brand file lacks a role, font, radius or rule; body text (foreground on background) is below 4.5:1; or `primary` equals a status colour (destructive, success, warning, attention) | no |
| Design tokens match the code | a brand file's colour differs from its snapshot by more than 1/255 per channel, or `globals.css` sets a colour | no |
| Code matches a saved Figma version | `version`, or a brand's source version, is not in its file's history; or, on a pull request that changes `src/`, `public/` or `design/`, Figma has a newer saved version or unsaved edits | yes |
| Design tokens match Figma | a Figma colour variable at `version` differs from the snapshot, or Figma has a colour variable the snapshot lacks | yes |

Pull requests that change no UI paths, and pushes to `master`, only get a warning
when Figma is ahead.

The Figma variables API needs an Enterprise-only scope, so the token check reads
the file at the recorded version instead: every paint bound to a variable carries
that variable's resolved colour.

## Changing the design or the UI

1. Make the code and Figma match (Figma follows the code unless the design leads).
2. Wait until Figma's version history shows a version saved at or after the last edit.
   `GET /v1/files/<key>/versions` (first entry) and `GET /v1/files/<key>?depth=1` (`lastModified`) show both.
3. Set `version` in `design/figma.json` to that version, and update `tokens` if colours changed.

## Setup

The repository needs the Actions secret `FIGMA_TOKEN`: a Figma personal access
token with the scopes `file_content:read` and `file_versions:read`, from an account
that can view the file. Pull requests from forks never receive secrets, so the two
Figma steps fail for them.

Set it under Settings → Secrets and variables → Actions in this repository. A 403
from Figma in either Figma step means the token is expired, revoked, missing a
scope, or from an account that cannot view the file: make a new one and replace
the secret.

Run locally: `FIGMA_TOKEN=… node scripts/design/check-figma-provenance.mjs` and
`node scripts/design/check-design-tokens.mjs` (`--css` needs no token).
