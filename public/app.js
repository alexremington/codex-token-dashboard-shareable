const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC"
});

const FULL_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC"
});

const MONTH_LABEL_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC"
});

const NUMBER_FORMATTER = new Intl.NumberFormat(undefined);
const TOKEN_FORMATTER = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
const DEFAULT_START_DATE = "2026-04-01";
const DEFAULT_GRANULARITY = "day";
const DAY_MS = 24 * 60 * 60 * 1000;
const SVG_NS = "http://www.w3.org/2000/svg";

const els = {
  refreshButton: document.getElementById("refreshButton"),
  usageIntro: document.getElementById("usageIntro"),
  usageSourcePill: document.getElementById("usageSourcePill"),
  usageRangePill: document.getElementById("usageRangePill"),
  usageStartDate: document.getElementById("usageStartDate"),
  usageEndDate: document.getElementById("usageEndDate"),
  usageModelSelect: document.getElementById("usageModelSelect"),
  usageScopeControl: document.getElementById("usageScopeControl"),
  usageScopeSelect: document.getElementById("usageScopeSelect"),
  usageSummaryCards: document.getElementById("usageSummaryCards"),
  usageRowCount: document.getElementById("usageRowCount"),
  usageChartSummary: document.getElementById("usageChartSummary"),
  usageDailyScroll: document.getElementById("usageDailyScroll"),
  usageDailyTimeline: document.getElementById("usageDailyTimeline"),
  usageEmptyState: document.getElementById("usageEmptyState"),
  usageErrorState: document.getElementById("usageErrorState"),
  usageErrorMessage: document.getElementById("usageErrorMessage"),
  usageLoadingState: document.getElementById("usageLoadingState"),
  usageRetryButton: document.getElementById("usageRetryButton"),
  usageModelRows: document.getElementById("usageModelRows"),
  usageModelCount: document.getElementById("usageModelCount"),
  usageGranularityControl: document.getElementById("usageGranularityControl")
};

const granularityButtons = [...document.querySelectorAll("[data-granularity]")];

const state = {
  report: null,
  loading: false,
  error: "",
  modelFilter: "",
  scopeFilter: "all",
  granularity: DEFAULT_GRANULARITY
};

els.usageStartDate.value = DEFAULT_START_DATE;
els.usageEndDate.value = todayDateString();
els.usageStartDate.addEventListener("change", queueLoad);
els.usageEndDate.addEventListener("change", queueLoad);
els.usageModelSelect.addEventListener("change", () => {
  state.modelFilter = els.usageModelSelect.value;
  renderReport();
});
els.usageScopeSelect.addEventListener("change", () => {
  state.scopeFilter = els.usageScopeSelect.value;
  renderReport();
});
for (const button of granularityButtons) {
  button.addEventListener("click", () => {
    const nextGranularity = String(button.dataset.granularity || DEFAULT_GRANULARITY);
    if (state.granularity === nextGranularity) return;
    state.granularity = nextGranularity;
    updateGranularityControl();
    renderReport();
  });
}
els.refreshButton.addEventListener("click", loadReport);
els.usageRetryButton.addEventListener("click", loadReport);
updateGranularityControl();
loadReport().catch((error) => {
  showError(error);
});

let pendingLoad = 0;

function queueLoad() {
  clearTimeout(pendingLoad);
  pendingLoad = setTimeout(() => {
    loadReport();
  }, 150);
}

async function loadReport() {
  const startDate = normalizeDateInput(els.usageStartDate.value, DEFAULT_START_DATE);
  const endDate = normalizeDateInput(els.usageEndDate.value, todayDateString());

  state.loading = true;
  state.error = "";
  updateLoadingState();

  try {
    const url = new URL("/api/codex/usage", window.location.origin);
    url.searchParams.set("startDate", startDate);
    url.searchParams.set("endDate", endDate);

    const response = await fetch(url, { cache: "no-store" });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload?.error?.message || payload?.message || `HTTP ${response.status}`);
    }

    state.report = normalizeReport(payload, { startDate, endDate });
    state.loading = false;
    state.error = "";
    populateControls(state.report);
    renderReport();
  } catch (error) {
    showError(error);
  } finally {
    state.loading = false;
    updateLoadingState();
  }
}

