"""Send the finished letter through Resend.

The letter file and the signup list stay on this machine. Resend only receives
the messages this step asks it to send. A missing letter or an empty list
sends nothing.
"""

import json
import os
import re
from pathlib import Path

import httpx

SUBJECT = "The Cloud's Gazette"
_EMAIL = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
_RESEND_URL = "https://api.resend.com/emails"


class ResendNotConfigured(RuntimeError):
    """RESEND_API_KEY or RESEND_FROM is missing."""


def load_signups(path: Path) -> list[str]:
    """Return the saved addresses. A missing file means nobody has signed up."""
    if not path.exists():
        return []
    raw = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(raw, list):
        return []
    found: list[str] = []
    seen: set[str] = set()
    for row in raw:
        if not isinstance(row, dict):
            continue
        email = row.get("email")
        if not isinstance(email, str):
            continue
        address = email.strip().lower()
        if not _EMAIL.fullmatch(address) or address in seen:
            continue
        seen.add(address)
        found.append(address)
    return found


def resend_config_from_env() -> tuple[str, str]:
    """Return the API key and the from address."""
    api_key = os.environ.get("RESEND_API_KEY", "").strip()
    sender = os.environ.get("RESEND_FROM", "").strip()
    if not api_key or not sender:
        raise ResendNotConfigured(
            "Resend is not connected. Set RESEND_API_KEY and RESEND_FROM in .env."
        )
    return api_key, sender


def send_letter(
    html: str,
    recipients: list[str],
    *,
    sender: str,
    api_key: str,
    post: object | None = None,
) -> list[str]:
    """Send one HTML message to each address. Returns the addresses Resend accepted."""
    if not html.strip() or not recipients:
        return []
    request = post or httpx.post
    sent: list[str] = []
    for recipient in recipients:
        response = request(
            _RESEND_URL,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "from": sender,
                "to": [recipient],
                "subject": SUBJECT,
                "html": html,
            },
            timeout=30,
        )
        status = getattr(response, "status_code", 200)
        if status >= 400:
            raise RuntimeError(_resend_error(response))
        sent.append(recipient)
    return sent


def _resend_error(response: object) -> str:
    status = getattr(response, "status_code", "error")
    body: object = ""
    reader = getattr(response, "json", None)
    if callable(reader):
        try:
            body = reader()
        except ValueError:
            body = ""
    message = ""
    if isinstance(body, dict):
        raw = body.get("message") or body.get("error") or ""
        message = raw if isinstance(raw, str) else str(raw)
    detail = f": {message}" if message else ""
    return f"Resend refused the message ({status}){detail}"
