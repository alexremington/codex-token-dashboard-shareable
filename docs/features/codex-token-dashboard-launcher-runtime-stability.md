# Codex Token Dashboard Launcher Runtime Stability

Status: complete
Manifest ID: codex-token-dashboard-launcher-runtime-stability

## User Story

- Persona: internal Codex operator launching the dashboard from the Mac `.command` wrapper.
- Goal: restart the dashboard and keep the live runtime available after the launcher shell exits.
- Decision or action the user needs to complete: use the restart launcher without needing to manually relaunch the Node server.

## Requirements

- The launcher must start the dashboard server in a way that survives the shell process exiting.
- Restarting the dashboard must leave a listening server on the configured port after the launcher script finishes.
- The launcher should continue to use the current checkout's `public/` directory and contract checks.
- The health endpoint must expose a runtime fingerprint derived from the current feature version and checkout identity, including uncommitted working tree state.
- The restart launcher must detect a stale runtime on the selected port, stop it, and relaunch the current checkout instead of opening old code.
- The behavior must be consistent with the macOS `.command` path and the direct `npm run launch` path.

## Acceptance Criteria

- Running `Restart Codex Token Dashboard.command` leaves the server listening on the configured port after the command script exits.
- The launcher still opens the dashboard URL once the server is ready.
- The health endpoint remains current and reports the expected feature, API contract, and runtime fingerprint versions.
- A named regression test fails before the fix and passes after the fix.

## Implementation Tasks

1. Update the launcher spawn options so the server process detaches from the shell and survives launcher exit.
2. Add a regression assertion that starts the launcher, waits for it to exit, and confirms the dashboard still responds on the configured port.
3. Keep the existing health and contract checks intact, and assert the runtime fingerprint in the same health contract.

## Fixtures

- Use a temporary localhost port during the regression so the test does not depend on the user's live dashboard session.
- The regression should use the current checkout's `public/` directory and the existing health endpoint.

## Test Plan

- `npm run check` should include the new launcher-survival regression.
- `npm run smoke:ui:local` should continue to verify the browser UI.
- Manual check: use the restart launcher and confirm `http://127.0.0.1:<port>` still responds after the command exits.

## Release Evidence

- Fast check evidence: `npm run check` passed on 2026-06-12.
- Playwright evidence: `npm run smoke:ui:local` passed on 2026-06-12.
- Release note: updated launcher/runtime behavior for the restart command so the live dashboard survives shell exit, validated by `npm run check`, `npm run check:windows`, and `npm run smoke:ui:local`.
- Launcher evidence: the restart launcher now leaves the server listening after the shell exits.