function populateControls(report) {
  const selectedModel = state.modelFilter;
  const modelOptions = ["", ...report.availableModels];
  els.usageModelSelect.replaceChildren(
    ...modelOptions.map((value) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value ? value : "All models";
      return option;
    })
  );
  els.usageModelSelect.value = selectedModel && modelOptions.includes(selectedModel) ? selectedModel : "";
  state.modelFilter = els.usageModelSelect.value;

  const availableScopes = [...new Set(report.availableScopes.filter(Boolean))];
  const scopeOptions = ["all", "workspace", ...availableScopes.filter((scope) => scope !== "workspace")];
  if (availableScopes.length > 1) {
    els.usageScopeControl.hidden = false;
    els.usageScopeSelect.replaceChildren(
      ...scopeOptions.map((value) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = scopeLabel(value);
        return option;
      })
    );
    if (!scopeOptions.includes(state.scopeFilter)) state.scopeFilter = "all";
    els.usageScopeSelect.value = state.scopeFilter;
  } else {
    els.usageScopeControl.hidden = true;
    state.scopeFilter = "all";
  }
}

function renderReport() {
  const report = state.report;
  if (!report) return;

  const visibleRows = filterRows(report.rows, state.modelFilter, state.scopeFilter);
  const dailyRows = buildDailyTimeline(visibleRows, report.startDate, report.endDate);
  const chartRows = buildGranularityTimeline(dailyRows, state.granularity);
  const modelRows = groupModelRows(visibleRows);
  const totals = sumRows(visibleRows);
  const bucketLabel = bucketLabelFor(state.granularity);

  els.usageSourcePill.textContent = `Source: ${report.source === "api" ? "live API" : "fixture"}`;
  els.usageRangePill.textContent = `Range: ${report.startDate} to ${report.endDate}${state.scopeFilter === "all" ? " · All scopes" : ` · ${scopeLabel(state.scopeFilter)}`} · ${granularityLabel(state.granularity)}`;
  els.usageIntro.textContent = report.source === "api"
    ? "Live analytics are normalized on the server so the browser only sees a compact usage model."
    : "Fixture-backed analytics keep the dashboard deterministic for smoke coverage and local development.";

  els.usageRowCount.textContent = `${NUMBER_FORMATTER.format(chartRows.length)} ${bucketLabel}${chartRows.length === 1 ? "" : "s"}`;
  els.usageModelCount.textContent = `${NUMBER_FORMATTER.format(modelRows.length)} model${modelRows.length === 1 ? "" : "s"}`;
  els.usageChartSummary.textContent = buildChartSummary(chartRows, totals, state.granularity);

  renderSummaryCards(totals, chartRows.length, modelRows.length, report);
  renderUsageChart(chartRows, totals, state.granularity);
  renderModelRows(modelRows);
  updateEmptyState(visibleRows.length === 0);
  updateRangeMetadata(report, visibleRows.length, modelRows.length, chartRows.length);
}

function renderSummaryCards(totals, bucketCount, modelCount, report) {
  const cards = [
    { key: "input", label: "Input", value: formatTokens(totals.inputTokens), note: `${bucketCount} ${bucketLabelFor(state.granularity)}${bucketCount === 1 ? "" : "s"} in range` },
    { key: "cached-input", label: "Cached input", value: formatTokens(totals.cachedInputTokens), note: "Prompt caching contribution" },
    { key: "output", label: "Output", value: formatTokens(totals.outputTokens), note: `${modelCount} model${modelCount === 1 ? "" : "s"} represented` },
    { key: "total", label: "Total", value: formatTokens(totals.totalTokens), note: `${report.availableScopes.length ? report.availableScopes.length : 1} scope${report.availableScopes.length === 1 ? "" : "s"} available` }
  ];

  els.usageSummaryCards.replaceChildren(
    ...cards.map((card) => {
      const article = document.createElement("article");
      article.className = "summary-card";
      article.dataset.summaryKey = card.key;
      article.innerHTML = `
        <span class="summary-label">${escapeHtml(card.label)}</span>
        <span class="summary-value">${escapeHtml(card.value)}</span>
        <span class="summary-note">${escapeHtml(card.note)}</span>
      `;
      return article;
    })
  );
}

