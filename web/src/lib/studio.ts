// Server-only studio reads and writes. A studio object is stored only when
// its source article already exists. A lineage edge is stored only when both
// ends already exist. Nothing here publishes.

import {
  articleExists,
  insertStudioObject,
  listResearchArticles,
  listStudioObjects,
  researchArticleById,
  studioObjectExists,
  supabaseConfig,
  type ResearchArticleRow,
  type StudioKind,
  type StudioObjectRow,
  type StudioPlatform,
  type StudioStatus,
} from "@/lib/supabase";

export const STUDIO_KINDS: StudioKind[] = ["brief", "concept", "draft"];
export const STUDIO_PLATFORMS: { id: StudioPlatform; label: string }[] = [
  { id: "tiktok", label: "TikTok" },
  { id: "x", label: "X" },
  { id: "medium", label: "Medium" },
  { id: "pinterest", label: "Pinterest" },
  { id: "github", label: "GitHub" },
  { id: "newsletter", label: "Newsletter" },
];

export type StudioItem = StudioObjectRow & {
  sourceTitle: string | null;
};

export type StudioLoad =
  | {
      state: "ready";
      items: StudioItem[];
      articles: ResearchArticleRow[];
    }
  | { state: "empty"; articles: ResearchArticleRow[] }
  | { state: "unavailable"; reason: string };

const KIND_SET = new Set<StudioKind>(STUDIO_KINDS);
const PLATFORM_SET = new Set<StudioPlatform>(STUDIO_PLATFORMS.map((platform) => platform.id));
const STATUS_SET = new Set<StudioStatus>(["draft", "review", "approved"]);

export function platformLabel(platform: StudioPlatform): string {
  return STUDIO_PLATFORMS.find((item) => item.id === platform)?.label ?? platform;
}

export async function loadStudio(): Promise<StudioLoad> {
  const config = supabaseConfig();
  if (!config) {
    return { state: "unavailable", reason: "The studio is not connected on this server." };
  }

  try {
    const [objects, articles] = await Promise.all([
      listStudioObjects(config),
      listResearchArticles(config),
    ]);
    const titles = new Map(articles.map((article) => [article.article_id, article.title]));
    const items = objects.map((object) => ({
      ...object,
      sourceTitle: titles.get(object.source_article_id) ?? null,
    }));
    if (items.length === 0) {
      return { state: "empty", articles };
    }
    return { state: "ready", items, articles };
  } catch {
    return {
      state: "unavailable",
      reason:
        "Studio objects could not be read. The studio table is not available on this project yet.",
    };
  }
}

export async function createStudioObject(input: {
  kind: string;
  platform: string;
  sourceArticleId: string;
  parentId: string;
  title: string;
  body: string;
  status: string;
}): Promise<{ ok: true; item: StudioObjectRow } | { ok: false; error: string }> {
  const config = supabaseConfig();
  if (!config) {
    return { ok: false, error: "The studio is not connected on this server." };
  }

  const kind = input.kind as StudioKind;
  const platform = input.platform as StudioPlatform;
  const status = (input.status || "draft") as StudioStatus;
  const title = input.title.trim();
  const body = input.body.trim();
  const sourceArticleId = input.sourceArticleId.trim();
  const parentId = input.parentId.trim();

  if (!KIND_SET.has(kind)) {
    return { ok: false, error: "Choose a brief, concept, or draft." };
  }
  if (!PLATFORM_SET.has(platform)) {
    return { ok: false, error: "Choose a stored platform category." };
  }
  if (!STATUS_SET.has(status)) {
    return { ok: false, error: "Choose draft, review, or approved." };
  }
  if (!title) {
    return { ok: false, error: "Give the studio object a title." };
  }
  if (!(await articleExists(config, sourceArticleId))) {
    return { ok: false, error: "A studio object needs a stored source article." };
  }
  if (parentId) {
    if (!(await studioObjectExists(config, parentId))) {
      return { ok: false, error: "The parent studio object is not stored." };
    }
  }

  try {
    const source = await researchArticleById(config, sourceArticleId);
    if (!source) {
      return { ok: false, error: "A studio object needs a stored source article." };
    }
    const item = await insertStudioObject(config, {
      kind,
      platform,
      source_article_id: sourceArticleId,
      parent_id: parentId || null,
      title,
      body: body || null,
      status,
    });
    return { ok: true, item };
  } catch {
    return { ok: false, error: "The studio object could not be stored." };
  }
}
