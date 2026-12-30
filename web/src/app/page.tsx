import { EditionStories } from "@/components/EditionStories";
import { SubscribeForm } from "@/components/SubscribeForm";
import { loadLatestSentEdition } from "@/lib/editions";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const archive = await loadLatestSentEdition();

  return (
    <main className="page letter-page">
      <header className="letter-masthead">
        <p className="kicker">The Weekly Signal</p>
        <h1>The Cloud&apos;s Gazette</h1>
        <p className="letter-deck">Less noise. More signal.</p>
        <p className="letter-why">
          Sunday brings a short letter on the technology, data, and business
          stories worth understanding. Each issue takes three to five pieces and
          explains them in plain words, so you can follow what happened without
          reading every feed. Subscribe if you want that briefing in one place,
          about ten minutes, with no ads and no extra mail.
        </p>
      </header>

      <section className="offer letter-offer" aria-label="Get the letter">
        <SubscribeForm />
      </section>

      {archive.state === "ready" ? (
        <EditionStories archive={archive.archive} variant="letter" />
      ) : (
        <section className="edition empty-edition letter-edition" aria-labelledby="edition-heading">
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
    </main>
  );
}
