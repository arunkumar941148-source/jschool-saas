# JSchool SaaS (Phase 0 & Phase 1 MVP)

Multi-tenant School Management SaaS built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, **PostgreSQL 16 (Prisma)**, **Redis 7 (BullMQ)**, and **Playwright**.

## Quick Start

1. **Start PostgreSQL & Redis:**
   ```bash
   docker compose up -d
   ```

2. **Configure Environment:**
   ```bash
   cp .env.example .env
   ```

3. **Run Migrations & Seed Demo Data:**
   ```bash
   npx prisma migrate dev
   npx tsx prisma/seed.ts
   ```

4. **Start Development Server:**
   ```bash
   npm run dev
   ```

## Demo Accounts (`Demo Public School` — `DEMO01`)

| Role | Email | Password |
| :--- | :--- | :--- |
| `SCHOOL_OWNER` | `owner@demo01.edu` | `Demo@1234` |
| `ADMIN_CLERK` | `clerk@demo01.edu` | `Demo@1234` |
| `TEACHER` | `teacher1@demo01.edu` | `Demo@1234` |
| `TEACHER` | `teacher2@demo01.edu` | `Demo@1234` |

- **Sample Parent Web-Link (No Login):** `http://localhost:3000/p/demo-student-aarav-01`
- **Isolation Test School (`SPR02`):** `owner@spr02.edu` / `Demo@1234`

## Testing (SDET)

- **Unit Tests (Vitest):**
  ```bash
  npx vitest run
  ```
- **End-to-End Tests (Playwright):**
  ```bash
  npx playwright test
  ```
- **Health Check:**
  `GET /api/health` verifies PostgreSQL and Redis connectivity.
