# RallyNote

[Try the live prototype](https://badminton-rally-note.vercel.app/calendar)

I built RallyNote to bring badminton players’ lesson schedules and practice notes together. Players can track completed lessons, manage upcoming sessions, and revisit their coach’s feedback to decide what to practice next.

## How IBM watsonx.ai supports active learning

My original design used IBM watsonx.ai to summarize notes. Now it also powers an AI Tutor. Once a player describes their practice, every tutor reply must build on what the player just said and end with exactly one open-ended badminton question. This prompts the player to recall what they noticed, explain a decision, or choose what to try next. They decide what to keep in an editable practice note.

## Design and outcome

I developed user stories, mapped flows, and turned mobile wireframes into a [Figma prototype](https://www.figma.com/proto/rVE4RFUQfcHEc063YnrPlr/Badminton-App?page-id=65%3A406&node-id=65-410&starting-point-node-id=65%3A410). I refined the working app through usability testing. Players can manage lessons, revisit notes and prepare questions for their coach.

**Next step.** I’ll test whether players can use a tutor conversation to identify one thing they want to work on and return to it at their next practice.

## Technical overview

**Run locally** with Node.js 22.13 or later. The default demo simulates AI replies on your machine and needs no API key.

```sh
npm ci
npm run dev
```

[Open the local calendar](http://localhost:3000/calendar).

**For live IBM watsonx.ai replies**, copy [.env.example](.env.example) to `.env.local` and enter your IBM Cloud API key, watsonx.ai project ID, regional URL and model ID. Set `APP_AI_MODE=live` and `APP_RATE_PROFILE=local`, then start the app with `npm run dev:local`. [Open the live-mode local calendar](http://127.0.0.1:3000/calendar).

**Project structure.** `src/app/` contains pages and API routes, `src/components/` holds shared UI, and `src/lib/` handles journal storage, teaching cards and AI integrations.

```mermaid
flowchart TD
    accTitle: RallyNote data flow
    accDescr: Players save and retrieve journal entries in the browser. The app sends text to the server when a player requests AI help.
    Player["Player"] <-->|Write and review| App["RallyNote"]
    App <-->|Save and find entries| DB[(Browser IndexedDB)]
    App <-->|Optional AI requests| API["Server API"]
    API <-->|Guided questions and drafts| AI["IBM watsonx.ai"]
```

**Stack.** Next.js, React and TypeScript on Vercel. Redis handles quotas and caching for public AI requests.

## Working with AI

**IBM Bob** helped build the journal, local storage, teaching library, mobile interface and tests. It integrated IBM services and built the AI Tutor’s chat interface. [Build briefs](prompts/) · [Handoff records](docs/bob-runs/)

**My role.** I set the product direction, wrote the build briefs and reviewed Bob’s work against my design goals. I used Codex to verify handoffs and implement the revisions I chose after testing. [Verification guide](AGENTS.md#verification-record-for-every-bob-handoff)
