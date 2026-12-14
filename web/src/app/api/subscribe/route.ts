import { normalizeEmail } from "@/lib/email";
import { saveLocalSignup } from "@/lib/signups";
import { saveHostedSignup, supabaseConfig } from "@/lib/supabase";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { ok: false, error: "Enter a valid email address." },
      { status: 400 },
    );
  }

  const email = normalizeEmail(
    typeof body === "object" && body !== null && "email" in body
      ? (body as { email: unknown }).email
      : null,
  );

  if (!email) {
    return Response.json(
      { ok: false, error: "Enter a valid email address." },
      { status: 400 },
    );
  }

  const config = supabaseConfig();
  try {
    if (config) {
      const result = await saveHostedSignup(config, email);
      return Response.json({ ok: true, storage: "hosted", ...result });
    }
    const result = await saveLocalSignup(email);
    return Response.json({ ok: true, storage: "local", ...result });
  } catch {
    return Response.json(
      { ok: false, error: "The address could not be saved. Try again." },
      { status: 500 },
    );
  }
}
