"""Download enabled feeds, score the new stories, and print every decision.

Step 1 reads the publisher list. Step 2 downloads one feed. Step 3 keeps
stories from the last 8 days. Step 4 ranks those stories and caps the list.
Step 5 drops any story already sent, as recorded in Supabase when it is
configured and in data/seen.sqlite otherwise. Step 6 asks the model for three
scores and the explanations. Step 7 writes the HTML letter and the ids of its
stories. When Supabase is configured, the job also opens a pipeline_runs row,
writes discovered articles, and saves the rendered edition. send_gazette.py
records those ids after a real subscriber send, then closes the run.
"""

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from weekly_signal.pipeline_jobs import write_letter_job  # noqa: E402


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
    write_letter_job(ROOT)


if __name__ == "__main__":
    main()
