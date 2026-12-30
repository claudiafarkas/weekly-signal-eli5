import { cookies } from "next/headers";

import { brainstorm } from "@/lib/brainstorm";
import { OPERATOR_COOKIE, operatorCookieIsValid, operatorSecrets } from "@/lib/operator";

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

export async function POST(request: Request) {
  const denied = await requireOperator();
  if (denied) {
    return denied;
  }

  let question = "";
  try {
    const body = (await request.json()) as { question?: unknown };
    question = typeof body.question === "string" ? body.question : "";
  } catch {
    return Response.json({ ok: false, error: "Ask a question about the stored research." }, { status: 400 });
  }

  const result = await brainstorm(question);
  if (!result.ok) {
    const status = result.error.includes("LLM_API_KEY") ? 503 : 400;
    return Response.json(result, { status });
  }
  return Response.json(result);
}
