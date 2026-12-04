# Phase 4A mobile visual pilot

**Owner decision, November 19, 2026.** The owner approved the two mobile screens as the visual reference for the rest of RallyNote after reviewing the navigation arrows and checking the minimum text size.

## Implementation history

| Stage | Work observed |
| --- | --- |
| IBM Bob handoff | The working tree contained a Phase 4A draft in `src/app/globals.css` with court green, white, heading sizes, pill buttons and square cards. Its selectors applied across the app. The two requested screenshot files were still outstanding when Codex took over. [Phase 4A brief](../prompts/RallyNote-Phase4A-Mobile-Visual-Design-Pilot-Bob-Prompt.md) |
| Codex completion | Codex scoped the draft to the capture and detail screens, added the shared italic wordmark and SVG icons, grouped the recording limit with its control, and made manual save and related concepts the primary actions. The November 6 seed has an empty reminder field, displayed as “No reminders saved.” |
| Owner review | At the owner's request, Codex removed the decorative arrows next to “Find related concepts” and “Back to Lesson Notes,” centered the primary action label, and refreshed the detail screenshot. |

## Verified pilot

Both screenshots came from a fresh Chrome session at 390 × 844 CSS pixels in an isolated fixture build using the reference clock. The palette was `#145A3A` and `#FFFFFF`. Windows rendered Segoe UI with native bold italic for the wordmark. Page, section and card headings measured 32, 24 and 20px. Body text measured 16px with 24px line height. Buttons used 16px text and a 50px radius. Cards used a 0px radius.

At handoff closeout, Codex ran the project recorder against the local Git checkout. The 110 tests, typecheck and production build passed in the isolated copy of the approved pilot. The path list reflects the working tree at verification time, including earlier phases and the beginning of the wider rollout. [Recorder output](2026-11-20T011540.197Z-phase-4a-visual-pilot-verification-by-codex-3db1a04b-d211-4947-824f-6a1416b0e106.md)

Visible text measured at least 15px on both screens, including the expanded calendar, recording limit, dates and bottom navigation. Both pages reflowed at 200% root text size. Browser checks covered manual save, edits surviving reload, related-concept navigation and both return links. The fixture preview made zero IBM calls.

- [Add lesson note](https://github.com/HuiYingChung/rally-note/blob/1761fe4fea77053a0baa5a019db4fa6344e206ab/docs/visual/phase-4a/add-lesson-note.png)
- [Lesson note detail after owner review](https://github.com/HuiYingChung/rally-note/blob/1761fe4fea77053a0baa5a019db4fa6344e206ab/docs/visual/phase-4a/lesson-note-detail.png)

Codex prepared this retrospective from the local handoff, the running app and the owner's review. Bob's individual edit history and session duration are unavailable.

## Rollout after owner approval

Codex applied the approved design to the calendar, lesson planning and records, notes, teaching cards, coach questions and recovery screens. The two original pilot screens matched their approved screenshots pixel for pixel. At 390 × 844, Chrome checks covered 31 screen states at default and 200% root text size. The smallest visible text at default measured 15px. Long lesson labels wrapped in the native select controls. The final fixture checkout passed 110 tests, TypeScript checking and the production build.
