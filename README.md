# RallyNote

[Try the live prototype](https://badminton-rally-note.vercel.app/calendar)

RallyNote is a mobile-first badminton lesson journal with an optional AI Tutor powered by IBM watsonx.ai.

## Why I built it

Between lessons, it’s easy to forget a coach’s feedback or lose track of what to practice. I designed RallyNote to help players carry that feedback from one session to the next.

## Design and outcome

I mapped user stories and flows, then developed mobile wireframes and a [Figma prototype](https://www.figma.com/proto/rVE4RFUQfcHEc063YnrPlr/Badminton-App?page-id=65%3A406&node-id=65-410&starting-point-node-id=65%3A410). I refined the working app through usability testing.

I first designed the note-taking flow to use IBM watsonx.ai only for summaries. Today, watsonx.ai powers the AI Tutor. When a player starts a reflection, the tutor asks guided follow-up questions to help them think more deeply about their practice. They can turn that conversation into an editable note.

Players can also manage lessons, revisit notes and prepare questions for their coach. Next, I’ll test whether the tutor’s questions help players identify what they want to work on next time.

## Technical overview

**Run locally** with Node.js 22.13 or later. A fresh clone uses fixture AI responses without credentials.

```sh
npm ci
npm run dev
```

[Open the local calendar](http://localhost:3000/calendar).

**Project structure.** `src/app/` contains pages and API routes, `src/components/` holds shared UI, and `src/lib/` handles journal storage, teaching cards and AI integrations.

```mermaid
flowchart TD
    accTitle: RallyNote data flow
    accDescr: Players save and retrieve journal entries in the browser. The app sends text to the server when a player requests AI help.
    Player["Player"] <-->|Write and review| App["RallyNote"]
    App <-->|Save and find entries| DB[(Browser IndexedDB)]
    App <-->|Optional AI requests| API["Server API"]
    API <-->|Drafts and suggestions| AI["IBM watsonx.ai"]
```

**Stack.** Next.js, React and TypeScript on Vercel. Redis handles quotas and caching for public AI requests.

## Working with AI

**IBM Bob** helped build the journal, local storage, teaching library, mobile interface and tests. It integrated IBM services and built the AI Tutor’s chat interface. [Build briefs](prompts/) · [Handoff records](docs/bob-runs/)

**My role.** I set the product direction, wrote the build briefs and reviewed Bob’s work against my design goals. I used Codex to verify handoffs and implement the revisions I chose after testing. [Verification guide](AGENTS.md#verification-record-for-every-bob-handoff)
