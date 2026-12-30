import Link from "next/link";

import { EditionStories } from "@/components/EditionStories";
import { SubscribeForm } from "@/components/SubscribeForm";
import { loadLatestSentEdition } from "@/lib/editions";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const archive = await loadLatestSentEdition();

  return (
    <main className="page">
      <section className="hero">
        <p className="kicker">The Weekly Signal</p>
        <h1>Less noise. More signal.</h1>
        <p className="promise">
          One Sunday letter, The Cloud&apos;s Gazette. Three to five stories from
          the week, in plain words.
        </p>
      </section>

      <section className="offer" aria-label="Get the letter">
        <SubscribeForm />
      </section>

      {archive.state === "ready" ? (
        <EditionStories archive={archive.archive} />
      ) : (
        <section className="edition empty-edition" aria-labelledby="edition-heading">
          <p className="kicker">Latest sent letter</p>
          <h2 id="edition-heading">
            {archive.state === "empty" ? "No letter has been archived yet." : "The archive is quiet."}
          </h2>
          <p className="empty-copy">
            {archive.state === "empty"
              ? "When a Sunday edition is stored and sent, it will appear here. Nothing on this page is a sample issue."
              : archive.reason}
          </p>
        </section>
      )}

      <p className="home-note">
        <Link href="/subscribe">Subscribe on its own page</Link>
      </p>
    </main>
  );
}
