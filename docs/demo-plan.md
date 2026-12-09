# Demo plan (approved)

Goal: a short, recordable click-through of the full WeWebPlus workflow, from creating a new project to Completed, plus a clickable UI the client can explore.

## Agreed behaviour

- **Start**: from the current app state (existing projects may be listed). The demo creates a new project through the setup wizard and runs it to Completed.
- **Project name**: "เว็บไซต์พิพิธภัณฑ์ริมน้ำ" (Thai run) / "Riverside Museum Website" (English). Every project uses the museum scenario.
- **Language**: one switch (existing EN/TH toggle) changes everything — WeWebPlus interface, AI messages, questions, review summaries, ISO documents, sample inputs and the generated website preview. Thai written first, then English; both complete.
- **Simulated team members** (one screen, one user — Nida):
  - Stage 1 has a question only Ploy (contributor) can answer. The UI shows it waiting; Ploy answers after 1–3 s.
  - Stage reviews need all reviewers. After Nida approves, the stage waits for Arthit, who approves after 1–3 s.
  - Existing "simulated" labels stay; new simulated actions are labelled the same way.
- **Rejection loop**: Nida rejects Stage 3 with a reason. The AI goes straight to a correction plan (no clarifying question), Nida approves the plan, the AI reworks, round 2 is approved.
- **Recording**: `run-demo.cmd` (Thai) plays the whole flow in a 1920×1080 Playwright window with a visible cursor and Thai captions, ~5–7 minutes, straight through, on the dev server. `run-demo.cmd en` plays English.
- **Delivery**: `demo` branch pushed to the private `org-brain-ui` repo; `master` unchanged.

## Implementation steps

1. Bilingual mock content: scenario text stored in both languages and resolved to the selected language when the mock services return data; switching language re-renders everything.
2. Thai + English for the scenario script, questions, reviews, documents, sample inputs and the generated website.
3. Simulated co-members (Ploy answer, Arthit approval after Nida), rejection without clarification, wizard pre-filled with the three-person team.
4. Playwright script with cursor/captions and a double-click launcher.
5. Validation: full Thai and English runs, screenshots reviewed, build/typecheck/lint.