function renderUsageChart(rows, totals, granularity) {
  const svg = els.usageDailyTimeline;
  const empty = rows.length === 0;
  const zeroBucketCount = rows.filter((row) => row.totalTokens === 0).length;

  svg.replaceChildren();
  svg.dataset.bucketCount = String(rows.length);
  svg.dataset.granularity = granularity;
  svg.dataset.totalTokens = String(totals.totalTokens);
  svg.dataset.zeroBucketCount = String(zeroBucketCount);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-labelledby", "usageChartTitle usageChartSummary");

  if (empty) return;

  const width = 1000;
  const height = 320;
  const margins = { top: 20, right: 24, bottom: 56, left: 72 };
  const plotWidth = width - margins.left - margins.right;
  const plotHeight = height - margins.top - margins.bottom;
  const maxTotal = Math.max(...rows.map((row) => row.totalTokens), 1);
  const xStep = rows.length > 1 ? plotWidth / (rows.length - 1) : 0;
  const points = rows.map((row, index) => {
    const x = rows.length > 1 ? margins.left + (index * xStep) : margins.left + plotWidth / 2;
    return {
      x,
      input: row.inputTokens,
      cached: row.inputTokens + row.cachedInputTokens,
      total: row.totalTokens,
      label: formatBucketAxisLabel(row, granularity)
    };
  });

  const areaSets = buildStackedSeriesPoints(points, maxTotal, margins.top, plotHeight);
  const tickValues = buildTickValues(maxTotal);

  const fragment = document.createDocumentFragment();
  fragment.appendChild(createSvgEl("title", { id: "usageChartTitle" }, `Stacked token usage over time`));
  fragment.appendChild(createSvgEl("desc", {
    id: "usageChartDesc"
  }, `${granularityLabel(granularity)} stacked area chart across ${rows.length} buckets. Total usage ${formatTokens(totals.totalTokens)}.`));
  fragment.appendChild(createSvgEl("rect", {
    x: "0",
    y: "0",
    width: String(width),
    height: String(height),
    rx: "24",
    class: "usage-chart-backdrop"
  }));

  for (const tick of tickValues) {
    const y = margins.top + plotHeight - (tick.ratio * plotHeight);
    fragment.appendChild(createSvgEl("line", {
      x1: String(margins.left),
      y1: String(y),
      x2: String(width - margins.right),
      y2: String(y),
      class: tick.ratio === 0 ? "usage-chart-baseline" : "usage-chart-grid"
    }));
    fragment.appendChild(createSvgEl("text", {
      x: String(margins.left - 12),
      y: String(y + 4),
      class: "usage-chart-axis-label usage-chart-y-label"
    }, formatTokens(tick.value)));
  }

  fragment.appendChild(createSvgEl("path", {
    d: buildAreaPath(areaSets.input.top, areaSets.input.bottom),
    class: "usage-area usage-area-input"
  }));
  fragment.appendChild(createSvgEl("path", {
    d: buildAreaPath(areaSets.cached.top, areaSets.cached.bottom),
    class: "usage-area usage-area-cached"
  }));
  fragment.appendChild(createSvgEl("path", {
    d: buildAreaPath(areaSets.output.top, areaSets.output.bottom),
    class: "usage-area usage-area-output"
  }));
  fragment.appendChild(createSvgEl("path", {
    d: buildLinePath(areaSets.total),
    class: "usage-total-line"
  }));

  points.forEach((point, index) => {
    if (!shouldShowBucketLabel(index, points.length)) return;
    fragment.appendChild(createSvgEl("text", {
      x: String(point.x),
      y: String(height - 18),
      class: "usage-chart-axis-label usage-chart-x-label",
      "text-anchor": "middle"
    }, point.label));
  });

  fragment.appendChild(createSvgEl("line", {
    x1: String(margins.left),
    y1: String(margins.top + plotHeight),
    x2: String(width - margins.right),
    y2: String(margins.top + plotHeight),
    class: "usage-chart-baseline"
  }));

  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.appendChild(fragment);
}

