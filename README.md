# RallyNote

[Try the live prototype](https://badminton-rally-note.vercel.app/calendar)

RallyNote is a mobile-first badminton lesson journal with an optional AI tutor powered by IBM watsonx.ai.

## Why I built it

Between lessons, it’s easy to forget a coach’s feedback or lose track of what to practice. I designed RallyNote to help players carry that feedback from one session to the next.

## Design and outcome

I mapped user stories and flows to shape the journal, then developed mobile wireframes and a [Figma prototype](https://www.figma.com/proto/rVE4RFUQfcHEc063YnrPlr/Badminton-App?page-id=65%3A406&node-id=65-410&starting-point-node-id=65%3A410). I ran usability tests on the working app and used the findings to refine the design.

Players can manage lessons, revisit practice notes and prepare questions for their coach. With watsonx.ai, they can turn a reflection into an editable note or get a suggested focus for their next lesson.

**Next step.** I’ll test how easily players can revisit coaching feedback and whether AI-assisted notes help them prepare for a lesson.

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

**IBM Bob** helped build the journal, local storage, teaching library, mobile interface and tests. It integrated IBM services and built the text tutor. [Build briefs](prompts/) · [Handoff records](docs/bob-runs/)

**My role.** I set the product direction, wrote the build briefs and reviewed Bob’s work against my design goals. I used Codex to verify handoffs and implement the revisions I chose after testing. [Verification guide](AGENTS.md#verification-record-for-every-bob-handoff)
