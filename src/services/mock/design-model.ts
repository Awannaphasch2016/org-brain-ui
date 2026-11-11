/**
 * MOCK ONLY — the simulated generated-website model rendered by the isolated
 * preview runtime (public/preview/runtime.html). A real backend would serve a
 * built preview at its own origin instead.
 */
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

export function createDesignModel(siteName: string): DesignModel {
  const nav = (screen: string): DesignComponent => ({
    id: `${screen}-nav`,
    type: "nav",
    label: "Main navigation",
    props: { items: ["Home", "Exhibitions", "Visit", "CMS"] },
  });
  const footer = (screen: string): DesignComponent => ({
    id: `${screen}-footer`,
    type: "footer",
    label: "Footer",
    props: { text: `© 2026 ${siteName}. Open Tue–Sun, 10:00–18:00.`, accessibilityLink: false },
  });
  return {
    version: 1,
    accent: "#1d4ed8",
    siteName,
    screens: [
      {
        id: "home",
        name: "Home",
        path: "/",
        components: [
          nav("home"),
          {
            id: "home-hero",
            type: "hero",
            label: "Hero banner",
            props: {
              title: "Stories of the river, told in light",
              subtitle: "Explore 120 years of riverside life through art, archive and film.",
              cta: "Buy tickets now",
            },
          },
          {
            id: "home-featured",
            type: "cards",
            label: "Featured exhibitions",
            props: {
              title: "Featured exhibitions",
              items: ["Floating Markets 1920–1960", "Lanterns of the Delta", "Boatbuilders' Hands"],
            },
          },
          {
            id: "home-visit",
            type: "info",
            label: "Visit summary",
            props: { title: "Plan your visit", text: "Tue–Sun 10:00–18:00 · Adults 200 THB · Free under 12" },
          },
          footer("home"),
        ],
      },
      {
        id: "exhibitions",
        name: "Exhibitions",
        path: "/exhibitions",
        components: [
          nav("exhibitions"),
          {
            id: "exhibitions-filters",
            type: "filters",
            label: "Exhibition filters",
            props: { title: "Exhibitions", options: ["All", "Current", "Upcoming", "Past"], date: false },
          },
          {
            id: "exhibitions-list",
            type: "cards",
            label: "Exhibition list",
            props: {
              title: "",
              items: [
                "Floating Markets 1920–1960",
                "Lanterns of the Delta",
                "Boatbuilders' Hands",
                "Rain Songs: Monsoon Archives",
                "The Ferry Timetables",
                "River Kitchens",
              ],
            },
          },
          footer("exhibitions"),
        ],
      },
      {
        id: "visit",
        name: "Visit & Tickets",
        path: "/visit",
        components: [
          nav("visit"),
          {
            id: "visit-hours",
            type: "table",
            label: "Opening hours & admission",
            props: {
              title: "Opening hours & admission",
              rows: ["Tuesday–Sunday|10:00–18:00", "Monday|Closed", "Adults|200 THB", "Students & seniors|100 THB", "Children under 12|Free"],
            },
          },
          {
            id: "visit-cta",
            type: "cta",
            label: "Ticket booking link",
            props: { text: "Tickets are sold by our ticketing partner.", cta: "Book tickets" },
          },
          footer("visit"),
        ],
      },
      {
        id: "cms",
        name: "CMS · Exhibition editor",
        path: "/cms/exhibitions/edit",
        components: [
          nav("cms"),
          {
            id: "cms-form",
            type: "form",
            label: "Exhibition editor form",
            props: {
              title: "Edit exhibition",
              fields: ["Title (Thai)", "Title (English)", "Start date", "End date", "Summary", "Hero image"],
              primary: "Submit for approval",
              secondary: "Save draft",
            },
          },
          footer("cms"),
        ],
      },
    ],
  };
}
