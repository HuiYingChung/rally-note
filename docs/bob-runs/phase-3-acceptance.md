# RallyNote Phase 3 local acceptance

**November 19, 2026 · Primary implementation by IBM Bob.** Bob delivered the 62-card English knowledge base, note-to-card retrieval, the three Next.js error components, and the initial 103-test suite. Codex independently reviewed the delivery, corrected source and retrieval issues, completed the catalog migration and verified error recovery. Bob’s original run record is preserved. [Original IBM Bob run](2026-11-19T225609.736Z-phase-3-badminton-knowledge-and-error-pages-bd8481fb-86f2-4d03-aa45-3af9ec4f352d.md)

## Teaching cards

| Primary category | Cards |
| --- | ---: |
| Doubles positioning and partner coordination | 12 |
| Forecourt and net shots | 10 |
| Midcourt and rear-court shots | 10 |
| Footwork and recovery | 8 |
| Serve and return | 8 |
| Grip and racket control | 6 |
| Singles tactics and placement | 4 |
| Repeatable practice drills | 4 |
| **Total** | **62** |

Each card has a stable ID, an English learner question, an applicable situation, a reviewed passage, an attributed source and section, a license link, an adaptation note, a review date and a content version. Sources used in the published passages comprise 19 UGA PEDB cards, 16 Oak cards, one KNSU card, 19 Wikipedia cards, five Wikibooks cards and two cards based on open research articles. The BWF Lesson 21 link is further reading. The four original RallyNote drill variations distinguish the practice activity from the skill its source supports.

The source audit corrected the defenders’ position after their own clear and the doubles server’s partner position. Some cards answer a narrower question than Bob’s draft. The rear-court drive card identifies contact location and flat flight. The cited study does not establish when a drive is the best tactical choice.

| Local fixture or mock check | Observed result |
| --- | --- |
| Two English questions per card | 124/124 returned the expected ID, exact passage, source URL, section and version. |
| Catalog’s own learner questions | 62/62 returned the intended passage and citation. |
| Simulated lesson notes, expected card in first three | 20/20 original and 20/20 independently written notes placed the card first. |
| Insufficient evidence | 12/12 original questions and 12/12 additional independent questions produced no citation. Negative cases included personalized advice and unrelated secondary claims. |
| Closely related shots | Distinguished forecourt net shot from rear-court drop, forecourt lift from overhead clear, and net kill from rear-court smash. Front-row position alone did not imply an interception. |

The original 103 tests passed independently before acceptance fixes. The original two-question test checked the top three search results and tolerated ten misses. On Bob’s delivery, 119/124 questions found the intended card among the first three and 8/124 returned its citation through source checking. During the passage review, 48 of those 124 questions were reworded. Replaying the original wording on the final implementation returned 91 intended citations, 33 abstentions and zero citations to a different card. Free-form questions may still require rephrasing or a coach.

## Browser behavior and IBM usage

- In production Chrome, a seeded note opened the corresponding UGA section. The two-card scenario allowed navigation in both directions. Opening, flipping and refreshing sent zero knowledge API requests. The split-step and backhand-lift cards displayed the correct Oak and Wikipedia sources with their respective license links.
- A single explicit supported check sent one request. Counting mocks in simulated live mode confirmed one inference for concurrent identical checks, zero additional inferences on a cache hit and a fresh check after the card version changed. An unsupported question used zero inference and zero IAM token requests. The model could not substitute a title or source URL.
- A simulated 503 preserved the editable question and allowed an explicit retry. The missing-note and unsupported-question flows stayed usable. With local quota exhausted, a 429 preserved the draft, allowed manual editing and saving, and the revised text survived reopening without a second API call.
- An unknown route returned HTTP 404. Keyboard activation on “Back to my notes” reached /notes. All eight combinations of segment or root error, client or server failure, and “Try again” or “Go to home” recovered as expected. Faults were injected only in disposable acceptance copies.
- Existing-journal upgrades preserved notes and custom cards and restored the sourced short-serve card. Chrome exercised editing separate lesson notes, saving and undoing a coach question, and keeping the original event when deleting a cancellation archive. A 60-second browser recording uploaded once and invoked the transcription mock once. A failed re-record preserved the edited transcript.

## Local verification

- npm test passed 110/110 with no skips. npm run typecheck and npm run build passed. Chrome covered the core workflows, error recovery and the recording cutoff.
- Verification used explicitly configured, isolated copies and fresh Chrome profiles. App calls to real IBM watsonx.ai and real IBM Speech to Text were both zero. Public quota behavior was exercised with mock storage. The local private settings file was excluded.
- Verified main at b91b07e (phase1-repaired), preceded by 0bcc16f (bob-phase1). The working tree contains uncommitted Phase 2 and Phase 3 work. This acceptance created no commit, tag, push or deployment.
