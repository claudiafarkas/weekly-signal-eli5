import base64
import json
from pathlib import Path

import httpx
import pytest

from weekly_signal.delivery.step_8_send_letter import (
    GmailNotConfigured,
    access_token_from_env,
    load_signups,
    send_letter,
)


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


def test_send_letter_posts_one_message_per_address(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[dict] = []

    class Response:
        def raise_for_status(self) -> None:
            return None

    def post(url: str, **kwargs: object) -> Response:
        calls.append({"url": url, **kwargs})
        return Response()

    sent = send_letter(
        "<p>Hello</p>",
        ["one@example.com", "two@example.com"],
        sender="gazette@gmail.com",
        access_token="token",
        post=post,
    )

    assert sent == ["one@example.com", "two@example.com"]
    assert len(calls) == 2
    assert calls[0]["url"].endswith("/messages/send")
    assert calls[0]["headers"]["Authorization"] == "Bearer token"
    padded = calls[0]["json"]["raw"] + "=" * (-len(calls[0]["json"]["raw"]) % 4)
    decoded = base64.urlsafe_b64decode(padded).decode("utf-8", errors="replace")
    assert "To: one@example.com" in decoded
    assert "The Cloud's Gazette" in decoded


def test_an_empty_list_does_not_call_gmail() -> None:
    def post(*args: object, **kwargs: object) -> httpx.Response:
        raise AssertionError("gmail was called")

    assert send_letter("<p>Hello</p>", [], sender="gazette@gmail.com", access_token="token", post=post) == []


def test_missing_gmail_config_does_not_request_a_token(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("GMAIL_CLIENT_ID", raising=False)
    monkeypatch.delenv("GMAIL_CLIENT_SECRET", raising=False)
    monkeypatch.delenv("GMAIL_REFRESH_TOKEN", raising=False)

    with pytest.raises(GmailNotConfigured):
        access_token_from_env()
