import type { Metadata } from "next";
import Link from "next/link";

import { DeskState } from "@/components/DeskState";
import { DonutChart } from "@/components/DonutChart";
import { Hint } from "@/components/Hint";
import { PageIntro } from "@/components/PageIntro";
import { RunDesk } from "@/components/RunDesk";
import { loadDashboard, type CountValue } from "@/lib/dashboard";
import { formatLocalDateTime } from "@/lib/editions";
import { requireOperatorPage } from "@/lib/operator";

export const metadata: Metadata = {
  title: "Dashboard",
  robots: { index: false },
};

export const dynamic = "force-dynamic";

export default async function OperatorPage() {
  await requireOperatorPage();
  const dashboard = await loadDashboard();

  return (
    <main className="page page-wide">
      <PageIntro
        kicker="Operator"
        title="Dashboard"
        blurb="Generate a draft letter, read the stored funnel, and see what still needs a look. Mail goes out only after Send."
      />

      <RunDesk />

      {dashboard.state === "ready" ? (
        <>
          <section className="funnel-card desk-card" aria-labelledby="funnel-heading">
            <p className="kicker">Funnel</p>
            <h2 id="funnel-heading">Collected, scored, kept</h2>
            <ol className="funnel-steps">
              <li>
                <Link href="/operator/research">
                  <strong>{countText(dashboard.funnel.collected)}</strong>
                  <span>collected</span>
                </Link>
              </li>
              <li>
                <Link href="/operator/research?tab=scored">
                  <strong>{countText(dashboard.funnel.scored)}</strong>
                  <span>scored</span>
                </Link>
              </li>
              <li>
                <Link href="/operator/research?tab=kept">
                  <strong>{countText(dashboard.funnel.kept)}</strong>
                  <span>kept</span>
                </Link>
              </li>
            </ol>
            <p className="verdict-hints">
              <Hint
                label={`Dropped ${dashboard.verdicts.dropped}`}
                hint="Drop means a scored story did not clear the bar."
              />
              <span aria-hidden="true">·</span>
              <Hint
                label={`Cut ${dashboard.verdicts.cut}`}
                hint="Cut means it cleared the bar and was left out because the letter holds five."
              />
              <span aria-hidden="true">·</span>
              <Hint
                label={`Unscored ${dashboard.verdicts.unscored}`}
                hint="Unscored stories have no verdict yet."
              />
            </p>
          </section>

          <div className="dash-grid">
            <DonutChart
              title="Scored of collected"
              percent={rateText(dashboard.counts.scored, dashboard.counts.articles)}
              percentLabel="scored"
              slices={[
                { label: "Scored", value: countNumber(dashboard.counts.scored), tone: "ink" },
                {
                  label: "Unscored",
                  value: Math.max(0, countNumber(dashboard.counts.articles) - countNumber(dashboard.counts.scored)),
                  tone: "muted",
                },
              ]}
            />
            <DonutChart
              title="Kept of scored"
              percent={rateText(dashboard.counts.kept, dashboard.counts.scored)}
              percentLabel="kept"
              slices={[
                { label: "Kept", value: dashboard.verdicts.kept, tone: "ink" },
                { label: "Cut", value: dashboard.verdicts.cut, tone: "soft" },
                { label: "Dropped", value: dashboard.verdicts.dropped, tone: "muted" },
              ]}
            />
          </div>

          <section className="desk-card studio-dash" aria-labelledby="studio-dash-heading">
            <p className="kicker">Studio</p>
            <h2 id="studio-dash-heading">
              {dashboard.studioBoard
                ? `${dashboard.studioBoard.total} stored ${dashboard.studioBoard.total === 1 ? "piece" : "pieces"}`
                : "Studio counts unread"}
            </h2>
            {dashboard.studioBoard ? (
              <>
                <p className="verdict-hints">
                  <Hint label={`${dashboard.studioBoard.kinds.brief} briefs`} hint="A brief is the first stored studio piece for a story." />
                  <span aria-hidden="true">·</span>
                  <Hint
                    label={`${dashboard.studioBoard.kinds.concept} concepts`}
                    hint="A concept grows an angle from a stored article or brief."
                  />
                  <span aria-hidden="true">·</span>
                  <Hint label={`${dashboard.studioBoard.kinds.draft} drafts`} hint="A draft is a longer stored piece. Nothing here is published." />
                </p>
                <ol className="studio-dash-board">
                  {dashboard.studioBoard.platforms.map((platform) => (
                    <li key={platform.id} className={platform.count === 0 ? "is-empty" : undefined}>
                      <Link href="/operator/studio">
                        <span className="kicker">{platform.label}</span>
                        <strong>{platform.count}</strong>
                        <span>{platform.count === 1 ? "piece" : "pieces"}</span>
                      </Link>
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              <p className="empty-copy">Studio objects could not be read.</p>
            )}
          </section>

          <div className="dash-grid">
            <section className="desk-card" aria-labelledby="latest-edition-heading">
              <p className="kicker">Latest letter</p>
              <p className="metric-value">
                {dashboard.edition ? dashboard.edition.article_ids.length : 0}
              </p>
              <h2 id="latest-edition-heading">
                {dashboard.edition
                  ? dashboard.edition.sent_at
                    ? "Stories in the sent letter"
                    : "Stories in the stored letter"
                  : "No edition stored yet"}
              </h2>
              {dashboard.edition ? (
                <>
                  <p className="desk-copy">
                    {dashboard.edition.sent_at
                      ? `Sent ${formatLocalDateTime(dashboard.edition.sent_at)}`
                      : `Stored ${formatLocalDateTime(dashboard.edition.created_at)}`}
                  </p>
                  {dashboard.editionStories.length > 0 ? (
                    <ul className="article-list">
                      {dashboard.editionStories.map((story) => (
                        <li key={story.article_id}>
                          <p className="item-title">{story.title}</p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="empty-copy">This edition is stored, but its story titles could not be matched.</p>
                  )}
                  <p className="desk-copy">
                    <Link className="quiet-link" href={`/operator/letters/${dashboard.edition.id}`}>
                      Open this stored letter
                    </Link>
                  </p>
                </>
              ) : (
                <p className="empty-copy">No newsletter edition is stored yet. Generate a draft to store one here.</p>
              )}
            </section>

            <section className="desk-card" aria-labelledby="review-heading">
              <p className="kicker">Needs review</p>
              <h2 id="review-heading">
                {dashboard.review.length > 0 ? "Stored facts to look at" : "Nothing stored needs review"}
              </h2>
              {dashboard.review.length > 0 ? (
                <ul className="review-list">
                  {dashboard.review.map((item) => (
                    <li key={item.id}>
                      <p className="item-title">{item.title}</p>
                      <p className="meta-line">{item.detail}</p>
                      <p className="desk-copy">
                        <Link className="quiet-link" href={item.href}>
                          {item.action ?? "Open"}
                        </Link>
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="empty-copy">
                  Review items appear only from stored runs, editions, articles, and studio rows.
                </p>
              )}
            </section>
          </div>
        </>
      ) : (
        <DeskState
          kicker="Stored rows"
          title={dashboard.state === "empty" ? "No operator rows are stored yet." : "The dashboard could not be read."}
          detail={
            dashboard.state === "empty"
              ? "When a run stores articles, a run row, or an edition, those facts will appear here."
              : dashboard.reason
          }
          nextStep={
            dashboard.state === "empty"
              ? "Generate a draft above, then reload this page."
              : "Check the stored tables, then reload this page."
          }
        />
      )}
    </main>
  );
}

function countText(count: CountValue): string {
  return count.state === "ready" ? String(count.value) : "unread";
}

function countNumber(count: CountValue): number {
  return count.state === "ready" ? count.value : 0;
}

function rateText(part: CountValue, whole: CountValue): string {
  if (part.state !== "ready" || whole.state !== "ready" || whole.value === 0) {
    return "unread";
  }
  const rate = Math.round((part.value / whole.value) * 1000) / 10;
  return `${rate}%`;
}
