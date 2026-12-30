import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { PageIntro } from "@/components/PageIntro";
import { supabaseConfig, unsubscribe } from "@/lib/supabase";

export const metadata: Metadata = {
  title: "Unsubscribe",
  robots: { index: false },
};

async function leaveList(formData: FormData) {
  "use server";
  const token = String(formData.get("token") ?? "");
  const config = supabaseConfig();
  const found = config ? await unsubscribe(config, token) : false;
  redirect(`/unsubscribe?${found ? "done=1" : "missing=1"}`);
}

export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; done?: string; missing?: string }>;
}) {
  const { token, done, missing } = await searchParams;

  return (
    <main className="page">
      <PageIntro
        kicker="Unsubscribe"
        title="Leave the list"
        blurb="Use this page to stop the Sunday letter. The link at the bottom of an issue opens the right address."
      />
      <section className="gate-card">
        {done ? (
          <>
            <h2>You&apos;re off the list.</h2>
            <p>No more Sunday letters will be sent to this address.</p>
          </>
        ) : missing || !token ? (
          <>
            <h2>That link didn&apos;t work.</h2>
            <p>Use the unsubscribe link at the bottom of any issue.</p>
          </>
        ) : (
          <>
            <h2>Leave the list?</h2>
            <p>You&apos;ll stop getting The Cloud&apos;s Gazette.</p>
            <form action={leaveList} className="fields">
              <input type="hidden" name="token" value={token} />
              <button type="submit">Unsubscribe</button>
            </form>
          </>
        )}
      </section>
    </main>
  );
}
