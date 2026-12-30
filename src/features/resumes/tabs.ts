// Halibut: which resume tab the Jobs page opens, and how to link to one.

import type { ResumeTab } from "@/features/resumes/types";

/**
 * Finds the tab to open. The requested ID only counts if it's one of the
 * user's own tabs, so nothing else from the URL reaches a query.
 *
 * @param tabs - The user's tabs, primary first.
 * @param requested - The raw `?resume=` value.
 * @returns The requested tab, else the primary; null without any resumes.
 */
export function activeTab(
  tabs: readonly ResumeTab[],
  requested: string | string[] | undefined,
): ResumeTab | null {
  return tabs.find((tab) => tab.id === requested) ?? tabs[0] ?? null;
}

/**
 * Builds the link to a resume's tab.
 *
 * @param resumeId - The resume.
 * @returns The path.
 */
export function resumeTabPath(resumeId: string): string {
  return `/?resume=${resumeId}`;
}
