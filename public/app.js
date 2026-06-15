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
const sessionExplorerApi = globalThis.CodexSessionExplorer;

const els = {
  refreshButton: document.getElementById("refreshButton"),
  usageIntro: document.getElementById("usageIntro"),
  usageSourcePill: document.getElementById("usageSourcePill"),
  usageRangePill: document.getElementById("usageRangePill"),
  usageStartDate: document.getElementById("usageStartDate"),
  usageEndDate: document.getElementById("usageEndDate"),
  usageModelSelect: document.getElementById("usageModelSelect"),
  usageOriginatorSelect: document.getElementById("usageOriginatorSelect"),
  usageSourcePath: document.getElementById("usageSourcePath"),
  usageSummaryCards: document.getElementById("usageSummaryCards"),
  usageRowCount: document.getElementById("usageRowCount"),
  usageSessionCount: document.getElementById("usageSessionCount"),
  usageChartSummary: document.getElementById("usageChartSummary"),
  usageDailyScroll: document.getElementById("usageDailyScroll"),
  usageDailyTimeline: document.getElementById("usageDailyTimeline"),
  usageEmptyState: document.getElementById("usageEmptyState"),
  usageErrorState: document.getElementById("usageErrorState"),
  usageErrorMessage: document.getElementById("usageErrorMessage"),
  usageLoadingState: document.getElementById("usageLoadingState"),
  usageRetryButton: document.getElementById("usageRetryButton"),
  usageExplorerPanel: document.getElementById("usageExplorerPanel"),
  usageExplorerSummary: document.getElementById("usageExplorerSummary"),
  usageExplorerWindow: document.getElementById("usageExplorerWindow"),
  usageExplorerMonthCount: document.getElementById("usageExplorerMonthCount"),
  usageExplorerDayCount: document.getElementById("usageExplorerDayCount"),
  usageExplorerMonths: document.getElementById("usageExplorerMonths"),
  usageExplorerDays: document.getElementById("usageExplorerDays"),
  usageModelRows: document.getElementById("usageModelRows"),
  usageModelCount: document.getElementById("usageModelCount"),
  usageSessionRows: document.getElementById("usageSessionRows"),
  usageSourceCount: document.getElementById("usageSourceCount"),
  usageGranularityControl: document.getElementById("usageGranularityControl")
};

const granularityButtons = [...document.querySelectorAll("[data-granularity]")];
let pendingLoad = 0;
let activeRequestId = 0;

const state = {
  report: null,
  loading: false,
  error: "",
  modelFilter: "",
  originatorFilter: "",
  sourcePathFilter: "",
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
els.usageOriginatorSelect.addEventListener("change", () => {
  state.originatorFilter = els.usageOriginatorSelect.value;
  renderReport();
});
els.usageSourcePath.addEventListener("input", () => {
  state.sourcePathFilter = els.usageSourcePath.value;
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
els.refreshButton.addEventListener("click", () => loadReport({ refreshSource: true }));
els.usageRetryButton.addEventListener("click", () => loadReport({ refreshSource: true }));
updateGranularityControl();
loadReport().catch((error) => showError(error));

const autoRefreshTimer = setInterval(() => {
  if (document.hidden) return;
  loadReport().catch(() => {});
}, 60000);
autoRefreshTimer.unref?.();

function queueLoad() {
  clearTimeout(pendingLoad);
  pendingLoad = setTimeout(() => {
    loadReport();
  }, 150);
}

async function loadReport({ refreshSource = false } = {}) {
  const requestId = ++activeRequestId;
  const startDate = normalizeDateInput(els.usageStartDate.value, DEFAULT_START_DATE);
  const endDate = normalizeDateInput(els.usageEndDate.value, todayDateString());

  state.loading = true;
  state.error = "";
  updateLoadingState();

  try {
    const { url, init } = buildUsageRequest({
      startDate,
      endDate,
      refreshSource
    });
    const response = await fetch(url, init);
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload?.error?.message || payload?.message || `HTTP ${response.status}`);
    }

    if (requestId !== activeRequestId) return;
    state.report = normalizeReport(payload, { startDate, endDate });
    state.loading = false;
    state.error = "";
    populateControls(state.report);
    renderReport();
  } catch (error) {
    if (requestId !== activeRequestId) return;
    showError(error);
  } finally {
    if (requestId === activeRequestId) {
      state.loading = false;
      updateLoadingState();
    }
  }
}

function buildUsageRequest({ startDate, endDate, refreshSource }) {
  const url = new URL(refreshSource ? "/api/codex/usage/refresh" : "/api/codex/usage", window.location.origin);
  url.searchParams.set("startDate", startDate);
  url.searchParams.set("endDate", endDate);
  if (state.modelFilter) url.searchParams.set("model", state.modelFilter);
  if (state.originatorFilter) url.searchParams.set("originator", state.originatorFilter);
  if (state.sourcePathFilter) url.searchParams.set("sourcePath", state.sourcePathFilter);
  return {
    url,
    init: refreshSource
      ? { method: "POST", cache: "no-store" }
      : { cache: "no-store" }
  };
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

  const selectedOriginator = state.originatorFilter;
  const originatorOptions = ["", ...report.availableOriginators];
  els.usageOriginatorSelect.replaceChildren(
    ...originatorOptions.map((value) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value ? value : "All origins";
      return option;
    })
  );
  els.usageOriginatorSelect.value = selectedOriginator && originatorOptions.includes(selectedOriginator) ? selectedOriginator : "";
  state.originatorFilter = els.usageOriginatorSelect.value;

  if (els.usageSourcePath) {
    els.usageSourcePath.value = state.sourcePathFilter;
  }
}

