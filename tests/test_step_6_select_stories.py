import json
from collections.abc import Callable

import httpx
import pytest

from weekly_signal.editorial.step_6_select_stories import (
    RULE,
    BudgetExceeded,
    format_selection_trace,
    openai_reply,
    select_stories,
)
from weekly_signal.models import Article


def _article(article_id: str, title: str | None = None) -> Article:
    return Article(
        article_id=article_id,
        source_id="example",
        publisher="Example Times",
        title=title or article_id,
        url=f"https://example.com/{article_id}",
    )


def _complete(stories: list[dict]) -> Callable[[str], str]:
    def complete(prompt: str) -> str:
        return json.dumps({"stories": stories})

    return complete


def _score(article_id: str, importance: int, relevance: int, learning: int) -> dict:
    return {
        "article_id": article_id,
        "importance": importance,
        "relevance": relevance,
        "learning": learning,
    }


def test_importance_of_4_or_5_keeps_a_story() -> None:
    story = _article("chip")

    selection = select_stories(
        [story],
        _complete([_score("chip", 5, 1, 1)]),
    )

    assert selection.chosen == [story]
    trace = format_selection_trace(selection)
    assert "kept because importance is 5" in trace
    assert "Chosen 1." in trace


def test_relevance_of_3_keeps_a_story() -> None:
    story = _article("markets")

    selection = select_stories(
        [story],
        _complete([_score("markets", 2, 3, 2)]),
    )

    assert selection.chosen == [story]
    assert "kept because relevance is 3" in format_selection_trace(selection)


def test_scores_at_2_or_below_drop_the_story() -> None:
    story = _article("guide")

    selection = select_stories(
        [story],
        _complete([_score("guide", 2, 2, 2)]),
    )

    assert selection.chosen == []
    trace = format_selection_trace(selection)
    assert "DROP" in trace
    assert "importance is 2, relevance is 2, and learning is 2" in trace
    assert "Nothing is mailed." in trace


def test_stories_that_clear_the_bar_stay_in_rank_order() -> None:
    stories = [_article("one"), _article("two"), _article("three"), _article("no")]
    scores = [
        _score("one", 5, 1, 1),
        _score("two", 2, 5, 5),
        _score("three", 4, 1, 1),
        _score("no", 1, 1, 1),
    ]

    selection = select_stories(stories, _complete(scores))
    trace = format_selection_trace(selection)

    assert [article.article_id for article in selection.chosen] == ["one", "three", "two"]
    assert "Chosen 3." in trace
    assert "Nothing is mailed." not in trace


def test_the_letter_keeps_at_most_five_stories() -> None:
    stories = [_article(f"s{index}") for index in range(15)]
    scores = [_score(story.article_id, 5, 5, 5) for story in stories]

    selection = select_stories(stories, _complete(scores))
    trace = format_selection_trace(selection)

    assert [article.article_id for article in selection.chosen] == ["s0", "s1", "s2", "s3", "s4"]
    assert trace.count("left out because the letter holds 5") == 10
    assert RULE in trace


def test_a_kept_story_prints_the_big_picture_and_an_eli5() -> None:
    story = _article("chip", "Chip export rules")
    payload = _score("chip", 5, 2, 2)
    payload["big_picture"] = (
        "Chip makers and the factories that buy their chips are affected. "
        "The rules try to solve a security problem and can slow supply."
    )
    payload["eli5"] = (
        "Some countries are told they cannot sell certain computer chips, "
        "like being told you cannot trade your best building blocks."
    )
    payload["what_it_means"] = (
        "Chip buyers and the factories that depend on them face a tighter supply. "
        "What happens next depends on whether the rule stays in place."
    )

    selection = select_stories([story], _complete([payload]))
    trace = format_selection_trace(selection)

    assert "Big picture: Chip makers" in trace
    assert "ELI5: Some countries" in trace
    assert "What does this mean?: Chip buyers" in trace
    assert story.url in trace


def test_a_longer_explanation_keeps_its_paragraphs() -> None:
    story = _article("chip", "Chip export rules")
    payload = _score("chip", 5, 2, 2)
    payload["big_picture"] = (
        "Chip makers lose orders when the rule takes effect.\n\n"
        "Factories that needed those chips then wait longer for parts."
    )
    payload["eli5"] = "A shop is told it cannot sell its best toys.\n\nThe kids who wanted them have to wait."

    trace = format_selection_trace(select_stories([story], _complete([payload])))

    assert "Chip makers lose orders" in trace
    assert "Factories that needed those chips" in trace
    assert "The kids who wanted them have to wait." in trace


