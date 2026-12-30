// Server-only brainstorming. The model key stays on the server. Answers use
// stored articles only. Nothing here writes a draft or publishes.

import { listResearchArticles, supabaseConfig, type ResearchArticleRow } from "@/lib/supabase";

export type BrainstormSource = {
  article_id: string;
  title: string;
  publisher: string;
  url: string;
};

export type BrainstormReply =
  | { ok: true; answer: string; sources: BrainstormSource[] }
  | { ok: false; error: string };

function llmConfig(): { key: string; model: string } | null {
  const key = process.env.LLM_API_KEY?.trim() ?? "";
  const model = process.env.LLM_MODEL?.trim() || "gpt-6-luna";
  return key ? { key, model } : null;
}

function scoreArticle(article: ResearchArticleRow, query: string): number {
  const haystack = `${article.title} ${article.publisher} ${article.description ?? ""} ${article.big_picture ?? ""} ${article.eli5 ?? ""}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2)
    .reduce((score, word) => score + (haystack.includes(word) ? 1 : 0), 0);
}

function retrieve(articles: ResearchArticleRow[], query: string): ResearchArticleRow[] {
  const ranked = articles
    .map((article) => ({ article, score: scoreArticle(article, query) }))
    .sort((left, right) => right.score - left.score);
  const matched = ranked.filter((row) => row.score > 0).slice(0, 6);
  if (matched.length > 0) {
    return matched.map((row) => row.article);
  }
  return articles.filter((article) => article.verdict === "keep").slice(0, 5);
}

export async function brainstorm(question: string): Promise<BrainstormReply> {
  const trimmed = question.trim();
  if (!trimmed) {
    return { ok: false, error: "Ask a question about the stored research." };
  }

  const config = supabaseConfig();
  if (!config) {
    return { ok: false, error: "Research is not connected on this server." };
  }

  const model = llmConfig();
  if (!model) {
    return {
      ok: false,
      error: "Brainstorming needs LLM_API_KEY on this server. The key stays off the browser.",
    };
  }

  let articles: ResearchArticleRow[];
  try {
    articles = await listResearchArticles(config);
  } catch {
    return { ok: false, error: "Stored articles could not be read." };
  }
  if (articles.length === 0) {
    return { ok: false, error: "No stored articles are available to brainstorm from." };
  }

  const sources = retrieve(articles, trimmed);
  const context = sources
    .map((article, index) => {
      const bits = [
        `${index + 1}. ${article.title} (${article.publisher})`,
        article.description,
        article.big_picture,
        article.eli5,
        article.what_it_means,
      ].filter(Boolean);
      return bits.join("\n");
    })
    .join("\n\n");

  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${model.key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: model.model,
        reasoning_effort: "low",
        messages: [
          {
            role: "system",
            content:
              "You help one editor brainstorm from stored Weekly Signal research. Use only the supplied article notes. If the notes do not support a claim, say that. Do not invent stories, metrics, or drafts. Do not write as if anything has been published. Reply in plain sentences. Do not use markdown.",
          },
          {
            role: "user",
            content: `Question:\n${trimmed}\n\nStored notes:\n${context}`,
          },
        ],
      }),
    });
    if (!response.ok) {
      return { ok: false, error: await modelError(response) };
    }
    const body = (await response.json()) as {
      choices?: { message?: { content?: unknown } }[];
    };
    const answer = messageText(body.choices?.[0]?.message?.content);
    if (!answer) {
      return { ok: false, error: "The model returned no answer." };
    }
    return {
      ok: true,
      answer,
      sources: sources.map((article) => ({
        article_id: article.article_id,
        title: article.title,
        publisher: article.publisher,
        url: article.url,
      })),
    };
  } catch {
    return { ok: false, error: "The brainstorming request could not be sent." };
  }
}

function messageText(content: unknown): string {
  if (typeof content === "string") {
    return content.trim();
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => (part && typeof part === "object" && "text" in part ? String(part.text ?? "") : ""))
      .join("")
      .trim();
  }
  return "";
}

async function modelError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: { message?: string; code?: string; type?: string } };
    const message = body.error?.message?.trim();
    if (message) {
      return `The model request failed (${response.status}): ${message}`;
    }
  } catch {
    // Keep the generic copy when the body is not JSON.
  }
  return `The model request failed (${response.status}).`;
}
