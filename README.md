# The Weekly Signal

Less noise. More signal.

A Sunday letter on technology, data, and business. Python will collect the news, choose what matters, and write the issue. The site collects the addresses that receive it.

## Layout

- `src/weekly_signal/ingestion/` — the pipeline, numbered in run order. `step_1_load_source_addresses.py` reads the publisher list. `step_2_download_source_content.py` downloads one feed. `step_3_kept_articles.py` keeps stories from the last 8 days. `step_4_rank_candidates.py` scores those stories and caps the list at 40. `step_5_skip_seen_articles.py` drops stories already recorded in Supabase `seen_articles` when `SUPABASE_URL` is set, and in `data/seen.sqlite` otherwise. `editorial/step_6_select_stories.py` scores the rest and keeps up to five stories. `editorial/step_7_render_letter.py` writes The Cloud's Gazette, subtitled The Weekly Signal.
- `scripts/print_source_info.py` — prints the publisher list. `scripts/print_recent_articles.py` runs the pipeline and writes `data/letter.html`. `scripts/send_gazette.py` mails that file through Resend to the local signup list. Scripts stay thin. The work they call lives in `src/`.
- `config/sources.yaml` — the publisher list. Add or remove a source here.
- `web/` — the landing page, deployed later on Vercel.
- `.github/workflows/weekly-gazette.yml` — runs both scripts every Sunday at 14:00 UTC. It mails `GAZETTE_TO` when that secret is set, and the Supabase subscriber list otherwise.
- `supabase/schema.sql` — the hosted tables. Paste it into the Supabase SQL editor once. Safe to run again. `subscribers` holds the signup list. `seen_articles` holds ids already mailed. `articles` holds each story, keyed by the existing `article_id`. `pipeline_runs` holds one row per attempt. `newsletter_editions` holds the HTML of an issue and the article ids in it. The Sunday job still reads and writes only `subscribers` and `seen_articles`. With `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` set, the signup page, the subscriber list, and the sent-story record all live there instead of in local files.
- `supabase/migrations/20261229_phase1_memory.sql` — the additive migration that creates `articles`, `pipeline_runs`, and `newsletter_editions` on a project that already has `subscribers` and `seen_articles`.

## Run the landing page

```bash
cd web
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Without Supabase settings, an email submitted on this page is stored in `web/.data/signups.json` on your machine. That file is gitignored. With `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `web/.env.local`, it goes to the `subscribers` table. No confirmation email is sent. `/unsubscribe` is where the link at the bottom of each issue lands.

## Pipeline

Use Python 3.12. The landing page does not need it.

```bash
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
pytest
python scripts/print_source_info.py
```

`pytest` checks the loader without using the network. The script prints the enabled publishers from `config/sources.yaml`.

Copy `.env.example` to `.env` when the pipeline needs secrets. Do not commit `.env`.
