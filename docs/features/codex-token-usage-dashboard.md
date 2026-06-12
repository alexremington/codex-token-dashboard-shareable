# Codex Token Usage Dashboard MVP

Status: complete
Manifest ID: codex-token-usage-dashboard

## User Story

- Persona: internal Codex operator or team lead reviewing token usage for recent work.
- Goal: inspect daily token usage from the Codex Analytics API starting April 1, 2026 and understand how input, cached input, and output usage change over time.
- Decision or action the user needs to complete: choose a date range and optional model filter, then read the usage trend and model breakdown without needing raw logs or spreadsheets.

## Requirements

- Query the Codex Analytics API usage source through a server-backed endpoint.
- Default the dashboard to a daily view beginning on 2026-04-01.
- Show token usage broken out by `input`, `cached input`, `output`, and `model`.
- Support an optional model filter and a grouped or drilldown model view.
- Default the scope view to an aggregate `All scopes` view so the selected date range includes every available day before the user drills into workspace or user data.
- Normalize the returned data so the dashboard can render workspace-wide usage and future per-user rows without changing the view model.
- Expand the daily visualization into a continuous date timeline that fills missing days with zero-value buckets.
- Add client-side Day/Week/Month granularity control that keeps the same normalized server payload and rolls the visible chart up in the browser.
- Render the chart as a stacked area time series whose top edge shows total usage and whose fills preserve the input, cached input, and output components.
- Label daily buckets in UTC so the displayed day does not shift backward in negative-offset time zones.
- Keep the MVP focused on the documented usage source; do not infer unsupported fields.

## Acceptance Criteria

- The dashboard loads a daily Codex usage view that begins on April 1, 2026.
- The dashboard shows separate values for input, cached input, and output tokens.
- The dashboard can filter the rendered data by model.
- The dashboard defaults to an aggregate scope view and still lets the user drill into workspace or user data.
- The dashboard renders a continuous day-by-day timeline for the selected date range, including zero-value buckets for missing days.
- The first visible label for the April 1 bucket remains `Apr 1` in UTC-based formatting.
- The dashboard keeps the Scope and Model controls populated from the full normalized usage dataset, even when a filter is already active.
- The dashboard exposes Day, Week, and Month chart granularity options and updates the chart bucket count without changing the server contract.
- The dashboard preserves zero-value buckets when a selected time range contains empty periods in any granularity.
- The dashboard’s chart reads as a time series rather than a ranked bar display.
- The dashboard does not show the loading and error states at the same time.
- The dashboard handles empty days, missing model rows, and no-data responses without breaking layout.
- The dashboard does not invent short-context or long-context values when the source API does not provide them.
- The data fetch path is server-backed so the API key stays out of browser code.

## Hume Design Direction

- Minimalist, high-contrast, accessible direction: use a compact analytics workspace with clear summary cards, a stacked area time series, and a small model breakdown table.
- Required visible states: loading, empty, error, populated daily usage, and filtered usage.
- Controls and interaction pattern: use standard date inputs, a model select, and a segmented chart granularity control; keep the controls visible without introducing a crowded toolbar.
- Whitespace, no-overlap, and scroll criteria: all labels and chart geometry must remain readable at common desktop widths and on mobile; if content exceeds the viewport, the chart area must provide a clear scroll path.
- Keyboard, focus, and contrast criteria: every control must be keyboard reachable, with visible focus rings and readable text contrast in both the chart and the summary blocks.
- Desktop success criteria: the chart, model breakdown, and totals fit without clipped content at 1440 px wide.
- Mobile success criteria: the page stacks cleanly, keeps controls reachable, and never hides primary content below a non-scrollable container.

## Implementation Tasks

1. Add chart granularity state and segmented control wiring in the client.
2. Build browser-side UTC rollups for day, week, and month buckets from the normalized rows.
3. Replace the per-day bar strip with an inline SVG stacked area chart that preserves empty periods.
4. Recompute summary cards and model breakdown from the filtered rows so they stay aligned with the current model, scope, date range, and granularity.
5. Update the Playwright smoke assertions for the new chart behavior and the existing scope/model filters.
6. Refresh layout and spacing rules so the new chart remains legible without hidden overflow.

## Fixtures

- Required fixture data: a deterministic Codex usage payload with at least daily rows from 2026-04-01 onward, at least two models, and token totals for input, cached input, and output.
- Dummy data behavior: when the real analytics endpoint is unavailable, the server-backed fixture should still let the dashboard render the same normalized shape for smoke coverage.
- Live integration behavior: when configured, the server should proxy the real Codex Analytics API usage endpoint and normalize the response before it reaches the browser.

## Test Plan

- Unit or contract checks: `npm run check` must cover the new server route and normalization logic, including the date-range start and token-category totals.
- Targeted Playwright assertions: smoke should verify the dashboard loads, shows the April 1, 2026 start date, renders a continuous stacked daily timeline, keeps the full Scope and Model option sets visible, and applies a model filter without duplicating totals.
- Cross-platform checks: confirm the dashboard remains a normal browser page on macOS and Windows, with no platform-specific file paths or launcher behavior.
- Manual checks: open the dashboard, change the model filter, verify the chart and summary update, and confirm the page still scrolls cleanly when the usage list grows.

## Release Evidence

- Fast check evidence: `npm run check` passed on 2026-06-12.
- Playwright evidence: `npm run smoke:ui:local` passed on 2026-06-12.
- Release pipeline evidence: handled by repo closeout and launcher/runtime contract checks.
- Known gaps: short vs long context classification is intentionally out of scope for the MVP.

## Regression Checklist

- Reproduce the cutoff by loading the dashboard with a selected range that extends past `2026-04-03`.
- Verify the `/api/codex/usage` response still contains rows after `2026-04-03` for the same range.
- Confirm whether the browser is hiding later days because of a stale runtime, an API normalization issue, or a client-side filter/timeline regression.
- Add or update a named smoke assertion that fails before the fix and proves the selected range renders past `2026-04-03`.
