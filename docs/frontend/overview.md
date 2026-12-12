# WeWebPlus Frontend — Overview

WeWebPlus is the web frontend of an AI Software Factory. A project moves through Org Brain's ten ISO steps (TOR → Project plan → Requirements (SRS) → Architecture → Feature-issue plan → Build → Testing → UAT → Release → Closure), each an agent run ending in an approval card. The AI does the work and initiates every interaction; humans answer questions, review and approve stage deliverables, edit documents and inputs, and reply to the agent (with text files) when it waits for them or has replied without a card. No deployment credentials are collected: Release deploys through the organization's hosting connection.

This folder specifies the frontend as implemented in this repository (`ui-prototype`). It describes what the UI does and what it needs from a backend. It does not describe how the backend orchestrates AI agents.

| Document | Contents |
|---|---|
| [overview.md](overview.md) | Purpose, scope, stack, code map, running, configuration |
| [information-architecture.md](information-architecture.md) | Screens, the ten ISO steps, workspace tabs per stage, stage locking |
| [screens-and-navigation.md](screens-and-navigation.md) | Routes, query parameters, deep links, sidebar, history, errors |
| [interactions-and-states.md](interactions-and-states.md) | AI–human protocol, questions, reviews, Architecture, Feature-issue plan, Build, UAT, Release and Closure behaviour, failure/cancel/outage |
| [components.md](components.md) | Component catalog |
| [service-contracts.md](service-contracts.md) | Service interfaces, errors, events, capabilities, HTTP mapping, preview protocol |
| [mock-behavior.md](mock-behavior.md) | What the mock backend simulates; scripted sample walkthrough |
| [acceptance-criteria.md](acceptance-criteria.md) | Acceptance checklist with verification notes |

## Scope boundaries

**Two lifecycles — only one is in scope.**

| Software Factory lifecycle (in scope) | Delivered-software lifecycle (out of scope) |
|---|---|
| The ten ISO steps that produce the application and its ISO/IEC 29110 work products, set up hosting and the database (Feature-issue plan), deploy the approved build to production (Release) and close the project (Closure). | What the client's team does after Closure: operating the system, further releases. |

The UI says this explicitly where it matters: the production deployment starts only when Release is approved (the Release card says so), and nothing is published before Closure is approved.

**Organization model.** A single, already-initialized organization. The signed-in user, the organization directory and the role list are loaded once (`MembershipService.getSession / listOrganizationUsers / listRoles`). Project access requires explicit membership.

