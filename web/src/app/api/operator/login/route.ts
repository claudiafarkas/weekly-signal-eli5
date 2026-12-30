import { cookies } from "next/headers";

import {
  OPERATOR_COOKIE,
  createOperatorCookie,
  operatorCookieOptions,
  operatorSecrets,
  secretsMatch,
} from "@/lib/operator";

export async function POST(request: Request) {
  const secrets = operatorSecrets();
  if (!secrets) {
    return Response.json({ ok: false, error: "The operator gate is not configured." }, { status: 503 });
  }

  let given = "";
  const contentType = request.headers.get("content-type") ?? "";
  try {
    if (contentType.includes("application/json")) {
      const body = (await request.json()) as { secret?: unknown };
      given = typeof body.secret === "string" ? body.secret : "";
    } else {
      const form = await request.formData();
      given = String(form.get("secret") ?? "");
    }
  } catch {
    return Response.json({ ok: false, error: "Enter the operator secret." }, { status: 400 });
  }

  if (!secretsMatch(given, secrets.gate)) {
    return Response.json({ ok: false, error: "That secret did not open the gate." }, { status: 401 });
  }

  const jar = await cookies();
  jar.set(OPERATOR_COOKIE, await createOperatorCookie(secrets.session), operatorCookieOptions());
  return Response.json({ ok: true });
}
