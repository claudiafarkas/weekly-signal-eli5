import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { DeskState } from "@/components/DeskState";
import { PageIntro } from "@/components/PageIntro";
import { RunDesk } from "@/components/RunDesk";
import { articleStatusLabel, StatusPill } from "@/components/StatusPill";
import { loadDashboard, type CountValue } from "@/lib/dashboard";
import { formatLocalDateTime } from "@/lib/editions";
import {
  OPERATOR_COOKIE,
  operatorCookieOptions,
  requireOperatorPage,
} from "@/lib/operator";
import { scoreLabel } from "@/lib/research";

export const metadata: Metadata = {
  title: "Dashboard",
  robots: { index: false },
};

export const dynamic = "force-dynamic";

async function leaveDesk() {
  "use server";
  const jar = await cookies();
  jar.set(OPERATOR_COOKIE, "", { ...operatorCookieOptions(), maxAge: 0 });
  redirect("/operator/login");
}

export default async function OperatorPage() {
  await requireOperatorPage();
  const dashboard = await loadDashboard();

  return (
    <main className="page page-wide">
      <PageIntro
        kicker="Operator"
        title="Dashboard"
        blurb="Use this page to see what the desk currently holds: stored articles, the latest run, the latest edition, and the facts that still need a look."
      />

      {dashboard.state === "ready" ? (
        <>
          <section className="metric-grid" aria-label="Stored counts">
            <Metric href="/operator/research" label="Articles · all-time" count={dashboard.counts.articles} />
            <Metric href="/operator/research?tab=scored" label="Scored · all-time" count={dashboard.counts.scored} />
            <Metric href="/operator/research?tab=kept" label="Kept · all-time" count={dashboard.counts.kept} />
            <Metric href="/operator/archive" label="Editions · all-time" count={dashboard.counts.editions} />
            <Metric href="/operator/lineage?view=graph" label="Links · all-time" count={dashboard.counts.relationships} />
            <Metric href="/operator/studio" label="Studio pieces · all-time" count={dashboard.counts.studio} />
          </section>

          <p className="funnel-line">
            Collected {countText(dashboard.funnel.collected)} all-time
            {" → "}
            Scored {countText(dashboard.funnel.scored)} all-time
            {" → "}
            Kept {countText(dashboard.funnel.kept)} all-time
            {" → "}
            In latest edition {countText(dashboard.funnel.inLatestEdition)}
            {dashboard.run ? ` · latest run chosen ${dashboard.run.chosen_count ?? "unknown"}` : ""}
          </p>

          <div className="dash-grid">
            <section className="desk-card" aria-labelledby="latest-run-heading">
              <p className="kicker">Latest run</p>
              <p className="metric-value metric-value-sm">
                {dashboard.run ? dashboard.run.status : "None"}
              </p>
              <h2 id="latest-run-heading">
                {dashboard.run ? formatLocalDateTime(dashboard.run.started_at) : "No run stored yet"}
              </h2>
              {dashboard.run ? (
                <dl className="fact-list">
                  <div>
                    <dt>Trigger</dt>
                    <dd>{dashboard.run.trigger}</dd>
                  </div>
                  <div>
                    <dt>Mail</dt>
                    <dd>
                      {dashboard.run.mail_sent
                        ? dashboard.run.sent_count === null
                          ? "Sent. Recipient count was not stored."
                          : `Sent to ${dashboard.run.sent_count}`
                        : "Not sent"}
                    </dd>
                  </div>
                  <div>
                    <dt>Chosen</dt>
                    <dd>{dashboard.run.chosen_count ?? "–"}</dd>
                  </div>
                </dl>
              ) : (
                <p className="empty-copy">No pipeline run is stored yet. Start a run below when you want a new letter.</p>
              )}
            </section>

            <section className="desk-card" aria-labelledby="latest-edition-heading">
              <p className="kicker">Latest edition</p>
              <p className="metric-value metric-value-sm">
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
                    <Link className="quiet-link" href={`/operator/archive/${dashboard.edition.id}`}>
                      Open this stored edition
                    </Link>
                  </p>
                </>
              ) : (
                <p className="empty-copy">No newsletter edition is stored yet. A successful run will store one here.</p>
              )}
            </section>

            <section className="desk-card dash-span" aria-labelledby="review-heading">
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

            <section className="desk-card dash-span" aria-labelledby="recent-articles-heading">
              <p className="kicker">Recent articles</p>
              <h2 id="recent-articles-heading">
                {dashboard.articles.length > 0 ? "Latest stored stories" : "No articles stored yet"}
              </h2>
              {dashboard.articles.length > 0 ? (
                <ul className="article-list">
                  {dashboard.articles.map((article) => {
                    const status = articleStatusLabel(article);
                    return (
                      <li key={article.article_id}>
                        <p className="item-title">{article.title}</p>
                        <p className="pill-row">
                          <StatusPill label={status.label} tone={status.tone} />
                        </p>
                        <p className="meta-line">
                          {formatLocalDateTime(article.published_at)} · {article.publisher}
                        </p>
                        {status.label === "Unscored" ? null : (
                          <p className="meta-line">{scoreLabel(article)}</p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="empty-copy">When a run stores articles, they will appear here.</p>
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
              ? "Start a run below, then reload this page."
              : "Check the stored tables, then reload this page."
          }
        />
      )}

      <RunDesk />
      <form action={leaveDesk}>
        <button className="text-button" type="submit">
          Close the desk
        </button>
      </form>
    </main>
  );
}

function countText(count: CountValue): string {
  return count.state === "ready" ? String(count.value) : "unread";
}

function Metric({ href, label, count }: { href: string; label: string; count: CountValue }) {
  return (
    <Link className="metric-tile" href={href}>
      {count.state === "ready" ? (
        <span className="metric-value">{count.value}</span>
      ) : (
        <span className="metric-value metric-failed">Failed</span>
      )}
      <span className="metric-label">{count.state === "ready" ? label : count.reason}</span>
    </Link>
  );
}
