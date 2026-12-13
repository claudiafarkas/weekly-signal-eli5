import { SubscribeForm } from "@/components/SubscribeForm";

export default function HomePage() {
  return (
    <main className="page">
      <header className="masthead">
        <div className="nameplate">
          <h1>The Cloud&apos;s Gazette</h1>
          <p className="tagline">The Weekly Signal</p>
        </div>
        <p className="issue-line">
          <span>Vol. 01 · Issue 001</span>
          <span>{issueDate()}</span>
        </p>
      </header>

      <div className="pitch">
        <p className="hook">Tech news, translated.</p>
        <p className="promise">
          One Sunday email. Three to five cloud and AI stories from the week,
          in plain words. About a ten-minute read.
        </p>
      </div>

      <section className="offer" aria-label="Get the letter">
        <SubscribeForm />
      </section>

      <article className="story">
        <p className="kicker">This week&apos;s issue</p>
        <p className="dateline">
          <span>November 30, 2026 · Ars Technica</span>
          <a href="https://arstechnica.com/information-technology/2026/11/amazon-takes-another-shot-at-productivity-software-this-time-with-ai-agents/">
            Read the original
          </a>
        </p>
        <h2>Amazon takes another shot at productivity software, this time with AI agents</h2>
        <p className="lede">
          Amazon has opened three work apps, Quick Docs, Quick Sheets, and Quick
          Slides, inside AWS Quick. An agent in each one can edit the file, leave
          a comment, and show its own cursor.
        </p>
        <div className="beats">
          <section>
            <h3>The big picture</h3>
            <p>
              The apps belong to AWS Quick, the business assistant Amazon opened
              in October 2025. The agent is meant to change the document, not
              only suggest a change. A person can watch the cursor and see which
              edit is the agent&apos;s.
            </p>
          </section>
          <section>
            <h3>In plain words</h3>
            <p>
              These are the usual office files: a document, a spreadsheet, and
              slides. The new part is a helper that can change the file and mark
              what it changed. It is closer to someone at the same desk than to a
              spell-checker.
            </p>
          </section>
          <section>
            <h3>What does this mean?</h3>
            <p>
              The subject is office software, not a new chatbot. The article&apos;s
              fact is three file apps inside AWS Quick, each with an agent that
              edits the file and shows its cursor. The piece does not say how
              often that edit is right. What it shows is Amazon putting the agent
              in the files a company already keeps, so the open question is who
              answers for the edit and who keeps the file.
            </p>
          </section>
        </div>
      </article>

      <footer className="colophon">
        <p>Written by Claudia Farkas, who reads the week and writes the Sunday stories.</p>
        <p>
          <a href="/about">About</a>
          <span aria-hidden="true"> · </span>
          <a href="/privacy">Privacy</a>
        </p>
        <p>Your address is used only to send the Sunday letter.</p>
      </footer>
    </main>
  );
}

function issueDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).formatToParts(now);

  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const weekdayIndex: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const daysUntilSunday = (7 - (weekdayIndex[value("weekday")] ?? 0)) % 7;
  const issue = new Date(
    Date.UTC(Number(value("year")), Number(value("month")) - 1, Number(value("day")) + daysUntilSunday),
  );

  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(issue);
}
