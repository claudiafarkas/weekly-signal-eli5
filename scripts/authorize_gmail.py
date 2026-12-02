"""One-time Gmail consent. Prints a refresh token to paste into .env.

In Google Cloud, create an OAuth client of type Desktop, then add
http://localhost:8765/ as an authorized redirect URI. Enable the Gmail API.
Put the client id and secret in .env as GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET.
The Google account that approves the prompt is the account that will send the letter.
"""

import os
import sys
import urllib.parse
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

REDIRECT = "http://localhost:8765/"
SCOPE = "https://www.googleapis.com/auth/gmail.send"


def _load_env(path: Path) -> None:
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        key, value = stripped.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip("'\""))


def main() -> None:
    _load_env(ROOT / ".env")
    client_id = os.environ.get("GMAIL_CLIENT_ID", "")
    client_secret = os.environ.get("GMAIL_CLIENT_SECRET", "")
    if not client_id or not client_secret:
        print("Add GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET to .env first.")
        return

    query = urllib.parse.urlencode(
        {
            "client_id": client_id,
            "redirect_uri": REDIRECT,
            "response_type": "code",
            "scope": SCOPE,
            "access_type": "offline",
            "prompt": "consent",
        }
    )
    webbrowser.open(f"https://accounts.google.com/o/oauth2/v2/auth?{query}")
    print("Approve the prompt in the browser. Waiting on localhost:8765.")

    code_holder: dict[str, str] = {}

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:  # noqa: N802
            parsed = urllib.parse.urlparse(self.path)
            code = urllib.parse.parse_qs(parsed.query).get("code", [""])[0]
            code_holder["code"] = code
            body = b"Gmail is connected. You can close this tab."
            self.send_response(200)
            self.send_header("Content-Type", "text/plain")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, format: str, *args: object) -> None:
            return

    server = HTTPServer(("127.0.0.1", 8765), Handler)
    server.handle_request()
    code = code_holder.get("code", "")
    if not code:
        print("Google did not return a code.")
        return

    response = httpx.post(
        "https://oauth2.googleapis.com/token",
        data={
            "code": code,
            "client_id": client_id,
            "client_secret": client_secret,
            "redirect_uri": REDIRECT,
            "grant_type": "authorization_code",
        },
        timeout=30,
    )
    response.raise_for_status()
    refresh = response.json().get("refresh_token", "")
    if not refresh:
        print("Google did not return a refresh token. Run this again and approve every requested access.")
        return
    print("Add this line to .env:")
    print(f"GMAIL_REFRESH_TOKEN={refresh}")


if __name__ == "__main__":
    main()
