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

export function cicdFiles(appRepo: string): CodeFile[] {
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
      - run: docker build -t ${appRepo}:\${{ github.sha }} .
`),
    f(".github/workflows/release.yml", "yaml", `
name: Release
on:
  workflow_dispatch: # human-triggered release entry point
permissions:
  id-token: write
  contents: read
jobs:
  release:
    runs-on: ubuntu-latest
    environment: production
    steps:
      - uses: actions/checkout@v4
      - uses: aws-actions/configure-aws-credentials@v4
        with:
          role-to-assume: \${{ secrets.AWS_DEPLOY_ROLE_ARN }}
          aws-region: ap-southeast-1
      - uses: aws-actions/amazon-ecr-login@v2
      - run: |
          docker build -t $ECR_REGISTRY/${appRepo}:\${{ github.sha }} .
          docker push $ECR_REGISTRY/${appRepo}:\${{ github.sha }}
      - uses: aws-actions/amazon-ecs-deploy-task-definition@v2
        with:
          task-definition: infra/ecs/task-definition.json
          service: ${appRepo}
          cluster: ${appRepo}
          wait-for-service-stability: true
`),
    f("infra/terraform/main.tf", "hcl", `
terraform {
  required_version = ">= 1.8"
  backend "s3" {}
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 5.0" }
  }
}

module "network" {
  source = "./modules/network"
}

resource "aws_ecr_repository" "app" {
  name = "${appRepo}"
  image_scanning_configuration { scan_on_push = true }
}

resource "aws_ecs_cluster" "main" {
  name = "${appRepo}"
}
`),
    f("infra/terraform/ecs.tf", "hcl", `
resource "aws_ecs_service" "app" {
  name            = "${appRepo}"
  cluster         = aws_ecs_cluster.main.id
  launch_type     = "FARGATE"
  desired_count   = 2
  task_definition = aws_ecs_task_definition.app.arn

  deployment_minimum_healthy_percent = 50
  deployment_maximum_percent         = 200 # ECS rolling deployment
}
`),
    f("infra/ecs/task-definition.json", "json", `
{
  "family": "${appRepo}",
  "requiresCompatibilities": ["FARGATE"],
  "cpu": "512",
  "memory": "1024",
  "containerDefinitions": [
    {
      "name": "web",
      "portMappings": [{ "containerPort": 3000 }],
      "secrets": [
        { "name": "DATABASE_URL", "valueFrom": "CMS_DATABASE_URL" },
        { "name": "SESSION_SECRET", "valueFrom": "CMS_SESSION_SECRET" }
      ]
    }
  ]
}
`),
    f(".env.example", "dotenv", `
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/museum
SESSION_SECRET=change-me-locally
TICKETING_URL=https://tickets.example.com/riverside
`),
  ];
}
