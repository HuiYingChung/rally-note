# RallyNote

[Try the live prototype](https://badminton-rally-note.vercel.app/calendar)

I built RallyNote to bring badminton players’ lesson schedules and practice notes together. Players can track completed lessons, manage upcoming sessions, and revisit their coach’s feedback to decide what to practice next.

## How IBM watsonx.ai supports active learning

I originally planned to use IBM watsonx.ai to summarize players’ notes after a lesson. I later designed the AI Tutor to ask players to reflect on their own decisions. On each turn, the tutor must use a detail from the player’s latest answer and end with exactly one open-ended question about their badminton practice. That question invites the player to explain what they noticed, why they made a choice, or what they might try next. Players can finish at any time. After up to three follow-ups, they can review, edit and save a draft of their reflection.

## Design and outcome

I developed user stories, mapped flows, and turned mobile wireframes into a [Figma prototype](https://www.figma.com/proto/rVE4RFUQfcHEc063YnrPlr/Badminton-App?page-id=65%3A406&node-id=65-410&starting-point-node-id=65%3A410). I tested the working app in two think-aloud sessions with a player and a parent who attends lessons. Their feedback guided revisions to note-taking and the lesson calendar.

### What players can do today

- **Manage lessons.** Schedule, reschedule or cancel a session and see upcoming and completed lessons in the calendar and lesson history.
- **Reflect after practice.** Write a note on any date or use the optional AI Tutor. In draft review, players can distinguish their own observations, reported coach feedback and optional AI suggestions before saving.
- **Prepare for the next lesson.** Search past notes, explore related concepts in 100 source-linked badminton teaching cards, and revisit questions with the coach’s answers. Players can also request an AI-generated practice focus based on earlier notes.

**What I’ll test next.** Can players use the tutor’s questions to identify something they want to change, then find that reflection and use it at their next practice? I also want to check whether they can tell their coach’s feedback from an AI suggestion when reviewing a draft.

## Run locally

The hosted prototype handles IBM credentials on the server. To run your own copy, install Node.js 22.13 or later and run `npm ci` from the project root. Choose the mode you want to try.

**Local demo.** Run `npm run dev` and open the [demo calendar](http://localhost:3000/calendar). The journal works without an API key. The tutor returns simulated replies generated locally.

**Live IBM watsonx.ai.** Copy [.env.example](.env.example) to `.env.local`. Set `APP_AI_MODE=live` and `APP_RATE_PROFILE=local`. Supply your IBM Cloud API key (`WATSONX_APIKEY`), project ID (`WATSONX_PROJECT_ID`), regional HTTPS endpoint (`WATSONX_URL`) and a chat model available to that project (`WATSONX_MODEL_ID`). Run `npm run dev:local` and open the [local calendar in live mode](http://127.0.0.1:3000/calendar).

## Architecture and stack

RallyNote runs on Vercel and uses Next.js, React and TypeScript. Pages and server API routes live in `src/app/`, shared UI in `src/components/`, and journal storage, teaching cards and IBM integrations in `src/lib/`.

```mermaid
flowchart TD
    accTitle: RallyNote journal storage and AI requests
    accDescr: The browser saves journal records in IndexedDB. When a player asks for AI help, the server can return a simulated reply or use IBM watsonx.ai in live mode.
    Player["Player"] <-->|Write and review| App["RallyNote in the browser"]
    App <-->|Save and retrieve journal entries| DB[(IndexedDB)]
    App <-->|Request optional AI help| API["Next.js API"]
    API <-->|Live mode, on a cache miss| AI["IBM watsonx.ai"]
```

Journal entries stay in the browser that saved them and are specific to the site address. For an uncached live AI request, the server sends the relevant text to IBM. Public live deployments use Redis for request limits and cached AI results.

## How I worked with AI

**IBM Bob** built the first journal screens and local storage, developed teaching-card search and tests, and drafted the mobile styles. Bob also implemented the IBM service integrations, the guided tutor conversation and the editable draft flow. [Build briefs](prompts/) · [Handoff records](docs/bob-runs/)

**My role.** I defined the learning goals, designed the flows, wrote the build briefs and decided which revisions to make after usability testing. I used Codex to review Bob’s handoffs, implement refinements and verify the workflows in the browser. [Verification guide](AGENTS.md#verification-record-for-every-bob-handoff)
