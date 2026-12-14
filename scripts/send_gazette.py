"""Send data/letter.html, then record its stories so next week skips them.

Recipients come from the first of these that is set:
1. GAZETTE_TO, comma-separated. A test send. Stories are not recorded.
2. The Supabase subscribers table, when SUPABASE_URL is set. SITE_URL is
   required so each message carries an unsubscribe link.
3. web/.data/signups.json on this machine.
"""

import json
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
from weekly_signal.delivery.supabase_store import (  # noqa: E402
    load_subscribers,
    remember_hosted_seen_ids,
    supabase_from_env,
)
from weekly_signal.ingestion.step_5_skip_seen_articles import remember_seen_ids  # noqa: E402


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
    try:
        api_key, sender = resend_config_from_env()
    except ResendNotConfigured as error:
        sys.exit(str(error))

    db = supabase_from_env()
    override = os.environ.get("GAZETTE_TO", "").strip()
    site_url = os.environ.get("SITE_URL", "").strip()
    tokens: dict[str, str] = {}
    if override:
        recipients = [address.strip() for address in override.split(",") if address.strip()]
        print("GAZETTE_TO is set. Test send; stories are not recorded.")
    elif db:
        if not site_url:
            sys.exit("Set SITE_URL so each message can carry an unsubscribe link.")
        subscribers = load_subscribers(db)
        recipients = [subscriber.email for subscriber in subscribers]
        tokens = {subscriber.email: subscriber.unsubscribe_token for subscriber in subscribers}
    else:
        recipients = load_signups(ROOT / "web" / ".data" / "signups.json")
    if not recipients:
        print("No subscribers yet. Nothing sent.")
        return

    sent = send_letter(
        letter_path.read_text(encoding="utf-8"),
        recipients,
        sender=sender,
        api_key=api_key,
        unsubscribe_tokens=tokens,
        site_url=site_url,
    )
    print(f"sent {len(sent)}")
    for address in sent:
        print(f"- {address}")

    if override:
        return
    ids_path = ROOT / "data" / "letter_ids.json"
    article_ids = json.loads(ids_path.read_text(encoding="utf-8")) if ids_path.exists() else []
    if db:
        remember_hosted_seen_ids(db, article_ids)
    else:
        remember_seen_ids(ROOT / "data" / "seen.sqlite", article_ids)
    print(f"remembered {len(article_ids)}")


if __name__ == "__main__":
    main()
