"""Download enabled feeds and print how many stories are still new.

Step 1 reads the publisher list. Step 2 downloads one feed. Step 3 keeps
stories from the last 8 days. Step 4 ranks those stories and caps the list.
Step 5 drops any story already recorded in data/seen.sqlite. This file only
calls those five and prints.
"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from weekly_signal.ingestion.step_1_load_source_addresses import load_source_addresses  # noqa: E402
from weekly_signal.ingestion.step_2_download_source_content import download_source_content  # noqa: E402
from weekly_signal.ingestion.step_3_kept_articles import keep_recent_articles  # noqa: E402
from weekly_signal.ingestion.step_4_rank_candidates import rank_candidates  # noqa: E402
from weekly_signal.ingestion.step_5_skip_seen_articles import (  # noqa: E402
    load_seen_ids,
    skip_seen_articles,
)


def main() -> None:
    sources = load_source_addresses(ROOT / "config" / "sources.yaml")
    articles = []
    for source in sources:
        if source.enabled:
            articles.extend(download_source_content(source))
    kept = keep_recent_articles(articles)
    candidates = rank_candidates(kept)
    seen_ids = load_seen_ids(ROOT / "data" / "seen.sqlite")
    fresh = skip_seen_articles(candidates, seen_ids)
    print(f"downloaded {len(articles)}")
    print(f"kept {len(kept)}")
    print(f"dropped {len(articles) - len(kept)}")
    print(f"candidates {len(candidates)}")
    print(f"already seen {len(candidates) - len(fresh)}")
    print()
    for article in fresh[:10]:
        published = article.published_at.strftime("%Y-%m-%d")
        print(f"{published}  {article.publisher}  {article.title}")


if __name__ == "__main__":
    main()
