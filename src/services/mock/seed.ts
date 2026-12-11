/**
 * MOCK ONLY — initial simulated backend state: one initialized organization,
 * an authenticated sample user, and exactly ONE sample project at Stage 1 (TOR).
 */
import { STAGE_KEYS, type Capability, type Project, type ProjectMember, type ProjectRepositories, type StageKey } from "@/domain/types";
import type { MockDb, MockInputNode } from "./db";
import type { EngineState } from "./engine-types";
import { STAGE_SCRIPTS } from "./scenario/script";
import { DELIVERABLE_FOLDERS } from "./scenario/documents";

const ALL: Capability[] = [
  "project.view",
  "project.cancel",
  "question.answer",
  "stage.review",
  "document.edit",
  "inputs.manage",
  "settings.view",
  "run.continue",
  "run.reply",
];

export const SAMPLE_PROJECT_ID = "prj_riverside";

export function newEngineState(stage: StageKey): EngineState {
  return {
    stage,
    queue: structuredClone(STAGE_SCRIPTS[stage]),
    wait: null,
    nextAt: Date.now() + 800,
    stream: null,
    halted: false,
    vars: {},
  };
}

/** Builds the stored project record and its initial state. Shared by seed and ProjectService.create. */
export function instantiateProject(
  db: MockDb,
  id: string,
  input: { name: string; description?: string; members: ProjectMember[]; repositories: ProjectRepositories },
  inputs: Omit<MockInputNode, "projectId">[],
) {
  const now = new Date().toISOString();
  const project: Project = {
    id,
    name: input.name,
    description: input.description,
    status: "running",
    currentStage: "tor",
    createdAt: now,
    updatedAt: now,
    lastAccessedAt: undefined,
    pendingForMe: 0,
    members: input.members,
    repositories: input.repositories,
    approvalPolicy: "all",
    stages: STAGE_KEYS.map((key, i) => ({
      key,
      number: i + 1,
      status: i === 0 ? "active" : "locked",
      startedAt: i === 0 ? now : undefined,
    })),
  };
  db.projects[id] = project;
  for (const node of inputs) db.inputs[node.id] = { ...node, projectId: id };
  db.deliverableFolders[id] = DELIVERABLE_FOLDERS.map((f, order) => ({ ...f, order }));
  db.previews[id] = {};
  db.code[id] = {};
  db.handoff[id] = {
    projectId: id,
    state: "not_started",
    applicationRepository: input.repositories.application,
    isoRepository: input.repositories.isoDeliverables,
    ciVerification: [],
    publishedDocumentIds: [],
  };
  db.engine[id] = newEngineState("tor");
  return project;
}

