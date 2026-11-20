# RallyNote

The `demo-school-project` branch is reserved for classroom recordings. IBM competition development continues on `main`. [School recording setup and branch instructions](SCHOOL-DEMO-ONLY--DO-NOT-MERGE.md)

## Try the journal

Use Node.js 22.13 or later and npm. From the directory containing `package.json`, run:

```powershell
npm ci
npm run dev
```

Open [the local calendar](http://localhost:3000/calendar) and choose a completed lesson. The note field is ready for typing. **Chat with your AI tutor** opens an optional text conversation. The tutor greets the learner, asks up to three follow-up questions and turns the answers into a draft. The learner can edit the result before saving. Writing and saving directly make zero AI calls. Existing notes with voice transcripts remain readable.

The phone frame displays browser-local time. The calendar uses the current date and the Chicago time zone for lessons. Journal data stays in IndexedDB for the current browser and origin. Reopen the same hostname and port to revisit a recording.

## School recording preview

The recording preview normally runs at [127.0.0.1:3490](http://127.0.0.1:3490/calendar). Its default fixture mode works offline and returns input-sensitive tutor replies. For a live demonstration, build the school app with `APP_AI_MODE=fixture` and `SCHOOL_LIVE_AI=1`. It forwards all supported AI routes to a separately running loopback service. Set `SCHOOL_LIVE_PORT` to the numeric upstream port, for example `3211`. The default is `3000`.

For a notes-only demonstration, use `SCHOOL_LIVE_NOTES=1` with `SCHOOL_LIVE_AI=0`. Only transcription, note summaries, tutor follow-ups and chat drafts are forwarded. The other features use fixtures. See the [PowerShell recording instructions](SCHOOL-DEMO-ONLY--DO-NOT-MERGE.md).

## Live service budgets

The local live launcher uses 20 attempts per rolling minute and 120 per rolling 24 hours. Its counter survives restarts in `.data/ibm-quota.sqlite`. Public live mode shares five attempts per rolling minute and 30 per rolling 24 hours across learners, routes and instances. Shared deployments use the same durable Redis primary through `RATE_REDIS_REST_URL` and `RATE_REDIS_REST_TOKEN`.

Each uncached tutor follow-up uses one model request. Finishing the conversation uses one more to draft the note. An admitted provider request uses one slot even if IBM returns an error. Exhausted budgets return HTTP 429 and a wait time. If the quota store cannot confirm a reservation, the service returns HTTP 503. Setting either limit to zero turns live operations off. Learners can still save a manual note.

## Checks

```powershell
npm test
npm run typecheck
npm run build
```

To check the browser flow, start the school preview in offline fixture mode, then run the following in a second terminal. Change the port to match the preview. The script opens an isolated Chromium profile and exercises the tutor greeting, three follow-ups, the final answer, draft recovery and saving. Set `CHROME_PATH` if Chromium is installed at a custom location.

```powershell
node tests/browser-smoke.cjs http://127.0.0.1:3490
```

The separate `node tests/browser-recording.cjs` check exercises the legacy PCM capture library with a generated tone and mock transcription.

## Bob execution records

The tags `bob-phase1` and `phase1-repaired` identify the original delivery and repaired handoff. Follow the verification-copy instructions in [AGENTS.md](AGENTS.md) after every Bob round. The recorder writes the test, typecheck and build results to `docs/bob-runs/`. Append the browser results to the same record before handing off.
