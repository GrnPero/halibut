// Halibut: user-facing text, like Laravel's lang files.

/** Every user-facing string in the app, grouped by where it appears. */
export const messages = {
  app: {
    name: "Halibut",
    description:
      "A personal job search: one ranked pool of postings, evaluated and tracked.",
    // Next.js fills %s with the page's own title.
    titleTemplate: "%s · Halibut",
  },
  nav: {
    jobs: "Jobs",
    applications: "Applications",
    account: "Account",
    uploadResume: "Upload Resume",
    signOut: "Sign out",
  },
  pages: {
    jobs: { title: "Jobs" },
    applications: { title: "Applications" },
    account: { title: "Account" },
    login: { title: "Sign in" },
  },
  larajobs: {
    // Stored as the publisher of jobs posted on Larajobs itself.
    publisher: "LaraJobs",
    heading: "Larajobs",
    description:
      "Halibut reads Larajobs listings through its MCP server, signed in as you.",
    linked: "Linked.",
    notLinked: "Not linked.",
    // Stored on a failed IngestRun when Search more runs without a working link.
    notLinkedError: "Larajobs isn't linked. Link it on the Account page.",
    link: "Link Larajobs",
    relink: "Link again",
    linking: "Opening Larajobs…",
    // The authorize URL couldn't be built (Larajobs down, registration refused).
    startFailed: "Couldn't reach Larajobs. Try again.",
    // Shown on the Account page after the callback, keyed by LarajobsLinkResult.
    results: {
      linked: "Larajobs is linked.",
      denied: "Linking Larajobs was cancelled.",
      state_mismatch:
        "That link attempt expired or didn't start here. Try again.",
      failed: "Couldn't finish linking Larajobs. Try again.",
    },
  },
  jsearch: {
    // Stored on failed IngestRuns and shown to users, so no setup details.
    // JSEARCH_API_KEY isn't set.
    missingKey: "JSearch isn't set up yet.",
    // HTTP 429: the plan's requests are used up or it's being rate limited.
    quotaReached: "JSearch's searches are used up for now. Try again later.",
    // Any other error status; the status itself goes to the server log.
    requestFailed: "JSearch couldn't be reached. Try again later.",
    // Server log line for a failed request.
    requestFailedLog: (status: number) => `JSearch returned HTTP ${status}.`,
    // Server log line for a 200 whose body isn't a search response.
    unexpectedBodyLog: "JSearch returned a response Halibut couldn't read.",
  },
  login: {
    heading: "Sign in to Halibut",
    description: "Enter your email and password.",
    emailLabel: "Email",
    passwordLabel: "Password",
    submit: "Sign in",
    submitting: "Signing in…",
    errors: {
      // Same text for an unknown email and a wrong password, so it never
      // reveals which emails have accounts.
      INVALID_CREDENTIALS: "Email or password is incorrect.",
      // No wait time: an exact countdown tells an attacker when to resume.
      TOO_MANY_ATTEMPTS: "Too many sign-in attempts. Try again later.",
      // The password was never checked (refused origin, server down).
      SIGN_IN_FAILED: "Couldn't sign in. Try again.",
    },
  },
  jobs: {
    // Dates are shown in this locale.
    locale: "en-US",
    empty: "No jobs yet. Click Search more to fetch some.",
    loading: "Loading jobs…",
    match: (percent: number) => `${percent}% match`,
    matchHint:
      "How similar the posting is to this resume. It orders the list; it isn't a grade.",
    noneRanked: "No ranked jobs yet. Click Search more to fetch some.",
    // Instead of noneRanked when the sections below hold jobs.
    onlyUnranked: "None of your jobs can be ranked yet. They're listed below.",
    // Section headings, keyed by UnrankedJobLists.
    unranked: {
      needsDescription: (count: number) => `Needs description (${count})`,
      notRankedYet: (count: number) => `Not ranked yet (${count})`,
    },
    // Shown when JOBS_RANK_LIMIT cuts the list.
    topOnly: (limit: number) => `Showing only the top ${limit} matches.`,
    // Keyed by WorkMode; "unknown" shows nothing.
    workModes: { remote: "Remote", hybrid: "Hybrid", onsite: "On-site" },
    posted: (date: string) => `Posted ${date}`,
  },
  resumes: {
    tabs: { label: "Resumes", add: "Add resume" },
    // On the Jobs page until the first upload.
    prompt: "Upload a resume to rank these jobs by how well they match it.",
    upload: {
      title: "Upload a resume",
      description: "Jobs are ranked by how well they match it.",
      fileLabel: "File (PDF or DOCX)",
      nameLabel: "Name",
      nameHint: "The label on its tab.",
      primaryLabel: "Set as primary",
      primaryHint: "Its tab comes first. Your first resume is always primary.",
      submit: "Save",
      submitting: "Saving…",
    },
    searchTerms: {
      label: "Search terms",
      suggesting: "Reading the resume for search terms…",
      termLabel: "Search term",
      addLabel: "Add a term",
      remove: (term: string) => `Remove ${term}`,
      empty: "No terms yet. Add some, or save without them.",
      // "Up to": a term two resumes share is searched once.
      cost: (terms: number, credits: number) =>
        `${terms} ${terms === 1 ? "term" : "terms"}: up to ${credits} JSearch ${credits === 1 ? "credit" : "credits"} per Search more.`,
    },
    // Keyed by ResumeErrorCode.
    errors: {
      FILE_REQUIRED: "Choose a file.",
      TOO_LARGE: (maxMb: number) => `That file is over ${maxMb} MB.`,
      UNSUPPORTED_TYPE: "Choose a PDF or DOCX file.",
      UNREADABLE:
        "Couldn't read that file. It may be damaged or password-protected.",
      NO_TEXT:
        "That file has no text in it. If it's a scan, upload the original.",
      NAME_REQUIRED: "Enter a name.",
      NAME_TOO_LONG: "That name is too long.",
      NAME_TAKEN: "You already have a resume with that name.",
      EMBEDDING_FAILED:
        "Couldn't process the resume, so it wasn't saved. Try again later.",
      SAVE_FAILED: "Couldn't save the resume. Try again.",
    },
    // Server log line; only the error's name follows it.
    saveFailedLog: "Couldn't save a resume:",
  },
  time: {
    // relativeTime() under a minute.
    justNow: "just now",
  },
  ingestion: {
    // Stored on a failed IngestRun when the source threw something that isn't an Error.
    unknownError: "The source failed with an unknown error.",
    // Display names, keyed by SourceKind; the status line lists sources in this order.
    sources: {
      larajobs: "Larajobs",
      jsearch: "JSearch",
      email_alert: "Gmail alerts",
      manual: "Added by hand",
      sheet_import: "Sheet import",
    },
    // The line beside Search more: "Last fetched 2h ago · Larajobs ✓ 3 new · JSearch ✗ failed".
    lastFetched: {
      never: "Never fetched",
      when: (ago: string) => `Last fetched ${ago}`,
      separator: " · ",
      succeeded: (inserted: number) => `✓ ${inserted} new`,
      failed: "✗ failed",
      notLinked: "not linked",
    },
    searchMore: {
      button: "Search more",
      searching: "Searching…",
      summary: (inserted: number, duplicates: number) =>
        `${inserted} new, ${duplicates} already found.`,
      notLinked: "Link Larajobs on the Account page",
      failed: "Couldn't search every source. Try again.",
      alreadyRunning: "A search is already running.",
    },
  },
  // Model calls (src/server/llm/). Server log and developer errors only.
  llm: {
    missingKey: (name: string) => `${name} isn't set in .env.`,
    wrongDimensions: (expected: number, actual: number) =>
      `The embedding model returned ${actual} numbers; the database stores ${expected}.`,
    wrongCount: (expected: number, actual: number) =>
      `The embedding model returned ${actual} vectors for ${expected} inputs.`,
    embeddingFailedLog:
      "Couldn't embed job descriptions; npm run jobs:embed retries them.",
    resumeEmbeddingFailedLog: "Couldn't embed a resume.",
    suggestTermsFailedLog: "Couldn't suggest search terms for a resume.",
    classifyFailedLog:
      "Couldn't classify a job title; npm run jobs:classify retries it.",
  },
  // npm run jobs:classify.
  jobsClassify: {
    usage:
      "Usage: npm run jobs:classify -- --email you@example.com (or --all for every account)",
    noAccount: "No matching account.",
    result: (email: string, classified: number, remaining: number) =>
      `${email}: ${classified} jobs classified, ${remaining} still unknown.`,
    stopped: "Stopped after a failure. Fix it and run the command again.",
    unexpected: "Unexpected error:",
  },
  // npm run jobs:embed.
  jobsEmbed: {
    usage:
      "Usage: npm run jobs:embed -- --email you@example.com (or --all for every account)",
    noAccount: "No matching account.",
    result: (email: string, embedded: number) =>
      `${email}: ${embedded} jobs embedded.`,
    stopped: "Stopped after a failure. Fix it and run the command again.",
    unexpected: "Unexpected error:",
  },
  // npm run user:create. Too short, too long, invalid email and email taken
  // reuse Better Auth's own texts (BASE_ERROR_CODES).
  account: {
    usage:
      'Usage: npm run user:create -- --email you@example.com --name "Your Name"',
    passwordPrompt: "Password: ",
    confirmPrompt: "Confirm password: ",
    passwordsDiffer: "The passwords don't match.",
    created: (email: string) => `Created the account for ${email}.`,
    databaseHint: "Is Postgres running? Start it with: npm run db:up",
    unexpected: "Unexpected error:",
    // Not in Better Auth: it has no composition rules.
    passwordRules: {
      lowercase: "at least one lowercase letter",
      uppercase: "at least one uppercase letter",
      digit: "at least one digit",
      symbol: "at least one symbol (anything that isn't a letter or digit)",
    },
    errors: {
      NAME_REQUIRED: "Enter a name.",
      PASSWORD_TOO_WEAK: "The password needs:",
      PASSWORD_COMPROMISED:
        "That password appears in a known data breach. Choose another.",
      BREACH_CHECK_FAILED:
        "Couldn't check the password against known breaches, so no account was created. Try again.",
      DATABASE_ERROR: "Couldn't save the account.",
    },
  },
} as const;
