import json
from pathlib import Path

import pytest

from weekly_signal.delivery.step_8_send_letter import (
    ResendNotConfigured,
    load_signups,
    resend_config_from_env,
    send_letter,
)

SENDER = "The Cloud's Gazette <onboarding@resend.dev>"


def test_load_signups_keeps_valid_addresses_once(tmp_path: Path) -> None:
    path = tmp_path / "signups.json"
    path.write_text(
        json.dumps(
            [
                {"email": "Reader@Example.com"},
                {"email": "reader@example.com"},
                {"email": "not-an-email"},
                {"email": "second@example.com"},
            ]
        ),
        encoding="utf-8",
    )

    assert load_signups(path) == ["reader@example.com", "second@example.com"]


def test_a_missing_signup_file_sends_nobody(tmp_path: Path) -> None:
    assert load_signups(tmp_path / "missing.json") == []


def test_send_letter_posts_one_message_per_address() -> None:
    calls: list[dict] = []

    class Response:
        status_code = 200

    def post(url: str, **kwargs: object) -> Response:
        calls.append({"url": url, **kwargs})
        return Response()

    sent = send_letter(
        "<p>Hello</p>",
        ["one@example.com", "two@example.com"],
        sender=SENDER,
        api_key="re_test",
        post=post,
    )

    assert sent == ["one@example.com", "two@example.com"]
    assert len(calls) == 2
    assert calls[0]["url"] == "https://api.resend.com/emails"
    assert calls[0]["headers"]["Authorization"] == "Bearer re_test"
    assert calls[0]["json"] == {
        "from": SENDER,
        "to": ["one@example.com"],
        "subject": "The Cloud's Gazette",
        "html": "<p>Hello</p>",
    }


def test_a_subscriber_gets_an_unsubscribe_footer_and_headers() -> None:
    calls: list[dict] = []

    class Response:
        status_code = 200

    def post(url: str, **kwargs: object) -> Response:
        calls.append(kwargs["json"])
        return Response()

    send_letter(
        "<html><body><p>Hello</p></body></html>",
        ["one@example.com", "test@example.com"],
        sender=SENDER,
        api_key="re_test",
        post=post,
        unsubscribe_tokens={"one@example.com": "tok-1"},
        site_url="https://gazette.example/",
    )

    subscriber, tester = calls
    assert 'href="https://gazette.example/unsubscribe?token=tok-1"' in subscriber["html"]
    assert subscriber["html"].index("Unsubscribe") < subscriber["html"].index("</body>")
    assert subscriber["headers"] == {
        "List-Unsubscribe": "<https://gazette.example/api/unsubscribe?token=tok-1>",
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    }
    assert "headers" not in tester
    assert tester["html"] == "<html><body><p>Hello</p></body></html>"


def test_an_empty_list_does_not_call_resend() -> None:
    def post(*args: object, **kwargs: object) -> object:
        raise AssertionError("resend was called")

    assert send_letter("<p>Hello</p>", [], sender=SENDER, api_key="re_test", post=post) == []


def test_a_refused_message_includes_the_resend_reason() -> None:
    class Response:
        status_code = 403

        def json(self) -> dict:
            return {"message": "You can only send testing emails to your own email address."}

    def post(url: str, **kwargs: object) -> Response:
        return Response()

    with pytest.raises(RuntimeError, match="testing emails"):
        send_letter(
            "<p>Hello</p>",
            ["other@example.com"],
            sender=SENDER,
            api_key="re_test",
            post=post,
        )


def test_missing_resend_config_raises(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("RESEND_API_KEY", raising=False)
    monkeypatch.delenv("RESEND_FROM", raising=False)

    with pytest.raises(ResendNotConfigured):
        resend_config_from_env()
