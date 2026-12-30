"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { CopyButton } from "@/components/CopyButton";
import { StatusPill } from "@/components/StatusPill";
import { PLATFORM_BLURBS, platformLabel, STUDIO_PLATFORMS } from "@/lib/studio";
import type { StudioItem } from "@/lib/studio";
import type { StudioPlatform, StudioStatus } from "@/lib/supabase";

const BOARD_KEY = "ws_studio_board";

type BoardPrefs = {
  hidden: StudioPlatform[];
  collapsed: StudioPlatform[];
  expanded: StudioPlatform[];
};

const DEFAULT_PREFS: BoardPrefs = { hidden: [], collapsed: [], expanded: [] };

export function StudioBoard({ items }: { items: StudioItem[] }) {
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<StudioItem | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [prefs, setPrefs] = useState<BoardPrefs>(DEFAULT_PREFS);
  const openItem = items.find((item) => item.id === openId) ?? null;

  useEffect(() => {
    setPrefs(readPrefs());
  }, []);

  function updatePrefs(next: BoardPrefs) {
    setPrefs(next);
    window.localStorage.setItem(BOARD_KEY, JSON.stringify(next));
  }

  const visiblePlatforms = STUDIO_PLATFORMS.filter((platform) => !prefs.hidden.includes(platform.id));
  const hiddenPlatforms = STUDIO_PLATFORMS.filter((platform) => prefs.hidden.includes(platform.id));

  function isCollapsed(platform: StudioPlatform, count: number) {
    if (prefs.expanded.includes(platform)) {
      return false;
    }
    if (prefs.collapsed.includes(platform)) {
      return true;
    }
    return count === 0;
  }

  return (
    <section className="studio-board" aria-label="Studio kanban">
      <div className="studio-board-toolbar studio-board-tools">
        {hiddenPlatforms.length > 0 ? (
          <div className="studio-restore">
            <p className="meta-line">Hidden columns</p>
            <div className="studio-card-actions">
              {hiddenPlatforms.map((platform) => (
                <button
                  key={platform.id}
                  className="quiet-button"
                  type="button"
                  onClick={() =>
                    updatePrefs({
                      ...prefs,
                      hidden: prefs.hidden.filter((id) => id !== platform.id),
                    })
                  }
                >
                  Show {platform.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <div className="studio-kanban">
        {visiblePlatforms.map((platform) => (
          <StudioColumn
            key={platform.id}
            platform={platform.id}
            label={platform.label}
            items={items.filter((item) => item.platform === platform.id)}
            collapsed={isCollapsed(
              platform.id,
              items.filter((item) => item.platform === platform.id).length,
            )}
            openId={openId}
            onOpen={setOpenId}
            onDelete={(item) => {
              setDeleteError("");
              setPendingDelete(item);
            }}
            onToggle={() => {
              const count = items.filter((item) => item.platform === platform.id).length;
              const collapsed = isCollapsed(platform.id, count);
              updatePrefs({
                ...prefs,
                collapsed: collapsed
                  ? prefs.collapsed.filter((id) => id !== platform.id)
                  : [...prefs.collapsed.filter((id) => id !== platform.id), platform.id],
                expanded: collapsed
                  ? [...prefs.expanded.filter((id) => id !== platform.id), platform.id]
                  : prefs.expanded.filter((id) => id !== platform.id),
              });
            }}
            onHide={() =>
              updatePrefs({
                ...prefs,
                hidden: [...prefs.hidden, platform.id],
                collapsed: prefs.collapsed.filter((id) => id !== platform.id),
              })
            }
          />
        ))}
      </div>

      {openItem ? (
        <StudioDive key={openItem.id} item={openItem} onClose={() => setOpenId(null)} />
      ) : null}
      {pendingDelete ? (
        <div
          className="studio-modal-backdrop"
          onClick={() => {
            if (!deleting) {
              setPendingDelete(null);
            }
          }}
        >
          <div
            className="confirm-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="studio-delete-heading"
            onClick={(event) => event.stopPropagation()}
          >
            <p className="kicker">Delete piece</p>
            <h2 id="studio-delete-heading">Delete {pendingDelete.title}?</h2>
            <p className="desk-copy">This removes the stored studio piece from its column. The source article stays.</p>
            {deleteError ? (
              <p className="form-error" role="alert">
                {deleteError}
              </p>
            ) : null}
            <div className="studio-card-actions">
              <button
                className="solid-button"
                type="button"
                disabled={deleting}
                onClick={() => {
                  void (async () => {
                    setDeleting(true);
                    setDeleteError("");
                    try {
                      const response = await fetch("/api/operator/studio", {
                        method: "DELETE",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ id: pendingDelete.id }),
                      });
                      const payload = (await response.json()) as { ok?: boolean; error?: string };
                      if (!response.ok || !payload.ok) {
                        setDeleteError(payload.error ?? "The studio piece could not be deleted.");
                        return;
                      }
                      if (openId === pendingDelete.id) {
                        setOpenId(null);
                      }
                      setPendingDelete(null);
                      router.refresh();
                    } catch {
                      setDeleteError("The studio request could not be sent.");
                    } finally {
                      setDeleting(false);
                    }
                  })();
                }}
              >
                {deleting ? "Deleting…" : "Delete"}
              </button>
              <button
                className="quiet-button"
                type="button"
                disabled={deleting}
                onClick={() => setPendingDelete(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function StudioColumn({
  platform,
  label,
  items,
  collapsed,
  openId,
  onOpen,
  onDelete,
  onToggle,
  onHide,
}: {
  platform: StudioPlatform;
  label: string;
  items: StudioItem[];
  collapsed: boolean;
  openId: string | null;
  onOpen: (id: string) => void;
  onDelete: (item: StudioItem) => void;
  onToggle: () => void;
  onHide: () => void;
}) {
  return (
    <section
      className={`studio-kanban-column${collapsed ? " is-collapsed" : ""}`}
      aria-labelledby={`studio-${platform}-heading`}
    >
      <header className="studio-kanban-head">
        <div>
          <p className="kicker">{label}</p>
          <h3 id={`studio-${platform}-heading`}>
            {items.length} {items.length === 1 ? "piece" : "pieces"}
          </h3>
        </div>
        <div className="studio-column-actions">
          <button className="quiet-button" type="button" onClick={onToggle} aria-expanded={!collapsed}>
            {collapsed ? "Expand" : "Collapse"}
          </button>
          <button className="quiet-button" type="button" onClick={onHide}>
            Hide
          </button>
        </div>
      </header>
      {collapsed ? null : (
        <>
          <p className="platform-blurb">{PLATFORM_BLURBS[platform]}</p>
          {items.length === 0 ? (
            <p className="empty-copy">No stored pieces in this column yet.</p>
          ) : (
            <ul className="studio-kanban-list">
              {items.map((item) => (
                <li key={item.id} className={openId === item.id ? "is-open" : undefined}>
                  <p className="item-title">{item.title}</p>
                  <p className="pill-row">
                    <StatusPill label={item.kind} />
                    <StatusPill
                      label={item.status}
                      tone={item.status === "approved" ? "filled" : "outline"}
                    />
                  </p>
                  <p className="meta-line">{item.createdLabel}</p>
                  <p className="meta-line">
                    Source: {item.sourceTitle ?? "The source article is no longer stored."}
                  </p>
                  {item.body ? <p className="desk-copy">{item.body}</p> : null}
                  <div className="studio-card-actions">
                    <button className="quiet-button" type="button" onClick={() => onOpen(item.id)}>
                      Dive deeper
                    </button>
                    <CopyButton text={[item.title, item.body ?? ""].filter(Boolean).join("\n\n")} />
                    <button className="quiet-button studio-delete" type="button" onClick={() => onDelete(item)}>
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

function StudioDive({ item, onClose }: { item: StudioItem; onClose: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState(item.title);
  const [body, setBody] = useState(item.body ?? "");
  const [platform, setPlatform] = useState<StudioPlatform>(item.platform);
  const [status, setStatus] = useState<StudioStatus>(item.status);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [agentNote, setAgentNote] = useState(
    "The studio agent is not connected yet. These buttons show the later workflow.",
  );

  const dirty = useMemo(
    () =>
      title !== item.title ||
      body !== (item.body ?? "") ||
      platform !== item.platform ||
      status !== item.status,
    [body, item.body, item.platform, item.status, item.title, platform, status, title],
  );

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function onSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSaved("");
    try {
      const response = await fetch("/api/operator/studio", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, title, body, platform, status }),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        setError(payload.error ?? "The studio object could not be stored.");
        return;
      }
      setSaved("Saved to this tile. Nothing here is published.");
      router.refresh();
    } catch {
      setError("The studio request could not be sent.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="studio-modal-backdrop" onClick={onClose}>
      <div
        className="studio-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="studio-dive-heading"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="studio-dive-main">
          <p className="kicker">Dive deeper</p>
          <h2 id="studio-dive-heading">{item.title}</h2>
          <p className="pill-row">
            <StatusPill label={platformLabel(item.platform)} />
            <StatusPill label={item.kind} />
            <StatusPill label={item.status} tone={item.status === "approved" ? "filled" : "outline"} />
          </p>
          <p className="desk-copy">
            Source: {item.sourceTitle ?? "The source article is no longer stored."}
            {item.parent_id ? " · Grew from an earlier studio piece." : " · Started from the article."}
          </p>
          <form className="studio-dive-form" onSubmit={onSave}>
            <label htmlFor="dive-title">Title</label>
            <input
              id="dive-title"
              value={title}
              maxLength={180}
              onChange={(event) => setTitle(event.target.value)}
            />
            <label htmlFor="dive-platform">Platform category</label>
            <select
              id="dive-platform"
              value={platform}
              onChange={(event) => setPlatform(event.target.value as StudioPlatform)}
            >
              {STUDIO_PLATFORMS.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
            <p className="platform-blurb">{PLATFORM_BLURBS[platform]}</p>
            <label htmlFor="dive-status">Status</label>
            <select
              id="dive-status"
              value={status}
              onChange={(event) => setStatus(event.target.value as StudioStatus)}
            >
              <option value="draft">Draft</option>
              <option value="review">Review</option>
              <option value="approved">Approved</option>
            </select>
            <label htmlFor="dive-body">Working notes</label>
            <textarea
              id="dive-body"
              value={body}
              onChange={(event) => setBody(event.target.value)}
            />
            <div className="studio-card-actions">
              <button className="solid-button" type="submit" disabled={busy || !dirty}>
                {busy ? "Saving…" : "Save changes"}
              </button>
              <button className="quiet-button" type="button" onClick={onClose}>
                Close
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
        </div>
        <aside className="studio-agent" aria-labelledby="studio-agent-heading">
          <p className="kicker">Studio agent</p>
          <h2 id="studio-agent-heading">Develop this piece</h2>
          <p className="desk-copy">
            Later this panel will read the stored article and help you grow the idea.
            For now it is a visual workspace only.
          </p>
          <div className="studio-agent-actions">
            <button
              className="quiet-button"
              type="button"
              onClick={() =>
                setAgentNote("Develop more ideas will ask the stored research for angles. Not connected yet.")
              }
            >
              Develop more ideas
            </button>
            <button
              className="quiet-button"
              type="button"
              onClick={() =>
                setAgentNote("Proofread will check the working notes against the source article. Not connected yet.")
              }
            >
              Proofread
            </button>
            <button
              className="quiet-button"
              type="button"
              onClick={() =>
                setAgentNote(
                  "Rewrite for this platform will reshape the notes using the platform blurb. Not connected yet.",
                )
              }
            >
              Rewrite for this platform
            </button>
          </div>
          <p className="empty-copy" role="status">
            {agentNote}
          </p>
        </aside>
      </div>
    </div>
  );
}

function readPrefs(): BoardPrefs {
  try {
    const raw = window.localStorage.getItem(BOARD_KEY);
    if (!raw) {
      return DEFAULT_PREFS;
    }
    const parsed = JSON.parse(raw) as Partial<BoardPrefs>;
    const allowed = new Set(STUDIO_PLATFORMS.map((platform) => platform.id));
    return {
      hidden: (parsed.hidden ?? []).filter((id): id is StudioPlatform => allowed.has(id as StudioPlatform)),
      collapsed: (parsed.collapsed ?? []).filter((id): id is StudioPlatform =>
        allowed.has(id as StudioPlatform),
      ),
      expanded: (parsed.expanded ?? []).filter((id): id is StudioPlatform =>
        allowed.has(id as StudioPlatform),
      ),
    };
  } catch {
    return DEFAULT_PREFS;
  }
}
