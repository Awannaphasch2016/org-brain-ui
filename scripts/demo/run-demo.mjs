/**
 * WeWebPlus demo recording script (Playwright).
 *
 * Plays the full Software Factory workflow in a visible browser window, from
 * creating a new project to Completed, with a visible cursor and short
 * captions so a screen recording is easy to follow.
 *
 *   node scripts/demo/run-demo.mjs        → Thai (default)
 *   node scripts/demo/run-demo.mjs en     → English
 *
 * Environment (optional):
 *   DEMO_URL=http://localhost:3000   app URL
 *   DEMO_HEADLESS=1                  run without a window (validation)
 *   DEMO_SHOTS=<dir>                 save a screenshot at each step (validation)
 *   DEMO_PACE=1                      pause multiplier (e.g. 0.3 for fast validation)
 *   DEMO_KEEP_OPEN=0                 close the window when finished
 *   DEMO_VIDEO=<file.webm>           also save a 1920×1080 video of the run (use with DEMO_HEADLESS=1)
 *
 * Simulated team members (Ploy, Arthit) are played by the app's mock backend:
 * they respond 1–3 s after they become the blocker. This script only acts as
 * the signed-in user (Nida).
 */
import { chromium } from "playwright";
import { mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const lang = process.argv[2] === "en" ? "en" : "th";
const BASE = process.env.DEMO_URL ?? "http://localhost:3000";
const HEADLESS = process.env.DEMO_HEADLESS === "1";
const SHOTS = process.env.DEMO_SHOTS;
const VIDEO = process.env.DEMO_VIDEO;
const PACE = Number(process.env.DEMO_PACE ?? "1");
const D = (await import(new URL(`../../src/i18n/${lang}.ts`, import.meta.url).href))[lang];
const th = lang === "th";
const T = (thai, english) => (th ? thai : english);

const PROJECT_NAME = T("เว็บไซต์พิพิธภัณฑ์ริมน้ำ", "Riverside Museum Website");
const PROJECT_DESC = T(
  "เว็บไซต์สาธารณะสองภาษาและระบบจัดการนิทรรศการของพิพิธภัณฑ์ริมน้ำ",
  "Bilingual public website and exhibition CMS for the Riverside Museum.",
);
const APP_REPO = "riverside-museum/riverside-museum-web";
const ISO_REPO = "riverside-museum/riverside-museum-web-iso-29110-deliverables";
const REJECT_REASON = T(
  "FR-04 ยังกว้างเกินไป ต้องระบุข้อมูลการเข้าถึงสำหรับผู้พิการ เช่น ทางลาดและรถเข็น",
  "FR-04 is too vague: it must specify accessibility information such as step-free access and wheelchairs.",
);
const TIMEOUT = 120_000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms * PACE));
const re = (s) => new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
const prefix = (s) => re(s.split("{")[0].trim());

// ---------------------------------------------------------------------------
// Browser, cursor and captions
// ---------------------------------------------------------------------------

