/** MOCK ONLY — representative generated application source shown in the read-only Code tab. */
import type { CodeFile } from "@/domain/types";

const f = (path: string, language: string, content: string): CodeFile => ({ path, language, content: content.trimStart() });

export function applicationFiles(appRepo: string): CodeFile[] {
  return [
    f("package.json", "json", `
{
  "name": "${appRepo}",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "eslint",
    "test": "vitest run",
    "test:e2e": "playwright test",
    "db:migrate": "prisma migrate deploy",
    "db:seed": "tsx prisma/seed.ts"
  }
}
`),
    f("README.md", "markdown", `
# ${appRepo}

Public museum website and CMS. See the Developer Setup Guide in the ISO deliverables for full instructions.
`),
    f("app/(site)/page.tsx", "tsx", `
import { getFeaturedExhibitions } from "@/lib/exhibitions";
import { Hero } from "@/components/Hero";
import { ExhibitionCards } from "@/components/ExhibitionCards";
import { VisitSummary } from "@/components/VisitSummary";

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const featured = await getFeaturedExhibitions(locale, 3);
  return (
    <>
      <Hero locale={locale} />
      <ExhibitionCards title="featured" items={featured} />
      <VisitSummary locale={locale} />
    </>
  );
}
`),
    f("app/(site)/exhibitions/page.tsx", "tsx", `
import { listExhibitions } from "@/lib/exhibitions";
import { ExhibitionFilters } from "@/components/ExhibitionFilters";
import { ExhibitionCards } from "@/components/ExhibitionCards";

export default async function ExhibitionsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const { status = "all", from, to } = await searchParams;
  const items = await listExhibitions({ status, from, to });
  return (
    <main>
      <ExhibitionFilters status={status} from={from} to={to} />
      <ExhibitionCards items={items} />
    </main>
  );
}
`),
    f("app/(site)/visit/page.tsx", "tsx", `
import { BookTickets } from "@/components/BookTickets";
import { OpeningHours } from "@/components/OpeningHours";

export default function VisitPage() {
  return (
    <main>
      <OpeningHours />
      <BookTickets />
    </main>
  );
}
`),
    f("app/cms/exhibitions/edit/page.tsx", "tsx", `
import { requireRole } from "@/lib/auth";
import { ExhibitionEditor } from "@/components/cms/ExhibitionEditor";

export default async function EditExhibitionPage() {
  await requireRole(["editor", "publisher"]);
  return <ExhibitionEditor />;
}
`),
    f("components/BookTickets.tsx", "tsx", `
import { getSiteSettings } from "@/lib/settings";

/** FR-05: tickets are sold by the external provider. */
export async function BookTickets() {
  const { ticketingUrl } = await getSiteSettings();
  return (
    <a href={ticketingUrl} target="_blank" rel="noopener noreferrer" className="btn-primary">
      Book tickets
    </a>
  );
}
`),
    f("lib/publishing.ts", "ts", `
export type PublishState = "draft" | "submitted" | "approved" | "published";

/** FR-07: editors submit, publishers approve; scheduled publishing supported. */
export function canTransition(from: PublishState, to: PublishState, role: "editor" | "publisher") {
  if (from === "draft" && to === "submitted") return true;
  if (from === "submitted" && to === "approved") return role === "publisher";
  if (from === "approved" && to === "published") return role === "publisher";
  return false;
}
`),
    f("lib/exhibitions.ts", "ts", `
import { db } from "./db";

export async function listExhibitions(filter: { status: string; from?: string; to?: string }) {
  return db.exhibition.findMany({
    where: {
      status: filter.status === "all" ? undefined : filter.status,
      startDate: filter.from ? { gte: new Date(filter.from) } : undefined,
      endDate: filter.to ? { lte: new Date(filter.to) } : undefined,
      publishedAt: { lte: new Date() },
    },
    orderBy: { startDate: "desc" },
  });
}

export async function getFeaturedExhibitions(locale: string, take: number) {
  return db.exhibition.findMany({ where: { featured: true }, take });
}
`),
    f("prisma/schema.prisma", "prisma", `
model Exhibition {
  id          String    @id @default(cuid())
  slug        String    @unique
  titleTh     String
  titleEn     String
  summaryTh   String
  summaryEn   String
  startDate   DateTime
  endDate     DateTime
  status      String
  featured    Boolean   @default(false)
  publishedAt DateTime?
}
`),
    f("tests/publishing.test.ts", "ts", `
import { describe, expect, it } from "vitest";
import { canTransition } from "@/lib/publishing";

describe("publishing workflow", () => {
  it("lets editors submit drafts", () => {
    expect(canTransition("draft", "submitted", "editor")).toBe(true);
  });
  it("only publishers approve", () => {
    expect(canTransition("submitted", "approved", "editor")).toBe(false);
    expect(canTransition("submitted", "approved", "publisher")).toBe(true);
  });
});
`),
    f("Dockerfile", "dockerfile", `
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
EXPOSE 3000
CMD ["node", "server.js"]
`),
  ];
}

/** Release configuration: CI and the Vercel project (hosting and the database are set up after the Feature-issue plan). */
export function releaseFiles(): CodeFile[] {
  return [
    f(".github/workflows/ci.yml", "yaml", `
name: CI
on:
  pull_request:
  push:
    branches: [main]
jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npm run lint
      - run: npm test
      - run: npm run build
`),
    f("vercel.json", "json", `
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "nextjs",
  "regions": ["sin1"],
  "git": { "deploymentEnabled": { "main": false } }
}
`),
    f(".env.example", "dotenv", `
# Set on Vercel when the Neon database was created; use a Neon preview branch or a local Postgres here.
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/museum
SESSION_SECRET=change-me-locally
TICKETING_URL=https://tickets.example.com/riverside
`),
  ];
}
