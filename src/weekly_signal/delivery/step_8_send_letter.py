"""Send the finished letter through the Gmail API.

The letter file and the signup list stay on this machine. Gmail only receives
the messages this step asks it to send. A missing letter or an empty list
sends nothing.
"""

import base64
import json
import os
import re
from email.message import EmailMessage
from pathlib import Path

import httpx

SUBJECT = "The Cloud's Gazette"
_EMAIL = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


class GmailNotConfigured(RuntimeError):
    """The Gmail OAuth values are not in the environment yet."""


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


def send_letter(
    html: str,
    recipients: list[str],
    *,
    sender: str,
    access_token: str,
    post: object | None = None,
) -> list[str]:
    """Send one HTML message to each address. Returns the addresses Gmail accepted."""
    if not html.strip() or not recipients:
        return []
    request = post or httpx.post
    sent: list[str] = []
    for recipient in recipients:
        response = request(
            "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
            headers={"Authorization": f"Bearer {access_token}"},
            json={"raw": _raw_message(sender, recipient, html)},
            timeout=30,
        )
        response.raise_for_status()
        sent.append(recipient)
    return sent


def access_token_from_env() -> str:
    """Trade the stored refresh token for a short-lived access token."""
    client_id = os.environ.get("GMAIL_CLIENT_ID", "")
    client_secret = os.environ.get("GMAIL_CLIENT_SECRET", "")
    refresh_token = os.environ.get("GMAIL_REFRESH_TOKEN", "")
    if not (client_id and client_secret and refresh_token):
        raise GmailNotConfigured(
            "Gmail is not connected. Run python scripts/authorize_gmail.py, then save the refresh token in .env."
        )
    response = httpx.post(
        "https://oauth2.googleapis.com/token",
        data={
            "client_id": client_id,
            "client_secret": client_secret,
            "refresh_token": refresh_token,
            "grant_type": "refresh_token",
        },
        timeout=30,
    )
    response.raise_for_status()
    token = response.json().get("access_token")
    if not isinstance(token, str) or not token:
        raise RuntimeError("Gmail did not return an access token.")
    return token


def _raw_message(sender: str, recipient: str, html: str) -> str:
    message = EmailMessage()
    message["From"] = sender
    message["To"] = recipient
    message["Subject"] = SUBJECT
    message.set_content("The Cloud's Gazette is ready. Open this message in a reader that shows HTML.")
    message.add_alternative(html, subtype="html")
    encoded = base64.urlsafe_b64encode(message.as_bytes()).decode("ascii")
    return encoded.rstrip("=")
