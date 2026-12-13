"""Ask the model to score stories and explain the ones that stay.

The model scores importance, relevance, and learning from 1 to 5. A story
stays when any score is 3 or higher. The letter keeps the highest of those
stories, up to five. A thin week can be shorter. The publisher, URL, and
date stay on the Article that came from the feed.
"""

import json
import os
from dataclasses import dataclass, replace
from typing import Callable, Literal

import httpx

from weekly_signal.models import Article

MAX_STORIES = 5
MAX_INPUT = 40

# Standard gpt-5-nano rates per 1M tokens, checked 25 Nov 2026.
# Reasoning tokens are billed as output, so the estimate allows for them.
_INPUT_USD_PER_MILLION = 0.05
_OUTPUT_USD_PER_MILLION = 0.40
_OUTPUT_TOKENS_PER_STORY = 1000

RULE = (
    "A story stays when importance, relevance, or learning is 3 or higher. "
    "The letter keeps the highest of those stories, up to 5. "
    "A thin week can be shorter. If none clear the bar, nothing is mailed."
)

_SCORE_SYSTEM = """Score every story for a weekly letter on technology, data, and business.

Give each story three integers from 1 to 5:
- importance: how much this matters beyond one week
- relevance: how close it is to technology, data, or business
- learning: how much a careful reader would learn

Return scores only.
"""

_EXPLAIN_SYSTEM = """Write the explanations for a weekly letter. Use only the feed text in the user message. Do not add facts, names, or numbers that are not there.

A one-sentence answer is wrong. Separate paragraphs with a blank line. The Sunday letter carries three to five stories, so this story stays short.

big_picture is exactly 2 paragraphs and about 120 words:
- Paragraph 1: name the specific people, companies, or groups in the story and what changes for each of them.
- Paragraph 2: what happened, in the order the feed tells it, the problem this causes or solves, and what is still open.

eli5 is exactly 2 paragraphs and about 90 words, in everyday words:
- Paragraph 1: retell the story in order and keep the important names and numbers.
- Paragraph 2: one concrete comparison, then return to what actually happened and why a reader should care.

what_it_means answers "What does this mean?" by placing the headline inside its subject. Exactly 2 paragraphs and about 120 words. A reader who only has the headline should finish knowing the subject the fact belongs to, and what this article does and does not let them judge.
- Paragraph 1: name the subject, which is wider than the headline. Put the article's fact inside that subject using only the feed: what the people in the piece were looking at, what they compared it with, and which limit the piece itself states, such as who was included, how long it ran, or what was left out. If the feed states no comparison and no limit, say that.
- Paragraph 2: what the fact means for the companies or groups the article names, once that frame is in place. Close on what a reader still cannot judge from this piece alone.
"""


class BudgetExceeded(RuntimeError):
    """The estimated call would pass MAX_LLM_USD_PER_RUN."""


@dataclass(frozen=True)
class ModelReply:
    text: str
    usd: float
    estimated: bool


@dataclass(frozen=True)
class ScoreRow:
    article: Article
    importance: int | None
    relevance: int | None
    learning: int | None
    verdict: Literal["keep", "drop", "cut"]
    reason: str
    big_picture: str
    eli5: str
    what_it_means: str


@dataclass(frozen=True)
class Selection:
    rows: list[ScoreRow]
    chosen: list[Article]
    limit: int


def select_stories(
    articles: list[Article],
    complete: Callable[[str], str],
    *,
    limit: int = MAX_STORIES,
) -> Selection:
    """Score the stories and return the ones that clear the bar, up to `limit`."""
    incoming = articles[:MAX_INPUT]
    if not incoming:
        return Selection(rows=[], chosen=[], limit=limit)

    raw_scores = _parse_scores(complete(_score_prompt(incoming)))
    scored = [_row_score(article, raw_scores.get(article.article_id)) for article in incoming]
    rows, chosen = _apply_cap(scored, limit)
    if chosen:
        explanations = _load_explanations(chosen, complete)
        rows = [_with_explanation(row, explanations.get(row.article.article_id)) for row in rows]
    return Selection(rows=rows, chosen=chosen, limit=limit)


