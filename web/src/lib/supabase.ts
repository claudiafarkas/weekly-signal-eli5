// Server-only. The service-role key bypasses row level security, so it must
// never reach the browser or carry a NEXT_PUBLIC_ prefix.

type Config = { url: string; key: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