export function createSeed(): MockDb {
  const now = new Date().toISOString();
  const owner = "siam-digital-studio";
  const repo = (name: string, empty = true, isPrivate = true) => ({
    id: `gh_${name}`,
    owner,
    name,
    fullName: `${owner}/${name}`,
    url: `https://github.com/${owner}/${name}`,
    private: isPrivate,
    empty,
    accessible: true,
  });

  const db: MockDb = {
    version: 9,
    organization: { id: "org_main", name: "Siam Digital Studio", hasSlack: true },
    currentUserId: "u_nida",
    orgAdmins: ["u_nida"],
    projectCreators: ["u_nida"],
    users: [
      { id: "u_nida", name: "Nida Srisuk", email: "nida@siamdigital.example", initials: "NS", jobRole: "PM" },
      { id: "u_arthit", name: "Arthit Wongsa", email: "arthit@siamdigital.example", initials: "AW", jobRole: "SA" },
      { id: "u_ploy", name: "Ploy Chaiyaporn", email: "ploy@siamdigital.example", initials: "PC", jobRole: "Dev" },
      { id: "u_krit", name: "Krit Thanakul", email: "krit@siamdigital.example", initials: "KT", jobRole: "AE" },
      { id: "u_mali", name: "Mali Suwan", email: "mali@siamdigital.example", initials: "MS", jobRole: "Dev" },
    ],
    roles: [
      { id: "role_lead", name: "Project Lead", description: "Answers questions, reviews stages and manages settings." },
      { id: "role_reviewer", name: "Reviewer", description: "Answers questions and reviews stage deliverables." },
      { id: "role_contributor", name: "Contributor", description: "Answers questions, manages inputs and edits documents." },
      { id: "role_observer", name: "Observer", description: "Read-only access." },
    ],
    roleCapabilities: {
      role_lead: ALL,
      role_reviewer: ["project.view", "question.answer", "stage.review", "settings.view", "run.continue", "run.reply"],
      role_contributor: ["project.view", "question.answer", "document.edit", "inputs.manage", "settings.view", "run.continue", "run.reply"],
      role_observer: ["project.view", "settings.view"],
    },
    projects: {},
    messages: {},
    questions: {},
    drafts: {},
    reviews: {},
    documents: {},
    deliverableFolders: {},
    inputs: {},
    github: {
      connected: false,
      repositories: [
        repo("customer-portal"),
        repo("customer-portal-iso-29110-deliverables"),
        repo("marketing-site", false, false),
        repo("legacy-intranet", false, true),
        repo("riverside-museum-web"),
        repo("riverside-museum-web-iso-29110-deliverables"),
      ],
    },
    previews: {},
    code: {},
    handoff: {},
    engine: {},
    runs: {},
    decisionKeys: {},
    seq: 100,
  };

  const p = SAMPLE_PROJECT_ID;
  const folder = (id: string, name: string, parentId: string | null = null): Omit<MockInputNode, "projectId"> => ({
    id,
    parentId,
    kind: "folder",
    name,
    editable: false,
    updatedAt: now,
  });
  const file = (
    id: string,
    parentId: string,
    name: string,
    mimeType: string,
    text: string,
    binary = false,
  ): Omit<MockInputNode, "projectId"> => ({
    id,
    parentId,
    kind: "file",
    name,
    mimeType,
    size: text.length * (binary ? 9 : 1),
    processing: "ready",
    editable: !binary,
    text,
    binary,
    updatedAt: now,
  });

  instantiateProject(
    db,
    p,
    {
      name: "Riverside Museum Website & CMS",
      description: "Bilingual public website and exhibition CMS for the Riverside Museum.",
      members: [
        { userId: "u_nida", roleId: "role_lead" },
        { userId: "u_arthit", roleId: "role_reviewer" },
        { userId: "u_ploy", roleId: "role_contributor" },
      ],
      repositories: {
        application: repo("riverside-museum-web"),
        isoDeliverables: repo("riverside-museum-web-iso-29110-deliverables"),
      },
    },
    [
      folder("in_tor", "Terms of Reference"),
      file(
        "in_tor_pdf",
        "in_tor",
        "Riverside_Museum_TOR_v2.pdf",
        "application/pdf",
        `TERMS OF REFERENCE — Riverside Museum Website Renewal (extracted text)

1. Background
The Riverside Museum's current website is a static site last updated in 2019. Staff cannot update exhibitions without a vendor.

2. Objectives
- A modern, accessible public website for local and international visitors.
- A CMS allowing museum staff to publish exhibitions and visiting information.
- Integration with our existing ticketing partner for ticket purchases.

3. Audience
Thai residents, school groups and international tourists.

4. Deliverables
Source code, documentation according to ISO/IEC 29110, and deployment configuration.`,
        true,
      ),
      file(
        "in_tor_annex",
        "in_tor",
        "TOR_Annex_B_Content_Types.docx",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        `Annex B — Content types (extracted text)

Exhibition: title, dates, summary, images, curator note
News item: title, date, body
Visit information: opening hours, admission, accessibility`,
        true,
      ),
      folder("in_brand", "Brand & Design"),
      file(
        "in_brand_md",
        "in_brand",
        "brand-notes.md",
        "text/markdown",
        `# Brand notes

- Primary colour: river blue (#1D4ED8)
- Typeface: humanist sans serif
- Tone: warm, curious, plain language
- Photography: archive images with generous white space`,
      ),
      folder("in_site", "Current Site"),
      file(
        "in_sitemap",
        "in_site",
        "sitemap-current.csv",
        "text/csv",
        `path,title,monthly_visits
/,Home,18200
/exhibitions,Exhibitions,9400
/visit,Visit us,7100
/news,News,1300
/about,About,900`,
      ),
    ],
  );
  db.projects[p].lastAccessedAt = undefined;
  // The scripted conversation was written for this project's inputs; any other project only replays it.
  db.engine[p].vars.scriptMatchesInputs = true;
  return db;
}
