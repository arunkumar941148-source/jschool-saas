# JSchool SaaS (v2.2 Unified Login & Role-Driven Flows)

Multi-tenant School Management SaaS built with **Next.js 16 (App Router)**, **TypeScript**, **Tailwind CSS**, **PostgreSQL 16 (Prisma 6)**, **Redis 7 (BullMQ + Auth Rate Limiting)**, and **Playwright**.

## Quick Start

1. **Start PostgreSQL & Redis:**
   ```bash
   docker compose up -d
   ```

2. **Configure Environment:**
   ```bash
   cp .env.example .env
   ```

3. **Push Schema & Seed Demo Data:**
   ```bash
   npx prisma generate
   npx prisma db push
   npx tsx prisma/seed.ts
   ```

4. **Start Development Server:**
   ```bash
   npm run dev
   ```

## Unified Login Demo Accounts (`Gyan Sthali Academy` — `GSA`)

Every role signs in at **`/login`** using the unified code pattern **`[SCHOOL_CODE][ROLE_CHAR][ID]`**:

| Role | User ID (`login_code`) | Secret | Post-Login Route |
| :--- | :--- | :--- | :--- |
| `SCHOOL_OWNER` | `GSAO01` | `Demo@1234` | `/dashboard` |
| `ADMIN_CLERK` | `GSAC01` | `Demo@1234` | `/clerk` |
| `TEACHER` | `GSAT01`, `GSAT02` | `Demo@1234` | `/attendance` |
| `PARENT` | `GSAP01` *(2 linked children)* | `123456` | `/parent` |
| `STUDENT` | `GSAS01` | `123456` | `/student` |
| `SUPER_ADMIN` | `SYSA01` | `Demo@1234` | `/dashboard` |

- **Isolation Test School (`SPR02`):** `SPR02O01` / `Demo@1234`
- **Legacy Share Links:** Disabled by default (`ENABLE_LEGACY_SHARE_LINKS=true` re-enables `/p/[shareToken]`).

## Testing (SDET)

- **Unit Tests (Vitest):** `npm run test:unit`
- **End-to-End Tests (Playwright):** `npm run test:e2e`
- **Health Check:** `GET /api/health` verifies PostgreSQL and Redis connectivity.
- **OpenAPI 3.0.3 Spec:** `GET /api/openapi`
