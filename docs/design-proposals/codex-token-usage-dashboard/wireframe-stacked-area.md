# Codex Token Usage Dashboard Stacked Area Wireframe

## Goal

Show token usage as a stacked time series, with total usage on the vertical axis and daily, weekly, and monthly rollups available from the same chart surface.

## Layout

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│ Codex Token Dashboard                               [ Refresh ] [ Source ]  │
│ Daily token analytics from the workspace usage endpoint                      │
├─────────────────────────────────────────────────────────────────────────────┤
│ Codex Analytics API                                                         │
│ Daily token usage starting April 1, 2026                                    │
│ Review total volume and category mix over time.                              │
│ [ Source: ... ] [ Range: ... ]                                              │
├─────────────────────────────────────────────────────────────────────────────┤
│ Start date [ 2026-04-01 ]  End date [ 2026-04-12 ]  Model [ All models  v ] │
├─────────────────────────────────────────────────────────────────────────────┤
│ Total tokens | Input tokens | Cached input | Output tokens                  │
├─────────────────────────────────────────────────────────────────────────────┤
│ Daily chart                                                                > │
│ Stacked token usage over time                                                │
│ [ Day ] [ Week ] [ Month ]                                                  │
│ [ legend: input | cached input | output ]                                   │
│                                                                             │
│ stacked area time series                                                    │
│ total height shows overall usage                                             │
│ one line of time with continuous dates and zero-value gaps                  │
│                                                                             │
├─────────────────────────────────────────────────────────────────────────────┤
│ Model drilldown                                                              │
│ [ model ] [ total ] [ input ] [ cached input ] [ output ]                   │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Rules

- Use a stacked area chart, not stacked bars.
- Preserve the time-series axis order from left to right.
- Default to daily buckets.
- Weekly and monthly controls should roll up values, not just rescale daily points.
- Keep the total usage visible as the top edge of the stack.
- Keep the category mix visible inside the stack.
- Keep summary cards and model breakdown outside the chart.

## Interaction Model

- `Day` shows the full daily series.
- `Week` compresses the series into weekly rollups.
- `Month` compresses the series into monthly rollups.
- The control should be a segmented toggle near the chart title.
- Filters should apply before the bucket rollup so the chart and table stay aligned.

## Mobile Behavior

- Controls stack above the chart.
- The chart remains horizontally readable and can scroll if needed.
- The selected time granularity stays visible and tappable.

## Visual Intent

- High contrast, minimal decoration, analytical first.
- The chart should feel like a trend view, not a KPI card.
- Use visible axes or labels so peaks and troughs are obvious.

