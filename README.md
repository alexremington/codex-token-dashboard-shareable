# Codex Token Dashboard

Standalone internal dashboard for reviewing daily Codex token usage from the Codex Analytics API.

## What It Shows

- Daily usage beginning on `2026-04-01`
- Input, cached input, and output token totals
- Model-level breakdowns
- Optional model filtering
- Workspace-wide or future per-user normalized rows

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

- `CODEX_USAGE_SOURCE=api` forces live API mode.
- `CODEX_USAGE_WORKSPACE_ID` or `OPENAI_WORKSPACE_ID` sets the workspace id.
- `CODEX_ANALYTICS_API_KEY` or `OPENAI_API_KEY` provides bearer authentication.
- `CODEX_ANALYTICS_BASE_URL` overrides the Analytics API base URL.
- `CODEX_USAGE_FIXTURE_PATH` pins the dashboard to a local JSON fixture.

## Scope

The MVP intentionally does not infer short-context vs long-context usage.
