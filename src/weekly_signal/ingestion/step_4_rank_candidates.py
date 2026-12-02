"""Choose which recent stories the model should see.

step_3_kept_articles.py already dropped old and repeated stories. This step
scores what remains by topic words, keeps the strongest matches, and reserves
a few slots for stories that matched nothing. It does not download, and it
does not call a model.
"""

import re

from weekly_signal.models import Article

MAX_CANDIDATES = 40
WILDCARD_SLOTS = 8

TOPIC_WORDS = (
    "ai",
    "artificial intelligence",
    "data",
    "chip",
    "chips",
    "security",
    "privacy",
    "software",
    "business",
    "startup",
    "market",
    "regulation",
)

_TERMS = tuple(re.compile(rf"\b{re.escape(word)}\b", re.IGNORECASE) for word in TOPIC_WORDS)


def rank_candidates(
    articles: list[Article],
    *,
    limit: int = MAX_CANDIDATES,
    wildcard_slots: int = WILDCARD_SLOTS,
) -> list[Article]:
    """Return at most `limit` stories, highest topic score first.

    Up to `wildcard_slots` stories with a score of zero stay in the list when
    enough stories exist, so an unusual headline can still reach the model.
    Spare room from missing matches goes to those zero-score stories.
    """
    if limit <= 0:
        return []

    scored = [(_score(article), index, article) for index, article in enumerate(articles)]
    matched = sorted(
        (item for item in scored if item[0] > 0),
        key=lambda item: (-item[0], item[1]),
    )
    wildcards = [article for score, _, article in scored if score == 0]

    reserved = min(max(wildcard_slots, 0), limit, len(wildcards))
    match_slots = min(len(matched), limit - reserved)
    wildcard_count = min(len(wildcards), limit - match_slots)
    return [article for _, _, article in matched[:match_slots]] + wildcards[:wildcard_count]


def _score(article: Article) -> int:
    text = " ".join(
        part
        for part in (article.title, article.description, article.content_excerpt)
        if part
    )
    return sum(1 for term in _TERMS if term.search(text))