function renderModelRows(rows) {
  const totalAcrossModels = rows.reduce((sum, item) => sum + item.totalTokens, 0) || 1;
  const maxTotal = rows.reduce((max, row) => Math.max(max, row.totalTokens), 1);
  els.usageModelRows.replaceChildren(
    ...rows.map((row) => {
      const article = document.createElement("article");
      article.className = "usage-model-row";
      article.dataset.model = row.model;
      article.innerHTML = `
        <div class="usage-model-name">
          <strong>${escapeHtml(row.model)}</strong>
          <span>${escapeHtml(row.rowCount)} daily row${row.rowCount === 1 ? "" : "s"}</span>
        </div>
        <div>
          <div class="usage-model-bar" aria-hidden="true">
            <div class="usage-model-fill" style="width: ${Math.max(4, Math.round((row.totalTokens / maxTotal) * 100))}%"></div>
          </div>
          <div class="usage-bar-meta">
            <span class="usage-metric">Input ${formatTokens(row.inputTokens)}</span>
            <span class="usage-metric">Cached ${formatTokens(row.cachedInputTokens)}</span>
            <span class="usage-metric">Output ${formatTokens(row.outputTokens)}</span>
          </div>
        </div>
        <div class="usage-model-stats">
          <span class="usage-metric">${formatTokens(row.totalTokens)} total</span>
          <span class="usage-metric">${percentOfRow(row.totalTokens, totalAcrossModels)} share</span>
        </div>
      `;
      return article;
    })
  );
}

function updateEmptyState(isEmpty) {
  els.usageDailyScroll.hidden = isEmpty;
  els.usageModelRows.hidden = isEmpty;
  els.usageEmptyState.hidden = !isEmpty;
  els.usageErrorState.hidden = true;
}

function updateRangeMetadata(report, rowCount, modelCount, bucketCount) {
  els.usageIntro.dataset.rowCount = String(rowCount);
  els.usageIntro.dataset.modelCount = String(modelCount);
  els.usageChartSummary.dataset.bucketCount = String(bucketCount);
  if (state.scopeFilter !== "all" && report.scopeTotals?.length) {
    const selectedScope = report.scopeTotals.find((entry) => entry.scopeType === state.scopeFilter);
    els.usageRangePill.textContent = `Range: ${report.startDate} to ${report.endDate} · ${selectedScope?.scopeLabel || scopeLabel(state.scopeFilter)} · ${granularityLabel(state.granularity)}`;
  }
}

