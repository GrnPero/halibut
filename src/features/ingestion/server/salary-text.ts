import "server-only";

import type { SalaryPeriod } from "@/lib/enums";

/**
 * Writes a salary range as text parseSalary reads ("$150,000 - $170,000 / year").
 *
 * @param min - The bottom of the range, as a number or decimal string.
 * @param max - The top of the range, as a number or decimal string.
 * @param period - Per year or per hour.
 * @returns The text, or null when neither amount is a positive number.
 */
export function salaryText(
  min: number | string | null,
  max: number | string | null,
  period: SalaryPeriod,
): string | null {
  const from = dollars(min);
  const to = dollars(max);

  if (from && to) return `${from} - ${to} / ${period}`;

  if (from) return `From ${from} / ${period}`;

  if (to) return `Up to ${to} / ${period}`;

  return null;
}

function dollars(amount: number | string | null): string | null {
  const value = Number(amount);

  if (amount === null || !Number.isFinite(value) || value <= 0) return null;

  return `$${value.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}
