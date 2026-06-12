const DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC"
});

const NUMBER_FORMATTER = new Intl.NumberFormat(undefined);
const TOKEN_FORMATTER = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
const DEFAULT_START_DATE = "2026-04-01";
const DAY_MS = 24 * 60 * 60 * 1000;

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
  usageDailyScroll: document.getElementById("usageDailyScroll"),
  usageDailyTimeline: document.getElementById("usageDailyTimeline"),
  usageEmptyState: document.getElementById("usageEmptyState"),
  usageErrorState: document.getElementById("usageErrorState"),
  usageErrorMessage: document.getElementById("usageErrorMessage"),
  usageLoadingState: document.getElementById("usageLoadingState"),
  usageRetryButton: document.getElementById("usageRetryButton"),
  usageModelRows: document.getElementById("usageModelRows"),
  usageModelCount: document.getElementById("usageModelCount")
};

const state = {
  report: null,
  loading: false,
  error: "",
  modelFilter: "",
  scopeFilter: "all"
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
els.refreshButton.addEventListener("click", loadReport);
els.usageRetryButton.addEventListener("click", loadReport);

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
  const model = state.modelFilter;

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
  const modelRows = groupModelRows(visibleRows);
  const totals = sumRows(visibleRows);
  const maxDailyTotal = dailyRows.reduce((max, row) => Math.max(max, row.totalTokens), 0) || 1;
  const maxModelTotal = modelRows.reduce((max, row) => Math.max(max, row.totalTokens), 0) || 1;

  els.usageSourcePill.textContent = `Source: ${report.source === "api" ? "live API" : "fixture"}`;
  els.usageRangePill.textContent = `Range: ${report.startDate} to ${report.endDate}${state.scopeFilter === "all" ? " · All scopes" : ` · ${scopeLabel(state.scopeFilter)}`}`;
  els.usageIntro.textContent = report.source === "api"
    ? "Live analytics are normalized on the server so the browser only sees a compact daily usage model."
    : "Fixture-backed analytics keep the dashboard deterministic for smoke coverage and local development.";

  els.usageRowCount.textContent = `${NUMBER_FORMATTER.format(dailyRows.length)} day bucket${dailyRows.length === 1 ? "" : "s"}`;
  els.usageModelCount.textContent = `${NUMBER_FORMATTER.format(modelRows.length)} models`;

  renderSummaryCards(totals, dailyRows.length, modelRows.length, report);
  renderDailyTimeline(dailyRows, maxDailyTotal);
  renderModelRows(modelRows, maxModelTotal);
  updateEmptyState(visibleRows.length === 0);
  updateRangeMetadata(report, visibleRows.length, modelRows.length);
}

function renderSummaryCards(totals, dayCount, modelCount, report) {
  const cards = [
    { key: "input", label: "Input", value: formatTokens(totals.inputTokens), note: `${dayCount} day${dayCount === 1 ? "" : "s"} in range` },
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

function renderDailyTimeline(rows, maxTotal) {
  els.usageDailyTimeline.replaceChildren(
    ...rows.map((row) => {
      const article = document.createElement("article");
      article.className = "usage-day-bucket";
      article.dataset.date = row.date;
      article.dataset.totalTokens = String(row.totalTokens);
      article.dataset.hasData = String(Boolean(row.hasData));
      const barHeight = row.totalTokens > 0 ? Math.max(8, Math.round((row.totalTokens / maxTotal) * 100)) : 0;
      const segments = row.totalTokens > 0 ? buildSegments(row) : "";
      article.innerHTML = `
        <div class="usage-day-total">${escapeHtml(formatTokens(row.totalTokens))}</div>
        <div class="usage-day-bar-shell" aria-hidden="true">
          <div class="usage-day-bar ${row.totalTokens === 0 ? "is-empty" : ""}" style="height: ${barHeight}%">${segments}</div>
        </div>
        <div class="usage-day-axis">
          <strong>${escapeHtml(formatDate(row.date))}</strong>
          <span>${row.hasData ? `${formatTokens(row.rowCount)} row${row.rowCount === 1 ? "" : "s"}` : "No usage"}</span>
        </div>
      `;
      return article;
    })
  );
}

function renderModelRows(rows, maxTotal) {
  const totalAcrossModels = rows.reduce((sum, item) => sum + item.totalTokens, 0) || 1;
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
  els.usageDailyTimeline.hidden = false;
  els.usageModelRows.hidden = isEmpty;
  els.usageEmptyState.hidden = !isEmpty;
  els.usageErrorState.hidden = true;
}

function updateRangeMetadata(report, rowCount, modelCount) {
  els.usageIntro.dataset.rowCount = String(rowCount);
  els.usageIntro.dataset.modelCount = String(modelCount);
  if (state.scopeFilter !== "all" && report.scopeTotals?.length) {
    const selectedScope = report.scopeTotals.find((entry) => entry.scopeType === state.scopeFilter);
    els.usageRangePill.textContent = `Range: ${report.startDate} to ${report.endDate} · ${selectedScope?.scopeLabel || scopeLabel(state.scopeFilter)}`;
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
  els.usageDailyTimeline.hidden = true;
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

function buildSegments(row) {
  const rowTotal = Math.max(1, row.totalTokens);
  const inputWidth = Math.max(0, Math.round((row.inputTokens / rowTotal) * 100));
  const cachedWidth = Math.max(0, Math.round((row.cachedInputTokens / rowTotal) * 100));
  const outputWidth = Math.max(0, Math.round((row.outputTokens / rowTotal) * 100));
  const widths = [inputWidth, cachedWidth, outputWidth];
  const totalWidth = widths.reduce((sum, value) => sum + value, 0);
  const adjustedInput = inputWidth + Math.max(0, 100 - totalWidth);
  return [
    `<span class="usage-segment input" style="width: ${adjustedInput}%"></span>`,
    `<span class="usage-segment cached" style="width: ${cachedWidth}%"></span>`,
    `<span class="usage-segment output" style="width: ${outputWidth}%"></span>`
  ].join("");
}

function percentOfRow(value, total) {
  if (!total) return "0%";
  return `${Math.round((value / total) * 100)}%`;
}

function formatTokens(value) {
  return TOKEN_FORMATTER.format(Math.round(Number(value || 0)));
}

function formatDate(value) {
  const date = parseUtcDateKey(value);
  if (!date) return value;
  return DATE_FORMATTER.format(date);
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
