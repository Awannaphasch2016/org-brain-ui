/**
 * MOCK ONLY — the scripted sample Software Factory run. Each stage is a list
 * of serializable steps interpreted by the mock engine. Text uses {project},
 * {appRepo}, {isoRepo} placeholders.
 */
import type { AnswerValue, QuestionOption, QuestionType, StageKey, VerificationResult } from "@/domain/types";
import type { Step } from "../engine-types";

export interface QuestionSpec {
  type: QuestionType;
  title: string;
  prompt: string;
  explanation?: string;
  options?: QuestionOption[];
  recommended?: AnswerValue;
  allowAttachments?: boolean;
  /** Document keys referenced by the question. */
  docRefs?: string[];
  groupTitle?: string;
}

export const QUESTIONS: Record<string, QuestionSpec> = {
  "intake.languages": {
    type: "single_choice",
    title: "Public website languages",
    prompt: "Which languages must the public website support at launch?",
    explanation:
      "The intake material describes both local and international visitors but does not state the launch languages. This affects content fields in the CMS and URL structure.",
    options: [
      { id: "th_en", label: "Thai and English" },
      { id: "th", label: "Thai only" },
      { id: "en", label: "English only" },
    ],
    recommended: { type: "single_choice", optionId: "th_en" },
  },
  "intake.ticketing": {
    type: "yes_no",
    title: "Online ticket sales",
    prompt: "Should the new website sell tickets directly (including payment processing)?",
    explanation:
      "The intake material mentions an existing ticketing provider. Linking to it keeps payment processing out of scope.",
    recommended: { type: "yes_no", value: false, note: "Link to the existing ticketing provider instead." },
  },
  "intake.content": {
    type: "free_text",
    title: "Content migration volume",
    prompt:
      "Please describe the amount of existing content to migrate, or attach the current content inventory if one exists.",
    allowAttachments: true,
    recommended: {
      type: "free_text",
      text: "Approximately 120 exhibition pages and 40 news items. Images are available in the archive drive.",
    },
  },
  "planning.checkpoints": {
    type: "multi_choice",
    title: "Client checkpoints",
    prompt: "Which milestones require a formal client checkpoint?",
    options: [
      { id: "req", label: "Requirements approved" },
      { id: "design", label: "Design approved" },
      { id: "impl", label: "Implementation verified" },
      { id: "uat", label: "UAT accepted" },
      { id: "handoff", label: "Developer handoff" },
    ],
    recommended: { type: "multi_choice", optionIds: ["req", "design", "uat", "handoff"] },
    docRefs: ["project-plan"],
  },
  "planning.timeline": {
    type: "single_choice",
    title: "Target handoff",
    prompt: "Which target timeline should the plan use for developer handoff?",
    options: [
      { id: "8", label: "8 weeks", description: "Requires content delivered by week 3" },
      { id: "10", label: "10 weeks", description: "Balanced; matches the intake scope" },
      { id: "12", label: "12 weeks", description: "Includes buffer for content delays" },
    ],
    recommended: { type: "single_choice", optionId: "10" },
  },
  "requirements.workflow": {
    type: "single_choice",
    title: "CMS publishing workflow",
    prompt: "How should content be published from the CMS?",
    options: [
      { id: "single", label: "Editors publish directly" },
      { id: "two_step", label: "Editors submit, Publishers approve and publish" },
    ],
    recommended: { type: "single_choice", optionId: "two_step" },
    docRefs: ["requirements-spec"],
  },
  "requirements.scheduled": {
    type: "yes_no",
    title: "Scheduled publishing",
    prompt: "Should approved exhibitions support scheduled publishing at a future date and time?",
    recommended: { type: "yes_no", value: true },
  },
  "design.editingComplete": {
    type: "yes_no",
    title: "Design editing",
    prompt:
      "Is design editing complete? Answer Yes when you want me to check the design against the specifications. You can keep sending design instructions until then.",
    recommended: { type: "yes_no", value: true },
  },
  "rejection.clarify": {
    type: "free_text",
    title: "Clarify the requested correction",
    prompt: "Could you describe what should change so I can correct the right deliverables?",
  },
  "rejection.plan": {
    type: "yes_no",
    title: "Approve correction plan",
    prompt: "Do you approve the correction plan above?",
    recommended: { type: "yes_no", value: true },
  },
  "rejection.planChange": {
    type: "free_text",
    title: "Adjust correction plan",
    prompt: "What should change in the correction plan?",
  },
  "testing.performance": {
    type: "single_choice",
    title: "Exhibitions page performance",
    prompt:
      "The Exhibitions page measured LCP 2.9 s on the mobile test profile (target < 2.5 s, NFR-02). How should I proceed?",
    options: [
      { id: "optimize", label: "Optimize images and re-test" },
      { id: "accept", label: "Accept and record as a known deviation" },
    ],
    recommended: { type: "single_choice", optionId: "optimize" },
    docRefs: ["requirements-spec"],
  },
  "uat.exclusion": {
    type: "single_choice",
    title: "UAT-07 cannot be executed",
    prompt:
      "Scenario UAT-07 (visitor completes a purchase on the ticketing site) depends on the third-party ticketing provider, which is outside the delivered system and has no test environment. How should acceptance handle it?",
    options: [
      { id: "exclude", label: "Exclude from acceptance scope with the documented reason" },
      { id: "keep", label: "Keep as Not Tested in the acceptance record" },
    ],
    recommended: { type: "single_choice", optionId: "exclude" },
  },
  "cicd.credentials": {
    type: "single_choice",
    title: "Deployment credentials",
    prompt:
      "Add the required credentials in Project Settings → Credentials, then confirm here. I never read secret values; I only check that each named entry exists.",
    options: [
      { id: "added", label: "Credentials have been added" },
      { id: "later", label: "Proceed without them and list them as handoff prerequisites" },
    ],
    recommended: { type: "single_choice", optionId: "added" },
  },
};

