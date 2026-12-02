import html
from datetime import datetime, timezone

from weekly_signal.editorial.step_6_select_stories import ScoreRow, Selection
from weekly_signal.editorial.step_7_render_letter import TITLE, render_letter
from weekly_signal.models import Article


def _article(title: str = "Chip export rules", url: str = "https://example.com/chip") -> Article:
    return Article(
        article_id="chip",
        source_id="example",
        publisher="Example Times",
        title=title,
        url=url,
        published_at=datetime(2026, 11, 25, tzinfo=timezone.utc),
    )


def _selection(article: Article, big_picture: str, eli5: str, what_it_means: str) -> Selection:
    row = ScoreRow(
        article=article,
        importance=5,
        relevance=4,
        learning=4,
        verdict="keep",
        reason="kept because importance is 5",
        big_picture=big_picture,
        eli5=eli5,
        what_it_means=what_it_means,
    )
    return Selection(rows=[row], chosen=[article], limit=12)


def test_an_empty_selection_writes_no_letter() -> None:
    assert render_letter(Selection(rows=[], chosen=[], limit=12)) is None


def test_the_letter_uses_the_gazette_name_and_the_story_text() -> None:
    article = _article()
    page = render_letter(
        _selection(
            article,
            "Chip makers lose orders.\n\nFactories wait longer for parts.",
            "A shop cannot sell its best toys.\n\nThe kids who wanted them have to wait.",
            "Chip buyers face a tighter supply.\n\nLawmakers still have to decide what happens next.",
        ),
        issued_on=datetime(2026, 12, 1).date(),
    )

    assert page is not None
    assert f"<h1>{html.escape(TITLE)}</h1>" in page
    assert "The Weekly Signal" in page
    assert "Example Times" in page
    assert "Chip export rules" in page
    assert 'href="https://example.com/chip"' in page
    assert "Chip makers lose orders." in page
    assert "Factories wait longer for parts." in page
    assert "The kids who wanted them have to wait." in page
    assert "The big picture" in page
    assert "In plain words" in page
    assert "What does this mean?" in page
    assert "Lawmakers still have to decide what happens next." in page


def test_story_text_is_escaped() -> None:
    article = _article(title='<script>alert("x")</script>')
    page = render_letter(
        _selection(article, "Safe & sound.", "A <b>plain</b> story.", "Companies wait.\n\nThe next rule is unsettled."),
        issued_on=datetime(2026, 12, 1).date(),
    )

    assert page is not None
    assert "<script>" not in page
    assert "&lt;script&gt;" in page
    assert "Safe &amp; sound." in page
