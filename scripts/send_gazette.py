"""Send data/letter.html to the addresses saved by the signup page.

Gmail sends the messages. This file reads the letter and the local signup
list, then calls step_8_send_letter.
"""

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from weekly_signal.delivery.step_8_send_letter import (  # noqa: E402
    access_token_from_env,
    load_signups,
    send_letter,
)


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
    letter_path = ROOT / "data" / "letter.html"
    if not letter_path.exists():
        print("No letter to send. Run python scripts/print_recent_articles.py first.")
        return
    recipients = load_signups(ROOT / "web" / ".data" / "signups.json")
    if not recipients:
        print("No signups yet. The list is web/.data/signups.json.")
        return
    sender = os.environ.get("GMAIL_SENDER", "")
    if not sender:
        print("GMAIL_SENDER is missing. Put the Gmail address that sends the letter in .env.")
        return
    sent = send_letter(
        letter_path.read_text(encoding="utf-8"),
        recipients,
        sender=sender,
        access_token=access_token_from_env(),
    )
    print(f"sent {len(sent)}")
    for address in sent:
        print(f"- {address}")


if __name__ == "__main__":
    main()
