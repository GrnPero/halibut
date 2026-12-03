import "server-only";

import { createHash } from "node:crypto";

// Halibut: pure normalizers that build Company.normalizedName and Job.fingerprint.

/** Legal-form words dropped from the end of a company name: abbreviated, dotted and spelled out. */
export const COMPANY_SUFFIXES = [
  "inc",
  "incorporated",
  "llc",
  "ltd",
  "limited",
  "corp",
  "corporation",
  "co",
  "company",
] as const;

/** Title abbreviations and the words they expand to, matched as whole words. */
export const TITLE_ABBREVIATIONS: Readonly<Record<string, string>> = {
  sr: "senior",
  jr: "junior",
  eng: "engineer",
  swe: "software engineer",
  dev: "developer",
};

/** Title symbols that tell languages apart, spelled out before punctuation is stripped. */
export const TITLE_SYMBOLS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bc\+\+/gi, " cplusplus "],
  [/\bc#/gi, " csharp "],
  [/\bf#/gi, " fsharp "],
];

/** Normalized locations that name no city, so they give a null city. */
export const NON_CITY_LOCATIONS = [
  "remote",
  "anywhere",
  "worldwide",
  "united states",
  "usa",
  "us",
] as const;

/** Joins the fingerprint parts; normalized parts hold only letters, digits and spaces, so it can't appear in them. */
export const FINGERPRINT_SEPARATOR = "\u0000";

/** Work-mode words dropped from the start of a location ("Hybrid remote in Irvine", "On-site - Irvine"). */
export const LOCATION_PREFIX_WORDS = [
  "hybrid",
  "remote",
  "onsite",
  "on",
  "site",
  "in",
  "or",
] as const;

const REMOTE_WORD = "remote";
const HYBRID_WORD = "hybrid";
const LOCATION_SEGMENT_SEPARATOR = ",";

const companySuffixes = new Set<string>(COMPANY_SUFFIXES);
const nonCityLocations = new Set<string>(NON_CITY_LOCATIONS);
const locationPrefixWords = new Set<string>(LOCATION_PREFIX_WORDS);

/** A listing's raw company, title and location, as the source gives them. */
export type FingerprintInput = {
  company: string;
  title: string;
  location?: string | null;
};

/**
 * Drops accents, lowercases, turns anything but letters and digits into spaces and collapses them.
 *
 * @param text - The raw text.
 * @returns The words, joined by single spaces.
 */
function toWords(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * Normalizes a company name for `Company.normalizedName`.
 *
 * @param name - The company name as the listing gives it.
 * @returns The lowercased name without punctuation or trailing legal suffixes.
 */
export function normalizeCompanyName(name: string): string {
  // Drop periods outright so "L.L.C." reads as "llc", not "l l c".
  const words = toWords(name.replaceAll(".", "")).split(" ");

  // Keep the last word, so a company called "Co" still has a name.
  while (words.length > 1 && companySuffixes.has(words[words.length - 1]))
    words.pop();

  return words.join(" ");
}

/**
 * Normalizes a job title, spelling out language symbols and expanding common abbreviations.
 *
 * @param title - The job title as the listing gives it.
 * @returns The lowercased title without punctuation, with symbols and abbreviations spelled out.
 */
export function normalizeTitle(title: string): string {
  const spelled = TITLE_SYMBOLS.reduce(
    (text, [symbol, word]) => text.replace(symbol, word),
    title,
  );

  return toWords(spelled)
    .split(" ")
    .map((word) =>
      Object.hasOwn(TITLE_ABBREVIATIONS, word)
        ? TITLE_ABBREVIATIONS[word]
        : word,
    )
    .join(" ");
}

/**
 * Takes the city out of a location string like "Irvine, CA".
 *
 * @param location - The location as the listing gives it.
 * @returns The normalized city without work-mode words, or null for fully remote, blank or unknown locations.
 */
export function normalizeCity(
  location: string | null | undefined,
): string | null {
  if (!location) return null;

  const words = toWords(location).split(" ");

  // Hybrid labels say "remote" too, but still name a city.
  if (words.includes(REMOTE_WORD) && !words.includes(HYBRID_WORD)) return null;

  const cityWords = toWords(
    location.split(LOCATION_SEGMENT_SEPARATOR)[0],
  ).split(" ");

  while (cityWords.length > 0 && locationPrefixWords.has(cityWords[0]))
    cityWords.shift();

  const city = cityWords.join(" ");

  if (!city || nonCityLocations.has(city)) return null;

  return city;
}

/**
 * Builds `Job.fingerprint` from a listing's raw company, title and location.
 *
 * @param input - The listing's raw values; each is normalized here.
 * @returns The SHA-256 hex digest of the normalized company, title and city.
 */
export function jobFingerprint({
  company,
  title,
  location,
}: FingerprintInput): string {
  const parts = [
    normalizeCompanyName(company),
    normalizeTitle(title),
    normalizeCity(location) ?? "",
  ];

  return createHash("sha256")
    .update(parts.join(FINGERPRINT_SEPARATOR))
    .digest("hex");
}
