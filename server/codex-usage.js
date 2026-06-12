const fsSync = require("node:fs");
const fs = require("node:fs/promises");
const path = require("node:path");
const { createCodexSessionStore, DEFAULT_SESSION_ROOT } = require("./codex-session-ledger");
const { codexUsageDashboardFixture } = require("./codex-usage-fixture");

const DEFAULT_USAGE_START_DATE = "2026-04-01";
const DEFAULT_USAGE_BUCKET_WIDTH = "day";
const DEFAULT_USAGE_SOURCE = "auto";

async function buildCodexUsageReport({
  workspaceId,
  startDate = DEFAULT_USAGE_START_DATE,
  endDate,
  model = "",
  bucketWidth = DEFAULT_USAGE_BUCKET_WIDTH,
  apiKey = "",
  baseUrl = "https://api.chatgpt.com/v1/analytics/codex",
  fixturePath = "",
  usageSource = DEFAULT_USAGE_SOURCE,
  sessionRoot = process.env.CODEX_SESSION_LOG_ROOT || DEFAULT_SESSION_ROOT,
  dbPath = process.env.CODEX_USAGE_DB_PATH || ""
}) {
  const normalizedStartDate = normalizeDateString(startDate, DEFAULT_USAGE_START_DATE);
  const normalizedEndDate = normalizeDateString(endDate, isoToday());
  const normalizedModel = String(model || "").trim();
  const normalizedWorkspaceId = String(workspaceId || "").trim();
  const normalizedSessionRoot = resolveSessionRoot({ fixturePath, sessionRoot });

  let payload;
  let source = "fixture";

  const shouldUseApi = apiKey && normalizedWorkspaceId && (usageSource === "api" || (usageSource === "auto" && !fixturePath));
  if (usageSource === "api" && !shouldUseApi) {
    throw new Error("Codex usage analytics require an API key and workspace id when usageSource is set to api.");
  }

  if (shouldUseApi) {
    source = "api";
    payload = await fetchRemoteUsageReport({
      workspaceId: normalizedWorkspaceId,
      startDate: normalizedStartDate,
      endDate: normalizedEndDate,
      model: normalizedModel,
      bucketWidth,
      apiKey,
      baseUrl
    });
  } else if (looksLikeLegacyJsonFixture(fixturePath)) {
    payload = await readUsageFixture(fixturePath);
  } else {
    const store = createCodexSessionStore({
      dbPath: dbPath || undefined,
      sessionRoot: normalizedSessionRoot
    });
    try {
      await store.refresh({ force: true });
      const report = store.readReport({
        startDate: normalizedStartDate,
        endDate: normalizedEndDate,
        model: normalizedModel,
        bucketWidth
      });
      return {
        ...report,
        source: "session-ledger"
      };
    } finally {
      store.close();
    }
  }

  const normalized = normalizeCodexUsagePayload(payload, {
    workspaceId: normalizedWorkspaceId,
    startDate: normalizedStartDate,
    endDate: normalizedEndDate,
    model: normalizedModel,
    bucketWidth,
    source
  });

  return normalized;
}

function resolveSessionRoot({ fixturePath, sessionRoot }) {
  const explicitRoot = String(sessionRoot || "").trim();
  if (explicitRoot) return explicitRoot;

  const fixture = String(fixturePath || "").trim();
  if (!fixture) return DEFAULT_SESSION_ROOT;

  const resolvedFixture = path.resolve(fixture);
  if (fsSync.existsSync(resolvedFixture)) {
    const stat = fsSync.statSync(resolvedFixture);
    if (stat.isDirectory()) return resolvedFixture;
    if (stat.isFile() && looksLikeJsonlPath(resolvedFixture)) {
      return path.dirname(resolvedFixture);
    }
  }

  return DEFAULT_SESSION_ROOT;
}

function looksLikeJsonlPath(filePath) {
  return String(filePath || "").trim().toLowerCase().endsWith(".jsonl");
}

function looksLikeLegacyJsonFixture(filePath) {
  return String(filePath || "").trim().toLowerCase().endsWith(".json") && !looksLikeJsonlPath(filePath);
}

async function readUsageFixture(fixturePath) {
  if (!fixturePath) {
    return buildDefaultUsageFixture();
  }

  const text = await fs.readFile(fixturePath, "utf8");
  return JSON.parse(text);
}

