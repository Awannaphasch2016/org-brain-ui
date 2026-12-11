# WeWebPlus — AI Software Factory frontend

Reference frontend for WeWebPlus: Org Brain's ten ISO steps (TOR → Project plan → Requirements (SRS) → Architecture → Feature-issue plan → Build → Testing → UAT → Release → Closure), each an agent run ending in an approval card, with an AI-initiated question/approval protocol, isolated application previews, ISO/IEC 29110 work products, project inputs, a production release and project closure.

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

Mock mode starts with one sample project, **Riverside Museum Website & CMS**, at Stage 1 (TOR). Open it from Home, answer the AI's questions and approve the stage review once its checks pass (or request a revision, or reject to stop the project); the next stage starts automatically. Stage 4 (Architecture) is a document reviewed on its card. Approving Stage 5 (Feature-issue plan) creates the GitHub issues and sets up hosting and the database; approving Stage 9 (Release) starts the production deployment; Stage 10 (Closure) is approved by the PM only and closes the project, then **Complete**. Everything outside the browser is simulated.

State persists in `localStorage` (`wewebplus.mock.v1`). Development-only console helpers:

```js
__wewebplus.reset()                          // back to the single Stage 1 (TOR) sample
__wewebplus.simulateFailure("prj_riverside") // exhausted recovery → Fail state
__wewebplus.failNextFinalization("prj_riverside") // closing the project fails after Closure is approved
__wewebplus.simulateOutage(8000)             // blocking connection screen
```

## Documentation

Frontend specification: [`docs/frontend/`](docs/frontend/overview.md) — overview, information architecture, screens and navigation, interactions and states, components, service contracts (for backend implementers), mock behaviour and acceptance criteria.

## Demo

See [DEMO.md](DEMO.md) — double-click `run-demo.cmd` to play the full workflow (Thai) for recording.