/** Visible window: Microsoft Edge (built into Windows), then Chrome, then the bundled Chromium. */
async function launchBrowser() {
  const args = HEADLESS ? [] : ["--start-maximized"];
  const channels = HEADLESS ? [undefined] : ["msedge", "chrome", undefined];
  let lastError;
  for (const channel of channels) {
    try {
      return await chromium.launch({ headless: HEADLESS, channel, args });
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}
const browser = await launchBrowser();
const context = await browser.newContext({
  ...(HEADLESS ? { viewport: { width: 1920, height: 1080 } } : { viewport: null }),
  ...(VIDEO ? { recordVideo: { dir: dirname(VIDEO), size: { width: 1920, height: 1080 } } } : {}),
});
await context.addInitScript((l) => {
  try {
    localStorage.setItem("wewebplus.locale", l);
  } catch {
    /* ignore */
  }
}, lang);
const page = await context.newPage();
page.setDefaultTimeout(TIMEOUT);
let shot = 0;

async function ensureOverlay() {
  await page.evaluate(() => {
    if (document.getElementById("demo-cursor")) return;
    const style = document.createElement("style");
    style.id = "demo-style";
    style.textContent = `
      #demo-cursor { position: fixed; left: 0; top: 0; width: 26px; height: 26px; z-index: 2147483647; pointer-events: none;
        transition: transform .5s cubic-bezier(.3,.7,.3,1); transform: translate(960px, 540px); filter: drop-shadow(0 2px 3px rgba(0,0,0,.35)); }
      #demo-ripple { position: fixed; width: 36px; height: 36px; margin: -18px 0 0 -18px; border-radius: 50%; z-index: 2147483646;
        pointer-events: none; border: 3px solid rgba(37,99,235,.9); opacity: 0; }
      #demo-ripple.on { animation: demo-ripple .55s ease-out; }
      @keyframes demo-ripple { 0% { transform: scale(.4); opacity: 1; } 100% { transform: scale(1.6); opacity: 0; } }
      #demo-caption { position: fixed; left: 50%; top: 62px; transform: translateX(-50%); max-width: min(900px, 60vw); z-index: 2147483645;
        pointer-events: none; background: rgba(17,24,39,.88); color: #fff; padding: 10px 20px; border-radius: 12px;
        font: 600 18px/1.4 "Noto Sans Thai", "Leelawadee UI", "Segoe UI", sans-serif; text-align: center;
        box-shadow: 0 8px 30px rgba(0,0,0,.25); transition: opacity .25s; opacity: 0; }
      #demo-caption.on { opacity: 1; }`;
    document.documentElement.appendChild(style);
    const cursor = document.createElement("div");
    cursor.id = "demo-cursor";
    cursor.innerHTML =
      '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2l15 9-6.5 1.5L16 20l-3 1.5-3.5-7.5L4 19z" fill="#111827" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    const ripple = document.createElement("div");
    ripple.id = "demo-ripple";
    const caption = document.createElement("div");
    caption.id = "demo-caption";
    document.documentElement.append(cursor, ripple, caption);
    const last = window.__demoCursor;
    if (last) cursor.style.transform = `translate(${last.x}px, ${last.y}px)`;
  });
}

async function caption(text, holdMs = 1800) {
  await ensureOverlay();
  console.log(`  • ${text}`);
  await page.evaluate((t) => {
    const el = document.getElementById("demo-caption");
    el.textContent = t;
    el.classList.add("on");
  }, text);
  await sleep(holdMs);
}

async function hideCaption() {
  await page.evaluate(() => document.getElementById("demo-caption")?.classList.remove("on")).catch(() => {});
}

async function snap(name) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  shot += 1;
  await page.screenshot({ path: join(SHOTS, `${String(shot).padStart(3, "0")}-${name}.png` ) });
}

async function pointAt(locator) {
  await locator.waitFor({ state: "visible" });
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) return null;
  const x = box.x + Math.min(box.width / 2, 120);
  const y = box.y + box.height / 2;
  await ensureOverlay();
  await page.evaluate(({ x, y }) => {
    window.__demoCursor = { x, y };
    document.getElementById("demo-cursor").style.transform = `translate(${x - 4}px, ${y - 2}px)`;
  }, { x, y });
  await sleep(550);
  return { x, y };
}

async function click(locator, options = {}) {
  const pos = await pointAt(locator);
  if (pos) {
    await page.evaluate(({ x, y }) => {
      const r = document.getElementById("demo-ripple");
      r.style.left = `${x}px`;
      r.style.top = `${y}px`;
      r.classList.remove("on");
      void r.offsetWidth;
      r.classList.add("on");
    }, pos);
  }
  await locator.click(options);
  await sleep(350);
}

async function type(locator, text) {
  await click(locator);
  await locator.pressSequentially(text, { delay: Math.max(5, 22 * PACE) });
  await sleep(250);
}

const button = (name, exact = true) => page.getByRole("button", { name, exact });
const link = (name, exact = true) => page.getByRole("link", { name, exact });

// ---------------------------------------------------------------------------
// Workflow building blocks
// ---------------------------------------------------------------------------

