// Server-only lineage reads and writes. An edge is stored only when both
// ends already exist as articles, pipeline runs, or newsletter editions.

import {
  articleExists,
  articlesByIds,
  contentItemBySource,
  editionsByIds,
  insertContentItem,
  insertContentRelationship,
  listContentItems,
  listContentRelationships,
  newsletterEditionExists,
  pipelineRunExists,
  pipelineRunsByIds,
  supabaseConfig,
  type ArticleRow,
  type Config,
  type ContentItemRow,
  type ContentRelationshipRow,
  type EditionLineageRow,
  type PipelineRunLineageRow,
} from "@/lib/supabase";

export type ContentKind = ContentItemRow["kind"];
export type LineageRelation = ContentRelationshipRow["relation"];

export type LineageEnd = {
  kind: ContentKind;
  sourceKey: string;
};

export type LineageNode = LineageEnd & {
  itemId: string;
  label: string;
};

export type LineageEdge = {
  id: string;
  relation: LineageRelation;
  from: LineageNode;
  to: LineageNode;
};

export type LineageTrace = {
  edition: LineageNode;
  producedBy: LineageNode | null;
  articles: LineageNode[];
};

const KINDS = new Set<ContentKind>(["article", "pipeline_run", "newsletter_edition"]);
const RELATIONS = new Set<LineageRelation>(["produced", "included"]);

export function bothEndsExist(
  from: LineageEnd | null | undefined,
  to: LineageEnd | null | undefined,
): boolean {
  return Boolean(from?.kind && from.sourceKey && to?.kind && to.sourceKey);
}

export function refuseEdgeWithoutBothEnds(
  from: LineageEnd | null | undefined,
  to: LineageEnd | null | undefined,
): void {
  if (!bothEndsExist(from, to)) {
    throw new Error("A relationship needs both ends.");
  }
}

export async function sourceExists(config: Config, end: LineageEnd): Promise<boolean> {
  if (!KINDS.has(end.kind) || !end.sourceKey) {
    return false;
  }
  if (end.kind === "article") {
    return articleExists(config, end.sourceKey);
  }
  if (end.kind === "pipeline_run") {
    return pipelineRunExists(config, end.sourceKey);
  }
  return newsletterEditionExists(config, end.sourceKey);
}

async function ensureItem(config: Config, end: LineageEnd): Promise<ContentItemRow> {
  const existing = await contentItemBySource(config, end.kind, end.sourceKey);
  if (existing) {
    return existing;
  }
  return insertContentItem(config, end.kind, end.sourceKey);
}

export async function recordRelationship(
  config: Config,
  from: LineageEnd | null | undefined,
  to: LineageEnd | null | undefined,
  relation: LineageRelation,
): Promise<ContentRelationshipRow> {
  refuseEdgeWithoutBothEnds(from, to);
  if (!from || !to) {
    throw new Error("A relationship needs both ends.");
  }
  if (!RELATIONS.has(relation)) {
    throw new Error("That relationship type is not stored.");
  }
  const [fromPresent, toPresent] = await Promise.all([
    sourceExists(config, from),
    sourceExists(config, to),
  ]);
  if (!fromPresent || !toPresent) {
    throw new Error("A relationship needs both ends.");
  }
  const [fromItem, toItem] = await Promise.all([ensureItem(config, from), ensureItem(config, to)]);
  return insertContentRelationship(config, fromItem.id, toItem.id, relation);
}

function labelFor(
  item: ContentItemRow,
  articles: Map<string, ArticleRow>,
  runs: Map<string, PipelineRunLineageRow>,
  editions: Map<string, EditionLineageRow>,
): string | null {
  if (item.kind === "article") {
    return articles.get(item.source_key)?.title ?? null;
  }
  if (item.kind === "pipeline_run") {
    const run = runs.get(item.source_key);
    return run ? `Run ${run.started_at}` : null;
  }
  const edition = editions.get(item.source_key);
  if (!edition) {
    return null;
  }
  return edition.sent_at ? `Edition ${edition.sent_at}` : `Edition ${edition.created_at}`;
}

export async function loadLineage(): Promise<
  | { state: "ready"; edges: LineageEdge[]; traces: LineageTrace[] }
  | { state: "empty" }
  | { state: "unavailable"; reason: string }
> {
  const config = supabaseConfig();
  if (!config) {
    return { state: "unavailable", reason: "Lineage is not connected on this server." };
  }

  try {
    const [items, relationships] = await Promise.all([
      listContentItems(config),
      listContentRelationships(config),
    ]);
    if (relationships.length === 0) {
      return { state: "empty" };
    }

    const byId = new Map(items.map((item) => [item.id, item]));
    const articleIds = items.filter((item) => item.kind === "article").map((item) => item.source_key);
    const runIds = items
      .filter((item) => item.kind === "pipeline_run")
      .map((item) => item.source_key);
    const editionIds = items
      .filter((item) => item.kind === "newsletter_edition")
      .map((item) => item.source_key);

    const [articles, runs, editions] = await Promise.all([
      articlesByIds(config, articleIds),
      pipelineRunsByIds(config, runIds),
      editionsByIds(config, editionIds),
    ]);
    const articleMap = new Map(articles.map((row) => [row.article_id, row]));
    const runMap = new Map(runs.map((row) => [row.id, row]));
    const editionMap = new Map(editions.map((row) => [row.id, row]));

    const edges: LineageEdge[] = [];
    for (const relationship of relationships) {
      const fromItem = byId.get(relationship.from_item_id);
      const toItem = byId.get(relationship.to_item_id);
      if (!fromItem || !toItem) {
        continue;
      }
      const fromLabel = labelFor(fromItem, articleMap, runMap, editionMap);
      const toLabel = labelFor(toItem, articleMap, runMap, editionMap);
      if (!fromLabel || !toLabel) {
        continue;
      }
      edges.push({
        id: relationship.id,
        relation: relationship.relation,
        from: {
          itemId: fromItem.id,
          kind: fromItem.kind,
          sourceKey: fromItem.source_key,
          label: fromLabel,
        },
        to: {
          itemId: toItem.id,
          kind: toItem.kind,
          sourceKey: toItem.source_key,
          label: toLabel,
        },
      });
    }

    if (edges.length === 0) {
      return { state: "empty" };
    }

    const traces = tracesFromEdges(edges);
    return { state: "ready", edges, traces };
  } catch {
    return {
      state: "unavailable",
      reason: "Stored lineage could not be read. The relationship tables may not be applied yet.",
    };
  }
}

function tracesFromEdges(edges: LineageEdge[]): LineageTrace[] {
  const editions = new Map<string, LineageTrace>();

  for (const edge of edges) {
    if (edge.relation === "produced" && edge.to.kind === "newsletter_edition") {
      const current = editions.get(edge.to.sourceKey) ?? {
        edition: edge.to,
        producedBy: null,
        articles: [],
      };
      current.producedBy = edge.from;
      editions.set(edge.to.sourceKey, current);
    }
    if (edge.relation === "included" && edge.to.kind === "newsletter_edition") {
      const current = editions.get(edge.to.sourceKey) ?? {
        edition: edge.to,
        producedBy: null,
        articles: [],
      };
      if (!current.articles.some((article) => article.sourceKey === edge.from.sourceKey)) {
        current.articles.push(edge.from);
      }
      editions.set(edge.to.sourceKey, current);
    }
  }

  return [...editions.values()];
}
