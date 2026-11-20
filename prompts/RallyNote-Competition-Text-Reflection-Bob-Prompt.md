# RallyNote competition build — written notes and guided reflection

IBM Bob, implement the competition note flow on `competition/text-reflection`, branched from `main` at `f61c388`. Work in this branch and follow `AGENTS.md`. Use English for the interface, model instructions and AI output. The deliverable is a working flow from a completed badminton lesson to a saved, editable lesson note.

## Replace the Record voice button

Keep the current **Add lesson note** layout. The existing lesson notes text area is visible and editable as soon as the page opens. Learners can type, paste or use their phone keyboard's dictation, then use the existing local save action with zero AI calls. Keep the lesson picker, return navigation and optional summary action in place.

Replace **Record voice** in its current position with one button labeled exactly **Chat with your AI tutor**. Replace the old recording-limit hint with “Answer up to three follow-up questions, then turn your chat into a note you can edit.” Only this button opens the optional text conversation. If the learner has already started writing, preserve their text and let them choose to send it as their opening share. Opening or cancelling chat makes zero AI calls and preserves the original draft.

Use native text fields for both paths. Retire the in-app recorder, microphone permissions, recording timer, transcript review and re-record controls from the competition capture flow. Remove voice-specific hints and errors from that flow. Existing notes and drafts may contain accepted voice transcripts. Keep old notes readable and editable, and recover an old draft's typed and transcribed text once each in the written flow. Scope this work to the competition branch.

## How the conversation works

The tutor speaks first in every new chat. Open directly to the conversation with the message field ready to type in. Show a brief three-dot typing animation in a tutor bubble, then replace it with the local greeting: “Hi! What’s one moment from this lesson you’d like to talk through?” The greeting is the first message even if the learner sends immediately. When resuming a draft, restore its history without replaying the introduction.

After the learner sends a message, display it immediately and show the tutor’s typing bubble while the reply is pending. Replace the bubble as soon as the reply arrives. Clear it on error, retry cancellation, Finish or exit. Keep the composer editable and preserve unsent text. Give the status one accessible label, “AI tutor is typing”, and hide the decorative dots from screen readers. With reduced motion enabled, show the greeting immediately and use a static status for pending replies.

Aim for two or three exchanges. After the first nonblank learner share, **Finish & create note** is always an option. Count a round when a successful AI follow-up is shown. The opening invitation, errors, retries and note generation do not count. Allow at most three AI follow-ups. After the third, accept the learner's final answer and proceed to review without requesting a fourth question. Include any nonblank answer still in the composer when the learner chooses Finish.

Each conversational reply may open with a brief observation or explanation and must **end with exactly one open-ended, reflective question**. Use a specific detail from the learner's latest share and the preceding exchange. Invite the learner to recall what they noticed, examine a choice, or consider what to try next. Respect uncertainty and corrections. Avoid supplying the expected answer, diagnosing a movement the AI never saw, or inventing a coach's advice. This tutor asks the learner a question. The existing coach-question feature prepares something the learner wants to ask their human coach.

**Example of the intended exchange**

> **Learner:** We both went for the shot down the middle. I thought it was mine because it was on my forehand.
>
> **RallyNote:** You used your forehand as the cue to take the shot. If you could replay that moment, what else might help you decide whose shot it is?
>
> **Learner:** I would listen for my partner. I want to ask my coach how we can call the middle shots earlier.

If the learner finishes here, the editable note should capture the shared shot, the forehand cue and the learner's own question for their coach. **Coach reminders** stays empty. The example illustrates behavior. Generate a different, relevant follow-up for a learner describing a serve or footwork.

## Finish, review and save

On Finish, turn the learner's contributions into a short, coherent English lesson note. Preserve concrete observations, uncertainty and intentions. Use speaker roles to interpret answers. A tutor's hypothesis or unanswered question is never evidence of what happened. Only include a coach reminder when the learner explicitly attributes it to their coach. A learner's intended question can appear in the note; creating a separate coach-question record remains the learner's choice.

Return the generated draft to the existing lesson notes text area for review and editing. Preserve anything the learner had already written and include each contribution only once. Use the existing save action to write one regular note for the selected lesson with the approved body. The same wording must appear on the note detail, in its list preview and when reopened to edit. Avoid storing a copy of the whole chat as the finished note. Preserve manual notes, archived notes and existing downstream actions.

## Implementation and recovery

- Start with `src/app/notes/new/page.tsx`, `src/components/useNoteCaptureDraft.ts`, `src/lib/noteCapture.ts` and `src/lib/captureStorage.ts`. Reuse the draft persistence, discard/back behavior, lesson eligibility check and single-note save transaction. Switching paths or refreshing must preserve work or offer an explicit discard choice.
- Use the existing server-side `watsonxChat` adapter in `src/lib/watsonx.ts`. Keep the current extractive summary contract for written notes. Give reflection follow-ups and final note drafting their own instructions and validated output. Bound message lengths, roles and turn count on the server. Keep AI input limits separate from local manual saving. Reuse the existing learner-scoped caching and live quota controls with keys that distinguish operation and conversation history. Make one model request per uncached follow-up and at most one for final drafting. Keep existing public quota settings.
- Implement input-sensitive fixture responses for both operations. A timeout, bad response or exhausted quota must preserve the learner's text. Offer retry or an editable manual note made from their contributions. Prevent double sends, duplicate rounds, duplicate saves and late responses replacing edits or reopening a finished chat.

## Verify and hand off

1. Open Add lesson note from a seeded lesson and from Notes. Type directly into the visible field without clicking a mode selector. Exercise direct save with AI unavailable. Reopen the note and verify its text, lesson and return destination. Check that **Chat with your AI tutor** occupies the former recorder position, opening and cancelling it preserves an existing draft, and neither path requests microphone access or calls the transcription endpoint.
2. In fixture mode, test the doubles example and a different topic. Verify the latest learner detail changes the follow-up. Exercise early Finish and all three follow-ups, including the final learner answer. Check the editable result, attribution, user edits and one saved note. Also test retry/manual recovery, refresh or back with a dirty draft, and a saved note and draft from the previous flow.
   In the browser, open a fresh chat without sending a message and check that the typing bubble gives way to the tutor’s greeting. Resume the same chat and verify that the greeting appears only once. Hold a fixture reply pending, verify the typing status while composing another message, then resolve or fail it and check that the status clears and typed text survives. Repeat the opening and pending states with reduced motion.
3. Update the capture assertions in `tests/browser-smoke.cjs` and the README. Retire or adapt the browser-only recorder check in `tests/browser-recording.cjs` that drives the removed controls. Keep coverage for supported legacy data and services. Check keyboard operation and the mobile layout at 390px. Use a clean Git verification copy of the current implementation with fixture/mock configuration and a fresh browser profile. Never read or copy `.env.local`, obtain its values indirectly or ask the owner for its contents. Make zero live IBM calls during automated checks.
4. For the initial handoff and **every correction round**, follow the per-round recording instructions in `AGENTS.md`. Run `npm run --silent bob:record -- "Competition text reflection - <round and scope>" --quiet`, replacing the placeholder with the actual round. It runs `npm test`, `npm run typecheck` and `npm run build`. Run the updated browser smoke check separately. Append its actual result to the generated file, retain failures, then copy that file to the project's `docs/bob-runs/` and confirm its path before handing off.

Report the changed paths, the exact `docs/bob-runs/*.md` file for this round, actual check results and any behavior still requiring a real device or live model. Stop after the implementation handoff. Leave commit, push and deployment to the owner.