/** Answers every open question assigned to the signed-in user, using the AI suggestion. */
async function answerQuestions(intro) {
  const submit = button(D.question.submit);
  await submit.first().waitFor({ state: "visible" });
  await sleep(600);
  if (intro) await caption(intro, 2000);
  for (let guard = 0; guard < 12; guard++) {
    const card = page.locator('[id^="q-"]').filter({ has: submit }).first();
    if (!(await card.count())) break;
    const suggested = card.getByRole("button", { name: D.question.useSuggested, exact: true });
    if (await suggested.count()) await click(suggested);
    await click(card.getByRole("button", { name: D.question.submit, exact: true }));
    await sleep(500);
  }
  await snap("answered");
  // Questions only another member can answer: the workflow waits for them.
  const waiting = page.getByText(D.question.waitingFor.replace("{names}", "Ploy Chaiyaporn"), { exact: true });
  if (await waiting.count()) {
    await pointAt(waiting.first());
    await caption(T("คำถามนี้ต้องให้ Ploy (ผู้รับผิดชอบเนื้อหา) ตอบ — ระบบรอสมาชิกคนอื่นก่อนดำเนินการต่อ", "This question is for Ploy, the content contributor — the workflow waits for her"), 1200);
    await snap("waiting-for-member");
    await waiting.first().waitFor({ state: "detached" });
    await caption(T("Ploy ตอบแล้ว — AI ดำเนินการต่อโดยอัตโนมัติ", "Ploy answered — the AI continues automatically"), 2000);
  } else {
    await caption(T("ส่งคำตอบแล้ว — AI ดำเนินการต่อโดยอัตโนมัติ", "Answers submitted — the AI continues automatically"), 1500);
  }
  await hideCaption();
}

const reviewCard = () =>
  page.locator('section[id^="r-"]').filter({ has: page.getByRole("button", { name: re(D.review.reject), exact: false }) }).last();

/** Opens every required deliverable in the full-width viewer, then returns. */
async function openDeliverables(card, { quick = false } = {}) {
  const deliverableLinks = (c) => c.locator("li > a[href*=\"/documents/\"]");
  const links = deliverableLinks(card);
  const count = await links.count();
  for (let i = 0; i < count; i++) {
    const a = deliverableLinks(reviewCard()).nth(i);
    await click(a);
    await page.getByRole("link", { name: D.viewer.backToWorkspace }).waitFor();
    await page.locator("article").first().waitFor();
    if (i === 0) {
      await caption(T("เปิดอ่านเอกสาร ISO ฉบับเต็มก่อนอนุมัติ", "Each ISO work product opens full-width for review"), quick ? 900 : 1800);
      await snap("document");
    } else await sleep(quick ? 500 : 900);
    await click(link(D.viewer.backToWorkspace));
    await reviewCard().waitFor();
  }
}

async function reviewAndApprove({ handoff = false, quick = false, intro } = {}) {
  const card = reviewCard();
  await card.waitFor();
  await card.scrollIntoViewIfNeeded();
  await sleep(500);
  await caption(intro ?? T("AI ส่งผลงานของขั้นนี้ให้ตรวจทาน — ต้องเปิดเอกสารทุกฉบับก่อนอนุมัติ", "The AI submits this stage for review — every deliverable must be opened first"), 2200);
  await snap("review");
  await openDeliverables(card, { quick });
  const approve = reviewCard().getByRole("button", { name: handoff ? D.review.approveHandoff : D.review.approve, exact: true });
  await click(approve);
  if (handoff) return;
  await caption(T("คุณอนุมัติแล้ว — ขั้นนี้ยังรอ Arthit (ผู้ตรวจทาน) อนุมัติ", "You approved — the stage still waits for Arthit, the other reviewer"), 1300);
  await snap("waiting-for-reviewer");
  const goCurrent = link(D.workspace.goToCurrent);
  await goCurrent.waitFor();
  await caption(T("Arthit อนุมัติแล้ว — ขั้นนี้เสร็จสมบูรณ์และขั้นถัดไปเริ่มอัตโนมัติ", "Arthit approved — the stage completes and the next one starts automatically"), 2000);
  await snap("stage-complete");
  await click(goCurrent);
  await hideCaption();
}

async function stageTitle(n, name) {
  await page.waitForLoadState("domcontentloaded");
  await caption(`${T("ขั้นที่", "Stage")} ${n} · ${name}`, 1600);
}

// ---------------------------------------------------------------------------
// The demo
// ---------------------------------------------------------------------------

