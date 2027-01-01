import type { Metadata } from "next";
import Link from "next/link";

import { DeskState } from "@/components/DeskState";
import { PageIntro } from "@/components/PageIntro";
import { ResearchStudioActions } from "@/components/ResearchStudioActions";
import { articleStatusLabel, StatusPill } from "@/components/StatusPill";
import { formatLocalDateTime, paragraphs } from "@/lib/editions";
import { requireOperatorPage } from "@/lib/operator";
import { loadResearch, parseResearchFilters, researchQuery, scoreLabel } from "@/lib/research";

export const metadata: Metadata = {
  title: "Research",
  robots: { index: false },
};

export const dynamic = "force-dynamic";

export default async function ResearchPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    publisher?: string;
    verdict?: string;
    scored?: string;
    tab?: string;
    sort?: string;
    page?: string;
  }>;
}) {
  await requireOperatorPage();
  const filters = parseResearchFilters(await searchParams);
  const research = await loadResearch(filters);
  const tabs = [
    { id: "all", label: "All" },
    { id: "kept", label: "Kept" },
    { id: "scored", label: "Scored" },
    { id: "unscored", label: "Unscored" },
  ];

  return (
    <main className="page page-wide">
      <PageIntro
        kicker="Operator"
        title="Research workspace"
        blurb="Use this page to read stored articles, scores, and explanations, and to filter by publisher, verdict, or whether a story has been scored."
      />

      {research.state === "unavailable" ? (
        <DeskState
          kicker="Articles"
          title="Research could not be read."
          detail={research.reason}
          nextStep="Check the stored articles table, then reload this page."
        />
      ) : research.state === "empty" ? (
        <DeskState
          kicker="Articles"
          title="No articles are stored yet."
          detail="When a pipeline run stores stories, they will appear here with any scores and explanations that were saved."
          nextStep="Generate a draft from the dashboard, then return here."
        />
      ) : (
        <>
          <nav className="quick-tabs" aria-label="Quick filters">
            {tabs.map((tab) => (
              <Link
                key={tab.id}
                href={`/operator/research${researchQuery(research.filters, { tab: tab.id, page: 1 })}`}
                aria-current={research.filters.tab === tab.id ? "page" : undefined}
              >
                {tab.label}
              </Link>
            ))}
          </nav>

          <form className="filter-bar" method="get">
            <input type="hidden" name="tab" value={research.filters.tab} />
            <div className="filter-fields">
              <div className="filter-field">
                <label htmlFor="q">Search</label>
                <input id="q" name="q" defaultValue={research.filters.q} placeholder="Title or publisher" />
              </div>
              <div className="filter-field">
                <label htmlFor="publisher">Publisher</label>
                <select id="publisher" name="publisher" defaultValue={research.filters.publisher}>
                  <option value="">All publishers</option>
                  {research.publishers.map((publisher) => (
                    <option key={publisher} value={publisher}>
                      {publisher}
                    </option>
                  ))}
                </select>
              </div>
              <div className="filter-field">
                <label htmlFor="verdict">Verdict</label>
                <select id="verdict" name="verdict" defaultValue={research.filters.verdict}>
                  <option value="">All verdicts</option>
                  <option value="keep">Keep</option>
                  <option value="cut">Cut</option>
                  <option value="drop">Drop</option>
                  <option value="unscored">Unscored</option>
                </select>
              </div>
              <div className="filter-field">
                <label htmlFor="sort">Sort</label>
                <select id="sort" name="sort" defaultValue={research.filters.sort}>
                  <option value="newest">Newest</option>
                  <option value="score">Score</option>
                </select>
              </div>
              <button type="submit">Apply filters</button>
            </div>
          </form>

          <section className="desk-card research-card" aria-labelledby="research-heading">
            <p className="kicker">Stored articles</p>
            <h2 id="research-heading">
              {research.matched} of {research.total} stored {research.total === 1 ? "article" : "articles"}
            </h2>
            {research.articles.length === 0 ? (
              <p className="empty-copy">No stored article matches these filters. Clear a filter and try again.</p>
            ) : (
              research.articles.map((article) => {
                const status = articleStatusLabel(article);
                const scored =
                  article.importance !== null || article.relevance !== null || article.learning !== null;
                return (
                  <article className="story research-story" key={article.article_id}>
                    <p className="dateline">
                      <span>
                        {formatLocalDateTime(article.published_at)} · {article.publisher}
                      </span>
                      <a href={article.url}>Read the original</a>
                    </p>
                    <h3>{article.title}</h3>
                    <p className="pill-row">
                      <StatusPill label={status.label} tone={status.tone} />
                    </p>
                    {scored ? (
                      <details className="score-details">
                        <summary>{scoreLabel(article)}</summary>
                        {article.reason ? <p className="lede">{article.reason}</p> : null}
                        <Explanation heading="The big picture" text={article.big_picture} />
                        <Explanation heading="In plain words" text={article.eli5} />
                        <Explanation heading="What does this mean?" text={article.what_it_means} />
                      </details>
                    ) : (
                      <p className="lede">This stored article has no score yet.</p>
                    )}
                    {article.description ? <p className="lede">{article.description}</p> : null}
                    <ResearchStudioActions
                      articleId={article.article_id}
                      title={article.title}
                      description={article.description}
                    />
                  </article>
                );
              })
            )}
            {research.pageCount > 1 ? (
              <nav className="pager" aria-label="Research pages">
                {research.filters.page > 1 ? (
                  <Link href={`/operator/research${researchQuery(research.filters, { page: research.filters.page - 1 })}`}>
                    Previous
                  </Link>
                ) : (
                  <span>Previous</span>
                )}
                <span>
                  Page {research.filters.page} of {research.pageCount}
                </span>
                {research.filters.page < research.pageCount ? (
                  <Link href={`/operator/research${researchQuery(research.filters, { page: research.filters.page + 1 })}`}>
                    Next
                  </Link>
                ) : (
                  <span>Next</span>
                )}
              </nav>
            ) : null}
          </section>
        </>
      )}
    </main>
  );
}

function Explanation({ heading, text }: { heading: string; text: string | null }) {
  const parts = paragraphs(text);
  if (parts.length === 0) {
    return null;
  }
  return (
    <section className="story-section">
      <h4>{heading}</h4>
      {parts.map((part) => (
        <p key={part}>{part}</p>
      ))}
    </section>
  );
}
