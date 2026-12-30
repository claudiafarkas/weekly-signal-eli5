import type { Metadata } from "next";

import { SubscribeForm } from "@/components/SubscribeForm";

export const metadata: Metadata = {
  title: "Subscribe",
};

export default function SubscribePage() {
  return (
    <main className="page narrow">
      <p className="kicker">Subscribe</p>
      <h1>Get the Sunday letter</h1>
      <p className="promise">
        The Cloud&apos;s Gazette arrives once a week. Your address is used only to
        send that letter.
      </p>
      <section className="offer" aria-label="Get the letter">
        <SubscribeForm />
      </section>
    </main>
  );
}
