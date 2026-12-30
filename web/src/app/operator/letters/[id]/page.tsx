import type { Metadata } from "next";
import Link from "next/link";

import { DeskState } from "@/components/DeskState";
import { EditionStories } from "@/components/EditionStories";
import { PageIntro } from "@/components/PageIntro";
import { loadStoredEdition } from "@/lib/editions";
import { requireOperatorPage } from "@/lib/operator";

export const metadata: Metadata = {
  title: "Stored letter",
  robots: { index: false },
};

export const dynamic = "force-dynamic";

export default async function StoredLetterPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireOperatorPage();
  const { id } = await params;
  const stored = await loadStoredEdition(id);

  return (
    <main className="page page-wide">
      <PageIntro
        kicker="Operator"
        title="Stored letter"
        blurb="Use this page to read one saved newsletter edition. If that row is missing, the letters list stays empty."
      />
      <p className="desk-copy">
        <Link className="quiet-link" href="/operator/letters">
          Back to letters
        </Link>
        {" · "}
        <Link className="quiet-link" href={`/operator/letters?view=graph&edition=${id}`}>
          See how these stories branched
        </Link>
      </p>

      {stored.state === "ready" ? (
        <EditionStories
          archive={stored.archive}
          kicker={stored.archive.edition.sent_at ? "Sent letter" : "Stored letter"}
        />
      ) : (
        <DeskState
          kicker="Letters"
          title={stored.state === "empty" ? "That letter is not stored." : "The letter could not be read."}
          detail={
            stored.state === "empty"
              ? "Only editions that were actually saved can be opened."
              : stored.reason
          }
          nextStep="Return to letters and open a stored edition from that list."
        />
      )}
    </main>
  );
}