def format_selection_trace(selection: Selection) -> str:
    """One block of text the script can print for every scored story."""
    lines = [
        RULE,
        f"Scored {len(selection.rows)} stories. The letter holds at most {selection.limit}.",
    ]
    for row in selection.rows:
        published = row.article.published_at.strftime("%Y-%m-%d") if row.article.published_at else "no date"
        lines.append(
            f"{row.verdict.upper():4}  {published}  "
            f"importance {_show(row.importance)}  "
            f"relevance {_show(row.relevance)}  "
            f"learning {_show(row.learning)}  "
            f"{row.article.publisher}  {row.article.title}"
        )
        lines.append(f"      {row.article.url}")
        lines.append(f"      {row.reason}")
        if row.verdict == "keep":
            lines.extend(_labeled("Big picture", row.big_picture, "      "))
            lines.extend(_labeled("ELI5", row.eli5, "      "))
            lines.extend(_labeled("What does this mean?", row.what_it_means, "      "))
    lines.append("Letter:")
    if selection.chosen:
        by_id = {row.article.article_id: row for row in selection.rows}
        for index, article in enumerate(selection.chosen, start=1):
            row = by_id[article.article_id]
            lines.append(f"{index}. {article.publisher}  {article.title}")
            lines.append(f"   {article.url}")
            lines.extend(_labeled("Big picture", row.big_picture, "   "))
            lines.extend(_labeled("ELI5", row.eli5, "   "))
            lines.extend(_labeled("What does this mean?", row.what_it_means, "   "))
        lines.append(f"Chosen {len(selection.chosen)}.")
    else:
        lines.append("Chosen 0.")
        lines.append("Nothing is mailed.")
    return "\n".join(lines)


def openai_reply(prompt: str, *, story_count: int, max_usd: float | None = None) -> ModelReply:
    """Call the configured model. Refuse before the request if the estimate is too high."""
    limit = float(os.environ.get("MAX_LLM_USD_PER_RUN", "0.25")) if max_usd is None else max_usd
    estimate = estimated_usd(prompt, story_count)
    if estimate > limit:
        raise BudgetExceeded(f"Estimated ${estimate:.2f} is above the ${limit:.2f} stop.")

    api_key = os.environ.get("LLM_API_KEY", "")
    if not api_key:
        raise RuntimeError("LLM_API_KEY is missing. Copy .env.example to .env and add a key.")

    response = httpx.post(
        "https://api.openai.com/v1/chat/completions",
        headers={"Authorization": f"Bearer {api_key}"},
        json=_chat_body(prompt, os.environ.get("LLM_MODEL", "gpt-5-nano")),
        timeout=120,
    )
    if response.status_code >= 400:
        raise RuntimeError(
            f"The model request failed ({response.status_code}). {_api_error_message(response)} Nothing is mailed."
        )
    body = response.json()
    usage = body.get("usage") or {}
    if "prompt_tokens" in usage and "completion_tokens" in usage:
        usd = _usd(usage["prompt_tokens"], usage["completion_tokens"])
        estimated = False
    else:
        usd = estimate
        estimated = True
    text = _message_text(body["choices"][0]["message"])
    if not text:
        raise RuntimeError("The model returned no scores.")
    return ModelReply(text=text, usd=usd, estimated=estimated)


def estimated_usd(prompt: str, story_count: int) -> float:
    input_tokens = len(prompt) / 4
    output_tokens = max(story_count, 1) * _OUTPUT_TOKENS_PER_STORY
    return _usd(input_tokens, output_tokens)


def _usd(input_tokens: float, output_tokens: float) -> float:
    return (
        input_tokens * _INPUT_USD_PER_MILLION + output_tokens * _OUTPUT_USD_PER_MILLION
    ) / 1_000_000


def _chat_body(prompt: str, model: str) -> dict:
    explaining = prompt.startswith("TASK: explain")
    return {
        "model": model,
        "reasoning_effort": "low" if explaining else "minimal",
        "messages": [
            {"role": "system", "content": _EXPLAIN_SYSTEM if explaining else _SCORE_SYSTEM},
            {"role": "user", "content": prompt},
        ],
        "response_format": {
            "type": "json_schema",
            "json_schema": {
                "name": "story_explanations" if explaining else "story_scores",
                "strict": True,
                "schema": _explanation_schema() if explaining else _score_schema(),
            },
        },
    }


def _score_schema() -> dict:
    return _stories_schema(
        required=["article_id", "importance", "relevance", "learning"],
        properties={
            "article_id": {"type": "string"},
            "importance": {"type": "integer"},
            "relevance": {"type": "integer"},
            "learning": {"type": "integer"},
        },
    )


def _explanation_schema() -> dict:
    return _stories_schema(
        required=["article_id", "big_picture", "eli5", "what_it_means"],
        properties={
            "article_id": {"type": "string"},
            "big_picture": {"type": "string"},
            "eli5": {"type": "string"},
            "what_it_means": {"type": "string"},
        },
    )


