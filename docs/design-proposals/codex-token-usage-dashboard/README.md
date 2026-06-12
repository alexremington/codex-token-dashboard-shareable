# Codex Token Usage Dashboard MVP

- Hume target: a compact analytics page with a clear date-range header, summary cards, a stacked area time series, and a small model breakdown table.
- Hume target detail: a daily stacked usage chart with stacked-area rollups that can be compared against the wireframe and screenshot set below.
- Wireframe: `wireframe.md`
- Screenshot: `design-mockup.png`
- Stacked area wireframe: `wireframe-stacked-area.md`
- Stacked area screenshot: `design-mockup-stacked-area.png`
- Hume target: a compact session-history page with a clear date-range header, summary cards, a stacked area time series, a small model breakdown table, and a session ledger panel.
- Intended placement: a standalone repo and page dedicated to Codex usage.
- Interaction model: standard date inputs, a model select, an originator filter, a session-path filter, and an explicit Day/Week/Month segmented control near the chart title; no custom gestures, no modal workflow, and no hidden controls.
- Layout rules: summary cards should stay visible without overlap, the chart should read as a time series rather than ranked bars, and the page must scroll cleanly on smaller viewports.
- Accessibility rules: keep all controls keyboard reachable, preserve visible focus, expose the chart granularity control to assistive tech, and keep chart labels readable against the page background.
- Scope note: do not infer short-context vs long-context usage unless the source API explicitly provides it.
