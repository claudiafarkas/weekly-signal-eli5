import { cookies } from "next/headers";

import { dispatchWeeklyWorkflow, githubDispatchConfig } from "@/lib/github";
import { OPERATOR_COOKIE, operatorCookieIsValid, operatorSecrets } from "@/lib/operator";
import { loadRecipientPreview } from "@/lib/recipients";
import { viewFromRun } from "@/lib/runs";
import { latestEdition, latestPipelineRun, supabaseConfig } from "@/lib/supabase";

const DISPATCH_COOKIE = "ws_dispatch";

async function requireOperator(): Promise<Response | null> {
  const secrets = operatorSecrets();
  const jar = await cookies();
  const allowed = secrets
    ? await operatorCookieIsValid(jar.get(OPERATOR_COOKIE)?.value, secrets.session)
    : false;
  if (!allowed) {
    return Response.json({ ok: false, error: "The operator gate is closed." }, { status: 401 });
  }
  return null;
}

async function currentView() {
  const config = supabaseConfig();
  if (!config) {
    return Response.json({ ok: false, error: "Supabase is not configured." }, { status: 503 });
  }
  const jar = await cookies();
  const dispatchedAt = Number(jar.get(DISPATCH_COOKIE)?.value ?? "");
  const [run, edition, recipients] = await Promise.all([
    latestPipelineRun(config),
    latestEdition(config),
    loadRecipientPreview(),
  ]);
  const view = viewFromRun(run, Number.isFinite(dispatchedAt) ? dispatchedAt : null);
  return Response.json({
    ok: true,
    ...view,
    edition: edition
      ? {
          id: edition.id,
          sent_at: edition.sent_at,
          created_at: edition.created_at,
        }
      : null,
    recipients,
  });
}

export async function GET() {
  const denied = await requireOperator();
  if (denied) {
    return denied;
  }
  try {
    return await currentView();
  } catch {
    return Response.json({ ok: false, error: "Run status could not be read." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const denied = await requireOperator();
  if (denied) {
    return denied;
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }
  const action = body.action === "send" ? "send" : "draft";

  if (action === "send") {
    const recipients = await loadRecipientPreview();
    const confirmCount = typeof body.confirmCount === "number" ? body.confirmCount : Number(body.confirmCount);
    if (recipients.count === null) {
      return Response.json(
        { ok: false, error: recipients.warning ?? "Recipient count could not be confirmed." },
        { status: 400 },
      );
    }
    if (confirmCount !== recipients.count) {
      return Response.json(
        {
          ok: false,
          error: `Confirm the recipient count before sending. This desk currently counts ${recipients.count}.`,
        },
        { status: 400 },
      );
    }
    const config = supabaseConfig();
    if (!config) {
      return Response.json({ ok: false, error: "Supabase is not configured." }, { status: 503 });
    }
    const edition = await latestEdition(config);
    if (!edition) {
      return Response.json({ ok: false, error: "No stored letter is ready to send." }, { status: 400 });
    }
  }

  const github = githubDispatchConfig();
  if (!github) {
    return Response.json(
      { ok: false, error: "GitHub dispatch is not configured on this server." },
      { status: 503 },
    );
  }

  try {
    await dispatchWeeklyWorkflow(github, action);
  } catch {
    return Response.json({ ok: false, error: "GitHub refused the dispatch." }, { status: 502 });
  }

  const jar = await cookies();
  jar.set(DISPATCH_COOKIE, String(Date.now()), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 20 * 60,
  });

  try {
    return await currentView();
  } catch {
    return Response.json({ ok: true, status: "queued", run: null });
  }
}
