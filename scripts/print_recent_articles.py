"""Download enabled feeds, score the new stories, and print every decision.

Step 1 reads the publisher list. Step 2 downloads one feed. Step 3 keeps
stories from the last 8 days. Step 4 ranks those stories and caps the list.
Step 5 drops any story already sent, as recorded in Supabase when it is
configured and in data/seen.sqlite otherwise. Step 6 asks the model for three
scores and the explanations. Step 7 writes the HTML letter and the ids of its
stories. send_gazette.py records those ids after the letter goes out.
"""

import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from weekly_signal.ingestion.step_1_load_source_addresses import load_source_addresses  # noqa: E402
from weekly_signal.ingestion.step_2_download_source_content import download_source_content  # noqa: E402
from weekly_signal.ingestion.step_3_kept_articles import keep_recent_articles  # noqa: E402
from weekly_signal.ingestion.step_4_rank_candidates import rank_candidates  # noqa: E402
from weekly_signal.editorial.step_7_render_letter import render_letter  # noqa: E402
from weekly_signal.editorial.step_6_select_stories import (  # noqa: E402
    format_selection_trace,
    openai_reply,
    select_stories,
)
from weekly_signal.ingestion.step_5_skip_seen_articles import (  # noqa: E402
    load_seen_ids,
    skip_seen_articles,
)
from weekly_signal.delivery.supabase_store import (  # noqa: E402
    load_hosted_seen_ids,
    supabase_from_env,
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
    sources = load_source_addresses(ROOT / "config" / "sources.yaml")
    articles = []
    for source in sources:
        if source.enabled:
            articles.extend(download_source_content(source))
    kept = keep_recent_articles(articles)
    candidates = rank_candidates(kept)
    db = supabase_from_env()
    seen_ids = load_hosted_seen_ids(db) if db else load_seen_ids(ROOT / "data" / "seen.sqlite")
    fresh = skip_seen_articles(candidates, seen_ids)
    print(f"downloaded {len(articles)}")
    print(f"kept {len(kept)}")
    print(f"dropped {len(articles) - len(kept)}")
    print(f"candidates {len(candidates)}")
    print(f"already seen {len(candidates) - len(fresh)}")
    print(f"sent to model {min(len(fresh), 40)}")
    if not os.environ.get("LLM_API_KEY"):
        print()
        print("LLM_API_KEY is missing. Copy .env.example to .env and add a key.")
        print("Nothing is mailed.")
        return

    def complete(prompt: str) -> str:
        reply = openai_reply(prompt, story_count=min(len(fresh), 40))
        label = "estimated" if reply.estimated else "from the API"
        print(f"model usd {reply.usd:.4f} ({label})")
        return reply.text

    limit = int(os.environ.get("MAX_STORIES", "5"))
    selection = select_stories(fresh, complete, limit=limit)
    print()
    print(format_selection_trace(selection))
    letter = render_letter(selection)
    letter_path = ROOT / "data" / "letter.html"
    ids_path = ROOT / "data" / "letter_ids.json"
    if letter is None:
        letter_path.unlink(missing_ok=True)
        ids_path.unlink(missing_ok=True)
        print("No letter written.")
        return
    letter_path.parent.mkdir(parents=True, exist_ok=True)
    letter_path.write_text(letter, encoding="utf-8")
    ids_path.write_text(
        json.dumps([article.article_id for article in selection.chosen]),
        encoding="utf-8",
    )
    print(f"letter {letter_path}")
    print(f"stories {len(selection.chosen)}")


if __name__ == "__main__":
    main()
