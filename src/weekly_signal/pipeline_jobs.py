"""The two Sunday jobs: write the letter, then send it.

The numbered steps stay in their own modules. These jobs call those steps,
write the hosted notebook, and keep the seen-id rule: stories are marked
sent only after a real subscriber send.
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

from weekly_signal.delivery.pipeline_memory import (
    clear_run_state,
    discovered_rows,
    load_run_state,
    refuse_sandbox_subscriber_send,
    run_counts,
    scored_rows,
    trigger_from_env,
    write_run_state,
)
from weekly_signal.delivery.step_8_send_letter import (
    ResendNotConfigured,
    load_signups,
    resend_config_from_env,
    send_letter,
)
from weekly_signal.delivery.supabase_store import (
    finish_pipeline_run,
    load_hosted_seen_ids,
    load_latest_newsletter_edition,
    load_subscribers,
    mark_newsletter_edition_sent,
    remember_hosted_seen_ids,
    save_articles,
    save_newsletter_edition,
    start_pipeline_run,
    supabase_from_env,
)
from weekly_signal.editorial.step_6_select_stories import (
    format_selection_trace,
    openai_reply,
    select_stories,
)
from weekly_signal.editorial.step_7_render_letter import render_letter
from weekly_signal.ingestion.step_1_load_source_addresses import load_source_addresses
from weekly_signal.ingestion.step_2_download_source_content import download_source_content
from weekly_signal.ingestion.step_3_kept_articles import keep_recent_articles
from weekly_signal.ingestion.step_4_rank_candidates import rank_candidates
from weekly_signal.ingestion.step_5_skip_seen_articles import (
    load_seen_ids,
    remember_seen_ids,
    skip_seen_articles,
)


def write_letter_job(root: Path) -> None:
    """Download, score, write the letter, and record the attempt."""
    db = supabase_from_env()
    run_id: str | None = None
    counts: dict = {}
    try:
        if db:
            opened = start_pipeline_run(db, trigger_from_env())
            run_id = str(opened["id"])
            write_run_state(root, {"run_id": run_id, "counts": counts})
            print(f"run {run_id}")

        sources = load_source_addresses(root / "config" / "sources.yaml")
        articles = []
        for source in sources:
            if source.enabled:
                articles.extend(download_source_content(source))
        kept = keep_recent_articles(articles)
        candidates = rank_candidates(kept)
        seen_ids = load_hosted_seen_ids(db) if db else load_seen_ids(root / "data" / "seen.sqlite")
        fresh = skip_seen_articles(candidates, seen_ids)
        counts = run_counts(
            downloaded=len(articles),
            kept=len(kept),
            candidates=len(candidates),
            skipped_seen=len(candidates) - len(fresh),
        )
        print(f"downloaded {len(articles)}")
        print(f"kept {len(kept)}")
        print(f"dropped {len(articles) - len(kept)}")
        print(f"candidates {len(candidates)}")
        print(f"already seen {len(candidates) - len(fresh)}")
        print(f"sent to model {min(len(fresh), 40)}")

        if db:
            save_articles(db, discovered_rows(articles))
            write_run_state(root, {"run_id": run_id, "counts": counts})

        if not os.environ.get("LLM_API_KEY"):
            print()
            print("LLM_API_KEY is missing. Copy .env.example to .env and add a key.")
            print("Nothing is mailed.")
            raise RuntimeError("LLM_API_KEY is missing. Nothing is mailed.")

        def complete(prompt: str) -> str:
            reply = openai_reply(prompt, story_count=min(len(fresh), 40))
            label = "estimated" if reply.estimated else "from the API"
            print(f"model usd {reply.usd:.4f} ({label})")
            return reply.text

        limit = int(os.environ.get("MAX_STORIES", "5"))
        selection = select_stories(fresh, complete, limit=limit)
        print()
        print(format_selection_trace(selection))
        counts = run_counts(
            downloaded=len(articles),
            kept=len(kept),
            candidates=len(candidates),
            skipped_seen=len(candidates) - len(fresh),
            scored=len(selection.rows),
            chosen=len(selection.chosen),
        )
        if db:
            save_articles(db, scored_rows(selection))

        letter = render_letter(selection)
        letter_path = root / "data" / "letter.html"
        ids_path = root / "data" / "letter_ids.json"
        if letter is None:
            letter_path.unlink(missing_ok=True)
            ids_path.unlink(missing_ok=True)
            print("No letter written.")
            if db and run_id:
                finish_pipeline_run(
                    db,
                    run_id,
                    status="succeeded",
                    mail_sent=False,
                    counts=counts,
                )
                clear_run_state(root)
            return

        letter_path.parent.mkdir(parents=True, exist_ok=True)
        letter_path.write_text(letter, encoding="utf-8")
        article_ids = [article.article_id for article in selection.chosen]
        ids_path.write_text(json.dumps(article_ids), encoding="utf-8")
        edition_id = None
        if db and run_id:
            edition = save_newsletter_edition(
                db,
                html=letter,
                article_ids=article_ids,
                pipeline_run_id=run_id,
            )
            edition_id = str(edition["id"])
            write_run_state(
                root,
                {"run_id": run_id, "edition_id": edition_id, "counts": counts},
            )
            print(f"edition {edition_id}")
        print(f"letter {letter_path}")
        print(f"stories {len(selection.chosen)}")
    except Exception as error:
        _fail_open_run(db, run_id, counts, error)
        raise


def send_gazette_job(root: Path) -> None:
    """Send the letter, then close the run. Seen ids wait for a subscriber send."""
    db = supabase_from_env()
    state = load_run_state(root) or {}
    run_id = str(state["run_id"]) if state.get("run_id") else None
    edition_id = str(state["edition_id"]) if state.get("edition_id") else None
    counts = dict(state.get("counts") or {})
    letter_path = root / "data" / "letter.html"
    ids_path = root / "data" / "letter_ids.json"
    if not letter_path.exists() and db:
        edition = load_latest_newsletter_edition(db)
        if edition and edition.get("html"):
            letter_path.parent.mkdir(parents=True, exist_ok=True)
            letter_path.write_text(str(edition["html"]), encoding="utf-8")
            ids_path.write_text(json.dumps(edition.get("article_ids") or []), encoding="utf-8")
            run_id = str(edition["pipeline_run_id"]) if edition.get("pipeline_run_id") else run_id
            edition_id = str(edition["id"])
            print(f"loaded stored edition {edition_id}")
    if not letter_path.exists():
        print("No letter to send. Run python scripts/print_recent_articles.py first.")
        return
    try:
        api_key, sender = resend_config_from_env()
    except ResendNotConfigured as error:
        _fail_open_run(db, run_id, counts, error)
        sys.exit(str(error))

    override = os.environ.get("GAZETTE_TO", "").strip()
    site_url = os.environ.get("SITE_URL", "").strip()
    tokens: dict[str, str] = {}
    try:
        refuse_sandbox_subscriber_send(sender, test_send=bool(override))
        if override:
            recipients = [address.strip() for address in override.split(",") if address.strip()]
            print("GAZETTE_TO is set. Test send; stories are not recorded.")
        elif db:
            if not site_url:
                raise RuntimeError("Set SITE_URL so each message can carry an unsubscribe link.")
            subscribers = load_subscribers(db)
            recipients = [subscriber.email for subscriber in subscribers]
            tokens = {subscriber.email: subscriber.unsubscribe_token for subscriber in subscribers}
        else:
            recipients = load_signups(root / "web" / ".data" / "signups.json")
        if not recipients:
            print("No subscribers yet. Nothing sent.")
            if db and run_id:
                finish_pipeline_run(
                    db,
                    run_id,
                    status="succeeded",
                    mail_sent=False,
                    counts={**counts, "sent_count": 0},
                )
                clear_run_state(root)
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

        if db and edition_id:
            mark_newsletter_edition_sent(db, edition_id)

        if override:
            if db and run_id:
                finish_pipeline_run(
                    db,
                    run_id,
                    status="succeeded",
                    mail_sent=True,
                    counts={**counts, "sent_count": len(sent)},
                )
                clear_run_state(root)
            return

        ids_path = root / "data" / "letter_ids.json"
        article_ids = json.loads(ids_path.read_text(encoding="utf-8")) if ids_path.exists() else []
        if db:
            remember_hosted_seen_ids(db, article_ids)
        else:
            remember_seen_ids(root / "data" / "seen.sqlite", article_ids)
        print(f"remembered {len(article_ids)}")
        if db and run_id:
            finish_pipeline_run(
                db,
                run_id,
                status="succeeded",
                mail_sent=True,
                counts={**counts, "sent_count": len(sent)},
            )
            clear_run_state(root)
    except Exception as error:
        _fail_open_run(db, run_id, counts, error)
        raise


def _fail_open_run(db, run_id: str | None, counts: dict, error: BaseException) -> None:
    if not db or not run_id:
        return
    try:
        finish_pipeline_run(
            db,
            run_id,
            status="failed",
            mail_sent=False,
            error_text=str(error)[:2000],
            counts=counts or None,
        )
    except Exception as close_error:
        print(f"could not close run {run_id}: {close_error}")
