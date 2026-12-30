import type { Metadata } from "next";

import { PageIntro } from "@/components/PageIntro";

export const metadata: Metadata = {
  title: "Privacy",
};

export default function PrivacyPage() {
  return (
    <main className="page">
      <PageIntro
        kicker="Privacy"
        title="Your address"
        blurb="Use this page to see how a subscriber address is stored and that it is not sold or shared."
      />
      <section className="gate-card">
        <p>
          The address you enter is stored so the Sunday letter can be sent to you.
          It is not sold or shared. You can leave the list at any time.
        </p>
      </section>
    </main>
  );
}
