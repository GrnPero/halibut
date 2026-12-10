import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { listSearchAreas } from "@/features/search-areas/server/queries";
import { messages } from "@/lib/messages";
import { getDb } from "@/server/db/session-db";

export const metadata: Metadata = { title: messages.pages.jobs.title };

/**
 * The Jobs page, the home page. A placeholder until the job feed lands.
 *
 * @returns The Jobs page.
 */
export default function JobsPage() {
  return (
    <>
      <PageHeader title={messages.pages.jobs.title} />
      <Suspense>
        <SearchAreasDebug />
      </Suspense>
    </>
  );
}

// Temporary: shows the scoped client working. sc-181 removes it.
async function SearchAreasDebug() {
  const areas = await listSearchAreas(await getDb());

  return (
    <section>
      <h2 className="font-medium">{messages.pages.jobs.searchAreasHeading}</h2>
      {areas.length === 0 ? (
        <p className="text-muted-foreground">
          {messages.pages.jobs.noSearchAreas}
        </p>
      ) : (
        <ul className="list-disc pl-6">
          {areas.map((area) => (
            <li key={area.id}>{area.label}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
