import pytest

from weekly_signal.delivery.supabase_store import (
    Supabase,
    Subscriber,
    load_hosted_seen_ids,
    load_subscribers,
    remember_hosted_seen_ids,
    supabase_from_env,
)

DB = Supabase(url="https://example.supabase.co", key="sb_secret_test")


class Response:
    def __init__(self, body: object, status_code: int = 200) -> None:
        self._body = body
        self.status_code = status_code

    def json(self) -> object:
        return self._body


def test_missing_config_means_no_hosted_list(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "key")

    assert supabase_from_env() is None


def test_subscribers_skip_unsubscribed_rows_and_send_the_key() -> None:
    calls: list[dict] = []

    def get(url: str, **kwargs: object) -> Response:
        calls.append({"url": url, **kwargs})
        return Response([{"email": "a@example.com", "unsubscribe_token": "t1"}])

    assert load_subscribers(DB, get=get) == [Subscriber("a@example.com", "t1")]
    assert "unsubscribed_at=is.null" in calls[0]["url"]
    assert calls[0]["headers"]["apikey"] == "sb_secret_test"


def test_reads_every_page() -> None:
    pages = [[{"article_id": str(n)} for n in range(1000)], [{"article_id": "last"}]]
    offsets: list[str] = []

    def get(url: str, **kwargs: object) -> Response:
        offsets.append(url.rsplit("offset=", 1)[1])
        return Response(pages[len(offsets) - 1])

    seen = load_hosted_seen_ids(DB, get=get)

    assert len(seen) == 1001
    assert offsets == ["0", "1000"]


def test_remembering_ignores_duplicates() -> None:
    calls: list[dict] = []

    def post(url: str, **kwargs: object) -> Response:
        calls.append({"url": url, **kwargs})
        return Response(None, 201)

    remember_hosted_seen_ids(DB, ["a", "b"], post=post)

    assert calls[0]["url"] == "https://example.supabase.co/rest/v1/seen_articles"
    assert calls[0]["json"] == [{"article_id": "a"}, {"article_id": "b"}]
    assert "ignore-duplicates" in calls[0]["headers"]["Prefer"]


def test_nothing_to_remember_makes_no_request() -> None:
    def post(*args: object, **kwargs: object) -> Response:
        raise AssertionError("supabase was called")

    remember_hosted_seen_ids(DB, [], post=post)


def test_a_refused_request_raises_with_the_reason() -> None:
    def get(url: str, **kwargs: object) -> Response:
        return Response({"message": "relation does not exist"}, 404)

    with pytest.raises(RuntimeError, match="relation does not exist"):
        load_subscribers(DB, get=get)
