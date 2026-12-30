// Server-only lineage reads and writes. An edge is stored only when both
// ends already exist as articles, pipeline runs, newsletter editions, or
// studio objects.

import { formatLocalDateTime } from "@/lib/editions";
import {
  articleExists,
  articlesByIds,
  contentItemBySource,
  editionsByIds,
  insertContentItem,
  insertContentRelationship,
  listContentItems,
  listContentRelationships,
  listEditions,
  listResearchArticles,
  newsletterEditionExists,
  pipelineRunExists,
  pipelineRunsByIds,
  studioObjectExists,
  studioObjectsByIds,
  supabaseConfig,
  type ArticleRow,
  type Config,
  type ContentItemRow,
  type ContentRelationshipRow,
  type EditionLineageRow,
  type PipelineRunLineageRow,
  type ResearchArticleRow,
  type StudioObjectRow,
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

const KINDS = new Set<ContentKind>([
  "article",
  "pipeline_run",
  "newsletter_edition",
  "brief",
  "concept",
  "draft",
]);
const RELATIONS = new Set<LineageRelation>(["produced", "included", "derived"]);
const STUDIO_KINDS = new Set<ContentKind>(["brief", "concept", "draft"]);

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
  if (end.kind === "newsletter_edition") {
    return newsletterEditionExists(config, end.sourceKey);
  }
  if (STUDIO_KINDS.has(end.kind)) {
    return studioObjectExists(config, end.sourceKey);
  }
  return false;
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
  studio: Map<string, StudioObjectRow>,
): string | null {
  if (item.kind === "article") {
    return articles.get(item.source_key)?.title ?? null;
  }
  if (item.kind === "pipeline_run") {
    const run = runs.get(item.source_key);
    return run ? `Run ${formatLocalDateTime(run.started_at)}` : null;
  }
  if (STUDIO_KINDS.has(item.kind)) {
    const object = studio.get(item.source_key);
    return object ? object.title : null;
  }
  const edition = editions.get(item.source_key);
  if (!edition) {
    return null;
  }
  return edition.sent_at
    ? `Edition ${formatLocalDateTime(edition.sent_at)}`
    : `Edition ${formatLocalDateTime(edition.created_at)}`;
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
    const studioIds = items
      .filter((item) => STUDIO_KINDS.has(item.kind))
      .map((item) => item.source_key);

    const [articles, runs, editions, studio] = await Promise.all([
      articlesByIds(config, articleIds),
      pipelineRunsByIds(config, runIds),
      editionsByIds(config, editionIds),
      studioIds.length > 0 ? studioObjectsByIds(config, studioIds) : Promise.resolve([]),
    ]);
    const articleMap = new Map(articles.map((row) => [row.article_id, row]));
    const runMap = new Map(runs.map((row) => [row.id, row]));
    const editionMap = new Map(editions.map((row) => [row.id, row]));
    const studioMap = new Map(studio.map((row) => [row.id, row]));

    const edges: LineageEdge[] = [];
    for (const relationship of relationships) {
      const fromItem = byId.get(relationship.from_item_id);
      const toItem = byId.get(relationship.to_item_id);
      if (!fromItem || !toItem) {
        continue;
      }
      const fromLabel = labelFor(fromItem, articleMap, runMap, editionMap, studioMap);
      const toLabel = labelFor(toItem, articleMap, runMap, editionMap, studioMap);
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

export type LineageStoryRow = {
  articleId: string;
  title: string;
  publisher: string;
  score: string;
  verdict: string;
  alsoIn: string[];
  url: string;
};

export type LineageGroup = {
  editionId: string;
  label: string;
  stamp: string;
  runLabel: string;
  trigger: string;
  stories: LineageStoryRow[];
};

export type LineageDeskLoad =
  | {
      state: "ready";
      edges: LineageEdge[];
      groups: LineageGroup[];
      editions: { id: string; label: string }[];
      publishers: string[];
    }
  | { state: "empty" }
  | { state: "unavailable"; reason: string };

export async function loadLineageDesk(): Promise<LineageDeskLoad> {
  const lineage = await loadLineage();
  if (lineage.state !== "ready") {
    return lineage;
  }

  const config = supabaseConfig();
  if (!config) {
    return { state: "unavailable", reason: "Lineage is not connected on this server." };
  }

  try {
    const [articles, editions] = await Promise.all([listResearchArticles(config), listEditions(config)]);
    const articleMap = new Map(articles.map((article) => [article.article_id, article]));
    const editionMap = new Map(editions.map((edition) => [edition.id, edition]));
    const runIds = [
      ...new Set(editions.map((edition) => edition.pipeline_run_id).filter((id): id is string => Boolean(id))),
    ];
    const runs = await pipelineRunsByIds(config, runIds);
    const runMap = new Map(runs.map((run) => [run.id, run]));

    const editionsByArticle = new Map<string, string[]>();
    for (const edition of editions) {
      const stamp = edition.sent_at ?? edition.created_at;
      for (const articleId of edition.article_ids) {
        const current = editionsByArticle.get(articleId) ?? [];
        current.push(stamp);
        editionsByArticle.set(articleId, current);
      }
    }

    const groups: LineageGroup[] = lineage.traces.map((trace) => {
      const edition = editionMap.get(trace.edition.sourceKey);
      const run = edition?.pipeline_run_id ? runMap.get(edition.pipeline_run_id) : undefined;
      const stamp = edition?.sent_at ?? edition?.created_at ?? trace.edition.label.replace(/^Edition /, "");
      return {
        editionId: trace.edition.sourceKey,
        label: trace.edition.label,
        stamp,
        runLabel: run ? run.started_at : "",
        trigger: run?.trigger ?? "unknown",
        stories: trace.articles.map((node) => storyRow(node.sourceKey, articleMap, editionsByArticle, stamp)),
      };
    });

    return {
      state: "ready",
      edges: lineage.edges,
      groups,
      editions: groups.map((group) => ({ id: group.editionId, label: group.stamp })),
      publishers: [...new Set(articles.map((article) => article.publisher))].sort(),
    };
  } catch {
    return { state: "unavailable", reason: "Stored lineage details could not be read." };
  }
}

function storyRow(
  articleId: string,
  articles: Map<string, ResearchArticleRow>,
  editionsByArticle: Map<string, string[]>,
  currentStamp: string,
): LineageStoryRow {
  const article = articles.get(articleId);
  const scored =
    article &&
    (article.importance !== null || article.relevance !== null || article.learning !== null);
  return {
    articleId,
    title: article?.title ?? "The source article is no longer stored.",
    publisher: article?.publisher ?? "Unknown publisher",
    score: scored
      ? `${article?.importance ?? "–"}/${article?.relevance ?? "–"}/${article?.learning ?? "–"}`
      : "Unscored",
    verdict: article?.verdict ?? "Unscored",
    alsoIn: (editionsByArticle.get(articleId) ?? []).filter((stamp) => stamp !== currentStamp),
    url: article?.url ?? "",
  };
}
