"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { PLATFORM_BLURBS, platformLabel, STUDIO_PLATFORMS } from "@/lib/studio";
import type { StudioArticleOption, StudioEditionOption } from "@/lib/studio";
import type { StudioPlatform } from "@/lib/supabase";

type StudioOption = {
  id: string;
  title: string;
  kind: string;
  platform: string;
  sourceArticleId: string;
  sourceTitle: string | null;
  createdAt: string;
};

export function StudioForm({
  articles,
  editions,
  parents,
  defaultArticleId = "",
}: {
  articles: StudioArticleOption[];
  editions: StudioEditionOption[];
  parents: StudioOption[];
  defaultArticleId?: string;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [platform, setPlatform] = useState<StudioPlatform>("newsletter");
  const [query, setQuery] = useState("");
  const [publisher, setPublisher] = useState("");
  const [verdict, setVerdict] = useState("");
  const [editionId, setEditionId] = useState("");
  const [sourceArticleId, setSourceArticleId] = useState(
    articles.some((article) => article.article_id === defaultArticleId) ? defaultArticleId : "",
  );

  const publishers = useMemo(
    () => [...new Set(articles.map((article) => article.publisher))].sort(),
    [articles],
  );

  const matchingArticles = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return articles.filter((article) => {
      if (publisher && article.publisher !== publisher) {
        return false;
      }
      if (verdict === "unscored" && article.scored) {
        return false;
      }
      if (verdict === "scored" && !article.scored) {
        return false;
      }
      if (verdict === "keep" || verdict === "cut" || verdict === "drop") {
        if (article.verdict !== verdict) {
          return false;
        }
      }
      if (editionId === "none" && article.editionIds.length > 0) {
        return false;
      }
      if (editionId && editionId !== "none" && !article.editionIds.includes(editionId)) {
        return false;
      }
      if (!needle) {
        return true;
      }
      return `${article.publisher} ${article.title}`.toLowerCase().includes(needle);
    });
  }, [articles, editionId, publisher, query, verdict]);

  const matchingParents = useMemo(
    () => parents.filter((parent) => sourceArticleId && parent.sourceArticleId === sourceArticleId),
    [parents, sourceArticleId],
  );

  const selectedVisible = matchingArticles.some((article) => article.article_id === sourceArticleId);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formEl = event.currentTarget;
    setError("");
    setSaved("");
    setBusy(true);
    const form = new FormData(formEl);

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
      formEl.reset();
      setPlatform("newsletter");
      setQuery("");
      setPublisher("");
      setVerdict("");
      setEditionId("");
      setSourceArticleId(
        articles.some((article) => article.article_id === defaultArticleId) ? defaultArticleId : "",
      );
      setSaved("Stored. Open Dive deeper on the piece to keep editing.");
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
      <h2 id="studio-form-heading">Tie a brief, concept, or draft to a stored article</h2>
      <p className="desk-copy">
        Platforms are categories only. Nothing here is published to TikTok, X, Medium,
        Pinterest, GitHub, or the letter.
      </p>
      <div className="studio-fields">
        <div className="studio-article-filters">
          <div>
            <label htmlFor="articleQuery">Find an article</label>
            <input
              id="articleQuery"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Title or publisher"
            />
          </div>
          <div>
            <label htmlFor="articlePublisher">Publisher</label>
            <select
              id="articlePublisher"
              value={publisher}
              onChange={(event) => setPublisher(event.target.value)}
            >
              <option value="">All publishers</option>
              {publishers.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="articleVerdict">Verdict</label>
            <select id="articleVerdict" value={verdict} onChange={(event) => setVerdict(event.target.value)}>
              <option value="">All verdicts</option>
              <option value="keep">Kept</option>
              <option value="cut">Cut</option>
              <option value="drop">Dropped</option>
              <option value="scored">Scored</option>
              <option value="unscored">Unscored</option>
            </select>
          </div>
          <div>
            <label htmlFor="articleEdition">Letter</label>
            <select id="articleEdition" value={editionId} onChange={(event) => setEditionId(event.target.value)}>
              <option value="">All letters</option>
              {editions.map((edition) => (
                <option key={edition.id} value={edition.id}>
                  {edition.label}
                </option>
              ))}
              <option value="none">Not in a stored letter</option>
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="sourceArticleId">Source article</label>
          <p className="meta-line">
            {matchingArticles.length} of {articles.length} stored articles
          </p>
          <select
            id="sourceArticleId"
            name="sourceArticleId"
            required
            value={selectedVisible ? sourceArticleId : ""}
            onChange={(event) => setSourceArticleId(event.target.value)}
          >
            <option value="" disabled>
              Choose a stored article
            </option>
            {matchingArticles.map((article) => (
              <option key={article.article_id} value={article.article_id}>
                {articleLabel(article)}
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
        {parents.length > 0 ? (
          <div>
            <label htmlFor="parentId">Grew from</label>
            <select id="parentId" name="parentId" defaultValue="" key={sourceArticleId}>
              <option value="">None. This piece starts from the article.</option>
              {matchingParents.map((parent) => (
                <option key={parent.id} value={parent.id}>
                  {parent.kind} · {platformLabel(parent.platform as StudioPlatform)} · {parent.title} ·{" "}
                  {parent.sourceTitle ?? "source missing"} · {parent.createdAt}
                </option>
              ))}
            </select>
            <p className="platform-blurb">
              Use this when a concept grows from a brief, or a draft grows from a concept.
              Two stored pieces can share a title if they were saved twice. The time and
              source article tell them apart. Only pieces from the chosen article are listed.
            </p>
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
      {saved ? (
        <p className="status-copy" role="status">
          {saved}
        </p>
      ) : null}
    </form>
  );
}

function articleLabel(article: StudioArticleOption): string {
  const verdict = article.verdict ?? (article.scored ? "scored" : "unscored");
  const letter = article.editionLabels[0] ?? "no letter";
  return `${article.publisher}: ${article.title} · ${verdict} · ${letter}`;
}
