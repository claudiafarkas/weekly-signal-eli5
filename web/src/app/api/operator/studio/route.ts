import { cookies } from "next/headers";

import { OPERATOR_COOKIE, operatorCookieIsValid, operatorSecrets } from "@/lib/operator";
import { createStudioObject, loadStudio, removeStudioObject, saveStudioObject } from "@/lib/studio";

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

export async function GET() {
  const denied = await requireOperator();
  if (denied) {
    return denied;
  }
  const studio = await loadStudio();
  if (studio.state === "unavailable") {
    return Response.json({ ok: false, error: studio.reason }, { status: 503 });
  }
  return Response.json({
    ok: true,
    state: studio.state,
    items: studio.state === "ready" ? studio.items : [],
  });
}

export async function POST(request: Request) {
  const denied = await requireOperator();
  if (denied) {
    return denied;
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: "The studio object could not be read." }, { status: 400 });
  }

  const result = await createStudioObject({
    kind: typeof body.kind === "string" ? body.kind : "",
    platform: typeof body.platform === "string" ? body.platform : "",
    sourceArticleId: typeof body.sourceArticleId === "string" ? body.sourceArticleId : "",
    parentId: typeof body.parentId === "string" ? body.parentId : "",
    title: typeof body.title === "string" ? body.title : "",
    body: typeof body.body === "string" ? body.body : "",
    status: typeof body.status === "string" ? body.status : "draft",
  });

  if (!result.ok) {
    return Response.json({ ok: false, error: result.error }, { status: 400 });
  }
  return Response.json({ ok: true, item: result.item });
}

export async function PATCH(request: Request) {
  const denied = await requireOperator();
  if (denied) {
    return denied;
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: "The studio object could not be read." }, { status: 400 });
  }

  const result = await saveStudioObject({
    id: typeof body.id === "string" ? body.id : "",
    platform: typeof body.platform === "string" ? body.platform : "",
    title: typeof body.title === "string" ? body.title : "",
    body: typeof body.body === "string" ? body.body : "",
    status: typeof body.status === "string" ? body.status : "draft",
  });

  if (!result.ok) {
    return Response.json({ ok: false, error: result.error }, { status: 400 });
  }
  return Response.json({ ok: true, item: result.item });
}

export async function DELETE(request: Request) {
  const denied = await requireOperator();
  if (denied) {
    return denied;
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: "The studio object could not be read." }, { status: 400 });
  }

  const result = await removeStudioObject(typeof body.id === "string" ? body.id : "");
  if (!result.ok) {
    return Response.json({ ok: false, error: result.error }, { status: 400 });
  }
  return Response.json({ ok: true });
}
