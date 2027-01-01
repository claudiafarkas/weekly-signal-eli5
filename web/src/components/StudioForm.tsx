"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { PLATFORM_BLURBS, STUDIO_PLATFORMS } from "@/lib/studio";
import type { StudioArticleOption } from "@/lib/studio";
import type { StudioPlatform } from "@/lib/supabase";

export function StudioForm({
  articles,
  defaultArticleId = "",
}: {
  articles: StudioArticleOption[];
  defaultArticleId?: string;
}) {
  const router = useRouter();
  const preset = articles.find((article) => article.article_id === defaultArticleId) ?? null;
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [platform, setPlatform] = useState<StudioPlatform>(preset ? "newsletter" : "uncategorized");
  const [sourceArticleId, setSourceArticleId] = useState(preset?.article_id ?? "");
  const selected = useMemo(
    () => articles.find((article) => article.article_id === sourceArticleId) ?? null,
    [articles, sourceArticleId],
  );
  const [title, setTitle] = useState(preset?.title ?? "");
  const [body, setBody] = useState(preset?.description ?? "");

  function chooseArticle(articleId: string) {
    const article = articles.find((item) => item.article_id === articleId) ?? null;
    setSourceArticleId(articleId);
    setTitle(article?.title ?? "");
    setBody(article?.description ?? "");
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaved("");
    setBusy(true);

    try {
      const response = await fetch("/api/operator/studio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "draft",
          platform,
          sourceArticleId,
          parentId: "",
          title,
          body,
          status: "draft",
        }),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        setError(payload.error ?? "The studio object could not be stored.");
        return;
      }
      setSaved("Stored as a draft. Open Dive deeper on the piece to keep editing.");
      router.refresh();
    } catch {
      setError("The studio request could not be sent.");
    } finally {
      setBusy(false);
    }
  }

  if (articles.length === 0) {
    return (
      <section className="empty-panel" aria-labelledby="studio-form-heading">
        <p className="kicker">Add to studio</p>
        <h2 id="studio-form-heading">No source article is stored.</h2>
        <p className="empty-copy">A draft can be stored only after its source article exists.</p>
      </section>
    );
  }

  return (
    <form className="studio-form" onSubmit={onSubmit}>
      <p className="kicker">Add to studio</p>
      <h2 id="studio-form-heading">{preset ? "Store a draft from this article" : "Store a draft from a stored article"}</h2>
      <p className="desk-copy">
        Platforms are categories only. Nothing here is published to TikTok, X, Medium,
        Pinterest, GitHub, or the letter.
      </p>
      <div className="studio-fields">
        {preset ? (
          <div className="studio-source-card">
            <p className="kicker">Source article</p>
            <p className="item-title">{preset.title}</p>
            <p className="meta-line">{preset.publisher}</p>
            <input type="hidden" name="sourceArticleId" value={preset.article_id} />
          </div>
        ) : (
          <div>
            <label htmlFor="sourceArticleId">Source article</label>
            <select
              id="sourceArticleId"
              name="sourceArticleId"
              required
              value={sourceArticleId}
              onChange={(event) => chooseArticle(event.target.value)}
            >
              <option value="" disabled>
                Choose a stored article
              </option>
              {articles.map((article) => (
                <option key={article.article_id} value={article.article_id}>
                  {article.publisher}: {article.title}
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label htmlFor="platform">Platform category</label>
          <select
            id="platform"
            name="platform"
            required
            value={platform}
            onChange={(event) => setPlatform(event.target.value as StudioPlatform)}
          >
            {STUDIO_PLATFORMS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
          <p className="platform-blurb">{PLATFORM_BLURBS[platform]}</p>
        </div>
        <div>
          <label htmlFor="title">Title</label>
          <input
            id="title"
            name="title"
            required
            maxLength={180}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>
        <div>
          <label htmlFor="body">Notes</label>
          <textarea id="body" name="body" value={body} onChange={(event) => setBody(event.target.value)} />
        </div>
        <button type="submit" disabled={busy || !selected}>
          {busy ? "Storing…" : "Store this draft"}
        </button>
      </div>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {saved ? (
        <p className="status-copy" role="status">
          {saved}
        </p>
      ) : null}
    </form>
  );
}
