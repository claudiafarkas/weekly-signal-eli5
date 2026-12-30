import {
  articlesByIds,
  latestSentEdition,
  supabaseConfig,
  type ArticleRow,
  type NewsletterEditionRow,
} from "@/lib/supabase";

export type ArchivedEdition = {
  edition: NewsletterEditionRow;
  stories: ArticleRow[];
};

export async function loadLatestSentEdition(): Promise<
  | { state: "ready"; archive: ArchivedEdition }
  | { state: "empty" }
  | { state: "unavailable"; reason: string }
> {
  const config = supabaseConfig();
  if (!config) {
    return { state: "unavailable", reason: "The archive is not connected on this server." };
  }

  try {
    const edition = await latestSentEdition(config);
    if (!edition) {
      return { state: "empty" };
    }
    const stories = await articlesByIds(config, edition.article_ids);
    return { state: "ready", archive: { edition, stories } };
  } catch {
    return { state: "unavailable", reason: "The archive could not be read." };
  }
}

export function formatLongDate(value: string | null): string {
  if (!value) {
    return "Date unknown";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Date unknown";
  }
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function paragraphs(text: string | null): string[] {
  if (!text) {
    return [];
  }
  return text
    .split(/\n\n+/)
    .map((part) => part.trim())
    .filter(Boolean);
}
