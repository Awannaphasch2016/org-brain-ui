/**
 * WeWebPlus demo recording script (Playwright).
 *
 * Plays the full workflow in a visible browser window, from creating a new
 * project through Org Brain's ten ISO steps to Closure, with a visible cursor and short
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

const PROJECT_DESC = T(
  "เว็บไซต์สาธารณะสองภาษาและระบบจัดการนิทรรศการของพิพิธภัณฑ์ริมน้ำ",
  "Bilingual public website and exhibition CMS for the Riverside Museum.",
);
const REJECT_REASON = T(
  "FR-04 ยังกว้างเกินไป ต้องระบุข้อมูลการเข้าถึงสำหรับผู้พิการ เช่น ทางลาดและรถเข็น",
  "FR-04 is too vague: it must specify accessibility information such as step-free access and wheelchairs.",
);
const TIMEOUT = 120_000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms * PACE));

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
  page.locator('section[id^="r-"]').filter({ has: page.getByRole("button", { name: D.review.requestRevision, exact: true }) }).last();

/** Opens the first deliverable in the full-width viewer, then returns. Opening is not required to approve. */
async function openDeliverable() {
  const a = reviewCard().locator("li > a[href*=\"/documents/\"]").first();
  if (!(await a.count())) return;
  await click(a);
  await page.getByRole("link", { name: D.viewer.backToWorkspace }).waitFor();
  await page.locator("article").first().waitFor();
  await caption(T("เปิดอ่านเอกสาร ISO ฉบับเต็มได้จากการ์ด", "Each ISO work product opens full-width from the card"), 1800);
  await snap("document");
  await click(link(D.viewer.backToWorkspace));
  await reviewCard().waitFor();
}

/** Approve stays off while the card's checks run; waits until it turns on. */
async function waitForChecks(approve, quick) {
  const running = reviewCard().getByText(D.review.checksRunning.split(" (")[0], { exact: false });
  if (!quick && (await running.count())) {
    await pointAt(running.first());
    await caption(T("ระบบตรวจสอบก่อน — ปุ่มอนุมัติจะเปิดเมื่อการตรวจสอบผ่าน", "Checks run first — Approve turns on when they pass"), 1200);
    await snap("checks-running");
  }
  for (let i = 0; i < 600 && !(await approve.isEnabled()); i++) await new Promise((r) => setTimeout(r, 100));
}

