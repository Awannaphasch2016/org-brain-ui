/**
 * MOCK ONLY — the scripted sample Software Factory run. Each stage is a list
 * of serializable steps interpreted by the mock engine. All text is bilingual
 * (Thai / English, see ../l10n.ts) and may use {project}, {appRepo},
 * {isoRepo} placeholders.
 */
import type { AnswerValue, FeatureIssue, QuestionOption, QuestionType, Reference, ReviewFact, StageKey, VerificationResult } from "@/domain/types";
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
  "tor.languages": {
    type: "single_choice",
    title: L("ภาษาของเว็บไซต์สาธารณะ", "Public website languages"),
    prompt: L("เว็บไซต์สาธารณะต้องรองรับภาษาใดบ้างเมื่อเปิดใช้งาน", "Which languages must the public website support at launch?"),
    explanation: L(
      "เอกสารรับโครงการระบุกลุ่มผู้เยี่ยมชมทั้งชาวไทยและชาวต่างชาติ แต่ไม่ได้ระบุภาษาที่ต้องรองรับเมื่อเปิดใช้งาน ซึ่งมีผลต่อช่องข้อมูลใน CMS และโครงสร้าง URL",
      "The TOR describes both local and international visitors but does not state the launch languages. This affects content fields in the CMS and URL structure.",
    ),
    options: [
      { ...opt("th_en", "ภาษาไทยและภาษาอังกฤษ", "Thai and English"), verdict: "recommended" },
      { ...opt("th", "ภาษาไทยเท่านั้น", "Thai only", "ผู้เยี่ยมชมส่วนใหญ่เป็นคนไทย", "most visitors are local"), verdict: "good_if" },
      {
        ...opt("en", "ภาษาอังกฤษเท่านั้น", "English only"),
        verdict: "not_recommended",
        warning: L("TOR ระบุผู้เยี่ยมชมชาวไทย จึงต้องแปลเนื้อหาเพิ่มภายหลัง", "The TOR names local visitors, so Thai content would have to be added later."),
      },
    ],
    recommended: { type: "single_choice", optionId: "th_en" },
  },
  "tor.ticketing": {
    type: "yes_no",
    title: L("การจำหน่ายตั๋วออนไลน์", "Online ticket sales"),
    prompt: L(
      "เว็บไซต์ใหม่ควรจำหน่ายตั๋วโดยตรง (รวมถึงการรับชำระเงิน) หรือไม่",
      "Should the new website sell tickets directly (including payment processing)?",
    ),
    explanation: L(
      "เอกสารรับโครงการกล่าวถึงผู้ให้บริการจำหน่ายตั๋วรายเดิม การลิงก์ไปยังผู้ให้บริการนั้นทำให้การรับชำระเงินอยู่นอกขอบเขต",
      "The TOR mentions an existing ticketing provider. Linking to it keeps payment processing out of scope.",
    ),
    recommended: { type: "yes_no", value: false, note: L("ลิงก์ไปยังผู้ให้บริการจำหน่ายตั๋วรายเดิมแทน", "Link to the existing ticketing provider instead.") },
  },
  "tor.content": {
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
  "tor.contentOwner": {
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
  "plan.checkpoints": {
    type: "multi_choice",
    title: L("จุดตรวจสอบร่วมกับลูกค้า", "Client checkpoints"),
    prompt: L("หมุดหมายใดที่ต้องมีการตรวจสอบร่วมกับลูกค้าอย่างเป็นทางการ", "Which milestones require a formal client checkpoint?"),
    options: [
      opt("req", "อนุมัติความต้องการ", "Requirements approved"),
      opt("arc", "อนุมัติสถาปัตยกรรม", "Architecture approved"),
      opt("bld", "ตรวจสอบบิลด์แล้ว", "Build verified"),
      opt("uat", "ตรวจรับ UAT แล้ว", "UAT accepted"),
      opt("rel", "ออกรุ่นขึ้นใช้งานจริง", "Released to production"),
    ],
    recommended: { type: "multi_choice", optionIds: ["req", "arc", "uat", "rel"] },
    docRefs: ["project-plan"],
  },
  "plan.timeline": {
    type: "single_choice",
    title: L("กำหนดการออกรุ่น", "Target release"),
    prompt: L("แผนควรใช้กรอบเวลาใดสำหรับการออกรุ่นขึ้นใช้งานจริง", "Which target timeline should the plan use for the production release?"),
    options: [
      opt("8", "8 สัปดาห์", "8 weeks", "ต้องได้รับเนื้อหาภายในสัปดาห์ที่ 3", "Requires content delivered by week 3"),
      opt("10", "10 สัปดาห์", "10 weeks", "สมดุล สอดคล้องกับขอบเขตงาน", "Balanced; matches the TOR scope"),
      opt("12", "12 สัปดาห์", "12 weeks", "มีเวลาสำรองกรณีเนื้อหาล่าช้า", "Includes buffer for content delays"),
    ],
    recommended: { type: "single_choice", optionId: "10" },
  },
  "srs.workflow": {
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
  "srs.scheduled": {
    type: "yes_no",
    title: L("การตั้งเวลาเผยแพร่", "Scheduled publishing"),
    prompt: L(
      "นิทรรศการที่ได้รับอนุมัติแล้วควรตั้งเวลาเผยแพร่ล่วงหน้าได้หรือไม่",
      "Should approved exhibitions support scheduled publishing at a future date and time?",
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
  "tst.performance": {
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
  // ST-UAT-08: as in Slack since org-brain #424, the link and HOW to sign in; never a password, token or other secret.
  "uat.walkthrough": {
    type: "free_text",
    title: L("ลิงก์สำหรับทดลองใช้และวิธีเข้าสู่ระบบ", "Walkthrough link and how to sign in"),
    prompt: L(
      "กรุณาให้ลิงก์ preview ที่ใช้ทดลองใช้งานสำหรับการตรวจรับ และบอกวิธีเข้าสู่ระบบ: ใช้วิธีใด (เช่น ลิงก์ทางอีเมล หรือบัญชีทดสอบ) และทีมเก็บบัญชีไว้ที่ใด อย่าพิมพ์รหัสผ่าน โทเคน หรือข้อมูลลับอื่นใด",
      "Please give the preview link for the acceptance walkthrough, and tell me how to sign in: the method (for example an email link or a test account) and where the team keeps the account. Don't type a password, token or any other secret.",
    ),
    explanation: L(
      "ผมต้องเปิด preview และเข้าสู่ระบบเพื่อทดลองใช้งานตามสถานการณ์การตรวจรับ ผมไม่บันทึกข้อมูลลับใด ๆ จึงถามเฉพาะวิธีเข้าสู่ระบบ",
      "I need to open the preview and sign in to walk through the acceptance scenarios. I record no secrets, so I only ask how to sign in.",
    ),
    recommended: {
      type: "free_text",
      text: L(
        "https://riverside-museum-git-uat.vercel.app ใช้ลิงก์เข้าสู่ระบบทางอีเมลด้วยบัญชีทดสอบ uat@ ซึ่งทีมเก็บไว้ในตู้นิรภัยรหัสผ่านของทีม",
        "https://riverside-museum-git-uat.vercel.app — sign in with an email link to the uat@ test account; the team keeps it in the team password vault.",
      ),
    },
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

};

export interface ReviewSpec {
  summary: string;
  kind?: "stage" | "closure";
  verification: VerificationResult[];
  issues?: string[];
  /** The card's facts; {placeholders} are filled by the engine. */
  facts?: ReviewFact[];
  featureIssues?: FeatureIssue[];
  /** Closure: only members with this role may approve (the PM; Slack's "PM only"). */
  approverRole?: string;
}

const v = (id: string, th: string, en: string, outcome: VerificationResult["outcome"] = "pass", dth?: string, den?: string): VerificationResult => ({
  id,
  label: L(th, en),
  outcome,
  detail: dth && den ? L(dth, den) : undefined,
});

export const REVIEWS: Record<StageKey, ReviewSpec> = {
  tor: {
    summary: L("การตีความข้อมูลรับโครงการและขอบเขตเบื้องต้นพร้อมให้ตรวจทานแล้ว", "The TOR interpretation and initial scope are ready for review."),
    verification: [
      v("v1", "อ่าน TOR ครบถ้วน", "The TOR was read in full"),
      v("v2", "คำถามที่ต้องชี้แจงได้รับคำตอบครบ", "Clarifying questions resolved"),
    ],
  },
  plan: {
    summary: L("แผนโครงการ หมุดหมาย และบันทึกความคืบหน้าพร้อมให้ตรวจทานแล้ว", "Project plan, milestones and progress record are ready for review."),
    verification: [
      v("v1", "หมุดหมายครอบคลุมทั้งสิบขั้นตอน", "Milestones cover all ten steps"),
      v("v2", "ความเสี่ยงทุกข้อมีแนวทางลดผลกระทบ", "Risks have mitigations"),
    ],
  },
  srs: {
    summary: L("ข้อกำหนดความต้องการและบันทึกการตรวจสอบย้อนกลับพร้อมให้ตรวจทานแล้ว", "Requirements specification and traceability record are ready for review."),
    verification: [
      v("v1", "ความต้องการทุกข้อมีรหัสเฉพาะและทดสอบได้", "Requirements are uniquely identified and testable"),
      v("v2", "ความต้องการทุกข้อย้อนกลับไปยังขอบเขตงานได้", "Every requirement traced to the TOR scope"),
      v("v3", "ประเด็นที่คลุมเครือได้รับการยืนยันจากผู้เกี่ยวข้อง", "Ambiguities resolved with stakeholders"),
    ],
  },
  arc: {
    summary: L(
      "เอกสารสถาปัตยกรรม (การออกแบบซอฟต์แวร์) พร้อมให้ตรวจทานแล้ว",
      "The architecture (Software Design) is ready for review.",
    ),
    verification: [
      v("v1", "ทุกหน้าจอเชื่อมโยงกับความต้องการ", "All screens map to requirements"),
      v("v2", "การออกแบบสอดคล้องกับข้อกำหนดความต้องการ", "Design consistent with the Requirements Specification"),
    ],
  },
  iss: {
    summary: L(
      "แผนอิสชูของฟีเจอร์พร้อมให้ตรวจทานแล้ว: อิสชู 6 รายการครอบคลุมทุกองค์ประกอบของสถาปัตยกรรมที่อนุมัติ เมื่ออนุมัติจะสร้างอิสชูใน GitHub แล้วตั้งค่าโฮสติ้งและฐานข้อมูล",
      "The Feature-Issue Plan is ready for review: 6 feature issues cover every component of the approved architecture. Once approved, the GitHub issues are created, then hosting and the database are set up.",
    ),
    verification: [
      v("v1", "ตรวจสอบความถูกต้องของแผน", "Plan validation"),
      v("v2", "ทุกองค์ประกอบมีอิสชู (4/4)", "Every component has a feature issue (4/4)"),
      v("v3", "ทุกอิสชูย้อนกลับไปยังความต้องการได้ (FR-01–FR-08)", "Every feature issue traces to requirements (FR-01–FR-08)"),
      v("v4", "การเชื่อมต่อโฮสติ้งพร้อม (Vercel)", "Hosting connection ready (Vercel)", "pass", "การเชื่อมต่อขององค์กร", "organization connection"),
      v("v5", "การเชื่อมต่อฐานข้อมูลพร้อม (Neon)", "Database connection ready (Neon)", "pass", "การเชื่อมต่อขององค์กร", "organization connection"),
    ],
    facts: [
      { label: L("การตรวจสอบ", "Validation"), value: L("ผ่าน", "Passed") },
      { label: L("อิสชูของฟีเจอร์", "Feature issues"), value: "6" },
      { label: L("องค์ประกอบที่มีอิสชู", "Components with an issue"), value: "4/4" },
      { label: L("ลำดับการพัฒนา", "Build order"), value: "ISS-001 → ISS-002 → ISS-003 → ISS-004 → ISS-005 → ISS-006" },
      { label: L("โฮสติ้ง", "Hosting"), value: L("UAT: Vercel preview · ออกรุ่น: Vercel production", "UAT: Vercel preview · Release: Vercel production") },
      { label: L("ฐานข้อมูล", "Database"), value: L("Neon Postgres (branch production และ preview)", "Neon Postgres (production and preview branches)") },
    ],
    featureIssues: [
      { id: "ISS-001", title: L("โครงเว็บไซต์และการกำหนดเส้นทางสองภาษา", "Site shell and bilingual routing"), component: "i18n", requirementIds: ["FR-08"] },
      { id: "ISS-002", title: L("หน้าแรกและรายการนิทรรศการพร้อมตัวกรองวันที่", "Home and exhibition listing with date filter"), component: L("หน้าเว็บไซต์", "Site pages"), requirementIds: ["FR-01", "FR-02"] },
      { id: "ISS-003", title: L("หน้ารายละเอียดนิทรรศการ", "Exhibition detail page"), component: L("หน้าเว็บไซต์", "Site pages"), requirementIds: ["FR-03"] },
      { id: "ISS-004", title: L("หน้าการเยี่ยมชมและลิงก์จองตั๋ว", "Visit page and ticket booking link"), component: L("หน้าเว็บไซต์", "Site pages"), requirementIds: ["FR-04", "FR-05"] },
      { id: "ISS-005", title: L("เครื่องมือแก้ไขนิทรรศการใน CMS และการอัปโหลดภาพ", "CMS exhibition editor and image upload"), component: L("โมดูล CMS, บริการสื่อ", "CMS module, Media service"), requirementIds: ["FR-06"] },
      { id: "ISS-006", title: L("ขั้นตอนการเผยแพร่และการตั้งเวลาเผยแพร่", "Publishing workflow and scheduled publishing"), component: L("โมดูล CMS", "CMS module"), requirementIds: ["FR-07"] },
    ],
  },
  bld: {
    summary: L("พัฒนาแอปพลิเคชันและตรวจสอบเทียบกับข้อกำหนดที่อนุมัติแล้ว", "The application is implemented and verified against the approved specifications."),
    verification: [
      v("v1", "ตรวจสอบชนิดข้อมูลและ lint", "Type check and lint"),
      v("v2", "Unit test (64 รายการ)", "Unit tests (64)"),
      v("v3", "หน้าจอตรงกับการออกแบบที่อนุมัติ (4/4)", "Screens match approved design (4/4)"),
      v("v4", "ครอบคลุมความต้องการ FR-01–FR-08", "Requirements coverage FR-01–FR-08"),
    ],
  },
  tst: {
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
  rel: {
    summary: L(
      "บันทึกการออกรุ่นพร้อมให้ตรวจทานแล้ว เมื่ออนุมัติ บิลด์ที่อนุมัติจะถูกนำขึ้นใช้งานจริงทันที",
      "The Release Notes are ready for review. Once approved, the approved build is deployed to production.",
    ),
    verification: [
      v("v1", "ฐานที่อนุมัติแล้วตรงกับคอมมิตที่จะออกรุ่น (8/8)", "Approved baselines match the release commit (8/8)"),
      v("v2", "บันทึกการออกรุ่นระบุข้อจำกัดที่ทราบแล้วทุกข้อ", "Release notes name every known limitation"),
      v("v3", "ไม่มีข้อบกพร่องระดับ Critical ที่ยังเปิดอยู่", "No open Critical defects"),
      v("v4", "CI ผ่านบนคอมมิตที่จะออกรุ่น", "CI passes on the release commit"),
      v("v5", "การเชื่อมต่อโฮสติ้งพร้อม (Vercel)", "Hosting connection ready (Vercel)", "pass", "การเชื่อมต่อขององค์กร", "organization connection"),
    ],
    facts: [
      { label: L("การส่งมอบ", "Delivery"), value: L("ซอร์สโค้ด เอกสาร และบันทึกการออกรุ่น", "Source, documents and release notes") },
      { label: L("การนำขึ้นใช้งานจริง", "Production deployment"), value: L("เริ่มเมื่ออนุมัติขั้นออกรุ่น (Vercel)", "Starts when Release is approved (Vercel)") },
      { label: L("ฐานที่อนุมัติแล้วที่ตรวจสอบ", "Approved baselines verified"), value: "8/8" },
      { label: L("ไฟล์ในแพ็กเกจ", "Files in the package"), value: "{files}" },
      { label: L("ข้อจำกัดที่ทราบแล้ว", "Known limitations"), value: "{limitations}" },
    ],
  },
  cls: {
    kind: "closure",
    approverRole: "role_lead",
    summary: L(
      "รายงานการปิดโครงการพร้อมให้ตรวจทานแล้ว การอนุมัติเป็นการปิดโครงการ",
      "The Project Closure Report is ready for review. Approve closes the project.",
    ),
    verification: [
      v("v1", "ตรวจสอบฐานที่อนุมัติแล้ว (9/9)", "Approved baselines verified (9/9)"),
      v("v2", "ทุกรายการที่ส่งต่อมีผู้รับผิดชอบ", "Every handed-over item has an owner"),
      v("v3", "บทเรียนที่ได้รับอ้างอิงข้อค้นพบ", "Lessons learned cite findings"),
    ],
    facts: [
      { label: L("ฐานที่อนุมัติแล้วที่ตรวจสอบ", "Approved baselines verified"), value: "9/9" },
      { label: L("ระบบใช้งานจริง", "Production"), value: "{productionUrl}", url: "{productionUrl}" },
      { label: L("รายการที่ส่งต่อ", "Handed-over items"), value: L("4 รายการ แต่ละรายการมีผู้รับผิดชอบ", "4, each with an owner") },
      { label: L("บทเรียนที่ได้รับ", "Lessons learned"), value: L("3 ข้อ แต่ละข้ออ้างอิงข้อค้นพบ", "3, each citing a finding") },
    ],
  },
};

const docRef = (key: string, th: string, en: string) => ({ kind: "document" as const, targetId: key, label: L(th, en) });
const previewRef = (buildId?: string) => ({ kind: "preview" as const, targetId: "home", label: buildId ? L(`ตัวอย่าง ${buildId}`, `Preview ${buildId}`) : L("ตัวอย่างแอปพลิเคชัน", "Application preview") });
const say = (th: string, en: string, refs?: Reference[]): Step => ({ t: "say", text: L(th, en), refs });
const status = (th: string, en: string): Step => ({ t: "say", kind: "status", text: L(th, en) });

export const STAGE_SCRIPTS: Record<StageKey, Step[]> = {
  tor: [
    status("เริ่มขั้นที่ 1 — กำลังอ่าน TOR ของโครงการ", "Stage 1 started — reading the TOR"),
    { t: "call", handler: "tor.readInputs" },
    { t: "pause", ms: 600 },
    say(
      "บางประเด็นยังไม่ระบุชัดเจนในข้อมูลนำเข้า ผมต้องการการตัดสินใจจากทีมก่อนสรุปขอบเขตงาน",
      "A few points are not stated clearly in the inputs. I need the team's decisions before I can finalize the scope.",
    ),
    { t: "ask", questions: ["tor.languages", "tor.ticketing", "tor.content", "tor.contentOwner"], then: "tor.afterQuestions" },
    say(
      "ขอบคุณครับ ผมกำลังจัดทำเอกสารการตีความขอบเขตงานและสรุปขอบเขตเบื้องต้น",
      "Thank you. I am preparing the Statement of Work Interpretation and the Initial Scope Summary.",
    ),
    { t: "docs", keys: ["sow-interpretation", "scope-summary"] },
    { t: "review", key: "tor" },
  ],
  plan: [
    status("เริ่มขั้นที่ 2 — กำลังจัดทำแผนโครงการ", "Stage 2 started — preparing the project plan"),
    say(
      "ผมกำลังร่างแผนโครงการจากขอบเขตที่อนุมัติแล้ว มีการตัดสินใจด้านการวางแผนสองเรื่องที่ต้องการข้อมูลจากคุณ",
      "I am drafting the Project Plan from the approved scope. Two planning decisions need your input.",
    ),
    { t: "ask", questions: ["plan.checkpoints", "plan.timeline"] },
    { t: "docs", keys: ["project-plan", "progress-status"] },
    say(
      "แผนใช้เทคโนโลยีการส่งมอบมาตรฐานขององค์กร: Vercel, Neon Postgres และ GitHub Actions",
      "The plan uses the organization's default delivery technology: Vercel, Neon Postgres and GitHub Actions.",
      [docRef("project-plan", "แผนโครงการ", "Project Plan")],
    ),
    { t: "review", key: "plan" },
  ],
  srs: [
    status("เริ่มขั้นที่ 3 — กำลังจัดทำความต้องการ (SRS)", "Stage 3 started — writing the requirements (SRS)"),
    say(
      "ผมได้วิเคราะห์ความต้องการด้านฟังก์ชันและด้านที่ไม่ใช่ฟังก์ชันจากขอบเขตที่อนุมัติแล้ว",
      "I have derived functional and non-functional requirements from the approved scope.",
    ),
    { t: "pause", ms: 500 },
    say("มีประเด็นที่คลุมเครือสองเรื่องเกี่ยวกับการเผยแพร่เนื้อหาที่ต้องตัดสินใจ", "Two ambiguities about content publishing need a decision."),
    { t: "ask", questions: ["srs.workflow", "srs.scheduled"] },
    { t: "docs", keys: ["requirements-spec", "traceability"] },
    say(
      "ผลการตรวจสอบตามมาตรฐาน: ความต้องการด้านฟังก์ชัน 8 ข้อและด้านที่ไม่ใช่ฟังก์ชัน 3 ข้อ ทุกข้อมีรหัสเฉพาะ ทดสอบได้ และย้อนกลับไปยังขอบเขตงานได้",
      "Standards-based verification: 8 functional and 3 non-functional requirements, each uniquely identified, testable and traced to the scope.",
      [
        docRef("requirements-spec", "ข้อกำหนดความต้องการ", "Requirements Specification"),
        docRef("traceability", "บันทึกการตรวจสอบย้อนกลับ", "Traceability Record"),
      ],
    ),
    { t: "review", key: "srs" },
  ],
  arc: [
    status("เริ่มขั้นที่ 4 — กำลังจัดทำเอกสารสถาปัตยกรรม", "Stage 4 started — preparing the architecture document"),
    say(
      "ผมกำลังจัดทำเอกสารการออกแบบซอฟต์แวร์ ได้แก่ สถาปัตยกรรม หน้าจอสี่หน้าที่กำหนดในความต้องการ และหมายเหตุการโต้ตอบ",
      "I am writing the Software Design: the architecture, the four screens defined in the requirements, and the interaction notes.",
    ),
    { t: "docs", keys: ["software-design"] },
    say(
      "ผลการตรวจสอบ: ทุกหน้าจอเชื่อมโยงกับความต้องการ และการออกแบบสอดคล้องกับข้อกำหนดความต้องการ",
      "Verification: every screen maps to a requirement, and the design is consistent with the Requirements Specification.",
      [docRef("software-design", "การออกแบบซอฟต์แวร์", "Software Design")],
    ),
    { t: "review", key: "arc" },
  ],
  iss: [
    status("เริ่มขั้นที่ 5 — กำลังวางแผนอิสชูของฟีเจอร์", "Stage 5 started — planning the feature issues"),
    say(
      "ผมกำลังแบ่งสถาปัตยกรรมที่อนุมัติแล้วเป็นอิสชูของฟีเจอร์ โดยแต่ละอิสชูสร้างหนึ่งองค์ประกอบ และเรียงตามลำดับการพัฒนา",
      "I am splitting the approved architecture into feature issues, one per component, in build order.",
    ),
    { t: "docs", keys: ["feature-issues"] },
    say(
      "แผนมีอิสชู 6 รายการครอบคลุมทั้ง 4 องค์ประกอบ เมื่ออนุมัติแล้ว ผมจะสร้างอิสชูใน GitHub จากนั้นตั้งค่าโฮสติ้งบน Vercel และฐานข้อมูล Neon",
      "The plan has 6 feature issues covering all 4 components. Once it is approved, I create the GitHub issues, then set up hosting on Vercel and the Neon database.",
      [docRef("feature-issues", "แผนอิสชูของฟีเจอร์", "Feature-Issue Plan")],
    ),
    { t: "review", key: "iss" },
  ],
  bld: [
    status("เริ่มขั้นที่ 6 — กำลังพัฒนาแอปพลิเคชันตามอิสชู", "Stage 6 started — building the application, issue by issue"),
    say(
      "ผมกำลังพัฒนาอิสชู ISS-001 ถึง ISS-006 ตามลำดับเป็นแอปพลิเคชัน Next.js แต่ละบิลด์มี preview deployment บน Vercel",
      "I am building issues ISS-001 to ISS-006 in order as a Next.js application. Each build gets a preview deployment on Vercel.",
    ),
    { t: "call", handler: "code.application" },
    { t: "pause", ms: 1000 },
    { t: "call", handler: "bld.firstBuild" },
    say(
      "บิลด์แรกที่ผ่านการตรวจสอบพร้อมแล้วในแท็บ **ตัวอย่าง** ผมกำลังทำขั้นตอนการเผยแพร่ใน CMS ให้เสร็จ",
      "The first verified build is available in **Preview**. I am completing the CMS publishing workflow.",
    ),
    { t: "pause", ms: 1200 },
    { t: "call", handler: "bld.secondBuild" },
    { t: "docs", keys: ["software-components", "impl-verification"] },
    say(
      "การตรวจสอบการพัฒนาผ่านแล้ว: ตรวจชนิดข้อมูล lint, unit test 64 รายการ และเปรียบเทียบทุกหน้าจอกับการออกแบบที่อนุมัติ",
      "Implementation verification passed: type check, lint, 64 unit tests, and a screen-by-screen comparison with the approved design.",
      [docRef("impl-verification", "ผลการตรวจสอบการพัฒนา", "Implementation Verification Results")],
    ),
    { t: "review", key: "bld" },
  ],
  tst: [
    status("เริ่มขั้นที่ 7 — กำลังตรวจสอบทางเทคนิค", "Stage 7 started — executing technical verification"),
    say(
      "ผมกำลังดำเนินการกรณีทดสอบ 10 รายการกับ preview ของบิลด์ build-2 ครอบคลุม FR-01–FR-08 การเข้าถึง และประสิทธิภาพ",
      "I am executing 10 test cases against the build-2 preview, covering FR-01–FR-08, accessibility and performance.",
      [previewRef("build-2")],
    ),
    { t: "pause", ms: 1000 },
    { t: "call", handler: "tst.browserVerify" },
    status("การทดสอบฟังก์ชัน: ผ่าน 8/8 · การสแกนการเข้าถึง: ไม่พบข้อผิดพลาด", "Functional tests: 8/8 passed · Accessibility scan: 0 violations"),
    say("ผลประสิทธิภาพหนึ่งรายการต่ำกว่าเป้าหมายและต้องการการตัดสินใจจากคุณ", "One performance result is below target and needs your decision."),
    { t: "ask", questions: ["tst.performance"], then: "tst.afterPerformance" },
    { t: "docs", keys: ["test-cases", "test-report", "test-evidence"] },
    { t: "review", key: "tst" },
  ],
  uat: [
    status("เริ่มขั้นที่ 8 — กำลังดำเนินสถานการณ์การตรวจรับ", "Stage 8 started — running acceptance scenarios"),
    say(
      "ผมสร้างสถานการณ์การตรวจรับ 8 รายการจากความต้องการ และกำลังทดสอบกับ preview ของบิลด์ล่าสุดที่ผ่านการทดสอบ พร้อมเก็บหลักฐานทุกรายการ",
      "I derived 8 acceptance scenarios from the requirements and am executing them against the preview of the latest tested build, collecting evidence for each.",
      [previewRef()],
    ),
    { t: "ask", questions: ["uat.walkthrough"] },
    { t: "call", handler: "uat.run" },
  ],
  rel: [
    status("เริ่มขั้นที่ 9 — กำลังเตรียมการออกรุ่น", "Stage 9 started — preparing the release"),
    say(
      "ผมกำลังตรวจสอบฐานที่อนุมัติแล้วทั้งหมดเทียบกับคอมมิตที่จะออกรุ่น และเขียนบันทึกการออกรุ่นพร้อมข้อจำกัดที่ทราบแล้ว",
      "I am verifying every approved baseline against the release commit and writing the Release Notes, including the known limitations.",
    ),
    { t: "call", handler: "code.release" },
    { t: "call", handler: "rel.finish" },
  ],
  cls: [
    status("เริ่มขั้นที่ 10 — กำลังเตรียมการปิดโครงการ", "Stage 10 started — preparing the project closure"),
    say(
      "ผมกำลังจัดทำรายงานการปิดโครงการ: ตรวจสอบฐานที่อนุมัติแล้ว ระบุผู้รับผิดชอบของรายการที่ส่งต่อ และสรุปบทเรียนที่ได้รับจากข้อค้นพบ",
      "I am writing the Project Closure Report: verifying the approved baselines, naming an owner for each handed-over item and citing findings as lessons learned.",
    ),
    { t: "docs", keys: ["closure-report"] },
    say(
      "เฉพาะ PM เท่านั้นที่อนุมัติการปิดโครงการได้ การอนุมัติเป็นการปิดโครงการ",
      "Only the PM approves Closure. Approving it closes the project.",
      [docRef("closure-report", "รายงานการปิดโครงการ", "Project Closure Report")],
    ),
    { t: "review", key: "cls" },
  ],
};

/**
 * What happens after a step's card is approved, before the next step starts.
 * As in Slack: the Feature-issue plan creates the GitHub issues and sets up
 * hosting and the database (ST-ISS-08); Release starts the production
 * deployment (ST-REL-08). Closure closes the project instead (engine).
 */
/**
 * D12: the scripts a step runs when the defect-fix loop re-opens it (round 2, 3, …).
 * Testing approved with an open major or critical defect → a defect-fix build → Testing again.
 */
export const REWORK_SCRIPTS: Partial<Record<StageKey, Step[]>> = {
  bld: [
    status("เริ่มบิลด์แก้ไขข้อบกพร่อง — กำลังแก้ DEF-01", "Defect-fix build started — fixing DEF-01"),
    say(
      "ผลการทดสอบมีข้อบกพร่องระดับ major ที่ยังเปิดอยู่ 1 รายการ (DEF-01: นิทรรศการที่ตั้งเวลาเผยแพร่ช้าไป 1 ชั่วโมง) ผมกำลังแก้ไขในโค้ดแอปพลิเคชัน แล้วจะตรวจสอบการพัฒนาอีกครั้ง",
      "The test report has 1 open major defect (DEF-01: scheduled exhibitions publish one hour late). I am fixing it in the application code, then I will run implementation verification again.",
    ),
    { t: "pause", ms: 1000 },
    { t: "call", handler: "bld.defectFix" },
    say(
      "แก้ DEF-01 แล้ว: การตั้งเวลาเผยแพร่ใช้เขตเวลาของพิพิธภัณฑ์ (Asia/Bangkok) และมี unit test ใหม่ 2 รายการ การตรวจสอบการพัฒนาผ่านแล้ว",
      "DEF-01 is fixed: scheduled publishing now uses the museum's time zone (Asia/Bangkok), with 2 new unit tests. Implementation verification passed.",
      [docRef("impl-verification", "ผลการตรวจสอบการพัฒนา", "Implementation Verification Results")],
    ),
    { t: "review", key: "bld" },
  ],
  tst: [
    status("ทดสอบอีกครั้งหลังบิลด์แก้ไขข้อบกพร่อง", "Testing again after the defect-fix build"),
    say(
      "ผมกำลังดำเนินการกรณีทดสอบทั้ง 10 รายการอีกครั้งกับ preview ของบิลด์ที่แก้ไขแล้ว (build-3) รวมถึงการทดสอบซ้ำของ DEF-01",
      "I am executing all 10 test cases again against the fixed build's preview (build-3), including a retest of DEF-01.",
      [previewRef("build-3")],
    ),
    { t: "pause", ms: 1000 },
    { t: "call", handler: "tst.browserVerify" },
    status("การทดสอบฟังก์ชัน: ผ่าน 10/10 · DEF-01: ปิดแล้ว", "Functional tests: 10/10 passed · DEF-01: closed"),
    { t: "call", handler: "tst.retest" },
    { t: "review", key: "tst" },
  ],
};

export const APPROVAL_STEPS: Partial<Record<StageKey, Step[]>> = {
  iss: [{ t: "call", handler: "iss.setup" }],
  rel: [{ t: "call", handler: "rel.deploy" }],
};
