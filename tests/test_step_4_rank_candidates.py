from weekly_signal.ingestion.step_4_rank_candidates import rank_candidates
from weekly_signal.models import Article


def _article(article_id: str, title: str, description: str | None = None) -> Article:
    return Article(
        article_id=article_id,
        source_id="example",
        publisher="Example Times",
        title=title,
        url=f"https://example.com/{article_id}",
        description=description,
    )


def test_higher_topic_score_comes_first() -> None:
    plain = _article("plain", "Holiday gift guide")
    one = _article("one", "New AI update")
    both = _article("both", "AI data centers")

    ranked = rank_candidates([plain, one, both])

    assert [article.article_id for article in ranked] == ["both", "one", "plain"]


def test_a_topic_word_in_the_description_counts() -> None:
    described = _article("described", "Morning roundup", description="A security review.")
    plain = _article("plain", "Holiday gift guide")

    ranked = rank_candidates([plain, described])

    assert [article.article_id for article in ranked] == ["described", "plain"]


def test_topic_words_match_whole_words() -> None:
    email = _article("email", "The email said hello")
    real = _article("real", "New AI model")

    ranked = rank_candidates([email, real])

    assert [article.article_id for article in ranked] == ["real", "email"]


def test_caps_the_list_and_keeps_a_wildcard_slice() -> None:
    matched = [_article(f"m{index}", f"AI story {index}") for index in range(50)]
    wildcards = [_article(f"w{index}", f"Gift guide {index}") for index in range(20)]

    ranked = rank_candidates(matched + wildcards)

    assert len(ranked) == 40
    assert [article.article_id for article in ranked[:32]] == [f"m{index}" for index in range(32)]
    assert [article.article_id for article in ranked[32:]] == [f"w{index}" for index in range(8)]