def test_a_short_explanation_is_sent_back_for_a_longer_rewrite() -> None:
    prompts: list[str] = []

    def complete(prompt: str) -> str:
        prompts.append(prompt)
        story = _score("chip", 5, 1, 1)
        story["big_picture"] = "Too short."
        story["eli5"] = "Also short."
        return json.dumps({"stories": [story]})

    select_stories([_article("chip")], complete)

    assert prompts[0].startswith("TASK: score")
    assert any(prompt.startswith("TASK: explain") and "Rewrite" in prompt for prompt in prompts)


def test_a_full_explanation_is_not_rewritten() -> None:
    prompts: list[str] = []
    big_picture = "\n\n".join(["Chip makers lose orders this week. " * 30 for _ in range(3)])
    eli5 = "\n\n".join(["A shop cannot sell its best toys. " * 25 for _ in range(2)])
    what_it_means = "\n\n".join(["Chip buyers now wait longer for parts. " * 20 for _ in range(2)])

    def complete(prompt: str) -> str:
        prompts.append(prompt)
        story = _score("chip", 5, 1, 1)
        story["big_picture"] = big_picture
        story["eli5"] = eli5
        story["what_it_means"] = what_it_means
        return json.dumps({"stories": [story]})

    trace = format_selection_trace(select_stories([_article("chip")], complete))

    assert not any("Rewrite" in prompt for prompt in prompts)
    assert big_picture.split("\n\n")[2].strip() in trace


def _long_section(sentence: str, paragraphs: int, copies: int) -> str:
    return "\n\n".join([sentence * copies for _ in range(paragraphs)])


def test_each_story_is_explained_on_its_own() -> None:
    prompts: list[str] = []

    def complete(prompt: str) -> str:
        prompts.append(prompt)
        if prompt.startswith("TASK: score"):
            return json.dumps(
                {"stories": [_score("alpha", 5, 5, 5), _score("beta", 4, 4, 4)]}
            )
        asked = "alpha" if "article_id: alpha\n" in prompt else "beta"
        return json.dumps(
            {
                "stories": [
                    {
                        "article_id": "wrong",
                        "big_picture": _long_section(f"This is about {asked} only. ", 3, 30),
                        "eli5": _long_section(f"This is about {asked} only. ", 2, 25),
                        "what_it_means": _long_section(f"This is about {asked} only. ", 2, 20),
                    }
                ]
            }
        )

    trace = format_selection_trace(
        select_stories([_article("alpha"), _article("beta")], complete)
    )
    explain_prompts = [prompt for prompt in prompts if prompt.startswith("TASK: explain")]

    assert len(explain_prompts) == 2
    assert "article_id: alpha" in explain_prompts[0]
    assert "article_id: beta" in explain_prompts[1]
    assert "This is about alpha only." in trace
    assert "This is about beta only." in trace
    assert "missing from the model reply" not in trace


def test_a_missing_or_invalid_score_drops_that_story() -> None:
    scored = _article("scored")
    missing = _article("missing")
    invalid = _article("invalid")

    selection = select_stories(
        [scored, missing, invalid],
        _complete(
            [
                _score("scored", 4, 1, 1),
                _score("invalid", 6, 4, 4),
                _score("extra", 5, 5, 5),
            ]
        ),
    )

    assert selection.chosen == [scored]
    trace = format_selection_trace(selection)
    assert "no usable scores" in trace
    assert "outside 1 to 5" in trace


def test_an_empty_list_does_not_call_the_model() -> None:
    def complete(prompt: str) -> str:
        raise AssertionError("the model was called")

    selection = select_stories([], complete)

    assert selection.chosen == []
    assert "Nothing is mailed." in format_selection_trace(selection)


def test_estimated_cost_above_the_stop_does_not_send_a_request(monkeypatch: pytest.MonkeyPatch) -> None:
    def post(*args: object, **kwargs: object) -> httpx.Response:
        raise AssertionError("request was sent")

    monkeypatch.setattr(httpx, "post", post)
    monkeypatch.setenv("LLM_API_KEY", "test-key")

    with pytest.raises(BudgetExceeded, match="0.25"):
        openai_reply("x" * 40_000_000, story_count=40, max_usd=0.25)


def test_a_rejected_request_includes_the_provider_reason(monkeypatch: pytest.MonkeyPatch) -> None:
    class Response:
        status_code = 429
        text = "too many"

        def json(self) -> dict:
            return {"error": {"code": "insufficient_quota", "message": "You exceeded your current quota."}}

    monkeypatch.setattr(httpx, "post", lambda *args, **kwargs: Response())
    monkeypatch.setenv("LLM_API_KEY", "test-key")

    with pytest.raises(RuntimeError, match="insufficient_quota"):
        openai_reply("hello", story_count=1, max_usd=0.25)
