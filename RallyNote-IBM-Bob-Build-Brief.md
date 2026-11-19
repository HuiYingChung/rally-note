# RallyNote — Version 3 build brief for IBM Bob

**Deliverable:** a working, mobile-first badminton lesson journal with an English interface. Build it in the user's repository. The first milestone is a locally runnable website that follows the wireframes. The second connects and tests the real APIs locally. The owner will handle deployment separately with ChatGPT.

**給 Bob 的啟動指令**  
請先閱讀整份文件，查看目前的 repository，再開始寫網站。照 Version 3 的頁面結構、英文文案和操作流程實作。第一階段先讓核心流程能用，視覺設計留到之後。第二階段接上真實 API，在本機跑通並說明驗證結果。請交付能執行的程式碼。

[Open the Version 3 design canvas](https://www.figma.com/design/rVE4RFUQfcHEc063YnrPlr/Badminton-App?node-id=65-406) · [Open the Calendar prototype](https://www.figma.com/proto/rVE4RFUQfcHEc063YnrPlr/Badminton-App?page-id=65%3A406&node-id=65-410&starting-point-node-id=65%3A410). The file may require Figma access. The contracts, labels, fixtures and tests below also work as a standalone handoff.

## 1. Build order and boundaries

1. **Build the website first.** Reuse the repository's established stack if compatible. For an empty repo, use Next.js App Router, React, TypeScript, and plain HTML form controls. Implement navigation, real editable fields, calendar, lessons, notes, questions, persistence, and error states. Use injectable service adapters and deterministic fixtures for development/tests so that work can proceed before IBM credentials are available. Keep test controls outside the user interface.
2. **Connect the APIs second.** Replace development adapters on the normal user paths with live IBM services. Verify a spoken recording, editable transcript, grounded summary, a supported reference result, an unsupported question, and service failure recovery. Running against fixtures establishes milestone 1 only. If credentials are missing, finish everything that can be tested, identify the exact missing configuration, and leave the live check marked pending.
3. **Hand back local source and results.** Supply runnable npm scripts, a lockfile, a placeholder-only `.env.example`, short local setup instructions and the test results. Keep both milestones in the same application. Stop at local handoff.

Use the wireframes for **information hierarchy, wording, placement of actions, and navigation**. Native controls, readable default type, basic spacing and visible focus are enough. Keep the four bottom tabs and distinguish selected, disabled, error and expanded states. Branding, decorative graphics, animation, and pixel-perfect CSS are deferred. Use ordinary web scrolling for long content. The phone status bar, simulated keyboard, Figma annotations and frame numbers belong to the design canvas.

**Scope choices for this build.** One person uses one browser profile without logging in. Store the learner's records locally using IndexedDB transactions. Bundle the reviewed badminton knowledge separately and query it server-side. Next.js route handlers keep provider credentials on the server and suit future Vercel hosting. Shared accounts, remote backups, Supabase and hosted rate-limiting infrastructure can be decided later. The deliverable is the working app and real API integration.

## 2. Version 3 screen map

Frame numbers identify the source design. Rows that say *inline* or *state* share a screen with their parent. Map multiple entries for the same note ID to a single detail component with explicit return context.

| Figma frame | Screen / implementation | Required path or state |
|---|---|---|
| 01 · 65:410 | Calendar · `/calendar`; default route | Month grid, lesson marks, note dots, next lesson and three entry actions |
| 02 · 65:463 | Create New Lesson Plan · `/lessons/new` | Date, Time, Coach, Location, Notes (optional) → save or cancel |
| 03 · 65:481 | Lesson Records · `/records` | Two dropdown filters, lesson rows with View, cancellation history |
| 03A · 68:416 | Cancellation History · `/records/cancellations` | Cancellation event, associated cancelled note if it still exists, return link |
| 03B · 76:793 | Record filter options · *inline* | Date range and status choices update the same list |
| 04 · 65:495 | Lesson Record · `/lessons/[lessonId]` | Booking detail; actions depend on status and surviving notes |
| 05 · 65:517 | Reschedule Lesson · `/lessons/[lessonId]/reschedule` | Prefilled editable plan; Save changes / Cancel → lesson record |
| 06 · 65:534 | Record Cancellation · `/lessons/[lessonId]/cancel` | Reason (optional); Save cancellation / Keep lesson |
| 07 · 65:546 | Lesson Notes · `/notes` | Create note, **calendar** date picker, separate Learning topic dropdown, note list |
| 08 · 65:560 | Create Lesson Note · `/notes/new` | Pick a lesson by calendar, type or record, summarize or save |
| 08c · 68:709 | Discard this note? · *confirmation* | Keep editing restores the same draft and step; Discard note returns to the entry point |
| 09 · 65:578 | Record Voice Note · *capture step* | Request microphone, record, stop and transcribe, or cancel |
| 10 · 65:611 | Review / Edit Transcript · *capture step* | Edit real transcript, re-record, summarize or save |
| 11 · 65:623 | Review / Edit AI Summary · *capture step* | Inline Original notes disclosure, two editable summary fields, Save note |
| 12 · 65:639 | Lesson Note · `/notes/[noteId]` | Full note, linked question history, Edit / Coach questions / Find related concepts |
| 12A · 70:408 | Cancelled Lesson Note · same detail route by kind | Original cancelled lesson date/time, questions, personal notes and edit |
| 13 · 65:647 | Related Concept · `/notes/[noteId]/concept` or brief context | Evidence card with attribution and source links, or no-match state |
| 14 · 65:666 | Coach Question · contextual question form | Accepted question, source lesson, upcoming target, source check and save |
| 15 · 65:685 | Next Lesson Brief · `/lessons/[lessonId]/brief` | Practice focus, supporting notes, open questions for that booking |
| 16 · 65:704 | Learning Topic · `/topics/[topicId]` | Relevant note excerpts and direct links to each full note |
| 16A · 99:371 | Lesson Note from Learning Topic · same note detail | Visible **Back to Learning Topic** restores the originating topic |
| 17 · 65:724 | Source Check · contextual question-check result | Accepted question and evidence or no-match; back preserves the draft |
| 19 · 71:404 | Questions for My Coach · `/questions` | Plain list; Open / Resolved selector, Remove from list, inline Undo |
| 19A · 114:625 | Questions after removal · *state of /questions* | Remaining groups plus action feedback and Undo above navigation |
| 20 · 71:482 | Add a question · `/questions/new` | Personal question input, optional suggestion, Save question / Cancel |

Use **Calendar, Notes, Records, Questions** as the bottom labels on the screens that show tabs in V3. Capture and confirmation steps have explicit local exits. Deep pages name their actual parent, such as **Back to Calendar**, **Back to Lesson Records**, **Back to Lesson Notes**, **Back to Learning Topic**, or **Back to Coach Question**. Preserve selected date, filters, topic and draft on return. Give direct URLs a sensible fallback when there is no navigation history. Implement return context using internal route identifiers and known IDs.

## 3. Data and persistence contract

Use permanent IDs independent of dates, times, question text, array positions and sort order. Persist these concepts; the exact schema may fit the repository.

| Entity | Essential fields and relationships |
|---|---|
| Lesson | ID, local calendar date `YYYY-MM-DD`, local time `HH:mm`, timezone, coach, location, optional plan notes, status, timestamps. One lesson owns zero or many notes. |
| LessonNote | ID, lesson ID, kind (regular or cancelled), original learner text or accepted transcript, editable practice topics, editable coach reminders, topic IDs, created/updated timestamps. An archive note can contain questions with empty personal text. |
| CoachQuestion | ID, wording, Open/Resolved, list visibility, optional source **note** ID, optional target **lesson** ID, timestamps. The source is where it originated; the target is the lesson for which it was prepared. |
| NoteQuestionLink | Note ID + question ID; retain the wording and last displayed status for history. Link an originating note and, when applicable, a cancelled target's note. A personal question can have no source. |
| Cancellation | ID, lesson ID, cancellation timestamp, snapshot of the cancelled session date/time, optional reason, associated archive note ID if present. Survives deletion of the note. |
| Topic / TeachingCard | Stable topic ID. A teaching card has reviewed evidence text, aliases, source metadata, license, adaptation note, optional further-reading URL, and content version. Personal notes and published evidence occupy separate stores. |
| Working state | Draft ID, current step, chosen lesson, original text, accepted transcript, edited summary, entry/return context, current question draft; Undo stores the exact question ID and its previous state. |

- Seed once, version the store and migrate existing data on upgrade. Derive lists, counters and date marks from surviving records. Editing, resolving, moving, cancelling, hiding, deleting and Undo must survive reload where applicable. Keep in-progress draft content across pickers, back navigation and provider failures.
- A **status change** on Questions updates the canonical question and its linked notes. **Remove from list** only changes list visibility. Both Open and Resolved questions retain their full wording and current status on every associated note. Undo restores the same ID, original section and status. A later new question must never overwrite that history.
- **Delete note** is available only through the note's **Edit** state with confirmation. Remove only that note and its associations. Keep the lesson, sibling notes, cancellation event, and questions. A formerly linked standalone question stays in Questions if it was visible. A removed question stays removed. Recompute date markers, filters, source lists and brief evidence.
- Use transactions or equivalent atomic updates for cancellation with archive creation, saving a note with topics, status changes with projections, deletion and Undo. Disable repeated submits in flight; a retry of the same logical save cannot create a second item. Deliberately creating another note gets a fresh ID.
- Use local dates for grouping. Compare date **and time** for the next scheduled lesson. Keep a single injected clock/timezone for seeds and tests to avoid UTC day shifts. Courses on the same date, even those with similar content, remain independently addressable.

## 4. What each flow must do

### Calendar, scheduling and records

- Calendar is the home and a date index into records **and** notes. Prev/Next changes the month. A lesson mark signals a record; a dot signals at least one note. Provide an accessible text equivalent for each marked day. A single lesson opens its record; multiple lessons or a day with both appointments and notes opens Records scoped to that date, with access to its notes. A note-only date opens Notes scoped to the day. Empty dates must never display another day's records.
- Show the earliest upcoming scheduled lesson and its date/time. **View practice focus and questions** opens its brief. **Add notes to a past lesson** starts a note. **Schedule a lesson** opens the simple form. When there is no upcoming lesson, keep scheduling available and suppress links to a nonexistent brief.
- Create and reschedule directly in form fields. Use the clock to classify past, non-cancelled sessions as completed for the notes picker; keep future sessions scheduled. Date and time are selectable in the form; coach and location are editable; plan notes are optional. A new booking needs the required date, time, coach and location. A blank required value leaves the user on the form with a field-level error. Save plan returns to Calendar. Reschedule preserves the lesson ID, questions and notes; Save changes and Cancel return to the record. Cancelling form edits discards only uncommitted changes.
- **Records keeps the two stacked dropdowns from V3.** Date range defaults to **All dates**; the reference menu includes November, Nov 17, October and December. Use human-readable month/year or a selected exact date as data grows. Other calendar-selected dates can be the active filter without making every saved date a permanent option. Status defaults to **All lessons** with Scheduled, Completed and Cancelled. Apply their intersection and restore all via each dropdown's default. No additional reset control. Empty state: **No lessons match these filters.**
- **View** opens that exact appointment. For a completed lesson offer create/open as appropriate, let users pick between its notes, and retain **Add lesson note** when one already exists. A scheduled lesson offers **Reschedule** and **Record cancellation**. Provide access to the saved cancellation note when it exists.
- On **Save cancellation**, keep the record and date/time; choose **No specific reason** or **Scheduling conflict** in the optional reason dropdown. Preserve all questions prepared for that session and create a question-only **Cancelled Lesson Note** for it if necessary. Keep earlier originating notes intact. Reassignment to a future booking leaves the old session's question history intact. **Keep lesson** exits without changes. Cancellation History lists events even if their notes are later deleted.

### Capture, review and save a note

1. Notes has **Create note**, a **Date** calendar picker with **All lesson dates** and **Cancelled lessons**, and a separate **Learning topic** dropdown. A date narrows the list; selecting a topic opens its Learning Topic detail. A historical date may have several note rows. Use **No saved lesson notes.** when empty.
2. In Create Lesson Note, **Choose a lesson** opens a calendar for completed lessons. With two lessons on one day, let the user choose the time (and coach/location if needed). On a date with none, show the date and **No completed lessons.** Advice prompts above the empty input read **What did you practice?** and **What did your coach say?**. Do not insert example text into the learner's draft.
3. Keep **Record voice**, **Generate AI summary**, and **Save without AI summary** in that order. A valid save/summary needs a lesson and nonblank typed text or an accepted transcript. Show **Choose a lesson date and time.** and/or **Enter lesson notes or record your voice.** inline. Recording needs a lesson but does not require typed text. Never navigate to a separate validation screen.
4. Record with permission and actual elapsed time. **Stop and transcribe** opens the editable transcript when recognition succeeds. **Re-record** stages a replacement. Cancelling the first recording returns to capture; cancelling a re-record returns to the previous edited transcript unchanged. Handle permission denial, unsupported recording formats, silence, connection loss, retry, and switching back to typing. Stop microphone tracks when the user stops, cancels or leaves.
5. In Review / Edit Transcript, empty text gives **Enter a transcript or re-record.** The text the user accepts becomes the original wording for review. **Save without AI summary** stores that exact content and does not call the model.
6. In Review / Edit AI Summary, **Original notes** is one borderless inline disclosure, accessible by touch and keyboard, with a single label and a state indicator. Expand to see the exact draft on the same page; toggling must preserve edits. Provide editable **Practice topics** and **Coach reminders**, **Save note**, and **Cancel note**. Save only after review. Blank original notes produce **Add lesson notes before saving.** Generating twice or receiving a late provider response must not overwrite newer user edits.
7. A dirty draft exits through **Discard this note?** with **Keep editing** and **Discard note**. Keep editing restores the same step, typed content and lesson; Discard returns to the initiating page. A clean cancel exits directly. A successful save opens the full, newly saved note.
8. A regular detail page has three main actions: **Edit**, **Coach questions**, **Find related concepts**. Display original notes, any saved summary, and linked question history when present. Editing happens in place; Save changes commits, Cancel restores the stored version. A whitespace-only edit cannot overwrite the previous regular note. For a cancelled note, **My notes** is optional and can be edited without changing questions. Empty question text reads **No saved questions.**
9. From edit mode only, **Delete note** asks **Delete this note?** with **Keep note** and **Delete note**. Keeping returns to the same editor; confirming returns to Notes. Reopening a note through a new entry must show its valid read state. Normal and topic-origin note detail display the same record and edits.

### Topics, references, the next lesson and coach questions

- The **Doubles defence** topic lists its two surviving source notes, with dates and short excerpts; **Short serve** lists its own source. Select a row to go straight to the full note. Return to the same topic after reading or editing. Derive counts from existing IDs, including after deletion. Show **View next lesson brief** only when a real upcoming booking exists; avoid a back-and-forth shortcut when the brief was the entry point.
- The brief identifies the upcoming booking, an actionable focus based on real previous notes, those source dates, and open questions assigned to that booking. Provide **View related lessons** and **View related concept** when supported by surviving evidence. Use **Assign to this lesson** only for an eligible pending open question. Resolving or hiding a question updates the active list used by the brief; historical notes retain their links. A focus must cite the correct source note IDs even for multiple notes on one day.
- **Related Concept** is a learning reference grounded in the teaching library. Show the originating context, card title, explanation, attribution/license and real source links. Positive reference fixture: **Doubles defensive formation**. For the Oct 30 short-serve fixture the V3 seed has no matching card: **No matching concept in the teaching library.** Show only valid controls for the result. Back restores the actual source note or brief, including a topic-origin note.
- **Coach Question** can start from a matched related concept. Show **From your lesson**, **Question for my coach**, **Save for**, **Check for a source**, **Save question**, and **Cancel**. Offer one suggestion inside the empty input, accepted with Tab or touch. Typing replaces the suggestion; placeholder text alone never counts as input. Tab otherwise follows normal keyboard focus. Show the intended next booking when available; support an unassigned open question when none exists.
- **Source Check** evaluates the precise accepted wording, shows the source lesson date and preserves the draft on return. If evidence is insufficient, show **No matching answer**, **No reference in the teaching library answers this question.**, and **You can save it to ask your coach.** Saving is still possible. Cancel from question preparation returns to Related Concept, from which Back leads to the original parent.
- Saving a contextual question keeps its original note ID and separate target lesson ID. A new open question with a target can open the target brief; otherwise return to Questions. Prevent a repeated submission from duplicating it. An already-resolved duplicate for the same source/target stays resolved and returns to Questions. Never merge unrelated questions based solely on similar wording.
- **Questions for My Coach** is a list. Show full wrapping text, optional date/source as plain text, and separate **Open** and **Resolved** groups. Each row has a two-way **Open / Resolved** selector and the same **Remove from list** action in either group. Reading a row stays in the list. From a note, **Coach questions** can open a scope limited to that note; **Show all** clears it. The Questions tab opens the unfiltered list.
- **Add question** opens **Add a question**. A personal question created here has no source note, including when invoked from a filtered list. Optional suggestion: *When should I start my split step as my opponent hits?* Save returns to a list where the new question is visible. When empty, display **No open questions.** / **No resolved questions.** as appropriate.
- After switching status or removing a question, show feedback and **Undo** inline above bottom navigation. For a linked removed question: **Removed from list. Kept as resolved in lesson notes.** or the matching open wording. Use **Removed from list.** for an unlinked personal question. Undo status switches and removals by ID; put the item back in the correct group, restore note status and clear the notice. A later action supersedes an older undo. A removal never deletes a lesson note. Implement 19A as this real state; a user can keep interacting with the list.

## 5. Reference dataset and clock

Use the fixtures below in tests and for a clean first-run prototype. Seed once with stable IDs; deleted items must not reappear on reload. V3 represents the period after the Nov 17 lessons and before the Nov 20 lesson. Use a documented reference clock such as **Nov 18, 2026 at noon, America/Chicago** for deterministic tests. For the everyday site use the real local clock; an explicit local seed/clock config may reproduce the Figma walkthrough. Keep this out of the main UI.

| Local lesson time | Initial status | Fixture |
|---|---|---|
| Fri Oct 30, 2026 · 10:00 AM | Completed | Short serve note about keeping the shuttle low. Linked question **How low should my short serve cross the net?** is Resolved. |
| Fri Nov 6 · 10:00 AM | Completed | Doubles defence note about drifting behind the partner and practising side by side. No recorded coach reminder. Linked question **How much space should I leave between my partner and me in defence?** is Open. |
| Fri Nov 13 · 10:00 AM | Completed | Original: “I lifted from the net and stayed up front. My coach asked me to move back beside my partner.” Topic: “Switching to defence after a lift.” Reminder: “After the lift, move back beside your partner.” |
| Tue Nov 17 · 10:00 AM and 6:00 PM | Completed | Two distinct practice sessions with separate IDs and initially no saved notes. |
| Fri Nov 20 · 10:00 AM | Scheduled | Coach Morgan, North Court 2, plan focus Doubles defence. With the reference clock this is the next lesson. |

Fri Nov 27 at 10:00 AM is the illustrated new-plan input, not an existing booking. The exact months, dates and slot counts in Figma are fixtures. The site must accept actual dates, times, pasted text, mobile keyboards and more than the prototype's fixed number of records.

## 6. API integration contract — after the website works

Use browser storage for the learner's records. Put external calls behind same-origin TypeScript route handlers. Only send the selected text, recording or evidence excerpts needed for the current action. The browser writes a note after the learner saves; a successful API response alone never commits a note.

**Proposed providers:** IBM watsonx.ai for text tasks, IBM Watson Speech to Text for recorded audio. These are separate service configurations. Select a chat-capable IBM model available to the owner's project and region through an environment variable. Keep both providers behind small interfaces so a provider change leaves the screens and tests intact.

| Local application endpoint | Request → successful result | Invoked by |
|---|---|---|
| `POST /api/notes/summarize` | `{ text }` → `{ practiceTopics: string[], coachReminders: string[] }` | Generate AI summary in capture or transcript review |
| `POST /api/voice/transcribe` | Binary recording + correct MIME type → `{ transcript: string }` | Stop and transcribe; candidate text is editable |
| `POST /api/knowledge/related` | `{ text, topicIds? }` → `{ outcome: "match", cardId, explanation, citations }` or `{ outcome: "no_match" }` | Find related concepts from note or brief |
| `POST /api/knowledge/check` | `{ question, context? }` → `{ outcome: "supported", answer, citations }` or `{ outcome: "insufficient_evidence" }` | Check for a source |
| `POST /api/questions/suggest` | Accepted lesson text and optional topic → `{ suggestion: string }` | Inline suggestion for a contextual coach question. The personal form may use its one local suggestion. |
| `POST /api/lessons/brief` | Target date, relevant saved note IDs + excerpts → `{ focus: string, sourceNoteIds: string[] }` | Next Lesson Brief. Derive the target and question list locally; only send evidence needed to synthesize focus. |

Validate body size, MIME type, lengths, nonblank inputs, and response shapes on the server. Use a common error payload, for example `{ error: { code, message, retryable } }`. Return actionable errors for invalid input, unsupported audio, missing configuration, rate limiting and upstream failure. Distinguish **a successful search with no evidence** from **a service error**. Expose Retry where useful and keep the draft editable. Label generated text as a suggestion until accepted. Discard stale responses when the user edits, leaves the page, or switches notes.

### Text and evidence rules

- Ask watsonx.ai for structured output. Validate the parsed fields and reject malformed results. Summaries use only the learner's accepted text. A missing coach reminder returns an empty list; general badminton advice must not become something “my coach said.” Source IDs in a brief must be a subset of IDs supplied for this request. Validate ID membership on the server.
- Start with a small **versioned, reviewed knowledge file** in the repository. Each entry includes an ID, title, alias terms, the approved passage/adaptation, source author/title/URL/section, license, attribution and review date. Retrieve candidate records locally by topic/alias or simple text ranking; a vector database is optional later. Give the model only those retrieved passages for source checks. Validate returned evidence IDs against the candidates and build citation links from trusted server metadata. A low-confidence or non-entailing passage yields an insufficient-evidence response. A note is evidence of what the learner recorded, not an authoritative badminton reference.
- Seed one grounded card on doubles defensive formation. Credit **UGA PEDB Program, “Strategies,” Ch.1 – Badminton, Doubles** with the chapter link, CC BY 4.0 link and an indication that wording was adapted. A directly supported question such as “What formation does the source recommend when defending in doubles?” can produce a cited answer. The more specific “After I lift cross-court, how do we decide who covers the middle?” must return **No matching answer** for this seed corpus. BWF Lesson 21 is outbound further reading; store its bibliographic metadata and URL, not the PDF or its contents. [UGA Strategies](https://open.online.uga.edu/badminton/chapter/strategies/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [BWF Shuttle Time lesson plans, PDF p. 106](https://www.badminton.org.au/wp-content/uploads/2022/11/2.-BWF-ST-Lesson-Plans_Inclusivity_ENGLISH.pdf#page=106)
- The reference check returns an answer with its source only when a reviewed passage answers the **actual question**. If no reference matches, preserve the wording for the coach. Never invent a citation, a rule, or a coach's answer.
- For transcription, select a MIME format supported by both browser and provider. Check `MediaRecorder.isTypeSupported`; send the actual codec and bounded bytes. Have a tested supported codec path or a clear manual-input fallback on browsers without one. Preserve a retryable recording only in memory while on the step; release tracks and discard raw audio on exit. Handle a successful response with no recognized speech separately from a valid transcript.
- Allow local manual capture, save, edit and browsing if an AI service is unavailable. A network failure must not trigger fabricated model output. Fixtures may run in automated tests or explicit developer mode; the live integration path must call the real provider.

### Local credentials and verification

Define these as **server-only project environment names** in `.env.example` with placeholders. Use the actual URL, enabled model and project from the user's IBM services. The names below are the app contract, not hardcoded IBM account values.

| Variable | Purpose |
|---|---|
| `WATSONX_APIKEY`, `WATSONX_PROJECT_ID`, `WATSONX_URL`, `WATSONX_MODEL_ID` | IBM Cloud IAM authentication, regional service endpoint, project and chosen model |
| `IBM_STT_APIKEY`, `IBM_STT_URL`, `IBM_STT_MODEL` | Speech to Text instance credentials, instance URL and supported recognition model |
| `APP_AI_MODE` | Explicit local/test adapter or live provider. With live selected, report missing credentials and keep manual paths functional. |

Use maintained IBM SDK authentication or IBM's documented IAM flow. For watsonx REST chat, use the documented version parameter, model/project and messages. For speech recognition, send audio to the configured instance with the correct content type. Check the actual current API docs while implementing. Secrets go in an ignored local environment file; none use `NEXT_PUBLIC_`. Keep tokens, audio and raw private notes out of logs. Include input size/duration limits and handling for `429` and upstream timeouts. [IBM watsonx.ai API](https://cloud.ibm.com/docs/apis/watsonx-ai) · [IBM Speech to Text API](https://cloud.ibm.com/docs/apis/speech-to-text) · [IBM supported audio formats](https://cloud.ibm.com/docs/speech-to-text?topic=speech-to-text-audio-formats) · [Next.js route handlers](https://nextjs.org/docs/app/getting-started/route-handlers)

## 7. Acceptance tests and handback

Run tests with isolated storage and a controlled clock. Test by activating actual controls, including keyboard actions, rather than setting final UI state directly. For each row verify both visible output and persisted records.

| ID | Action | Expected result |
|---|---|---|
| A01 | With the fixture clock, open Calendar; select a marked date, Nov 17, and a note-only date. | Next lesson is Nov 20; exact-day destinations are correct; Nov 17 shows both sessions. |
| A02 | Create a lesson with custom date, time, coach, location and optional text. Reschedule it and separately cancel an edit. | Stable lesson ID; the new time appears across Calendar/Records; cancelled edits leave stored values unchanged. |
| A03 | In Records combine a month or exact day with each status, then reset. | Correct intersection or empty message; Date range stays a dropdown. In Notes the date filter opens the calendar. |
| A04 | Leave required inputs empty, or enter spaces only. Then use a completed lesson where another note already exists. | Inline error and no transition on invalid input; a valid second note saves with its own ID. |
| A05 | Create notes for the two Nov 17 time slots, and a second note for one slot. Reload and filter. | Three independent notes attach to the correct lesson IDs, and each one can be reopened and edited. |
| A06 | Record speech, edit transcript, start re-recording, then cancel. Also deny microphone access. | Previous edited text survives; refusal enables typing and leaves draft intact. |
| A07 | Generate summary, expand/collapse Original notes, revise both summary fields and save. Try saving a whitespace-only edit. | Original wording stays intact, both draft edits persist, and a blank edit cannot overwrite a saved regular note. |
| A08 | Cancel a dirty draft from original, transcript and AI review; test Keep editing and Discard note. | Correct step and values survive Keep; Discard returns to the entry point without a partial note. |
| A09 | Open Doubles defence → Nov 6 full note → concept → prepare question → Cancel and Back. Repeat with Nov 13. | Selected note and topic stay correct; explicit Back leads to the original topic; no navigation loop. |
| A10 | Retrieve doubles formation; open attribution and further reading. Try the short-serve fixture and the cross-court/middle question. | Correct card and links, genuine no-match states, and source-check Back preserves the typed draft. |
| A11 | In contextual and personal forms, try empty input, arbitrary text, and Tab/touch suggestion acceptance. | Only accepted/typed text saves. Contextual question has the exact source note; personal question has none. No sample buttons. |
| A12 | Switch Open → Resolved → Open, remove each state, retry/Undo, then create another question and reload. | Inline feedback; correct groups and IDs; linked notes retain full wording/status even after removal and after later unrelated questions. |
| A13 | Reproduce 19A by removing the short-serve question. | Open question remains; Resolved is empty; inline message says it was kept as resolved in lesson notes. Undo restores that very question to Resolved. |
| A14 | Cancel a lesson with prepared questions; change one question's status, remove it from Questions and reassign another target. | Cancellation keeps its dated record and historical note. The originating note and cancelled note retain the proper question wording/status. |
| A15 | From the note editor test Keep note and confirm Delete note on one of several same-day notes and on a cancelled note. | Only the confirmed note disappears. Siblings, course records and independent questions remain. Marks/counts, topic and brief references reflect surviving notes after reload. |
| A16 | Open a brief with zero and with multiple supporting notes; resolve an assigned question; cancel the last upcoming booking. | Honest empty/evidence states, working source/date returns, no stale upcoming-lesson link. |
| A17 | Activate each bottom tab from every applicable page; open deep URLs directly; use browser Back after an inline error, selection or confirmation. | Correct destinations and fallback, no blank detail view, duplicate record or lost draft. |
| A18 | Simulate timeout, malformed AI output, unsupported audio, missing credentials, rate limiting and local storage failure. | Specific recoverable message, no silent loss, no fake success; manual save works when storage is available. |
| A19 | With live mode active, submit a **new** spoken sentence and a **new** typed note, then run a supported question and an unsupported one. | Real transcript, reviewable summary grounded in the new text, validated citation for the positive, no-match for the negative. Record pass/blocked per service without saving secrets. |

**Local handback from Bob**

- Include commands for installing dependencies, starting the local site, type checking, running core tests and making a production build **locally**. For a new npm repository expose `npm run dev`, `npm run typecheck`, `npm test`, and `npm run build`; follow established repository conventions if different.
- Summarize what works in the browser, which acceptance cases passed, which APIs were tested live, and any specific remaining blocker. Provide one brief walkthrough beginning at Calendar and one beginning at Questions. State which sample clock/data reproduces them.
- Finish with the working source and local configuration template. Visual polish and deployment are separate follow-up tasks.
