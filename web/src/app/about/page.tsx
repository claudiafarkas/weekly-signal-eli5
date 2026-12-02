import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "About · The Cloud's Gazette",
};

export default function AboutPage() {
  return (
    <main className="note">
      <p className="kicker">About</p>
      <h1>Claudia Farkas</h1>
      <p>
        Claudia Farkas writes and edits The Cloud&apos;s Gazette. Each Sunday she
        picks three to five cloud and AI stories worth understanding and explains
        them in plain words. The letter is meant to take about ten minutes.
      </p>
      <p>
        There is no staff and no advertising. To write to the editor, reply to
        the Sunday letter once it arrives.
      </p>
      <p>
        <Link href="/">Back to the letter</Link>
      </p>
    </main>
  );
}
