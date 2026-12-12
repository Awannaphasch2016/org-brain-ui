// LOCAL TESTING ONLY. A fake Org Brain /web API (docs/frontend/web-api.md §1–§5) that plays one ISO run,
// TOR → Closure: TOR asks one question, each step posts one card, Approve records it and starts the next.
//   node scripts/dev/fake-org-brain.cjs        # port 4010 (PORT=… to change)
//   NEXT_PUBLIC_WEWEBPLUS_ADAPTER=http WEWEBPLUS_API_ORIGIN=http://localhost:4010 npx next dev
// With scripts/dev/local-auth-bypass.py, also stub `@clerk/nextjs/server` in src/app/stream (see docs/frontend/web-api.md §9).
const http = require("http");
const PORT = Number(process.env.PORT || 4010);
const ORG = "org_1";
const ME = { id: "u_nida", name: "Nida Srisuk" };
const KEYS = ["tor", "plan", "srs", "arc", "iss", "bld", "tst", "uat", "rel", "cls"];
const log = [];

const now = () => new Date().toISOString();
let seq = 0;
const project = {
  id: "p_real",
  name: "Clinic Booking",
  repository: "acme/clinic-booking",
  status: "running",
  current: 0,
  steps: KEYS.map((key, i) => ({ key, state: i === 0 ? "active" : "waiting", round: 1, approvedAt: null, card: undefined })),
};
const messages = [];
const cards = new Map();
const subscribers = new Set();
const questions = new Map();

function push(m) {
  const msg = { id: `m${++seq}`, seq, channel: "web", createdAt: new Date(Date.now() + seq).toISOString(), ...m };
  messages.push(msg);
  for (const res of subscribers) res.write(`id: ${seq}\nevent: message\ndata: ${JSON.stringify(msg)}\n\n`);
  return msg;
}
function stepEvent(step, state) {
  for (const res of subscribers) res.write(`event: step\ndata: ${JSON.stringify({ step, state })}\n\n`);
}
function postQuestion(step) {
  const qid = `q_${step}`;
  const question = {
    id: qid,
    prompt: `Which option for ${step}?`,
    type: "single_choice",
    options: [
      { id: "a", label: "Option A" },
      { id: "b", label: "Option B" },
    ],
    recommendedOptionId: "a",
    assigneeIds: [ME.id],
    status: "open",
  };
  questions.set(qid, { question, step });
  push({ step, author: { kind: "agent", name: "Org Brain" }, kind: "question", body: question.prompt, questionId: qid, question });
}
function postCard(step) {
  const id = `c_${step}_${cards.size + 1}`;
  const card = {
    id, step, state: "open", decision: null, pullRequest: 10 + cards.size, headSha: "abc", postedAt: now(),
    summary: `Draft for ${step} is ready.`,
    document: { path: `docs/${step}.md`, title: `${step.toUpperCase()} document`, url: `https://github.com/acme/clinic-booking/blob/main/docs/${step}.md`, text: `# ${step.toUpperCase()} document\n\n## Scope\n\n- Remind staff to water each plant.\n- Highlight a plant after **4 days** without water.\n\n## Out of scope\n\n- Sensors.` },
    links: [{ label: "Pull request", url: "https://github.com/acme/clinic-booking/pull/1" }],
    readiness: { state: "passed", passed: 1, total: 1, checks: [{ name: "lint", label: "Document check", status: "passed" }] },
    openItems: [], canApprove: true, approveBlockedBy: null,
  };
  cards.set(id, card);
  const s = project.steps.find((x) => x.key === step);
  s.state = "in_review";
  s.card = { id, pullRequest: card.pullRequest, headSha: "abc", postedAt: card.postedAt };
  project.status = "in_review";
  push({ step, author: { kind: "agent", name: "Org Brain" }, kind: "card", body: card.summary, ...(process.env.FAKE_NO_CARD_ID === "1" ? {} : { cardId: id }) });
  stepEvent(step, "in_review");
}
function startStep(i) {
  const step = KEYS[i];
  project.current = i;
  const s = project.steps[i];
  s.state = "active";
  project.status = "running";
  stepEvent(step, "active");
  push({ step, author: { kind: "agent", name: "Org Brain" }, kind: "text", body: `Working on ${step}.` });
  // TOR asks a question first; the others post their card straight away.
  if (step === "tor") postQuestion(step);
  else setTimeout(() => postCard(step), 300);
}