**Excluded screens.** Login / sign-up, organization administration, invitations and role management are not part of this frontend. Membership and roles are shown read-only ("managed by your organization administrator"). A 401 from the backend is mapped to an `unauthenticated` error: the page says "You're signed out" with a **Sign in** link that returns to the page (#61). A 403 stays `permission`.

**ISO deliverables.** The deliverable folder tree is consumed from `DocumentService.getStructure()`. The current structure is a *representative placeholder* (grouped by the ISO/IEC 29110 Basic Profile processes PM and SI) and is flagged as such with `DeliverableStructure.representative = true`; the UI shows a notice. WeWebPlus does not claim ISO certification or external compliance assessment.

**Light theme only.** No dark variant is defined.

## Tech stack

| Concern | Choice |
|---|---|
| Framework | Next.js 16.4 (App Router, `cacheComponents`, Turbopack) — note `AGENTS.md`: this Next.js version has breaking changes; consult `node_modules/next/dist/docs/` |
| UI runtime | React 19.3, client components for all interactive screens |
| Language | TypeScript 5 |
| Styling | Tailwind CSS 4 with design tokens in `src/app/globals.css` (`--primary`, `--surface`, `--success-soft`, …) |
| Primitives | shadcn/ui on Radix (`src/components/ui/*`), `lucide-react` icons, `sonner` toasts |
| Markdown | `react-markdown` + `remark-gfm` (raw HTML is not rendered) |
| Fonts | Geist, Geist Mono, Noto Sans Thai (`next/font/google`) |
| i18n | Typed in-repo dictionaries (EN source, TH must match its shape) |

There is no client state library: data is loaded through service calls and refreshed by subscription events (`useLive` / `useProjectLive`).

## Code organization

| Path | Responsibility |
|---|---|
| `src/app/layout.tsx` | Root HTML, fonts, `<Providers>` |
| `src/app/(app)/**` | Routes (thin pages that render feature components) — see [screens-and-navigation.md](screens-and-navigation.md) |
| `src/domain/types.ts` | Domain model shared by UI and all adapters |
| `src/services/contracts.ts` | Service interfaces — the only API the UI depends on |
| `src/services/errors.ts` | `ServiceError` and `isServiceError` |
| `src/services/index.ts` | Adapter selection by environment |
| `src/services/provider.tsx` | `ServicesProvider` / `useServices()` React context |
| `src/services/http/adapters.ts` | Real backend client (REST + SSE) |
| `src/services/mock/**` | Browser-side simulated backend (MOCK ONLY; never imported by UI components) |
| `src/components/app/*` | App shell: providers, session, top bar, skip link, connection gate |
| `src/components/project/*` | Project context, sidebar, header, stage tracker |
| `src/components/workspace/*` | Stage workspace: conversation + right-hand tabs coordination |
| `src/components/conversation/*` | Messages, question cards, review cards, finalization card |
| `src/components/deliverables/*`, `inputs/*`, `files/*` | ISO deliverable tree, Project Inputs manager, generic file tree + dialogs |
| `src/components/documents/*` | Full-width document / input viewers and editor |
| `src/components/preview/*` | Isolated preview iframe host + postMessage protocol |
| `src/components/code/*` | Read-only code explorer |
| `src/components/home/*`, `waiting/*`, `create/*`, `settings/*` | Home, Waiting on You, project creation wizard, project settings |
| `src/components/common/*` | Loading/empty/error states, status badge, avatar, markdown |
| `src/components/ui/*` | shadcn/Radix primitives |
| `src/hooks/use-live.ts` | Load-and-subscribe data hook |
| `src/hooks/use-navigation-guard.ts` | Unsaved-change guard (unload, in-app links, Back/Forward) |
| `src/i18n/*` | `en.ts`, `th.ts`, `I18nProvider`, `useI18n()` |
| `src/lib/download.ts` | `saveBlob`, `readUpload` (browser `File` → `UploadInputFile`) |
| `public/preview/runtime.html` | MOCK preview runtime rendered inside the iframe |

## Running

```bash
npm install
npm run dev      # http://localhost:3000, mock adapter by default
npm run build    # production build
npm start        # serve the production build
npm run lint
```

In mock mode all state lives in the browser (`localStorage` key `wewebplus.mock.v1`). The first load seeds one sample project, *Riverside Museum Website & CMS*, at Stage 1 (TOR). See [mock-behavior.md](mock-behavior.md) for how to drive and reset it.

## Configuration

Adapter selection happens at build time through public environment variables. There is no UI switch.

| Variable | Values | Default | Effect |
|---|---|---|---|
| `NEXT_PUBLIC_WEWEBPLUS_ADAPTER` | `mock` \| `http` | `http` on Vercel production builds, `mock` elsewhere (#95) | Which service family `createServices()` returns |
| `NEXT_PUBLIC_WEWEBPLUS_API_URL` | Base URL | `/api` | Root of the REST + SSE API (http adapter only). Requests use `credentials: "include"` |

Browser-local preferences (both adapters): `wewebplus.locale` (`en`/`th`), `wewebplus.sidebar.collapsed` (`1`/`0`).

## Mock vs real adapters

Both families implement `WeWebPlusServices` from `src/services/contracts.ts`; components obtain them only through `useServices()`.

| | Mock (`src/services/mock`) | HTTP (`src/services/http`) |
|---|---|---|
| State | One JSON document in `localStorage`, shared across tabs | Backend |
| Progress | Simulation engine ticking every 60 ms in the browser (only while a tab is open) | Server-side factory |
| Events | In-process emitter + `storage` events across tabs | Server-Sent Events |
| External effects | GitHub, secret stores, publication, CI and notifications are simulated and say so in the UI | Real |
| Indicator | Top bar shows a "Mock data" badge (`services.adapter === "mock"`) | No badge |
| Dev helpers | `window.__wewebplus` (non-production builds only) | None |

The UI never branches on the adapter except to show the mock badge.
