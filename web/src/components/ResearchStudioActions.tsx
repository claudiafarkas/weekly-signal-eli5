"use client";

import Link from "next/link";
import { useState } from "react";

export function ResearchStudioActions({
  articleId,
  title,
  description,
}: {
  articleId: string;
  title: string;
  description: string | null;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function saveForLater() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/operator/studio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "draft",
          platform: "uncategorized",
          sourceArticleId: articleId,
          parentId: "",
          title,
          body: description ?? "",
          status: "draft",
        }),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        setError(payload.error ?? "The story could not be saved for later.");
        return;
      }
      setMessage("Saved to Uncategorized in Studio.");
    } catch {
      setError("The studio request could not be sent.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="research-studio-actions">
      <Link className="quiet-link" href={`/operator/studio?article=${articleId}`}>
        Add to studio
      </Link>
      <button className="quiet-button" type="button" onClick={() => void saveForLater()} disabled={busy}>
        {busy ? "Saving…" : "Save for later"}
      </button>
      {message ? (
        <p className="status-copy" role="status">
          {message}{" "}
          <Link className="quiet-link" href="/operator/studio">
            Open Studio
          </Link>
        </p>
      ) : null}
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
