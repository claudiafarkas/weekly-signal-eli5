"""Send data/letter.html, then record its stories so next week skips them.

Recipients come from the first of these that is set:
1. GAZETTE_TO, comma-separated. A test send. Stories are not recorded.
2. The Supabase subscribers table, when SUPABASE_URL is set. SITE_URL is
   required so each message carries an unsubscribe link.
3. web/.data/signups.json on this machine.

A subscriber send from the Resend sandbox address is refused. When a run is
open, this job closes it with success or failure.
"""

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from weekly_signal.pipeline_jobs import send_gazette_job  # noqa: E402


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
    send_gazette_job(ROOT)


if __name__ == "__main__":
    main()
