import { describe, expect, test } from "vitest";

import {
  COMPANY_SUFFIXES,
  FINGERPRINT_SEPARATOR,
  jobFingerprint,
  NON_CITY_LOCATIONS,
  normalizeCity,
  normalizeCompanyName,
  normalizeTitle,
  TITLE_ABBREVIATIONS,
} from "@/features/ingestion/server/normalize";

describe("normalizeCompanyName", () => {
  test("Acme, Inc. and ACME Inc normalize to the same name", () => {
    expect(normalizeCompanyName("Acme, Inc.")).toBe(
      normalizeCompanyName("ACME Inc"),
    );
  });

  test.each([
    "Acme, Inc.",
    "ACME Inc",
    "Acme LLC",
    "Acme L.L.C.",
    "Acme Ltd.",
    "Acme Corp.",
    "Acme Co",
    "Acme Co., Ltd.",
    "  acme   inc  ",
    "Acme Corporation",
    "Acme Incorporated",
    "Acme Limited",
    "Acme Company",
  ])("%s becomes acme", (name) => {
    expect(normalizeCompanyName(name)).toBe("acme");
  });

  test.each(COMPANY_SUFFIXES)("strips the %s suffix", (suffix) => {
    expect(normalizeCompanyName(`Globex ${suffix}`)).toBe("globex");
  });

  test("keeps suffix words that aren't at the end", () => {
    expect(normalizeCompanyName("Co Op Labs")).toBe("co op labs");
  });

  test.each(["Co", "Company"])("keeps %s when it's the only word", (name) => {
    expect(normalizeCompanyName(name)).toBe(name.toLowerCase());
  });

  test("folds accents, so Nestlé and Nestle match", () => {
    expect(normalizeCompanyName("Nestlé")).toBe(normalizeCompanyName("Nestle"));
  });

  test("strips punctuation and collapses whitespace", () => {
    expect(normalizeCompanyName("Johnson & Johnson,  Inc.")).toBe(
      "johnson johnson",
    );
  });

  test("is idempotent", () => {
    const once = normalizeCompanyName("Acme Co., Ltd.");

    expect(normalizeCompanyName(once)).toBe(once);
  });
});

describe("normalizeTitle", () => {
  test("Sr. Software Engineer and Senior Software Engineer match", () => {
    expect(normalizeTitle("Sr. Software Engineer")).toBe(
      normalizeTitle("Senior Software Engineer"),
    );
  });

  test.each(Object.entries(TITLE_ABBREVIATIONS))(
    "expands %s to %s",
    (short, long) => {
      expect(normalizeTitle(`${short}.`)).toBe(long);
    },
  );

  test.each([
    ["Sr. Software Engineer", "senior software engineer"],
    ["Jr. Developer", "junior developer"],
    ["Backend Eng", "backend engineer"],
    ["SWE II", "software engineer ii"],
    ["Full-Stack Dev", "full stack developer"],
    ["  Senior   PHP  Engineer ", "senior php engineer"],
  ])("%s becomes %s", (title, expected) => {
    expect(normalizeTitle(title)).toBe(expected);
  });

  test.each([
    ["DevOps Engineer", "devops engineer"],
    ["Engineering Manager", "engineering manager"],
  ])("leaves %s alone (whole words only)", (title, expected) => {
    expect(normalizeTitle(title)).toBe(expected);
  });

  test.each([
    ["C++ Dev", "cplusplus developer"],
    ["C# Dev", "csharp developer"],
    ["F# Dev", "fsharp developer"],
  ])("spells out the symbol in %s", (title, expected) => {
    expect(normalizeTitle(title)).toBe(expected);
  });

  test("keeps C++, C#, F# and C titles apart", () => {
    const titles = [
      "C++ Developer",
      "C# Developer",
      "F# Developer",
      "C Developer",
    ].map(normalizeTitle);

    expect(new Set(titles).size).toBe(titles.length);
  });

  test("matches symbols in any case", () => {
    expect(normalizeTitle("c++ developer")).toBe(
      normalizeTitle("C++ Developer"),
    );
  });

  test("stays idempotent with symbols", () => {
    const once = normalizeTitle("Sr. C# Dev");

    expect(normalizeTitle(once)).toBe(once);
  });

  test("folds accents", () => {
    expect(normalizeTitle("Développeur Sr.")).toBe(
      normalizeTitle("Developpeur Sr."),
    );
  });

  test("is idempotent", () => {
    const once = normalizeTitle("Sr. SWE");

    expect(normalizeTitle(once)).toBe(once);
  });
});

