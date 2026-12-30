import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import {
  OPERATOR_COOKIE,
  createOperatorCookie,
  operatorCookieIsValid,
  operatorCookieOptions,
  operatorSecrets,
  secretsMatch,
} from "@/lib/operator";

export const metadata: Metadata = {
  title: "Operator",
  robots: { index: false },
};

async function enterGate(formData: FormData) {
  "use server";
  const secrets = operatorSecrets();
  const given = String(formData.get("secret") ?? "");
  if (!secrets || !secretsMatch(given, secrets.gate)) {
    redirect("/operator/login?denied=1");
  }
  const jar = await cookies();
  jar.set(OPERATOR_COOKIE, await createOperatorCookie(secrets.session), operatorCookieOptions());
  redirect("/operator");
}

export default async function OperatorLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string }>;
}) {
  const secrets = operatorSecrets();
  const jar = await cookies();
  if (secrets && (await operatorCookieIsValid(jar.get(OPERATOR_COOKIE)?.value, secrets.session))) {
    redirect("/operator");
  }
  const { denied } = await searchParams;

  return (
    <main className="page narrow">
      <p className="kicker">Operator</p>
      <h1>The desk is locked.</h1>
      <p className="promise">This door is for one person. It is not a public account.</p>
      {secrets ? (
        <form action={enterGate} className="gate-form">
          <label htmlFor="secret">Operator secret</label>
          <input id="secret" name="secret" type="password" autoComplete="current-password" required />
          <button type="submit">Open the desk</button>
          {denied ? (
            <p className="form-error" role="alert">
              That secret did not open the gate.
            </p>
          ) : null}
        </form>
      ) : (
        <p className="empty-copy">The operator gate is not configured on this server.</p>
      )}
    </main>
  );
}
