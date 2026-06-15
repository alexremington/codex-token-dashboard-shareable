# Codex Token Usage Dashboard

Status: evolving
Manifest ID: codex-token-usage-dashboard

## User Story

- Persona: internal Codex operator or team lead reviewing token usage for recent work.
- Goal: inspect historical Codex usage from local session logs starting April 1, 2026 and understand how input, cached input, and output usage change over time.
- Decision or action the user needs to complete: choose a date range and optional model filter, then read the usage trend, session history, and model breakdown without manual copy/paste or live API access.

## Requirements

- Scan completed Codex session JSONL files from the local machine as the source of truth.
- Persist one normalized ledger row per completed session in an app-local SQLite database.
- Deduplicate rescans using stable session identity plus file metadata so restart and refresh do not double count.
- Default the dashboard to a daily view beginning on 2026-04-01.
- Show token usage broken out by `input`, `cached input`, `output`, and `model`.
- Support an optional model filter and a session-list/detail style breakdown when session metadata is available.
- Keep a continuous date timeline that fills missing days with zero-value buckets, then roll the same ledger up to week and month buckets in the browser.
- Make ingestion automatic on startup and on a short polling interval, with an explicit manual refresh action for rescans.
- Keep live Codex Analytics API support separate and opt-in so it cannot be mistaken for the primary source of usage history.
- Label daily buckets in UTC so the displayed day does not shift backward in negative-offset time zones.
- Add a compact, read-only session history explorer that highlights dense months and days derived from the current usage rows.
- Keep the explorer client-side only, with no new server endpoint or separate index.
- Make month and day entries actionable so the dashboard can jump the date controls to the selected slice and reload the existing report.

## Acceptance Criteria

- The dashboard loads a daily session-history view that begins on April 1, 2026.
- The dashboard shows separate values for input, cached input, and output tokens.
- The dashboard can filter the rendered data by model.
- The dashboard renders a continuous day-by-day timeline for the selected date range, including zero-value buckets for missing days.
- The first visible label for the April 1 bucket remains `Apr 1` in UTC-based formatting.
- The dashboard keeps the model control populated from the full normalized session ledger, even when a filter is already active.
- The dashboard exposes Day, Week, and Month chart granularity options and updates the chart bucket count without changing the server contract.
- The dashboard preserves zero-value buckets when a selected time range contains empty periods in any granularity.
- The dashboard’s chart reads as a time series rather than a ranked bar display.
- The dashboard does not show the loading and error states at the same time.
- The dashboard handles empty days, missing session metadata, and no-data responses without breaking layout.
- The dashboard does not invent short-context or long-context values when the source log does not provide them.
- The data fetch path is server-backed so the browser never reads session files or API keys directly.
- The dashboard shows a session history explorer with top months, top days, and a one-line densest-window callout.
- The explorer’s top month reflects the densest month in the current report slice.
- Clicking a month updates the date controls to that month, reloads the report, and keeps the chart and session list synchronized with the selected slice.
- Clicking a day updates the date controls to that day, reloads the report, and narrows the visible results to that day.

## Hume Design Direction

- Minimalist, high-contrast, accessible direction: use a compact history workspace with clear summary cards, a stacked area time series, and a small session/model breakdown table.
- Required visible states: loading, empty, error, populated daily usage, and filtered usage.
- Controls and interaction pattern: use standard date inputs, a model select, and a segmented chart granularity control; keep the controls visible without introducing a crowded toolbar.
- Whitespace, no-overlap, and scroll criteria: all labels and chart geometry must remain readable at common desktop widths and on mobile; if content exceeds the viewport, the chart area must provide a clear scroll path.
- Keyboard, focus, and contrast criteria: every control must be keyboard reachable, with visible focus rings and readable text contrast in both the chart and the summary blocks.
- Desktop success criteria: the chart, session breakdown, and totals fit without clipped content at 1440 px wide.
- Mobile success criteria: the page stacks cleanly, keeps controls reachable, and never hides primary content below a non-scrollable container.

## Implementation Tasks

1. Add a session ingestion and SQLite ledger layer on the server.
2. Build browser-side UTC rollups for day, week, and month buckets from the stored session rows.
3. Add a browser-side session history explorer derived from the current report rows.
4. Keep the stacked area chart and summary cards aligned with the current model, date range, and granularity.
5. Update the Playwright smoke assertions for the new session-history behavior and refresh flow.
6. Refresh layout and spacing rules so the chart, explorer, and session breakdown remain legible without hidden overflow.

## Fixtures

- Required fixture data: a deterministic Codex session JSONL payload with at least two completed sessions, multiple token_count events, and enough session metadata to prove the parser uses the last token snapshot.
- Dummy data behavior: the test fixture should still let the dashboard render the same normalized ledger shape for smoke coverage.
- Live integration behavior: when configured, the server can still proxy the real Codex Analytics API usage endpoint as an explicit opt-in path, but not as the default.

## Test Plan

- Unit or contract checks: `npm run check` must cover the session parser, deduplication, refresh behavior, and the date-range totals.
- Targeted Playwright assertions: smoke should verify the dashboard loads, shows the April 1, 2026 start date, renders a continuous stacked daily timeline, and reflects a newly added session after refresh.
- Targeted Playwright assertions: smoke should verify the explorer renders, surfaces the June spike, and that clicking a dense day updates the date controls and filtered results.
- Cross-platform checks: confirm the dashboard remains a normal browser page on macOS and Windows, with no platform-specific file paths or launcher behavior.
- Manual checks: open the dashboard, change the model filter, verify the chart and summary update, and confirm the page still scrolls cleanly when the session list grows.

## Release Evidence

- Fast check evidence: pending.
- Playwright evidence: pending.
- Release pipeline evidence: handled by repo closeout and launcher/runtime contract checks.
- Known gaps: short vs long context classification is intentionally out of scope.

## Regression Checklist

- Reproduce the cutoff by loading the dashboard with a selected range that extends past `2026-04-03`.
- Verify the `/api/codex/usage` response still contains rows after `2026-04-03` for the same range.
- Confirm whether the browser is hiding later days because of stale session ingestion, a SQLite dedupe bug, or a client-side filter/timeline regression.
- Add or update a named smoke assertion that fails before the fix and proves the selected range renders past `2026-04-03`.
- Add a named smoke assertion that fails before the fix and proves the explorer exposes the June 2026 density spike and updates the date inputs on click.
