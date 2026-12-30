# The Weekly Signal

Less noise. More signal.

A Sunday letter on technology, data, and business. Python collects the news, chooses what matters, and writes the issue. The site collects the addresses that receive it.

## Layout

- `src/weekly_signal/ingestion/` — the pipeline, numbered in run order. `step_1_load_source_addresses.py` reads the publisher list. `step_2_download_source_content.py` downloads one feed. `step_3_kept_articles.py` keeps stories from the last 8 days. `step_4_rank_candidates.py` scores those stories and caps the list at 40. `step_5_skip_seen_articles.py` drops stories already recorded in Supabase `seen_articles` when `SUPABASE_URL` is set, and in `data/seen.sqlite` otherwise. `editorial/step_6_select_stories.py` scores the rest and keeps up to five stories. `editorial/step_7_render_letter.py` writes The Cloud's Gazette, subtitled The Weekly Signal. `delivery/step_8_send_letter.py` mails that page through Resend.
- `src/weekly_signal/pipeline_jobs.py` — the write job and the send job. The write job opens a `pipeline_runs` row, stores discovered articles, and saves the rendered edition. The send job closes that run.
- `scripts/print_source_info.py` — prints the publisher list. `scripts/print_recent_articles.py` runs the write job and writes `data/letter.html`. `scripts/send_gazette.py` mails that file through Resend. Scripts stay thin. The work they call lives in `src/`.
- `config/sources.yaml` — the publisher list. Add or remove a source here.
- `web/` — the public letter and the operator desk, deployed on Vercel. Public routes are `/`, `/about`, `/privacy`, and `/unsubscribe`. Signup lives on the letter page. `/subscribe` redirects there. Operator routes stay behind the gate: `/operator`, `/operator/research`, `/operator/studio`, and `/operator/letters`. `/operator/archive`, `/operator/lineage`, and `/operator/graph` redirect to Letters.
- `.github/workflows/weekly-gazette.yml` — the Sunday schedule still writes the letter and then sends it. A manual dispatch defaults to writing a draft. Send is a separate dispatch after the operator confirms the recipient count. It first checks that the Supabase host resolves. It mails `GAZETTE_TO` when that secret is set, and the Supabase subscriber list otherwise. `RESEND_FROM` must be a GitHub Actions variable. The sandbox address `onboarding@resend.dev` is refused for a subscriber send.
- `supabase/schema.sql` — the hosted tables. Paste it into the Supabase SQL editor once. Safe to run again. `subscribers` holds the signup list. `seen_articles` holds ids already mailed. `articles` holds each story, keyed by the existing `article_id`. `pipeline_runs` holds one row per attempt. `newsletter_editions` holds the HTML of an issue and the article ids in it. `content_items` and `content_relationships` store lineage only when both ends already exist. `studio_objects` holds briefs, concepts, and drafts tied to a stored article. With `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` set, the signup page, the subscriber list, the sent-story record, the Sunday notebook, and the operator desk all live there instead of in local files.
- `supabase/migrations/20261229_phase1_memory.sql` — the additive migration that creates `articles`, `pipeline_runs`, and `newsletter_editions` on a project that already has `subscribers` and `seen_articles`.
- `supabase/migrations/20261229_phase4_lineage.sql` — the additive migration that creates `content_items` and `content_relationships`, then records stored edition lineage.
- `supabase/migrations/20261229_phase5_studio.sql` — the additive migration that creates `studio_objects` and lets lineage record briefs, concepts, and drafts.
- `supabase/migrations/20261229_studio_approved.sql` — the additive migration that lets a stored studio piece be marked approved. Approved never publishes.

## Run the landing page

```bash
cd web
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The operator desk is at `/operator`. Research, Content Studio, and Letters sit in that same shell. Letters lists stored editions and can show how those stories branched into studio pieces. Studio brainstorming needs `LLM_API_KEY` in `web/.env.local`. The key stays on the server.

Without Supabase settings, an email submitted on this page is stored in `web/.data/signups.json` on your machine. That file is gitignored. With `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `web/.env.local`, it goes to the `subscribers` table. No confirmation email is sent. `/unsubscribe` is where the link at the bottom of each issue lands.

## Pipeline

Use Python 3.12. The landing page does not need it.

```bash
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
pytest
python scripts/print_source_info.py
python scripts/print_recent_articles.py
python scripts/send_gazette.py
```

`pytest` checks the pipeline without using the network. The print script writes `data/letter.html` when at least one story clears the bar. The send script mails that file.

A successful hosted run leaves article rows, a finished `pipeline_runs` row, and a `newsletter_editions` row. A failed run leaves a failed run row and does not mark stories as sent. Seen ids are recorded only after a real subscriber send. A test send to `GAZETTE_TO` records no seen ids.

If the Supabase host does not resolve, the job stops and says so. A paused Free-plan project can make that host NXDOMAIN.

Copy `.env.example` to `.env` when the pipeline needs secrets. Do not commit `.env`. Subscriber mail needs a verified Resend domain in `RESEND_FROM`. The sandbox from-address can deliver only to the Resend account inbox.