async function fetchRemoteUsageReport({ workspaceId, startDate, endDate, model, bucketWidth, apiKey, baseUrl }) {
  const url = new URL(`workspaces/${encodeURIComponent(workspaceId)}/usage`, ensureTrailingSlash(baseUrl));
  url.searchParams.set("start_time", dateToUnixSeconds(startDate, true).toString());
  url.searchParams.set("end_time", dateToUnixSeconds(endDate, false).toString());
  url.searchParams.set("group_by", bucketWidth === "week" ? "week" : "day");
  url.searchParams.set("limit", "100");
  url.searchParams.set("group", "workspace");
  if (model) url.searchParams.set("model", model);

  const rows = [];
  let nextPage = "";

  for (;;) {
    const requestUrl = new URL(url.toString());
    if (nextPage) requestUrl.searchParams.set("page", nextPage);

    const response = await fetch(requestUrl, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json"
      }
    });

    const text = await response.text();
    if (!response.ok) {
      throw new Error(`Codex usage request failed: HTTP ${response.status}: ${text}`);
    }

    let payload;
    try {
      payload = JSON.parse(text);
    } catch (error) {
      throw new Error(`Codex usage response was not valid JSON: ${error.message}`);
    }

    rows.push(...extractUsageRows(payload));
    const pageInfo = extractPageInfo(payload);
    if (!pageInfo.hasMore || !pageInfo.nextPage) break;
    nextPage = pageInfo.nextPage;
  }

  return { rows };
}

function normalizeCodexUsagePayload(payload, context = {}) {
  const rows = extractUsageRows(payload);
  const normalizedRows = aggregateUsageRows(rows, context);
  const totals = sumUsageRows(normalizedRows);
  const modelTotals = aggregateByField(normalizedRows, "model");
  const scopeTotals = aggregateByField(normalizedRows, "scopeLabel");
  const availableModels = uniqueSorted(rows.map((row) => normalizeUsageRow(row).model).filter(Boolean));
  const availableScopes = uniqueSorted(rows.map((row) => normalizeUsageRow(row).scopeType).filter(Boolean));

  return {
    ok: true,
    source: context.source || "fixture",
    workspaceId: String(context.workspaceId || ""),
    startDate: normalizeDateString(context.startDate, DEFAULT_USAGE_START_DATE),
    endDate: normalizeDateString(context.endDate, isoToday()),
    bucketWidth: String(context.bucketWidth || DEFAULT_USAGE_BUCKET_WIDTH),
    modelFilter: String(context.model || ""),
    availableModels,
    availableScopes,
    rowCount: normalizedRows.length,
    totals,
    modelTotals,
    scopeTotals,
    rows: normalizedRows
  };
}

function extractUsageRows(payload) {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.rows)) return payload.rows;
  if (Array.isArray(payload.data)) return payload.data;
  if (Array.isArray(payload.page?.rows)) return payload.page.rows;
  if (Array.isArray(payload.page?.data)) return payload.page.data;
  if (Array.isArray(payload.items)) return payload.items;
  if (Array.isArray(payload.buckets)) return payload.buckets;
  if (Array.isArray(payload.results)) return payload.results;
  if (Array.isArray(payload.usage)) return payload.usage;
  if (Array.isArray(payload.records)) return payload.records;
  return [];
}

function extractPageInfo(payload) {
  const page = payload?.page && typeof payload.page === "object" ? payload.page : payload;
  return {
    hasMore: Boolean(page?.has_more ?? page?.hasMore),
    nextPage: firstString(page?.next_page, page?.nextPage)
  };
}

function aggregateUsageRows(rows, context) {
  const rowMap = new Map();
  const normalizedModelFilter = String(context.model || "").trim();
  const startDate = normalizeDateString(context.startDate, DEFAULT_USAGE_START_DATE);
  const endDate = normalizeDateString(context.endDate, isoToday());

  for (const row of rows) {
    const normalizedRow = normalizeUsageRow(row);
    if (!normalizedRow.date) continue;
    if (normalizedRow.date < startDate || normalizedRow.date > endDate) continue;
    if (normalizedModelFilter && normalizedRow.model !== normalizedModelFilter) continue;

    const key = [
      normalizedRow.date,
      normalizedRow.scopeType,
      normalizedRow.scopeId,
      normalizedRow.scopeLabel,
      normalizedRow.model
    ].join("\u0000");

    const current = rowMap.get(key) || {
      date: normalizedRow.date,
      scopeType: normalizedRow.scopeType,
      scopeId: normalizedRow.scopeId,
      scopeLabel: normalizedRow.scopeLabel,
      model: normalizedRow.model,
      inputTokens: 0,
      cachedInputTokens: 0,
      outputTokens: 0,
      totalTokens: 0
    };

    current.inputTokens += normalizedRow.inputTokens;
    current.cachedInputTokens += normalizedRow.cachedInputTokens;
    current.outputTokens += normalizedRow.outputTokens;
    current.totalTokens += normalizedRow.totalTokens;
    rowMap.set(key, current);
  }

  return [...rowMap.values()].sort((left, right) => {
    return left.date.localeCompare(right.date) ||
      left.scopeType.localeCompare(right.scopeType) ||
      left.scopeLabel.localeCompare(right.scopeLabel) ||
      left.model.localeCompare(right.model);
  });
}

