"use client";

import { useCallback, useEffect, useState } from "react";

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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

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

  async function startRun() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/operator/runs", { method: "POST" });
      const next = (await response.json()) as RunPayload;
      if (!response.ok || !next.ok) {
        setError(next.error ?? "The run could not be started.");
        return;
      }
      setPayload(next);
    } catch {
      setError("The run request could not be sent.");
    } finally {
      setBusy(false);
    }
  }

  const status = payload?.status;
  const run = payload?.run;

  return (
    <section className="desk-card" aria-labelledby="run-heading">
      <p className="kicker">Pipeline</p>
      <h2 id="run-heading">Sunday run</h2>
      <p className="desk-copy">
        Starting a run asks GitHub to run the Weekly Gazette Action. Python still
        does the work. This page only reads the stored run afterward.
      </p>
      <p className="run-status" data-status={status ?? "idle"}>
        {status ? labels[status] : "Reading status…"}
      </p>
      {run ? (
        <dl className="run-facts">
          <div>
            <dt>Started</dt>
            <dd>{formatStamp(run.started_at)}</dd>
          </div>
          <div>
            <dt>Trigger</dt>
            <dd>{run.trigger}</dd>
          </div>
          <div>
            <dt>Mail</dt>
            <dd>{run.mail_sent ? `Sent to ${run.sent_count ?? 0}` : "Not sent"}</dd>
          </div>
          {run.error_text ? (
            <div>
              <dt>Error</dt>
              <dd>{run.error_text}</dd>
            </div>
          ) : null}
        </dl>
      ) : status ? (
        <p className="desk-copy">No pipeline run is stored yet.</p>
      ) : null}
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <button className="solid-button" type="button" onClick={() => void startRun()} disabled={busy}>
        {busy ? "Starting…" : "Start a run"}
      </button>
    </section>
  );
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
