import { formatLocalDateTime } from "@/lib/editions";
import {
  articlesByIds,
  latestEdition,
  latestPipelineRun,
  latestSentEdition,
  listContentRelationships,
  listEditions,
  listResearchArticles,
  listStudioObjects,
  supabaseConfig,
  type ArticleRow,
  type EditionListRow,
  type PipelineRunRow,
  type ResearchArticleRow,
  type StudioObjectRow,
} from "@/lib/supabase";

export type ReviewItem = {
  id: string;
  title: string;
  detail: string;
  href: string;
  action?: string;
};

export type CountValue = { state: "ready"; value: number } | { state: "failed"; reason: string };

export type DashboardCounts = {
  articles: CountValue;
  scored: CountValue;
  kept: CountValue;
  editions: CountValue;
  relationships: CountValue;
  studio: CountValue;
};

export type DashboardLoad =
  | {
      state: "ready";
      run: PipelineRunRow | null;
      edition: EditionListRow | null;
      editionStories: ArticleRow[];
      sentEdition: EditionListRow | null;
      articles: ResearchArticleRow[];
      review: ReviewItem[];
      counts: DashboardCounts;
      funnel: {
        collected: CountValue;
        scored: CountValue;
        kept: CountValue;
        inLatestEdition: CountValue;
      };
      verdicts: {
        kept: number;
        dropped: number;
        cut: number;
        unscored: number;
      };
      studioBoard: {
        total: number;
        kinds: { brief: number; concept: number; draft: number };
        platforms: { id: string; label: string; count: number }[];
      } | null;
    }
  | { state: "empty" }
  | { state: "unavailable"; reason: string };

function readyCount(value: number): CountValue {
  return { state: "ready", value };
}

function failedCount(reason: string): CountValue {
  return { state: "failed", reason };
}

export async function loadDashboard(): Promise<DashboardLoad> {
  const config = supabaseConfig();
  if (!config) {
    return { state: "unavailable", reason: "The dashboard is not connected on this server." };
  }

  try {
    const [run, edition, sentEdition, articles, editions] = await Promise.all([
      latestPipelineRun(config),
      latestEdition(config),
      latestSentEdition(config),
      listResearchArticles(config),
      listEditions(config),
    ]);

    let studio: StudioObjectRow[] | null = [];
    let studioCount: CountValue = readyCount(0);
    try {
      studio = await listStudioObjects(config);
      studioCount = readyCount(studio.length);
    } catch {
      studio = null;
      studioCount = failedCount("Studio objects could not be read.");
    }

    let relationships: CountValue = readyCount(0);
    try {
      relationships = readyCount((await listContentRelationships(config)).length);
    } catch {
      relationships = failedCount("Stored links could not be read.");
    }

    if (!run && !edition && articles.length === 0 && studioCount.state === "ready" && studioCount.value === 0) {
      return { state: "empty" };
    }

    const scored = articles.filter(
      (article) =>
        article.importance !== null || article.relevance !== null || article.learning !== null,
    ).length;
    const kept = articles.filter((article) => article.verdict === "keep").length;
    const dropped = articles.filter((article) => article.verdict === "drop").length;
    const cut = articles.filter((article) => article.verdict === "cut").length;
    const unscored = articles.filter(
      (article) => article.importance === null && article.relevance === null && article.learning === null,
    ).length;
    const editionStories = edition ? await articlesByIds(config, edition.article_ids) : [];

    return {
      state: "ready",
      run,
      edition,
      editionStories,
      sentEdition,
      articles: articles.slice(0, 6),
      review: reviewFromFacts({ run, edition, articles, studio: studio ?? [] }),
      counts: {
        articles: readyCount(articles.length),
        scored: readyCount(scored),
        kept: readyCount(kept),
        editions: readyCount(editions.length),
        relationships,
        studio: studioCount,
      },
      funnel: {
        collected: readyCount(articles.length),
        scored: readyCount(scored),
        kept: readyCount(kept),
        inLatestEdition: edition
          ? readyCount(edition.article_ids.length)
          : readyCount(0),
      },
      verdicts: { kept, dropped, cut, unscored },
      studioBoard: studio
        ? {
            total: studio.length,
            kinds: {
              brief: studio.filter((item) => item.kind === "brief").length,
              concept: studio.filter((item) => item.kind === "concept").length,
              draft: studio.filter((item) => item.kind === "draft").length,
            },
            platforms: [
              { id: "tiktok", label: "TikTok", count: studio.filter((item) => item.platform === "tiktok").length },
              { id: "x", label: "X", count: studio.filter((item) => item.platform === "x").length },
              { id: "medium", label: "Medium", count: studio.filter((item) => item.platform === "medium").length },
              { id: "pinterest", label: "Pinterest", count: studio.filter((item) => item.platform === "pinterest").length },
              { id: "github", label: "GitHub", count: studio.filter((item) => item.platform === "github").length },
              {
                id: "newsletter",
                label: "Newsletter",
                count: studio.filter((item) => item.platform === "newsletter").length,
              },
            ],
          }
        : null,
    };
  } catch {
    return { state: "unavailable", reason: "Stored dashboard rows could not be read." };
  }
}

function reviewFromFacts({
  run,
  edition,
  articles,
  studio,
}: {
  run: PipelineRunRow | null;
  edition: EditionListRow | null;
  articles: ResearchArticleRow[];
  studio: StudioObjectRow[];
}): ReviewItem[] {
  const items: ReviewItem[] = [];

  if (run?.status === "failed") {
    items.push({
      id: `run-${run.id}`,
      title: "The latest run failed",
      detail: run.error_text || "The stored run closed as failed.",
      href: "/operator",
    });
  }

  if (edition && !edition.sent_at) {
    items.push({
      id: `edition-${edition.id}`,
      title: "An edition is stored and not sent",
      detail: `Stored ${formatLocalDateTime(edition.created_at)}. Mail has not gone out.`,
      href: `/operator/letters/${edition.id}`,
    });
  }

  const unscored = articles.filter(
    (article) => article.importance === null && article.relevance === null && article.learning === null,
  ).length;
  if (unscored > 0) {
    items.push({
      id: "unscored-articles",
      title: `${unscored} stored ${unscored === 1 ? "article has" : "articles have"} no score`,
      detail: "These rows exist. A later run can fill importance, relevance, and learning.",
      href: "/operator/research?tab=unscored",
      action: "View unscored",
    });
  }

  const kept = articles.filter((article) => article.verdict === "keep");
  if (kept.length > 0) {
    items.push({
      id: "kept-articles",
      title: `${kept.length} stored ${kept.length === 1 ? "article is" : "articles are"} marked keep`,
      detail: "These are the scored stories the pipeline kept. They are not studio drafts.",
      href: "/operator/research?tab=kept",
      action: "View kept",
    });
  }

  const reviewStudio = studio.filter((item) => item.status === "review");
  if (reviewStudio.length > 0) {
    items.push({
      id: "studio-review",
      title: `${reviewStudio.length} studio ${reviewStudio.length === 1 ? "object is" : "objects are"} waiting for review`,
      detail: "These rows were stored in Content Studio. Nothing here is published.",
      href: "/operator/studio",
    });
  }

  return items;
}
