# Halibut

A personal job-search app. Halibut pulls job postings from several sources into one deduplicated list, ranks them against each of your resumes, and asks Claude to judge the jobs you open against your own job evaluation framework. It also replaces a Google Sheets tab as the place applications are tracked.

The name: a halibut has a minimum keep size. Keep the good ones, throw the rest back.

**Status: in development.** Login, per-user data, the Larajobs and JSearch sources, resume upload and the ranked job list are built. The job page, evaluation, applications and Gmail alerts are next. Work is tracked in the Shortcut epic "Halibut - MVP" and in [`docs/ROADMAP.md`](docs/ROADMAP.md). Halibut runs locally only. Nothing is hosted.

## How it works

- **Sources.** The JSearch API (listings Google for Jobs indexed from LinkedIn, Indeed, company sites and more), Larajobs' MCP server (signed in with your Larajobs account), and job-alert emails read from one Gmail label.
- **Ingestion.** Every listing is normalized, matched to a company, and deduplicated by a fingerprint of company, title and city. A job found by two sources is one job with two sightings.
- **Ranking.** Jobs and resumes are embedded with OpenAI's `text-embedding-3-small`, stored in Postgres with pgvector, and each resume tab ranks the same pool of jobs by cosine similarity.
- **Evaluation.** Opening a job asks Claude (Opus) to evaluate it against your framework. The output is checked against a Zod schema and saved, so each job is paid for once. Salary tiers are decided in code from your thresholds, not by the model.
- **Rules hide, the LLM annotates.** Jobs are hidden by explicit rules (a salary floor, or "Not interested"), never deleted and never removed by the model.

The full design is in [`docs/design.md`](docs/design.md), the screens in [`docs/screen-spec.md`](docs/screen-spec.md), and the backlog in [`docs/open-questions.md`](docs/open-questions.md).

## Stack

Next.js 16 (App Router, Cache Components), React 19, TypeScript, Tailwind CSS 4, shadcn/ui, PostgreSQL 16 with pgvector in Docker, Prisma 7 with the `pg` driver adapter, Better Auth, the MCP SDK (for Larajobs), the Vercel AI SDK with Claude and OpenAI, and Zod.

## Layout

```
src/
  app/                    routes only: pages, layouts, Server Actions, Route Handlers
  features/<feature>/     components/, server/ (services and queries), schemas.ts, tests
  components/             ui/ (shadcn/ui, as the CLI writes it) and layout/ (nav, page header)
  server/                 shared infrastructure: db, llm, auth, session, config
  lib/                    enums.ts, messages.ts (user-facing text), utils.ts
scripts/        CLI commands run with tsx (user:create, jobs:embed, jobs:classify, larajobs:probe)
tests/          Vitest setup, shared fixtures and DB helpers, and integration/ (unit tests sit next to the code)
prisma/         schema.prisma, seed.ts (entry) and seeder.ts (the steps); migrations land here
prompts/        job-evaluation-framework.example.md (your real one is git-ignored)
docs/           design doc, screen spec, open questions, schema diagram
generated/      the generated Prisma client (git-ignored)
```

Each feature gets its own folder in `src/features/<feature>`. `src/app` holds only the routes, and `src/server` holds shared server code. Import from `src/` with `@/...` and the generated Prisma client with `@generated/prisma/client`.

## Prerequisites

