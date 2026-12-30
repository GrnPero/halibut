# Halibut design doc

|            |                                                                                                                                                 |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Status     | Approved. Planning decisions are made. The repo has the skeleton, schema, seed and docs; features land story by story ([roadmap](./ROADMAP.md)) |
| Date       | 2026-11-17                                                                                                                                      |
| Owner      | Rodrigo                                                                                                                                         |
| Repository | [`GrnPero/halibut`](https://github.com/GrnPero/halibut), public                                                                                 |
| Scope      | Version 1 (V1)                                                                                                                                  |

Related files:

- [`prisma/schema.prisma`](../prisma/schema.prisma): the database schema (Prisma 7)
- [`src/server/db/prisma.ts`](../src/server/db/prisma.ts): the shared Prisma client
- [`src/lib/enums.ts`](../src/lib/enums.ts): allowed values for every "kind" column
- [`src/features/evaluation/schemas.ts`](../src/features/evaluation/schemas.ts): the framework evaluation as a Zod schema
- [`prompts/job-evaluation-framework.example.md`](../prompts/job-evaluation-framework.example.md): a sample framework, committed so the app works for anyone who clones the repo
- `prompts/job-evaluation-framework.md`: your real framework and salary numbers. Ignored by git; the seed copies it into the `Framework` table
- [`docs/open-questions.md`](./open-questions.md): backlog and accepted limitations
- [`docs/screen-spec.md`](./screen-spec.md): the screen spec from the iPad sketch

## 1. Summary

Halibut is a personal web app that runs on one computer for one person. It
collects job postings from three sources, ranks them against each resume, and
judges the ones that get opened against the Software Engineering Job Evaluation
Framework. It also replaces the "Applications 2026" Google Sheets tab as the
place applications are tracked.

It has two purposes:

1. Find a good role sooner, with less time spent on job boards.
2. Serve as a portfolio project: a Next.js app with a data pipeline, embeddings
   and LLM evaluation behind it.

## 2. Goals and non-goals

**Goals for V1**

- Pull postings from JSearch, Larajobs' MCP server and Gmail job alert emails
  into one deduplicated list.
- Show one tab per resume, with jobs ranked by similarity to that resume.
- Evaluate a job against the framework when it is opened, and keep the result.
- Track applications with the same columns as the sheet, with a one-time import
  and a CSV export.
- Filter by distance from a home base (Pomona, CA or Anaheim, CA) and show
  remote jobs.

**Non-goals for V1**

- Hosting. The app runs locally. It does support more than one user and has a
  login (section 4), so a second person can use it.
- Sign-up from the app. Accounts are created from the command line.
- Scraping LinkedIn, Indeed or ZipRecruiter directly.
- Applying to jobs automatically.
- Letting the LLM remove jobs from the list. Rules hide jobs; the LLM only
  annotates them.
- Two-way sync with Google Sheets.
- Fetching while the computer is off.

## 3. Decisions made

| Area          | Decision                                                                                                                                                                                                                 | Why                                                                                                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Name          | Halibut                                                                                                                                                                                                                  | A fish with a minimum keep size: keep the good ones, throw the rest back                                                                                            |
| Where it runs | Local only, no hosting                                                                                                                                                                                                   | Removes Vercel and Neon from the stack                                                                                                                              |
| Users         | Multi-user with a login (Better Auth, email and password). Accounts are created from the command line; sign-up is off. Every Halibut table has a `userId`, and users share nothing                                       | So a second person can use it; cheap to add while the tables are empty                                                                                              |
| App           | Next.js 16.4 (App Router, Cache Components on), React 19.3, TypeScript 5, Tailwind 4.3, shadcn/ui                                                                                                                        | The stack to learn and put on a resume                                                                                                                              |
| Server code   | Server Actions and Route Handlers                                                                                                                                                                                        | Standard for the App Router                                                                                                                                         |
| Database      | PostgreSQL with pgvector, in Docker                                                                                                                                                                                      | pgvector ranks jobs by similarity to a resume                                                                                                                       |
| ORM           | Prisma 7.10 with the `pg` driver adapter                                                                                                                                                                                 | Stable, and the API most employers run. The repo's `^7.10.1` version ranges stay below 8, so Prisma 8 (still a release candidate) will not be installed by accident |
| IDs           | UUIDv7 in Postgres's native `uuid` type. Better Auth's four tables are the exception: UUIDv4 from Postgres's `gen_random_uuid()`, Better Auth's standard on Postgres (`generateId: "uuid"`)                              | Common in TypeScript codebases; time-ordered; lets ingestion link rows before saving. Neither reason applies to the auth tables, which only Better Auth writes      |
| Enums         | None in the database                                                                                                                                                                                                     | Every "kind" column is text. Allowed values live in `src/lib/enums.ts` and are checked before each write, so adding a value needs no migration                      |
| Coordinates   | Plain `Float` latitude and longitude                                                                                                                                                                                     | Precise enough many times over; no PostGIS                                                                                                                          |
| Job sources   | JSearch, Larajobs' MCP server, Gmail alert emails                                                                                                                                                                        | The boards themselves have no usable search API (section 5)                                                                                                         |
| Matching      | Embeddings from OpenAI's `text-embedding-3-small` (1,536 numbers each) through the AI SDK's `embed` and `embedMany`, compared at query time                                                                              | Ranks by meaning, cheaply; no stored score because the score depends on the resume. Claude does not offer embeddings, so this is a second provider                  |
| Evaluation    | Claude through the Vercel AI SDK, output checked with Zod                                                                                                                                                                | Structured, storable verdicts                                                                                                                                       |
| Models        | Opus 5.5 (`claude-opus-5-5`) for the evaluation, Haiku 5.5 (`claude-haiku-5-5`) for email parsing and classification                                                                                                     | Spend on the judgment, save on the bulk work                                                                                                                        |
| Resumes       | Several, one tab each, over one shared pool of jobs                                                                                                                                                                      | A job that fits two resumes is still one job                                                                                                                        |
| Fetching      | The Search more button runs every source. A daily scheduler, off by default through the `SCHEDULER_ENABLED` setting in `.env`, runs only the free sources (Larajobs and Gmail). Nothing fetches JSearch unless you click | No always-on machine; JSearch requests are only spent when asked for                                                                                                |
| Applications  | The database is the source of truth; the sheet is imported once and exported one way                                                                                                                                     | Two-way sync is not worth the trouble                                                                                                                               |
| Framework     | Stored in the database (`Framework` table), one row per version, including the salary thresholds. Seeded from a git-ignored file                                                                                         | Keeps the framework and salary targets out of the public repo, versions it automatically, and keeps the thresholds out of code                                      |
| Python        | Deferred to a possible V2                                                                                                                                                                                                | Only needed for direct scraping                                                                                                                                     |
| Budget        | About $25 a month for JSearch, plus LLM and embedding usage                                                                                                                                                              | Agreed up front                                                                                                                                                     |

Removed during schema review, so nobody adds them back by accident: a stored
match score, `distanceMiles`, `closedAt`, `talkingMyselfIn`, `sortOrder`,
`roleCategoryLocked`, and the company career-board fields.

## 4. Architecture

```
                 ┌──────────────────────── one computer ───────────────────────┐
                 │                                                             │
  JSearch API ───┤   ┌───────────────────┐         ┌────────────────────────┐  │
  Larajobs MCP ──┼──▶│ Ingestion function│────────▶│ PostgreSQL + pgvector  │  │
  Gmail label ───┤   │ (shared code)     │         │ (Docker)               │  │
                 │   └───────────────────┘         └────────────────────────┘  │
                 │      ▲             ▲                        ▲               │
                 │      │             │                        │               │
                 │  ┌───┴───────┐  ┌──┴──────────────────┐     │               │
                 │  │ Worker    │  │ Next.js app         │─────┘               │
                 │  │ scheduler │  │ pages, actions, API │──▶ Claude API       │
                 │  │           │  │ "Search more" button│──▶ Embeddings API   │
                 │  └───────────┘  └─────────────────────┘                     │
                 └─────────────────────────────────────────────────────────────┘
```

Two processes run side by side. Today `npm run dev` only runs `next dev`; starting
both together needs a tool such as `concurrently`, which is not installed yet.

- **The Next.js app** serves the pages, runs Server Actions, and calls Claude
  for evaluations.
- **A small worker script** (`worker.ts`) runs the scheduler. It is separate
  because Next.js restarts its server whenever a file is saved in development,
  which would start duplicate schedulers.

Both call the same ingestion function, so there is one code path for fetching
however it is triggered.

### Users and login

- **Accounts.** Better Auth with email and password. Its four tables (`User`,
  `Session`, `Account`, `Verification`) were generated by its CLI
  (`npx auth@latest generate`, version 1.7.25) and are used as generated.
- **Config.** `src/server/auth.ts` holds the Better Auth instance:
  - sign-up off, `encryptOAuthTokens: true`
  - `minPasswordLength`/`maxPasswordLength` from `src/server/config.ts`
    (`PASSWORD_MIN_LENGTH`, default 15; `PASSWORD_MAX_LENGTH`, default 128)
  - `generateId: "uuid"`: Better Auth leaves `id` out of its inserts and
    Postgres fills it. Its default, a base62 string, would be rejected by the
    `uuid` columns.
  - `nextCookies()` last in `plugins`, so Server Actions can set cookies

  It reads `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` from the environment.
  Its Prisma adapter is built in `src/server/db/auth-adapter.ts`, because the
  plain client stays inside `src/server/db/`. The adapter has
  `transaction: true`; without it, Better Auth's `runWithTransaction` runs each
  step on its own and a failed step leaves the earlier ones behind. `src/app/api/auth/[...all]/route.ts`
  serves `/api/auth/*`. There is no browser auth client: sign-in and sign-out
  are Server Actions that call `auth.api` on the server.

- **No sign-up page.** `emailAndPassword.disableSignUp` is on. Tested: with it
  on, Better Auth's own sign-up call is refused even from server code. Accounts
  come from `npm run user:create -- --email … --name …` instead
  (`scripts/user-create.ts`, run with `tsx --conditions=react-server` so
  `server-only` resolves). It prompts for the password twice without echoing
  it and never takes it as an argument. The logic is in `AccountService`
  (`src/features/auth/server/account.service.ts`):
  1. Validate with `createUserSchema`. The password needs 15–128 characters
     and at least one lowercase letter, uppercase letter, digit and symbol;
     any character, including spaces and Unicode, is allowed, and it is never
     trimmed.
  2. Check the password against Have I Been Pwned with Better Auth's
     `isPasswordCompromised()`, which sends only a 5-character SHA-1 prefix.
     It fails closed: if the check can't run, no account is created.
  3. Hash it with Better Auth's hasher.
  4. In one `runWithTransaction`: refuse a taken email, create the user, and
     link a `credential` account holding the hash. This is what Better Auth's
     admin plugin does, through its internal adapter, so check it after every
     Better Auth upgrade. `better-auth` and `@better-auth/core` are pinned to
     the same exact version for that reason.

  Failures throw an `AccountError` with a code; database errors become
  `DATABASE_ERROR` after the rollback. Tested: the created account signs in, a
  wrong password is rejected, and a failed credential insert rolls the user
  back.

- **Login.** `/login` (`src/app/(auth)/login/page.tsx`) is shadcn/ui's `login-01`
  block without sign-up, forgot password or social login. Better Auth has no
  official UI; the third-party Better Auth UI was turned down because it's
  built on Radix (this project uses base-ui) and pulls in TanStack Query,
  react-hook-form and more.
  - The form posts to the `signIn` Server Action
    (`src/app/(auth)/actions.ts`), so it works before
    JavaScript loads and the password never ends up in the URL. A form that
    signs in from an `onSubmit` handler falls back to a GET submit when
    JavaScript doesn't load, which puts the password in the URL.
  - The action calls `SignInService.signIn()`
    (`src/features/auth/server/sign-in.service.ts`). It checks the input's
    shape and calls `auth.api.signInEmail`, which checks the password; with
    `nextCookies()` it also sets the session cookie. A 401 becomes
    `INVALID_CREDENTIALS` ("Email or password is incorrect.", the same for an
    unknown email and a wrong password). Anything else becomes
    `SIGN_IN_FAILED` ("Couldn't sign in. Try again."), because the password
    was never checked.
  - **Throttling.** Better Auth's rate limiter only covers HTTP requests to
    `/api/auth/*` (and is off outside production); its docs say `auth.api`
    calls aren't rate-limited. So `SignInService` uses `LoginThrottle`
    (`src/features/auth/server/login-throttle.ts`), built on
    `rate-limiter-flexible`'s in-memory store (≈ Breeze's `LoginRequest`
    throttle). It counts each attempt _before_ Better Auth checks the
    password, with `consume()`, which counts and checks the limit in one step,
    so guesses sent in parallel can't all slip past (a check-then-count order
    let them). Attempts that never reach a password check (any failure but a 401) are refunded. Two counts:
    - per email and IP: 5 per 60 seconds (`LOGIN_MAX_ATTEMPTS`,
      `LOGIN_WINDOW_SECONDS`), cleared on success
    - per email from any IP: 20 per 900 seconds
      (`LOGIN_MAX_ATTEMPTS_PER_EMAIL`, `LOGIN_WINDOW_SECONDS_PER_EMAIL`).
      The IP comes from `x-forwarded-for`, which Next fills from the socket
      only when the client didn't send one, so it can be faked; this layer
      catches that. The email+IP count is taken first, and an attempt it
      refuses doesn't touch this one, so an IP that's already refused can't
      burn the owner's budget. Its cost: anyone who can reach the app can
      lock an email out for up to 15 minutes.

    Past either limit the form shows "Too many sign-in attempts. Try again
    later." It names no wait time, so an attacker doesn't learn when to
    resume. The counts live in memory, so they reset when the server
    restarts.

  - After a failed sign-in the action returns the submitted email, and the
    field uses it as `defaultValue`, so it survives React's form reset
    (≈ Laravel's `old('email')`). The password is never sent back.

  - On success it redirects to `?next=` if `safeNextPath()`
    (`src/features/auth/redirect.ts`) accepts it. It resolves `next` against
    the app's own origin (`config.app.origin`, from `BETTER_AUTH_URL`) with
    `new URL()`, the parser browsers use, and keeps it only if it stays on
    that origin. The parser catches what a string check misses: it strips
    tab/LF/CR and reads `\` as `/`, so `/%09/evil.com` becomes `//evil.com`.
    Anything off-site goes to `/`.
- **Sign out.** The nav's button is a one-button form posting to the
  `signOut` Server Action, next to `signIn`. It calls `auth.api.signOut`, then
  redirects to `/login`. Better Auth always clears the session cookie there;
  a failed database delete is logged, not thrown. The main layout passes the
  action down to the nav, so components never import from `src/app/`.
- **Route protection.** `src/proxy.ts` (Next.js 16's name for middleware)
  sends anyone without a session cookie to `/login?next=<path>` (plain
  `/login` for `/`). It skips `/login`, `/api/auth/*`, Next's assets and files
  with an extension. It only checks that the cookie exists. Following the
  Next.js docs, it is not the only check: every page, Server Action and Route
  Handler calls `verifySession()` (`src/server/session.ts`), which looks the
  session up through Better Auth, redirects to `/login` without one, and
  returns `{ userId }`. It's wrapped in React `cache()`, so one request makes
  one lookup. Pages that load data get it through `getDb()`; pages that don't
  render `<RequireSession />`. Layouts don't check, because they don't
  re-render on navigation. `signIn` and `signOut` are the public exceptions.
- **Nothing is shared between users.** Each user has their own jobs, companies,
  resumes, framework, search areas, applications and fetch history. Two users
  matching the same posting each get their own copy. That duplicates a little
  data and some embedding calls, which is cheap at this size, and keeps every
  table the same: one `userId`, always filtered.
- **Deleting a user deletes all of their data** (every `userId` link cascades).
- **Gmail, per user.** Each user links their own Google account from inside the
  app, after logging in with email and password (Better Auth's `linkSocial`),
  asking only for read-only Gmail access. Google's tokens are stored in that
  user's row in Better Auth's `Account` table, with `providerId` set to
  `google`. With `account.encryptOAuthTokens: true` in the Better Auth config
  (off by default), Better Auth encrypts the tokens before saving them and
  decrypts them when reading, using `BETTER_AUTH_SECRET` as the key. Its
  `getAccessToken` call returns a working access token and refreshes it when it
  has expired. Changing `BETTER_AUTH_SECRET` makes the stored tokens unreadable,
  so each user would have to link Google again.
- **Google limits personal apps.** A Google Cloud project whose consent screen
  is in Testing status is limited to 100 test users, and in that status refresh
  tokens expire seven days after the user agrees. So in Testing status, each
  user reconnects Gmail about once a week; the app should show a "Reconnect
  Gmail" prompt when the token stops working. Publishing the project to
  Production removes the seven-day limit, but read-only Gmail is a scope Google
  restricts, and what verification a personal, unverified app needs for it has
  not been checked.

## 5. Job sources

**Used in V1**

| Source           | What it provides                                                                                                  | Notes                                                                                                                                                                                 |
| ---------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JSearch API      | Listings that Google for Jobs has indexed from LinkedIn, Indeed, ZipRecruiter, Glassdoor and company career pages | Through OpenWeb Ninja. Paid: about $25 for 10,000 requests a month (200 a month free). Each result names its publisher. It returns what Google indexed, not each board's full catalog |
| Larajobs MCP     | Laravel jobs posted on Larajobs, and (behind a setting) the jobs it imports from other boards                     | Free, through Larajobs' MCP server at `larajobs.com/mcp`, signed in as each user with OAuth (linked on the Account page). About 30 calls an hour per user. No descriptions            |
| Gmail job alerts | Whatever LinkedIn, Indeed and ZipRecruiter email                                                                  | A Gmail filter puts alerts under one label; Halibut reads that label, read-only                                                                                                       |

**Ruled out**

| Option                                           | Why not                                                                             |
| ------------------------------------------------ | ----------------------------------------------------------------------------------- |
| Indeed API                                       | The public job search API is retired                                                |
| ZipRecruiter API                                 | Partner-only, for posting jobs                                                      |
| LinkedIn API                                     | Partner-only, for posting jobs                                                      |
| Handshake                                        | No public API; aimed at early-career candidates                                     |
| Scraping the big boards                          | Against their terms, heavily blocked, brittle. Revisit as V2 only if V1 misses jobs |
| Company career boards (Greenhouse, Lever, Ashby) | Works one company at a time; pushed to the backlog                                  |

**Limits to plan around**

- An alert email carries a title, company, location and link, but not the
  description. Those jobs start as stubs (`Job.description` is null) and need
  the description filled in before they can be ranked or evaluated (section
  11D).
- Larajobs' `search_jobs` returns no description either, so Larajobs jobs are
  stubs too. Fetching each job's page for it may count as scraping under
  Larajobs' terms, so Halibut doesn't. Pasting it in by hand is planned
  instead (sc-195, section 11D).
- Larajobs' terms also shape what is stored: no raw payloads and no replica of
  its catalog, only the mapped jobs. Test fixtures are invented.
- Gmail's read-only permission covers the whole mailbox. Reading only the alert
  label is a rule in Halibut's code, not something Google enforces.
- Alert emails are untrusted text. Haiku only extracts jobs from them into a
  fixed Zod shape, and nothing in its output triggers any action beyond
  creating job stubs.

## 6. Ingestion pipeline

Each fetch does this for each source:

1. **Start a run.** Create an `IngestRun` row with status `running`.
2. **Fetch.** Call the source. For Gmail, skip any message whose ID is already
   in `ProcessedEmail`.
3. **Normalize.** Turn each listing into one common shape: title, company,
   location, work mode, salary text, posted date, link.
4. **Match the company.** Lowercase the name and strip punctuation and
   suffixes like "Inc" to get `Company.normalizedName`, then find or create the
   company.
5. **Deduplicate.** Build `Job.fingerprint`, a SHA-256 hash of the normalized
   company, normalized title (abbreviations like "Sr." spelled out) and the
   city taken from the location (empty for remote or unknown locations). The
   normalizers are pure functions in
   `src/features/ingestion/server/normalize.ts`. If a job with that
   fingerprint exists, attach a new `JobSighting` to it and update
   `Job.lastFoundAt`. Otherwise create the job.
6. **Classify once.** For a new job, set `Job.roleCategory` from title rules,
   falling back to Haiku for ambiguous titles. It is never reclassified. The
   rules are `classifyRole()` in `src/features/ingestion/server/classify.ts`:
   keyword patterns over the normalized title, matching role words ("full
   stack", "backend", "ios", "devops"), not stack names. When no rule matches,
   or rules for two categories match, it returns no category and Haiku picks one
   (see "Model calls" below). A full-stack match
   covers backend and frontend matches, so it isn't a conflict, and
   "Frontend/Backend" counts as full stack whatever joins the two halves.
   Stack names like React Native or Flutter count as mobile only when no role
   word matches, so a stack named in a title never causes a conflict.
7. **Locate.** If the source gave no coordinates, look up the job's city with
   Google's Geocoding API and store `Job.latitude` and `Job.longitude`. If the
   lookup fails, the job is kept with no distance. Google only allows its
   coordinates to be cached for a limited time (30 days in the version of its
   terms checked; confirm the current wording), so a daily cleanup clears the
   coordinates of jobs first found more than 30 days ago. Those jobs then show
   without a distance.
8. **Parse salary.** `parseSalary()` (`src/features/ingestion/server/salary.ts`)
   keeps the original text in `Job.salaryRaw` and fills `salaryMin`,
   `salaryMax` and `salaryPeriod` as posted when it can be parsed. It also
   returns `annualMin` and `annualMax` (hourly × `config.salary.hoursPerYear`,
   default 2,080), which ingestion stores in `Job.annualizedMin` and
   `annualizedMax` for the hard filter and sorting. Monthly, weekly and
   daily pay is left unparsed, since `SalaryPeriod` holds only year and hour.
9. **Apply hard filters.** Set `Job.passedHardFilters` and `Job.filterReasons`.
   Failing jobs are hidden, never deleted.
10. **Embed.** Once a source's listings are saved, embed its new jobs that have
    a description and store the vectors in `Job.embedding`.
11. **Finish the run.** Record `fetched`, `inserted`, `duplicates` and
    `embeddingsMissed`, and set the status to `succeeded`, or to `failed` with
    the error message.

**Model calls.** A model failure never fails a run, and jobs already in the
pool are never sent to a model. Both steps log only the error's name, status
and message, never the job text.

- **Roles.** `classifyRoleWithModel()` sends Haiku the title and the start of
  the description (`CLASSIFY_MAX_CHARS`, default 4,000). It can answer any
  category except `unknown`, which means "not classified yet"; `other` covers
  the rest. `RoleClassificationService` allows `CLASSIFY_MAX_PER_RUN` calls
  (default 50) per Search more click, across all sources. A failed call, such
  as an empty balance, ends the calls for that click; an answer outside the
  list only leaves that job `unknown`. `npm run jobs:classify` retries
  `unknown` jobs, newest first, within the same limit per account.
- **Embeddings.** `JobEmbeddingService` embeds in batches
  (`EMBEDDING_BATCH_SIZE`, default 100), trims each description to
  `EMBEDDING_MAX_CHARS` (default 20,000), and stops at the first failure. The
  jobs it missed are counted on the run, and `npm run jobs:embed` embeds every
  job still missing a vector.

**How each source identifies a listing** (`JobSighting.externalId`):

| Source       | External ID                                                                                                    |
| ------------ | -------------------------------------------------------------------------------------------------------------- |
| JSearch      | The job ID in the result                                                                                       |
| Larajobs     | Larajobs' stable public job `id`                                                                               |
| Alert emails | The board's own job ID from the link, after unwrapping tracking redirects; otherwise a hash of the cleaned URL |
| Manual entry | A hash of the pasted URL                                                                                       |
| Sheet import | A hash of company, position and date applied                                                                   |

`source` plus `externalId` is unique, so fetching the same listing again
updates the sighting instead of adding a duplicate.

**Triggers**

- **Search more button** on the Jobs page.
- **Scheduler:** once a day at midnight local time (Pacific), only when
  `SCHEDULER_ENABLED=true` in `.env` (off by default). It fetches the free
  sources, Larajobs and Gmail, never JSearch, because `SCHEDULER_SOURCES` lists
  only those. It only fires if the app is running at midnight; a missed day is
  simply skipped. If Halibut is ever hosted on an always-on machine, adding
  `jsearch` to `SCHEDULER_SOURCES` makes the daily run fetch everything.
- **JSearch** only runs when Search more is clicked, which fetches every
  source.

Starting the app does not fetch anything. A fetch on every startup would spend
JSearch requests without being asked for.

**No overlapping runs.** Before starting a source, check for an `IngestRun` of
that source with status `running`, and skip the source if there is one. The
check and the new run's row share one serializable transaction, so two
overlapping clicks can't both start it. A run that has been `running` for
longer than `INGESTION_STALE_RUN_MINUTES` (default 15) counts as crashed and is
ignored, so one crash cannot block fetching forever.

**Matching a listing to a job.** A sighting already stored for the same source
and external ID decides the job first, so a listing still matches after the
board edits its title. Otherwise the fingerprint decides, and failing both, the
listing becomes a new job.

**Larajobs.** `LarajobsSource`
(`src/features/ingestion/server/larajobs/larajobs.source.ts`) reads Larajobs'
MCP server with the MCP SDK, signed in as the user.

- **Linking.** The Account page's Link Larajobs button runs Larajobs' OAuth
  flow, which returns to `/api/larajobs/callback`. The tokens are stored in
  `SourceConnection`, encrypted with Better Auth's secret. A run without a
  working link fails before any request, and the Search more button links to
  the Account page.
- **One paged search.** `search_jobs` accepts no origin filter, so each run
  pages through it with `since`, `limit: 200` and `group_repeats: false`, then
  follows `next_cursor`.
- **`since`.** The first run looks back `LARAJOBS_FIRST_RUN_DAYS` (default 7).
  Later runs use the last successful run's start minus 5 minutes, clamped to the
  30 days `search_jobs` allows.
- **Oldest first.** Results come oldest first, so the run reads every page. A
  run that hits `LARAJOBS_MAX_CALLS` (default 15) fails instead of saving a
  partial set, so `since` doesn't move past jobs it never read.
- **Direct posts only, by default.** Only jobs posted on Larajobs itself are
  kept, with "LaraJobs" as the publisher. With `LARAJOBS_INCLUDE_IMPORTED=true`,
  imports from other boards are kept too when they have the `laravel-php`
  skill and US remote eligibility (or are remote with a US location). Their
  publisher is the other board's domain.
- **Mapping.** The link is the application URL, or Larajobs' details page.
  Salary text is kept only for USD per year or per hour. Contract beats full
  time when a job lists both.

**JSearch.** `JSearchSource`
(`src/features/ingestion/server/jsearch/jsearch.source.ts`) calls JSearch's
`/search-v2` through OpenWeb Ninja (`api.openwebninja.com/jsearch`) with the
shared `JSEARCH_API_KEY` in an `x-api-key` header. The free plan must be
activated on JSearch's page in the OpenWeb Ninja dashboard; until it is, every
request gets HTTP 403.

- **Only from Search more.** It isn't in `SCHEDULER_SOURCES`.
- **A known cost per click.** Each search term is searched in every
  `SearchArea` ("full stack developer jobs in Pomona, CA") and once with
  `work_from_home=true`. Each search is one request for
  `JSEARCH_PAGES_PER_QUERY` pages (default 1, at most 20) and costs one credit a
  page. A click spends terms × (areas + 1) × pages credits: 3 × 3 × 1 = 9 with
  the defaults and the seeded areas.
- **Radius.** A search in an area sends its `radiusMiles` as `radius`, in
  kilometers (50 miles is 80). Google for Jobs treats it as a hint, not a hard
  limit. Remote searches send none. Pomona's 50 miles reach Los Angeles and
  Orange County, but Los Angeles jobs fill the page, so Anaheim is searched too,
  with a 6-mile radius to favor Orange County.
- **Terms.** Every resume's `searchTerms`, deduplicated ignoring case. When no
  resume has any, `JSEARCH_DEFAULT_QUERIES`.
- **`date_posted`.** The first run asks for the past week. Later runs ask for
  the narrowest window (`today`, `3days`, `week`, `month`, else `all`) that
  covers the time since the last successful run plus `JSEARCH_INDEX_LAG_HOURS`
  (default 48). Google for Jobs often lists a job days after its posting date,
  so a window of exactly the time since the last run would miss it for good.
  The wider window costs no extra requests; jobs already found dedupe.
- **Failures.** No key fails the run before any request. An error status fails
  the run with a plain message for the user ("JSearch's searches are used up
  for now" for 429); the status goes to the server log. Larajobs still runs.
  A request that fails after others found jobs stops the run, but the jobs
  found so far are saved (`PartialFetchError`) and the run is still marked
  failed, so the next run searches the same window again.
- **Mapping.** The job ID is the external ID and `job_publisher` the
  publisher. Description, apply link and coordinates are kept as given.
  Employment type comes from the `job_employment_types` codes (contract beats
  full time), falling back to the display text. Salary text is kept only per
  year or per hour; `/search-v2` sends no currency, so it's taken as USD. A job
  two searches return is saved once.

## 7. Matching

An embedding model turns a text into a long list of numbers that works like
coordinates for its meaning. Texts about similar things get coordinates that
are close together, even when they share no words.

- Each resume is embedded once (`Resume.embedding`).
- Each job with a description is embedded once (`Job.embedding`).
- The match score is how close the two are, computed when the tab loads. It is
  not stored, because it differs per resume.

Prisma 7 cannot read or write vector columns (they are declared
`Unsupported`), so embeddings are written and compared with raw SQL, all of it
in `src/server/db/vectors.ts` (`setJobEmbeddings`, `setResumeEmbedding`,
`jobsMissingEmbedding`, `rankJobsForResume`, `unrankedJobs`). Raw SQL skips the user scope, so
every function there takes `userId` and every statement filters on it. The
ranking query, run against Postgres 16 with pgvector (the limit is
`JOBS_RANK_LIMIT`, 500 by default):

```sql
SELECT j."id", 1 - (j."embedding" <=> r."embedding") AS "matchScore"
FROM "Job" j
CROSS JOIN (
  SELECT "embedding" FROM "Resume"
  WHERE "id" = $2::uuid AND "userId" = $1::uuid AND "embedding" IS NOT NULL
) r
WHERE j."userId" = $1::uuid
  AND j."embedding" IS NOT NULL
  AND j."passedHardFilters" IS NOT FALSE
  AND j."dismissedAt" IS NULL
ORDER BY j."embedding" <=> r."embedding", j."id"
LIMIT $3;
```

`$1` is the signed-in user's ID, `$2` the resume's and `$3` the limit. `<=>` is
pgvector's cosine distance, so 1 minus it is the similarity. The resume
subquery filters on the user too, so nobody can rank against another user's
resume, and a resume with no embedding yet ranks nothing.

**Jobs without an embedding can't be ranked.** `unrankedJobs` finds the visible
ones, and the Jobs page lists them under the ranked list in two sections:
"Needs description" when the description is missing or blank, and "Not ranked
yet" when there is one but it hasn't been embedded. So every visible job is
either ranked or in exactly one section, unless `JOBS_RANK_LIMIT` cuts it, and
then the page says the list was cut.

**Resume tabs are views of one pool.** Every job lives once in `Job`. Each tab
ranks the same pool against its own resume, so a job that fits two resumes
appears in both tabs as the same row, with the same applied state.

**Similarity is not suitability.** A legacy PHP maintenance job can look very
similar to a Laravel resume. The embedding only orders the list; the framework
evaluation decides whether a job is worth applying to. The score is a ranking
signal, not a grade.

## 8. Framework evaluation

When a job is opened, Halibut asks Claude to evaluate it:

- **Prompt:** the text of the active framework (the newest `Framework` row) as
  the system prompt, and the posting as the user message.
- **Output:** an object matching `jobEvaluationSchema` in `src/features/evaluation/schemas.ts`,
  which follows the framework's required format A to H: executive summary,
  technical alignment, engineering environment, compensation and logistics,
  red flags and unknowns (kept separate), career trajectory, interview
  questions, and the final verdict.
- **Verdicts:** STRONG_APPLY, APPLY, INVESTIGATE or PASS.
- **Facts versus guesses:** each finding is marked confirmed, inferred or
  unknown, as the framework requires.

Rules that live in code, not in the model:

- **Salary tier.** The model only extracts the numbers. `salaryTier()` compares
  the annualized pay against the active framework's three thresholds
  (`salaryIdealMin`, `salaryPreferredMin`, `salaryFloor`) and returns ideal,
  preferred minimum, below target or usually pass, so a low salary cannot be
  argued upward. The numbers are stored in the database, not in code.
- **Validation.** Output that does not match the schema is rejected and not
  saved.

How evaluations are stored:

- Each one is a row in `Evaluation`: the verdict as its own column for sorting,
  and the whole object in `Evaluation.result`.
- They are never edited. Running one again adds a new row, and the newest
  `createdAt` is the current one.
- `Evaluation.frameworkId` points to the exact framework version used.
  An evaluation whose framework is not the newest one is stale, and can be
  re-run.
- `Evaluation.model` records the model ID.

The principle "If I'm already trying to talk myself into it, pass" stays in the
prompt, as part of the framework text. It has no column or output field of its
own.

## 9. Data model

![Halibut database tables](./halibut-schema.png)

The diagram is drawn from `docs/halibut-schema.html`. When the schema changes,
edit its table list and re-render it with the command at the top of that file.

Eleven Halibut tables, plus Better Auth's four (section 4). `Job` is the center.

| Table              | Holds                                                                | Why it exists                                                                          |
| ------------------ | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `Company`          | One row per employer                                                 | So a company is stored once                                                            |
| `Job`              | One row per posting                                                  | The center of the app                                                                  |
| `JobSighting`      | One row per place a job was found                                    | Deduplication across sources                                                           |
| `Resume`           | One row per resume version                                           | Each is a tab; jobs are ranked against it                                              |
| `Evaluation`       | The framework verdict for a job                                      | Saved so it is not paid for twice                                                      |
| `Framework`        | Your evaluation framework and salary thresholds, one row per version | Keeps them out of the public repo and versions them; the newest row is active          |
| `Application`      | The Applications 2026 sheet tab                                      | Tracking, and the export back to Sheets                                                |
| `SearchArea`       | Home bases for the radius filter                                     | Pomona, CA and Anaheim, CA; editable                                                   |
| `IngestRun`        | A log line per fetch                                                 | Shows when a source broke and what each run found                                      |
| `ProcessedEmail`   | Which alert emails are already handled                               | So no email is processed, or paid for, twice                                           |
| `SourceConnection` | A user's OAuth link to a job source (Larajobs), tokens encrypted     | Larajobs' OAuth gives no email or account ID, so Better Auth's `Account` can't hold it |

Every Halibut table has a `userId` linking it to `User`. Apart from that link,
`SearchArea` and `ProcessedEmail` have no relations to other tables on purpose.

**Framework versions.** `Framework` rows are never edited. Saving a change
creates a new row, and the newest row by `createdAt` is the active framework.
The seed creates the first row from `prompts/job-evaluation-framework.md`, which
starts with the three salary numbers between `---` lines, then the text. If
that file does not exist, it uses the committed example. Running the seed again
only adds a row when the file has changed. Each user has their own framework
versions; the seed creates them for the user named by `SEED_USER_EMAIL`. A settings screen for editing the
framework in the app is not in V1. Because the framework then lives only in your
local database and that ignored file, keep a backup (for example `pg_dump`).

**Conventions**

- **Nulls mean unknown.** Never an empty string.
- **Timestamps.** Tables whose rows change have `createdAt` and `updatedAt`.
  Rows that are written once (`Evaluation`, `ProcessedEmail`, `JobSighting`)
  have only a creation time.
- **Text "kind" columns** and where their allowed values are defined:

| Column                                                              | Enum in `src/lib/enums.ts` |
| ------------------------------------------------------------------- | -------------------------- |
| `Job.roleCategory`                                                  | `RoleCategory`             |
| `Job.workMode`                                                      | `WorkMode`                 |
| `Job.salaryPeriod`                                                  | `SalaryPeriod`             |
| `Job.employmentType`                                                | `EmploymentType`           |
| `JobSighting.source`, `IngestRun.source`, `SourceConnection.source` | `SourceKind`               |
| `Evaluation.verdict`                                                | `Verdict`                  |
| `Application.status`                                                | `ApplicationStatus`        |
| `IngestRun.status`                                                  | `RunStatus`                |

In `prisma/schema.prisma`, each of these columns ends with a
`// <Enum> in enums.ts` comment, and any `@default` must be one of that enum's
values. `src/lib/enums.test.ts` checks both and keeps its own copy of this
table, so a new enum column is added in three places: the schema, this table and
the test.

`JobSighting.publisher` is deliberately free text, because it holds whatever
name the source reports.

**Per-user uniqueness.** Values that were unique across the table are now
unique per user: `Company` normalized name, `Job.fingerprint`, a sighting's
source plus external ID, resume labels, search area labels, and Gmail message
IDs. Two users can hold the same values without colliding.

**Rules the application enforces, because the database does not**

- **Filter every query by `userId`.** The database cannot stop a query that
  forgets the filter from returning another user's rows, so the ORM adds it
  (≈ a Laravel global scope on every model). `getDb()`
  (`src/server/db/session-db.ts`) takes the user from `verifySession()` and
  returns a Prisma client extended in `src/server/db/scope/`. On every Halibut
  model it merges `userId` into each `where`, stamps it on each create, and
  throws `ScopeViolationError` on another user's ID or an operation it doesn't
  cover. Its `ScopedDb` type drops `userId` from create and update data. Raw
  SQL, nested writes and related rows loaded with `include` aren't covered;
  raw SQL lives in `vectors.ts` with an explicit `userId`. A lint rule keeps the
  plain client inside `src/server/db/`, `auth.ts`, the seed and `scripts/`.
  Better Auth's four tables aren't on the scoped client: queries to them
  throw; use `auth.api`. Integration tests check it with two users.

- **One default resume and one default search area per user.** Nothing in the
  database stops two rows from having `isDefault` set. Setting a new default
  must unset the user's old one in the same transaction.
- **Enum values.** Parse with the Zod enum before every write.
- **Classify once.** `Job.roleCategory` is set when the job is created and not
  touched by later fetches. Only `npm run jobs:classify` fills in a job still
  marked `unknown`.
- **Hidden, not deleted.** A job that fails the hard filters, or that is
  marked Not interested (`Job.dismissedAt`), stays in the database and is
  left out of every resume tab.
- **"Possibly closed"** is worked out from `Job.lastFoundAt` when the page
  loads. There is no stored column for it.

**Distance** is computed at query time from the selected `SearchArea` with the
haversine formula. Remote jobs and jobs with no known coordinates are kept.
This query was run against Postgres 16:

```sql
SELECT j."title", j."locationRaw", d."miles"
FROM "Job" j
CROSS JOIN (
  SELECT "latitude", "longitude", "radiusMiles"
  FROM "SearchArea" WHERE "id" = $2::uuid
) a
CROSS JOIN LATERAL (
  SELECT 3958.8 * 2 * asin(sqrt(
    power(sin(radians(j."latitude" - a."latitude") / 2), 2) +
    cos(radians(a."latitude")) * cos(radians(j."latitude")) *
    power(sin(radians(j."longitude" - a."longitude") / 2), 2)
  )) AS "miles"
) d
WHERE j."userId" = $1::uuid
  AND (j."workMode" = 'remote'
    OR j."latitude" IS NULL
    OR d."miles" <= a."radiusMiles")
ORDER BY d."miles" NULLS LAST;
```

This is straight-line distance, not driving distance. From Pomona it gives 42.5
miles to Santa Monica and 31.9 to Newport Beach, so both fall inside a 50-mile
radius. The drive is longer than the number suggests.

## 10. Screens

The full spec is in [`screen-spec.md`](./screen-spec.md). This section maps each screen to the
data behind it.

| Screen                                              | Data it reads                                                               | Data it writes                                                                                                            |
| --------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Global nav: logo, Jobs, Applications, Upload Resume | None                                                                        | None                                                                                                                      |
| Jobs (`/`): resume tabs                             | `Resume`, ordered default first, then by label                              | None                                                                                                                      |
| Jobs: ranked list                                   | `Job` with `Company`, ranked by the query in section 7                      | None                                                                                                                      |
| Jobs: Needs description, Not ranked yet             | `Job` with `Company`, where the job has no embedding (section 7)            | None                                                                                                                      |
| Jobs: Search more                                   | `IngestRun` for progress                                                    | Everything in section 6                                                                                                   |
| Job Detail modal                                    | `Job`, `Company`, `JobSighting` (source and publisher), newest `Evaluation` | `Job.viewedAt`; a new `Evaluation`; an `Application` when marked as applied; `Job.dismissedAt` when marked Not interested |
| Applications (`/applications`)                      | `Application` with `Job` and `Company`                                      | Status and other edits                                                                                                    |
| Applications: Import and Export                     | The sheet's CSV                                                             | `Company`, `Job`, `JobSighting`, `Application`                                                                            |
| Upload Resume modal                                 | None                                                                        | A `Resume` with its text, search terms and embedding                                                                      |

Column mapping for the screens:

- **Job row:** title is `Job.title`; company is `Company.name`; location is
  `Job.locationRaw` and `Job.workMode`; salary is `Job.salaryRaw`; posted date
  is `Job.postedAt`; the match score is computed.
- **Applications table:** applied date is `Application.appliedAt`; status is
  `Application.status`; the link is `Job.originalPostingUrl`. "Last update" is
  assumed to mean `Application.latestWordAt`, the sheet's "Latest word" column.
- **"Resume used"** in the spec's Applications table is dropped, along with
  the resume filter. Applying happens on the employer's site, so Halibut does
  not record which resume was sent.
- **"Primary" resume** in the spec is `Resume.isDefault` in the schema.

Next.js 16 behaviour that affects these screens (from the docs bundled with the
installed version, `node_modules/next/dist/docs/`):

- **Cache Components is on** (`cacheComponents: true` in `next.config.ts`). A
  component that reads from the database on every request must sit inside a
  `<Suspense>` boundary with a fallback, or the development overlay reports a
  blocking route. Do not mark the job list or applications table with
  `"use cache"`, because they must show fresh data.
- **Intercepting routes do not survive a refresh as a modal.** According to the
  docs, opening the job's URL directly or refreshing renders the full route
  instead of the modal. So the Job Detail modal built with intercepting routes
  also needs a real `/jobs/[id]` page. It can reuse the modal's content
  component, so it is not a second design. See section 11D.
- **The repo's `AGENTS.md`** tells coding agents that this Next.js version
  differs from what they were trained on, and to read the bundled docs before
  writing code. Keep it.

## 11. Where the screens and the schema disagree

The screen spec was written after the schema was reviewed, and the two did not
fully line up. 11A and 11D are settled. 11B lists screen details to design as
each build step reaches them; none of them change the schema.

### 11A. Schema changes the screens asked for (settled)

| Screen feature                                        | Outcome                                                                                                        |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Not interested (Job Detail)                           | Added. `Job.dismissedAt` records when a job was dismissed, and dismissed jobs are left out of every resume tab |
| "Resume used" column and resume filter (Applications) | Dropped. Applying happens on the employer's site, so there is nothing to record and no schema change           |

### 11B. Schema features with no screen

Tracked as open questions 5 to 10 in [`screen-spec.md`](./screen-spec.md), to become
backlog tickets. Login is covered.

| Feature                    | In the schema as                                                | What the screens lack                                                                                  |
| -------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Radius filter              | `SearchArea`                                                    | A way to pick a home base on the Jobs page, and somewhere to add or edit areas                         |
| Hidden jobs                | `Job.passedHardFilters`, `Job.filterReasons`, `Job.dismissedAt` | A "show hidden" toggle (the only way to undo a Not interested), and the reason shown on the job        |
| Fetch status               | `IngestRun`                                                     | Covered: a "Last fetched" line beside Search more, one result per source, errors in a tooltip (sc-184) |
| Jobs without a description | `Job.description` is null                                       | A way to paste the description into the Job Detail modal                                               |
| Unread state               | `Job.viewedAt`                                                  | Styling only: unopened jobs shown bold                                                                 |
| Login                      | `User`, `Session`, `Account`                                    | Covered: the screen spec now has a `/login` page (shadcn/ui's `login-01` form) and Sign out in the nav |
| Search terms               | `Resume.searchTerms`                                            | Covered: editable chips in the Upload Resume modal, suggested by Haiku, with their JSearch cost        |

Suggested way to cover most of these: a filter bar under the resume tabs on the
Jobs page (home base, remote only, show hidden) with a "last fetched" line
beside Search more, and a small settings page for search areas.

### 11C. The screen spec's open questions

| Question                                              | Answer                                                                                                                         |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 1. One applications list, or one per resume?          | One list. An application belongs to a job, not to a resume, and no resume is recorded on it                                    |
| 2. Import: permanent or one-time?                     | One-time. Move it off the page header to a settings page or first-run step, and leave Export as the only action                |
| 3. Does a job matching two resumes show in both tabs? | Yes, as the same `Job` row, because tabs are views of one pool. Marking it applied in one tab shows it as applied in the other |
| 4. Is there a "not interested" action?                | Yes. It sets `Job.dismissedAt`, and the job disappears from every tab                                                          |

### 11D. Other decisions (all decided)

| Decision                                 | Outcome                                                                                                                                                                                                     | Notes                                                                                                                                                                                                              |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| What Search more fetches                 | Decided: every source, for every resume                                                                                                                                                                     | Larajobs and Gmail are not tied to a resume, and one pool is simpler than partial fetches                                                                                                                          |
| When the evaluation runs                 | Decided: automatically when a job is opened, after a short pause                                                                                                                                            | The pause stops flipping through jobs with the arrow keys from starting one evaluation per job. A saved evaluation is shown instead of re-running                                                                  |
| What an evaluation is tied to            | Decided: the job                                                                                                                                                                                            | One framework report (sections A to H) per job, not one per resume tab, which would triple the cost. `Evaluation.resumeId` can record which tab was open                                                           |
| Jobs with no description                 | Decided: left unranked, listed under the ranked jobs as "Needs description"                                                                                                                                 | For alert-email jobs, the app tries to find the description through JSearch by title and company. Any description can be pasted in                                                                                 |
| Descriptions for Larajobs jobs           | Decided: pasted in by hand (sc-195)                                                                                                                                                                         | Larajobs' MCP server gives none, and fetching its job pages may count as scraping (section 5)                                                                                                                      |
| Jobs with a description but no embedding | Decided: listed in their own section, "Not ranked yet", shown only when there are some                                                                                                                      | Embedding failed or hasn't run. `npm run jobs:embed` fills them in                                                                                                                                                 |
| Embeddings provider and model            | Decided: OpenAI `text-embedding-3-small` through the AI SDK (`@ai-sdk/openai`). Its vectors have 1,536 numbers, matching the schema                                                                         | Every embedding must come from this one model; switching later means re-embedding every job and resume                                                                                                             |
| Geocoding                                | Decided: Google's Geocoding API, for jobs that arrive with a city name but no coordinates (mostly alert emails)                                                                                             | Needs a billing account on the Google Cloud project, even within the 10,000 free requests a month. See section 6 for Google's limit on storing the results                                                         |
| Hard filter rules                        | Decided: salary only. A job is hidden when the top of its range, annualized, is under the active framework's `salaryFloor`                                                                                  | Older technology is flagged by the evaluation, not hidden, as the framework asks                                                                                                                                   |
| Export formats                           | Decided: CSV only in V1                                                                                                                                                                                     | A CSV can be imported into Google Sheets (File, Import). Exporting straight to Google Sheets is in the backlog for V2                                                                                              |
| Search terms per resume                  | Decided: Haiku suggests them from the resume at upload                                                                                                                                                      | They can be edited before saving                                                                                                                                                                                   |
| Gmail alerts with more than one user     | Decided: each user links their own Google account, and the tokens are stored encrypted in Better Auth's `Account` table (section 4). No new table                                                           | —                                                                                                                                                                                                                  |
| JSearch with more than one user          | Decided: one shared API key. Every user's searches count against the one plan                                                                                                                               | Watch `IngestRun` counts per user                                                                                                                                                                                  |
| "Possibly closed" threshold              | Decided: 14 days                                                                                                                                                                                            | A job no source has returned in 14 days (by `Job.lastFoundAt`) is labeled "possibly closed"                                                                                                                        |
| How the Job Detail modal is built        | Decided: intercepting routes, plus a full `/jobs/[id]` page that reuses the modal's content                                                                                                                 | Each job gets an address: the back button closes the modal, the Applications table can link to a job, and a refresh keeps you on it                                                                                |
| Scheduler                                | Decided: daily at midnight local time, off by default through `SCHEDULER_ENABLED` in `.env`. Which sources it runs is the `SCHEDULER_SOURCES` setting, set to the free sources (Larajobs and Gmail) for now | If the app is not running at midnight, that day is skipped. If Halibut is ever hosted on an always-on machine, adding `jsearch` to `SCHEDULER_SOURCES` makes the daily run fetch every source, with no code change |

## 12. Application tracking and the sheet

`Application` mirrors the "Applications 2026" tab. Only that tab of the
workbook is in scope.

| Sheet column   | Stored in                   |
| -------------- | --------------------------- |
| Position       | `Job.title`                 |
| Company        | `Company.name`              |
| Industry       | `Company.industry`          |
| Role           | `Job.roleCategory`          |
| Location       | `Job.locationRaw`           |
| Date Posted    | `Job.postedAt`              |
| Salary Range   | `Job.salaryRaw`             |
| Date Applied   | `Application.appliedAt`     |
| Connections?   | `Application.hasConnection` |
| Cover Letter   | `Application.coverLetter`   |
| Résumé upload? | `Application.resumeUpload`  |
| Résumé Form?   | `Application.resumeForm`    |
| Notes          | `Application.notes`         |
| Status         | `Application.status`        |
| Latest word    | `Application.latestWordAt`  |
| contact 1      | `Application.contactName`   |
| SHADE          | `Application.shade`         |

Statuses match the sheet's dropdown word for word: draft, sent, phone call,
interview, rejection, offer, pending. In V1 the status is changed by hand.

**Marking a job as applied** creates an `Application` and copies the posting's
description into `Application.descriptionSnapshot`. Postings disappear, and the
snapshot is what gets re-read when a recruiter calls weeks later.

**The one-time import** has to handle what is actually in the sheet's 65 rows:

- **Dates** come in two styles, `9/2/2026` and `Oct- 10- 2026`, and many are
  blank.
- **Salary** is free text: 48 annual figures, 10 hourly, 7 blank or "?".
- **Role** is "Software Development" on every row. Imported jobs are classified
  from their titles like any other job.
- **Status** is sent on 51 rows, rejection on 13 and pending on 1.
- **Four companies appear more than once,** so one company can have several
  jobs and applications.
- **There are stray empty columns** after SHADE, which the import ignores.

Each imported row becomes a `Company`, a stub `Job`, a `JobSighting` with
source `sheet_import`, and an `Application` with `importedFromSheet` set.

## 13. Repository state and local setup

Describes the repo after the pull request that adds this document (branch
`docs/design-and-schema`, based on commit `a7a008f`).

### In the repo

| Area                      | What is there                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Next.js                   | 16.4.6, App Router in `src/app/`, with feature code in `src/features/<feature>` and shared server code in `src/server`. `next.config.ts` turns on `cacheComponents` and `partialPrefetching`. Route groups: `(main)` has the global nav (Jobs at `/`, Applications at `/applications`, still a placeholder), and `(auth)` is a bare centered layout for `/login`. The root layout sets the title "Halibut" with a `%s · Halibut` template                                                                                                                                                         |
| React and TypeScript      | React 19.3.0, TypeScript 5, strict mode. The import alias `@/*` points at `src/`, and `@generated/*` points at `generated/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Styling                   | Tailwind CSS 4.3.3, loaded through the `@tailwindcss/turbopack` loader in `next.config.ts` rather than a PostCSS config. The Turbopack build cache is off (`turbopackFileSystemCacheForBuild: false`) because it sometimes served stale CSS from that loader                                                                                                                                                                                                                                                                                                                                      |
| UI components             | shadcn/ui on Base UI (style `base-nova`), set up in `components.json`. Components live in `src/components/ui/`, kept as the CLI writes them and ignored by Prettier. The app shell (`Nav`, `NavLinks`, `PageHeader`) is in `src/components/layout/`, and the logo is the single file `public/logo.png` (black on transparent; `dark:invert` makes it white in dark mode). User-facing text is in `src/lib/messages.ts`. `cn()` in `src/lib/utils.ts` re-exports shadcn's `cn` package. The theme tokens are in `src/app/globals.css`, and dark mode follows the OS through `prefers-color-scheme` |
| Linting                   | ESLint 9 with `eslint-config-next`, plus `@stylistic/eslint-plugin`'s `padding-line-between-statements`: blank lines after declarations, around braced blocks, after any `if` and before `return`. `npx eslint --fix` adds them                                                                                                                                                                                                                                                                                                                                                                   |
| Prisma                    | `prisma`, `@prisma/client` and `@prisma/adapter-pg` at 7.10.1, plus `pg` 8.23 and `dotenv`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Prisma client             | `src/server/db/prisma.ts` creates one client with the `PrismaPg` adapter and reuses it across hot reloads. It imports `server-only`, so client code can't import it. This is the client every server file should import                                                                                                                                                                                                                                                                                                                                                                           |
| Prisma config             | `prisma.config.ts` reads `DATABASE_URL`, sets the migrations folder, and runs `prisma/seed.ts` with `tsx` for `prisma db seed`                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Schema                    | `prisma/schema.prisma` has the eleven Halibut models and Better Auth's four. The client is generated to `generated/prisma` at the repo root, which is ignored by git, and imported as `@generated/prisma/client`                                                                                                                                                                                                                                                                                                                                                                                  |
| Auth                      | `better-auth` 1.7.25 (pinned exactly, with `@better-auth/core`), configured in `src/server/auth.ts` (section 4) and served at `/api/auth/*`. Accounts come from `npm run user:create` (`scripts/user-create.ts` → `AccountService`). Failed sign-ins are throttled with `rate-limiter-flexible` 11.4.1 (pinned exactly; in-memory store)                                                                                                                                                                                                                                                          |
| Job sources               | `@modelcontextprotocol/sdk` reads Larajobs' MCP server (section 6). Its OAuth tokens live in `SourceConnection`, encrypted with Better Auth's secret                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Models                    | `src/server/llm/` makes every model call through the Vercel AI SDK 7 (`ai`, `@ai-sdk/anthropic`, `@ai-sdk/openai`): `models.ts`, `embed.ts`, `structured.ts` and `errors.ts`. ESLint blocks `@ai-sdk/*` imports elsewhere                                                                                                                                                                                                                                                                                                                                                                         |
| Resume text               | `unpdf` reads PDF resumes and `mammoth` reads DOCX, in `src/features/resumes/server/extract-text.ts`. Only the text is stored, never the file                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Validation and evaluation | `src/lib/enums.ts` and `src/features/evaluation/schemas.ts`, using `zod`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Config                    | `src/server/config.ts` holds tunable values read from env vars with defaults: the password length limits, the sign-in throttle limits, hours per year for hourly pay, the stale-run limit, the Larajobs and JSearch settings (`LARAJOBS_*`, `JSEARCH_*`), the resume and ranking limits (`RESUME_*`, `SEARCH_TERMS_*`, `JOBS_RANK_LIMIT`), and the model IDs and limits (`LLM_*`, `EMBEDDING_*`, `CLASSIFY_*`)                                                                                                                                                                                    |
| Seed                      | `prisma/seed.ts` reads `.env` and calls `runSeed()` in `prisma/seeder.ts`: two search areas and the first framework version, for the account in `SEED_USER_EMAIL`                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Integration tests         | `npm run test:integration` runs `tests/integration/*.integration.test.ts` with `vitest.integration.config.mts` against `halibut_test` (`DATABASE_URL_TEST`). The global setup refuses any database not named `*_test` and runs `prisma migrate deploy`; `truncateAll()` empties the tables before each test. CI runs them in an `integration` job with a pgvector service                                                                                                                                                                                                                         |
| Framework                 | `prompts/job-evaluation-framework.example.md` is committed. Your own `prompts/job-evaluation-framework.md` is ignored by git                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Migrations                | `prisma/migrations/*_init/migration.sql` creates the `vector` extension, then every table. `npm run db:up`, `db:migrate`, `db:seed`, `db:reset` and `db:studio` wrap Docker Compose and the Prisma CLI                                                                                                                                                                                                                                                                                                                                                                                            |
| Local database            | `docker-compose.yml` (Postgres 16 with pgvector) and `.env.example`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Docs                      | This document, the schema diagram and its source (`halibut-schema.html`), `docs/open-questions.md` and `docs/screen-spec.md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Agent instructions        | `AGENTS.md` (Next.js) and Prisma's agent skills in `.agents/`, `.claude/` and `.windsurf/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

### Not in the repo yet

| Item                                                                                                    | Needed for                         |
| ------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `concurrently` and a scheduler library                                                                  | Running the worker next to the app |
| A Gmail API client                                                                                      | Gmail alerts                       |
| A Google Cloud project with the Gmail and Geocoding APIs turned on, and a billing account for Geocoding | Gmail alerts and distances         |

### The repo is public

- **Never commit:** `.env`, the applications CSV, resume files, and your
  real framework. `.gitignore` covers `.env` and
  `prompts/job-evaluation-framework.md`; `.env.example` is allowed through.
- **Handled by design:** your framework text and salary thresholds live in the
  database and in the ignored file. The repo only has the example, and the code
  reads the thresholds from the database.
- **Still visible:** section 12 of this document summarizes your application
  history from the sheet (row counts and statuses, no company names).

### Setup steps

```bash
# 1. Packages
npm install

# 2. Database, then .env (copy .env.example and fill it in)
npm run db:up

# 3. Your framework: copy it to prompts/job-evaluation-framework.md

# 4. Apply the migrations and generate the client
npm run db:migrate

# 5. Create your account (prompts for the password; see section 4), then set
#    SEED_USER_EMAIL in .env to that email.
npm run user:create -- --email you@example.com --name "Your Name"

# 6. Seed your search areas and first framework version
npm run db:seed
```

`npm run db:reset` drops every table and re-applies the migrations. It wipes
all local data, including the account, and doesn't seed.

`.env` needs `DATABASE_URL` (with `docker-compose.yml` it is
`postgresql://halibut:halibut@localhost:5432/halibut`), `BETTER_AUTH_SECRET`
(generate one with `npx auth@latest secret`), `BETTER_AUTH_URL`
(`http://localhost:3000`) and `SEED_USER_EMAIL`. The integration tests also
need `DATABASE_URL_TEST`
(`postgresql://halibut:halibut@localhost:5432/halibut_test`). `.env.example`
lists them and the API keys.

`npx tsc --noEmit` needs Next.js's route types first. `next dev` and
`next build` create them; outside those, run `npx next typegen`.

## 14. What has been checked

| Check                                                                                                                                                                                                     | Result                                                                                                                                                                                                                                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The repo at commit `a7a008f`: installed packages, config files and folder layout                                                                                                                          | Read; section 13 describes it                                                                                                                                                                                                                                                                                          |
| This branch in the repo: `prisma validate` and `prisma generate`, `tsc --noEmit` on the whole project (after `next typegen`), and ESLint on the new files                                                 | Pass                                                                                                                                                                                                                                                                                                                   |
| `prisma validate` and `prisma generate` on Prisma 7.10.1, with the repo's generator settings                                                                                                              | Pass                                                                                                                                                                                                                                                                                                                   |
| `enums.ts`, `schemas.ts` (evaluation) and `seed.ts` compile under TypeScript strict mode                                                                                                                  | Pass                                                                                                                                                                                                                                                                                                                   |
| Seed script against Postgres 16, through `prisma db seed`                                                                                                                                                 | Three search areas, no duplicates on re-runs. The framework is read from the example file, then from the private file once it exists; a new version is saved only when the file changes. Refuses to run when the account in `SEED_USER_EMAIL` does not exist                                                           |
| `tests/integration/seed.integration.test.ts`, locally and in CI                                                                                                                                           | The same four behaviors, now automated: first run, re-run, changed framework file, missing account                                                                                                                                                                                                                     |
| Better Auth 1.7.25 against Postgres 16                                                                                                                                                                    | Sign-up is refused while turned off; an account created through the internal adapter can sign in; a wrong password is rejected                                                                                                                                                                                         |
| `tests/integration/auth.integration.test.ts` (the app's Better Auth config)                                                                                                                               | Sign-up is refused through `/api/auth/sign-up/email` and from server code; `getSession` returns null without a cookie; a user created through the internal adapter gets a uuid ID from Postgres                                                                                                                        |
| `next build`, then `curl` against `next dev`                                                                                                                                                              | The build lists `/api/auth/[...all]`. `POST /api/auth/sign-up/email` returns 400 `EMAIL_PASSWORD_SIGN_UP_DISABLED`; `GET /api/auth/get-session` returns 200 `null`                                                                                                                                                     |
| Two users in the same database                                                                                                                                                                            | Both can hold the same company, fingerprint, sighting and search area label; each sees only their own jobs; deleting one user removes all of their data and leaves the other's untouched                                                                                                                               |
| Generated client against Postgres 16 with pgvector 0.6.0: UUIDv7 IDs, text arrays, JSON, date columns, unique fingerprint, unique source plus external ID, cascade delete, the default-resume transaction | Pass                                                                                                                                                                                                                                                                                                                   |
| The two SQL queries in sections 7 and 9                                                                                                                                                                   | Pass, with expected rows and distances                                                                                                                                                                                                                                                                                 |
| `docker-compose.yml` started (`npm run db:up`)                                                                                                                                                            | Healthy; pgvector 0.8.7                                                                                                                                                                                                                                                                                                |
| The init migration, through `npm run db:reset` on an empty database                                                                                                                                       | Applies with no errors. uuid IDs, `vector(1536)` on `Job.embedding` and `Resume.embedding`, the per-user unique indexes, and `ON DELETE CASCADE` on every `userId`. Deleting a user with a company, job, framework, evaluation and application removes all of them. `prisma migrate diff --exit-code` reports no drift |
| `npm run user:create` on `halibut_test`, password piped on stdin                                                                                                                                          | A valid password creates the user and a `credential` account, and `npm run db:seed` then seeds it. A taken email (any case), a short, weak or breached password, a bad email and missing flags each print their error and exit 1. With Postgres stopped it prints the database error and the `npm run db:up` hint      |
| `/login` submitted without JavaScript (from `127.0.0.1`, where the dev server blocks the scripts), fake credentials                                                                                       | A POST, nothing in the URL; the page comes back with "Email or password is incorrect."                                                                                                                                                                                                                                 |
| Signing in and out at `localhost:3000` with an account from `npm run user:create`, by hand                                                                                                                | Signing in lands on Jobs; Sign out lands on `/login`                                                                                                                                                                                                                                                                   |
| Sign-in throttle, by replaying the no-JavaScript form submit against `npm run dev` with a made-up email                                                                                                   | Attempts 1–5: "Email or password is incorrect."; the 6th: "Too many sign-in attempts. Try again later." With a different fake `x-forwarded-for` on each request, the email+IP limit is bypassed, and the per-email limit blocks the 20th failure for about 15 minutes                                                  |
| 20 wrong sign-ins sent at once (no-JavaScript submit, one fake IP, a made-up email)                                                                                                                       | Exactly 5 got "Email or password is incorrect."; the other 15 got "Too many sign-in attempts. Try again later."                                                                                                                                                                                                        |
| A wrong password submitted without JavaScript                                                                                                                                                             | The page comes back with the email filled in and the password empty                                                                                                                                                                                                                                                    |

**Not checked:**

- **Claude and OpenAI:** the automated tests use fake models and never call
  either one.
- **Gmail and geocoding:** no code calls them yet.

## 15. Risks and known limits

| Risk                                                  | Effect                                                                                | Handling                                                                                                                                                                            |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Alert emails have no description                      | Many jobs from the main boards start as stubs that cannot be ranked or evaluated      | Look the job up in JSearch by title and company; allow pasting the description. This is the least proven part of the design, so build the email reader after the JSearch path works |
| Fingerprint misses                                    | "Sr. Software Engineer" and "Senior Software Engineer" at one company become two jobs | Normalize common abbreviations; near-identical embeddings could flag likely duplicates later                                                                                        |
| Two companies with the same name                      | Merged into one `Company` row                                                         | Accepted for V1; see `open-questions.md`                                                                                                                                            |
| JSearch coverage                                      | Only what Google for Jobs indexed                                                     | Track which sources find new jobs through `IngestRun` counts                                                                                                                        |
| Similarity is not suitability                         | A poor job can rank high                                                              | The framework evaluation is the judge                                                                                                                                               |
| Gmail access                                          | Read-only permission covers the whole mailbox                                         | Read only the alert label, in code                                                                                                                                                  |
| Google's seven-day token limit                        | In Testing status, Gmail stops working a week after each user connects                | A "Reconnect Gmail" prompt; or publish the Google project, after checking what verification it needs                                                                                |
| A query without a `userId` filter                     | One user sees another's data                                                          | `getDb()`'s scoped client adds `userId` to every query; a lint rule bans the plain client; two-user integration tests                                                               |
| Better Auth's internal adapter                        | The account-creation command uses an internal API that can change between versions    | Re-test account creation after upgrading Better Auth                                                                                                                                |
| LLM cost                                              | One Opus call per job evaluated; Haiku and embedding calls on each fetch              | Save every evaluation; evaluate on open, not in bulk. Haiku calls are capped per click. With no credit left, jobs are still saved, without a role or an embedding                   |
| Prisma 7 and vectors                                  | Embedding reads and writes are raw SQL                                                | Keep them in one small module                                                                                                                                                       |
| Nothing fetches on startup or while the app is closed | The list can be stale when the app is opened                                          | Show when the last fetch ran, next to Search more                                                                                                                                   |
| Resume tabs                                           | Three similar resumes will rank many of the same jobs near the top                    | Expected; they differ most on Python-heavy or Next.js-heavy postings                                                                                                                |

## 16. Build order

Each step leaves a working app. The numbers match the sections of the Shortcut
epic [Halibut - MVP](https://app.shortcut.com/personal-projects-15/epic/161).
Each story there is one branch and one pull request, leaves a demoable app, and
lists its review stops (P1, P2, …) as its checklist. `docs/ROADMAP.md` mirrors
it.

0. **Design.** This document, the schema, the seed and the libraries.
1. **Repo setup.** Before any feature work: the Claude GitHub app and its
   automated PR review, the move to a feature-based `src/` layout, the working
   rules in `AGENTS.md`, CI, Prettier with a pre-commit hook, and Vitest.
2. **Skeleton.** The first migration (with pgvector), the integration test
   harness, shadcn/ui, and the global layout and nav.
3. **Users and login.** Better Auth, the account-creation command, the login
   page, `proxy.ts`, `verifySession()`, and the data-access helpers that filter
   by user. Early, because every later step needs the signed-in user's ID. This
   comes before any ingestion, because every row needs a `userId` and the seed
   needs an existing account.
4. **Ingestion core and Larajobs.** Normalizers, fingerprints, the salary
   parser, title rules, the ingestion service with `IngestRun` logging and
   sightings, linking Larajobs and its MCP source, a plain job list and the
   Search more button.
5. **JSearch.** The JSearch source and the "last fetched" status.
6. **Resumes and ranking.** The AI SDK layer, the vector module, job
   embeddings, text extraction, the upload modal, tabs and the ranked list.
7. **Job Detail and evaluation.** The page and modal with previous and next,
   `viewedAt`, the framework evaluation, Not interested, and pasting a
   description.
8. **Applications.** Mark as applied, the applications table, the CSV export
   and the sheet import.
9. **Gmail alerts.** Linking Google per user with encrypted tokens, the
   label reader, `ProcessedEmail`, and filling in stub jobs.
10. **Filters and scheduling.** Geocoding, search areas and radius, hard
    filters, the "show hidden" toggle, and the worker with the scheduler.

## 17. Backlog

Later versions and accepted limitations are in
[`open-questions.md`](./open-questions.md): the Python scraping service,
company career boards, fuzzy duplicate detection, multi-office jobs, rejection
detection from email, and the Prisma 8 upgrade.
