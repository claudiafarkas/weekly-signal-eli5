// Server-only studio reads and writes. A studio object is stored only when
// its source article already exists. A lineage edge is stored only when both
// ends already exist. Nothing here publishes.

import { formatLocalDateTime } from "@/lib/editions";
import {
  articleExists,
  deleteStudioObject,
  insertStudioObject,
  listEditions,
  listResearchArticles,
  listStudioObjects,
  researchArticleById,
  studioObjectExists,
  studioObjectHasChildren,
  studioObjectsByIds,
  supabaseConfig,
  updateStudioObject,
  type StudioKind,
  type StudioObjectRow,
  type StudioPlatform,
  type StudioStatus,
} from "@/lib/supabase";

export const STUDIO_KINDS: StudioKind[] = ["brief", "concept", "draft"];
export const STUDIO_KANBAN_PLATFORMS: { id: StudioPlatform; label: string }[] = [
  { id: "tiktok", label: "TikTok" },
  { id: "x", label: "X" },
  { id: "medium", label: "Medium" },
  { id: "pinterest", label: "Pinterest" },
  { id: "github", label: "GitHub" },
  { id: "newsletter", label: "Newsletter" },
];

export const STUDIO_PLATFORMS: { id: StudioPlatform; label: string }[] = [
  ...STUDIO_KANBAN_PLATFORMS,
  { id: "uncategorized", label: "Uncategorized" },
];

export type StudioItem = StudioObjectRow & {
  sourceTitle: string | null;
  createdLabel: string;
};

export type StudioArticleOption = {
  article_id: string;
  title: string;
  publisher: string;
  verdict: "keep" | "drop" | "cut" | null;
  scored: boolean;
  editionIds: string[];
  editionLabels: string[];
  description: string | null;
};

export type StudioEditionOption = {
  id: string;
  label: string;
};

export type StudioLoad =
  | {
      state: "ready";
      items: StudioItem[];
      articles: StudioArticleOption[];
      editions: StudioEditionOption[];
    }
  | { state: "empty"; articles: StudioArticleOption[]; editions: StudioEditionOption[] }
  | { state: "unavailable"; reason: string };

const KIND_SET = new Set<StudioKind>(STUDIO_KINDS);
const PLATFORM_SET = new Set<StudioPlatform>(STUDIO_PLATFORMS.map((platform) => platform.id));
const STATUS_SET = new Set<StudioStatus>(["draft", "review", "approved"]);

export function platformLabel(platform: StudioPlatform): string {
  return STUDIO_PLATFORMS.find((item) => item.id === platform)?.label ?? platform;
}

function studioStamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return formatLocalDateTime(value);
  }
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
  }).format(date);
}

