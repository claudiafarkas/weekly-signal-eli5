import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { formatLongDate } from "@/lib/editions";
import { loadLineage, type LineageNode } from "@/lib/lineage";
import {
  OPERATOR_COOKIE,
  operatorCookieIsValid,
  operatorSecrets,
} from "@/lib/operator";

export const metadata: Metadata = {
  title: "Stored lineage",
  robots: { index: false },
};

export const dynamic = "force-dynamic";

export default async function OperatorLineagePage() {
  const secrets = operatorSecrets();
  const jar = await cookies();
  const allowed = secrets
    ? await operatorCookieIsValid(jar.get(OPERATOR_COOKIE)?.value, secrets.session)
    : false;
  if (!allowed) {
    redirect("/operator/login");
  }

  const lineage = await loadLineage();

  return (
    <main className="page narrow">
      <p className="kicker">Operator</p>
      <h1>Stored lineage</h1>
      <p className="promise">
        This list is the stored links between articles, pipeline runs, and
        newsletter editions. A missing object leaves a gap. Nothing here is a
        sample graph.
      </p>
      <p className="desk-copy">
        <Link href="/operator">Back to the desk</Link>
      </p>

      {lineage.state === "ready" ? (
        <section className="desk-card" aria-labelledby="lineage-heading">
          <p className="kicker">Relationships</p>
          <h2 id="lineage-heading">From source to edition</h2>
          {lineage.traces.map((trace) => (
            <article className="lineage-trace" key={trace.edition.sourceKey}>
              <h3>{formatNode(trace.edition)}</h3>
              {trace.producedBy ? (
                <p className="desk-copy">
                  {formatNode(trace.producedBy)} produced this edition.
                </p>
              ) : (
                <p className="desk-copy">No stored run is linked to this edition.</p>
              )}
              {trace.articles.length > 0 ? (
                <ul className="lineage-list">
                  {trace.articles.map((article) => (
                    <li key={article.sourceKey}>
                      {formatNode(article)} included in this edition.
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="desk-copy">No stored article is linked to this edition.</p>
              )}
            </article>
          ))}
          <ol className="lineage-edges">
            {lineage.edges.map((edge) => (
              <li key={edge.id}>
                {formatNode(edge.from)} {edge.relation} {formatNode(edge.to)}
              </li>
            ))}
          </ol>
        </section>
      ) : (
        <section className="desk-card" aria-labelledby="lineage-heading">
          <p className="kicker">Relationships</p>
          <h2 id="lineage-heading">
            {lineage.state === "empty"
              ? "No stored relationships yet."
              : "Lineage is quiet."}
          </h2>
          <p className="empty-copy">
            {lineage.state === "empty"
              ? "When a pipeline run produces an edition, or an edition includes a stored article, those links will appear here."
              : lineage.reason}
          </p>
        </section>
      )}
    </main>
  );
}

function formatNode(node: LineageNode): string {
  if (node.kind === "article") {
    return node.label;
  }
  if (node.kind === "pipeline_run") {
    const stamp = node.label.replace(/^Run /, "");
    return `Run of ${formatLongDate(stamp)}`;
  }
  const stamp = node.label.replace(/^Edition /, "");
  return `Edition of ${formatLongDate(stamp)}`;
}
