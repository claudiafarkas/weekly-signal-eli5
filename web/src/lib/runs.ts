import type { PipelineRunRow } from "@/lib/supabase";

export type RunViewStatus = "queued" | "running" | "success" | "failure" | "idle";

export type RunView = {
  status: RunViewStatus;
  run: PipelineRunRow | null;
};

const QUEUED_WINDOW_MS = 20 * 60 * 1000;

export function mapStoredStatus(status: PipelineRunRow["status"]): RunViewStatus {
  if (status === "running") {
    return "running";
  }
  if (status === "succeeded") {
    return "success";
  }
  return "failure";
}

export function viewFromRun(
  run: PipelineRunRow | null,
  dispatchedAt: number | null,
): RunView {
  if (run?.status === "running") {
    return { status: "running", run };
  }

  if (dispatchedAt && Date.now() - dispatchedAt < QUEUED_WINDOW_MS) {
    const started = run ? Date.parse(run.started_at) : Number.NaN;
    if (!run || Number.isNaN(started) || started < dispatchedAt) {
      return { status: "queued", run };
    }
  }

  if (!run) {
    return { status: "idle", run: null };
  }

  return { status: mapStoredStatus(run.status), run };
}