function updateGranularityControl() {
  for (const button of granularityButtons) {
    const active = String(button.dataset.granularity || DEFAULT_GRANULARITY) === state.granularity;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  if (els.usageGranularityControl) {
    els.usageGranularityControl.dataset.granularity = state.granularity;
  }
}

function updateLoadingState() {
  els.usageLoadingState.hidden = !state.loading;
  els.refreshButton.disabled = state.loading;
  els.usageRetryButton.disabled = state.loading;
  if (state.loading) {
    els.usageErrorState.hidden = true;
    els.usageEmptyState.hidden = true;
  }
}

function showError(error) {
  state.loading = false;
  state.error = error?.message || String(error || "Unknown error");
  els.usageErrorMessage.textContent = state.error;
  els.usageErrorState.hidden = false;
  els.usageEmptyState.hidden = true;
  els.usageDailyScroll.hidden = true;
  els.usageModelRows.hidden = true;
  updateLoadingState();
}

function normalizeReport(payload, { startDate, endDate }) {
  const rows = Array.isArray(payload.rows) ? payload.rows : [];
  const normalizedRows = rows.map((row) => ({
    date: String(row.date || "").slice(0, 10),
    scopeType: String(row.scopeType || "workspace"),
    scopeId: String(row.scopeId || ""),
    scopeLabel: String(row.scopeLabel || "Workspace"),
    model: String(row.model || "Unknown model"),
    inputTokens: Number(row.inputTokens || 0),
    cachedInputTokens: Number(row.cachedInputTokens || 0),
    outputTokens: Number(row.outputTokens || 0),
    totalTokens: Number(row.totalTokens || 0)
  }));

  return {
    ...payload,
    rows: normalizedRows,
    availableModels: Array.isArray(payload.availableModels) ? payload.availableModels : unique(normalizedRows.map((row) => row.model)),
    availableScopes: Array.isArray(payload.availableScopes) ? payload.availableScopes : unique(normalizedRows.map((row) => row.scopeType)),
    startDate: normalizeDateInput(payload.startDate || startDate, DEFAULT_START_DATE),
    endDate: normalizeDateInput(payload.endDate || endDate, todayDateString())
  };
}

function filterRows(rows, modelFilter, scopeFilter) {
  return rows.filter((row) => {
    if (modelFilter && row.model !== modelFilter) return false;
    if (scopeFilter === "all") return true;
    if (scopeFilter && row.scopeType !== scopeFilter) return false;
    return true;
  });
}

function buildDailyTimeline(rows, startDate, endDate) {
  const dayMap = new Map();
  for (const row of rows) {
    const key = row.date;
    const current = dayMap.get(key) || {
      date: key,
      inputTokens: 0,
      cachedInputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      rowCount: 0,
      models: new Set(),
      hasData: false
    };
    current.inputTokens += row.inputTokens;
    current.cachedInputTokens += row.cachedInputTokens;
    current.outputTokens += row.outputTokens;
    current.totalTokens += row.totalTokens;
    current.rowCount += 1;
    current.models.add(row.model);
    current.hasData = true;
    dayMap.set(key, current);
  }

  const start = parseUtcDateKey(startDate) || parseUtcDateKey(DEFAULT_START_DATE);
  const end = parseUtcDateKey(endDate) || parseUtcDateKey(todayDateString());
  if (!start || !end) return [];

  const first = start <= end ? start : end;
  const last = start <= end ? end : start;
  const timeline = [];

  for (let cursor = new Date(first.getTime()); cursor <= last; cursor = addUtcDays(cursor, 1)) {
    const key = formatIsoDate(cursor);
    const current = dayMap.get(key);
    timeline.push({
      date: key,
      inputTokens: current?.inputTokens || 0,
      cachedInputTokens: current?.cachedInputTokens || 0,
      outputTokens: current?.outputTokens || 0,
      totalTokens: current?.totalTokens || 0,
      rowCount: current?.rowCount || 0,
      hasData: Boolean(current)
    });
  }

  return timeline;
}

function buildGranularityTimeline(dailyRows, granularity) {
  if (!dailyRows.length) return [];

  const bucketMap = new Map();
  for (const row of dailyRows) {
    const date = parseUtcDateKey(row.date);
    if (!date) continue;
    const bucketStart = startOfGranularity(date, granularity);
    const key = formatIsoDate(bucketStart);
    const current = bucketMap.get(key) || {
      bucketStart: key,
      inputTokens: 0,
      cachedInputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      rowCount: 0,
      dayCount: 0,
      hasData: false
    };

    current.inputTokens += row.inputTokens;
    current.cachedInputTokens += row.cachedInputTokens;
    current.outputTokens += row.outputTokens;
    current.totalTokens += row.totalTokens;
    current.rowCount += row.rowCount;
    current.dayCount += 1;
    current.hasData = current.hasData || row.hasData;
    bucketMap.set(key, current);
  }

  const firstBucket = startOfGranularity(parseUtcDateKey(dailyRows[0].date), granularity);
  const lastBucket = startOfGranularity(parseUtcDateKey(dailyRows[dailyRows.length - 1].date), granularity);
  const timeline = [];

  for (let cursor = new Date(firstBucket.getTime()); cursor <= lastBucket; cursor = addGranularity(cursor, granularity)) {
    const key = formatIsoDate(cursor);
    const current = bucketMap.get(key);
    timeline.push({
      bucketStart: key,
      inputTokens: current?.inputTokens || 0,
      cachedInputTokens: current?.cachedInputTokens || 0,
      outputTokens: current?.outputTokens || 0,
      totalTokens: current?.totalTokens || 0,
      rowCount: current?.rowCount || 0,
      dayCount: current?.dayCount || 0,
      hasData: Boolean(current),
      label: formatBucketAxisLabelFromDate(cursor, granularity)
    });
  }

  return timeline;
}

function groupModelRows(rows) {
  const modelMap = new Map();
  for (const row of rows) {
    const current = modelMap.get(row.model) || {
      model: row.model,
      inputTokens: 0,
      cachedInputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      rowCount: 0
    };
    current.inputTokens += row.inputTokens;
    current.cachedInputTokens += row.cachedInputTokens;
    current.outputTokens += row.outputTokens;
    current.totalTokens += row.totalTokens;
    current.rowCount += 1;
    modelMap.set(row.model, current);
  }
  return [...modelMap.values()].sort((left, right) => right.totalTokens - left.totalTokens || left.model.localeCompare(right.model));
}

function sumRows(rows) {
  return rows.reduce((accumulator, row) => {
    accumulator.inputTokens += row.inputTokens;
    accumulator.cachedInputTokens += row.cachedInputTokens;
    accumulator.outputTokens += row.outputTokens;
    accumulator.totalTokens += row.totalTokens;
    return accumulator;
  }, {
    inputTokens: 0,
    cachedInputTokens: 0,
    outputTokens: 0,
    totalTokens: 0
  });
}

function buildStackedSeriesPoints(points, maxTotal, topOffset, plotHeight) {
  const scaleY = (value) => topOffset + plotHeight - (value / maxTotal) * plotHeight;
  const zero = points.map((point) => ({ x: point.x, y: scaleY(0) }));
  const inputTop = points.map((point) => ({ x: point.x, y: scaleY(point.input) }));
  const cachedTop = points.map((point) => ({ x: point.x, y: scaleY(point.cached) }));
  const totalTop = points.map((point) => ({ x: point.x, y: scaleY(point.total) }));

  return {
    input: {
      top: inputTop,
      bottom: zero
    },
    cached: {
      top: cachedTop,
      bottom: inputTop
    },
    output: {
      top: totalTop,
      bottom: cachedTop
    },
    total: totalTop
  };
}

function buildAreaPath(topPoints, bottomPoints) {
  if (!topPoints.length) return "";

  let d = `M ${formatPoint(bottomPoints[0])} L ${formatPoint(topPoints[0])}`;
  for (let index = 1; index < topPoints.length; index += 1) {
    d += ` L ${formatPoint(topPoints[index])}`;
  }
  for (let index = bottomPoints.length - 1; index >= 0; index -= 1) {
    d += ` L ${formatPoint(bottomPoints[index])}`;
  }
  d += " Z";
  return d;
}

function buildLinePath(points) {
  if (!points.length) return "";
  let d = `M ${formatPoint(points[0])}`;
  for (let index = 1; index < points.length; index += 1) {
    d += ` L ${formatPoint(points[index])}`;
  }
  return d;
}

function buildTickValues(maxTotal) {
  const values = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
    ratio,
    value: Math.round(maxTotal * ratio)
  }));
  return values;
}