function renderReport() {
  const report = state.report;
  if (!report) return;

  const visibleRows = filterRows(report.rows, state.modelFilter, state.originatorFilter, state.sourcePathFilter);
  const dailyRows = buildDailyTimeline(visibleRows, report.startDate, report.endDate);
  const chartRows = buildGranularityTimeline(dailyRows, state.granularity);
  const modelRows = groupModelRows(visibleRows);
  const totals = sumRows(visibleRows);
  const sessions = sortSessions(visibleRows);
  const explorer = sessionExplorerApi.buildSessionExplorer(visibleRows, dailyRows);
  const bucketLabel = bucketLabelFor(state.granularity);

  els.usageSourcePill.textContent = `Source: ${report.source === "api" ? "live API" : "local session ledger"}`;
  els.usageRangePill.textContent = `Range: ${report.startDate} to ${report.endDate} · ${granularityLabel(state.granularity)} · ${NUMBER_FORMATTER.format(sessions.length)} session${sessions.length === 1 ? "" : "s"}`;
  els.usageIntro.textContent = report.source === "api"
    ? "Live analytics are still available, but the dashboard now defaults to the local session ledger."
    : "Completed Codex session logs are ingested locally, deduplicated in SQLite, and rolled up in the browser.";

  els.usageRowCount.textContent = `${NUMBER_FORMATTER.format(chartRows.length)} ${bucketLabel}${chartRows.length === 1 ? "" : "s"}`;
  if (els.usageSessionCount) {
    els.usageSessionCount.textContent = `${NUMBER_FORMATTER.format(sessions.length)} session${sessions.length === 1 ? "" : "s"}`;
  }
  els.usageModelCount.textContent = `${NUMBER_FORMATTER.format(modelRows.length)} model${modelRows.length === 1 ? "" : "s"}`;
  if (els.usageSourceCount) {
    els.usageSourceCount.textContent = `${NUMBER_FORMATTER.format(report.availableOriginators?.length || 0)} originator${(report.availableOriginators?.length || 0) === 1 ? "" : "s"}`;
  }
  els.usageChartSummary.textContent = buildChartSummary(chartRows, totals, state.granularity, sessions.length);

  renderSummaryCards(totals, chartRows.length, modelRows.length, report);
  renderUsageChart(chartRows, totals, state.granularity);
  renderSessionExplorer(explorer);
  renderModelRows(modelRows);
  renderSessionRows(sessions);
  updateEmptyState(visibleRows.length === 0);
  updateRangeMetadata(report, visibleRows.length, modelRows.length, chartRows.length, sessions.length);
}

