import "server-only";

import type { Job } from "@generated/prisma/client";

import { annualize } from "@/features/evaluation/schemas";
import type { SalaryPeriod } from "@/lib/enums";

// Halibut: turns free-text salary into the Job salary fields plus annualized figures.

/** The Job salary fields, plus both ends annualized (returned, not stored). */
export type ParsedSalary = Pick<
  Job,
  "salaryRaw" | "salaryMin" | "salaryMax"
> & {
  salaryPeriod: SalaryPeriod | null;
  annualMin: number | null;
  annualMax: number | null;
};

/** Words that mark an hourly rate ("$55/hr", "$50 an hour"). */
export const HOURLY_UNIT_PATTERN = /\b(?:hr|hrs|hour|hourly)\b|\/\s*h\b/i;

/** Words that mark a yearly salary ("120K/yr", "per year", "per annum"). */
export const ANNUAL_UNIT_PATTERN =
  /\b(?:yr|year|yearly|annual|annually|annum)\b|\/\s*y\b/i;

/** Periods SalaryPeriod can't hold; text with one of these is left unparsed. */
export const UNSUPPORTED_UNIT_PATTERN =
  /\b(?:mo|month|monthly|wk|week|weekly|day|daily)\b/i;

/** Words that make a single figure the top of the range ("Up to $140,000"). */
export const MAX_ONLY_PATTERN = /\b(?:up to|max|maximum)\b/i;

/** Words that make a single figure the bottom of the range ("From $100k", "$85,000+"); the word must lead a figure and the + must touch one. */
export const MIN_ONLY_PATTERN =
  /\b(?:from|starting at|min|minimum)\b(?=\s*(?:of\s+)?(?:\$|usd|\d))|\dk?\+/i;

/** Tax and contract labels ("W2", "W-2", "C2C", "1099", "401k") that hold digits but aren't pay. */
export const NON_PAY_TOKEN_PATTERN =
  /\b(?:w-?2|c2c|1099|401\s*\(?k\)?)(?![a-z\d])/gi;

/** Working hours ("40 hrs/week", "40 hours per week", "8 hrs/day"), which aren't pay or a pay period. */
export const HOURS_COUNT_PATTERN =
  /\d+(?:\.\d+)?\s*(?:hrs?|hours)\s*(?:\/\s*|per\s+|a\s+)?(?:week|wk|weekly|day|daily)\b/gi;

/** Durations ("6 month contract", "12-month", "5+ years of experience"), which aren't pay. */
export const DURATION_PATTERN =
  /(?<![\d,.$])\d{1,2}\+?\s*-?\s*(?:months?|mos?|years?|yrs?)\b(?=\s*(?:contract|of|experience|exp|\+|,|;|\)|$))/gi;

/** With no unit in the text, figures below this are read as hourly, the rest as yearly. */
export const HOURLY_AMOUNT_CEILING = 1000;

const THOUSAND = 1000;

// A figure with optional thousands commas, decimals and a k suffix ("120,000", "55.50", "120k").
// It can't start inside a word or another number.
const AMOUNT_PATTERN = /(?<![a-z\d.])(\d[\d,]*(?:\.\d+)?)\s*(k(?![a-z]))?/gi;

// Percentages ("+ 10% bonus") are not pay figures.
const PERCENT_PATTERN = /\d+(?:\.\d+)?\s*%/g;

/**
 * Parses free-text salary into min, max, period and annualized figures.
 *
 * @param raw - The salary text as the source gave it.
 * @returns The salary fields. `salaryRaw` keeps the text (null when blank), and any field it can't read is null.
 */
