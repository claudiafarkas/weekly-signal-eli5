"use client";

import { useCallback, useEffect, useState } from "react";

type RecipientPreview = {
  count: number | null;
  source: "gazette_to" | "subscribers" | "unknown";
  lastSentCount: number | null;
  warning: string | null;
};

type RunPayload = {
  ok?: boolean;
  error?: string;
  status?: "queued" | "running" | "success" | "failure" | "idle";
  run?: {
    id: string;
    started_at: string;
    finished_at: string | null;
    trigger: string;
    status: string;
    mail_sent: boolean;
    sent_count: number | null;
    chosen_count: number | null;
    error_text: string | null;
  } | null;
  edition?: {
    id: string;
    sent_at: string | null;
    created_at: string;
  } | null;
  recipients?: RecipientPreview;
};

const labels: Record<NonNullable<RunPayload["status"]>, string> = {
  queued: "Queued",
  running: "Running",
  success: "Success",
  failure: "Failure",
  idle: "No run stored yet",
};

export function RunDesk() {
  const [payload, setPayload] = useState<RunPayload | null>(null);
  const [busy, setBusy] = useState<"draft" | "send" | null>(null);
  const [error, setError] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);

  const refresh = useCallback(async () => {
    const response = await fetch("/api/operator/runs", { cache: "no-store" });
    const next = (await response.json()) as RunPayload;
    if (!response.ok || !next.ok) {
      setError(next.error ?? "Run status could not be read.");
      return;
    }
    setError("");
    setPayload(next);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (payload?.status !== "queued" && payload?.status !== "running") {
      return;
    }
    const timer = window.setInterval(() => {
      void refresh();
    }, 4000);
    return () => window.clearInterval(timer);
  }, [payload?.status, refresh]);

  async function dispatch(action: "draft" | "send", confirmCount?: number) {
    setBusy(action);
    setError("");
    try {
      const response = await fetch("/api/operator/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, confirmCount }),
      });
      const next = (await response.json()) as RunPayload;
      if (!response.ok || !next.ok) {
        setError(next.error ?? "The run could not be started.");
        return;
      }
      setPayload(next);
      setConfirmOpen(false);
    } catch {
      setError("The run request could not be sent.");
    } finally {
      setBusy(null);
    }
  }

  const status = payload?.status;
  const run = payload?.run;
  const recipients = payload?.recipients;
  const mailLine = run
    ? run.mail_sent
      ? `Sent to ${run.sent_count ?? "unknown"}`
      : "Not sent"
    : null;

  return (
    <section className="desk-card run-bar" aria-labelledby="run-heading">
      <div className="run-bar-copy">
        <h2 id="run-heading" className="run-heading">
          Letter run
        </h2>
        <p className="run-line">
          <span>{status ? labels[status] : "Reading status…"}</span>
          {run ? <span>{formatStamp(run.started_at)}</span> : null}
          {mailLine ? <span>{mailLine}</span> : null}
        </p>
        {run?.error_text ? <p className="form-error">{run.error_text}</p> : null}
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      <div className="run-bar-actions">
        <button
          className="solid-button run-button"
          type="button"
          title="Generate draft stores a letter and does not mail it."
          onClick={() => void dispatch("draft")}
          disabled={busy !== null}
        >
          {busy === "draft" ? "Starting…" : "Generate draft"}
        </button>
        <button
          className="quiet-button run-button"
          type="button"
          title={sendHint(recipients)}
          onClick={() => setConfirmOpen(true)}
          disabled={busy !== null || recipients?.count === null || recipients?.count === undefined}
        >
          Send
        </button>
      </div>
      {confirmOpen && recipients?.count !== null && recipients?.count !== undefined ? (
        <div className="studio-modal-backdrop" onClick={() => setConfirmOpen(false)}>
          <div
            className="confirm-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="send-confirm-heading"
            onClick={(event) => event.stopPropagation()}
          >
            <p className="kicker">Confirm send</p>
            <h2 id="send-confirm-heading">Mail the latest stored letter?</h2>
            <p className="desk-copy">
              This desk counts {recipients.count}{" "}
              {recipients.count === 1 ? "recipient" : "recipients"}
              {recipients.source === "gazette_to" ? " on GAZETTE_TO" : " among active subscribers"}.
              {recipients.lastSentCount !== null
                ? ` The last send mailed ${recipients.lastSentCount}.`
                : ""}
            </p>
            {recipients.warning ? <p className="meta-line">{recipients.warning}</p> : null}
            {payload?.edition?.sent_at ? (
              <p className="meta-line">The latest stored letter is already marked sent.</p>
            ) : null}
            <div className="studio-card-actions">
              <button
                className="solid-button"
                type="button"
                disabled={busy !== null}
                onClick={() => void dispatch("send", recipients.count ?? undefined)}
              >
                {busy === "send" ? "Sending…" : `Send to ${recipients.count}`}
              </button>
              <button className="quiet-button" type="button" onClick={() => setConfirmOpen(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function sendHint(recipients: RecipientPreview | undefined): string {
  if (!recipients || recipients.count === null) {
    return "Send mails the latest stored letter after you confirm the recipient count. Recipient count is unread, so Send stays closed.";
  }
  const countLine =
    recipients.source === "gazette_to"
      ? `This desk counts ${recipients.count} on GAZETTE_TO.`
      : `This desk counts ${recipients.count} active subscribers.`;
  const warning = recipients.warning ? ` ${recipients.warning}` : "";
  return `Send mails the latest stored letter after you confirm the recipient count. ${countLine}${warning}`;
}

function formatStamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}
