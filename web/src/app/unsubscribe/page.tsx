import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { supabaseConfig, unsubscribe } from "@/lib/supabase";

export const metadata: Metadata = {
  title: "Unsubscribe · The Cloud's Gazette",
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
    <main className="note">
      <p className="kicker">Unsubscribe</p>
      {done ? (
        <>
          <h1>You&apos;re off the list.</h1>
          <p>No more Sunday letters will be sent to this address.</p>
        </>
      ) : missing || !token ? (
        <>
          <h1>That link didn&apos;t work.</h1>
          <p>Use the unsubscribe link at the bottom of any issue.</p>
        </>
      ) : (
        <>
          <h1>Leave the list?</h1>
          <p>You&apos;ll stop getting The Cloud&apos;s Gazette.</p>
          <form action={leaveList} className="fields">
            <input type="hidden" name="token" value={token} />
            <button type="submit">Unsubscribe</button>
          </form>
        </>
      )}
      <p>
        <Link href="/">Back to the letter</Link>
      </p>
    </main>
  );
}
