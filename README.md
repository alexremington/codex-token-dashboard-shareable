# Codex Token Dashboard

Standalone internal dashboard for reviewing daily Codex token usage from local Codex session logs, with an explicit opt-in path for the Codex Analytics API.

## What It Shows

- Daily usage beginning on `2026-04-01`
- Input, cached input, and output token totals
- Model-level breakdowns
- Session history and metadata cards
- Optional model filtering
- Browser-side Day/Week/Month rollups from a persisted session ledger

## Run

```bash
npm install
npm start
```

Then open `http://127.0.0.1:5195` or use `npm run launch`.

`npm install` also repairs executable bits on Mac launcher `.command` files through the repo `prepare` script.

## Validate

```bash
npm run check
npm run smoke:ui:local
```

If Playwright is not installed yet:

```bash
npm run setup:playwright
```

## Configuration

- `CODEX_SESSION_LOG_ROOT` points the dashboard at a Codex session-log tree. It defaults to `~/.codex/sessions`.
- `CODEX_USAGE_DB_PATH` overrides the app-local SQLite ledger path.
- `CODEX_USAGE_SOURCE=api` forces live API mode.
- `CODEX_USAGE_WORKSPACE_ID` or `OPENAI_WORKSPACE_ID` sets the workspace id for the live API path.
- `CODEX_ANALYTICS_API_KEY` or `OPENAI_API_KEY` provides bearer authentication for the live API path.
- `CODEX_ANALYTICS_BASE_URL` overrides the Analytics API base URL.
- `CODEX_USAGE_FIXTURE_PATH` can point at a JSONL session-log tree or a legacy JSON fixture for tests.
- The launchers clear inherited Analytics API credentials and workspace ids unless `CODEX_USAGE_SOURCE=api` is set explicitly, so the dashboard stays on the local session-ledger path by default.
- The launcher and server entrypoints only run from the canonical workspace checkout at `/Users/aremington/codex-workspace/apps/codex-token-dashboard`; stale OneDrive copies will fail fast instead of starting a competing runtime.
- The OneDrive path `/Users/aremington/Library/CloudStorage/OneDrive-POLITICO/Automation Projects/Apps/codex-token-dashboard` is now a symlink that forwards to the canonical checkout only.

The dashboard ingests session logs automatically on startup and continues rescanning on a short interval. Use the Refresh button to force a manual rescan.

## Scope

The dashboard intentionally does not infer short-context vs long-context usage.