function shouldShowBucketLabel(index, total) {
  if (total <= 12) return true;
  const step = Math.max(2, Math.ceil(total / 6));
  return index === 0 || index === total - 1 || index % step === 0;
}

function buildChartSummary(rows, totals, granularity) {
  if (!rows.length) return "No usage buckets are available for the selected filters.";
  const start = rows[0].bucketStart;
  const end = rows[rows.length - 1].bucketStart;
  return `${NUMBER_FORMATTER.format(rows.length)} ${granularityLabel(granularity)} bucket${rows.length === 1 ? "" : "s"} from ${formatDateRange(start, end)} with ${formatTokens(totals.totalTokens)} total tokens.`;
}

function formatBucketAxisLabel(row, granularity) {
  return formatBucketAxisLabelFromDate(parseUtcDateKey(row.bucketStart), granularity);
}

function formatBucketAxisLabelFromDate(date, granularity) {
  if (!date) return "";
  if (granularity === "month") return MONTH_LABEL_FORMATTER.format(date);
  return SHORT_DATE_FORMATTER.format(date);
}

function bucketLabelFor(granularity) {
  return granularity === "month" ? "month bucket" : granularity === "week" ? "week bucket" : "day bucket";
}

function granularityLabel(granularity) {
  if (granularity === "week") return "Weekly";
  if (granularity === "month") return "Monthly";
  return "Daily";
}

