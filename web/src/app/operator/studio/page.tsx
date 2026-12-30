import type { Metadata } from "next";

import { BrainstormChat } from "@/components/BrainstormChat";
import { CopyButton } from "@/components/CopyButton";
import { DeskState } from "@/components/DeskState";
import { PageIntro } from "@/components/PageIntro";
import { StatusPill } from "@/components/StatusPill";
import { StudioForm } from "@/components/StudioForm";
import { formatLocalDateTime } from "@/lib/editions";
import { requireOperatorPage } from "@/lib/operator";
import { loadStudio, platformLabel, STUDIO_KINDS, type StudioItem } from "@/lib/studio";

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
        blurb="Use this page to turn a stored article into a brief, concept, or draft, and to brainstorm from the research already saved. Platforms are categories. Nothing is auto-published."
      />

      {studio.state === "unavailable" ? (
        <DeskState
          kicker="Studio"
          title="Studio objects could not be read."
          detail={studio.reason}
          nextStep="Apply supabase/migrations/20261229_phase5_studio.sql in the Supabase SQL editor, then reload this page. Nothing here is a sample draft."
        />
      ) : studio.state === "empty" ? (
        <>
          <DeskState
            kicker="Studio"
            title="No briefs, concepts, or drafts are stored yet."
            detail="An empty studio means those rows do not exist."
            nextStep="Store a piece from a stored article, or use the example cards below as a layout only."
          />
          <StudioExample />
        </>
      ) : (
        <section className="studio-columns" aria-label="Stored studio pieces">
          {STUDIO_KINDS.map((kind) => (
            <StudioColumn
              key={kind}
              kind={kind}
              items={studio.items.filter((item) => item.kind === kind)}
            />
          ))}
        </section>
      )}

      {studio.state !== "unavailable" ? (
        <StudioForm
          defaultArticleId={article ?? ""}
          articles={studio.articles.map((row) => ({
            article_id: row.article_id,
            title: row.title,
            publisher: row.publisher,
          }))}
          parents={
            studio.state === "ready"
              ? studio.items.map((item) => ({
                  id: item.id,
                  title: item.title,
                  kind: item.kind,
                }))
              : []
          }
        />
      ) : null}

      <BrainstormChat />
    </main>
  );
}

function StudioColumn({ kind, items }: { kind: string; items: StudioItem[] }) {
  return (
    <section className="desk-card studio-column" aria-labelledby={`studio-${kind}-heading`}>
      <p className="kicker">{kind}</p>
      <h2 id={`studio-${kind}-heading`}>
        {items.length} stored {items.length === 1 ? kind : `${kind}s`}
      </h2>
      {items.length === 0 ? (
        <p className="empty-copy">No stored {kind} yet. Store one from a source article below.</p>
      ) : (
        <ul className="studio-list">
          {items.map((item) => (
            <li key={item.id}>
              <p className="item-title">{item.title}</p>
              <p className="pill-row">
                <StatusPill label={platformLabel(item.platform)} />
                <StatusPill
                  label={item.status}
                  tone={item.status === "approved" ? "filled" : "outline"}
                />
              </p>
              <p className="meta-line">{formatLocalDateTime(item.created_at)}</p>
              <p className="meta-line">
                Source: {item.sourceTitle ?? "The source article is no longer stored."}
              </p>
              {item.body ? <p className="desk-copy">{item.body}</p> : null}
              <CopyButton text={[item.title, item.body ?? ""].filter(Boolean).join("\n\n")} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function StudioExample() {
  return (
    <section className="example-grid" aria-label="Studio layout example">
      <article className="example-card">
        <p className="kicker">Example · not stored</p>
        <h2>Brief</h2>
        <p className="desk-copy">
          A short note tied to one stored article: what the piece is about, and
          why it might become a later draft.
        </p>
        <p className="meta-line">Newsletter · draft</p>
      </article>
      <article className="example-card">
        <p className="kicker">Example · not stored</p>
        <h2>Concept</h2>
        <p className="desk-copy">
          A platform angle for the same source article. TikTok, X, Medium,
          Pinterest, GitHub, and the letter are categories only.
        </p>
        <p className="meta-line">Medium · draft</p>
      </article>
      <article className="example-card">
        <p className="kicker">Example · not stored</p>
        <h2>Draft</h2>
        <p className="desk-copy">
          The working text for that angle. It stays in the studio until a later
          review step. Nothing here is published.
        </p>
        <p className="meta-line">X · review</p>
      </article>
    </section>
  );
}
