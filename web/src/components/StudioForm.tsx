"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

type ArticleOption = {
  article_id: string;
  title: string;
  publisher: string;
};

type StudioOption = {
  id: string;
  title: string;
  kind: string;
};

export function StudioForm({
  articles,
  parents,
  defaultArticleId = "",
}: {
  articles: ArticleOption[];
  parents: StudioOption[];
  defaultArticleId?: string;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const form = new FormData(event.currentTarget);

    try {
      const response = await fetch("/api/operator/studio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: String(form.get("kind") ?? ""),
          platform: String(form.get("platform") ?? ""),
          sourceArticleId: String(form.get("sourceArticleId") ?? ""),
          parentId: String(form.get("parentId") ?? ""),
          title: String(form.get("title") ?? ""),
          body: String(form.get("body") ?? ""),
          status: String(form.get("status") ?? "draft"),
        }),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        setError(payload.error ?? "The studio object could not be stored.");
        return;
      }
      event.currentTarget.reset();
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
        <p className="kicker">Store a piece</p>
        <h2 id="studio-form-heading">No source article is stored.</h2>
        <p className="empty-copy">
          A brief, concept, or draft can be stored only after its source article exists.
        </p>
      </section>
    );
  }

  return (
    <form className="studio-form" onSubmit={onSubmit}>
      <p className="kicker">Store a piece</p>
      <h2>Tie a brief, concept, or draft to a stored article</h2>
      <p className="desk-copy">
        Platforms are categories only. Nothing here is published to TikTok, X, Medium,
        Pinterest, GitHub, or the letter.
      </p>
      <div className="studio-fields">
        <div>
          <label htmlFor="sourceArticleId">Source article</label>
          <select
            id="sourceArticleId"
            name="sourceArticleId"
            required
            defaultValue={articles.some((article) => article.article_id === defaultArticleId) ? defaultArticleId : ""}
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
        <div>
          <label htmlFor="kind">Kind</label>
          <select id="kind" name="kind" required defaultValue="brief">
            <option value="brief">Brief</option>
            <option value="concept">Concept</option>
            <option value="draft">Draft</option>
          </select>
        </div>
        <div>
          <label htmlFor="platform">Platform category</label>
          <select id="platform" name="platform" required defaultValue="newsletter">
            <option value="tiktok">TikTok</option>
            <option value="x">X</option>
            <option value="medium">Medium</option>
            <option value="pinterest">Pinterest</option>
            <option value="github">GitHub</option>
            <option value="newsletter">Newsletter</option>
          </select>
        </div>
        {parents.length > 0 ? (
          <div>
            <label htmlFor="parentId">Parent studio object</label>
            <select id="parentId" name="parentId" defaultValue="">
              <option value="">None</option>
              {parents.map((parent) => (
                <option key={parent.id} value={parent.id}>
                  {parent.kind}: {parent.title}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <input type="hidden" name="parentId" value="" />
        )}
        <div>
          <label htmlFor="title">Title</label>
          <input id="title" name="title" required maxLength={180} />
        </div>
        <div>
          <label htmlFor="body">Notes</label>
          <textarea id="body" name="body" />
        </div>
        <div>
          <label htmlFor="status">Status</label>
          <select id="status" name="status" defaultValue="draft">
            <option value="draft">Draft</option>
            <option value="review">Review</option>
            <option value="approved">Approved</option>
          </select>
        </div>
        <button type="submit" disabled={busy}>
          {busy ? "Storing…" : "Store this piece"}
        </button>
      </div>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