describe("normalizeCity", () => {
  test.each([
    ["Irvine, CA", "irvine"],
    ["Los Angeles, California, United States", "los angeles"],
    ["San Francisco", "san francisco"],
    ["  New   York , NY ", "new york"],
    ["Hybrid remote in Irvine, CA", "irvine"],
    ["Hybrid - Irvine, CA", "irvine"],
    ["On-site in Irvine, CA", "irvine"],
    ["Remote or hybrid in Irvine, CA", "irvine"],
  ])("%s becomes %s", (location, expected) => {
    expect(normalizeCity(location)).toBe(expected);
  });

  test("folds accents, so Montréal and Montreal match", () => {
    expect(normalizeCity("Montréal, QC")).toBe(normalizeCity("Montreal, QC"));
  });

  test.each([
    "Remote - US",
    "Remote",
    "US (Remote)",
    "",
    "   ",
    "United States",
    "USA",
    "Anywhere",
    "Hybrid",
    "Hybrid remote",
  ])("%s gives null", (location) => {
    expect(normalizeCity(location)).toBeNull();
  });

  test.each(NON_CITY_LOCATIONS)("%s gives null", (location) => {
    expect(normalizeCity(location)).toBeNull();
  });

  test.each([null, undefined])("%s gives null", (location) => {
    expect(normalizeCity(location)).toBeNull();
  });

  test("is idempotent", () => {
    const once = normalizeCity("Irvine, CA");

    expect(normalizeCity(once)).toBe(once);
  });
});

describe("jobFingerprint", () => {
  const base = {
    company: "Acme, Inc.",
    title: "Senior Software Engineer",
    location: "Irvine, CA",
  };

  test("the same company, title and city give the same fingerprint", () => {
    expect(jobFingerprint(base)).toBe(jobFingerprint({ ...base }));
  });

  test("differently written company, title and city still match", () => {
    expect(
      jobFingerprint({
        company: "ACME Inc",
        title: "Sr. Software Engineer",
        location: "Irvine, California, United States",
      }),
    ).toBe(jobFingerprint(base));
  });

  test("Sr. and Senior at the same company and city match", () => {
    expect(jobFingerprint({ ...base, title: "Sr. Software Engineer" })).toBe(
      jobFingerprint(base),
    );
  });

  test("a different city gives a different fingerprint", () => {
    expect(jobFingerprint({ ...base, location: "Austin, TX" })).not.toBe(
      jobFingerprint(base),
    );
  });

  test("a different company gives a different fingerprint", () => {
    expect(jobFingerprint({ ...base, company: "Globex" })).not.toBe(
      jobFingerprint(base),
    );
  });

  test("a different title gives a different fingerprint", () => {
    expect(jobFingerprint({ ...base, title: "Product Manager" })).not.toBe(
      jobFingerprint(base),
    );
  });

  test("remote and blank locations give the same stable fingerprint", () => {
    const remote = jobFingerprint({ ...base, location: "Remote - US" });

    expect(jobFingerprint({ ...base, location: "" })).toBe(remote);
    expect(jobFingerprint({ ...base, location: null })).toBe(remote);
    expect(jobFingerprint({ ...base, location: "Remote - US" })).toBe(remote);
  });

  test("a hybrid listing matches the same job listed by city", () => {
    expect(
      jobFingerprint({ ...base, location: "Hybrid remote in Irvine, CA" }),
    ).toBe(jobFingerprint(base));
  });

  test("hybrid listings in different cities stay apart", () => {
    expect(
      jobFingerprint({ ...base, location: "Hybrid - Irvine, CA" }),
    ).not.toBe(jobFingerprint({ ...base, location: "Hybrid - Austin, TX" }));
  });

  test("accented and plain spellings match", () => {
    expect(
      jobFingerprint({
        company: "Nestlé",
        title: "Développeur",
        location: "Montréal, QC",
      }),
    ).toBe(
      jobFingerprint({
        company: "Nestle",
        title: "Developpeur",
        location: "Montreal, QC",
      }),
    );
  });

  test("C++ and C# jobs at the same company and city stay apart", () => {
    expect(jobFingerprint({ ...base, title: "C++ Developer" })).not.toBe(
      jobFingerprint({ ...base, title: "C# Developer" }),
    );
  });

  test("is a SHA-256 hex digest", () => {
    expect(jobFingerprint(base)).toMatch(/^[0-9a-f]{64}$/);
  });

  test("parts can't shift across the separator", () => {
    expect(
      jobFingerprint({ company: "a b", title: "c", location: null }),
    ).not.toBe(jobFingerprint({ company: "a", title: "b c", location: null }));
  });

  test("the separator can't appear in a normalized part", () => {
    expect(normalizeCompanyName(`a${FINGERPRINT_SEPARATOR}b`)).not.toContain(
      FINGERPRINT_SEPARATOR,
    );
  });
});
