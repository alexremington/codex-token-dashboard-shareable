# Codex Token Usage Dashboard Wireframe

## Goal

Present daily Codex token usage as one continuous stacked timeline, not as a set of separate day cards. The page should stay compact, readable, and scannable.

## Layout

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│ Codex Token Dashboard                               [ Refresh ] [ Source ]  │
│ Daily token analytics from the workspace usage endpoint                      │
├─────────────────────────────────────────────────────────────────────────────┤
│ Codex Analytics API                                                         │
│ Daily token usage starting April 1, 2026                                    │
│ Review daily input, cached input, and output usage with a model breakdown.  │
│ [ Source: ... ] [ Range: ... ]                                              │
├─────────────────────────────────────────────────────────────────────────────┤
│ Start date [ 2026-04-01 ]  End date [ 2026-04-12 ]  Model [ All models  v ] │
├─────────────────────────────────────────────────────────────────────────────┤
│ Total tokens | Input tokens | Cached input | Output tokens                  │
├─────────────────────────────────────────────────────────────────────────────┤
│ Daily chart                                                                > │
│ Stacked token usage by day                                                   │
│ [ legend: input | cached input | output ]                                    │
│                                                                             │
│ Apr 1   ██████████▒▒▒▒▒                                                        │
│ Apr 2   ████▒▒▒▒▒▒                                                             │
│ Apr 3   ████████████                                                           │
│ Apr 4   (zero bucket)                                                          │
│ Apr 5   ███████▒▒                                                              │
│ ...                                                                           │
│                                                                             │
├─────────────────────────────────────────────────────────────────────────────┤
│ Model drilldown                                                              │
│ [ model ] [ total ] [ input ] [ cached input ] [ output ]                   │
│ row                                                                            │
│ row                                                                            │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Rules

- Keep the daily data in one chart panel with a shared legend.
- Show each day as a bucket or row inside the chart, not as an individual card.
- Fill missing days with zero-value buckets so the timeline stays continuous.
- Use standard date inputs and a standard model select.
- Keep summary cards for totals only.
- Keep the model breakdown below the chart as a smaller drilldown table.
- Preserve a clear scroll path when the timeline or model list grows taller than the viewport.

## Mobile Behavior

- Stack controls vertically.
- Keep summary cards readable without forcing horizontal squeeze.
- Let the chart scroll inside its own container if the range exceeds the viewport.
- Avoid hiding primary content below a non-scrollable container.

## Visual Intent

- High contrast, minimal decoration.
- Compact analytics workspace, not a dashboard of large tiles.
- Visible labels for every control and chart section.
- Standard controls only: date inputs, select, button, and table-like rows.

