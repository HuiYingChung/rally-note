# RallyNote — retire voice transcription

IBM Bob, retire in-app voice recording and speech-to-text. On `main`, the learner can write a note or choose **Chat with your AI tutor**. Only the School demo may illustrate a transcript, using preset text. Previously saved learner text must survive on both branches.

Prepare two independent changes in separate worktrees, one based on the current `main` and one based on `demo-school-project`. The reviewed tips were `9ece436` and `635490c` respectively. Verify the starting commits. Keep the school phone frame and demo code on the school branch.

Clean up voice-related dead code in this round on both branches. Start at the old recording UI and the transcription route, then trace their dependencies. Remove code already unused and anything that loses its last use when those entry points are removed, including audio-only helpers, fixtures, assets and tests. Check remaining uses in text AI, saved notes and the school text demo before deleting shared code. Leave unrelated repository cleanup for a separate review.

## Main

- Remove `POST /api/voice/transcribe` entirely, including its fixture response. Remove the unused `CaptureRecording` component, microphone access, recording controls, audio upload, `public/pcm-recorder.js`, and the browser recorder and audio-format helpers used exclusively by this feature.
- Remove the IBM Speech to Text adapter, audio-only limits, audio fingerprint and transcription cache branch, and the `IBM_STT_APIKEY`, `IBM_STT_URL` and `IBM_STT_MODEL` entries in `.env.example`. Keep the IAM, cache and quota behavior used by watsonx text features. Preserve coverage of shared quota and learner isolation using supported text operations.
- Retire the standalone recorder demo in `tests/browser-recording.cjs`, its README command, and obsolete audio fixtures and tests. Remove recording-only styles and wording such as “record your voice.” Rename `.pilot-voice` at both the stylesheet and its call site because it now lays out the tutor button. Preserve historical prompts and Bob verification records.

## School demo

- Adapt the existing standalone demonstration to put a clearly identified, preset transcript into the editable note field in a disposable demo journal. Reuse the text editor and keep the existing classroom layout. The demo must work offline with zero microphone access, audio generation, audio uploads or transcription requests.
- Remove the real recorder, transcription route and provider integration here too. In `next.config.ts`, remove the voice route from the list shared by both forwarding modes. Preserve the three text-note routes in `SCHOOL_LIVE_NOTES` mode and all seven remaining routes in `SCHOOL_LIVE_AI` mode. Keep the default offline behavior.
- Update `tests/school-live-routing.test.cjs`, the school README and `SCHOOL-DEMO-ONLY--DO-NOT-MERGE.md` so the tested routes, route counts and demonstration instructions match the implementation.

## Acceptance

1. On **both branches**, use disposable fixture data to open and edit an old note whose only text is in `acceptedTranscript`. Restore an old draft containing both typed text and an accepted transcript, save it, reload it, and verify each passage appears exactly once. Keep the compatibility code needed to pass these checks.
2. On **main**, run `node tests/browser-smoke.cjs <loopback-origin>` against the fixture production build. Verify direct writing and saving, the text tutor, editable chat drafts, and note summaries. Check that the capture page offers no voice demo or recording controls, requests no microphone access, and sends no transcription request. A direct `POST /api/voice/transcribe` must return HTTP 404.
3. On **School demo**, exercise the preset-text demonstration offline in a browser. Confirm the learner can edit and save the example with zero audio activity. Check both forwarding configurations with fixtures or a mock loopback upstream. Assert that speech is never forwarded and the remaining text routes still use their configured destinations.

## Verification and handoff

Follow `AGENTS.md` separately for each branch and every correction round. Never read, copy or indirectly load `.env.local`. Run checks in a private-settings-free Git copy with the same HEAD and the round's staged, unstaged and untracked project changes. Use fixtures or mocks and make zero live IBM requests.

Run `npm run --silent bob:record -- "<branch and voice retirement round>" --quiet` in each verification copy. Append the separate browser commands, observed results and any limits to the generated Markdown. Copy the file printed after `Saved` into the corresponding worktree's `docs/bob-runs/`, verify its path, and keep failed records. Report any missing record explicitly.

Hand off each branch's starting commit, changed paths, actual results and verification-record path. The owner handles revocation of the dedicated Speech to Text credential behind `IBM_STT_APIKEY`. Keep `WATSONX_APIKEY` available for text AI. Leave commits, pushes, merges and deployment to the owner.