function formatDateRange(startDate, endDate) {
  const start = parseUtcDateKey(startDate);
  const end = parseUtcDateKey(endDate);
  if (!start || !end) return `${startDate} to ${endDate}`;
  return `${FULL_DATE_FORMATTER.format(start)} to ${FULL_DATE_FORMATTER.format(end)}`;
}

function startOfGranularity(date, granularity) {
  if (!date) return null;
  if (granularity === "month") {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
  }
  if (granularity === "week") {
    const utcDay = date.getUTCDay();
    const offset = (utcDay + 6) % 7;
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - offset));
  }
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function addGranularity(date, granularity) {
  if (granularity === "month") {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
  }
  if (granularity === "week") {
    return addUtcDays(date, 7);
  }
  return addUtcDays(date, 1);
}

function createSvgEl(tagName, attributes = {}, textContent = "") {
  const node = document.createElementNS(SVG_NS, tagName);
  for (const [key, value] of Object.entries(attributes)) {
    node.setAttribute(key, value);
  }
  if (textContent) node.textContent = textContent;
  return node;
}

function formatPoint(point) {
  return `${point.x.toFixed(2)} ${point.y.toFixed(2)}`;
}

function percentOfRow(value, total) {
  if (!total) return "0%";
  return `${Math.round((value / total) * 100)}%`;
}

function formatTokens(value) {
  return TOKEN_FORMATTER.format(Math.round(Number(value || 0)));
}

function normalizeDateInput(value, fallback) {
  const text = String(value || "").trim();
  if (!text) return fallback;
  const parsed = parseUtcDateKey(text);
  if (!parsed) return fallback;
  return formatIsoDate(parsed);
}

function todayDateString() {
  return new Date().toISOString().slice(0, 10);
}

function parseUtcDateKey(value) {
  const text = String(value || "").trim();
  if (!text) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (match) {
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    if (!Number.isNaN(date.getTime())) return date;
  }
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()));
}

function formatIsoDate(date) {
  return date.toISOString().slice(0, 10);
}

function addUtcDays(date, days) {
  return new Date(date.getTime() + days * DAY_MS);
}

function scopeLabel(value) {
  if (value === "all") return "All scopes";
  return value === "user" ? "Users" : "Workspace";
}

function unique(values) {
  return [...new Set(values.filter(Boolean))].sort();
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&": return "&amp;";
      case "<": return "&lt;";
      case ">": return "&gt;";
      case '"': return "&quot;";
      case "'": return "&#39;";
      default: return character;
    }
  });
}
