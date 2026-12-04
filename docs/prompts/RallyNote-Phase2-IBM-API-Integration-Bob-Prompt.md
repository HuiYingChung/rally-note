# RallyNote · Phase 2 · local IBM integration

Work in the repaired RallyNote project. Use the existing pages, IndexedDB flows and regression tests. Deliver live IBM integrations on the six existing same-origin POST routes. Keep changes focused on API adapters, their callers where necessary, configuration and tests. Visual design and deployment are outside this task.

## Implement

- Keep `APP_AI_MODE=fixture` deterministic for development and tests. In `live`, use server-only IBM clients. Read project settings from `.env.example`. Use a chat-capable watsonx model available to the configured project and region, and the owner's Watson Speech to Text instance and supported model. Verify authentication, API versions and audio formats in current IBM documentation.
- **Notes and voice.** Summarize only the accepted note or transcript into the existing two string arrays. Return an empty coach-reminder list when none was recorded. Transcribe the actual audio bytes and MIME/codec sent by the recorder; support the existing multipart `audio` field. Distinguish silence from failure. Preserve the manual save path, the previous edited transcript on a failed re-record, and the learner's explicit Save action.
- **One-minute voice notes.** Apply one shared 60-second limit to each new recording and re-recording in fixture, local live and public use. Replace the existing 180-second limit in `src/lib/captureLimits.ts`. Show the one-minute limit before recording and the elapsed time while recording. Allow an early stop. At 1:00, stop automatically and submit the finished clip once. A re-recording replaces the previous clip only after successful transcription. For both multipart and raw uploads, verify the actual duration from the audio bytes before reserving quota or contacting IBM. Accept valid audio up to and including 60 seconds. Reject longer audio or audio whose duration cannot be established, explain the error, and keep the draft editable. Never split a longer recording into multiple requests.
- **Concepts, source checks, suggestions and briefs.** Reuse the reviewed material in `src/lib/knowledge.ts`. Build citations from server-owned metadata and accept only retrieved evidence IDs. Distinguish insufficient evidence from service failure. Keep short-serve history available with an empty concept match. Generate a suggestion only from the supplied context. Briefs may cite only IDs of notes supplied for that request. Keep questions and lesson assignment in IndexedDB.
- Preserve the current success/error contracts. Validate model output and handle missing configuration, invalid input, timeouts and rate limits. A failed live request must return a visible, recoverable error. Keep credentials, audio bytes and private notes out of logs.

## IBM call limits

Enforce one server-side budget per environment for watsonx inference and Speech to Text combined. All six routes, users and tabs share it.

| Environment | Attempts per rolling 60 seconds | Attempts per rolling 24 hours |
| --- | ---: | ---: |
| Local fixture development and automated tests | 0 IBM calls | 0 IBM calls |
| Local live development | 20 | 120 |
| Public trial, including shared previews and production | 5 | 30 |

- Keep local and public usage in separate buckets. Document separate server-only settings and defaults in `.env.example`. Enable the higher limits only for an explicitly configured local development server bound to loopback. Use the public profile for hosted and unrecognized environments, even if local overrides are present. Request headers, URLs and browser settings cannot select the profile. A configured limit of zero disables live calls.
- For public trials, all live instances and publicly shared previews using the same IBM budget must reserve slots atomically in the same durable store. Counts survive restarts and redeployments. If the shared store is missing or cannot confirm a reservation, return HTTP 503 before calling IBM. Keep local verification self-contained. Test the public policy in Phase 2 and leave provisioning and deployment to the owner.

- Validate input, check for reusable results and do local lookups first. Immediately before sending a live operation, atomically reserve one slot in both windows. Count every dispatched attempt, including errors, timeouts and client cancellations. Fixture mode, rejected input, local answers and cache hits use zero slots. Keep counts across local server restarts. If the budget cannot be checked or either limit is reached, stop before contacting IBM. For a reached limit, return HTTP 429 with `Retry-After` for the next available slot. Preserve drafts and manual saving.
- Allow at most one inference or transcription attempt per feature action. Submit a completed recording once. Generating its summary is a separate action. Opening the app, typing, editing a transcript and saving a note make zero IBM calls. Disable automatic retries in the client, server and SDK, including retries to repair malformed output. After a failed attempt, retry only on an explicit user request, subject to the same budget. Reuse valid IAM tokens and coalesce token refreshes separately from the inference/STT budget.
- Reuse successful results for the same operation and unchanged input when the learner revisits or refreshes a page. Include relevant context in the cache key so changed notes, questions or model settings get fresh results. Keep private results scoped to the learner. Coalesce identical in-flight requests so double-clicks or concurrent requests for the same input produce one IBM attempt.

## Verify and finish

Add tests with injected provider responses for valid output, malformed output, invalid citations and provider failures. Locally, try a **new spoken sentence**, edit the transcript, and save a summary from a **new typed note**. Check that a general doubles defensive-formation question cites the reviewed UGA source, and that “After I lift cross-court, who covers the middle?” gives no matching answer. Verify manual saving with the provider unavailable. If credentials are unavailable, complete implementation and mocked tests, then list only the missing environment variable names and live checks still pending.

Test the recorder with a controlled clock: an early stop produces one submission, and reaching 1:00 automatically produces one submission even when the user presses Stop at the same instant. Use valid audio fixtures just below, exactly at and just above 60 seconds. For both raw and multipart requests, verify that overlong or unreadable audio consumes zero quota and triggers zero IBM calls regardless of the duration claimed by the client. Include a clip produced by the browser recorder that reaches the automatic cutoff and transcribes successfully with the mock provider.

Test both profiles with a fake clock and a counting mock provider. With distinct uncached inputs across routes, public attempts 6 in 60 seconds and 31 in 24 hours are blocked with HTTP 429 and zero additional provider calls. Spread daily test traffic across minutes so the daily limit is tested independently. Local live allows those same attempts and blocks attempts 21 and 121 at its respective boundaries. Verify that local testing leaves the public allowance intact, fixture tests make zero IBM calls, and a shared preview with local overrides still enforces the public limits.

Simulate two public server instances competing for the last shared slot, a restart, and an unavailable shared store. Assert actual provider call counts. Also verify that expired slots reopen, failures count once without automatic retries, repeated page visits and double-clicks reuse results, and a voice note needs one transcription plus one requested summary. Manual saving must still work at the limit with zero IBM calls.

Run the local recorder once from the project root. It runs the regression tests, typecheck and production build and writes the execution record automatically.

```powershell
npm run --silent bob:record -- "Phase 2 IBM integration" --since phase1-repaired --quiet
```

Reply briefly with the live checks that passed and any blocker. The recorder handles the work log. Leave Git commits and deployment to the owner.

[watsonx.ai API](https://cloud.ibm.com/docs/apis/watsonx-ai) · [Watson Speech to Text API](https://cloud.ibm.com/docs/apis/speech-to-text) · [Supported audio formats](https://cloud.ibm.com/docs/speech-to-text?topic=speech-to-text-audio-formats)
