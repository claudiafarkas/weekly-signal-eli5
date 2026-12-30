import { formatLongDate, paragraphs, type ArchivedEdition } from "@/lib/editions";

export function EditionStories({ archive }: { archive: ArchivedEdition }) {
  const { edition, stories } = archive;
  const count = stories.length;
  const storyWord = count === 1 ? "story" : "stories";

  return (
    <section className="edition" aria-labelledby="edition-heading">
      <p className="kicker">Latest sent letter</p>
      <h2 id="edition-heading">The Cloud&apos;s Gazette</h2>
      <p className="edition-meta">
        {formatLongDate(edition.sent_at)}
        {count > 0 ? ` · ${count} ${storyWord}` : ""}
      </p>

      {stories.length === 0 ? (
        <p className="empty-copy">
          This edition was stored, but its stories are not in the archive yet.
        </p>
      ) : (
        stories.map((story) => (
          <article className="story" key={story.article_id}>
            <p className="dateline">
              <span>
                {formatLongDate(story.published_at)} · {story.publisher}
              </span>
              <a href={story.url}>Read the original</a>
            </p>
            <h3>{story.title}</h3>
            {story.description ? <p className="lede">{story.description}</p> : null}
            <StorySection heading="The big picture" text={story.big_picture} />
            <StorySection heading="In plain words" text={story.eli5} />
            <StorySection heading="What does this mean?" text={story.what_it_means} />
          </article>
        ))
      )}
    </section>
  );
}

function StorySection({ heading, text }: { heading: string; text: string | null }) {
  const parts = paragraphs(text);
  if (parts.length === 0) {
    return null;
  }
  return (
    <section className="story-section">
      <h4>{heading}</h4>
      {parts.map((part) => (
        <p key={part}>{part}</p>
      ))}
    </section>
  );
}
