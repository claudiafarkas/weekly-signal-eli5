import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { RunDesk } from "@/components/RunDesk";
import {
  OPERATOR_COOKIE,
  operatorCookieIsValid,
  operatorCookieOptions,
  operatorSecrets,
} from "@/lib/operator";

export const metadata: Metadata = {
  title: "Operator desk",
  robots: { index: false },
};

export const dynamic = "force-dynamic";

async function leaveDesk() {
  "use server";
  const jar = await cookies();
  jar.set(OPERATOR_COOKIE, "", { ...operatorCookieOptions(), maxAge: 0 });
  redirect("/operator/login");
}

export default async function OperatorPage() {
  const secrets = operatorSecrets();
  const jar = await cookies();
  const allowed = secrets
    ? await operatorCookieIsValid(jar.get(OPERATOR_COOKIE)?.value, secrets.session)
    : false;
  if (!allowed) {
    redirect("/operator/login");
  }

  return (
    <main className="page narrow">
      <p className="kicker">Operator</p>
      <h1>The desk</h1>
      <p className="promise">
        Later pages will sit in this shell. For now the desk can start a run and
        read the stored status.
      </p>
      <p className="desk-copy">
        <Link href="/operator/lineage">Stored lineage</Link>
      </p>
      <RunDesk />
      <form action={leaveDesk}>
        <button className="text-button" type="submit">
          Close the desk
        </button>
      </form>
    </main>
  );
}
