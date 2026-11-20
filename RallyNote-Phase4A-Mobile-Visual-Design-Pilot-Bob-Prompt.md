# RallyNote Phase 4A — Visual design pilot for IBM Bob

Implement one visual direction in the existing app for the owner to review. Style two mobile screens: **Add lesson note** and **Lesson note detail**. Work from the current local project, including the uncommitted Phase 2 and Phase 3 changes. Keep UI copy in English.

## Visual specification

- **Palette and wordmark.** Use solid badminton-court dark green `#145A3A` and white `#FFFFFF` for this first pass. Use a white page background. Set the wordmark exactly as *RallyNote*, in bold italic sans-serif and solid dark green on white. Show it at least once across the two screens. Use flat colors throughout. Gradients and emoji are prohibited. Simple SVG icons are fine.
- **Type.** Use one sans-serif family for the wordmark, headings, body and controls. Prefer Inter with a true italic if available locally. Otherwise use the existing system sans-serif stack with its native bold italic. Keep fonts local and name the family used in your handoff.
- **Mobile type scale.** Page title 32px, section heading 24px, card heading 20px. Use semibold for headings, 16px regular with 24px line height for body text, and 16px for buttons and inputs. The minimum for *all* visible text is 15px, including navigation, dates, source labels, placeholder text and status messages. Allow wrapping and browser text zoom.
- **Buttons.** Use a 50px border radius. Primary actions use a solid green fill and white text. Secondary buttons may use a green outline on white. Preserve visible keyboard focus and distinguish disabled or recording states with text or an icon as well as color.
- **Cards.** Every card has square corners (0px). White cards on a white background must have **no surrounding border and no divider lines inside or between cards**. Group content using headings and spacing. A subtle drop shadow is optional. The card rule applies to cards; form fields and buttons may retain visible boundaries.

## Two screens to deliver

1. **Add lesson note.** Open `/lessons/lesson-nov17a-2026` and select **Add lesson note**. Show the capture step with a short, fictional practice note entered. Make the text field, recording option, one-minute limit and manual save action easy to find.
2. **Lesson note detail.** Open the seeded note at `/notes/note-nov06-doubles`. Make the learner’s writing easy to read and the coach reminders and related-concept action easy to distinguish. Use the existing content and actions.

Scope style changes to these screens and their visible navigation. Reuse the existing CSS or variables where practical. Preserve routes, data, API behavior and the current English labels. Leave deployment and the wider redesign for the owner’s next decision.

## Verification and handoff

Follow `AGENTS.md`. Never read, copy or modify `.env.local` or obtain its values indirectly. Run the preview in a clean local copy that excludes private settings, with fixture mode, the reference clock and a fresh browser profile. Use seeded or fictional data and make zero real IBM calls.

Capture **exactly two PNG screenshots** from the running app at the same 390px mobile viewport width, one per screen. Save them as `docs/visual/phase-4a/add-lesson-note.png` and `docs/visual/phase-4a/lesson-note-detail.png`. Check that text wraps without horizontal scrolling and verify the computed text sizes and corner radii. Return the two paths and a short note with the actual colors, font family and sizes used. Stop there for owner review. Do not commit, push or deploy.
