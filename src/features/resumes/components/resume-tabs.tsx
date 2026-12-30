import Link from "next/link";
import type { ReactNode } from "react";

import { resumeTabPath } from "@/features/resumes/tabs";
import type { ResumeTab } from "@/features/resumes/types";
import { messages } from "@/lib/messages";
import { cn } from "@/lib/utils";

/** Props for {@link ResumeTabs}. */
export type ResumeTabsProps = {
  /** The tabs, primary first. */
  tabs: readonly ResumeTab[];
  /** The open tab's resume ID. */
  activeId: string;
  /** The add button, shown after the last tab. */
  children: ReactNode;
};

/**
 * The Jobs page's resume tabs. Each is a link, so a tab can be refreshed,
 * bookmarked and opened with the back button.
 *
 * @param props - The tabs, the active one and the add button.
 * @returns The tab bar.
 */
export function ResumeTabs({ tabs, activeId, children }: ResumeTabsProps) {
  return (
    <nav aria-label={messages.resumes.tabs.label} className="border-b">
      <ul className="flex flex-wrap items-center gap-x-1">
        {tabs.map(({ id, label }) => {
          const active = id === activeId;

          return (
            <li key={id}>
              <Link
                href={resumeTabPath(id)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px block border-b-2 px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "border-foreground text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </Link>
            </li>
          );
        })}
        <li>{children}</li>
      </ul>
    </nav>
  );
}
