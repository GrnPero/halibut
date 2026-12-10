// Halibut: job titles and what classifyRole() should make of them. Invented
// titles only: no real postings or sheet rows.

import type { ClassifiedRole } from "@/features/ingestion/server/classify";

/** One job title and the category classifyRole() should give it. */
export type RoleFixture = {
  title: string;
  category: ClassifiedRole;
};

/** Titles one rule category matches, so they classify with confidence. */
export const CLASSIFIED_TITLES: ReadonlyArray<RoleFixture> = [
  {
    title: "Senior Full Stack Engineer (Laravel/React)",
    category: "full_stack",
  },
  { title: "Fullstack Developer", category: "full_stack" },
  { title: "Full-Stack Software Engineer", category: "full_stack" },
  { title: "Backend and Frontend Engineer", category: "full_stack" },
  { title: "Frontend/Backend Developer", category: "full_stack" },
  { title: "Back-End & Front-End Engineer", category: "full_stack" },
  { title: "Backend, Frontend Engineer", category: "full_stack" },
  {
    title: "Full Stack Developer (Laravel/React Native)",
    category: "full_stack",
  },
  { title: "Backend Engineer", category: "backend" },
  { title: "Backend Engineer (Flutter/Go)", category: "backend" },
  { title: "Sr. Back-End Dev", category: "backend" },
  { title: "Server-Side PHP Developer", category: "backend" },
  { title: "Frontend Engineer", category: "frontend" },
  { title: "Senior Front End Developer (Vue)", category: "frontend" },
  { title: "UI Engineer", category: "frontend" },
  { title: "Mobile Engineer", category: "mobile" },
  { title: "iOS Developer", category: "mobile" },
  { title: "Android Engineer", category: "mobile" },
  { title: "React Native Developer", category: "mobile" },
  { title: "Flutter Developer", category: "mobile" },
  { title: "AI Engineer", category: "ai_engineering" },
  { title: "Machine Learning Engineer", category: "ai_engineering" },
  { title: "Senior ML Engineer", category: "ai_engineering" },
  { title: "LLM Applications Engineer", category: "ai_engineering" },
  { title: "DevOps Engineer", category: "other" },
  { title: "Site Reliability Engineer", category: "other" },
  { title: "Data Engineer", category: "other" },
  { title: "QA Automation Engineer", category: "other" },
  { title: "SDET", category: "other" },
  { title: "Security Engineer", category: "other" },
  { title: "Embedded Firmware Engineer", category: "other" },
  { title: "Game Developer", category: "other" },
];

/** Titles no rule matches; they wait for the LLM fallback. */
export const AMBIGUOUS_TITLES: ReadonlyArray<string> = [
  "Solutions Engineer",
  "Technical Consultant",
  "Software Engineer",
  "Senior Software Developer",
  "",
];

/** Titles that match rules for two or more categories. */
export const CONFLICTING_TITLES: ReadonlyArray<string> = [
  "Backend / Mobile Engineer",
  "Frontend Engineer, AI Products",
  "Backend Engineer, Data Platform",
];