def _stories_schema(*, required: list[str], properties: dict) -> dict:
    return {
        "type": "object",
        "additionalProperties": False,
        "required": ["stories"],
        "properties": {
            "stories": {
                "type": "array",
                "items": {
                    "type": "object",
                    "additionalProperties": False,
                    "required": required,
                    "properties": properties,
                },
            }
        },
    }


def _score_prompt(articles: list[Article]) -> str:
    return "TASK: score\n\n" + _story_blocks(articles)


def _explain_prompt(articles: list[Article], *, rewrite: bool) -> str:
    opening = (
        "TASK: explain\n"
        "Explain only the story below. Copy its article_id exactly. "
        "Do not write about any other story.\n"
    )
    if rewrite:
        opening += (
            "Rewrite. The previous answer was too short. "
            "big_picture must be 2 paragraphs and about 120 words. "
            "eli5 must be 2 paragraphs and about 90 words. "
            "what_it_means must be 2 paragraphs and about 120 words. "
            "Name the subject first, then the comparison or limit the feed gives, "
            "then what a reader still cannot judge. "
            "Put a blank line between paragraphs.\n"
        )
    return opening + "\n" + _story_blocks(articles)


def _story_blocks(articles: list[Article]) -> str:
    blocks = []
    for article in articles:
        published = article.published_at.isoformat() if article.published_at else "unknown"
        blocks.append(
            "\n".join(
                [
                    f"article_id: {article.article_id}",
                    f"publisher: {article.publisher}",
                    f"published: {published}",
                    f"title: {article.title}",
                    f"description: {article.description or ''}",
                    f"excerpt: {article.content_excerpt or ''}",
                ]
            )
        )
    return "\n\n".join(blocks)


def _load_explanations(
    articles: list[Article],
    complete: Callable[[str], str],
) -> dict[str, tuple[str, str, str]]:
    found: dict[str, tuple[str, str, str]] = {}
    for article in articles:
        explanation = _one_explanation(article, complete, rewrite=False)
        if _thin_explanation(explanation):
            explanation = _one_explanation(article, complete, rewrite=True)
        found[article.article_id] = explanation
    return found


def _one_explanation(
    article: Article,
    complete: Callable[[str], str],
    *,
    rewrite: bool,
) -> tuple[str, str, str]:
    parsed = _parse_explanations(complete(_explain_prompt([article], rewrite=rewrite)))
    matched = parsed.get(article.article_id)
    if matched is not None:
        return matched
    # One story was sent. If the model returns exactly one explanation, it
    # belongs to that story even when the copied id is wrong.
    if len(parsed) == 1:
        return next(iter(parsed.values()))
    return "", "", ""


def _with_explanation(row: ScoreRow, explanation: tuple[str, str, str] | None) -> ScoreRow:
    if explanation is None:
        return row
    big_picture, eli5, what_it_means = explanation
    return replace(row, big_picture=big_picture, eli5=eli5, what_it_means=what_it_means)


def _parse_explanations(raw: str) -> dict[str, tuple[str, str, str]]:
    try:
        payload = json.loads(raw)
        stories = payload["stories"]
    except (json.JSONDecodeError, KeyError, TypeError) as error:
        raise RuntimeError("The model explanations could not be read.") from error
    if not isinstance(stories, list):
        raise RuntimeError("The model explanations could not be read.")
    found: dict[str, tuple[str, str, str]] = {}
    for item in stories:
        if not isinstance(item, dict) or "article_id" not in item:
            continue
        found[str(item["article_id"])] = (
            _plain(item.get("big_picture")),
            _plain(item.get("eli5")),
            _plain(item.get("what_it_means")),
        )
    return found


def _thin_explanation(explanation: tuple[str, str, str]) -> bool:
    big_picture, eli5, what_it_means = explanation
    return (
        len(_paragraphs(big_picture)) < 2
        or len(big_picture.split()) < 70
        or len(_paragraphs(eli5)) < 2
        or len(eli5.split()) < 50
        or len(_paragraphs(what_it_means)) < 2
        or len(what_it_means.split()) < 70
    )


def _paragraphs(text: str) -> list[str]:
    return [part for part in text.split("\n\n") if part.strip()]


@dataclass(frozen=True)
class _Parsed:
    importance: object
    relevance: object
    learning: object
    big_picture: str
    eli5: str


@dataclass(frozen=True)
class _Scored:
    article: Article
    importance: int | None
    relevance: int | None
    learning: int | None
    clears: bool
    big_picture: str
    eli5: str


