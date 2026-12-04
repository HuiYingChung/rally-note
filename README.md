# RallyNote

[Try the live prototype](https://badminton-rally-note.vercel.app/calendar)

I built RallyNote for badminton players who take regular coaching lessons. Users can track completed lessons, manage upcoming sessions, and revisit their coach’s feedback to decide what to practice next.

## How IBM watsonx.ai supports active learning

I originally planned to use IBM watsonx.ai to summarize users’ notes after a lesson. I later designed the AI Tutor to ask users to reflect on their own decisions. On each turn, the tutor must use a detail from the user’s latest answer and end with exactly one open-ended question about their badminton practice. That question invites the user to explain what they noticed, why they made a choice, or what they might try next. Users can finish at any time. After up to three follow-ups, they can review, edit and save a draft of their reflection.

## Design and outcome

I developed user stories, mapped flows, and turned mobile wireframes into a [Figma prototype](https://www.figma.com/proto/rVE4RFUQfcHEc063YnrPlr/Badminton-App?page-id=65%3A406&node-id=65-410&starting-point-node-id=65%3A410). I tested the working app in two think-aloud sessions with a user who takes badminton lessons and a parent who attends their child’s lessons. Their feedback guided revisions to note-taking and the lesson calendar.

### What users can do today

- **Manage lessons.** Schedule, reschedule or cancel a session and see upcoming and completed lessons in the calendar and lesson history.
- **Reflect after practice.** Write a note on any date or use the optional AI Tutor. In draft review, users can distinguish their own observations, reported coach feedback and optional AI suggestions before saving.
- **Prepare for the next lesson.** Search past notes, explore related concepts in 100 source-linked badminton teaching cards, and revisit questions with the coach’s answers. Users can also request an AI-generated practice focus based on earlier notes.

**What I’ll test next.** Can users use the tutor’s questions to identify something they want to change, then find that reflection and use it at their next practice? I also want to check whether they can tell their coach’s feedback from an AI suggestion when reviewing a draft.

## Run locally

The hosted prototype handles IBM credentials on the server. To run your own copy, install Node.js 22.13 or later and run `npm ci` from the project root. Choose the mode you want to try.

**Local demo.** Run `npm run dev` and open the [demo calendar](http://localhost:3000/calendar). The journal works without an API key. The tutor returns simulated replies generated locally.

**Live IBM watsonx.ai.** Copy [.env.example](.env.example) to `.env.local`. Set `APP_AI_MODE=live` and `APP_RATE_PROFILE=local`. Supply your IBM Cloud API key (`WATSONX_APIKEY`), project ID (`WATSONX_PROJECT_ID`), regional HTTPS endpoint (`WATSONX_URL`) and a chat model available to that project (`WATSONX_MODEL_ID`). Run `npm run dev:local` and open the [local calendar in live mode](http://127.0.0.1:3000/calendar).

## Architecture and stack

RallyNote runs on Vercel and uses Next.js, React and TypeScript. Pages and server API routes live in `src/app/`, shared UI in `src/components/`, and journal storage, teaching cards and IBM integrations in `src/lib/`.

[Manage lessons](#manage-lessons) · [Write a note or use the AI Tutor](#from-a-practice-session-to-a-saved-note) · [Find a related source](#from-a-saved-note-to-a-related-source) · [Trace a live AI request](#how-a-hosted-ai-request-reaches-ibm)

### Manage lessons

From **Calendar**, users can select a date to add a lesson or open a session on that day. **Lessons** also lets them open an existing record by status, including a cancelled lesson.

```mermaid
flowchart TD
    accTitle: How users add, reschedule, cancel and revisit a lesson
    accDescr: A user starts from Calendar or Lessons. Adding a future lesson creates a scheduled record. Logging a past lesson creates a completed record. A scheduled lesson can be rescheduled on the same record, cancelled and kept in history, or displayed as completed once its start time passes. Users can open or create a note from a completed lesson.
    Entry(["Calendar or Lessons"])
    Add["Add a Lesson<br/>Save lesson details"]
    Scheduled["Scheduled lesson"]
    Completed["Completed lesson"]
    Moved["Reschedule<br/>Same record, new time"]
    Cancelled["Cancelled lesson<br/>Kept in history"]
    Note["Create or open<br/>a linked note"]
    Entry -->|New lesson| Add
    Entry -->|Open upcoming lesson| Scheduled
    Add -->|Future start| Scheduled
    Add -->|Past start| Completed
    Scheduled -->|Start time passes| Completed
    Scheduled --> Moved
    Scheduled -->|Confirm cancellation| Cancelled
    Completed --> Note
    classDef local fill:#EAF4EE,stroke:#39674C,color:#183824
    classDef archive fill:#F5EFE8,stroke:#80674E,color:#483725
    class Add,Scheduled,Moved,Completed,Note local
    class Cancelled archive
```

A reschedule updates the same lesson in IndexedDB and moves it to the new calendar time. Cancelling removes that lesson’s calendar marker and preserves its cancellation record in **Lessons**. A scheduled lesson displays as **Completed** when its start time passes.

### From a practice session to a saved note

```mermaid
flowchart TD
    accTitle: Manual journal entries and optional AI reflection
    accDescr: Users can write notes directly in the browser. In the optional tutor conversation, each answer can prompt one open-ended badminton question, up to three follow-ups. Users can request a draft, review it and choose to save it to the same journal.
    User(["User opens RallyNote"])
    Journal["Write or revisit<br/>a practice note"]
    Chat["AI Tutor<br/>Share a reflection"]
    FollowUp["One question about<br/>the latest answer"]
    Review["Review draft<br/>Edit the proposed note"]
    DB[("IndexedDB<br/>Browser journal")]
    User --> Journal
    User --> Chat
    Journal <-->|Read and save| DB
    Chat -->|Send| FollowUp
    FollowUp -->|Reply| Chat
    Chat -->|Request draft| Review
    Review -->|Save note| DB
    classDef local fill:#EAF4EE,stroke:#39674C,color:#183824
    classDef tutor fill:#EAF2FE,stroke:#436A9C,color:#193755
    class Journal,DB local
    class Chat,FollowUp,Review tutor
```

Manual entries are saved in IndexedDB for the current browser and site. When the user sends an answer, the browser sends the conversation history to the Next.js API. The tutor can ask up to three follow-up questions. When the user requests a draft, the API combines the existing note with the user’s own contributions. The user reviews it before saving.

### From a saved note to a related source

```mermaid
flowchart TD
    accTitle: How a user finds a related badminton resource
    accDescr: The browser matches text and topics from a saved note against 100 teaching cards bundled with RallyNote. Initialization also copies the cards into the teachingCards store in IndexedDB. A matching card shows an explanation and a citation linking to the publisher’s website.
    Note["User opens a saved note<br/>Find related concepts"]
    Library["Bundled library<br/>100 teaching cards"]
    Copy[("IndexedDB<br/>teachingCards store")]
    Match["Match note text and<br/>topics in the browser"]
    Card["Read a related card<br/>Explanation and citation"]
    Source(["Original source<br/>Publisher’s website"])
    Note --> Match
    Library --> Match
    Library -.->|On initialization| Copy
    Match -->|If a card matches| Card
    Card -->|Open citation| Source
    classDef local fill:#EAF4EE,stroke:#39674C,color:#183824
    classDef reference fill:#FFF3DC,stroke:#886529,color:#4E3816
    class Note,Copy,Match local
    class Library,Card,Source reference
```

The teaching cards ship with the app and include explanations, source links and attribution. **Find related concepts** searches the bundled catalog locally, without an AI request. A copy of the cards is also stored in IndexedDB. The original articles stay on their publishers’ websites. [Card catalog](src/lib/knowledge.ts) · [Teaching-card files](src/lib/teaching-cards/)

### How a hosted AI request reaches IBM

The local demo generates simulated replies on the server. In public live mode, the API uses Redis to look up earlier results and check the shared request allowance before calling IBM watsonx.ai.

```mermaid
sequenceDiagram
    accTitle: Cache and quota checks for a public live AI request
    accDescr: The Next.js API checks Redis for the user's cached result. On a miss, it reserves quota before sending task input to IBM watsonx.ai. The API caches a successful result. When quota is exhausted, it returns a retry time.
    participant API as Next.js API
    participant R as Redis
    participant IBM as IBM watsonx.ai
    API->>R: Look up this user's result
    alt Cache hit
        R-->>API: Return cached result
    else Cache miss
        API->>R: Reserve one model call
        alt Quota available
            R-->>API: Reservation confirmed
            API->>IBM: Send task input
            IBM-->>API: Return model output
            API->>R: Cache validated result
        else Quota exhausted
            R-->>API: Return retry time
        end
    end
```

## How I worked with AI

**IBM Bob** built the first journal screens and local storage, developed teaching-card search and tests, and drafted the mobile styles. Bob also implemented the IBM service integrations, the guided tutor conversation and the editable draft flow. [Build briefs](docs/prompts/) · [Handoff records](docs/bob-runs/)

**My role.** I defined the learning goals, designed the flows, wrote the build briefs and decided which revisions to make after usability testing. I used Codex to review Bob’s handoffs, implement refinements and verify the workflows in the browser. [Verification guide](AGENTS.md#verification-record-for-every-bob-handoff)
