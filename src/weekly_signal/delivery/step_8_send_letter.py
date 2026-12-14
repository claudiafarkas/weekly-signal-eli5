"""Send the finished letter through Resend.

Resend only receives the messages this step asks it to send. A missing letter
or an empty list sends nothing.
"""

import json
import os
import re
from html import escape
from pathlib import Path
from urllib.parse import urlencode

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
    unsubscribe_tokens: dict[str, str] | None = None,
    site_url: str = "",
) -> list[str]:
    """Send one HTML message to each address. Returns the addresses Resend accepted.

    A recipient with an unsubscribe token gets a footer link and one-click
    List-Unsubscribe headers that point at site_url.
    """
    if not html.strip() or not recipients:
        return []
    request = post or httpx.post
    site = site_url.rstrip("/")
    sent: list[str] = []
    for recipient in recipients:
        message: dict[str, object] = {
            "from": sender,
            "to": [recipient],
            "subject": SUBJECT,
            "html": html,
        }
        token = (unsubscribe_tokens or {}).get(recipient)
        if token and site:
            query = urlencode({"token": token})
            message["html"] = _with_footer(html, f"{site}/unsubscribe?{query}")
            message["headers"] = {
                "List-Unsubscribe": f"<{site}/api/unsubscribe?{query}>",
                "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            }
        response = request(
            _RESEND_URL,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json=message,
            timeout=30,
        )
        status = getattr(response, "status_code", 200)
        if status >= 400:
            raise RuntimeError(_resend_error(response))
        sent.append(recipient)
    return sent


def _with_footer(html: str, unsubscribe_url: str) -> str:
    footer = (
        '<p style="margin:3rem auto 2rem;max-width:40rem;padding:0 1.25rem;'
        'color:#5c6b7a;font-size:0.85rem;text-align:center;">'
        "You get this because you signed up for The Cloud's Gazette. "
        f'<a href="{escape(unsubscribe_url, quote=True)}" style="color:inherit;">Unsubscribe</a>'
        "</p>"
    )
    marker = html.rfind("</body>")
    if marker == -1:
        return html + footer
    return html[:marker] + footer + "\n" + html[marker:]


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
