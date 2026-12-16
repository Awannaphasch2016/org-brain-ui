// Brands (org-brain GLOSSARY.md): an organization's visual identity. Every page
// reads its look from CSS variables that the current brand sets; no component
// checks which organization it is in.
import { COLOR_ROLES, type Brand, type Organization } from "@/domain/types";
import wewebplusFile from "./wewebplus.json";
import karantFile from "./karant.json";

export const BRANDS = {
  wewebplus: wewebplusFile as Brand,
  karant: karantFile as Brand,
} as const;
export type BrandKey = keyof typeof BRANDS;

/** The brand used where no organization applies (sign-in, invitations) and for an organization without one. */
export const DEFAULT_BRAND: Brand = BRANDS.wewebplus;

/**
 * Until Org Brain serves `brand` on the organization, the app picks the brand file
 * by organization: Karant.ai's, else WeWebPlus's.
 */
export function brandKeyOf(organization: Pick<Organization, "name">): BrandKey {
  return organization.name.toLowerCase().replace(/[^a-z]/g, "").startsWith("karant") ? "karant" : "wewebplus";
}

export function brandOf(organization: Pick<Organization, "name" | "brand"> | null | undefined): Brand {
  if (!organization) return DEFAULT_BRAND;
  return organization.brand ?? BRANDS[brandKeyOf(organization)];
}

/**
 * The CSS custom properties a brand sets. globals.css maps them to Tailwind
 * tokens (`bg-primary`, `font-heading` …). The shadcn roles that have no brand
 * value of their own (card, popover, secondary, ring) follow brand roles.
 */
export function brandVariables(brand: Brand): Record<string, string> {
  const c = brand.color;
  const vars: Record<string, string> = {};
  for (const role of COLOR_ROLES) vars[`--${role}`] = c[role];
  Object.assign(vars, {
    "--card": c.background,
    "--card-foreground": c.foreground,
    "--popover": c.background,
    "--popover-foreground": c.foreground,
    "--secondary": c.muted,
    "--secondary-foreground": c.foreground,
    "--ring": c.primary,
    "--font-conversation": brand.font.conversation,
    "--font-interface": brand.font.interface,
    "--font-exact": brand.font.exact,
    "--radius": brand.radius,
    "--rule-weight": brand.rule.weight,
    "--rule-color": c[brand.rule.color],
  });
  return vars;
}

/** The brand as a CSS rule, for the first paint before the app knows the organization. */
export function brandCss(brand: Brand, selector = ":root"): string {
  const body = Object.entries(brandVariables(brand))
    .map(([k, v]) => `${k}:${v};`)
    .join("");
  return `${selector}{${body}}`;
}