export function parseSalary(raw: string | null): ParsedSalary {
  if (raw === null || raw.trim() === "") return emptySalary(null);

  const text = cleanSalaryText(raw);
  const amounts = findAmounts(text);

  if (amounts.length === 0) return emptySalary(raw);

  const period = findPeriod(text, amounts);

  if (period === null) return emptySalary(raw);

  const [min, max] = rangeEnds(text, amounts);

  return {
    salaryRaw: raw,
    salaryMin: roundOrNull(min),
    salaryMax: roundOrNull(max),
    salaryPeriod: period,
    annualMin: roundOrNull(annualize(min, period)),
    annualMax: roundOrNull(annualize(max, period)),
  };
}

/**
 * Builds a result with no figures.
 *
 * @param raw - The text to keep in `salaryRaw`, or null.
 * @returns The result with every other field null.
 */
function emptySalary(raw: string | null): ParsedSalary {
  return {
    salaryRaw: raw,
    salaryMin: null,
    salaryMax: null,
    salaryPeriod: null,
    annualMin: null,
    annualMax: null,
  };
}

/**
 * Blanks out the numbers that aren't pay: percentages, tax labels, working hours and durations.
 *
 * @param raw - The salary text.
 * @returns The text with those parts replaced by spaces.
 */
function cleanSalaryText(raw: string): string {
  return raw
    .replace(PERCENT_PATTERN, " ")
    .replace(NON_PAY_TOKEN_PATTERN, " ")
    .replace(HOURS_COUNT_PATTERN, " ")
    .replace(DURATION_PATTERN, " ");
}

/**
 * Finds the pay figures in the text, expanding a k suffix.
 *
 * @param text - The cleaned salary text.
 * @returns Up to the first two figures, in the order they appear.
 */
function findAmounts(text: string): number[] {
  const amounts: { value: number; hasK: boolean }[] = [];

  for (const [, digits, thousands] of text.matchAll(AMOUNT_PATTERN)) {
    const value = Number(digits.replaceAll(",", ""));

    if (!Number.isFinite(value) || value <= 0) continue;

    amounts.push({
      value: thousands ? value * THOUSAND : value,
      hasK: Boolean(thousands),
    });
  }

  const [first, second] = amounts;

  // "$120-150k": the k covers both ends.
  if (second?.hasK && !first.hasK && first.value < THOUSAND)
    first.value *= THOUSAND;

  return amounts.slice(0, 2).map((amount) => amount.value);
}

/**
 * Works out the pay period from unit words, or from the size of the figures when the words don't settle it.
 *
 * @param text - The cleaned salary text.
 * @param amounts - The figures found in it.
 * @returns The period, or null when the text names a period SalaryPeriod can't hold.
 */
function findPeriod(text: string, amounts: number[]): SalaryPeriod | null {
  const hourly = HOURLY_UNIT_PATTERN.test(text);
  const annual = ANNUAL_UNIT_PATTERN.test(text);
  const bySize = Math.max(...amounts) < HOURLY_AMOUNT_CEILING ? "hour" : "year";

  if (hourly && annual) return bySize;

  if (hourly) return "hour";

  if (annual) return "year";

  if (UNSUPPORTED_UNIT_PATTERN.test(text)) return null;

  return bySize;
}

/**
 * Turns the figures into the bottom and top of the range, in order.
 *
 * @param text - The cleaned salary text, checked for "up to" and "from" wording.
 * @param amounts - One or two figures.
 * @returns The bottom and top; one is null for an open-ended single figure.
 */
function rangeEnds(
  text: string,
  amounts: number[],
): [number | null, number | null] {
  if (amounts.length === 2) {
    const [a, b] = amounts;

    return [Math.min(a, b), Math.max(a, b)];
  }

  const [amount] = amounts;

  if (MAX_ONLY_PATTERN.test(text)) return [null, amount];

  if (MIN_ONLY_PATTERN.test(text)) return [amount, null];

  return [amount, amount];
}

/**
 * Rounds to a whole number for the Int columns, keeping null.
 *
 * @param value - The number, or null.
 * @returns The rounded number, or null.
 */
function roundOrNull(value: number | null): number | null {
  return value === null ? null : Math.round(value);
}
