import type { Metadata } from "next";
import Link from "next/link";

import { DeskState } from "@/components/DeskState";
import { GraphView } from "@/components/GraphView";
import { PageIntro } from "@/components/PageIntro";
import { formatLocalDateTime } from "@/lib/editions";
import { loadLineageDesk } from "@/lib/lineage";
import { requireOperatorPage } from "@/lib/operator";

export const metadata: Metadata = {
  title: "Stored lineage",
  robots: { index: false },
};

export const dynamic = "force-dynamic";

export default async function OperatorLineagePage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; edition?: string; publisher?: string; q?: string }>;
}) {
  await requireOperatorPage();
  const params = await searchParams;
  const view = params.view === "graph" ? "graph" : "table";
  const edition = (params.edition ?? "").trim();
  const publisher = (params.publisher ?? "").trim();
  const q = (params.q ?? "").trim().toLowerCase();
  const lineage = await loadLineageDesk();

  const groups =
    lineage.state === "ready"
      ? lineage.groups
          .filter((group) => !edition || group.editionId === edition)
          .map((group) => ({
            ...group,
            stories: group.stories.filter((story) => {
              if (publisher && story.publisher !== publisher) {
                return false;
              }
              if (q && !`${story.title} ${story.publisher}`.toLowerCase().includes(q)) {
                return false;
              }
              return true;
            }),
          }))
          .filter((group) => group.stories.length > 0 || (!publisher && !q))
      : [];

  const visibleIds = new Set(groups.flatMap((group) => [group.editionId, ...group.stories.map((story) => story.articleId)]));
  const nodes =
    lineage.state === "ready"
      ? uniqueNodes(lineage.edges).filter((node) => {
          if (node.kind === "pipeline_run") {
            return true;
          }
          if (node.kind === "newsletter_edition") {
            return visibleIds.has(node.sourceKey);
          }
          if (node.kind === "article") {
            return visibleIds.has(node.sourceKey);
          }
          return true;
        })
      : [];
  const nodeIds = new Set(nodes.map((node) => node.id));
  const edges =
    lineage.state === "ready"
      ? lineage.edges
          .filter((edge) => nodeIds.has(edge.from.itemId) && nodeIds.has(edge.to.itemId))
          .map((edge) => ({
            id: edge.id,
            relation: edge.relation,
            from: edge.from.itemId,
            to: edge.to.itemId,
          }))
      : [];

  const query = new URLSearchParams();
  if (edition) query.set("edition", edition);
  if (publisher) query.set("publisher", publisher);
  if (q) query.set("q", params.q ?? "");
  const tableHref = `/operator/lineage?${new URLSearchParams({ ...Object.fromEntries(query), view: "table" }).toString()}`;
  const graphHref = `/operator/lineage?${new URLSearchParams({ ...Object.fromEntries(query), view: "graph" }).toString()}`;

  return (
    <main className="page page-wide">
      <PageIntro
        kicker="Operator"
        title="Stored lineage"
        blurb="Use this page to read stored links as a table or a graph. Both views use the same rows. A missing object leaves a gap."
      />

      <div className="view-toggle" role="tablist" aria-label="Lineage view">
        <Link href={tableHref} role="tab" aria-selected={view === "table"} className={view === "table" ? "is-active" : ""}>
          Table
        </Link>
        <Link href={graphHref} role="tab" aria-selected={view === "graph"} className={view === "graph" ? "is-active" : ""}>
          Graph
        </Link>
      </div>

      {lineage.state === "ready" ? (
        <>
          <form className="filter-bar" method="get">
            <input type="hidden" name="view" value={view} />
            <div className="filter-fields">
              <div className="filter-field">
                <label htmlFor="q">Search</label>
                <input id="q" name="q" defaultValue={params.q ?? ""} placeholder="Story or publisher" />
              </div>
              <div className="filter-field">
                <label htmlFor="edition">Edition</label>
                <select id="edition" name="edition" defaultValue={edition}>
                  <option value="">All editions</option>
                  {lineage.editions.map((item) => (
                    <option key={item.id} value={item.id}>
                      {formatLocalDateTime(item.label)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="filter-field">
                <label htmlFor="publisher">Publisher</label>
                <select id="publisher" name="publisher" defaultValue={publisher}>
                  <option value="">All publishers</option>
                  {lineage.publishers.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
              <button type="submit">Apply filters</button>
            </div>
          </form>

          {view === "graph" ? (
            <section className="desk-card" aria-labelledby="graph-heading">
              <p className="kicker">Stored connections</p>
              <h2 id="graph-heading">
                {nodes.length} nodes · {edges.length} links
              </h2>
              <GraphView
                nodes={nodes.map((node) => ({ id: node.id, kind: node.kind, label: node.label }))}
                edges={edges}
              />
            </section>
          ) : (
            <section className="desk-card" aria-labelledby="lineage-heading">
              <p className="kicker">Relationships</p>
              <h2 id="lineage-heading">Stories by edition</h2>
              {groups.map((group) => (
                <details className="lineage-group" key={group.editionId} open>
                  <summary>
                    {formatLocalDateTime(group.stamp)}
                    {group.runLabel ? ` · Run ${formatLocalDateTime(group.runLabel)}` : " · No stored run"}
                    {` · ${group.trigger}`}
                  </summary>
                  <div className="lineage-table-wrap">
                    <table className="lineage-table">
                      <thead>
                        <tr>
                          <th>Story</th>
                          <th>Publisher</th>
                          <th>Score</th>
                          <th>Verdict</th>
                          <th>Also in</th>
                          <th>Original</th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.stories.map((story) => (
                          <tr key={story.articleId}>
                            <td>{story.title}</td>
                            <td>{story.publisher}</td>
                            <td>{story.score}</td>
                            <td>
                              {story.verdict === "keep"
                                ? "Kept"
                                : story.verdict === "cut"
                                  ? "Cut"
                                  : story.verdict === "drop"
                                    ? "Drop"
                                    : story.verdict}
                            </td>
                            <td>
                              {story.alsoIn.length > 0
                                ? story.alsoIn.map((stamp) => formatLocalDateTime(stamp)).join(", ")
                                : "—"}
                            </td>
                            <td>
                              {story.url ? <a href={story.url}>Read the original</a> : "No link stored"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              ))}
            </section>
          )}
        </>
      ) : (
        <DeskState
          kicker="Relationships"
          title={lineage.state === "empty" ? "No stored relationships yet." : "Lineage could not be read."}
          detail={
            lineage.state === "empty"
              ? "When a run produces an edition, or an edition includes a stored article, those links will appear here."
              : lineage.reason
          }
          nextStep={
            lineage.state === "empty"
              ? "Wait for a stored run and edition, then reload this page."
              : "Check the lineage tables, then reload this page."
          }
        />
      )}
    </main>
  );
}

function uniqueNodes(
  edges: {
    from: { itemId: string; kind: string; sourceKey: string; label: string };
    to: { itemId: string; kind: string; sourceKey: string; label: string };
  }[],
) {
  const nodes = new Map<string, { id: string; kind: string; sourceKey: string; label: string }>();
  for (const edge of edges) {
    nodes.set(edge.from.itemId, {
      id: edge.from.itemId,
      kind: edge.from.kind,
      sourceKey: edge.from.sourceKey,
      label: edge.from.label,
    });
    nodes.set(edge.to.itemId, {
      id: edge.to.itemId,
      kind: edge.to.kind,
      sourceKey: edge.to.sourceKey,
      label: edge.to.label,
    });
  }
  return [...nodes.values()];
}
