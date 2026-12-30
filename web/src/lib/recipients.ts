import { countActiveSubscribers, latestPipelineRun, supabaseConfig } from "@/lib/supabase";

export type RecipientPreview = {
  count: number | null;
  source: "gazette_to" | "subscribers" | "unknown";
  lastSentCount: number | null;
  warning: string | null;
};

export async function loadRecipientPreview(): Promise<RecipientPreview> {
  const override = process.env.GAZETTE_TO?.trim() ?? "";
  const config = supabaseConfig();
  let lastSentCount: number | null = null;
  if (config) {
    try {
      const run = await latestPipelineRun(config);
      lastSentCount = run?.mail_sent ? run.sent_count : null;
    } catch {
      lastSentCount = null;
    }
  }

  if (override) {
    const count = override.split(",").map((part) => part.trim()).filter(Boolean).length;
    return {
      count,
      source: "gazette_to",
      lastSentCount,
      warning: "GAZETTE_TO is set on this server. Send is a test list, and stories are not recorded.",
    };
  }

  if (!config) {
    return {
      count: null,
      source: "unknown",
      lastSentCount,
      warning: "Recipient count could not be read. Send stays closed until that count is known.",
    };
  }

  try {
    const count = await countActiveSubscribers(config);
    return {
      count,
      source: "subscribers",
      lastSentCount,
      warning:
        lastSentCount !== null && lastSentCount !== count
          ? `This desk counts ${count} active subscribers. The last send mailed ${lastSentCount}. If the GitHub Action has GAZETTE_TO, that test list is used instead.`
          : "If the GitHub Action has GAZETTE_TO, that test list is used instead of the subscriber count.",
    };
  } catch {
    return {
      count: null,
      source: "unknown",
      lastSentCount,
      warning: "Active subscribers could not be counted. Send stays closed until that count is known.",
    };
  }
}
