# RallyNote

[Try the live prototype](https://badminton-rally-note.vercel.app/calendar)

A badminton journal for carrying a coach’s feedback from one lesson to the next.

## Why I started RallyNote

The player in my persona study took lessons on Mondays and played with friends on Saturdays. I chose badminton from eight ideas because I wanted to help that player recall a coach’s footwork cue five days later.

## From user stories to a prototype

I wrote ten user stories and mapped three calendar flows for capturing feedback, managing lesson changes and finding an old note. I drew 12 mobile wireframes, then gave players two ways to save a note in the [Figma prototype](https://www.figma.com/proto/rVE4RFUQfcHEc063YnrPlr/Badminton-App?page-id=65%3A406&node-id=65-410&starting-point-node-id=65%3A410). They could keep their own words or review an AI summary first.

### What changed after usability testing

I tested the working app in Chinese with two people, an adult player and a parent who attends lessons. Both thought aloud.

| What I observed | What I changed |
| --- | --- |
| Both wrote a note before discovering they needed a completed lesson to save it. The parent had to retype hers. | Players can save on any date or add a lesson without losing the draft. |
| After canceling, both questioned why the date was still shaded. | The marker now clears and the cancellation stays in lesson history. |
| An AI draft made a practice suggestion sound like the coach’s homework. | The draft separates coach feedback from AI suggestions. Players choose which suggestions to keep. |

## What works now and what to test next

Players can schedule lessons, search notes by keyword or topic, save coach questions and answers, and explore 100 source-linked teaching cards. Optional AI tools turn a text conversation into an editable note or suggest a focus for the next lesson.

**Next test.** Can players find a note saved on an empty date, read the calendar after a cancellation, and tell which advice came from their coach? Can they find a note by searching for a word in a linked answer?

## Technical overview

### Run locally

With Node.js 22.13 or later and npm, run these commands from the project root.

```sh
npm ci
npm run dev
```

A fresh clone uses fixture AI responses without credentials. [Open the local calendar](http://localhost:3000/calendar).

### Project structure

| Path | Contents |
| --- | --- |
| `src/app/` | Pages and server-side API routes |
| `src/components/` | Shared journal forms, navigation and tutor chat |
| `src/lib/` | Journal storage, teaching cards and AI integrations |
| `tests/`, `scripts/` | Automated checks and verification tools |

### How data moves

```mermaid
flowchart TD
    accTitle: RallyNote journal and optional AI workflow
    accDescr: The browser stores journal entries in IndexedDB. When the player asks for AI help, the API checks its cache and quota, calls watsonx.ai when needed and returns content for review.
    Player["Player"] -->|Write, search or review| App["RallyNote in the browser"]
    App <-->|Save and retrieve journal entries| DB[(Browser IndexedDB)]
    App -->|Request AI help with relevant text| API["Next.js API"]
    API <-->|Check quota and cached results| Cache[(Redis in public live mode)]
    API <-->|Request and reply on a cache miss| AI["IBM watsonx.ai"]
    API -->|Return a suggestion or editable draft| App
```

Journal entries stay in this browser. Requesting AI help sends the relevant text to the server.

**Stack.** Next.js 15 App Router, React 19, TypeScript, CSS Modules and Tailwind CSS. Vercel hosts the app.

## Work log

**IBM Bob’s work.** Bob built the first journal screens, local database, seed data and API fixtures. It integrated watsonx.ai and Watson Speech to Text, added request limits and caching, and delivered the first 62 teaching cards, search, error pages and tests. Bob also drafted mobile styles, built the text tutor and editable drafts, and retired voice recording while preserving earlier transcripts. [Implementation briefs](prompts/) · [Handoff records](docs/bob-runs/)

**How I worked with AI.** I gave Bob screen-by-screen briefs and acceptance criteria, reviewed the designs and chose revisions from the usability findings. I used Codex to check Bob’s handoffs, apply the approved styles across the app and test the revised flows. [Mobile design review](docs/bob-runs/phase-4a-implementation.md) · [Verification guide](AGENTS.md#verification-record-for-every-bob-handoff)
