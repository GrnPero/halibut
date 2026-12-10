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