- Node 22.22.2 or later 22.x, Node 24.15 or later 24.x, or Node 26+ (`.nvmrc` pins 22)
- Docker (for Postgres with pgvector)
- A Larajobs account, linked from the app's Account page
- API keys, as features land: Anthropic (role classification and search-term suggestions now, evaluation later), OpenAI (embeddings; needed to upload a resume), JSearch (paid job search, through OpenWeb Ninja: activate the free plan on JSearch's page first), and a Google Cloud project for Gmail and geocoding. `.env.example` lists them.

## Run locally

```sh
npm install
cp .env.example .env          # then fill it in; never commit .env
npm run db:up                 # Postgres 16 + pgvector on localhost:5432
```

If another Postgres already uses port 5432 (for example one installed with `apt`), stop it while you work on Halibut, for example `sudo systemctl stop postgresql@14-main` (use your version). Otherwise Prisma connects to that server instead and fails with errors like `type "vector" does not exist`. To check which server you're on, run `docker ps` (it should show `halibut-db` on `0.0.0.0:5432`), and check the `at "localhost:..."` line that Prisma prints.

Copy your evaluation framework to `prompts/job-evaluation-framework.md`. It starts with the three salary numbers between `---` lines, then the framework text (see the example file). It's git-ignored; without it the seed uses the committed example.

Apply the migrations and generate the Prisma client:

```sh
npm run db:migrate
```

`npm run db:reset` drops every table and re-applies the migrations. It deletes all local data, including your account, and doesn't seed, so repeat the steps below afterwards.

Create your account (it prompts for the password), set `SEED_USER_EMAIL` in `.env` to its email, then seed your search areas and first framework version:

```sh
npm run user:create -- --email you@example.com --name "Your Name"
npm run db:seed
npm run dev                   # http://localhost:3000
```

Sign in, open **Account** and click **Link Larajobs** to sign in to Larajobs. Then **Search more** on the Jobs page fetches jobs from Larajobs and JSearch. Nothing is fetched until you click it, and each click spends JSearch credits.

Click **Upload Resume** to add a PDF or DOCX resume. Its tab on the Jobs page ranks the jobs against it, and its search terms are what JSearch looks for. Larajobs gives no descriptions, so its jobs are listed under "Needs description" instead of being ranked.

Without the Anthropic or OpenAI key, jobs are still saved, but vague titles keep the role `unknown` and jobs have no embedding to rank by. Uploading a resume needs the OpenAI key; without the Anthropic key, you type its search terms yourself. Fill the jobs in later with:

```sh
npm run jobs:classify -- --all   # or --email you@example.com
npm run jobs:embed -- --all
```

### See the data

```sh
npm run db:studio                                      # browse and edit tables in the browser
docker exec -it halibut-db psql -U halibut -d halibut  # SQL shell inside the container
```

In psql, `\dt` lists the tables, `\dx` lists the extensions (`vector` should be there), and `\q` quits. Table names with capital letters need double quotes, for example `SELECT label FROM "SearchArea";`.

Run `npm run typecheck` to typecheck. It runs `npx next typegen` first, because `tsc --noEmit` needs Next.js's route types.

Run `npm test` to run the unit tests once (CI runs it), or `npm run test:watch` to rerun them as you edit. Tests use Vitest and sit next to the file they test as `*.test.ts`. They need no database.

Run `npm run test:integration` to run the integration tests (CI runs them too). They live in `tests/integration/` as `*.integration.test.ts` and run against a real database, `halibut_test`, on the same Docker Postgres. Set `DATABASE_URL_TEST` in `.env` (`.env.example` has the value), start the database with `npm run db:up`, then run the command. The first run creates `halibut_test`. Every run applies any new migrations with `prisma migrate deploy`, and each test starts with empty tables. The tests refuse to run against a database whose name doesn't end in `_test`. If you edit a migration that was already applied, drop the test database once and the next run rebuilds it:

```sh
docker exec halibut-db dropdb -U halibut halibut_test
```

Prettier formats the code. `npm install` sets up a pre-commit hook that formats staged files, `npm run format` formats the whole repo, and `npm run format:check` lists unformatted files (CI runs it). To keep `git blame` from pointing at the one-time format commit, run this once per clone:

```sh
git config blame.ignoreRevsFile .git-blame-ignore-revs
```

## Privacy

- **The repo is public.** Never commit `.env`, resume files, the applications CSV, or `prompts/job-evaluation-framework.md`. Your framework and salary thresholds live only in that ignored file and your local database, so back the database up (for example with `pg_dump`).
- Resume text, job postings and alert emails are sent to Anthropic and OpenAI to be evaluated, parsed and embedded.
- Gmail access is read-only. Google's permission covers the whole mailbox; Halibut's code reads only the alert label.
- Google and Larajobs tokens are stored encrypted with `BETTER_AUTH_SECRET`. Changing that secret means linking both again.
- Every user's data is separate, and deleting a user deletes all of it.
