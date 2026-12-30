import type { Metadata } from "next";
import Link from "next/link";

import { DeskState } from "@/components/DeskState";
import { PageIntro } from "@/components/PageIntro";
import { StatusPill } from "@/components/StatusPill";
import { loadArchiveDesk } from "@/lib/archive";
import { formatLocalDateTime } from "@/lib/editions";
import { requireOperatorPage } from "@/lib/operator";

export const metadata: Metadata = {
  title: "Edition archive",
  robots: { index: false },
};

export const dynamic = "force-dynamic";

export default async function ArchivePage() {
  await requireOperatorPage();
  const archive = await loadArchiveDesk();

  return (
    <main className="page page-wide">
      <PageIntro
        kicker="Operator"
        title="Edition archive"
        blurb="Use this page to open newsletter editions that were actually saved, including the latest sent letter if a successful run archived one."
      />

      {archive.state === "ready" ? (
        <section className="desk-card" aria-labelledby="archive-heading">
          <p className="kicker">Stored editions</p>
          <h2 id="archive-heading">
            {archive.editions.length} stored {archive.editions.length === 1 ? "edition" : "editions"}
          </h2>
          {archive.latestSent ? (
            <p className="desk-copy">
              Latest sent edition: {formatLocalDateTime(archive.latestSent.sent_at)}.{" "}
              <Link className="quiet-link" href={`/operator/archive/${archive.latestSent.id}`}>
                Open that stored letter
              </Link>
            </p>
          ) : (
            <p className="desk-copy">No stored edition has been marked sent yet.</p>
          )}
          <ul className="archive-list">
            {archive.editions.map((edition) => (
              <li key={edition.id}>
                <p className="item-title">
                  <Link className="quiet-link" href={`/operator/archive/${edition.id}`}>
                    {edition.subject}
                  </Link>
                </p>
                <p className="pill-row">
                  <StatusPill label={edition.sent_at ? "Sent" : "Stored"} tone={edition.sent_at ? "filled" : "outline"} />
                </p>
                <p className="meta-line">
                  {edition.sent_at
                    ? `Sent ${formatLocalDateTime(edition.sent_at)}`
                    : `Stored ${formatLocalDateTime(edition.created_at)}, not sent`}
                  {edition.trigger ? ` · ${edition.trigger}` : " · trigger not stored"}
                  {edition.recipientCount === null
                    ? " · recipient count not stored"
                    : ` · ${edition.recipientCount} ${edition.recipientCount === 1 ? "recipient" : "recipients"}`}
                  {` · ${edition.article_ids.length} ${edition.article_ids.length === 1 ? "story" : "stories"}`}
                </p>
                {edition.pipeline_run_id ? (
                  <p className="meta-line">
                    <Link className="quiet-link" href="/operator">
                      Open the run on the dashboard
                    </Link>
                  </p>
                ) : (
                  <p className="meta-line">No stored run is linked to this edition.</p>
                )}
                {edition.stories.length > 0 ? (
                  <details className="archive-stories">
                    <summary>Story titles</summary>
                    <ul>
                      {edition.stories.map((story) => (
                        <li key={story.article_id}>{story.title}</li>
                      ))}
                    </ul>
                  </details>
                ) : (
                  <p className="empty-copy">Story titles could not be matched for this edition.</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <DeskState
          kicker="Stored editions"
          title={archive.state === "empty" ? "No edition is stored yet." : "The archive could not be read."}
          detail={
            archive.state === "empty"
              ? "When a run saves a newsletter edition, it will appear here. Nothing on this page is a sample issue."
              : archive.reason
          }
          nextStep={
            archive.state === "empty"
              ? "Start a run from the dashboard, then return here."
              : "Check the stored editions table, then reload this page."
          }
        />
      )}
    </main>
  );
}
