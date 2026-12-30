import type { Metadata } from "next";
import Link from "next/link";

import { DeskState } from "@/components/DeskState";
import { GraphView } from "@/components/GraphView";
import { PageIntro } from "@/components/PageIntro";
import { StatusPill } from "@/components/StatusPill";
import { loadArchiveDesk } from "@/lib/archive";
import { formatLocalDateTime } from "@/lib/editions";
import { loadLineage } from "@/lib/lineage";
import { requireOperatorPage } from "@/lib/operator";
import { listStudioObjects, supabaseConfig } from "@/lib/supabase";

export const metadata: Metadata = {
  title: "Letters",
  robots: { index: false },
};

export const dynamic = "force-dynamic";

export default async function LettersPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; edition?: string }>;
}) {
  await requireOperatorPage();
  const params = await searchParams;
  const view = params.view === "graph" ? "graph" : "list";
  const editionFilter = (params.edition ?? "").trim();
  const archive = await loadArchiveDesk();
  const lineage = await loadLineage();

  const editions = archive.state === "ready" ? archive.editions : [];
  const selected =
    editions.find((edition) => edition.id === editionFilter) ??
    editions.find((edition) => edition.sent_at) ??
    editions[0] ??
    null;

  const query = new URLSearchParams();
  if (selected) query.set("edition", selected.id);
  const listHref = `/operator/letters?${new URLSearchParams({ ...Object.fromEntries(query), view: "list" }).toString()}`;
  const graphHref = `/operator/letters?${new URLSearchParams({ ...Object.fromEntries(query), view: "graph" }).toString()}`;

  const graph = await letterGraph(selected?.id ?? null, selected?.article_ids ?? [], lineage);

  return (
    <main className="page page-wide">
      <PageIntro
        kicker="Operator"
        title="Letters"
        blurb="Use this page to open stored Sunday letters and see how those stories branched into studio pieces. The graph only draws stored links."
      />

      <div className="view-toggle" role="tablist" aria-label="Letters view">
        <Link href={listHref} role="tab" aria-selected={view === "list"} className={view === "list" ? "is-active" : ""}>
          Letters
        </Link>
        <Link href={graphHref} role="tab" aria-selected={view === "graph"} className={view === "graph" ? "is-active" : ""}>
          Graph
        </Link>
      </div>

      {archive.state === "ready" ? (
        <>
          {archive.latestSent ? (
            <p className="desk-copy">
              Latest sent letter: {formatLocalDateTime(archive.latestSent.sent_at)}.{" "}
              <Link className="quiet-link" href={`/operator/letters/${archive.latestSent.id}`}>
                Open that stored letter
              </Link>
            </p>
          ) : (
            <p className="desk-copy">No stored letter has been marked sent yet.</p>
          )}

          {view === "graph" ? (
            <section className="desk-card" aria-labelledby="graph-heading">
              <p className="kicker">Story branches</p>
              <h2 id="graph-heading">
                {selected
                  ? `${formatLocalDateTime(selected.sent_at ?? selected.created_at)} · ${graph.nodes.length} nodes · ${graph.edges.length} links`
                  : "No letter selected"}
              </h2>
              <p className="desk-copy">
                This graph follows one stored letter: the run that produced it, the stories it
                included, and any studio pieces derived from those stories.
              </p>
              {editions.length > 1 ? (
                <form className="filter-bar" method="get">
                  <input type="hidden" name="view" value="graph" />
                  <div className="filter-fields">
                    <div className="filter-field">
                      <label htmlFor="edition">Letter</label>
                      <select id="edition" name="edition" defaultValue={selected?.id ?? ""}>
                        {editions.map((edition) => (
                          <option key={edition.id} value={edition.id}>
                            {formatLocalDateTime(edition.sent_at ?? edition.created_at)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button type="submit">Show this letter</button>
                  </div>
                </form>
              ) : null}
              {graph.nodes.length > 0 ? (
                <GraphView nodes={graph.nodes} edges={graph.edges} />
              ) : (
                <p className="empty-copy">
                  {lineage.state === "unavailable"
                    ? lineage.reason
                    : "No stored links are available for this letter yet."}
                </p>
              )}
            </section>
          ) : (
            <section className="desk-card" aria-labelledby="letters-heading">
              <p className="kicker">Stored letters</p>
              <h2 id="letters-heading">
                {editions.length} stored {editions.length === 1 ? "letter" : "letters"}
              </h2>
              <ul className="archive-list">
                {editions.map((edition) => (
                  <li key={edition.id}>
                    <p className="item-title">
                      <Link className="quiet-link" href={`/operator/letters/${edition.id}`}>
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
                    <p className="desk-copy">
                      <Link
                        className="quiet-link"
                        href={`/operator/letters?view=graph&edition=${edition.id}`}
                      >
                        See how these stories branched
                      </Link>
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : (
        <DeskState
          kicker="Stored letters"
          title={archive.state === "empty" ? "No letter is stored yet." : "The letters could not be read."}
          detail={
            archive.state === "empty"
              ? "When a run saves a newsletter edition, it will appear here. Nothing on this page is a sample issue."
              : archive.reason
          }
          nextStep={
            archive.state === "empty"
              ? "Generate a draft from the dashboard, then return here."
              : "Check the stored editions table, then reload this page."
          }
        />
      )}
    </main>
  );
}

async function letterGraph(
  editionId: string | null,
  articleIds: string[],
  lineage: Awaited<ReturnType<typeof loadLineage>>,
) {
  if (!editionId || lineage.state !== "ready") {
    return { nodes: [], edges: [] };
  }

  const config = supabaseConfig();
  let studioIds = new Set<string>();
  if (config) {
    try {
      const studio = await listStudioObjects(config);
      const articleSet = new Set(articleIds);
      const fromLetter = studio.filter((item) => articleSet.has(item.source_article_id));
      studioIds = new Set(fromLetter.map((item) => item.id));
      let grew = true;
      while (grew) {
        grew = false;
        for (const item of studio) {
          if (item.parent_id && studioIds.has(item.parent_id) && !studioIds.has(item.id)) {
            studioIds.add(item.id);
            grew = true;
          }
        }
      }
    } catch {
      studioIds = new Set();
    }
  }

  const articleSet = new Set(articleIds);
  const edges = lineage.edges.filter((edge) => {
    const ends = [edge.from, edge.to];
    return ends.every((node) => {
      if (node.kind === "newsletter_edition") {
        return node.sourceKey === editionId;
      }
      if (node.kind === "pipeline_run") {
        return lineage.edges.some(
          (item) =>
            item.relation === "produced" &&
            item.to.kind === "newsletter_edition" &&
            item.to.sourceKey === editionId &&
            item.from.sourceKey === node.sourceKey,
        );
      }
      if (node.kind === "article") {
        return articleSet.has(node.sourceKey);
      }
      return studioIds.has(node.sourceKey);
    });
  });

  const nodes = new Map<string, { id: string; kind: string; label: string }>();
  for (const edge of edges) {
    nodes.set(edge.from.itemId, { id: edge.from.itemId, kind: edge.from.kind, label: edge.from.label });
    nodes.set(edge.to.itemId, { id: edge.to.itemId, kind: edge.to.kind, label: edge.to.label });
  }

  return {
    nodes: [...nodes.values()],
    edges: edges.map((edge) => ({
      id: edge.id,
      relation: edge.relation,
      from: edge.from.itemId,
      to: edge.to.itemId,
    })),
  };
}
