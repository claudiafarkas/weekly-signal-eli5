# The Weekly Signal

Less noise. More signal.

This page describes the pipeline as the files work today. A run reads the publisher list, downloads each enabled feed, keeps the stories from the last 8 days, caps that list, and drops stories already used.

## Run

`scripts/print_recent_articles.py` is the write command. It calls `write_letter_job`, which runs the first seven library functions in order, then stores the attempt. `scripts/send_gazette.py` calls `send_gazette_job`, which runs step 8 and closes the run. The file names start with the step number. They wait to be called. They do not call each other, and they are not scripts.

```text
config/sources.yaml
        │
        ▼
step_1_load_source_addresses   Source records: who to read, and where
        │
        ▼
step_2_download_source_content Article records: one story per feed item
        │
        ▼
step_3_kept_articles           the same articles, minus old and repeated ones
        │
        ▼
step_4_rank_candidates         at most 40 stories for the model
        │
        ▼
step_5_skip_seen_articles      drop ids already stored in seen_articles
        │
        ▼
step_6_select_stories          model scores, Python keeps up to five stories
        │
        ▼
step_7_render_letter           HTML page: The Cloud's Gazette
        │
        ▼
step_8_send_letter             Resend sends that page to the signup list
```

`scripts/print_source_info.py` is a separate command. It calls only `load_source_addresses` and prints each publisher with its feed URL. Use it to check the list without downloading.

## Publishers

`config/sources.yaml` is the list of sites. Each entry is one publisher:

| Field | Meaning |
| --- | --- |
| `id` | Short name used in code, such as `the-verge` |
| `publisher` | Name printed in the letter |
| `kind` | `rss` for every source so far |
| `url` | The feed address |
| `enabled` | `false` leaves the publisher in the file and skips the download |

The pipeline does not hard-code these sites. Adding or removing a publisher is an edit to this file.

## Library

### Step 1: `load_source_addresses`

File: `src/weekly_signal/ingestion/step_1_load_source_addresses.py`

Reads `config/sources.yaml` and returns `Source` records, including publishers that are turned off. A `Source` is an address. It has no title, date, or article body.

The function raises `ValueError` when the file is not a publisher list, an entry is missing a required field, or two entries share an `id`.

### Step 2: `download_source_content`

File: `src/weekly_signal/ingestion/step_2_download_source_content.py`

Takes one `Source` and downloads `source.url`. Each feed item with a title and a link becomes an `Article`:

| Field | Meaning |
| --- | --- |
| `article_id` | First 16 hex characters of the SHA-256 of the normalized URL |
| `source_id` | The publisher's `id` |
| `publisher` | The publisher's name |
| `title` | Story title, tags removed |
| `url` | Link from the feed |
| `published_at` | Publish date in UTC, when the feed gives one |
| `description` | Short summary from the feed |
| `content_excerpt` | Body text, only when the feed includes it, capped at 2000 characters |

The script calls this once per enabled source and stacks the articles into one list. A failed download is logged and returns `[]`, so one publisher does not stop the run. Article pages are not fetched. The body is whatever the feed already supplied.

URL normalization lowercases the host, drops the fragment, and removes `utm_*`, `fbclid`, and `gclid`. The same story with a different tracking parameter keeps the same `article_id`.

### Step 3: `keep_recent_articles`

File: `src/weekly_signal/ingestion/step_3_kept_articles.py`

Takes the combined list. One pass keeps a story when all of these are true:

- `published_at` is present
- `published_at` is within the last 8 days, including a story published exactly 8 days ago
- this `article_id` has not already been kept

The first copy of an id stays. Later copies are dropped. Stories with no date are dropped, because the filter cannot tell whether they belong to this week.

### Step 4: `rank_candidates`

File: `src/weekly_signal/ingestion/step_4_rank_candidates.py`

Takes the kept list. Each story gets one point for each topic word found as a whole word in the title, description, or excerpt. The words are AI, artificial intelligence, data, chip, chips, security, privacy, software, business, startup, market, and regulation.

The strongest scores come first. Eight slots stay open for stories that scored zero, so an unusual headline can still reach the model. The list stops at 40. If there are fewer strong matches, the spare slots go to zero-score stories.

### Step 5: `skip_seen_articles`

File: `src/weekly_signal/ingestion/step_5_skip_seen_articles.py`

Takes the shortlist and the set of `article_id`s already sent. A story already in that set is dropped. The others stay in the same order. The set comes from the Supabase `seen_articles` table when `SUPABASE_URL` is set, and from `data/seen.sqlite` otherwise. A missing file means nothing has been recorded yet, so every candidate stays. If the hosted read fails because the Supabase host does not resolve, the write job stops with that reason and closes the run as failed when a run row was already opened.