def _parse_scores(raw: str) -> dict[str, _Parsed]:
    try:
        payload = json.loads(raw)
        stories = payload["stories"]
    except (json.JSONDecodeError, KeyError, TypeError) as error:
        raise RuntimeError("The model scores could not be read.") from error
    found: dict[str, _Parsed] = {}
    if not isinstance(stories, list):
        raise RuntimeError("The model scores could not be read.")
    for item in stories:
        if not isinstance(item, dict) or "article_id" not in item:
            continue
        found[str(item["article_id"])] = _Parsed(
            importance=item.get("importance"),
            relevance=item.get("relevance"),
            learning=item.get("learning"),
            big_picture=_plain(item.get("big_picture")),
            eli5=_plain(item.get("eli5")),
        )
    return found


def _row_score(article: Article, parsed: _Parsed | None) -> _Scored:
    if parsed is None:
        return _Scored(article, None, None, None, False, "", "")
    importance = _valid_score(parsed.importance)
    relevance = _valid_score(parsed.relevance)
    learning = _valid_score(parsed.learning)
    clears = (
        importance is not None
        and relevance is not None
        and learning is not None
        and _clears_bar(importance, relevance, learning)
    )
    return _Scored(article, importance, relevance, learning, clears, parsed.big_picture, parsed.eli5)


def _apply_cap(scored: list[_Scored], limit: int) -> tuple[list[ScoreRow], list[Article]]:
    passer_indexes = [index for index, item in enumerate(scored) if item.clears]
    passer_indexes.sort(
        key=lambda index: (
            -(scored[index].importance or 0),
            -(scored[index].relevance or 0),
            -(scored[index].learning or 0),
            index,
        )
    )
    kept_indexes = passer_indexes[: max(limit, 0)]
    kept = set(kept_indexes)
    rows: list[ScoreRow] = []
    for index, item in enumerate(scored):
        if index in kept:
            verdict: Literal["keep", "drop", "cut"] = "keep"
            reason = _keep_reason(item.importance or 0, item.relevance or 0, item.learning or 0)
        elif item.clears:
            verdict = "cut"
            reason = f"cleared the bar, left out because the letter holds {limit}"
        else:
            verdict = "drop"
            reason = _drop_reason(item.importance, item.relevance, item.learning)
        rows.append(
            ScoreRow(
                article=item.article,
                importance=item.importance,
                relevance=item.relevance,
                learning=item.learning,
                verdict=verdict,
                reason=reason,
                big_picture=item.big_picture,
                eli5=item.eli5,
                what_it_means="",
            )
        )
    chosen = [scored[index].article for index in kept_indexes]
    return rows, chosen


def _clears_bar(importance: int, relevance: int, learning: int) -> bool:
    return importance >= 3 or relevance >= 3 or learning >= 3


def _keep_reason(importance: int, relevance: int, learning: int) -> str:
    if importance >= 3:
        return f"kept because importance is {importance}"
    if relevance >= 3:
        return f"kept because relevance is {relevance}"
    return f"kept because learning is {learning}"


def _drop_reason(importance: int | None, relevance: int | None, learning: int | None) -> str:
    if importance is None or relevance is None or learning is None:
        if importance is None and relevance is None and learning is None:
            return "dropped because the model returned no usable scores"
        return "dropped because a score was outside 1 to 5"
    return (
        f"dropped because importance is {importance}, relevance is {relevance}, "
        f"and learning is {learning}"
    )


def _valid_score(value: object) -> int | None:
    if isinstance(value, bool) or not isinstance(value, int):
        return None
    if 1 <= value <= 5:
        return value
    return None


def _show(value: int | None) -> str:
    return "—" if value is None else str(value)


def _plain(value: object) -> str:
    if not isinstance(value, str):
        return ""
    paragraphs = []
    for block in value.replace("\r\n", "\n").split("\n"):
        line = " ".join(block.split())
        if line:
            paragraphs.append(line)
    return "\n\n".join(paragraphs)


def _labeled(label: str, value: str, indent: str) -> list[str]:
    paragraphs = (value or "missing from the model reply").split("\n\n")
    lines = [f"{indent}{label}: {paragraphs[0]}"]
    lines.extend(f"{indent}{paragraph}" for paragraph in paragraphs[1:])
    return lines


def _api_error_message(response: httpx.Response) -> str:
    try:
        error = response.json().get("error") or {}
    except ValueError:
        return response.text[:300]
    message = str(error.get("message") or response.text[:300])
    code = error.get("code") or error.get("type") or ""
    if code:
        return f"{code}: {message}"
    return message


def _message_text(message: dict) -> str:
    content = message.get("content")
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "".join(
            part.get("text", "") for part in content if isinstance(part, dict)
        )
    return ""
