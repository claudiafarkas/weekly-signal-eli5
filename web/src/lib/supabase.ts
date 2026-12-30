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
