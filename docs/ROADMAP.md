# Halibut roadmap

As of 2026-12-29. Shortcut epic [161](https://app.shortcut.com/personal-projects-15/epic/161) "Halibut - MVP" is the source of truth, and its description carries the same story list. This file is the summary and the planned order.

## Stories

Pick up the first open story, top to bottom. Each story is one branch and one PR, and leaves a working, demoable app. Its phases (P1, P2, …) are review stops, listed as the story's checklist in Shortcut. Sections 0–4 list the earlier one-concern stories as they were done. On 2026-12-09 the open stories were regrouped; the stories folded into them are archived in Shortcut, each with a comment naming the story and phase that holds it.

### 0. Design

- [x] sc-162: commit the approved design doc, schema, seed and libs (PR #1)

### 1. Repo setup

- [x] sc-163: GitHub app + secret (manual)
- [x] sc-164: move to `src/` (PR #2)
- [x] sc-165: `AGENTS.md` rules + this roadmap (PR #3)
- [x] sc-166: Claude review workflow + PR template (PR #4)
- [x] sc-167: CI (lint, typecheck, build) (PR #5)
- [x] sc-168: Prettier + Husky + format check (PR #6)
- [x] sc-169: Vitest in CI (PR #7)

### 2. Skeleton

- [x] sc-170: first migration (pgvector) (PR #8)
- [x] sc-171: integration test harness (PR #9)
- [x] sc-172: shadcn/ui install (PR #10)
- [x] sc-173: global layout, nav, route groups (PR #11)

### 3. Users and login

- [x] sc-174: Better Auth config (PR #12)
- [x] sc-175: `user:create` command (PR #13)
- [x] sc-176: login page + Sign out (PR #14)
- [x] sc-177: `proxy.ts`, `verifySession()`, user-scoped Prisma client (global scope) (PR #15)

### 4. Ingestion core + Larajobs

- [x] sc-178: normalizers + fingerprint (PR #16)
- [x] sc-179: salary parser (PR #17)
- [x] sc-180: role-category rules (PR #18)
- [x] sc-181: fetch Larajobs jobs and list them with Search more (PR #20)
  - P0: Turbopack dev cache off
  - P1: IngestionService (run log, overlap guard, dedupe, sightings)
  - P2: link Larajobs (OAuth, `SourceConnection`, Account page)
  - P3: Larajobs MCP source
  - P4: plain job list + Search more

### 5. JSearch

- [x] sc-184: JSearch as a source, with a "Last fetched" status (PR #21)
  - P1: JSearch source
  - P2: "Last fetched" status per source
- [x] sc-494: send each search area's radius to JSearch and search from Pomona and Anaheim (PR #23)
  - P1: move to `/search-v2` and send the radius in km
  - P2: Pomona, CA and Anaheim, CA as the search areas

### 6. Resumes and ranking

- [x] sc-186: LLM layer: embed jobs and classify ambiguous titles (PR #22)
  - P1: LLM layer (Vercel AI SDK, model config, embed helpers)
  - P2: vector module
  - P3: embed jobs during ingestion + `jobs:embed` backfill
  - P4: Haiku fallback for ambiguous titles + `jobs:classify`
- [x] sc-189: upload resumes and rank the job list by them (PR #25)
  - P1: resume text extraction (PDF, DOCX)
  - P2: Upload Resume modal + primary resume
  - P3: suggested search terms
  - P4: resume tabs + ranked list
  - P5: "Needs description" and "Not ranked yet" sections

### 7. Job Detail and evaluation

- [ ] sc-195: job modal: detail, prev/next, Not interested, paste a description
  - P1: `/jobs/[id]` page + shared `JobDetail` component
  - P2: intercepting-route modal
  - P3: prev/next + keys
  - P4: Not interested
  - P5: paste a description
- [ ] sc-198: evaluate a job against the framework when it's opened, after sc-195
  - P1: `salaryTier()` + `getActiveFramework()`
  - P2: EvaluationService
  - P3: auto-evaluate on open + A–H view

### 8. Applications

- [ ] sc-203: track applications: mark as applied, table, CSV export
  - P1: mark as applied (description snapshot)
  - P2: Applications table
  - P3: CSV export
- [ ] sc-206: import the Applications 2026 sheet once, after sc-203
  - P1: sheet-import parsers
  - P2: one-time import from `/settings`

### 9. Gmail alerts

- [ ] sc-208: link Gmail read-only, with a Reconnect prompt
  - P1: link Google (read-only, encrypted tokens)
  - P2: Reconnect Gmail prompt
- [ ] sc-210: turn Gmail job alerts into jobs, after sc-208
  - P1: label reader + `ProcessedEmail`
  - P2: Haiku extraction into stub jobs
  - P3: fill stubs through JSearch

### 10. Filters and scheduling

- [ ] sc-213: filter jobs by home base, radius and remote
  - P1: geocoding (decide the provider first)
  - P2: search areas settings
  - P3: home-base + radius + remote filter
- [ ] sc-216: hide jobs below the salary floor, with "Show hidden" and restore, after sc-213
  - P1: hard salary filter + `jobs:refilter`
  - P2: "Show hidden" + restore
- [ ] sc-218: worker + daily scheduler (off by default)
  - P1: scheduler config parser + daily job function
  - P2: worker process + daily cron, started with `npm run dev`

## Backlog

Not in the pick-up order; picked deliberately.

- [ ] sc-426: bounce the nav logo on hover (motion-safe only)
- [ ] sc-499: keep embedding batches under OpenAI's per-request token limit
- [ ] sc-512: load the ranked job list 50 at a time with "Show more", after sc-189
