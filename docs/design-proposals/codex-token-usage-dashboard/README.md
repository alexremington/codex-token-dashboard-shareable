# Codex Token Usage Dashboard MVP

- Hume target: a compact analytics page with a clear date-range header, summary cards, a daily stacked usage chart, and a small model breakdown table.
- Intended placement: a standalone repo and page dedicated to Codex usage.
- Interaction model: standard date inputs plus a model select; no custom gestures, no modal workflow, and no hidden controls.
- Layout rules: summary cards should stay visible without overlap, the chart rows should be readable at desktop widths, and the page must scroll cleanly on smaller viewports.
- Accessibility rules: keep all controls keyboard reachable, preserve visible focus, and keep chart labels readable against the page background.
- Scope note: do not infer short-context vs long-context usage unless the source API explicitly provides it.
