# RallyNote

Run these commands from the directory containing `package.json`, using Node.js 22.13 or later and npm.

```powershell
npm ci
npm run dev
```

Open [RallyNote locally](http://localhost:3000/calendar). The journal stores its data in IndexedDB in the current browser and origin. Keep using the same local address and browser to revisit your journal.

Phase 2 defaults to `APP_AI_MODE=fixture`. Fixture actions make zero IBM requests.

The `competition/text-reflection` branch replaces voice capture with a written notes and guided reflection flow. The existing lesson notes text area is immediately visible and editable. A **Chat with your AI tutor** button opens an optional text conversation — the tutor asks up to three reflective follow-up questions, then turns the learner's answers into an editable note draft. Fixture mode returns input-sensitive replies without any IBM call. The transcript, re-record and microphone permissions paths are removed from this branch; existing notes with voice transcripts remain readable and editable.

## Local live checks

The text tutor and note summaries use the server-only `WATSONX_*` settings. Choose a chat model enabled for the same region and project. For an owner-run live check, set `APP_AI_MODE=live` and `APP_RATE_PROFILE=local` in `.env.local`, then run `npm run dev:local` and open `http://127.0.0.1:3000/calendar`. This loopback launcher enables the local allowance of 20 attempts per rolling minute and 120 per rolling 24 hours. Local quota survives restarts in `.data/ibm-quota.sqlite`. Browser storage belongs to the origin, so use the same hostname each time.

## Public trial budget

Public live mode shares five attempts per rolling minute and 30 per rolling 24 hours across all learners, routes and instances. Production and shared previews using the same IBM budget must use the same durable, non-evicting Redis primary. Configure its HTTPS REST endpoint and read/write token in `RATE_REDIS_REST_URL` and `RATE_REDIS_REST_TOKEN`. An admitted provider request uses one slot even if IBM returns an error. When the shared store cannot confirm a reservation, the service returns HTTP 503. An exhausted window returns HTTP 429 with the wait time. Setting either limit to zero disables live operations.

Opening the tutor, typing, editing and saving are local. Each uncached follow-up uses one model request, up to three per conversation. Finishing uses one more request to draft the note. On the direct writing path, generating a summary is optional. Opening a related concept, preparing a question suggestion, checking a source or viewing a lesson brief may each use one additional call when the input has no reusable result. An unchanged successful result can be reused for the same learner. The journal keeps manual saving available when a provider is unavailable or the trial budget has run out.

## Reproduce the wireframes

Copy `.env.example` to `.env.local` on a fresh checkout. Set `NEXT_PUBLIC_REFERENCE_CLOCK=true` and restart the development server to reproduce Nov 18, 2026 at noon in Chicago. Leave it blank for everyday use. For a production build the clock is set at build time.

## Checks

```powershell
npm test
npm run typecheck
npm run build
```

For the optional browser check, run a local server with the reference clock and fixture mode. In a second terminal run `node tests/browser-smoke.cjs http://127.0.0.1:3000`. The script opens an isolated Chromium profile. Set `CHROME_PATH` to a local Chrome executable if automatic discovery needs help.

The browser smoke test covers the full **Chat with your AI tutor** flow: greeting, open/cancel preserving draft, early Finish with unsent composer text, all three follow-up rounds with the final learner answer included, reflect failure recovery, and draft persistence across a simulated refresh.

To check the underlying PCM audio library independently (not the removed voice UI), run `node tests/browser-recording.cjs`. It starts its own loopback test server and isolated Chromium profile. To check manual saving at the limit, start a local live server with the reference clock and `RATE_LOCAL_PER_MINUTE=0`, then run `node tests/browser-smoke.cjs http://127.0.0.1:3000 --quota`.

## Bob execution records

The tag `bob-phase1` identifies Bob’s original delivery. The tag `phase1-repaired` identifies the repaired handoff. Run `git log --oneline --decorate` to see both, or `git diff --stat bob-phase1 phase1-repaired` to compare them.

After a Bob session, run the command below locally. It records the Git revision, changed paths, and the exit results of tests, typecheck and build in `docs/bob-runs/`. It works with the Bob editor closed. Use one verification run per handoff. Export any private conversation separately to the ignored `bob-raw/` directory if you want a verbatim copy.

```powershell
npm run --silent bob:record -- "Phase 2 IBM integration" --since phase1-repaired --quiet
```
