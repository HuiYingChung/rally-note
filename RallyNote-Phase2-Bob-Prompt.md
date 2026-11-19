# RallyNote · Phase 2 · local IBM integration

Work in the repaired RallyNote project. Use the existing pages, IndexedDB flows and regression tests. Deliver live IBM integrations on the six existing same-origin POST routes. Keep changes focused on API adapters, their callers where necessary, configuration and tests. Visual design and deployment are outside this task.

## Implement

- Keep `APP_AI_MODE=fixture` deterministic for development and tests. In `live`, use server-only IBM clients. Read project settings from `.env.example`. Use a chat-capable watsonx model available to the configured project and region, and the owner's Watson Speech to Text instance and supported model. Verify authentication, API versions and audio formats in current IBM documentation.
- **Notes and voice.** Summarize only the accepted note or transcript into the existing two string arrays. Return an empty coach-reminder list when none was recorded. Transcribe the actual audio bytes and MIME/codec sent by the recorder; support the existing multipart `audio` field. Distinguish silence from failure. Preserve the manual save path, the previous edited transcript on a failed re-record, and the learner's explicit Save action.
- **Concepts, source checks, suggestions and briefs.** Reuse the reviewed material in `src/lib/knowledge.ts`. Build citations from server-owned metadata and accept only retrieved evidence IDs. Distinguish insufficient evidence from service failure. Keep short-serve history available with an empty concept match. Generate a suggestion only from the supplied context. Briefs may cite only IDs of notes supplied for that request. Keep questions and lesson assignment in IndexedDB.
- Preserve the current success/error contracts. Validate model output and handle missing configuration, invalid input, timeouts and rate limits. A failed live request must return a visible, recoverable error. Keep credentials, audio bytes and private notes out of logs.

## Verify and finish

Add tests with injected provider responses for valid output, malformed output, invalid citations and provider failures. Locally, try a **new spoken sentence**, edit the transcript, and save a summary from a **new typed note**. Check that a general doubles defensive-formation question cites the reviewed UGA source, and that “After I lift cross-court, who covers the middle?” gives no matching answer. Verify manual saving with the provider unavailable. If credentials are unavailable, complete implementation and mocked tests, then list only the missing environment variable names and live checks still pending.

Run the local recorder once from the project root. It runs the regression tests, typecheck and production build and writes the execution record automatically.

```powershell
npm run --silent bob:record -- "Phase 2 IBM integration" --since phase1-repaired --quiet
```

Reply briefly with the live checks that passed and any blocker. The recorder handles the work log. Leave Git commits and deployment to the owner.

[watsonx.ai API](https://cloud.ibm.com/docs/apis/watsonx-ai) · [Watson Speech to Text API](https://cloud.ibm.com/docs/apis/speech-to-text) · [Supported audio formats](https://cloud.ibm.com/docs/speech-to-text?topic=speech-to-text-audio-formats)
