# Design checks (Figma ↔ code)

The UI must match the Figma file, and every deployed commit must say which Figma
version it matches. CI enforces both with `.github/workflows/design-checks.yml`,
which runs on pull requests to `master`, on pushes to `master`, and on demand.

## The record: `design/figma.json`

- `fileKey`: the Figma file (`UnYm6jsECQ5dH90Oxy7REe`, "org-brain-ui").
- `version`: the saved Figma version this commit matches, from the file's version history.
- `tokens`: a snapshot of the Figma colour variables at that version (name, variable id, sRGB value).
  - `code: "tailwind:<color>"` maps a Figma token to a Tailwind palette colour instead of a `globals.css` variable.
  - `codeOnly` lists `globals.css` colours that intentionally have no Figma variable.

Because the record is committed, the Figma version for any deployment is the
`version` in `design/figma.json` at the deployed commit.

## What CI checks

| Step | Fails when | Needs Figma access |
|---|---|---|
| Design tokens match the code | a snapshot token differs from `globals.css` / Tailwind by more than 1/255 per channel, or `globals.css` gains a colour that is neither in Figma nor in `codeOnly` | no |
| Code matches a saved Figma version | `version` is not in the file's history; or, on a pull request that changes `src/`, `public/` or `design/`, Figma has a newer saved version or unsaved edits | yes |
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

Run locally: `FIGMA_TOKEN=… node scripts/design/check-figma-provenance.mjs` and
`node scripts/design/check-design-tokens.mjs` (`--css` needs no token).