export interface ReviewSpec {
  summary: string;
  kind?: "stage" | "handoff";
  verification: VerificationResult[];
  issues?: string[];
}

export const REVIEWS: Record<StageKey, ReviewSpec> = {
  intake: {
    summary: "Intake interpretation and initial scope are ready for review.",
    verification: [
      { id: "v1", label: "All project inputs processed", outcome: "pass" },
      { id: "v2", label: "Clarifying questions resolved", outcome: "pass" },
    ],
  },
  planning: {
    summary: "Project plan, milestones and progress record are ready for review.",
    verification: [
      { id: "v1", label: "Milestones cover all nine stages", outcome: "pass" },
      { id: "v2", label: "Risks have mitigations", outcome: "pass" },
    ],
  },
  requirements: {
    summary: "Requirements specification and traceability record are ready for review.",
    verification: [
      { id: "v1", label: "Requirements are uniquely identified and testable", outcome: "pass" },
      { id: "v2", label: "Every requirement traced to intake scope", outcome: "pass" },
      { id: "v3", label: "Ambiguities resolved with stakeholders", outcome: "pass" },
    ],
  },
  design: {
    summary: "The prototype and Software Design have been checked for consistency with the requirements.",
    verification: [
      { id: "v1", label: "All screens map to requirements", outcome: "pass" },
      { id: "v2", label: "Design consistency check", outcome: "pass", detail: "Discrepancies resolved with your decisions" },
    ],
  },
  implementation: {
    summary: "The application is implemented and verified against the approved specifications.",
    verification: [
      { id: "v1", label: "Type check and lint", outcome: "pass" },
      { id: "v2", label: "Unit tests (64)", outcome: "pass" },
      { id: "v3", label: "Screens match approved design (4/4)", outcome: "pass" },
      { id: "v4", label: "Requirements coverage FR-01–FR-08", outcome: "pass" },
    ],
  },
  testing: {
    summary: "Technical verification is complete. 10 of 10 test cases passed.",
    verification: [
      { id: "v1", label: "Functional test cases 10/10", outcome: "pass" },
      { id: "v2", label: "Accessibility scan (WCAG 2.2 AA)", outcome: "pass", detail: "0 violations" },
      { id: "v3", label: "Performance (LCP < 2.5 s)", outcome: "pass", detail: "2.1 s on Exhibitions" },
    ],
  },
  uat: {
    summary: "Acceptance scenarios executed. Review the overall acceptance results.",
    verification: [{ id: "v1", label: "Passed scenarios have evidence", outcome: "pass" }],
  },
  cicd: {
    summary: "CI/CD, infrastructure definitions and handoff configuration are prepared and verified where possible.",
    verification: [
      { id: "v1", label: "CI workflow (build, lint, test, image)", outcome: "pass", detail: "Executed in the factory environment" },
      { id: "v2", label: "terraform fmt / validate", outcome: "pass" },
      { id: "v3", label: "ECS task definition renders", outcome: "pass" },
      {
        id: "v4",
        label: "terraform plan / apply",
        outcome: "info",
        detail: "Not run — requires the client AWS account; provisioning happens after handoff",
      },
      {
        id: "v5",
        label: "Rolling deployment",
        outcome: "info",
        detail: "Not tested — no production infrastructure exists yet (by design)",
      },
    ],
  },
  handoff: {
    kind: "handoff",
    summary:
      "Final deliverables are ready. Approving authorizes publication of both repositories. The project completes only after publication and CI verification succeed.",
    verification: [
      { id: "v1", label: "All stage approvals recorded", outcome: "pass" },
      { id: "v2", label: "ISO work products rendered as PDF and DOCX", outcome: "pass" },
      { id: "v3", label: "Application repository content prepared", outcome: "pass" },
    ],
  },
};