const started = Date.now();
try {
  console.log(`WeWebPlus demo (${lang}) → ${BASE}`);
  await page.goto(BASE);
  await page.getByRole("heading", { name: D.home.title }).waitFor();
  await caption(T("WeWebPlus — โรงงานซอฟต์แวร์ AI: เริ่มจากการสร้างโครงการใหม่", "WeWebPlus — AI Software Factory: we start by creating a new project"), 2600);
  await snap("home");

  // Setup wizard -------------------------------------------------------------
  await click(link(D.home.create));
  await page.getByLabel(D.create.name).waitFor();
  await type(page.getByLabel(D.create.name), PROJECT_NAME);
  await type(page.getByLabel(D.create.description), PROJECT_DESC);
  await click(button(D.create.next));

  await caption(T("กำหนดทีม: Nida (ผู้นำโครงการ), Arthit (ผู้ตรวจทาน), Ploy (ผู้รับผิดชอบเนื้อหา)", "The team: Nida (lead), Arthit (reviewer), Ploy (content contributor)"), 2400);
  await snap("members");
  await click(button(D.create.next));

  await caption(T("เชื่อมต่อ GitHub และเลือกรีโพสิทอรีส่วนตัวสองแห่ง (จำลอง)", "Connect GitHub and choose two private repositories (simulated)"), 1800);
  await click(button(D.create.connect));
  await click(button(D.create.authorize));
  await page.getByText(prefix(D.create.connectedAs)).waitFor();
  await click(page.getByRole("combobox", { name: `${D.create.appRepo}: ${D.create.selectRepo}` }));
  await click(page.getByRole("option", { name: APP_REPO, exact: true }));
  await page.getByText(D.create.check_empty).first().waitFor();
  await click(page.getByRole("combobox", { name: `${D.create.isoRepo}: ${D.create.selectRepo}` }));
  await click(page.getByRole("option", { name: ISO_REPO, exact: true }));
  await page.getByText(D.create.check_naming).waitFor();
  await caption(T("ระบบตรวจว่ารีโพสิทอรีเป็นส่วนตัว ว่างเปล่า และตั้งชื่อถูกต้อง", "Repositories are checked: accessible, private, empty, correctly named"), 2200);
  await snap("repositories");
  await click(button(D.create.next));

  const files = join(here, "inputs", lang);
  const chooser = page.waitForEvent("filechooser");
  await click(button(D.inputs.chooseFiles));
  await (await chooser).setFiles(readdirSync(files).map((f) => join(files, f)));
  await caption(T("อัปโหลดเอกสารของลูกค้า: TOR แนวทางแบรนด์ และข้อมูลเว็บไซต์เดิม", "Upload the client's documents: TOR, brand guidelines and current-site data"), 2000);
  await snap("inputs");
  await click(button(D.create.next));
  await page.getByText(D.create.staged).waitFor();
  await caption(T("AI จัดระเบียบไฟล์เป็นโฟลเดอร์ให้หนึ่งครั้ง — ปรับแก้ได้ก่อนอนุมัติ", "The AI organized the files into folders once — you can adjust before approving"), 2600);
  await snap("organized");
  await click(button(D.create.approveBegin));

  // Stage 1 ---------------------------------------------------------------------
  await page.waitForURL(/\/stages\/intake/);
  await stageTitle(1, D.stages.intake);
  await answerQuestions(T("AI อ่านเอกสารแล้วและถามเฉพาะสิ่งที่ยังไม่ชัดเจน — ใช้คำตอบที่ AI แนะนำ", "The AI read the inputs and asks only what is unclear — we use its suggestions"));
  await reviewAndApprove();

  // Stage 2 ---------------------------------------------------------------------
  await stageTitle(2, D.stages.planning);
  await answerQuestions(T("การตัดสินใจด้านการวางแผน", "Planning decisions"));
  await reviewAndApprove();

  // Stage 3 — rejection and revision -------------------------------------------
  await stageTitle(3, D.stages.requirements);
  await answerQuestions();
  const card3 = reviewCard();
  await card3.waitFor();
  await caption(T("ผู้ตรวจทานไม่เห็นด้วยกับข้อกำหนดหนึ่งข้อ — ปฏิเสธพร้อมเหตุผล", "The reviewer disagrees with one requirement — reject with a reason"), 2200);
  await openDeliverables(card3, { quick: true });
  await click(reviewCard().getByRole("button", { name: D.review.reject, exact: true }));
  const dialog = page.getByRole("dialog");
  await type(dialog.getByLabel(D.review.reason), REJECT_REASON);
  await snap("reject-reason");
  await click(dialog.getByRole("button", { name: D.review.confirmReject, exact: true }));
  await answerQuestions(T("AI สรุปการแก้ไขและเสนอแผน — อนุมัติแผนแก้ไข", "The AI restates the correction and proposes a plan — approve the plan"));
  await caption(T("AI แก้ไขเอกสารและส่งตรวจทานรอบที่ 2 พร้อมไฮไลต์สิ่งที่เปลี่ยน", "The AI revises the documents and resubmits round 2 with the changes highlighted"), 1500);
  await reviewAndApprove({ quick: true, intro: T("รอบที่ 2: เห็นการเปลี่ยนแปลงจากรอบก่อนชัดเจน", "Round 2: the changes since the last round are highlighted") });

  // Stage 4 — design prototype --------------------------------------------------
  await stageTitle(4, D.stages.design);
  const frame = page.frameLocator(`iframe[title="${D.preview.frameTitle}"]`);
  await frame.locator('[data-wwp-id="home-hero"]').waitFor();
  await button(D.question.submit).first().waitFor();
  await caption(T("ต้นแบบเว็บไซต์แสดงในหน้าต่างแยก — เลือกส่วนที่ต้องการแก้ไขได้หลายส่วน", "The generated prototype runs in an isolated preview — select one or more parts"), 2400);
  await click(frame.locator('[data-wwp-id="home-hero"]'));
  await click(frame.locator('[data-wwp-id="home-featured"]'), { modifiers: ["Control"] });
  await click(page.getByRole("button", { name: prefix(D.composer.attachSelection) }));
  await type(page.getByLabel(D.composer.label), T("เปลี่ยนส่วนที่เลือกเป็นสีเขียว", "Make these sections green"));
  await click(button(D.composer.send));
  await caption(T("สั่งแก้ไขด้วยภาษาธรรมดา — AI ปรับต้นแบบให้ทันที", "Give a plain-language instruction — the AI updates the prototype"), 1500);
  await page.getByText(D.composer.done, { exact: true }).first().waitFor();
  await sleep(1500);
  await snap("design-green");
  await click(frame.locator('[data-wwp-id="home-hero"]'));
  await click(page.getByRole("button", { name: prefix(D.composer.attachSelection) }));
  await type(page.getByLabel(D.composer.label), T('เปลี่ยนข้อความปุ่มเป็น "จองตั๋ว"', 'Change the button label to "Book tickets"'));
  await click(button(D.composer.send));
  await page.getByText(D.composer.done, { exact: true }).nth(1).waitFor();
  await sleep(1500);
  await snap("design-cta");
  await answerQuestions(T("แก้ไขเสร็จแล้ว — ให้ AI ตรวจสอบการออกแบบเทียบกับข้อกำหนด", "Editing done — ask the AI to check the design against the specifications"));
  await answerQuestions(T("AI พบจุดที่ไม่สอดคล้อง พร้อมเปรียบเทียบต้นแบบกับข้อกำหนดแบบเคียงข้าง", "The AI found discrepancies and compares prototype and specification side by side"));
  await reviewAndApprove({ quick: true });

  // Stage 5 — implementation ----------------------------------------------------
  await stageTitle(5, D.stages.implementation);
  await reviewCard().waitFor();
  await click(page.getByRole("tab", { name: D.workspace.code }));
  await caption(T("โค้ดที่ AI สร้างขึ้น — ดูได้แบบอ่านอย่างเดียว", "The generated code — read-only"), 2200);
  await snap("code");
  await click(page.getByRole("tab", { name: D.workspace.preview }));
  await caption(T("ตัวอย่างแอปพลิเคชันจากบิลด์ล่าสุดที่ผ่านการตรวจสอบ", "The latest verified build of the application"), 2200);
  await snap("app-preview");
  await reviewAndApprove({ quick: true });

  // Stage 6 — testing -----------------------------------------------------------
  await stageTitle(6, D.stages.testing);
  await answerQuestions(T("ผลประสิทธิภาพต่ำกว่าเป้าหมาย — ให้ AI ปรับปรุงและทดสอบซ้ำ", "A performance result missed its target — let the AI optimize and re-test"));
  await reviewAndApprove({ quick: true });

  // Stage 7 — UAT ---------------------------------------------------------------
  await stageTitle(7, D.stages.uat);
  await answerQuestions(T("สถานการณ์ที่ทดสอบไม่ได้ต้องให้คนตัดสินใจ — ไม่นับเป็นผ่าน", "A scenario that cannot be tested needs a human decision — it never counts as passed"));
  await reviewAndApprove({ quick: true, intro: T("ผลการตรวจรับ: ทุกสถานการณ์ที่ผ่านมีหลักฐานประกอบ", "Acceptance results: every passed scenario has evidence") });

  // Stage 8 — CI/CD and credentials --------------------------------------------
  await stageTitle(8, D.stages.cicd);
  const settingsLink = page.getByRole("link", { name: T("ตั้งค่าโครงการ → ข้อมูลรับรอง", "Project Settings → Credentials"), exact: true }).first();
  await settingsLink.waitFor();
  await caption(T("AI ต้องใช้ข้อมูลรับรองสามรายการ — คนเป็นผู้เพิ่มเอง AI อ่านค่าไม่ได้", "The AI needs three credentials — humans add them; the AI can never read them"), 2400);
  await click(settingsLink);
  for (let i = 0; i < 3; i++) {
    const add = button(D.settings.addCredential).first();
    await click(add);
    const dlg = page.getByRole("dialog");
    await type(dlg.getByLabel(D.settings.credentialValue), `demo-test-value-${i + 1}`);
    await click(dlg.getByRole("button", { name: D.common.save, exact: true }));
    await dlg.waitFor({ state: "detached" });
  }
  await caption(T("ค่าลับเป็นแบบเขียนอย่างเดียว ไม่แสดงอีก (ค่าทดสอบจำลอง)", "Secrets are write-only and never shown again (simulated test values)"), 2200);
  await snap("credentials");
  await click(link(D.viewer.backToWorkspace));
  await answerQuestions(T("ยืนยันว่าเพิ่มข้อมูลรับรองแล้ว", "Confirm the credentials were added"));
  await reviewAndApprove({ quick: true });

  // Stage 9 — handoff -----------------------------------------------------------
  await stageTitle(9, D.stages.handoff);
  await reviewAndApprove({
    handoff: true,
    quick: true,
    intro: T("อนุมัติการส่งมอบ: เผยแพร่ทั้งสองรีโพสิทอรีและตรวจสอบ CI (จำลอง)", "Approve the handoff: publish both repositories and verify CI (simulated)"),
  });
  await caption(T("กำลังส่งมอบขั้นสุดท้าย…", "Finalizing handoff…"), 800);
  await page.getByRole("heading", { name: D.finalization.completed, exact: true }).waitFor();
  const done = page.getByRole("heading", { name: D.finalization.completed, exact: true });
  await pointAt(done);
  await caption(T("เสร็จสมบูรณ์ — โรงงานซอฟต์แวร์ส่งมอบโค้ดและเอกสาร ISO ให้ทีมพัฒนาแล้ว", "Completed — the factory has handed off the code and ISO documents"), 5000);
  await snap("completed");
  await hideCaption();
  console.log(`Demo finished in ${Math.round((Date.now() - started) / 1000)} s`);
  await sleep(3000);
} catch (err) {
  console.error("Demo failed:", err.message);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, "failure.png") }).catch(() => {});
  process.exitCode = 1;
} finally {
  if (VIDEO) {
    const video = page.video();
    await context.close();
    if (video) {
      await video.saveAs(VIDEO);
      await video.delete();
      console.log(`Video saved: ${VIDEO}`);
    }
  }
  if (HEADLESS || process.exitCode || process.env.DEMO_KEEP_OPEN === "0" || VIDEO) await browser.close();
  else {
    console.log("Leaving the browser open. Close the window when you are done.");
    await new Promise((r) => browser.on("disconnected", r));
  }
}
