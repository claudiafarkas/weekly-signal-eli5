"use client";

import { useState } from "react";

import { StudioBoard } from "@/components/StudioBoard";
import { StudioForm } from "@/components/StudioForm";
import type { StudioArticleOption, StudioEditionOption, StudioItem } from "@/lib/studio";

type StudioOption = {
  id: string;
  title: string;
  kind: string;
  platform: string;
  sourceArticleId: string;
  sourceTitle: string | null;
  createdAt: string;
};

export function StudioDesk({
  items,
  articles,
  editions,
  parents,
  defaultArticleId = "",
}: {
  items: StudioItem[];
  articles: StudioArticleOption[];
  editions: StudioEditionOption[];
  parents: StudioOption[];
  defaultArticleId?: string;
}) {
  const [formOpen, setFormOpen] = useState(Boolean(defaultArticleId));

  return (
    <>
      <div className="studio-board-toolbar">
        <div>
          <p className="kicker">Kanban</p>
          <h2>Platform board</h2>
        </div>
        <button className="solid-button" type="button" onClick={() => setFormOpen(true)}>
          New piece
        </button>
      </div>
      <StudioBoard items={items} />
      {formOpen ? (
        <div className="studio-modal-backdrop" onClick={() => setFormOpen(false)}>
          <div
            className="studio-form-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="studio-form-heading"
            onClick={(event) => event.stopPropagation()}
          >
            <StudioForm
              defaultArticleId={defaultArticleId}
              articles={articles}
              editions={editions}
              parents={parents}
            />
            <button className="quiet-button" type="button" onClick={() => setFormOpen(false)}>
              Close
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
