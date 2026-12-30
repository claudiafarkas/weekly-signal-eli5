import type { Metadata } from "next";

import { PageIntro } from "@/components/PageIntro";

export const metadata: Metadata = {
  title: "About",
};

export default function AboutPage() {
  return (
    <main className="page">
      <PageIntro
        kicker="About"
        title="Claudia Farkas"
        blurb="Use this page to see who writes The Cloud's Gazette and how the Sunday letter is put together."
      />
      <section className="gate-card">
        <p>
          Claudia Farkas writes and edits The Cloud&apos;s Gazette, the Sunday letter
          from The Weekly Signal. Each week she picks three to five cloud and AI
          stories worth understanding and explains them in plain words. The letter
          is meant to take about ten minutes.
        </p>
        <p>
          There is no staff and no advertising. To write to the editor, reply to
          the Sunday letter once it arrives.
        </p>
      </section>
    </main>
  );
}
