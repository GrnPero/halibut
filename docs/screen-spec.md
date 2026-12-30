# Halibut — Screen Spec (loose, from iPad sketch, Nov 16)

Next.js App Router web app, single user for now (the database already supports more users), desktop-first. Tailwind + shadcn/ui.
These are loose screen ideas, not final designs. See **Open questions** and **Design notes** at the bottom.

---

## Global layout

Shared layout in `src/app/(main)/layout.tsx`, used by every page except `/login`, which gets the bare centered `src/app/(auth)/layout.tsx`. The nav and page header live in `src/components/layout/`:

```
┌──────────────────────────────────────────────────────────────┐
│ [🐟 logo] Halibut  Jobs  Applications  Account   [+ Resume] │  ← Nav (same on every page)
├──────────────────────────────────────────────────────────────┤
│ Page title                               [page actions]      │  ← Page header (changes per page)
├──────────────────────────────────────────────────────────────┤
│ Page content                                                 │
└──────────────────────────────────────────────────────────────┘
```

### Nav (global, identical everywhere)

- **Left: logo slot + "Halibut" wordmark.**
  - The hand-drawn Halibut logo (the girlfriend's art), 32px tall, in `public/logo.png` (cropped to the drawing, about 2:1 wide): black on transparent, inverted to white when the OS theme is dark (`dark:invert`).
  - Replacing `public/logo.png` swaps it everywhere. A replacement must also be dark on transparent for the inversion to work, and if its shape differs, update `LOGO_WIDTH` in `src/components/layout/nav.tsx`.
- **Center/left: nav links:** Jobs (`/`), Applications (`/applications`), Account (`/account`). Highlight the active link; Jobs stays highlighted on `/jobs/[id]`.
- **Right: Upload Resume** (opens the modal) and **Sign out**, which ends the session and goes to `/login`.
- No per-page buttons in the nav.

### Page header (per page)

- Page title on the left, that page's action buttons on the right.
- This is where "Search more" (Home) and Import/Export (Applications) go.

---

## 1. Home / Jobs — `/`

Main job feed, one feed per resume.

**Page header**

- Title: Jobs
- Action: **Search more** (fetches new jobs from every source, for every resume)
- Beside it, after a click: how many jobs were new and already found, a link to the Account page if Larajobs isn't linked, or a short error.

**Resume tabs** (Home only, not in the nav)

- One tab per resume. **Primary first, then the rest alphabetically.** Each tab has its own URL (`/?resume=<id>`); without one, or with an unknown ID, the primary opens.
- Last tab: **"+ Add resume"** (opens the same Upload Resume modal).

**Body**

- Before the first upload: a prompt to upload a resume, above the jobs newest first.
- Full-width list of job rows ranked by match to the active resume, up to `JOBS_RANK_LIMIT` (500); a line at the end says so when the list is cut. Row shows title, company, location/remote, salary if known, match score, posted date.
- Below it, two collapsible sections for the jobs that can't be ranked, newest first and without a score. Both start closed, are the same in every tab, and are left out when empty:
  - **Needs description (N):** jobs without a description. Every Larajobs job starts here.
  - **Not ranked yet (N):** jobs with a description but no embedding, for example because OpenAI couldn't be reached. `npm run jobs:embed` ranks them.
- When nothing is ranked but the sections have jobs, a line says so.
- Clicking a row opens the **Job Detail modal** (screen 4).

---

## 2. Applications — `/applications`

Application tracking, modeled on the "Applications 2026" Google Sheets tab.

**Page header**

- Title: Applications
- Actions: **Export** (CSV, Google Sheets) and **Import** (CSV, Google Sheets)

**Body**

- Table: company, job title, status, applied date, last update, link.
- Sortable; filter by status.

---

## 3. Upload Resume — modal

- Opened from the nav button or the "+ Add resume" tab.
- File picker (PDF/DOCX, 5 MB by default), resume name (its tab's label, unique), **Set as primary** checkbox. The first resume is always the primary.
- **Search terms:** picking a file suggests 3 to 8, as chips that can be edited, removed or added to. Under them, the most JSearch credits they spend per Search more. If the suggestion fails, the resume can still be saved.
- If anything fails, nothing is saved: the modal stays open with the file and name, and shows a plain error.
- On save: the resume is parsed and embedded, and a new tab appears on Home.

---

## 4. Job Detail — modal

Quick in-and-out view of one job. Opens over the Home list.

**Contents**

- Job info: title, company, location/remote, salary, source, posted date, link to the original posting
- **AI evaluation against the job framework**: verdict + reasoning
- Actions: **Mark as applied** (creates an Application), **Dismiss / Not interested**

**Interaction**

- **Prev / Next arrows** to move through the list without closing the modal
- Keyboard: `←` / `→` (or `j` / `k`) for prev/next, `Esc` to close
- Closing returns to the same scroll position in the list
- Built with Next.js **intercepting routes** (`@modal` slot + `(.)jobs/[id]`), so each job has its own URL. Clicking a job always opens the modal. Refreshing, or opening a job's link directly, shows the same content as a plain page, because Next.js needs a real `/jobs/[id]` page for that. It reuses the modal's content, so there's nothing extra to design.

---

## 5. Login — `/login`

- Email and password. No sign-up link: accounts are created from the command line.
- shadcn/ui's `login-01` block, without its sign-up, forgot-password and social-login parts. Better Auth has no official UI; the third-party Better Auth UI package was turned down because it's built on Radix, and this project uses base-ui.
- Wrong email or password: "Email or password is incorrect." (the same for both, so it never reveals which emails have accounts). Too many failed attempts: "Too many sign-in attempts. Try again later." (no wait time, so an attacker doesn't learn when to resume) Any other failure: "Couldn't sign in. Try again."
- After signing in, go to the `?next=` path if it's on this site, otherwise Jobs.

---

## 6. Account — `/account`

Links the job sources that need the user's own login.

**Page header**

- Title: Account

**Body**

- **Larajobs card:** whether Larajobs is linked, and a **Link Larajobs** button (**Link again** once linked). The button opens Larajobs' sign-in; Larajobs sends the user back here.
- After that round trip, a line says how it went: "Larajobs is linked.", "Linking Larajobs was cancelled.", an expired or foreign attempt, or a generic failure.
- When Search more runs without a working link, the Jobs page shows "Link Larajobs on the Account page", linking here.

---

## Open questions

1. **Applications: one master list or one list per resume?**
   - Decided: one master list, with no resume column. Applying happens on the employer's site, so Halibut doesn't know which resume was sent. Per-resume lists would also make it easy to lose track of whether you've already applied somewhere.
2. **Import button: permanent or one-time?**
   - Decided: one-time. Move it to a settings page or a first-run step, leaving Export as the only page action.
3. **Duplicate jobs across resume tabs:** if the same job matches two resumes, does it show in both tabs? Should applying from one tab mark it as applied in the other?
   - Decided: yes to both. Tabs are views of one pool of jobs, so it's the same job in both tabs, and applying shows in both.
4. **Dismissing jobs:** is there a "not interested" action so passed jobs stop showing up?
   - Decided: yes. Not interested hides the job from every tab.

### Still open (likely backlog tickets)

These have data behind them in the schema but no screen yet. None of them change the schema.

5. **Show hidden jobs:** a toggle on Jobs that shows jobs hidden by the hard filters or by Not interested, with the reason on each. It's the only way to undo a Not interested.
6. **Home-base picker:** where on Jobs to pick Pomona, CA or Anaheim, CA and the radius, and where to add or edit home bases.
7. **Last fetched:** a line near Search more showing when each source last ran and whether it failed.
8. **Paste a job description:** a way to add the description in the Job Detail modal for jobs that arrive without one (Larajobs and alert emails). Planned in sc-195.
9. **Search terms on resume upload:** done. The Upload Resume modal suggests them, editable before saving.
10. **Reconnect Gmail:** a prompt when Gmail access expires (about weekly while the Google project is in Testing status).

---

## Design notes (pushback on the original sketch)

- **Hamburger dropdown → visible nav links.** On a desktop app with only two pages, a hamburger menu hides both main destinations behind an extra click. Hamburgers are a mobile pattern.
- **Page actions don't go in the nav.** If the nav's buttons change per page (Search more vs Import/Export), it stops being a stable landmark. Keep the nav identical everywhere and give each page its own header bar.
- **The AI evaluation needs a home.** It's the main reason for Halibut over a plain job board, and the original sketch had no place for it. It now lives in the Job Detail modal.
- **Modals for triage need prev/next.** Without them, reviewing 30 jobs means 30 open/close cycles. With arrow keys, the modal works almost as fast as a side panel.
- **Tabs scale to about 4–5 resumes.** Beyond that, switch to a dropdown selector. With three resume versions, tabs are fine.
