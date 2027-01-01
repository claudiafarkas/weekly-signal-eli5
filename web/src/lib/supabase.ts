// Server-only. The service-role key bypasses row level security, so it must
// never reach the browser or carry a NEXT_PUBLIC_ prefix.

export type Config = { url: string; key: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PipelineRunRow = {
  id: string;
  started_at: string;
  finished_at: string | null;
  trigger: "schedule" | "manual" | "local";
  status: "running" | "succeeded" | "failed";
  downloaded_count: number | null;
  kept_count: number | null;
  candidate_count: number | null;
  skipped_seen_count: number | null;
  scored_count: number | null;
  chosen_count: number | null;
  sent_count: number | null;
  error_text: string | null;
  mail_sent: boolean;
};

export type NewsletterEditionRow = {
  id: string;
  pipeline_run_id: string | null;
  html: string;
  article_ids: string[];
  sent_at: string | null;
  created_at: string;
};

export type ArticleRow = {
  article_id: string;
  source_id: string;
  publisher: string;
  title: string;
  url: string;
  published_at: string | null;
  description: string | null;
  big_picture: string | null;
  eli5: string | null;
  what_it_means: string | null;
};

export type ResearchArticleRow = ArticleRow & {
  importance: number | null;
  relevance: number | null;
  learning: number | null;
  verdict: "keep" | "drop" | "cut" | null;
  reason: string | null;
  content_excerpt: string | null;
  first_seen_at: string;
  updated_at: string;
};

export type EditionListRow = {
  id: string;
  pipeline_run_id: string | null;
  article_ids: string[];
  sent_at: string | null;
  created_at: string;
};

export type StudioKind = "brief" | "concept" | "draft";
export type StudioPlatform =
  | "tiktok"
  | "x"
  | "medium"
  | "pinterest"
  | "github"
  | "newsletter"
  | "uncategorized";
export type StudioStatus = "draft" | "review" | "approved";

export type StudioObjectRow = {
  id: string;
  kind: StudioKind;
  platform: StudioPlatform;
  source_article_id: string;
  parent_id: string | null;
  title: string;
  body: string | null;
  status: StudioStatus;
  created_at: string;
  updated_at: string;
};

export function supabaseConfig(): Config | null {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return url && key ? { url, key } : null;
}

async function rest(
  config: Config,
  path: string,
  init: { method: string; body?: unknown; prefer?: string },
): Promise<unknown[]> {
  const response = await fetch(`${config.url}/rest/v1/${path}`, {
    method: init.method,
    headers: {
      apikey: config.key,
      Authorization: `Bearer ${config.key}`,
      "Content-Type": "application/json",
      ...(init.prefer ? { Prefer: init.prefer } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`Supabase refused the request (${response.status})`);
  }
  const text = await response.text();
  return text ? (JSON.parse(text) as unknown[]) : [];
}

export async function saveHostedSignup(
  config: Config,
  email: string,
): Promise<{ alreadyJoined: boolean }> {
  const inserted = await rest(config, "subscribers?select=email", {
    method: "POST",
    body: { email },
    prefer: "resolution=ignore-duplicates,return=representation",
  });
  if (inserted.length > 0) {
    return { alreadyJoined: false };
  }
  const rejoined = await rest(
    config,
    `subscribers?email=eq.${encodeURIComponent(email)}&unsubscribed_at=not.is.null&select=email`,
    { method: "PATCH", body: { unsubscribed_at: null }, prefer: "return=representation" },
  );
  return { alreadyJoined: rejoined.length === 0 };
}

export async function unsubscribe(config: Config, token: string): Promise<boolean> {
  if (!UUID.test(token)) {
    return false;
  }
  const rows = await rest(config, `subscribers?unsubscribe_token=eq.${token}&select=email`, {
    method: "PATCH",
    body: { unsubscribed_at: new Date().toISOString() },
    prefer: "return=representation",
  });
  return rows.length > 0;
}

export async function countActiveSubscribers(config: Config): Promise<number> {
  const rows = (await rest(
    config,
    "subscribers?unsubscribed_at=is.null&select=email",
    { method: "GET" },
  )) as { email: string }[];
  return rows.length;
}

export async function latestPipelineRun(config: Config): Promise<PipelineRunRow | null> {
  const rows = (await rest(
    config,
    "pipeline_runs?select=id,started_at,finished_at,trigger,status,downloaded_count,kept_count,candidate_count,skipped_seen_count,scored_count,chosen_count,sent_count,error_text,mail_sent&order=started_at.desc&limit=1",
    { method: "GET" },
  )) as PipelineRunRow[];
  return rows[0] ?? null;
}

export async function latestSentEdition(config: Config): Promise<NewsletterEditionRow | null> {
  const rows = (await rest(
    config,
    "newsletter_editions?sent_at=not.is.null&select=id,pipeline_run_id,html,article_ids,sent_at,created_at&order=sent_at.desc&limit=1",
    { method: "GET" },
  )) as NewsletterEditionRow[];
  return rows[0] ?? null;
}

export type ContentItemRow = {
  id: string;
  kind: "article" | "pipeline_run" | "newsletter_edition" | "brief" | "concept" | "draft";
  source_key: string;
  created_at: string;
};

export type ContentRelationshipRow = {
  id: string;
  from_item_id: string;
  to_item_id: string;
  relation: "produced" | "included" | "derived";
  created_at: string;
};

export type EditionLineageRow = {
  id: string;
  pipeline_run_id: string | null;
  article_ids: string[];
  sent_at: string | null;
  created_at: string;
};

export type PipelineRunLineageRow = {
  id: string;
  started_at: string;
  status: PipelineRunRow["status"];
  trigger: PipelineRunRow["trigger"];
  sent_count: number | null;
  mail_sent: boolean;
};

export async function listContentItems(config: Config): Promise<ContentItemRow[]> {
  return (await rest(
    config,
    "content_items?select=id,kind,source_key,created_at&order=created_at.asc",
    { method: "GET" },
  )) as ContentItemRow[];
}

export async function listContentRelationships(config: Config): Promise<ContentRelationshipRow[]> {
  return (await rest(
    config,
    "content_relationships?select=id,from_item_id,to_item_id,relation,created_at&order=created_at.asc",
    { method: "GET" },
  )) as ContentRelationshipRow[];
}

export async function contentItemBySource(
  config: Config,
  kind: ContentItemRow["kind"],
  sourceKey: string,
): Promise<ContentItemRow | null> {
  const rows = (await rest(
    config,
    `content_items?kind=eq.${encodeURIComponent(kind)}&source_key=eq.${encodeURIComponent(sourceKey)}&select=id,kind,source_key,created_at&limit=1`,
    { method: "GET" },
  )) as ContentItemRow[];
  return rows[0] ?? null;
}

export async function insertContentItem(
  config: Config,
  kind: ContentItemRow["kind"],
  sourceKey: string,
): Promise<ContentItemRow> {
  const rows = (await rest(config, "content_items?select=id,kind,source_key,created_at", {
    method: "POST",
    body: { kind, source_key: sourceKey },
    prefer: "return=representation",
  })) as ContentItemRow[];
  if (!rows[0]) {
    throw new Error("The content item could not be stored.");
  }
  return rows[0];
}

export async function insertContentRelationship(
  config: Config,
  fromItemId: string,
  toItemId: string,
  relation: ContentRelationshipRow["relation"],
): Promise<ContentRelationshipRow> {
  const rows = (await rest(
    config,
    "content_relationships?select=id,from_item_id,to_item_id,relation,created_at",
    {
      method: "POST",
      body: { from_item_id: fromItemId, to_item_id: toItemId, relation },
      prefer: "return=representation",
    },
  )) as ContentRelationshipRow[];
  if (!rows[0]) {
    throw new Error("The relationship could not be stored.");
  }
  return rows[0];
}

export async function articleExists(config: Config, articleId: string): Promise<boolean> {
  if (!/^[0-9a-f]{16}$/.test(articleId)) {
    return false;
  }
  const rows = await rest(
    config,
    `articles?article_id=eq.${articleId}&select=article_id&limit=1`,
    { method: "GET" },
  );
  return rows.length > 0;
}

export async function pipelineRunExists(config: Config, runId: string): Promise<boolean> {
  if (!UUID.test(runId)) {
    return false;
  }
  const rows = await rest(config, `pipeline_runs?id=eq.${runId}&select=id&limit=1`, { method: "GET" });
  return rows.length > 0;
}

export async function newsletterEditionExists(config: Config, editionId: string): Promise<boolean> {
  if (!UUID.test(editionId)) {
    return false;
  }
  const rows = await rest(
    config,
    `newsletter_editions?id=eq.${editionId}&select=id&limit=1`,
    { method: "GET" },
  );
  return rows.length > 0;
}

export async function editionsByIds(config: Config, ids: string[]): Promise<EditionLineageRow[]> {
  const unique = [...new Set(ids.filter((id) => UUID.test(id)))];
  if (unique.length === 0) {
    return [];
  }
  return (await rest(
    config,
    `newsletter_editions?id=in.(${unique.join(",")})&select=id,pipeline_run_id,article_ids,sent_at,created_at`,
    { method: "GET" },
  )) as EditionLineageRow[];
}

export async function pipelineRunsByIds(
  config: Config,
  ids: string[],
): Promise<PipelineRunLineageRow[]> {
  const unique = [...new Set(ids.filter((id) => UUID.test(id)))];
  if (unique.length === 0) {
    return [];
  }
  return (await rest(
    config,
    `pipeline_runs?id=in.(${unique.join(",")})&select=id,started_at,status,trigger,sent_count,mail_sent`,
    { method: "GET" },
  )) as PipelineRunLineageRow[];
}

export async function articlesByIds(config: Config, ids: string[]): Promise<ArticleRow[]> {
  if (ids.length === 0) {
    return [];
  }
  const unique = [...new Set(ids.filter((id) => /^[0-9a-f]{16}$/.test(id)))];
  if (unique.length === 0) {
    return [];
  }
  const rows = (await rest(
    config,
    `articles?article_id=in.(${unique.join(",")})&select=article_id,source_id,publisher,title,url,published_at,description,big_picture,eli5,what_it_means`,
    { method: "GET" },
  )) as ArticleRow[];
  const byId = new Map(rows.map((row) => [row.article_id, row]));
  return ids.map((id) => byId.get(id)).filter((row): row is ArticleRow => Boolean(row));
}

const RESEARCH_SELECT =
  "article_id,source_id,publisher,title,url,published_at,description,content_excerpt,importance,relevance,learning,verdict,reason,big_picture,eli5,what_it_means,first_seen_at,updated_at";

export async function listResearchArticles(config: Config): Promise<ResearchArticleRow[]> {
  return (await rest(
    config,
    `articles?select=${RESEARCH_SELECT}&order=published_at.desc.nullslast,first_seen_at.desc&limit=200`,
    { method: "GET" },
  )) as ResearchArticleRow[];
}

export async function researchArticleById(
  config: Config,
  articleId: string,
): Promise<ResearchArticleRow | null> {
  if (!/^[0-9a-f]{16}$/.test(articleId)) {
    return null;
  }
  const rows = (await rest(
    config,
    `articles?article_id=eq.${articleId}&select=${RESEARCH_SELECT}&limit=1`,
    { method: "GET" },
  )) as ResearchArticleRow[];
  return rows[0] ?? null;
}

export async function listEditions(config: Config): Promise<EditionListRow[]> {
  return (await rest(
    config,
    "newsletter_editions?select=id,pipeline_run_id,article_ids,sent_at,created_at&order=created_at.desc",
    { method: "GET" },
  )) as EditionListRow[];
}

export async function editionById(config: Config, editionId: string): Promise<NewsletterEditionRow | null> {
  if (!UUID.test(editionId)) {
    return null;
  }
  const rows = (await rest(
    config,
    `newsletter_editions?id=eq.${editionId}&select=id,pipeline_run_id,html,article_ids,sent_at,created_at&limit=1`,
    { method: "GET" },
  )) as NewsletterEditionRow[];
  return rows[0] ?? null;
}

export async function latestEdition(config: Config): Promise<EditionListRow | null> {
  const rows = (await rest(
    config,
    "newsletter_editions?select=id,pipeline_run_id,article_ids,sent_at,created_at&order=created_at.desc&limit=1",
    { method: "GET" },
  )) as EditionListRow[];
  return rows[0] ?? null;
}

export async function listStudioObjects(config: Config): Promise<StudioObjectRow[]> {
  return (await rest(
    config,
    "studio_objects?select=id,kind,platform,source_article_id,parent_id,title,body,status,created_at,updated_at&order=created_at.desc",
    { method: "GET" },
  )) as StudioObjectRow[];
}

export async function studioObjectsByIds(config: Config, ids: string[]): Promise<StudioObjectRow[]> {
  const unique = [...new Set(ids.filter((id) => UUID.test(id)))];
  if (unique.length === 0) {
    return [];
  }
  return (await rest(
    config,
    `studio_objects?id=in.(${unique.join(",")})&select=id,kind,platform,source_article_id,parent_id,title,body,status,created_at,updated_at`,
    { method: "GET" },
  )) as StudioObjectRow[];
}

export async function studioObjectExists(config: Config, objectId: string): Promise<boolean> {
  if (!UUID.test(objectId)) {
    return false;
  }
  const rows = await rest(config, `studio_objects?id=eq.${objectId}&select=id&limit=1`, { method: "GET" });
  return rows.length > 0;
}

export async function updateStudioObject(
  config: Config,
  objectId: string,
  row: {
    platform: StudioPlatform;
    title: string;
    body: string | null;
    status: StudioStatus;
    updated_at: string;
  },
): Promise<StudioObjectRow> {
  if (!UUID.test(objectId)) {
    throw new Error("The studio object could not be stored.");
  }
  const rows = (await rest(
    config,
    `studio_objects?id=eq.${objectId}&select=id,kind,platform,source_article_id,parent_id,title,body,status,created_at,updated_at`,
    {
      method: "PATCH",
      body: row,
      prefer: "return=representation",
    },
  )) as StudioObjectRow[];
  if (!rows[0]) {
    throw new Error("The studio object could not be stored.");
  }
  return rows[0];
}

export async function studioObjectHasChildren(config: Config, objectId: string): Promise<boolean> {
  if (!UUID.test(objectId)) {
    return false;
  }
  const rows = await rest(
    config,
    `studio_objects?parent_id=eq.${objectId}&select=id&limit=1`,
    { method: "GET" },
  );
  return rows.length > 0;
}

export async function deleteStudioObject(config: Config, objectId: string): Promise<void> {
  if (!UUID.test(objectId)) {
    throw new Error("The studio object could not be deleted.");
  }
  const rows = (await rest(
    config,
    `studio_objects?id=eq.${objectId}&select=id`,
    {
      method: "DELETE",
      prefer: "return=representation",
    },
  )) as { id: string }[];
  if (!rows[0]) {
    throw new Error("The studio object could not be deleted.");
  }
}

export async function insertStudioObject(
  config: Config,
  row: {
    kind: StudioKind;
    platform: StudioPlatform;
    source_article_id: string;
    parent_id: string | null;
    title: string;
    body: string | null;
    status: StudioStatus;
  },
): Promise<StudioObjectRow> {
  const rows = (await rest(
    config,
    "studio_objects?select=id,kind,platform,source_article_id,parent_id,title,body,status,created_at,updated_at",
    {
      method: "POST",
      body: row,
      prefer: "return=representation",
    },
  )) as StudioObjectRow[];
  if (!rows[0]) {
    throw new Error("The studio object could not be stored.");
  }
  return rows[0];
}
