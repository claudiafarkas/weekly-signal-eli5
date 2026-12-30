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
        blurb="Work stored pieces on the platform board. New piece opens the store form. Platforms are categories. Nothing is auto-published."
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
              title="No briefs, concepts, or drafts are stored yet."
              detail="An empty studio means those rows do not exist."
              nextStep="Store a piece from a stored article. It will land in the matching platform column."
            />
          ) : null}

          <StudioDesk
            defaultArticleId={article ?? ""}
            items={studio.state === "ready" ? studio.items : []}
            articles={studio.articles}
            editions={studio.editions}
            parents={
              studio.state === "ready"
                ? studio.items.map((item) => ({
                    id: item.id,
                    title: item.title,
                    kind: item.kind,
                    platform: item.platform,
                    sourceArticleId: item.source_article_id,
                    sourceTitle: item.sourceTitle,
                    createdAt: item.createdLabel,
                  }))
                : []
            }
          />
          <BrainstormChat />
        </>
      )}
    </main>
  );
}
