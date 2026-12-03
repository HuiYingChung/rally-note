# RallyNote

Run these commands from the directory containing `package.json`, using Node.js 22.13 or later and npm.

```powershell
npm ci
npm run dev
```

Open [RallyNote locally](http://localhost:3000/calendar). The journal stores its data in IndexedDB in the current browser and origin. Keep using the same local address and browser to revisit your journal.

Phase 2 defaults to `APP_AI_MODE=fixture`. Fixture actions make zero IBM requests.

Learners can type directly into the lesson note field or choose **Chat with your AI tutor** for an optional text conversation. The tutor asks up to three follow-up questions and can turn the learner's answers into an editable draft. In fixture mode, replies use the learner's input and make zero IBM calls. Learners can still read and edit existing notes that contain legacy voice transcripts.

## Local live checks

The text tutor and note summaries use the server-only `WATSONX_*` settings. Choose a chat model enabled for the same region and project. For an owner-run live check, set `APP_AI_MODE=live` and `APP_RATE_PROFILE=local` in `.env.local`, then run `npm run dev:local` and open `http://127.0.0.1:3000/calendar`. This loopback launcher enables the local allowance of 20 attempts per rolling minute and 120 per rolling 24 hours. Local quota survives restarts in `.data/ibm-quota.sqlite`. Browser storage belongs to the origin, so use the same hostname each time.

## Public trial budget

Public live mode shares five attempts per rolling minute and 30 per rolling 24 hours across all learners, routes and instances. Production and shared previews using the same IBM budget must use the same durable, non-evicting Redis primary. Configure its HTTPS REST endpoint and read/write token in `RATE_REDIS_REST_URL` and `RATE_REDIS_REST_TOKEN`. An admitted provider request uses one slot even if IBM returns an error. When the shared store cannot confirm a reservation, the service returns HTTP 503. An exhausted window returns HTTP 429 with the wait time. Setting either limit to zero disables live operations.

Opening the tutor, typing, editing and saving are local. Each uncached follow-up uses one model request, up to three per conversation. **Review draft** uses one more request to organize lesson observations, reported coach feedback and optional AI suggestions. After a failed request, **Use this chat as a note** keeps the learner’s words and lets them choose which tutor replies to include locally. On the direct writing path, generating a summary is optional.

Opening a lesson brief shows local lesson details and questions. Choosing to generate a practice focus sends excerpts from up to five notes to RallyNote. Question forms start with a local example. Where available, choosing an AI question suggestion sends the source note text. In live mode, IBM watsonx processes these requests and a successful result can be reused for the same learner for up to 24 hours. Related concept search and manual saving work locally.

## Teaching cards

The teaching library contains 100 English badminton cards. **Find related concepts** matches English, Traditional Chinese and mixed-language lesson notes locally. Each card links to its source. When you add a question from a note or **My Questions**, the example disappears as soon as you focus the empty field to type your question.

## Calendar and sample lessons

RallyNote uses the current time and shows lesson dates in the America/Chicago time zone. When you first open a new journal, it adds past lessons with practice notes and schedules a sample lesson two calendar days ahead. Open any calendar date to see its notes and lessons, write a standalone note or add a lesson. Completed lessons are shaded, and cancelled lessons remain available in Lessons. The journal keeps the saved dates on later visits.

Open **Settings** from the calendar to save up to five coaches, five locations and five lesson times. These choices appear when creating or rescheduling a lesson and when adding a missing lesson while writing a note. Choose a saved coach or location in the same field where you type a new one. Select **Use saved times** to fill in a time, or enter it directly. After you confirm **Clear all data**, Settings shows **Use sample data**. Choose it to restore the original six lessons, three notes and two questions. The option then disappears. Personal records stay deleted.

## Checks

```powershell
npm run lint
npm test
npm run typecheck
npm run build
```

For the optional browser check, run a local server in fixture mode. In a second terminal run `node tests/browser-smoke.cjs http://127.0.0.1:3000`. The script opens an isolated Chromium profile. Set `CHROME_PATH` to a local Chrome executable if automatic discovery needs help.

To run the search checks separately, use `node tests/browser-smoke.cjs http://127.0.0.1:3000 --search`. The script adds 16 synthetic notes to a disposable journal and compares exact result IDs for keyword, topic and combined searches.

Use `--layout` to compare page alignment or `--navigation` to check screen transitions in a fresh test journal.

The browser smoke test covers the full **Chat with your AI tutor** flow: greeting, open/cancel preserving draft, early Finish with unsent composer text, all three follow-up rounds with the final learner answer included, reflect failure recovery, and draft persistence across a simulated refresh.

To check manual saving at the limit, start a local live server with `RATE_LOCAL_PER_MINUTE=0`, then run `node tests/browser-smoke.cjs http://127.0.0.1:3000 --quota`.

## Bob execution records

The tag `bob-phase1` identifies Bob’s original delivery. The tag `phase1-repaired` identifies the repaired handoff. Run `git log --oneline --decorate` to see both, or `git diff --stat bob-phase1 phase1-repaired` to compare them.

Follow the [Bob handoff instructions in AGENTS.md](AGENTS.md#verification-record-for-every-bob-handoff) after each implementation or correction round. Prepare a private-settings-free Git copy at the same HEAD with that round’s staged, unstaged and untracked project changes. Set `APP_AI_MODE=fixture` in the verification copy. Run the recorder **from that copy** with a short feature and round label.

```powershell
npm run --silent bob:record -- "Lesson editing round 1" --quiet
```

Append any required browser checks and their results to the generated record, including failures. Copy the Markdown file printed after `Saved` back to the project’s `docs/bob-runs/` with the generated filename, verify it exists, and include its relative path in the handoff. If recording fails before the file is written, report the error and missing record.

The record contains the Git revision, changed paths and check results. Private Bob conversation exports belong in the ignored `bob-raw/` directory.