// steps[].preview (org-brain #501): verified builds come from approved Build cards.
const builds = [];
const previewUrl = (n) => `http://localhost:4010/_preview/build-${n}`;
const previewOf = (s) => {
  if (!["bld", "tst", "uat"].includes(s.key) || s.state === "waiting") return undefined;
  if (s.key === "bld" && s.state !== "approved") return { url: previewUrl(builds.length + 1), buildId: `build-${builds.length + 1}`, builds: [...builds] };
  const last = builds[builds.length - 1];
  return last ? { url: last.url, buildId: last.buildId, builds: [...builds] } : undefined;
};

// FAKE_IDLE=1: the TOR step hasn't started (no run, no messages) until someone replies (#104).
const IDLE = { waiting: process.env.FAKE_IDLE === "1", next: null };
// FAKE_WAIT_NEXT=1: after TOR is approved, Project plan is current but `waiting`, with a run and no session, until someone replies (#113).
const WAIT_NEXT = process.env.FAKE_WAIT_NEXT === "1";
// FAKE_SLOW_DECISION=1: a decision is recorded 15 s later, and approvers carry Slack ids, as on real data (#111).
const SLOW = process.env.FAKE_SLOW_DECISION === "1";

const view = () => ({
  id: project.id, name: project.name, workflow: "iso", repository: project.repository, status: project.status,
  currentStep: KEYS[project.current], registerSha: "r1", createdAt: "2026-12-12T00:00:00Z", updatedAt: now(),
  capabilities: ["project.view", "question.answer", "stage.review", "run.continue", "run.reply", "project.manage", "settings.view"],
  steps: project.steps.map((s) => ({
    key: s.key, stage: s.key, title: s.key, group: "g", state: s.state, round: s.round, approvedAt: s.approvedAt, card: s.card,
    approvers: [{ userId: SLOW ? "slack:T0:U0" : ME.id, name: ME.name }], canDecide: s.state === "in_review",
    preview: previewOf(s),
  })),
  run: IDLE.waiting ? null : IDLE.next !== null ? { state: "waiting", step: KEYS[IDLE.next], since: now(), lastActivityAt: null, sessionId: null, canRetry: false, canCheck: false } : { state: project.status === "running" ? "running" : "done", step: KEYS[project.current], since: now(), canRetry: false, canCheck: false },
});

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(body === undefined ? "" : JSON.stringify(body));
}
function readBody(req) {
  return new Promise((r) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => r(b ? JSON.parse(b) : {}));
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const p = url.pathname.replace(/^\/eve\/specification\/v1/, "");
  log.push(`${req.method} ${p}${url.search}`);
  if (p === "/health") return send(res, 200, { ok: true });
  if (p === "/_log") return send(res, 200, log);
  if (p.startsWith("/_preview/")) {
    res.writeHead(200, { "content-type": "text/html" });
    return res.end(`<!doctype html><title>Lunch poll</title><h1>Lunch poll ${p.slice(10)}</h1>`);
  }
  if (p === "/_state") return send(res, 200, view());
  // Two organizations, as the tester's account has: the active one by default is the second, with no projects.
  if (p === "/web/me") {
    const orgs = [{ id: ORG, name: "WeWebPlus", jobRole: "PM" }, { id: "org_2", name: "Karant.ai", jobRole: "PM" }];
    const asked = url.searchParams.get("org");
    return send(res, 200, { user: { ...ME, email: "nida@example.com", initials: "NS" }, organizations: orgs, activeOrganizationId: orgs.some((o) => o.id === asked) ? asked : "org_2", capabilities: ["project.create", "org.manage"] });
  }
  if (p === "/web/projects" && url.searchParams.get("org") === "org_2") return send(res, 200, { projects: [], waitingOnYou: [] });
  const needsOrg = p.startsWith("/web/projects");
  if (needsOrg && url.searchParams.get("org") !== ORG) return send(res, 400, { error: { code: "validation", message: "org missing" } });
  if (p === "/web/projects") {
    const waiting = [];
    for (const c of cards.values()) if (c.state === "open") waiting.push({ id: c.id, kind: "approval", projectId: project.id, projectName: project.name, step: c.step, summary: c.summary, activityAt: c.postedAt });
    for (const { question, step } of questions.values()) if (question.status === "open") waiting.push({ id: question.id, kind: "question", projectId: project.id, projectName: project.name, step, summary: question.prompt, activityAt: now() });
    return send(res, 200, { projects: [{ id: project.id, name: project.name, status: project.status, currentStep: KEYS[project.current], pendingForMe: waiting.length, createdAt: "2026-12-12T00:00:00Z", updatedAt: now() },
      // An older project as Org Brain sends it: no dates, no name (#102).
      { id: "p_old", name: null, status: "completed", currentStep: "cls", pendingForMe: 0, createdAt: null, updatedAt: null }], waitingOnYou: waiting });
  }
  let m;
  if ((m = p.match(/^\/web\/projects\/([^/]+)$/))) return m[1] === project.id ? send(res, 200, view()) : send(res, 404, { error: { code: "not_found", message: "no" } });
  if ((m = p.match(/^\/web\/projects\/[^/]+\/messages$/))) {
    const limit = Number(url.searchParams.get("limit") || 50);
    // As Org Brain does (#118): oldest first, from `after` (a seq); `before` is ignored.
    const after = Number(url.searchParams.get("after") || 0);
    const list = messages.filter((x) => x.seq > after);
    return send(res, 200, { messages: list.slice(0, limit), hasMore: list.length > limit });
  }
  if ((m = p.match(/^\/web\/projects\/[^/]+\/cards\/([^/]+)$/))) {
    const c = cards.get(m[1]);
    return c ? send(res, 200, c) : send(res, 404, { error: { code: "not_found", message: "no card" } });
  }
  if ((m = p.match(/^\/web\/projects\/[^/]+\/cards\/([^/]+)\/decision$/)) && req.method === "POST") {
    const body = await readBody(req);
    const c = cards.get(m[1]);
    if (!c) return send(res, 404, { error: { code: "not_found", message: "no card" } });
    if (c.state !== "open") return send(res, 409, { error: { code: "conflict", message: "closed", reason: "card_closed" } });
    send(res, 200, { decision: body.action, status: "recorded", cardId: c.id, replay: false });
    setTimeout(() => decideCard(c, body), SLOW ? 15000 : 0);
    return;
  }
  if ((m = p.match(/^\/web\/projects\/[^/]+\/replies$/)) && req.method === "POST") {
    return replies(req, res);
  }
  if ((m = p.match(/^\/web\/projects\/[^/]+\/events$/))) {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
    res.write("retry: 1000\n\n");
    subscribers.add(res);
    req.on("close", () => subscribers.delete(res));
    return;
  }
  send(res, 404, { error: { code: "not_found", message: `fake: ${p}` } });
});