function renderSummaryCards(totals, bucketCount, modelCount, report) {
  const cards = [
    { key: "input", label: "Input", value: formatTokens(totals.inputTokens), note: `${bucketCount} ${bucketLabelFor(state.granularity)}${bucketCount === 1 ? "" : "s"} in range` },
    { key: "cached-input", label: "Cached input", value: formatTokens(totals.cachedInputTokens), note: "Prompt caching contribution" },
    { key: "output", label: "Output", value: formatTokens(totals.outputTokens), note: `${modelCount} model${modelCount === 1 ? "" : "s"} represented` },
    { key: "total", label: "Total", value: formatTokens(totals.totalTokens), note: `${report.availableOriginators?.length || 0} originator${(report.availableOriginators?.length || 0) === 1 ? "" : "s"} available` }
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

function renderSessionRows(rows) {
  if (!els.usageSessionRows) return;
  const totalAcrossSessions = rows.reduce((sum, item) => sum + item.totalTokens, 0) || 1;
  els.usageSessionRows.replaceChildren(
    ...rows.map((row) => {
      const article = document.createElement("article");
      article.className = "usage-session-card";
      article.dataset.sessionId = row.sessionId;
      article.innerHTML = `
        <div class="usage-session-heading">
          <div>
            <strong>${escapeHtml(row.model)}</strong>
            <span>${escapeHtml(formatDateTimeRow(row))}</span>
          </div>
          <span class="usage-metric">${formatTokens(row.totalTokens)} total</span>
        </div>
        <div class="usage-session-meta">
          <span><strong>Origin:</strong> ${escapeHtml(row.originator || "unknown")}</span>
          <span><strong>Source:</strong> ${escapeHtml(row.sourcePath || row.sessionId)}</span>
        </div>
        <div class="usage-session-meta">
          <span><strong>CWD:</strong> ${escapeHtml(truncateMiddle(row.cwd || "", 72))}</span>
          <span><strong>Duration:</strong> ${escapeHtml(formatDuration(row.durationMs))}</span>
        </div>
        <div class="usage-session-bar" aria-hidden="true">
          <div class="usage-session-fill" style="width: ${Math.max(8, Math.round((row.totalTokens / totalAcrossSessions) * 100))}%"></div>
        </div>
        <div class="usage-bar-meta">
          <span class="usage-metric">Input ${formatTokens(row.inputTokens)}</span>
          <span class="usage-metric">Cached ${formatTokens(row.cachedInputTokens)}</span>
          <span class="usage-metric">Output ${formatTokens(row.outputTokens)}</span>
        </div>
      `;
      return article;
    })
  );
}

function renderSessionExplorer(explorer) {
  if (!els.usageExplorerMonths || !els.usageExplorerDays) return;

  els.usageExplorerMonthCount.textContent = `${NUMBER_FORMATTER.format(explorer.months.length)} month${explorer.months.length === 1 ? "" : "s"}`;
  els.usageExplorerDayCount.textContent = `${NUMBER_FORMATTER.format(explorer.days.length)} day${explorer.days.length === 1 ? "" : "s"}`;
  els.usageExplorerWindow.textContent = explorer.window
    ? `Densest ${explorer.window.length}-day window: ${formatDateRange(explorer.window.startDate, explorer.window.endDate)} · ${NUMBER_FORMATTER.format(explorer.window.sessionCount)} session${explorer.window.sessionCount === 1 ? "" : "s"}`
    : "No session window available for the selected range.";
  if (els.usageExplorerSummary) {
    els.usageExplorerSummary.textContent = explorer.totalSessions
      ? `Review the busiest session periods from ${NUMBER_FORMATTER.format(explorer.totalSessions)} visible session${explorer.totalSessions === 1 ? "" : "s"}.`
      : "No visible sessions match the current filters.";
  }

  els.usageExplorerMonths.replaceChildren(
    ...explorer.months.map((entry) => {
      const button = createExplorerButton({
        label: formatMonthKey(entry.key),
        detail: `${NUMBER_FORMATTER.format(entry.count)} session${entry.count === 1 ? "" : "s"}`,
        type: "month",
        value: entry.key,
        ariaLabel: `Show ${formatMonthKey(entry.key)}`
      });
      return button;
    })
  );

  els.usageExplorerDays.replaceChildren(
    ...explorer.days.map((entry) => {
      const button = createExplorerButton({
        label: formatDayKey(entry.key),
        detail: `${NUMBER_FORMATTER.format(entry.count)} session${entry.count === 1 ? "" : "s"}`,
        type: "day",
        value: entry.key,
        ariaLabel: `Show ${formatDayKey(entry.key)}`
      });
      return button;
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
          <span>${escapeHtml(row.rowCount)} session${row.rowCount === 1 ? "" : "s"}</span>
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
  if (els.usageSessionRows) els.usageSessionRows.hidden = isEmpty;
  if (els.usageExplorerPanel) els.usageExplorerPanel.hidden = isEmpty;
  els.usageEmptyState.hidden = !isEmpty;
  els.usageErrorState.hidden = true;
}

function updateRangeMetadata(report, rowCount, modelCount, bucketCount, sessionCount) {
  els.usageIntro.dataset.rowCount = String(rowCount);
  els.usageIntro.dataset.modelCount = String(modelCount);
  els.usageChartSummary.dataset.bucketCount = String(bucketCount);
  if (els.usageSessionCount) {
    els.usageSessionCount.dataset.sessionCount = String(sessionCount);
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
    els.usageDailyScroll.hidden = true;
    els.usageModelRows.hidden = true;
    if (els.usageSessionRows) els.usageSessionRows.hidden = true;
    if (els.usageExplorerPanel) els.usageExplorerPanel.hidden = true;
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
  if (els.usageSessionRows) els.usageSessionRows.hidden = true;
  if (els.usageExplorerPanel) els.usageExplorerPanel.hidden = true;
  updateLoadingState();
}

function normalizeReport(payload, { startDate, endDate }) {
  const rows = Array.isArray(payload.rows) ? payload.rows : Array.isArray(payload.sessions) ? payload.sessions : [];
  const normalizedRows = rows.map((row) => ({
    date: String(row.date || "").slice(0, 10),
    sessionId: String(row.sessionId || row.turnId || row.date || ""),
    sourcePath: String(row.sourcePath || ""),
    cwd: String(row.cwd || ""),
    originator: String(row.originator || row.commandType || "unknown"),
    threadSource: String(row.threadSource || ""),
    parentThreadId: String(row.parentThreadId || ""),
    cliVersion: String(row.cliVersion || ""),
    model: String(row.model || "Unknown model"),
    inputTokens: Number(row.inputTokens || 0),
    cachedInputTokens: Number(row.cachedInputTokens || 0),
    outputTokens: Number(row.outputTokens || 0),
    totalTokens: Number(row.totalTokens || 0),
    completedAt: Number(row.completedAt || 0),
    durationMs: Number(row.durationMs || 0),
    timeToFirstTokenMs: Number(row.timeToFirstTokenMs || 0),
    lastMessage: String(row.lastMessage || "")
  }));

  return {
    ...payload,
    rows: normalizedRows,
    availableModels: Array.isArray(payload.availableModels) ? payload.availableModels : unique(normalizedRows.map((row) => row.model)),
    availableOriginators: Array.isArray(payload.availableOriginators) ? payload.availableOriginators : unique(normalizedRows.map((row) => row.originator)),
    availableThreadSources: Array.isArray(payload.availableThreadSources) ? payload.availableThreadSources : unique(normalizedRows.map((row) => row.threadSource)),
    startDate: normalizeDateInput(payload.startDate || startDate, DEFAULT_START_DATE),
    endDate: normalizeDateInput(payload.endDate || endDate, todayDateString())
  };
}

function filterRows(rows, modelFilter, originatorFilter, sourcePathFilter) {
  return rows.filter((row) => {
    if (modelFilter && row.model !== modelFilter) return false;
    if (originatorFilter && row.originator !== originatorFilter) return false;
    if (sourcePathFilter) {
      const haystack = `${row.sourcePath || ""} ${row.cwd || ""} ${row.sessionId || ""}`.toLowerCase();
      if (!haystack.includes(String(sourcePathFilter).toLowerCase())) return false;
    }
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

function sortSessions(rows) {
  return [...rows].sort((left, right) => {
    return Number(right.completedAt || 0) - Number(left.completedAt || 0) ||
      right.date.localeCompare(left.date) ||
      left.sessionId.localeCompare(right.sessionId);
  });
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

function buildChartSummary(rows, totals, granularity, sessionCount) {
  if (!rows.length) return "No usage buckets are available for the selected filters.";
  const start = rows[0].bucketStart;
  const end = rows[rows.length - 1].bucketStart;
  return `${NUMBER_FORMATTER.format(rows.length)} ${granularityLabel(granularity)} bucket${rows.length === 1 ? "" : "s"} from ${formatDateRange(start, end)} across ${NUMBER_FORMATTER.format(sessionCount)} session${sessionCount === 1 ? "" : "s"} with ${formatTokens(totals.totalTokens)} total tokens.`;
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

function formatMonthKey(value) {
  const date = parseUtcDateKey(`${String(value || "").slice(0, 7)}-01`);
  return date ? MONTH_LABEL_FORMATTER.format(date) : String(value || "");
}

function formatDayKey(value) {
  const date = parseUtcDateKey(value);
  return date ? FULL_DATE_FORMATTER.format(date) : String(value || "");
}

function createExplorerButton({ label, detail, type, value, ariaLabel }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "usage-explorer-item";
  button.dataset.rangeType = type;
  button.dataset.rangeValue = value;
  button.setAttribute("aria-label", ariaLabel || label);
  button.innerHTML = `
    <span class="usage-explorer-item-label">${escapeHtml(label)}</span>
    <span class="usage-explorer-item-detail">${escapeHtml(detail)}</span>
  `;
  button.addEventListener("click", () => {
    if (type === "month") {
      setExplorerRangeForMonth(value);
      return;
    }
    setExplorerRangeForDay(value);
  });
  return button;
}

function setExplorerRangeForDay(dayKey) {
  const normalized = normalizeDateInput(dayKey, DEFAULT_START_DATE);
  if (!normalized) return;
  clearTimeout(pendingLoad);
  pendingLoad = 0;
  els.usageStartDate.value = normalized;
  els.usageEndDate.value = normalized;
  loadReport().catch((error) => showError(error));
}

function setExplorerRangeForMonth(monthKey) {
  const normalizedMonth = String(monthKey || "").slice(0, 7);
  const startDate = normalizeDateInput(`${normalizedMonth}-01`, DEFAULT_START_DATE);
  if (!startDate) return;
  const monthDate = parseUtcDateKey(startDate);
  if (!monthDate) return;
  const endDate = formatIsoDate(new Date(Date.UTC(monthDate.getUTCFullYear(), monthDate.getUTCMonth() + 1, 0)));
  clearTimeout(pendingLoad);
  pendingLoad = 0;
  els.usageStartDate.value = startDate;
  els.usageEndDate.value = endDate;
  loadReport().catch((error) => showError(error));
}

function formatDateTimeRow(row) {
  if (!row?.date) return "Unknown date";
  const date = parseUtcDateKey(row.date);
  if (!date) return row.date;
  return `${FULL_DATE_FORMATTER.format(date)} · ${row.sessionId ? truncateMiddle(row.sessionId, 14) : "session"}`;
}

function formatDuration(value) {
  const totalMs = Math.max(0, Number(value || 0));
  if (!totalMs) return "unknown";
  const seconds = Math.round(totalMs / 1000);
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  if (!minutes) return `${seconds}s`;
  return `${minutes}m ${remainder}s`;
}

function truncateMiddle(text, limit) {
  const value = String(text || "");
  if (value.length <= limit) return value;
  const head = Math.max(4, Math.floor((limit - 1) / 2));
  const tail = Math.max(4, limit - head - 1);
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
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
