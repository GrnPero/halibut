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
