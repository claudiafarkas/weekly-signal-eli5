"""Turn the chosen stories into one HTML letter.

The page title is The Cloud's Gazette. The subtitle is The Weekly Signal.
Publisher, URL, and date come from the feed. The big picture, the plain
explanation, and "What does this mean?" come from step 6. An empty selection
produces no page.
"""

import html
from datetime import date
from urllib.parse import urlsplit

from weekly_signal.editorial.step_6_select_stories import Selection

TITLE = "The Cloud's Gazette"
SUBTITLE = "The Weekly Signal"


def render_letter(selection: Selection, *, issued_on: date | None = None) -> str | None:
    """Return the letter HTML, or None when no story cleared the bar."""
    rows = {row.article.article_id: row for row in selection.rows}
    stories = [rows[article.article_id] for article in selection.chosen if article.article_id in rows]
    if not stories:
        return None
    issue_date = issued_on or date.today()
    story_html = "\n".join(_story(row) for row in stories)
    count = len(stories)
    story_word = "story" if count == 1 else "stories"
    issue_label = _long_date(issue_date)
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{html.escape(TITLE)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;1,6..72,400&family=Source+Sans+3:wght@400;600&display=swap" rel="stylesheet">
  <style>
    :root {{
      --paper: #f6f6f4;
      --ink: #1b2430;
      --ink-soft: #3e4c5c;
      --muted: #5c6b7a;
      --rule: #e3e2de;
      --accent: #2c4a61;
    }}
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0;
      background: var(--paper);
      color: var(--ink);
      font-family: "Source Sans 3", sans-serif;
      font-size: 1.0625rem;
      line-height: 1.6;
    }}
    main {{
      width: min(40rem, calc(100% - 2.5rem));
      margin: 0 auto;
      padding: 2.75rem 0 4.5rem;
    }}
    .kicker {{
      margin: 0;
      padding-bottom: 0.85rem;
      border-bottom: 1px solid var(--ink);
      color: var(--accent);
      font-size: 0.78rem;
      letter-spacing: 0.14em;
      text-transform: uppercase;
    }}
    h1 {{
      margin: 1.4rem 0 0;
      font-family: Newsreader, Georgia, serif;
      font-weight: 500;
      font-size: clamp(3rem, 9vw, 4.6rem);
      letter-spacing: -0.035em;
      line-height: 0.92;
    }}
    .subtitle {{
      margin: 0.85rem 0 0;
      color: var(--ink-soft);
      font-family: Newsreader, Georgia, serif;
      font-style: italic;
      font-size: 1.45rem;
    }}
    .issue {{
      margin: 1rem 0 0;
      color: var(--muted);
      font-size: 0.95rem;
    }}
    article {{
      margin-top: 2.4rem;
      padding-top: 1.6rem;
      border-top: 1px solid var(--rule);
    }}
    .meta {{
      margin: 0;
      color: var(--accent);
      font-size: 0.82rem;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }}
    h2 {{
      margin: 0.45rem 0 0;
      font-family: Newsreader, Georgia, serif;
      font-weight: 500;
      font-size: 1.85rem;
      letter-spacing: -0.02em;
      line-height: 1.15;
    }}
    h2 a {{ color: inherit; text-decoration-thickness: 1px; text-underline-offset: 0.16em; }}
    h3 {{
      margin: 1.25rem 0 0.35rem;
      font-size: 0.78rem;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--muted);
    }}
    p {{ margin: 0.7rem 0 0; }}
  </style>
</head>
<body>
  <main>
    <p class="kicker">{html.escape(issue_label)}</p>
    <h1>{html.escape(TITLE)}</h1>
    <p class="subtitle">{html.escape(SUBTITLE)}</p>
    <p class="issue">{count} {story_word}</p>
    {story_html}
  </main>
</body>
</html>
"""


def _story(row) -> str:
    article = row.article
    published = _long_date(article.published_at.date()) if article.published_at else "Date unknown"
    href = _href(article.url)
    title = html.escape(article.title)
    heading = f'<a href="{href}">{title}</a>' if href else title
    return f"""<article>
      <p class="meta">{html.escape(published)} · {html.escape(article.publisher)}</p>
      <h2>{heading}</h2>
      {_section("The big picture", row.big_picture)}
      {_section("In plain words", row.eli5)}
      {_section("What does this mean?", row.what_it_means)}
    </article>"""


def _long_date(value: date) -> str:
    return f"{value.strftime('%B')} {value.day}, {value.year}"


def _section(heading: str, text: str) -> str:
    paragraphs = [part.strip() for part in text.split("\n\n") if part.strip()]
    if not paragraphs:
        return ""
    body = "\n".join(f"<p>{html.escape(paragraph)}</p>" for paragraph in paragraphs)
    return f"<h3>{html.escape(heading)}</h3>\n{body}"


def _href(url: str) -> str | None:
    parts = urlsplit(url.strip())
    if parts.scheme not in {"http", "https"} or not parts.netloc:
        return None
    return html.escape(url, quote=True)