async function reviewAndApprove({ closure = false, quick = false, intro } = {}) {
  const card = reviewCard();
  await card.waitFor();
  await card.scrollIntoViewIfNeeded();
  await sleep(500);
  await caption(intro ?? T("AI ส่งผลงานของขั้นนี้ให้ตรวจทาน", "The AI submits this stage for review"), 2200);
  await snap("review");
  if (!quick) await openDeliverable();
  const approve = reviewCard().getByRole("button", { name: closure ? D.review.approveClosure : D.review.approve, exact: true });
  await approve.waitFor();
  await waitForChecks(approve, quick);
  await click(approve);
  if (closure) return;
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

  // Setup wizard (generic fields have defaults; project-specific ones are entered) --
  await click(link(D.home.create));
  await page.getByLabel(D.create.name).waitFor();
  await pointAt(page.getByLabel(D.create.name));
  await caption(T("ชื่อโครงการมีค่าเริ่มต้นให้ — เพิ่มคำอธิบายโครงการ", "The project name has a default — add the project description"), 2000);
  await type(page.getByLabel(D.create.description), PROJECT_DESC);
  await snap("details");
  await click(button(D.create.next));

  await caption(T("ทีมเริ่มต้น: Nida (ผู้นำโครงการ), Arthit (ผู้ตรวจทาน), Ploy (ผู้รับผิดชอบเนื้อหา)", "Default team: Nida (lead), Arthit (reviewer), Ploy (content contributor)"), 2200);
  await snap("members");
  await click(button(D.create.next));

  await page.getByText(D.create.check_accessible).nth(1).waitFor();
  await caption(T("รีโพสิทอรีทั้งสองถูกตั้งชื่อและเลือกไว้ให้แล้ว และผ่านการตรวจสอบ (จำลอง)", "Both repositories are named, selected and checked for you (simulated)"), 2400);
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
  await caption(T("AI จัดระเบียบไฟล์เป็นโฟลเดอร์ให้หนึ่งครั้ง — ปรับแก้ได้ก่อนอนุมัติ", "The AI organized the files into folders once — you can adjust before approving"), 2400);
  await snap("organized");
  await click(button(D.create.approveBegin));

  // Step 1 — TOR -----------------------------------------------------------------
  await page.waitForURL(/\/stages\/tor/);
  await stageTitle(1, D.stages.tor);
  await answerQuestions(T("AI อ่านเอกสารแล้วและถามเฉพาะสิ่งที่ยังไม่ชัดเจน — ใช้คำตอบที่ AI แนะนำ", "The AI read the inputs and asks only what is unclear — we use its suggestions"));
  await reviewAndApprove();

  // Step 2 — Project plan ----------------------------------------------------------
  await stageTitle(2, D.stages.plan);
  await answerQuestions(T("การตัดสินใจด้านการวางแผน", "Planning decisions"));
  await reviewAndApprove();

  // Step 3 — Requirements (SRS): revision ------------------------------------------
  await stageTitle(3, D.stages.srs);
  await answerQuestions();
  const card3 = reviewCard();
  await card3.waitFor();
  await caption(T("ผู้ตรวจทานไม่เห็นด้วยกับข้อกำหนดหนึ่งข้อ — กด ขอแก้ไข พร้อมเหตุผล", "The reviewer disagrees with one requirement — Request revision with a reason"), 2200);
  await click(reviewCard().getByRole("button", { name: D.review.requestRevision, exact: true }));
  const dialog = page.getByRole("dialog");
  await type(dialog.getByLabel(D.review.reason), REJECT_REASON);
  await snap("revision-reason");
  await click(dialog.getByRole("button", { name: D.review.confirmRevision, exact: true }));
  await answerQuestions(T("AI สรุปการแก้ไขและเสนอแผน — อนุมัติแผนแก้ไข", "The AI restates the correction and proposes a plan — approve the plan"));
  await caption(T("AI แก้ไขเอกสารและส่งตรวจทานรอบที่ 2 พร้อมไฮไลต์สิ่งที่เปลี่ยน", "The AI revises the documents and resubmits round 2 with the changes highlighted"), 1500);
  await reviewAndApprove({ quick: true, intro: T("รอบที่ 2: เห็นการเปลี่ยนแปลงจากรอบก่อนชัดเจน", "Round 2: the changes since the last round are highlighted") });

  // Step 4 — Architecture ----------------------------------------------------------
  await stageTitle(4, D.stages.arc);
  await reviewAndApprove({
    intro: T(
      "สถาปัตยกรรมเป็นเอกสารที่ตรวจทานบนการ์ด — ต้องการเปลี่ยนอะไรให้กด ขอแก้ไข",
      "Architecture is a document reviewed on its card — use Request revision to ask for changes",
    ),
  });

  // Step 5 — Feature-issue plan ----------------------------------------------------
  await stageTitle(5, D.stages.iss);
  await reviewAndApprove({
    quick: true,
    intro: T(
      "แผนอิสชู: หนึ่งอิสชูต่อหนึ่งองค์ประกอบ — เมื่ออนุมัติจะสร้างอิสชูใน GitHub แล้วตั้งค่าโฮสติ้งและฐานข้อมูล (จำลอง)",
      "Feature-issue plan: one issue per component — approving creates the GitHub issues, then sets up hosting and the database (simulated)",
    ),
  });

  // Step 6 — Build -----------------------------------------------------------------
  await stageTitle(6, D.stages.bld);
  await reviewCard().waitFor();
  await click(page.getByRole("tab", { name: D.workspace.code }));
  await caption(T("โค้ดที่ AI สร้างขึ้น — ดูได้แบบอ่านอย่างเดียว", "The generated code — read-only"), 2200);
  await snap("code");
  await click(page.getByRole("tab", { name: D.workspace.preview }));
  await caption(T("ตัวอย่างแอปพลิเคชันจากบิลด์ล่าสุดที่ผ่านการตรวจสอบ", "The latest verified build of the application"), 2200);
  await snap("app-preview");
  await reviewAndApprove({ quick: true });

  // Step 7 — Testing ---------------------------------------------------------------
  await stageTitle(7, D.stages.tst);
  await answerQuestions(T("ผลประสิทธิภาพต่ำกว่าเป้าหมาย — ให้ AI ปรับปรุงและทดสอบซ้ำ", "A performance result missed its target — let the AI optimize and re-test"));
  await reviewAndApprove({ quick: true });

  // Step 8 — UAT -------------------------------------------------------------------
  await stageTitle(8, D.stages.uat);
  await answerQuestions(T("สถานการณ์ที่ทดสอบไม่ได้ต้องให้คนตัดสินใจ — ไม่นับเป็นผ่าน", "A scenario that cannot be tested needs a human decision — it never counts as passed"));
  await reviewAndApprove({ quick: true, intro: T("ผลการตรวจรับ: ทุกสถานการณ์ที่ผ่านมีหลักฐานประกอบ", "Acceptance results: every passed scenario has evidence") });

  // Step 9 — Release ---------------------------------------------------------------
  await stageTitle(9, D.stages.rel);
  await reviewAndApprove({
    quick: true,
    intro: T("บันทึกการออกรุ่น — เมื่ออนุมัติจะนำบิลด์ที่อนุมัติขึ้นใช้งานจริง (จำลอง)", "Release notes — approving deploys the approved build to production (simulated)"),
  });

  // Step 10 — Closure --------------------------------------------------------------
  await stageTitle(10, D.stages.cls);
  await reviewAndApprove({
    closure: true,
    quick: true,
    intro: T("การปิดโครงการ: เฉพาะ PM เท่านั้นที่อนุมัติได้ — การอนุมัติเป็นการปิดโครงการ", "Closure: only the PM approves it — approving closes the project"),
  });
  await caption(T("กำลังปิดโครงการ…", "Closing the project…"), 800);
  const done = page.getByRole("heading", { name: D.finalization.completed, exact: true });
  await done.waitFor();
  await pointAt(done);
  await caption(T("ปิดโครงการแล้ว — สรุปสิ่งที่ทำเสร็จ สิ่งที่ส่งมอบและที่อยู่ และขั้นตอนถัดไป", "Project closed — what's done, what was delivered and where, and what to do next"), 5000);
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
