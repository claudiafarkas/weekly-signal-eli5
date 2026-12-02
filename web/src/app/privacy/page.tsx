import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy · The Cloud's Gazette",
};

export default function PrivacyPage() {
  return (
    <main className="note">
      <p className="kicker">Privacy</p>
      <h1>Your address</h1>
      <p>
        The address you enter is stored so the Sunday letter can be sent to you.
        It is not sold or shared. You can leave the list at any time.
      </p>
      <p>
        <Link href="/">Back to the letter</Link>
      </p>
    </main>
  );
}