function decideCard(c, body) {
    c.state = "decided";
    c.decision = body.action;
    c.readiness = null;
    c.canApprove = false;
    const s = project.steps.find((x) => x.key === c.step);
    if (body.action === "approve") {
      s.state = "recording";
      s.approvedAt = now();
      project.status = "recording";
      stepEvent(c.step, "recording");
      setTimeout(() => {
        s.state = "approved";
        if (c.step === "bld") builds.push({ buildId: `build-${builds.length + 1}`, url: previewUrl(builds.length + 1), verifiedAt: now() });
        stepEvent(c.step, "approved");
        push({ step: c.step, author: { kind: "system", name: "Org Brain" }, kind: "status", body: `${c.step} approved and recorded.` });
        const i = KEYS.indexOf(c.step);
        if (i === KEYS.length - 1) {
          project.status = "completed";
          stepEvent(c.step, "approved");
        } else if (WAIT_NEXT && i === 0) {
          IDLE.next = 1;
          project.current = 1;
          project.status = "running";
          stepEvent(KEYS[1], "waiting");
        } else startStep(i + 1);
      }, 400);
    } else if (body.action === "revise") {
      s.state = "active";
      project.status = "running";
      setTimeout(() => postCard(c.step), 300);
    }
}

async function replies(req, res) {
    const body = await readBody(req);
    const step = KEYS[project.current];
    if (IDLE.next !== null) {
      const i = IDLE.next;
      IDLE.next = null;
      push({ step: KEYS[i], author: { kind: "user", userId: ME.id, name: ME.name }, kind: "reply", body: body.text });
      setTimeout(() => startStep(i), 300);
      return send(res, 202, { started: true });
    }
    if (IDLE.waiting) {
      IDLE.waiting = false;
      push({ step: null, author: { kind: "user", userId: "U0SLACK123", name: ME.name }, kind: "reply", body: body.text });
      setTimeout(() => startStep(0), 300);
      return send(res, 202, { started: true });
    }
    push({ step, author: { kind: "user", userId: ME.id, name: ME.name }, kind: "reply", body: body.text });
    const open = [...questions.values()].find((q) => q.step === step && q.question.status === "open");
    if (open) {
      open.question.status = "answered";
      open.question.answer = { text: body.text, answeredBy: ME.id, answeredAt: now() };
      setTimeout(() => postCard(step), 300);
    }
    return send(res, 202, { started: true });
}

server.listen(PORT, () => {
  if (!IDLE.waiting) startStep(0);
  console.log(`fake Org Brain on ${PORT}`);
});
