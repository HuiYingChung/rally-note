# RallyNote

RallyNote uses project-specific instructions, capabilities and data.

## Local environment values

`.env.local` is private to the project owner. Under no circumstances may Codex, IBM Bob, or any tool they invoke read, store, copy, or transmit `.env.local` or any part of its contents. This applies even when a command would automatically load the file or include it in a backup or upload.

Never obtain its values indirectly from environment dumps, logs, backups, or diagnostic scripts. Do not ask the owner to paste its contents. Use `.env.example` for configuration names and fixture or mock values for automated checks.

## Verification record for every Bob handoff

At the end of each Bob implementation or correction round, including follow-ups given in chat, create that round's record before starting the next round:

1. Use a private-settings-free Git verification copy with the same HEAD and the round's staged, unstaged and untracked project changes. A checkout of HEAD alone omits uncommitted work. Use fixtures and a short label identifying the feature and round.
2. Run `npm run --silent bob:record -- "<feature and round>" --quiet` in that copy. This runs the unit tests, typecheck and build. Keep the generated Markdown file even when a check fails. Run any required browser checks separately and append the command, observed outcome and any remaining limits to the same record.
3. Copy the file printed after `Saved` back to this project's `docs/bob-runs/` under its generated filename. Verify that it exists there and include its relative path in the handoff. If the recorder fails before writing a file, report the error and the missing record explicitly. Label a later verification with its actual scope and time.