const docRef = (key: string, label: string) => ({ kind: "document" as const, targetId: key, label });

export const STAGE_SCRIPTS: Record<StageKey, Step[]> = {
  intake: [
    { t: "say", kind: "status", text: "Stage 1 started — reading project inputs" },
    {
      t: "say",
      text: "I have received the project inputs for **{project}** and processed them. They describe a bilingual museum website with a CMS for exhibitions and visiting information.",
      refs: [{ kind: "input", targetId: "*", label: "Project inputs" }],
    },
    { t: "pause", ms: 700 },
    {
      t: "say",
      text: "A few points are not stated clearly in the inputs. I need your decisions before I can finalize the scope.",
    },
    { t: "ask", questions: ["intake.languages", "intake.ticketing", "intake.content"], then: "intake.afterQuestions" },
    { t: "say", text: "Thank you. I am preparing the Statement of Work Interpretation and the Initial Scope Summary." },
    { t: "docs", keys: ["sow-interpretation", "scope-summary"] },
    { t: "review", key: "intake" },
  ],
  planning: [
    { t: "say", kind: "status", text: "Stage 2 started — preparing project planning" },
    {
      t: "say",
      text: "I am drafting the Project Plan from the approved scope. Two planning decisions need your input.",
    },
    { t: "ask", questions: ["planning.checkpoints", "planning.timeline"] },
    { t: "docs", keys: ["project-plan", "progress-status"] },
    {
      t: "say",
      text: "The plan uses the default delivery technology: AWS, ECS on Fargate, ECR, Terraform and GitHub Actions.",
      refs: [docRef("project-plan", "Project Plan")],
    },
    { t: "review", key: "planning" },
  ],
  requirements: [
    { t: "say", kind: "status", text: "Stage 3 started — generating requirements" },
    { t: "say", text: "I have derived functional and non-functional requirements from the approved scope." },
    { t: "pause", ms: 600 },
    { t: "say", text: "Two ambiguities about content publishing need a decision." },
    { t: "ask", questions: ["requirements.workflow", "requirements.scheduled"] },
    { t: "docs", keys: ["requirements-spec", "traceability"] },
    {
      t: "say",
      text: "Standards-based verification: 8 functional and 3 non-functional requirements, each uniquely identified, testable and traced to the scope.",
      refs: [docRef("requirements-spec", "Requirements Specification"), docRef("traceability", "Traceability Record")],
    },
    { t: "review", key: "requirements" },
  ],
  design: [
    { t: "say", kind: "status", text: "Stage 4 started — generating design prototype" },
    { t: "say", text: "I am generating the prototype for the four screens defined in the requirements." },
    { t: "call", handler: "design.generate" },
    { t: "docs", keys: ["software-design"] },
    {
      t: "say",
      text: "The design prototype is ready in **Preview**. Select one or more components (Ctrl/⌘-click to multi-select), attach them, and describe changes in plain language. You can also give instructions without selecting anything.",
      refs: [{ kind: "preview", targetId: "home", label: "Design preview" }, docRef("software-design", "Software Design")],
    },
    { t: "call", handler: "design.enterEditing" },
  ],
  implementation: [
    { t: "say", kind: "status", text: "Stage 5 started — implementing the application" },
    { t: "say", text: "I am implementing the approved design and requirements as a Next.js application." },
    { t: "call", handler: "code.application" },
    { t: "pause", ms: 1200 },
    { t: "call", handler: "impl.firstBuild" },
    { t: "say", text: "The first verified build is available in **Preview**. I am completing the CMS publishing workflow." },
    { t: "pause", ms: 1500 },
    { t: "call", handler: "impl.secondBuild" },
    { t: "docs", keys: ["software-components", "impl-verification"] },
    {
      t: "say",
      text: "Implementation verification passed: type check, lint, 64 unit tests, and a screen-by-screen comparison with the approved design.",
      refs: [docRef("impl-verification", "Implementation Verification Results")],
    },
    { t: "review", key: "implementation" },
  ],
  testing: [
    { t: "say", kind: "status", text: "Stage 6 started — executing technical verification" },
    { t: "say", text: "I am executing 10 test cases covering FR-01–FR-08, accessibility and performance." },
    { t: "pause", ms: 1200 },
    { t: "say", kind: "status", text: "Functional tests: 8/8 passed · Accessibility scan: 0 violations" },
    { t: "say", text: "One performance result is below target and needs your decision." },
    { t: "ask", questions: ["testing.performance"], then: "testing.afterPerformance" },
    { t: "docs", keys: ["test-cases", "test-report", "test-evidence"] },
    { t: "review", key: "testing" },
  ],
  uat: [
    { t: "say", kind: "status", text: "Stage 7 started — running acceptance scenarios" },
    {
      t: "say",
      text: "I derived 8 acceptance scenarios from the requirements and am executing them against the verified application preview, collecting evidence for each.",
    },
    { t: "call", handler: "uat.run" },
  ],
  cicd: [
    { t: "say", kind: "status", text: "Stage 8 started — preparing CI/CD and infrastructure" },
    {
      t: "say",
      text: "I am preparing the GitHub Actions workflows, Terraform definitions for ECS on Fargate, ECR configuration and the ECS rolling deployment setup.",
    },
    { t: "call", handler: "code.cicd" },
    {
      t: "say",
      text: "The release workflow needs three credentials: **AWS_DEPLOY_ROLE_ARN**, **CMS_DATABASE_URL** and **CMS_SESSION_SECRET**. Authorized members can add them in Project Settings → Credentials. I cannot create them or read their values.",
      refs: [{ kind: "external", targetId: "settings:credentials", label: "Project Settings → Credentials" }],
    },
    { t: "ask", questions: ["cicd.credentials"], then: "cicd.afterCredentials" },
  ],
  handoff: [
    { t: "say", kind: "status", text: "Stage 9 started — preparing developer handoff" },
    { t: "say", text: "I am compiling the final handoff record and rendering every approved work product as PDF and editable DOCX." },
    { t: "docs", keys: ["handoff-record"] },
    {
      t: "say",
      text: "Nothing has been published yet. Both repositories remain unpopulated until you approve the handoff.",
      refs: [docRef("handoff-record", "Developer Handoff Record")],
    },
    { t: "review", key: "handoff" },
  ],
};
