/**
 * MOCK ONLY — the simulated generated-website model rendered by the isolated
 * preview runtime (public/preview/runtime.html). A real backend would serve a
 * built preview at its own origin instead.
 *
 * Text values are bilingual (see ./l10n.ts); the runtime renders them in the
 * language selected in WeWebPlus. Text a human sets via a design instruction
 * is stored as typed.
 */
import { L } from "./l10n";

export type DesignComponentType =
  | "nav"
  | "hero"
  | "cards"
  | "filters"
  | "info"
  | "cta"
  | "table"
  | "form"
  | "footer";

export interface DesignComponent {
  id: string;
  type: DesignComponentType;
  label: string;
  props: Record<string, string | string[] | boolean | number>;
  hidden?: boolean;
  /** Set when a human instruction changed the component. */
  revisedByHuman?: boolean;
  revisedNote?: string;
}

export interface DesignScreen {
  id: string;
  name: string;
  path: string;
  components: DesignComponent[];
}

export interface DesignModel {
  version: number;
  accent: string;
  siteName: string;
  screens: DesignScreen[];
}

/** Navigation items map by position to screens: home, exhibitions, visit, cms. */
export const NAV_SCREENS = ["home", "exhibitions", "visit", "cms"];

export function createDesignModel(): DesignModel {
  const siteName = L("พิพิธภัณฑ์ริมน้ำ", "Riverside Museum");
  const nav = (screen: string): DesignComponent => ({
    id: `${screen}-nav`,
    type: "nav",
    label: L("เมนูหลัก", "Main navigation"),
    props: { items: [L("หน้าแรก", "Home"), L("นิทรรศการ", "Exhibitions"), L("เยี่ยมชม", "Visit"), "CMS"] },
  });
  const footer = (screen: string): DesignComponent => ({
    id: `${screen}-footer`,
    type: "footer",
    label: L("ส่วนท้าย", "Footer"),
    props: {
      text: L("© 2569 พิพิธภัณฑ์ริมน้ำ เปิดวันอังคาร–อาทิตย์ 10:00–18:00 น.", "© 2026 Riverside Museum. Open Tue–Sun, 10:00–18:00."),
      accessibilityLink: false,
    },
  });
  const exhibitions = [
    L("ตลาดน้ำ พ.ศ. 2463–2503", "Floating Markets 1920–1960"),
    L("โคมไฟแห่งสามเหลี่ยมปากแม่น้ำ", "Lanterns of the Delta"),
    L("มือช่างต่อเรือ", "Boatbuilders' Hands"),
    L("บทเพลงแห่งสายฝน: จดหมายเหตุฤดูมรสุม", "Rain Songs: Monsoon Archives"),
    L("ตารางเดินเรือข้ามฟาก", "The Ferry Timetables"),
    L("ครัวริมน้ำ", "River Kitchens"),
  ];
  return {
    version: 1,
    accent: "#1d4ed8",
    siteName,
    screens: [
      {
        id: "home",
        name: L("หน้าแรก", "Home"),
        path: "/",
        components: [
          nav("home"),
          {
            id: "home-hero",
            type: "hero",
            label: L("แบนเนอร์หลัก", "Hero banner"),
            props: {
              title: L("เรื่องเล่าแห่งสายน้ำ ผ่านแสงและเงา", "Stories of the river, told in light"),
              subtitle: L(
                "สำรวจวิถีชีวิตริมน้ำกว่า 120 ปี ผ่านงานศิลปะ จดหมายเหตุ และภาพยนตร์",
                "Explore 120 years of riverside life through art, archive and film.",
              ),
              cta: L("ซื้อตั๋วเลย", "Buy tickets now"),
            },
          },
          {
            id: "home-featured",
            type: "cards",
            label: L("นิทรรศการแนะนำ", "Featured exhibitions"),
            props: { title: L("นิทรรศการแนะนำ", "Featured exhibitions"), items: exhibitions.slice(0, 3) },
          },
          {
            id: "home-visit",
            type: "info",
            label: L("ข้อมูลการเยี่ยมชม", "Visit summary"),
            props: {
              title: L("วางแผนการเยี่ยมชม", "Plan your visit"),
              text: L("อังคาร–อาทิตย์ 10:00–18:00 น. · ผู้ใหญ่ 200 บาท · เด็กอายุต่ำกว่า 12 ปี เข้าชมฟรี", "Tue–Sun 10:00–18:00 · Adults 200 THB · Free under 12"),
            },
          },
          footer("home"),
        ],
      },
      {
        id: "exhibitions",
        name: L("นิทรรศการ", "Exhibitions"),
        path: "/exhibitions",
        components: [
          nav("exhibitions"),
          {
            id: "exhibitions-filters",
            type: "filters",
            label: L("ตัวกรองนิทรรศการ", "Exhibition filters"),
            props: {
              title: L("นิทรรศการ", "Exhibitions"),
              options: [L("ทั้งหมด", "All"), L("กำลังจัดแสดง", "Current"), L("กำลังจะมาถึง", "Upcoming"), L("ที่ผ่านมา", "Past")],
              date: false,
            },
          },
          {
            id: "exhibitions-list",
            type: "cards",
            label: L("รายการนิทรรศการ", "Exhibition list"),
            props: { title: "", items: exhibitions },
          },
          footer("exhibitions"),
        ],
      },
      {
        id: "visit",
        name: L("การเยี่ยมชมและตั๋ว", "Visit & Tickets"),
        path: "/visit",
        components: [
          nav("visit"),
          {
            id: "visit-hours",
            type: "table",
            label: L("เวลาทำการและค่าเข้าชม", "Opening hours & admission"),
            props: {
              title: L("เวลาทำการและค่าเข้าชม", "Opening hours & admission"),
              rows: [
                L("วันอังคาร–อาทิตย์|10:00–18:00 น.", "Tuesday–Sunday|10:00–18:00"),
                L("วันจันทร์|ปิดทำการ", "Monday|Closed"),
                L("ผู้ใหญ่|200 บาท", "Adults|200 THB"),
                L("นักเรียนและผู้สูงอายุ|100 บาท", "Students & seniors|100 THB"),
                L("เด็กอายุต่ำกว่า 12 ปี|ฟรี", "Children under 12|Free"),
              ],
            },
          },
          {
            id: "visit-cta",
            type: "cta",
            label: L("ลิงก์จองตั๋ว", "Ticket booking link"),
            props: { text: L("จำหน่ายตั๋วโดยพันธมิตรด้านการจำหน่ายตั๋วของเรา", "Tickets are sold by our ticketing partner."), cta: L("จองตั๋ว", "Book tickets") },
          },
          footer("visit"),
        ],
      },
      {
        id: "cms",
        name: L("CMS · แก้ไขนิทรรศการ", "CMS · Exhibition editor"),
        path: "/cms/exhibitions/edit",
        components: [
          nav("cms"),
          {
            id: "cms-form",
            type: "form",
            label: L("แบบฟอร์มแก้ไขนิทรรศการ", "Exhibition editor form"),
            props: {
              title: L("แก้ไขนิทรรศการ", "Edit exhibition"),
              fields: [
                L("ชื่อ (ภาษาไทย)", "Title (Thai)"),
                L("ชื่อ (ภาษาอังกฤษ)", "Title (English)"),
                L("วันที่เริ่ม", "Start date"),
                L("วันที่สิ้นสุด", "End date"),
                L("คำอธิบายโดยย่อ", "Summary"),
                L("ภาพหลัก", "Hero image"),
              ],
              primary: L("ส่งขออนุมัติ", "Submit for approval"),
              secondary: L("บันทึกฉบับร่าง", "Save draft"),
            },
          },
          footer("cms"),
        ],
      },
    ],
  };
}
