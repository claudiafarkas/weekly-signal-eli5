import {
  listResearchArticles,
  supabaseConfig,
  type ResearchArticleRow,
} from "@/lib/supabase";

export type ResearchFilters = {
  q: string;
  publisher: string;
  verdict: string;
  scored: string;
  tab: string;
  sort: string;
  page: number;
};

export type ResearchResult =
  | {
      state: "ready";
      articles: ResearchArticleRow[];
      publishers: string[];
      filters: ResearchFilters;
      total: number;
      matched: number;
      pageCount: number;
    }
  | { state: "empty"; filters: ResearchFilters }
  | { state: "unavailable"; reason: string; filters: ResearchFilters };

const VERDICTS = new Set(["keep", "drop", "cut", "unscored"]);
const TABS = new Set(["all", "kept", "scored", "unscored"]);
const SORTS = new Set(["newest", "score"]);
export const RESEARCH_PAGE_SIZE = 20;

export function parseResearchFilters(input: {
  q?: string;
  publisher?: string;
  verdict?: string;
  scored?: string;
  tab?: string;
  sort?: string;
  page?: string;
}): ResearchFilters {
  const tab = TABS.has((input.tab ?? "").trim()) ? (input.tab ?? "").trim() : "all";
  const page = Number.parseInt(input.page ?? "1", 10);
  return {
    q: (input.q ?? "").trim(),
    publisher: (input.publisher ?? "").trim(),
    verdict: VERDICTS.has((input.verdict ?? "").trim()) ? (input.verdict ?? "").trim() : "",
    scored: input.scored === "yes" || input.scored === "no" ? input.scored : "",
    tab,
    sort: SORTS.has((input.sort ?? "").trim()) ? (input.sort ?? "").trim() : "newest",
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
}

export function researchQuery(filters: ResearchFilters, overrides: Partial<ResearchFilters> = {}): string {
  const next = { ...filters, ...overrides };
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.publisher) params.set("publisher", next.publisher);
  if (next.verdict) params.set("verdict", next.verdict);
  if (next.scored) params.set("scored", next.scored);
  if (next.tab && next.tab !== "all") params.set("tab", next.tab);
  if (next.sort && next.sort !== "newest") params.set("sort", next.sort);
  if (next.page > 1) params.set("page", String(next.page));
  const query = params.toString();
  return query ? `?${query}` : "";
}

function isScored(article: ResearchArticleRow): boolean {
  return article.importance !== null || article.relevance !== null || article.learning !== null;
}

function scoreValue(article: ResearchArticleRow): number {
  return (article.importance ?? 0) + (article.relevance ?? 0) + (article.learning ?? 0);
}

function matches(article: ResearchArticleRow, filters: ResearchFilters): boolean {
  if (filters.publisher && article.publisher !== filters.publisher) {
    return false;
  }
  if (filters.tab === "kept" && article.verdict !== "keep") {
    return false;
  }
  if (filters.tab === "scored" && !isScored(article)) {
    return false;
  }
  if (filters.tab === "unscored" && isScored(article)) {
    return false;
  }
  if (filters.verdict === "unscored" && article.verdict) {
    return false;
  }
  if (filters.verdict && filters.verdict !== "unscored" && article.verdict !== filters.verdict) {
    return false;
  }
  if (filters.scored === "yes" && !isScored(article)) {
    return false;
  }
  if (filters.scored === "no" && isScored(article)) {
    return false;
  }
  if (filters.q) {
    const haystack = `${article.title} ${article.publisher} ${article.description ?? ""}`.toLowerCase();
    if (!haystack.includes(filters.q.toLowerCase())) {
      return false;
    }
  }
  return true;
}

export async function loadResearch(filters: ResearchFilters): Promise<ResearchResult> {
  const config = supabaseConfig();
  if (!config) {
    return {
      state: "unavailable",
      reason: "Research is not connected on this server.",
      filters,
    };
  }

  try {
    const articles = await listResearchArticles(config);
    if (articles.length === 0) {
      return { state: "empty", filters };
    }
    const publishers = [...new Set(articles.map((article) => article.publisher))].sort();
    const matched = articles.filter((article) => matches(article, filters));
    matched.sort((left, right) => {
      if (filters.sort === "score") {
        return scoreValue(right) - scoreValue(left);
      }
      return (right.published_at ?? right.first_seen_at).localeCompare(left.published_at ?? left.first_seen_at);
    });
    const pageCount = Math.max(1, Math.ceil(matched.length / RESEARCH_PAGE_SIZE));
    const page = Math.min(filters.page, pageCount);
    const start = (page - 1) * RESEARCH_PAGE_SIZE;
    return {
      state: "ready",
      articles: matched.slice(start, start + RESEARCH_PAGE_SIZE),
      publishers,
      filters: { ...filters, page },
      total: articles.length,
      matched: matched.length,
      pageCount,
    };
  } catch {
    return {
      state: "unavailable",
      reason: "Stored articles could not be read.",
      filters,
    };
  }
}

export function scoreLabel(article: ResearchArticleRow): string {
  if (!isScored(article)) {
    return "Unscored";
  }
  return `Importance ${article.importance ?? "–"} · Relevance ${article.relevance ?? "–"} · Learning ${article.learning ?? "–"}`;
}
