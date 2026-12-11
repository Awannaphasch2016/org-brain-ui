# เดโม WeWebPlus / WeWebPlus demo

## ภาษาไทย

### บันทึกวิดีโอเดโม
1. ดับเบิลคลิก `run-demo.cmd` ที่โฟลเดอร์หลักของโปรเจกต์
   - สคริปต์จะเปิดเซิร์ฟเวอร์พัฒนา (ถ้ายังไม่ได้เปิด) และเตรียมหน้าต่าง ๆ ให้พร้อมก่อน ครั้งแรกอาจใช้เวลาประมาณ 1 นาที
2. เมื่อหน้าต่างเบราว์เซอร์ (Microsoft Edge) เปิดขึ้นเต็มจอ ให้เริ่มบันทึกหน้าจอ
3. สคริปต์จะทำเดโมทั้งหมดอัตโนมัติ (ประมาณ 7–9 นาที) ตั้งแต่สร้างโครงการใหม่จนถึงปิดโครงการ พร้อมเคอร์เซอร์และคำบรรยายภาษาไทยด้านบน
4. เมื่อจบ หน้าต่างจะยังเปิดอยู่ ปิดหน้าต่างเองเมื่อบันทึกเสร็จ

เวอร์ชันภาษาอังกฤษ: เปิด Command Prompt ที่โฟลเดอร์โปรเจกต์ แล้วพิมพ์ `run-demo.cmd en`

### สิ่งที่เดโมแสดง
- สร้างโครงการ "เว็บไซต์พิพิธภัณฑ์ริมน้ำ": ทีม (Nida, Arthit, Ploy), เชื่อมต่อ GitHub (จำลอง), รีโพสิทอรีสองแห่ง, อัปโหลดเอกสาร, AI จัดโฟลเดอร์
- ครบทั้ง 10 ขั้นตอนตาม ISO ของ Org Brain (TOR, แผนโครงการ, ความต้องการ (SRS), สถาปัตยกรรม, แผนอิสชูของฟีเจอร์, พัฒนาระบบ, ทดสอบ, UAT, ออกรุ่น, ปิดโครงการ): AI ถามเมื่อจำเป็น, ตรวจทานและอนุมัติ, ขั้นถัดไปเริ่มอัตโนมัติ
- **สมาชิกคนอื่น (จำลอง)**: คำถามที่ต้องให้ Ploy ตอบ — ระบบรอจนกว่า Ploy จะตอบ (1–3 วินาที) และทุกขั้นต้องรอ Arthit อนุมัติหลังจากคุณอนุมัติ (1–3 วินาที) การกระทำที่จำลองมีป้าย "จำลอง"
- ขั้นที่ 3: ขอแก้ไขพร้อมเหตุผล → AI เสนอแผนแก้ไข → อนุมัติแผน → ตรวจทานรอบที่ 2 พร้อมไฮไลต์การเปลี่ยนแปลง
- ขั้นที่ 5 (แผนอิสชูของฟีเจอร์): การ์ดแสดงอิสชู 6 รายการ เมื่ออนุมัติจะสร้างอิสชูใน GitHub แล้วตั้งค่าโฮสติ้ง (Vercel) และฐานข้อมูล (Neon) (จำลอง)
- ขั้นที่ 9 (ออกรุ่น): บันทึกการออกรุ่น เมื่ออนุมัติจะเริ่มนำขึ้นใช้งานจริง (จำลอง)
- ขั้นที่ 10 (ปิดโครงการ): เฉพาะ PM (Nida) อนุมัติได้ → ปิดโครงการ → "ไม่มีสิ่งใดรอใครอยู่ โครงการเสร็จสมบูรณ์แล้ว"

### ให้ลูกค้าทดลองใช้เอง
เปิดเซิร์ฟเวอร์ด้วย `npm run dev` แล้วเข้า http://localhost:3000 สลับภาษาได้ที่ปุ่มรูปลูกโลกมุมขวาบน ข้อความทั้งหมด (หน้าจอ ข้อความ AI เอกสาร และเว็บไซต์ตัวอย่าง) จะเปลี่ยนตามภาษาที่เลือก

---

## English

### Record the demo video
1. Double-click `run-demo.cmd` in the project folder. It starts the dev server if needed and pre-loads the pages (first run takes about a minute).
2. Start your screen recorder when the browser window (Microsoft Edge, maximized) opens.
3. The script plays the whole workflow (about 7–9 minutes), from creating a new project through the ten ISO steps to Closure, with a visible cursor and captions at the top.
4. The window stays open at the end; close it when you have finished recording.

English version: run `run-demo.cmd en` from a Command Prompt in the project folder.

### Notes
- Simulated team members (Ploy, Arthit) respond 1–3 seconds after they become the blocker; their actions are labelled "simulated".
- One language switch (globe icon, top right) changes the interface, AI messages, documents and the generated website preview.
- Options for validation runs: `DEMO_HEADLESS=1`, `DEMO_SHOTS=<folder>`, `DEMO_PACE=0.5` (see `scripts/demo/run-demo.mjs`).
