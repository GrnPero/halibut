import { describe, expect, test } from "vitest";

import { parseSalary } from "@/features/ingestion/server/salary";
import { config } from "@/server/config";
import {
  ANNUAL_SALARIES,
  HOURLY_SALARIES,
  OPEN_ENDED_SALARIES,
  REVERSED_SALARIES,
  UNPARSEABLE_SALARIES,
} from "@tests/helpers/salary-fixtures";

const RESULT_FIELDS = [
  "annualMax",
  "annualMin",
  "salaryMax",
  "salaryMin",
  "salaryPeriod",
  "salaryRaw",
];

describe("parseSalary", () => {
  test.each(ANNUAL_SALARIES)("parses yearly pay: $raw", ({ raw, expected }) => {
    expect(parseSalary(raw)).toEqual(expected);
  });

  test.each(HOURLY_SALARIES)(
    "parses and annualizes hourly pay: $raw",
    ({ raw, expected }) => {
      expect(parseSalary(raw)).toEqual(expected);
    },
  );

  test.each(OPEN_ENDED_SALARIES)(
    "keeps the missing end null: $raw",
    ({ raw, expected }) => {
      expect(parseSalary(raw)).toEqual(expected);
    },
  );

  test.each(REVERSED_SALARIES)(
    "swaps a range given top first: $raw",
    ({ raw, expected }) => {
      expect(parseSalary(raw)).toEqual(expected);
    },
  );

  test.each(UNPARSEABLE_SALARIES)(
    "gives nulls for text it can't read: '$raw'",
    ({ raw, expected }) => {
      expect(parseSalary(raw)).toEqual(expected);
    },
  );

  test("annualizes hourly pay with the configured hours per year", () => {
    const result = parseSalary("$10/hr");

    expect(result.annualMin).toBe(10 * config.salary.hoursPerYear);
  });

  test("returns exactly the six salary fields", () => {
    expect(Object.keys(parseSalary("$55/hr")).sort()).toEqual(RESULT_FIELDS);
  });
});
