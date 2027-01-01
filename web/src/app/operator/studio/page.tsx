import type { Metadata } from "next";

import { BrainstormChat } from "@/components/BrainstormChat";
import { DeskState } from "@/components/DeskState";
import { PageIntro } from "@/components/PageIntro";
import { StudioDesk } from "@/components/StudioDesk";
import { requireOperatorPage } from "@/lib/operator";
import { loadStudio } from "@/lib/studio";

export const metadata: Metadata = {
  title: "Content Studio",
  robots: { index: false },
};

export const dynamic = "force-dynamic";

export default async function StudioPage({
  searchParams,
}: {
  searchParams: Promise<{ article?: string }>;
}) {
  await requireOperatorPage();
  const studio = await loadStudio();
  const { article } = await searchParams;

  return (
    <main className="page page-wide">
      <PageIntro
        kicker="Operator"
        title="Content Studio"
        blurb="Saved drafts wait in Uncategorized until you move them onto a platform column. New piece opens the store form. Nothing is auto-published."
      />

      {studio.state === "unavailable" ? (
        <DeskState
          kicker="Studio"
          title="Studio objects could not be read."
          detail={studio.reason}
          nextStep="Apply supabase/migrations/20261229_phase5_studio.sql in the Supabase SQL editor, then reload this page. Nothing here is a sample draft."
        />
      ) : (
        <>
          {studio.state === "empty" ? (
            <DeskState
              kicker="Studio"
              title="No drafts are stored yet."
              detail="An empty studio means those rows do not exist."
              nextStep="Add a story from Research, or store a draft from a stored article."
            />
          ) : null}

          <StudioDesk
            defaultArticleId={article ?? ""}
            items={studio.state === "ready" ? studio.items : []}
            articles={studio.articles}
          />
          <BrainstormChat />
        </>
      )}
    </main>
  );
}