export const PLATFORM_BLURBS: Record<StudioPlatform, string> = {
  tiktok:
    "Short spoken pieces work best here: one hook, one idea, and a visual beat someone can follow without opening the original article.",
  x: "A sharp claim or a short thread works best. Lead with the point, then one supporting fact from the stored story.",
  medium:
    "A longer essay works best: context, what happened, and what it means, written so a reader can stay with it.",
  pinterest:
    "A visual takeaway works best: one image idea, a short title, and a single sentence someone can save.",
  github:
    "A technical note works best: what changed, why it matters to builders, and a path back to the source.",
  newsletter:
    "Letter voice works best: the big picture, a plain explanation, and what it means for the reader.",
  uncategorized: "Saved stories wait here until you move them onto a platform column.",
};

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
    let editions: Awaited<ReturnType<typeof listEditions>> = [];
    try {
      editions = await listEditions(config);
    } catch {
      editions = [];
    }
    const titles = new Map(articles.map((article) => [article.article_id, article.title]));
    const editionOptions = editions.map((edition) => ({
      id: edition.id,
      label: `${edition.sent_at ? "Sent" : "Stored"} ${formatLocalDateTime(edition.sent_at ?? edition.created_at)}`,
    }));
    const editionsByArticle = new Map<string, { ids: string[]; labels: string[] }>();
    for (const edition of editions) {
      const label = `${edition.sent_at ? "Sent" : "Stored"} ${formatLocalDateTime(edition.sent_at ?? edition.created_at)}`;
      for (const articleId of edition.article_ids) {
        const current = editionsByArticle.get(articleId) ?? { ids: [], labels: [] };
        current.ids.push(edition.id);
        current.labels.push(label);
        editionsByArticle.set(articleId, current);
      }
    }
    const articleOptions = articles.map((article) => {
      const membership = editionsByArticle.get(article.article_id);
      return {
        article_id: article.article_id,
        title: article.title,
        publisher: article.publisher,
        verdict: article.verdict,
        scored:
          article.importance !== null || article.relevance !== null || article.learning !== null,
        editionIds: membership?.ids ?? [],
        editionLabels: membership?.labels ?? [],
        description: article.description,
      };
    });
    const items = objects.map((object) => ({
      ...object,
      sourceTitle: titles.get(object.source_article_id) ?? null,
      createdLabel: studioStamp(object.created_at),
    }));
    if (items.length === 0) {
      return { state: "empty", articles: articleOptions, editions: editionOptions };
    }
    return { state: "ready", items, articles: articleOptions, editions: editionOptions };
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

  const kind = (input.kind || "draft") as StudioKind;
  const platform = input.platform as StudioPlatform;
  const status = (input.status || "draft") as StudioStatus;
  const title = input.title.trim();
  const body = input.body.trim();
  const sourceArticleId = input.sourceArticleId.trim();
  const parentId = input.parentId.trim();

  if (!KIND_SET.has(kind)) {
    return { ok: false, error: "A studio piece is stored as a draft." };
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
    if (platform === "uncategorized") {
      return {
        ok: false,
        error:
          "Uncategorized is not available on the studio table yet. Apply supabase/migrations/20270101_studio_uncategorized.sql, then try again.",
      };
    }
    return { ok: false, error: "The studio object could not be stored." };
  }
}

export async function saveStudioObject(input: {
  id: string;
  platform: string;
  title: string;
  body: string;
  status: string;
}): Promise<{ ok: true; item: StudioObjectRow } | { ok: false; error: string }> {
  const config = supabaseConfig();
  if (!config) {
    return { ok: false, error: "The studio is not connected on this server." };
  }

  const platform = input.platform as StudioPlatform;
  const status = (input.status || "draft") as StudioStatus;
  const title = input.title.trim();
  const body = input.body.trim();
  const id = input.id.trim();

  if (!PLATFORM_SET.has(platform)) {
    return { ok: false, error: "Choose a stored platform category." };
  }
  if (!STATUS_SET.has(status)) {
    return { ok: false, error: "Choose draft, review, or approved." };
  }
  if (!title) {
    return { ok: false, error: "Give the studio object a title." };
  }

  try {
    const existing = (await studioObjectsByIds(config, [id]))[0];
    if (!existing) {
      return { ok: false, error: "That studio piece is not stored." };
    }
    const item = await updateStudioObject(config, id, {
      platform,
      title,
      body: body || null,
      status,
      updated_at: new Date().toISOString(),
    });
    return { ok: true, item };
  } catch {
    if (platform === "uncategorized") {
      return {
        ok: false,
        error:
          "Uncategorized is not available on the studio table yet. Apply supabase/migrations/20270101_studio_uncategorized.sql, then try again.",
      };
    }
    return { ok: false, error: "The studio object could not be stored." };
  }
}

export async function removeStudioObject(
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const config = supabaseConfig();
  if (!config) {
    return { ok: false, error: "The studio is not connected on this server." };
  }

  const objectId = id.trim();
  try {
    const existing = (await studioObjectsByIds(config, [objectId]))[0];
    if (!existing) {
      return { ok: false, error: "That studio piece is not stored." };
    }
    if (await studioObjectHasChildren(config, objectId)) {
      return {
        ok: false,
        error: "This piece has later studio pieces that grew from it. Delete those first.",
      };
    }
    await deleteStudioObject(config, objectId);
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("(403)") || message.includes("(401)")) {
      return {
        ok: false,
        error:
          "The studio table does not allow deletes yet. Apply supabase/migrations/20261230_studio_delete.sql, then try again.",
      };
    }
    return { ok: false, error: "The studio object could not be deleted." };
  }
}
