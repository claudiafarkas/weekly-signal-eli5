import pytest

import httpx

from weekly_signal.delivery.supabase_store import (
    Supabase,
    Subscriber,
    SupabaseUnreachable,
    finish_pipeline_run,
    load_article,
    load_hosted_seen_ids,
    load_newsletter_edition,
    load_pipeline_run,
    load_subscribers,
    mark_newsletter_edition_sent,
    remember_hosted_seen_ids,
    save_articles,
    save_newsletter_edition,
    start_pipeline_run,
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


def test_saving_articles_upserts_by_article_id() -> None:
    calls: list[dict] = []

    def post(url: str, **kwargs: object) -> Response:
        calls.append({"url": url, **kwargs})
        return Response(None, 201)

    save_articles(
        DB,
        [
            {
                "article_id": "aaaaaaaaaaaaaaaa",
                "source_id": "the-verge",
                "publisher": "The Verge",
                "title": "A story",
                "url": "https://example.com/story",
            }
        ],
        post=post,
    )

    assert calls[0]["url"] == "https://example.supabase.co/rest/v1/articles"
    assert calls[0]["json"][0]["article_id"] == "aaaaaaaaaaaaaaaa"
    assert "merge-duplicates" in calls[0]["headers"]["Prefer"]
    assert "updated_at" in calls[0]["json"][0]


def test_saving_no_articles_makes_no_request() -> None:
    def post(*args: object, **kwargs: object) -> Response:
        raise AssertionError("supabase was called")

    save_articles(DB, [], post=post)


def test_load_article_reads_one_id() -> None:
    def get(url: str, **kwargs: object) -> Response:
        assert "articles?article_id=eq.aaaaaaaaaaaaaaaa" in url
        return Response([{"article_id": "aaaaaaaaaaaaaaaa", "title": "A story"}])

    row = load_article(DB, "aaaaaaaaaaaaaaaa", get=get)
    assert row == {"article_id": "aaaaaaaaaaaaaaaa", "title": "A story"}


def test_start_pipeline_run_opens_a_running_row() -> None:
    calls: list[dict] = []

    def post(url: str, **kwargs: object) -> Response:
        calls.append({"url": url, **kwargs})
        return Response(
            [
                {
                    "id": "11111111-1111-1111-1111-111111111111",
                    "trigger": "manual",
                    "status": "running",
                    "mail_sent": False,
                }
            ],
            201,
        )

    row = start_pipeline_run(DB, "manual", post=post)

    assert calls[0]["url"] == "https://example.supabase.co/rest/v1/pipeline_runs"
    assert calls[0]["json"] == {
        "trigger": "manual",
        "status": "running",
        "mail_sent": False,
    }
    assert "return=representation" in calls[0]["headers"]["Prefer"]
    assert row["id"] == "11111111-1111-1111-1111-111111111111"


def test_finish_pipeline_run_records_mail_and_counts() -> None:
    calls: list[dict] = []

    def patch(url: str, **kwargs: object) -> Response:
        calls.append({"url": url, **kwargs})
        return Response(
            [
                {
                    "id": "11111111-1111-1111-1111-111111111111",
                    "status": "succeeded",
                    "mail_sent": True,
                    "chosen_count": 5,
                }
            ]
        )

    row = finish_pipeline_run(
        DB,
        "11111111-1111-1111-1111-111111111111",
        status="succeeded",
        mail_sent=True,
        counts={"chosen_count": 5, "sent_count": 2},
        patch=patch,
    )

    assert "pipeline_runs?id=eq.11111111-1111-1111-1111-111111111111" in calls[0]["url"]
    assert calls[0]["json"]["status"] == "succeeded"
    assert calls[0]["json"]["mail_sent"] is True
    assert calls[0]["json"]["chosen_count"] == 5
    assert calls[0]["json"]["sent_count"] == 2
    assert "finished_at" in calls[0]["json"]
    assert row["mail_sent"] is True


def test_load_pipeline_run_reads_one_id() -> None:
    def get(url: str, **kwargs: object) -> Response:
        assert "pipeline_runs?id=eq.11111111-1111-1111-1111-111111111111" in url
        return Response([{"id": "11111111-1111-1111-1111-111111111111", "status": "failed"}])

    row = load_pipeline_run(DB, "11111111-1111-1111-1111-111111111111", get=get)
    assert row == {"id": "11111111-1111-1111-1111-111111111111", "status": "failed"}


def test_save_newsletter_edition_stores_html_and_article_ids() -> None:
    calls: list[dict] = []

    def post(url: str, **kwargs: object) -> Response:
        calls.append({"url": url, **kwargs})
        return Response(
            [
                {
                    "id": "22222222-2222-2222-2222-222222222222",
                    "html": "<p>Gazette</p>",
                    "article_ids": ["aaaaaaaaaaaaaaaa"],
                }
            ],
            201,
        )

    row = save_newsletter_edition(
        DB,
        html="<p>Gazette</p>",
        article_ids=["aaaaaaaaaaaaaaaa"],
        pipeline_run_id="11111111-1111-1111-1111-111111111111",
        post=post,
    )

    assert calls[0]["url"] == "https://example.supabase.co/rest/v1/newsletter_editions"
    assert calls[0]["json"]["html"] == "<p>Gazette</p>"
    assert calls[0]["json"]["article_ids"] == ["aaaaaaaaaaaaaaaa"]
    assert calls[0]["json"]["pipeline_run_id"] == "11111111-1111-1111-1111-111111111111"
    assert row["id"] == "22222222-2222-2222-2222-222222222222"


def test_load_newsletter_edition_reads_one_id() -> None:
    def get(url: str, **kwargs: object) -> Response:
        assert "newsletter_editions?id=eq.22222222-2222-2222-2222-222222222222" in url
        return Response(
            [{"id": "22222222-2222-2222-2222-222222222222", "html": "<p>Gazette</p>"}]
        )

    row = load_newsletter_edition(DB, "22222222-2222-2222-2222-222222222222", get=get)
    assert row["html"] == "<p>Gazette</p>"


def test_mark_newsletter_edition_sent_stamps_sent_at() -> None:
    calls: list[dict] = []

    def patch(url: str, **kwargs: object) -> Response:
        calls.append({"url": url, **kwargs})
        return Response(
            [
                {
                    "id": "22222222-2222-2222-2222-222222222222",
                    "sent_at": "2026-12-29T14:00:00+00:00",
                }
            ]
        )

    row = mark_newsletter_edition_sent(
        DB,
        "22222222-2222-2222-2222-222222222222",
        sent_at="2026-12-29T14:00:00+00:00",
        patch=patch,
    )

    assert "newsletter_editions?id=eq.22222222-2222-2222-2222-222222222222" in calls[0]["url"]
    assert calls[0]["json"] == {"sent_at": "2026-12-29T14:00:00+00:00"}
    assert row["sent_at"] == "2026-12-29T14:00:00+00:00"


def test_a_dns_miss_says_the_supabase_host_does_not_resolve() -> None:
    def get(url: str, **kwargs: object) -> Response:
        raise httpx.ConnectError("[Errno -2] Name or service not known")

    with pytest.raises(SupabaseUnreachable, match="does not resolve or is unreachable"):
        load_hosted_seen_ids(DB, get=get)