function normalizeUsageRow(row) {
  const date = normalizeDateString(
    firstString(
      row?.date,
      row?.bucket_start,
      row?.bucketStart,
      row?.bucket_start_time,
      row?.start_time,
      row?.startTime,
      row?.timestamp,
      row?.aggregation_timestamp,
      row?.time
    ),
    ""
  );
  const scopeType = normalizeScopeType(firstString(row?.scopeType, row?.scope_type, row?.level, row?.group_by, row?.groupBy));
  const scopeId = firstString(row?.scopeId, row?.scope_id, row?.user_id, row?.userId, row?.workspace_id, row?.workspaceId);
  const scopeLabel = firstString(
    row?.scopeLabel,
    row?.scope_label,
    row?.user_name,
    row?.userName,
    row?.user_email,
    row?.userEmail,
    row?.workspace_name,
    row?.workspaceName,
    scopeType === "user" ? "User" : "Workspace"
  );
  const model = firstString(row?.model, row?.model_name, row?.modelName, row?.deployment, row?.deployment_name, "Unknown model");
  const inputTokens = numberFromFields(row, [
    "inputTokens",
    "input_tokens",
    "textInputTokens",
    "text_input_tokens",
    "input",
    "text_input"
  ]);
  const cachedInputTokens = numberFromFields(row, [
    "cachedInputTokens",
    "cached_input_tokens",
    "cached_input",
    "prompt_cached_tokens"
  ]);
  const outputTokens = numberFromFields(row, [
    "outputTokens",
    "output_tokens",
    "output",
    "completion_tokens",
    "text_output_tokens"
  ]);
  const totalTokens = numberFromFields(row, [
    "totalTokens",
    "total_tokens",
    "tokens"
  ]) || inputTokens + cachedInputTokens + outputTokens;

  return {
    date,
    scopeType,
    scopeId,
    scopeLabel,
    model,
    inputTokens,
    cachedInputTokens,
    outputTokens,
    totalTokens
  };
}

function normalizeScopeType(value) {
  const text = String(value || "").trim().toLowerCase();
  if (text === "user" || text.includes("person")) return "user";
  if (text === "workspace" || text.includes("org")) return "workspace";
  return "workspace";
}

function aggregateByField(rows, field) {
  const totals = new Map();
  for (const row of rows) {
    const key = String(row[field] || "").trim();
    if (!key) continue;
    const current = totals.get(key) || {
      [field]: key,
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
    totals.set(key, current);
  }
  return [...totals.values()].sort((left, right) => right.totalTokens - left.totalTokens || left[field].localeCompare(right[field]));
}

function sumUsageRows(rows) {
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

function normalizeDateString(value, fallback) {
  const text = String(value || "").trim();
  if (!text) return String(fallback || "");
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return String(fallback || "");
  return parsed.toISOString().slice(0, 10);
}

function dateToUnixSeconds(dateString, inclusiveStart) {
  const normalized = normalizeDateString(dateString, DEFAULT_USAGE_START_DATE);
  const offsetMs = inclusiveStart ? 0 : 24 * 60 * 60 * 1000;
  return Math.floor((new Date(`${normalized}T00:00:00Z`).getTime() + offsetMs) / 1000);
}

function firstString(...values) {
  for (const value of values) {
    const text = String(value || "").trim();
    if (text) return text;
  }
  return "";
}

function numberFromFields(row, fieldNames) {
  for (const fieldName of fieldNames) {
    const value = row?.[fieldName];
    if (value == null || value === "") continue;
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  return 0;
}

function uniqueSorted(values) {
  return [...new Set(values)].sort((left, right) => left.localeCompare(right));
}

function ensureTrailingSlash(value) {
  const text = String(value || "").trim().replace(/\/+$/, "");
  return `${text}/`;
}

function isoToday() {
  return new Date().toISOString().slice(0, 10);
}

function buildDefaultUsageFixture() {
  return codexUsageDashboardFixture();
}

module.exports = {
  buildCodexUsageReport,
  buildDefaultUsageFixture,
  normalizeCodexUsagePayload
};
