import {
  articlesByIds,
  listEditions,
  pipelineRunsByIds,
  supabaseConfig,
  type ArticleRow,
  type EditionListRow,
  type PipelineRunLineageRow,
} from "@/lib/supabase";

export type ArchiveEdition = EditionListRow & {
  subject: string;
  trigger: string | null;
  recipientCount: number | null;
  mailSent: boolean | null;
  stories: ArticleRow[];
};

export async function loadArchiveDesk(): Promise<
  | { state: "ready"; editions: ArchiveEdition[]; latestSent: ArchiveEdition | null }
  | { state: "empty" }
  | { state: "unavailable"; reason: string }
> {
  const config = supabaseConfig();
  if (!config) {
    return { state: "unavailable", reason: "The archive is not connected on this server." };
  }

  try {
    const editions = await listEditions(config);
    if (editions.length === 0) {
      return { state: "empty" };
    }
    const runIds = [
      ...new Set(editions.map((edition) => edition.pipeline_run_id).filter((id): id is string => Boolean(id))),
    ];
    const runs = await pipelineRunsByIds(config, runIds);
    const runMap = new Map(runs.map((run) => [run.id, run]));
    const articleIds = [...new Set(editions.flatMap((edition) => edition.article_ids))];
    const stories = await articlesByIds(config, articleIds);
    const storyMap = new Map(stories.map((story) => [story.article_id, story]));

    const rows = editions.map((edition) => toArchiveEdition(edition, runMap, storyMap));
    return {
      state: "ready",
      editions: rows,
      latestSent: rows.find((edition) => edition.sent_at) ?? null,
    };
  } catch {
    return { state: "unavailable", reason: "Stored editions could not be read." };
  }
}

function toArchiveEdition(
  edition: EditionListRow,
  runs: Map<string, PipelineRunLineageRow>,
  stories: Map<string, ArticleRow>,
): ArchiveEdition {
  const run = edition.pipeline_run_id ? runs.get(edition.pipeline_run_id) : undefined;
  return {
    ...edition,
    subject: "The Cloud's Gazette",
    trigger: run?.trigger ?? null,
    recipientCount: run?.sent_count ?? null,
    mailSent: run?.mail_sent ?? null,
    stories: edition.article_ids
      .map((id) => stories.get(id))
      .filter((story): story is ArticleRow => Boolean(story)),
  };
}
