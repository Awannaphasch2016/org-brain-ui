/**
 * MOCK ONLY — the scripted sample Software Factory run. Each stage is a list
 * of serializable steps interpreted by the mock engine. All text is bilingual
 * (Thai / English, see ../l10n.ts) and may use {project}, {appRepo},
 * {isoRepo} placeholders.
 */
import type { AnswerValue, QuestionOption, QuestionType, Reference, StageKey, VerificationResult } from "@/domain/types";
import type { Step } from "../engine-types";
import { L } from "../l10n";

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
  /** Assign only to project members holding this role (falls back to everyone). */
  assignRole?: string;
  /** Answer given when a simulated co-member responds. */
  simulatedAnswer?: AnswerValue;
}

const opt = (id: string, th: string, en: string, dth?: string, den?: string): QuestionOption => ({
  id,
  label: L(th, en),
  description: dth && den ? L(dth, den) : undefined,
});

export const QUESTIONS: Record<string, QuestionSpec> = {
  "intake.languages": {
    type: "single_choice",
    title: L("ภาษาของเว็บไซต์สาธารณะ", "Public website languages"),
    prompt: L("เว็บไซต์สาธารณะต้องรองรับภาษาใดบ้างเมื่อเปิดใช้งาน", "Which languages must the public website support at launch?"),
    explanation: L(
      "เอกสารรับโครงการระบุกลุ่มผู้เยี่ยมชมทั้งชาวไทยและชาวต่างชาติ แต่ไม่ได้ระบุภาษาที่ต้องรองรับเมื่อเปิดใช้งาน ซึ่งมีผลต่อช่องข้อมูลใน CMS และโครงสร้าง URL",
      "The intake material describes both local and international visitors but does not state the launch languages. This affects content fields in the CMS and URL structure.",
    ),
    options: [opt("th_en", "ภาษาไทยและภาษาอังกฤษ", "Thai and English"), opt("th", "ภาษาไทยเท่านั้น", "Thai only"), opt("en", "ภาษาอังกฤษเท่านั้น", "English only")],
    recommended: { type: "single_choice", optionId: "th_en" },
  },
  "intake.ticketing": {
    type: "yes_no",
    title: L("การจำหน่ายตั๋วออนไลน์", "Online ticket sales"),
    prompt: L(
      "เว็บไซต์ใหม่ควรจำหน่ายตั๋วโดยตรง (รวมถึงการรับชำระเงิน) หรือไม่",
      "Should the new website sell tickets directly (including payment processing)?",
    ),
    explanation: L(
      "เอกสารรับโครงการกล่าวถึงผู้ให้บริการจำหน่ายตั๋วรายเดิม การลิงก์ไปยังผู้ให้บริการนั้นทำให้การรับชำระเงินอยู่นอกขอบเขต",
      "The intake material mentions an existing ticketing provider. Linking to it keeps payment processing out of scope.",
    ),
    recommended: { type: "yes_no", value: false, note: L("ลิงก์ไปยังผู้ให้บริการจำหน่ายตั๋วรายเดิมแทน", "Link to the existing ticketing provider instead.") },
  },
  "intake.content": {
    type: "free_text",
    title: L("ปริมาณเนื้อหาที่ต้องย้าย", "Content migration volume"),
    prompt: L(
      "กรุณาอธิบายปริมาณเนื้อหาเดิมที่ต้องย้ายข้อมูล หรือแนบรายการเนื้อหาปัจจุบันหากมี",
      "Please describe the amount of existing content to migrate, or attach the current content inventory if one exists.",
    ),
    allowAttachments: true,
    recommended: {
      type: "free_text",
      text: L(
        "หน้านิทรรศการประมาณ 120 หน้า และข่าว 40 รายการ รูปภาพอยู่ในไดรฟ์คลังเอกสาร",
        "Approximately 120 exhibition pages and 40 news items. Images are available in the archive drive.",
      ),
    },
  },
  "intake.contentOwner": {
    type: "free_text",
    title: L("ผู้อนุมัติเนื้อหาเว็บไซต์", "Content sign-off owner"),
    prompt: L(
      "ใครในพิพิธภัณฑ์เป็นผู้อนุมัติข้อความบนเว็บไซต์ฉบับสุดท้ายก่อนเผยแพร่ (คำถามนี้สำหรับผู้รับผิดชอบเนื้อหาของโครงการ)",
      "Who at the museum signs off final website copy before publication? (This question is for the project's content contributor.)",
    ),
    explanation: L(
      "เฉพาะผู้รับผิดชอบเนื้อหาเท่านั้นที่ทราบลำดับการอนุมัติภายในของพิพิธภัณฑ์",
      "Only the content contributor knows the museum's internal approval chain.",
    ),
    assignRole: "role_contributor",
    simulatedAnswer: {
      type: "free_text",
      text: L(
        "คุณสมชาย (หัวหน้าฝ่ายสื่อสารองค์กร) อนุมัติข้อความสาธารณะทั้งหมด ส่วนภัณฑารักษ์อนุมัติข้อความนิทรรศการ",
        "Khun Somchai (Head of Communications) signs off all public copy; curators approve exhibition texts.",
      ),
    },
  },
  "planning.checkpoints": {
    type: "multi_choice",
    title: L("จุดตรวจสอบร่วมกับลูกค้า", "Client checkpoints"),
    prompt: L("หมุดหมายใดที่ต้องมีการตรวจสอบร่วมกับลูกค้าอย่างเป็นทางการ", "Which milestones require a formal client checkpoint?"),
    options: [
      opt("req", "อนุมัติความต้องการ", "Requirements approved"),
      opt("design", "อนุมัติการออกแบบ", "Design approved"),
      opt("impl", "ตรวจสอบการพัฒนาแล้ว", "Implementation verified"),
      opt("uat", "ตรวจรับ UAT แล้ว", "UAT accepted"),
      opt("handoff", "ส่งมอบให้นักพัฒนา", "Developer handoff"),
    ],
    recommended: { type: "multi_choice", optionIds: ["req", "design", "uat", "handoff"] },
    docRefs: ["project-plan"],
  },
  "planning.timeline": {
    type: "single_choice",
    title: L("กำหนดการส่งมอบ", "Target handoff"),
    prompt: L("แผนควรใช้กรอบเวลาใดสำหรับการส่งมอบให้นักพัฒนา", "Which target timeline should the plan use for developer handoff?"),
    options: [
      opt("8", "8 สัปดาห์", "8 weeks", "ต้องได้รับเนื้อหาภายในสัปดาห์ที่ 3", "Requires content delivered by week 3"),
      opt("10", "10 สัปดาห์", "10 weeks", "สมดุล สอดคล้องกับขอบเขตงาน", "Balanced; matches the intake scope"),
      opt("12", "12 สัปดาห์", "12 weeks", "มีเวลาสำรองกรณีเนื้อหาล่าช้า", "Includes buffer for content delays"),
    ],
    recommended: { type: "single_choice", optionId: "10" },
  },
  "requirements.workflow": {
    type: "single_choice",
    title: L("ขั้นตอนการเผยแพร่ใน CMS", "CMS publishing workflow"),
    prompt: L("ควรเผยแพร่เนื้อหาจาก CMS อย่างไร", "How should content be published from the CMS?"),
    options: [
      opt("single", "บรรณาธิการเผยแพร่ได้โดยตรง", "Editors publish directly"),
      opt("two_step", "บรรณาธิการส่งเรื่อง ผู้เผยแพร่อนุมัติและเผยแพร่", "Editors submit, Publishers approve and publish"),
    ],
    recommended: { type: "single_choice", optionId: "two_step" },
    docRefs: ["requirements-spec"],
  },
  "requirements.scheduled": {
    type: "yes_no",
    title: L("การตั้งเวลาเผยแพร่", "Scheduled publishing"),
    prompt: L(
      "นิทรรศการที่ได้รับอนุมัติแล้วควรตั้งเวลาเผยแพร่ล่วงหน้าได้หรือไม่",
      "Should approved exhibitions support scheduled publishing at a future date and time?",
    ),
    recommended: { type: "yes_no", value: true },
  },
  "design.editingComplete": {
    type: "yes_no",
    title: L("การแก้ไขการออกแบบ", "Design editing"),
    prompt: L(
      "แก้ไขการออกแบบเสร็จแล้วหรือยัง ตอบ ใช่ เมื่อต้องการให้ผมตรวจสอบการออกแบบเทียบกับข้อกำหนด ระหว่างนี้คุณยังส่งคำสั่งแก้ไขการออกแบบได้",
      "Is design editing complete? Answer Yes when you want me to check the design against the specifications. You can keep sending design instructions until then.",
    ),
    recommended: { type: "yes_no", value: true },
  },
  "rejection.clarify": {
    type: "free_text",
    title: L("อธิบายการแก้ไขที่ต้องการ", "Clarify the requested correction"),
    prompt: L(
      "ช่วยอธิบายสิ่งที่ต้องเปลี่ยน เพื่อให้ผมแก้ไขผลงานได้ถูกต้อง",
      "Could you describe what should change so I can correct the right deliverables?",
    ),
  },
  "rejection.plan": {
    type: "yes_no",
    title: L("อนุมัติแผนการแก้ไข", "Approve correction plan"),
    prompt: L("คุณอนุมัติแผนการแก้ไขข้างต้นหรือไม่", "Do you approve the correction plan above?"),
    recommended: { type: "yes_no", value: true },
  },
  "rejection.planChange": {
    type: "free_text",
    title: L("ปรับแผนการแก้ไข", "Adjust correction plan"),
    prompt: L("ควรปรับแผนการแก้ไขอย่างไร", "What should change in the correction plan?"),
  },
  "testing.performance": {
    type: "single_choice",
    title: L("ประสิทธิภาพหน้านิทรรศการ", "Exhibitions page performance"),
    prompt: L(
      "หน้านิทรรศการวัด LCP ได้ 2.9 วินาทีบนโปรไฟล์ทดสอบมือถือ (เป้าหมาย < 2.5 วินาที, NFR-02) ควรดำเนินการอย่างไร",
      "The Exhibitions page measured LCP 2.9 s on the mobile test profile (target < 2.5 s, NFR-02). How should I proceed?",
    ),
    options: [
      opt("optimize", "ปรับขนาดรูปภาพและทดสอบซ้ำ", "Optimize images and re-test"),
      opt("accept", "ยอมรับและบันทึกเป็นความคลาดเคลื่อนที่ทราบแล้ว", "Accept and record as a known deviation"),
    ],
    recommended: { type: "single_choice", optionId: "optimize" },
    docRefs: ["requirements-spec"],
  },
  "uat.exclusion": {
    type: "single_choice",
    title: L("ไม่สามารถทดสอบ UAT-07 ได้", "UAT-07 cannot be executed"),
    prompt: L(
      "สถานการณ์ UAT-07 (ผู้เยี่ยมชมชำระเงินซื้อตั๋วบนเว็บไซต์จำหน่ายตั๋ว) ขึ้นอยู่กับผู้ให้บริการภายนอก ซึ่งอยู่นอกระบบที่ส่งมอบและไม่มีสภาพแวดล้อมทดสอบ ควรจัดการในการตรวจรับอย่างไร",
      "Scenario UAT-07 (visitor completes a purchase on the ticketing site) depends on the third-party ticketing provider, which is outside the delivered system and has no test environment. How should acceptance handle it?",
    ),
    options: [
      opt("exclude", "ตัดออกจากขอบเขตการตรวจรับพร้อมระบุเหตุผล", "Exclude from acceptance scope with the documented reason"),
      opt("keep", "คงไว้เป็น ยังไม่ได้ทดสอบ ในบันทึกการตรวจรับ", "Keep as Not Tested in the acceptance record"),
    ],
    recommended: { type: "single_choice", optionId: "exclude" },
  },
  "cicd.credentials": {
    type: "single_choice",
    title: L("ข้อมูลรับรองสำหรับการนำขึ้นใช้งาน", "Deployment credentials"),
    prompt: L(
      "กรุณาเพิ่มข้อมูลรับรองที่จำเป็นในตั้งค่าโครงการ → ข้อมูลรับรอง แล้วยืนยันที่นี่ ผมไม่อ่านค่าข้อมูลลับ เพียงตรวจสอบว่ามีรายการตามชื่อครบ",
      "Add the required credentials in Project Settings → Credentials, then confirm here. I never read secret values; I only check that each named entry exists.",
    ),
    options: [
      opt("added", "เพิ่มข้อมูลรับรองแล้ว", "Credentials have been added"),
      opt("later", "ดำเนินการต่อโดยยังไม่มี และระบุเป็นเงื่อนไขก่อนส่งมอบ", "Proceed without them and list them as handoff prerequisites"),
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

const v = (id: string, th: string, en: string, outcome: VerificationResult["outcome"] = "pass", dth?: string, den?: string): VerificationResult => ({
  id,
  label: L(th, en),
  outcome,
  detail: dth && den ? L(dth, den) : undefined,
});

export const REVIEWS: Record<StageKey, ReviewSpec> = {
  intake: {
    summary: L("การตีความข้อมูลรับโครงการและขอบเขตเบื้องต้นพร้อมให้ตรวจทานแล้ว", "Intake interpretation and initial scope are ready for review."),
    verification: [
      v("v1", "ประมวลผลข้อมูลนำเข้าครบทุกรายการ", "All project inputs processed"),
      v("v2", "คำถามที่ต้องชี้แจงได้รับคำตอบครบ", "Clarifying questions resolved"),
    ],
  },
  planning: {
    summary: L("แผนโครงการ หมุดหมาย และบันทึกความคืบหน้าพร้อมให้ตรวจทานแล้ว", "Project plan, milestones and progress record are ready for review."),
    verification: [
      v("v1", "หมุดหมายครอบคลุมทั้งเก้าขั้นตอน", "Milestones cover all nine stages"),
      v("v2", "ความเสี่ยงทุกข้อมีแนวทางลดผลกระทบ", "Risks have mitigations"),
    ],
  },
  requirements: {
    summary: L("ข้อกำหนดความต้องการและบันทึกการตรวจสอบย้อนกลับพร้อมให้ตรวจทานแล้ว", "Requirements specification and traceability record are ready for review."),
    verification: [
      v("v1", "ความต้องการทุกข้อมีรหัสเฉพาะและทดสอบได้", "Requirements are uniquely identified and testable"),
      v("v2", "ความต้องการทุกข้อย้อนกลับไปยังขอบเขตงานได้", "Every requirement traced to intake scope"),
      v("v3", "ประเด็นที่คลุมเครือได้รับการยืนยันจากผู้เกี่ยวข้อง", "Ambiguities resolved with stakeholders"),
    ],
  },
  design: {
    summary: L(
      "ต้นแบบและเอกสารการออกแบบซอฟต์แวร์ผ่านการตรวจสอบความสอดคล้องกับความต้องการแล้ว",
      "The prototype and Software Design have been checked for consistency with the requirements.",
    ),
    verification: [
      v("v1", "ทุกหน้าจอเชื่อมโยงกับความต้องการ", "All screens map to requirements"),
      v("v2", "ตรวจสอบความสอดคล้องของการออกแบบ", "Design consistency check", "pass", "แก้ไขความไม่สอดคล้องตามการตัดสินใจของคุณแล้ว", "Discrepancies resolved with your decisions"),
    ],
  },
  implementation: {
    summary: L("พัฒนาแอปพลิเคชันและตรวจสอบเทียบกับข้อกำหนดที่อนุมัติแล้ว", "The application is implemented and verified against the approved specifications."),
    verification: [
      v("v1", "ตรวจสอบชนิดข้อมูลและ lint", "Type check and lint"),
      v("v2", "Unit test (64 รายการ)", "Unit tests (64)"),
      v("v3", "หน้าจอตรงกับการออกแบบที่อนุมัติ (4/4)", "Screens match approved design (4/4)"),
      v("v4", "ครอบคลุมความต้องการ FR-01–FR-08", "Requirements coverage FR-01–FR-08"),
    ],
  },
  testing: {
    summary: L("การตรวจสอบทางเทคนิคเสร็จสิ้น ผ่านกรณีทดสอบ 10 จาก 10 รายการ", "Technical verification is complete. 10 of 10 test cases passed."),
    verification: [
      v("v1", "กรณีทดสอบด้านฟังก์ชัน 10/10", "Functional test cases 10/10"),
      v("v2", "การสแกนการเข้าถึง (WCAG 2.2 AA)", "Accessibility scan (WCAG 2.2 AA)", "pass", "ไม่พบข้อผิดพลาด", "0 violations"),
      v("v3", "ประสิทธิภาพ (LCP < 2.5 วินาที)", "Performance (LCP < 2.5 s)", "pass", "2.1 วินาทีบนหน้านิทรรศการ", "2.1 s on Exhibitions"),
    ],
  },
  uat: {
    summary: L("ดำเนินการสถานการณ์การตรวจรับแล้ว กรุณาตรวจทานผลการตรวจรับโดยรวม", "Acceptance scenarios executed. Review the overall acceptance results."),
    verification: [v("v1", "สถานการณ์ที่ผ่านมีหลักฐานครบ", "Passed scenarios have evidence")],
  },
  cicd: {
    summary: L(
      "เตรียม CI/CD นิยามโครงสร้างพื้นฐาน และการกำหนดค่าสำหรับส่งมอบ และตรวจสอบเท่าที่ทำได้แล้ว",
      "CI/CD, infrastructure definitions and handoff configuration are prepared and verified where possible.",
    ),
    verification: [
      v("v1", "เวิร์กโฟลว์ CI (build, lint, test, image)", "CI workflow (build, lint, test, image)", "pass", "ดำเนินการในสภาพแวดล้อมของโรงงาน", "Executed in the factory environment"),
      v("v2", "terraform fmt / validate", "terraform fmt / validate"),
      v("v3", "สร้าง ECS task definition ได้", "ECS task definition renders"),
      v(
        "v4", "terraform plan / apply", "terraform plan / apply", "info",
        "ยังไม่ดำเนินการ — ต้องใช้บัญชี AWS ของลูกค้า การจัดเตรียมทำหลังการส่งมอบ",
        "Not run — requires the client AWS account; provisioning happens after handoff",
      ),
      v(
        "v5", "Rolling deployment", "Rolling deployment", "info",
        "ยังไม่ได้ทดสอบ — ยังไม่มีโครงสร้างพื้นฐานจริง (ตามที่ออกแบบไว้)",
        "Not tested — no production infrastructure exists yet (by design)",
      ),
    ],
  },
  handoff: {
    kind: "handoff",
    summary: L(
      "ผลงานขั้นสุดท้ายพร้อมแล้ว การอนุมัติเป็นการอนุญาตให้เผยแพร่ทั้งสองรีโพสิทอรี โครงการจะเสร็จสมบูรณ์เมื่อการเผยแพร่และการตรวจสอบ CI สำเร็จเท่านั้น",
      "Final deliverables are ready. Approving authorizes publication of both repositories. The project completes only after publication and CI verification succeed.",
    ),
    verification: [
      v("v1", "บันทึกการอนุมัติครบทุกขั้น", "All stage approvals recorded"),
      v("v2", "จัดทำผลงาน ISO เป็น PDF และ DOCX แล้ว", "ISO work products rendered as PDF and DOCX"),
      v("v3", "เตรียมเนื้อหารีโพสิทอรีแอปพลิเคชันแล้ว", "Application repository content prepared"),
    ],
  },
};

const docRef = (key: string, th: string, en: string) => ({ kind: "document" as const, targetId: key, label: L(th, en) });
const say = (th: string, en: string, refs?: Reference[]): Step => ({ t: "say", text: L(th, en), refs });
const status = (th: string, en: string): Step => ({ t: "say", kind: "status", text: L(th, en) });

export const STAGE_SCRIPTS: Record<StageKey, Step[]> = {
  intake: [
    status("เริ่มขั้นที่ 1 — กำลังอ่านข้อมูลนำเข้าของโครงการ", "Stage 1 started — reading project inputs"),
    say(
      "ผมได้รับข้อมูลนำเข้าของ **{project}** และประมวลผลแล้ว เอกสารอธิบายเว็บไซต์พิพิธภัณฑ์สองภาษาพร้อม CMS สำหรับนิทรรศการและข้อมูลการเยี่ยมชม",
      "I have received the project inputs for **{project}** and processed them. They describe a bilingual museum website with a CMS for exhibitions and visiting information.",
      [{ kind: "input", targetId: "*", label: L("ข้อมูลนำเข้าของโครงการ", "Project inputs") }],
    ),
    { t: "pause", ms: 600 },
    say(
      "บางประเด็นยังไม่ระบุชัดเจนในข้อมูลนำเข้า ผมต้องการการตัดสินใจจากทีมก่อนสรุปขอบเขตงาน",
      "A few points are not stated clearly in the inputs. I need the team's decisions before I can finalize the scope.",
    ),
    { t: "ask", questions: ["intake.languages", "intake.ticketing", "intake.content", "intake.contentOwner"], then: "intake.afterQuestions" },
    say(
      "ขอบคุณครับ ผมกำลังจัดทำเอกสารการตีความขอบเขตงานและสรุปขอบเขตเบื้องต้น",
      "Thank you. I am preparing the Statement of Work Interpretation and the Initial Scope Summary.",
    ),
    { t: "docs", keys: ["sow-interpretation", "scope-summary"] },
    { t: "review", key: "intake" },
  ],
  planning: [
    status("เริ่มขั้นที่ 2 — กำลังวางแผนโครงการ", "Stage 2 started — preparing project planning"),
    say(
      "ผมกำลังร่างแผนโครงการจากขอบเขตที่อนุมัติแล้ว มีการตัดสินใจด้านการวางแผนสองเรื่องที่ต้องการข้อมูลจากคุณ",
      "I am drafting the Project Plan from the approved scope. Two planning decisions need your input.",
    ),
    { t: "ask", questions: ["planning.checkpoints", "planning.timeline"] },
    { t: "docs", keys: ["project-plan", "progress-status"] },
    say(
      "แผนใช้เทคโนโลยีการส่งมอบมาตรฐาน: AWS, ECS บน Fargate, ECR, Terraform และ GitHub Actions",
      "The plan uses the default delivery technology: AWS, ECS on Fargate, ECR, Terraform and GitHub Actions.",
      [docRef("project-plan", "แผนโครงการ", "Project Plan")],
    ),
    { t: "review", key: "planning" },
  ],
  requirements: [
    status("เริ่มขั้นที่ 3 — กำลังจัดทำความต้องการ", "Stage 3 started — generating requirements"),
    say(
      "ผมได้วิเคราะห์ความต้องการด้านฟังก์ชันและด้านที่ไม่ใช่ฟังก์ชันจากขอบเขตที่อนุมัติแล้ว",
      "I have derived functional and non-functional requirements from the approved scope.",
    ),
    { t: "pause", ms: 500 },
    say("มีประเด็นที่คลุมเครือสองเรื่องเกี่ยวกับการเผยแพร่เนื้อหาที่ต้องตัดสินใจ", "Two ambiguities about content publishing need a decision."),
    { t: "ask", questions: ["requirements.workflow", "requirements.scheduled"] },
    { t: "docs", keys: ["requirements-spec", "traceability"] },
    say(
      "ผลการตรวจสอบตามมาตรฐาน: ความต้องการด้านฟังก์ชัน 8 ข้อและด้านที่ไม่ใช่ฟังก์ชัน 3 ข้อ ทุกข้อมีรหัสเฉพาะ ทดสอบได้ และย้อนกลับไปยังขอบเขตงานได้",
      "Standards-based verification: 8 functional and 3 non-functional requirements, each uniquely identified, testable and traced to the scope.",
      [
        docRef("requirements-spec", "ข้อกำหนดความต้องการ", "Requirements Specification"),
        docRef("traceability", "บันทึกการตรวจสอบย้อนกลับ", "Traceability Record"),
      ],
    ),
    { t: "review", key: "requirements" },
  ],
  design: [
    status("เริ่มขั้นที่ 4 — กำลังสร้างต้นแบบการออกแบบ", "Stage 4 started — generating design prototype"),
    say("ผมกำลังสร้างต้นแบบสำหรับสี่หน้าจอตามที่กำหนดในความต้องการ", "I am generating the prototype for the four screens defined in the requirements."),
    { t: "call", handler: "design.generate" },
    { t: "docs", keys: ["software-design"] },
    say(
      "ต้นแบบการออกแบบพร้อมแล้วในแท็บ **ตัวอย่าง** เลือกคอมโพเนนต์ได้หนึ่งหรือหลายรายการ (กด Ctrl/⌘ ค้างไว้เพื่อเลือกหลายรายการ) แนบเข้ากับคำสั่ง แล้วอธิบายสิ่งที่ต้องการเปลี่ยนด้วยภาษาธรรมดา หรือสั่งโดยไม่เลือกคอมโพเนนต์ก็ได้",
      "The design prototype is ready in **Preview**. Select one or more components (Ctrl/⌘-click to multi-select), attach them, and describe changes in plain language. You can also give instructions without selecting anything.",
      [
        { kind: "preview", targetId: "home", label: L("ตัวอย่างการออกแบบ", "Design preview") },
        docRef("software-design", "การออกแบบซอฟต์แวร์", "Software Design"),
      ],
    ),
    { t: "call", handler: "design.enterEditing" },
  ],
  implementation: [
    status("เริ่มขั้นที่ 5 — กำลังพัฒนาแอปพลิเคชัน", "Stage 5 started — implementing the application"),
    say(
      "ผมกำลังพัฒนาการออกแบบและความต้องการที่อนุมัติแล้วเป็นแอปพลิเคชัน Next.js",
      "I am implementing the approved design and requirements as a Next.js application.",
    ),
    { t: "call", handler: "code.application" },
    { t: "pause", ms: 1000 },
    { t: "call", handler: "impl.firstBuild" },
    say(
      "บิลด์แรกที่ผ่านการตรวจสอบพร้อมแล้วในแท็บ **ตัวอย่าง** ผมกำลังทำขั้นตอนการเผยแพร่ใน CMS ให้เสร็จ",
      "The first verified build is available in **Preview**. I am completing the CMS publishing workflow.",
    ),
    { t: "pause", ms: 1200 },
    { t: "call", handler: "impl.secondBuild" },
    { t: "docs", keys: ["software-components", "impl-verification"] },
    say(
      "การตรวจสอบการพัฒนาผ่านแล้ว: ตรวจชนิดข้อมูล lint, unit test 64 รายการ และเปรียบเทียบทุกหน้าจอกับการออกแบบที่อนุมัติ",
      "Implementation verification passed: type check, lint, 64 unit tests, and a screen-by-screen comparison with the approved design.",
      [docRef("impl-verification", "ผลการตรวจสอบการพัฒนา", "Implementation Verification Results")],
    ),
    { t: "review", key: "implementation" },
  ],
  testing: [
    status("เริ่มขั้นที่ 6 — กำลังตรวจสอบทางเทคนิค", "Stage 6 started — executing technical verification"),
    say(
      "ผมกำลังดำเนินการกรณีทดสอบ 10 รายการ ครอบคลุม FR-01–FR-08 การเข้าถึง และประสิทธิภาพ",
      "I am executing 10 test cases covering FR-01–FR-08, accessibility and performance.",
    ),
    { t: "pause", ms: 1000 },
    status("การทดสอบฟังก์ชัน: ผ่าน 8/8 · การสแกนการเข้าถึง: ไม่พบข้อผิดพลาด", "Functional tests: 8/8 passed · Accessibility scan: 0 violations"),
    say("ผลประสิทธิภาพหนึ่งรายการต่ำกว่าเป้าหมายและต้องการการตัดสินใจจากคุณ", "One performance result is below target and needs your decision."),
    { t: "ask", questions: ["testing.performance"], then: "testing.afterPerformance" },
    { t: "docs", keys: ["test-cases", "test-report", "test-evidence"] },
    { t: "review", key: "testing" },
  ],
  uat: [
    status("เริ่มขั้นที่ 7 — กำลังดำเนินสถานการณ์การตรวจรับ", "Stage 7 started — running acceptance scenarios"),
    say(
      "ผมสร้างสถานการณ์การตรวจรับ 8 รายการจากความต้องการ และกำลังทดสอบกับตัวอย่างแอปพลิเคชันที่ผ่านการตรวจสอบ พร้อมเก็บหลักฐานทุกรายการ",
      "I derived 8 acceptance scenarios from the requirements and am executing them against the verified application preview, collecting evidence for each.",
    ),
    { t: "call", handler: "uat.run" },
  ],
  cicd: [
    status("เริ่มขั้นที่ 8 — กำลังเตรียม CI/CD และโครงสร้างพื้นฐาน", "Stage 8 started — preparing CI/CD and infrastructure"),
    say(
      "ผมกำลังเตรียมเวิร์กโฟลว์ GitHub Actions, นิยาม Terraform สำหรับ ECS บน Fargate, การกำหนดค่า ECR และการนำขึ้นใช้งานแบบ ECS rolling deployment",
      "I am preparing the GitHub Actions workflows, Terraform definitions for ECS on Fargate, ECR configuration and the ECS rolling deployment setup.",
    ),
    { t: "call", handler: "code.cicd" },
    say(
      "เวิร์กโฟลว์ Release ต้องใช้ข้อมูลรับรองสามรายการ: **AWS_DEPLOY_ROLE_ARN**, **CMS_DATABASE_URL** และ **CMS_SESSION_SECRET** สมาชิกที่มีสิทธิ์เพิ่มได้ในตั้งค่าโครงการ → ข้อมูลรับรอง ผมไม่สามารถสร้างหรืออ่านค่าของข้อมูลเหล่านี้ได้",
      "The release workflow needs three credentials: **AWS_DEPLOY_ROLE_ARN**, **CMS_DATABASE_URL** and **CMS_SESSION_SECRET**. Authorized members can add them in Project Settings → Credentials. I cannot create them or read their values.",
      [{ kind: "external", targetId: "settings:credentials", label: L("ตั้งค่าโครงการ → ข้อมูลรับรอง", "Project Settings → Credentials") }],
    ),
    { t: "ask", questions: ["cicd.credentials"], then: "cicd.afterCredentials" },
  ],
  handoff: [
    status("เริ่มขั้นที่ 9 — กำลังเตรียมการส่งมอบให้นักพัฒนา", "Stage 9 started — preparing developer handoff"),
    say(
      "ผมกำลังรวบรวมบันทึกการส่งมอบขั้นสุดท้าย และจัดทำผลงานที่อนุมัติแล้วทั้งหมดเป็น PDF และ DOCX ที่แก้ไขได้",
      "I am compiling the final handoff record and rendering every approved work product as PDF and editable DOCX.",
    ),
    { t: "docs", keys: ["handoff-record"] },
    say(
      "ยังไม่มีการเผยแพร่ใด ๆ ทั้งสองรีโพสิทอรีจะว่างอยู่จนกว่าคุณจะอนุมัติการส่งมอบ",
      "Nothing has been published yet. Both repositories remain unpopulated until you approve the handoff.",
      [docRef("handoff-record", "บันทึกการส่งมอบให้นักพัฒนา", "Developer Handoff Record")],
    ),
    { t: "review", key: "handoff" },
  ],
};
