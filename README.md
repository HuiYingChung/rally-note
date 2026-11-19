# RallyNote

Run these commands from the directory containing `package.json`, using Node.js 22.13 or later and npm.

```powershell
npm ci
npm run dev
```

Open [RallyNote locally](http://localhost:3000/calendar). The journal stores its data in IndexedDB in the current browser and origin. Keep using the same local address and browser to revisit your journal.

Phase 1 uses deterministic local API fixtures. A real microphone recording can exercise capture and review. The transcription fixture returns a fixed sentence. Live IBM integration belongs to Phase 2.

## Reproduce the wireframes

Copy `.env.example` to `.env.local` on a fresh checkout. Set `NEXT_PUBLIC_REFERENCE_CLOCK=true` and restart the development server to reproduce Nov 18, 2026 at noon in Chicago. Leave it blank for everyday use. For a production build the clock is set at build time.

## Checks

```powershell
npm test
npm run typecheck
npm run build
```

For the optional browser check, run a local server with the reference clock and fixture mode. In a second terminal run `node tests/browser-smoke.cjs http://127.0.0.1:3000`. The script opens an isolated Chromium profile. Set `CHROME_PATH` to a local Chrome executable if automatic discovery needs help.

## Bob execution records

The tag `bob-phase1` identifies Bob’s original delivery. The tag `phase1-repaired` identifies the repaired handoff. Run `git log --oneline --decorate` to see both, or `git diff --stat bob-phase1 phase1-repaired` to compare them.

After a Bob session, run the command below locally. It records the Git revision, changed paths, and the exit results of tests, typecheck and build in `docs/bob-runs/`. It works with the Bob editor closed. Use one verification run per handoff. Export any private conversation separately to the ignored `bob-raw/` directory if you want a verbatim copy.

```powershell
npm run --silent bob:record -- "Phase 2 IBM integration" --since phase1-repaired --quiet
```
