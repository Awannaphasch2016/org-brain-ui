# WeWebPlus — AI Software Factory frontend

Reference frontend for WeWebPlus: a nine-stage Software Factory (Intake → Developer Handoff) with an AI-initiated question/approval protocol, isolated design/application previews, ISO/IEC 29110 work products, project inputs and two-repository handoff.

All backend behaviour sits behind typed service contracts (`src/services/contracts.ts`). Development runs on stateful **mock adapters** that simulate the factory in the browser; a real backend plugs in through `src/services/http/adapters.ts` without UI changes.

## Run

Requires Node.js 20.9+ (22 LTS recommended).

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # production build
npm run lint
```

## Configuration

| Variable | Values | Default |
|---|---|---|
| `NEXT_PUBLIC_WEWEBPLUS_ADAPTER` | `mock` \| `http` | `mock` |
| `NEXT_PUBLIC_WEWEBPLUS_API_URL` | Base URL for the `http` adapter | `/api` |

## Trying the mock lifecycle

Mock mode starts with one sample project, **Riverside Museum Website & CMS**, at Stage 1. Open it from Home, answer the AI's questions and approve the stage review once its checks pass (or request a revision, or reject to stop the project); the next stage starts automatically. Stage 4 (Architecture / Design) is a document reviewed on its card; Stage 9 approval triggers simulated publication and CI verification, then **Completed**.

State persists in `localStorage` (`wewebplus.mock.v1`). Development-only console helpers:

```js
__wewebplus.reset()                          // back to the single Stage 1 sample
__wewebplus.simulateFailure("prj_riverside") // exhausted recovery → Fail state
__wewebplus.failNextFinalization("prj_riverside")
__wewebplus.simulateOutage(8000)             // blocking connection screen
```

## Documentation

Frontend specification: [`docs/frontend/`](docs/frontend/overview.md) — overview, information architecture, screens and navigation, interactions and states, components, service contracts (for backend implementers), mock behaviour and acceptance criteria.

## Demo

See [DEMO.md](DEMO.md) — double-click `run-demo.cmd` to play the full workflow (Thai) for recording.
