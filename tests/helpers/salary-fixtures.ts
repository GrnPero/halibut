// Halibut: salary text and what parseSalary() should make of it. Invented
// values only: no real postings or sheet rows.

import type { ParsedSalary } from "@/features/ingestion/server/salary";
import { config } from "@/server/config";

/** One salary text and the result parseSalary() should return for it. */
export type SalaryFixture = {
  raw: string | null;
  expected: ParsedSalary;
};

/**
 * Builds the expected result for a yearly salary.
 *
 * @param raw - The salary text.
 * @param min - The bottom of the range, or null when only a top is given.
 * @param max - The top of the range, or null when only a bottom is given.
 * @returns The fixture.
 */
function yearly(
  raw: string,
  min: number | null,
  max: number | null,
): SalaryFixture {
  return {
    raw,
    expected: {
      salaryRaw: raw,
      salaryMin: min,
      salaryMax: max,
      salaryPeriod: "year",
      annualMin: min,
      annualMax: max,
    },
  };
}

/**
 * Builds the expected result for an hourly rate, annualized from the unrounded rate.
 *
 * @param raw - The salary text.
 * @param min - The bottom hourly rate.
 * @param max - The top hourly rate.
 * @returns The fixture.
 */
function hourly(raw: string, min: number, max: number): SalaryFixture {
  const hours = config.salary.hoursPerYear;

  return {
    raw,
    expected: {
      salaryRaw: raw,
      salaryMin: Math.round(min),
      salaryMax: Math.round(max),
      salaryPeriod: "hour",
      annualMin: Math.round(min * hours),
      annualMax: Math.round(max * hours),
    },
  };
}

/**
 * Builds the expected result for text with no usable numbers: only the raw text survives.
 *
 * @param raw - The salary text.
 * @returns The fixture.
 */
function unparsed(raw: string | null): SalaryFixture {
  return {
    raw,
    expected: {
      salaryRaw: raw,
      salaryMin: null,
      salaryMax: null,
      salaryPeriod: null,
      annualMin: null,
      annualMax: null,
    },
  };
}

/** Yearly ranges and single figures, with and without a unit. */
export const ANNUAL_SALARIES: SalaryFixture[] = [
  yearly("$120,000 - $150,000", 120000, 150000),
  yearly("$120k–$150k", 120000, 150000),
  yearly("$120,000 to $150,000", 120000, 150000),
  yearly("120K/yr", 120000, 120000),
  yearly("USD 130,000 per year", 130000, 130000),
  yearly("$95,000", 95000, 95000),
  // A k on the second figure covers both.
  yearly("$120-150k", 120000, 150000),
  yearly("$120 - 150K", 120000, 150000),
  // Benefits and working hours are not pay figures.
  yearly("$100,000 + 401k", 100000, 100000),
  yearly("$100,000 + bonus", 100000, 100000),
  yearly("$150,000/yr, 40 hrs/week", 150000, 150000),
  // Years of experience are not pay figures.
  yearly("$100k/yr, min 2 yrs experience", 100000, 100000),
  yearly("$120,000/yr, 5+ years of experience", 120000, 120000),
];

/** Hourly rates, which get annualized. */
export const HOURLY_SALARIES: SalaryFixture[] = [
  hourly("$55/hr", 55, 55),
  hourly("$50 - $60 an hour", 50, 60),
  hourly("$55.50/hr", 55.5, 55.5),
  // No unit, but too small to be a yearly salary.
  hourly("$45 - $55", 45, 55),
  // Tax and contract labels are not pay figures.
  hourly("$60/hr W2", 60, 60),
  hourly("$60/hr W-2", 60, 60),
  hourly("$70/hr C2C", 70, 70),
  hourly("$65/hr 1099", 65, 65),
  hourly("$55/hr, 40 hours per week", 55, 55),
  // Contract lengths are not pay figures.
  hourly("$70/hr, 6 month contract", 70, 70),
  hourly("$70/hr, 12-month contract", 70, 70),
];

/** Ranges with only one end. */
export const OPEN_ENDED_SALARIES: SalaryFixture[] = [
  yearly("Up to $140,000", null, 140000),
  yearly("From $100k", 100000, null),
  yearly("$85,000+", 85000, null),
  yearly("$120k+", 120000, null),
];

/** Ranges written top first, which come back in order. */
export const REVERSED_SALARIES: SalaryFixture[] = [
  yearly("$150,000 - $120,000", 120000, 150000),
  hourly("$60 - $50/hr", 50, 60),
];

/** Text with no usable figures. Blank text gives a null salaryRaw, never an empty string. */
export const UNPARSEABLE_SALARIES: SalaryFixture[] = [
  unparsed("?"),
  unparsed("Competitive"),
  unparsed("DOE"),
  // SalaryPeriod has no month, and guessing one would mislead the salary floor.
  unparsed("$8,000/month"),
  { raw: "", expected: unparsed(null).expected },
  { raw: "   ", expected: unparsed(null).expected },
  unparsed(null),
];
