"""Send data/letter.html to the addresses saved by the signup page.

Resend sends the messages. This file reads the letter and the local signup
list, then calls step_8_send_letter. When GAZETTE_TO is set, the letter goes
only to those comma-separated addresses and the signup list is not read.
"""

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from weekly_signal.delivery.step_8_send_letter import (  # noqa: E402
    ResendNotConfigured,
    load_signups,
    resend_config_from_env,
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
    override = os.environ.get("GAZETTE_TO", "")
    if override.strip():
        recipients = [address.strip() for address in override.split(",") if address.strip()]
    else:
        recipients = load_signups(ROOT / "web" / ".data" / "signups.json")
    if not recipients:
        print("No signups yet. The list is web/.data/signups.json.")
        return
    try:
        api_key, sender = resend_config_from_env()
    except ResendNotConfigured as error:
        sys.exit(str(error))
    sent = send_letter(
        letter_path.read_text(encoding="utf-8"),
        recipients,
        sender=sender,
        api_key=api_key,
    )
    print(f"sent {len(sent)}")
    for address in sent:
        print(f"- {address}")


if __name__ == "__main__":
    main()