The print command writes the ids of the chosen stories to `data/letter_ids.json`. `scripts/send_gazette.py` records them only after a real subscriber send, so a failed send or a preview run does not use up a story. A test send to `GAZETTE_TO` records no seen ids. A story that was scored and then left out can still be chosen next week.

### Step 6: `select_stories`

File: `src/weekly_signal/editorial/step_6_select_stories.py`

Sends the remaining stories to the model. The model returns three scores from 1 to 5: importance, relevance, and learning. Each story that stays then gets its own request for the big picture, the ELI5, and a "What does this mean?" section. Each section is two short paragraphs, using only the feed text. The meaning section names the subject the fact belongs to, then the comparison or limit the article itself gives, and what a reader still cannot judge. A short answer is sent back once for a rewrite. Python applies the bar. A story stays when importance, relevance, or learning is 3 or higher. The letter keeps the highest of those stories, up to five. A thin week can be shorter. Stories that clear the bar after those five are marked `CUT`. A story that misses the bar is marked `DROP`. The big picture and ELI5 print on every story that cleared the bar. If none stay, the trace says nothing is mailed.

The publisher, URL, and date on each chosen story are the ones from the feed. The run stops before the request when the estimated cost is above `MAX_LLM_USD_PER_RUN` ($0.25).

### Step 7: `render_letter`

File: `src/weekly_signal/editorial/step_7_render_letter.py`

Turns the chosen stories into one HTML page. The title is The Cloud's Gazette. The subtitle is The Weekly Signal. Each story shows the feed date, publisher, title, link, big picture, and ELI5. The print command writes that page to `data/letter.html`. An empty selection writes no page.

### Step 8: `send_letter`

File: `src/weekly_signal/delivery/step_8_send_letter.py`

`scripts/send_gazette.py` reads `data/letter.html` and asks Resend to send one message to each address. `RESEND_API_KEY` and `RESEND_FROM` come from `.env`. An empty list sends nothing. A subscriber send is refused when `RESEND_FROM` is still the sandbox address `onboarding@resend.dev`, because that address can mail only the Resend account inbox. A `GAZETTE_TO` test send may still use the sandbox address.

Recipients come from `GAZETTE_TO` when it is set, then from the Supabase `subscribers` table (rows with no `unsubscribed_at`), then from `web/.data/signups.json`. Each Supabase subscriber's message gets a footer link to `SITE_URL/unsubscribe` and one-click `List-Unsubscribe` headers that point at `SITE_URL/api/unsubscribe`. `src/weekly_signal/delivery/supabase_store.py` does the Supabase reads and writes. After mail goes out, the send job stamps `newsletter_editions.sent_at` and closes the run. Seen ids are written only when the send was not a `GAZETTE_TO` test.

## Run notebook

When Supabase is configured, `write_letter_job` opens a `pipeline_runs` row at the start with `status` `running` and `trigger` `schedule`, `manual`, or `local`. It writes discovered articles after the feeds are downloaded, then upserts scores and explanations after step 6. When a letter is rendered, it inserts a `newsletter_editions` row with `sent_at` empty and leaves `data/run.json` so the send job can close the same run. If no story clears the bar, the write job closes the run as succeeded with `mail_sent` false and writes no edition.

A crash in either job closes the open run as failed and does not write seen ids. The send job records seen ids only after every subscriber recipient is accepted.

## Records

`src/weekly_signal/models.py` holds the two shapes the pipeline passes along.

**Source** is one publisher from the YAML file: `id`, `publisher`, `kind`, `url`, `enabled`.

**Article** is one story from a feed: `article_id`, `source_id`, `publisher`, `title`, `url`, `published_at`, `description`, `content_excerpt`.

## Hosted tables

`supabase/schema.sql` is the full schema. Row level security is on, with no policies. The service-role key is the only key that can read or write. A later `owner_id` column can be added to these tables without changing the keys below. The Sunday job reads `subscribers` and `seen_articles`, and writes `articles`, `pipeline_runs`, and `newsletter_editions`. A trigger then records lineage in `content_items` and `content_relationships`. `src/weekly_signal/delivery/supabase_store.py` does those reads and writes.

**subscribers** is one signup: `email`, `unsubscribe_token`, `created_at`, `unsubscribed_at`.

**seen_articles** is one mailed story id: `article_id`, `sent_at`. This is enough to skip a repeat. It does not store the story.

**articles** is one story, keyed by the same `article_id` as `seen_articles`:

| Column | Meaning |
| --- | --- |
| `article_id` | First 16 hex characters of the SHA-256 of the normalized URL |
| `source_id`, `publisher`, `title`, `url` | Who published the story, and where it lives |
| `published_at`, `description`, `content_excerpt` | Feed date and feed text. Article pages are not fetched |
| `importance`, `relevance`, `learning` | Model scores from 1 to 5, empty until a run fills them |
| `verdict`, `reason` | `keep`, `drop`, or `cut`, and why |
| `big_picture`, `eli5`, `what_it_means` | The explanations printed in the letter |
| `first_seen_at`, `updated_at` | When the row was first stored, and last changed |

**pipeline_runs** is one attempt:

| Column | Meaning |
| --- | --- |
| `id` | Run id |
| `started_at`, `finished_at` | When the attempt opened and closed |
| `trigger` | `schedule`, `manual`, or `local` |
| `status` | `running`, `succeeded`, or `failed` |
| `downloaded_count`, `kept_count`, `candidate_count`, `skipped_seen_count`, `scored_count`, `chosen_count`, `sent_count` | Counts from that attempt, empty until filled |
| `error_text` | Failure text, if the attempt failed |
| `mail_sent` | Whether mail went out |

A run can be described as a row with `started_at`, `trigger`, and `status` even before every count is filled.

**newsletter_editions** is one issue:

| Column | Meaning |
| --- | --- |
| `id` | Edition id |
| `pipeline_run_id` | The run that produced it, when known |
| `html` | The HTML of that issue |
| `article_ids` | The article ids in that issue |
| `sent_at` | When mail went out, empty until then |
| `created_at` | When the row was stored |

**studio_objects** is one brief, concept, or draft. `source_article_id` must already exist in `articles`. `platform` is a category: TikTok, X, Medium, Pinterest, GitHub, or newsletter. Nothing in this table is published.

**content_items** is one stored object that can sit on a lineage link. `kind` is `article`, `pipeline_run`, `newsletter_edition`, `brief`, `concept`, or `draft`. `source_key` is that object's existing id. A row is refused when the source object is missing.

**content_relationships** is one stored link:

| Column | Meaning |
| --- | --- |
| `from_item_id`, `to_item_id` | The two `content_items` ends. Both must still exist |
| `relation` | `produced` when a pipeline run produced an edition. `included` when an article was included in an edition. `derived` when a studio object was stored from an article or parent piece |
| `created_at` | When the link was stored |

A trigger on `newsletter_editions` records those links from `pipeline_run_id` and `article_ids`. A trigger on `studio_objects` records a `derived` link only when the source article, and any parent studio object, already exist. A missing article is skipped. The operator pages `/operator`, `/operator/research`, `/operator/studio`, and `/operator/letters` read stored rows. A failed read says so. An empty table stays empty. `/operator/archive`, `/operator/lineage`, and `/operator/graph` redirect to Letters. Studio brainstorming retrieves stored articles on the server and keeps `LLM_API_KEY` off the browser. The dashboard can dispatch a draft write or a confirmed send. A send loads the latest stored letter when the Action runner has no local letter file.

## Checks

`pytest` stays offline.

| Test file | What it checks |
| --- | --- |
| `tests/test_step_1_load_source_addresses.py` | The publisher list loads, a bad entry fails, and the real config contains the expected ids |
| `tests/test_step_2_download_source_content.py` | A saved feed becomes one article, tracking parameters do not change the id, and a failed download returns nothing |
| `tests/test_step_3_kept_articles.py` | Old stories, undated stories, and repeated ids are dropped |
| `tests/test_step_4_rank_candidates.py` | Higher topic scores come first, the list stops at 40, and a zero-score slice stays |
| `tests/test_step_5_skip_seen_articles.py` | A recorded id is dropped, a missing file skips nothing, and saving the same id twice keeps one row |
| `tests/test_step_6_select_stories.py` | The score bar, the 40-story model cap, an empty selection, and the cost stop |
| `tests/test_step_7_render_letter.py` | The Gazette page includes the story text, and an empty selection writes nothing |
| `tests/test_step_8_send_letter.py` | Signups load once, and Resend is asked to send one message per address |
| `tests/test_supabase_store.py` | Subscriber and seen-id reads still work, the article, run, and edition helpers send the expected requests, and a DNS miss names the Supabase host |
| `tests/test_schema.py` | The schema keeps `subscribers` and `seen_articles`, and the Phase 1 migration only adds the new tables |
| `tests/test_lineage.py` | A relationship is refused without both ends, and the Phase 4 migration only adds lineage tables |
| `tests/test_studio.py` | A studio object is refused without a stored source article, and the Phase 5 migration only adds studio storage |
| `tests/test_pipeline_memory.py` | Trigger names, article rows, run state, and the sandbox from-address rule |
| `tests/test_pipeline_jobs.py` | A written letter saves articles and an edition, a failed run does not mark stories as sent, and a `GAZETTE_TO` send records no seen ids |
