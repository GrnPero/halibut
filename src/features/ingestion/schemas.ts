// Halibut: the shape every source turns its listings into before ingestion.

import { z } from "zod";

import { EmploymentType, WorkMode } from "@/lib/enums";

/** One listing as a source reports it, before matching, dedupe and salary parsing. */
export const NormalizedListing = z.object({
  title: z.string().trim().min(1),
  company: z.string().trim().min(1),
  locationRaw: z.string().trim().min(1).nullable(),
  workMode: WorkMode,
  employmentType: EmploymentType,
  salaryRaw: z.string().trim().min(1).nullable(),
  postedAt: z.date().nullable(),
  url: z.url().nullable(),
  description: z.string().nullable(),
  // Coordinates when the source gives them; otherwise geocoded later.
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
  // The source's own ID for the listing; with the source, it identifies a sighting.
  externalId: z.string().trim().min(1),
  // The board the listing came from, e.g. "LinkedIn", as the source reports it.
  publisher: z.string().trim().min(1).nullable(),
});

/** A listing that passed `NormalizedListing`. */
export type NormalizedListing = z.infer<typeof NormalizedListing>;

/** How a Larajobs link attempt ended; the callback passes it to the Account page. */
export const LarajobsLinkResult = z.enum([
  "linked",
  "denied", // the user cancelled on Larajobs, or it returned an error
  "state_mismatch", // the callback's state wasn't the one this user started
  "failed", // the token exchange or anything after it failed
]);

/** A value of `LarajobsLinkResult`. */
export type LarajobsLinkResult = z.infer<typeof LarajobsLinkResult>;

/** One location on a Larajobs job: an office, or a country remote applicants may be in. */
const LarajobsLocation = z.object({
  label: z.string(),
  country: z.string().nullable(),
  kind: z.string(), // "workplace" or "remote_eligibility"
});

/** A Larajobs salary; amounts are decimal strings. */
const LarajobsSalary = z.object({
  min: z.string().nullable(),
  max: z.string().nullable(),
  currency: z.string().nullable(),
  period: z.string().nullable(),
});

/**
 * One job from Larajobs' search_jobs tool, with only the fields Halibut uses.
 * Unknown enum values are kept as strings so a new one doesn't drop the job.
 */
export const LarajobsJob = z.object({
  // Larajobs' stable public ID.
  id: z.string().trim().min(1),
  title: z.string().trim().min(1),
  company: z.string().trim().min(1),
  // "direct": posted on Larajobs itself; "imported": copied from another board.
  origin: z.enum(["direct", "imported"]),
  // The other board's domain; null on direct posts.
  source: z.string().nullable(),
  posted_on: z.iso.date().nullable(),
  application_url: z.url().nullable(),
  details_url: z.url().nullable(),
  workplace: z.array(z.string()).default([]),
  employment: z.array(z.string()).default([]),
  skills: z.array(z.string()).default([]),
  locations: z.array(LarajobsLocation).default([]),
  remote_worldwide: z.boolean().default(false),
  salary: LarajobsSalary.nullable().default(null),
});

/** A job that passed `LarajobsJob`. */
export type LarajobsJob = z.infer<typeof LarajobsJob>;

/** One search_jobs page; each job is parsed on its own so a bad one is skipped. */
export const LarajobsSearchPage = z.object({
  jobs: z.array(z.unknown()),
  next_cursor: z.string().min(1).nullable().optional(),
});

/** An optional JSearch field; a wrong type reads as missing instead of dropping the job. */
const optional = <T extends z.ZodType>(schema: T) =>
  schema.nullish().catch(null);

/**
 * One job from JSearch's /search-v2, with only the fields Halibut uses. A job
 * without an ID, title or employer is skipped.
 */
export const JSearchJob = z.object({
  job_id: z.string().trim().min(1),
  job_title: z.string().trim().min(1),
  employer_name: z.string().trim().min(1),
  // The board it was found on, e.g. "LinkedIn".
  job_publisher: optional(z.string()),
  job_apply_link: optional(z.string()),
  job_description: optional(z.string()),
  job_is_remote: optional(z.boolean()),
  job_location: optional(z.string()),
  job_city: optional(z.string()),
  job_state: optional(z.string()),
  job_latitude: optional(z.number()),
  job_longitude: optional(z.number()),
  job_posted_at_datetime_utc: optional(z.string()),
  // Display text, e.g. "Full-time"; the codes are in job_employment_types.
  job_employment_type: optional(z.string()),
  // FULLTIME, CONTRACTOR, PARTTIME, INTERN.
  job_employment_types: optional(z.array(z.string())),
  job_min_salary: optional(z.number()),
  job_max_salary: optional(z.number()),
  // /search-v2 doesn't send it today; read in case it comes back.
  job_salary_currency: optional(z.string()),
  // YEAR, HOUR, MONTH, ...
  job_salary_period: optional(z.string()),
});

/** A job that passed `JSearchJob`. */
export type JSearchJob = z.infer<typeof JSearchJob>;

/** One /search-v2 response; each job is parsed on its own so a bad one is skipped. */
export const JSearchResponse = z.object({
  data: z.object({ jobs: z.array(z.unknown()) }),
});
