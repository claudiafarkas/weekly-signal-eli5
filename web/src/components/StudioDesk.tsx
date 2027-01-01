"use client";

import { useState } from "react";

import { StudioBoard } from "@/components/StudioBoard";
import { StudioForm } from "@/components/StudioForm";
import type { StudioArticleOption, StudioItem } from "@/lib/studio";

export function StudioDesk({
  items,
  articles,
  defaultArticleId = "",
}: {
  items: StudioItem[];
  articles: StudioArticleOption[];
  defaultArticleId?: string;
}) {
  const [formOpen, setFormOpen] = useState(Boolean(defaultArticleId));

  return (
    <>
      <StudioBoard items={items} onNewPiece={() => setFormOpen(true)} />
      {formOpen ? (
        <div className="studio-modal-backdrop" onClick={() => setFormOpen(false)}>
          <div
            className="studio-form-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="studio-form-heading"
            onClick={(event) => event.stopPropagation()}
          >
            <StudioForm defaultArticleId={defaultArticleId} articles={articles} />
            <button className="quiet-button" type="button" onClick={() => setFormOpen(false)}>
              Close
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
