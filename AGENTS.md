# Codex Token Dashboard

- Keep `main` as the private working branch, `shareable` as the public-safe source branch, `origin` as the private remote, and `public` as the mirror remote.
- Use the repo-local branch docs before preparing any public-safe snapshot or mirror.
- Keep the UI clean and readable, with generous spacing and standard controls.
- Use the repository Playwright smoke harness for browser validation.
- For committed changes, `npm run check` and `npm run smoke:ui:local` are required.
- Any user-visible bug fix should add or update a named regression assertion.
- Keep the server-backed Codex usage proxy free of browser-side API keys.
- Treat the dashboard as a standalone repo and keep it isolated from other apps.
- When a change may be shared outside the private working tree, create or update `shareable` from validated `main`, run `npm run check:shareable -- shareable`, and publish only that vetted tip to the mirror.
- Use the shared closeout templates in `/Users/aremington/codex-workspace/docs/CLOSEOUT-TEMPLATES.md` and keep the closeout summary, release note, commit SHA(s), and one residual-risk bullet in every handoff.
- Any local Beads state should remain ignored and untracked rather than committed as release content. Prefer the shared helper in `/Users/aremington/codex-workspace/scripts/bd-with-shared-beads.sh` and the storage convention in `/Users/aremington/codex-workspace/docs/BEADS-STORAGE.md`.
