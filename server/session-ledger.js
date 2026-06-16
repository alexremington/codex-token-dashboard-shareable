const crypto = require("node:crypto");
const fs = require("node:fs");
const fsPromises = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const DEFAULT_SESSION_ROOT = path.join(os.homedir(), ".codex", "sessions");
const DEFAULT_LEDGER_DB_PATH = getDefaultLedgerDbPath();

function createCodexSessionStore({
  dbPath = DEFAULT_LEDGER_DB_PATH,
  sessionRoot = DEFAULT_SESSION_ROOT
} = {}) {
  const resolvedDbPath = path.resolve(String(dbPath || DEFAULT_LEDGER_DB_PATH));
  const resolvedSessionRoot = path.resolve(String(sessionRoot || DEFAULT_SESSION_ROOT));

  fs.mkdirSync(path.dirname(resolvedDbPath), { recursive: true });
  const db = new DatabaseSync(resolvedDbPath);
  initializeSchema(db);

  let lastScanSummary = {
    scannedFiles: 0,
    ingestedFiles: 0,
    skippedFiles: 0,
    completedSessions: 0,
    lastScannedAt: 0
  };
  let refreshPromise = null;

  return {
    dbPath: resolvedDbPath,
    sessionRoot: resolvedSessionRoot,
    async refresh({ force = false } = {}) {
      if (refreshPromise) return refreshPromise;

      refreshPromise = (async () => {
        lastScanSummary = await scanSessionLogs({
          db,
          sessionRoot: resolvedSessionRoot,
          force
        });
        return lastScanSummary;
      })();

      try {
        return await refreshPromise;
      } finally {
        refreshPromise = null;
      }
    },
    readReport(query = {}) {
      return buildLedgerReport({
        db,
        query,
        sessionRoot: resolvedSessionRoot,
        dbPath: resolvedDbPath,
        lastScanSummary
      });
    },
    getLastScanSummary() {
      return { ...lastScanSummary };
    },
    close() {
      db.close();
    }
  };
}

function initializeSchema(db) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;

    CREATE TABLE IF NOT EXISTS codex_sessions (
      session_id TEXT PRIMARY KEY,
      source_path TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      file_mtime_ms INTEGER NOT NULL,
      file_digest TEXT NOT NULL,
      completed_date TEXT NOT NULL,
      completed_at INTEGER,
      token_timestamp TEXT NOT NULL,
      model TEXT NOT NULL,
      originator TEXT NOT NULL,
      thread_source TEXT NOT NULL,
      parent_thread_id TEXT NOT NULL,
      cwd TEXT NOT NULL,
      cli_version TEXT NOT NULL,
      input_tokens INTEGER NOT NULL,
      cached_input_tokens INTEGER NOT NULL,
      output_tokens INTEGER NOT NULL,
      total_tokens INTEGER NOT NULL,
      turn_id TEXT NOT NULL,
      duration_ms INTEGER,
      time_to_first_token_ms INTEGER,
      last_message TEXT NOT NULL,
      ingested_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS codex_session_files (
      file_path TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      file_mtime_ms INTEGER NOT NULL,
      file_digest TEXT NOT NULL,
      ingested_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_codex_sessions_completed_date
      ON codex_sessions(completed_date, completed_at, session_id);
    CREATE INDEX IF NOT EXISTS idx_codex_sessions_model
      ON codex_sessions(model);
    CREATE INDEX IF NOT EXISTS idx_codex_sessions_originator
      ON codex_sessions(originator);
    CREATE INDEX IF NOT EXISTS idx_codex_session_files_session_id
      ON codex_session_files(session_id);
  `);
}

async function scanSessionLogs({ db, sessionRoot, force = false }) {
  const files = await collectJsonlFiles(sessionRoot);
  const insertSession = db.prepare(`
    INSERT INTO codex_sessions (
      session_id,
      source_path,
      file_size,
      file_mtime_ms,
      file_digest,
      completed_date,
      completed_at,
      token_timestamp,
      model,
      originator,
      thread_source,
      parent_thread_id,
      cwd,
      cli_version,
      input_tokens,
      cached_input_tokens,
      output_tokens,
      total_tokens,
      turn_id,
      duration_ms,
      time_to_first_token_ms,
      last_message,
      ingested_at
    ) VALUES (
      @session_id,
      @source_path,
      @file_size,
      @file_mtime_ms,
      @file_digest,
      @completed_date,
      @completed_at,
      @token_timestamp,
      @model,
      @originator,
      @thread_source,
      @parent_thread_id,
      @cwd,
      @cli_version,
      @input_tokens,
      @cached_input_tokens,
      @output_tokens,
      @total_tokens,
      @turn_id,
      @duration_ms,
      @time_to_first_token_ms,
      @last_message,
      @ingested_at
    )
    ON CONFLICT(session_id) DO UPDATE SET
      source_path=excluded.source_path,
      file_size=excluded.file_size,
      file_mtime_ms=excluded.file_mtime_ms,
      file_digest=excluded.file_digest,
      completed_date=excluded.completed_date,
      completed_at=excluded.completed_at,
      token_timestamp=excluded.token_timestamp,
      model=excluded.model,
      originator=excluded.originator,
      thread_source=excluded.thread_source,
      parent_thread_id=excluded.parent_thread_id,
      cwd=excluded.cwd,
      cli_version=excluded.cli_version,
      input_tokens=excluded.input_tokens,
      cached_input_tokens=excluded.cached_input_tokens,
      output_tokens=excluded.output_tokens,
      total_tokens=excluded.total_tokens,
      turn_id=excluded.turn_id,
      duration_ms=excluded.duration_ms,
      time_to_first_token_ms=excluded.time_to_first_token_ms,
      last_message=excluded.last_message,
      ingested_at=excluded.ingested_at
  `);
  const updateFile = db.prepare(`
    INSERT INTO codex_session_files (
      file_path,
      session_id,
      file_size,
      file_mtime_ms,
      file_digest,
      ingested_at
    ) VALUES (
      @file_path,
      @session_id,
      @file_size,
      @file_mtime_ms,
      @file_digest,
      @ingested_at
    )
    ON CONFLICT(file_path) DO UPDATE SET
      session_id=excluded.session_id,
      file_size=excluded.file_size,
      file_mtime_ms=excluded.file_mtime_ms,
      file_digest=excluded.file_digest,
      ingested_at=excluded.ingested_at
  `);
  const lookupFile = db.prepare(`
    SELECT file_size, file_mtime_ms, file_digest, session_id
    FROM codex_session_files
    WHERE file_path = ?
  `);

  let scannedFiles = 0;
  let ingestedFiles = 0;
  let skippedFiles = 0;
  let completedSessions = 0;
  const startedAt = Date.now();

  db.exec("BEGIN IMMEDIATE");
  try {
    for (const filePath of files) {
      scannedFiles += 1;
      const stat = await fsPromises.stat(filePath);
      const previous = lookupFile.get(filePath);
      if (!force && previous && Number(previous.file_size) === stat.size && Number(previous.file_mtime_ms) === Math.trunc(stat.mtimeMs)) {
        skippedFiles += 1;
        continue;
      }

      const text = await fsPromises.readFile(filePath, "utf8");
      const parsed = parseCodexSessionFile(text, {
        filePath,
        sessionRoot,
        fileSize: stat.size,
        fileMtimeMs: Math.trunc(stat.mtimeMs)
      });

      if (!parsed) {
        skippedFiles += 1;
        continue;
      }

      const digest = digestSessionRecord(parsed, {
        filePath,
        fileSize: stat.size,
        fileMtimeMs: Math.trunc(stat.mtimeMs)
      });
      const record = {
        session_id: parsed.sessionId,
        source_path: relativeSessionPath(sessionRoot, filePath),
        file_size: stat.size,
        file_mtime_ms: Math.trunc(stat.mtimeMs),
        file_digest: digest,
        completed_date: parsed.completedDate,
        completed_at: parsed.completedAt ?? null,
        token_timestamp: parsed.tokenTimestamp,
        model: parsed.model,
        originator: parsed.originator,
        thread_source: parsed.threadSource,
        parent_thread_id: parsed.parentThreadId,
        cwd: parsed.cwd,
        cli_version: parsed.cliVersion,
        input_tokens: parsed.inputTokens,
        cached_input_tokens: parsed.cachedInputTokens,
        output_tokens: parsed.outputTokens,
        total_tokens: parsed.totalTokens,
        turn_id: parsed.turnId,
        duration_ms: parsed.durationMs ?? null,
        time_to_first_token_ms: parsed.timeToFirstTokenMs ?? null,
        last_message: parsed.lastMessage,
        ingested_at: startedAt
      };

      insertSession.run(record);
      updateFile.run({
        file_path: filePath,
        session_id: parsed.sessionId,
        file_size: stat.size,
        file_mtime_ms: Math.trunc(stat.mtimeMs),
        file_digest: digest,
        ingested_at: startedAt
      });
      ingestedFiles += 1;
      completedSessions += 1;
    }

    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  return {
    scannedFiles,
    ingestedFiles,
    skippedFiles,
    completedSessions,
    lastScannedAt: startedAt
  };
}

async function collectJsonlFiles(rootDir) {
  const files = [];
  await walkJsonlFiles(rootDir, files);
  files.sort((left, right) => left.localeCompare(right));
  return files;
}

async function walkJsonlFiles(currentDir, files) {
  let entries = [];
  try {
    entries = await fsPromises.readdir(currentDir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const filePath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      await walkJsonlFiles(filePath, files);
      continue;
    }
    if (entry.isFile() && entry.name.endsWith(".jsonl")) {
      files.push(filePath);
    }
  }
}

function parseCodexSessionFile(text, context = {}) {
  const lines = String(text || "").split(/\r?\n/);
  let sessionMeta = null;
  let turnContext = null;
  let lastTokenEvent = null;
  let completeEvent = null;
  let lastMessage = "";

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }

    if (entry.type === "session_meta" && !sessionMeta) {
      sessionMeta = entry.payload && typeof entry.payload === "object" ? entry.payload : null;
      continue;
    }

    if (entry.type === "turn_context" && !turnContext) {
      turnContext = entry.payload && typeof entry.payload === "object" ? entry.payload : null;
      continue;
    }

    if (entry.type === "response_item" && entry.payload && typeof entry.payload === "object") {
      if (entry.payload.type === "message") {
        const textContent = extractMessageText(entry.payload.content);
        if (textContent) lastMessage = textContent;
      }
      continue;
    }

    if (entry.type === "event_msg" && entry.payload && typeof entry.payload === "object") {
      if (entry.payload.type === "token_count") {
        lastTokenEvent = entry;
        continue;
      }
      if (entry.payload.type === "task_complete") {
        completeEvent = entry;
        continue;
      }
    }
  }

  const sessionId = String(sessionMeta?.id || "").trim();
  const tokenUsage = lastTokenEvent?.payload?.info?.last_token_usage || lastTokenEvent?.payload?.info?.total_token_usage;
  const completedAt = numberFromValue(completeEvent?.payload?.completed_at);
  const completedTimestamp = isoTimestampFromMillis(
    completedAt ? completedAt * 1000 : lastTokenEvent?.timestamp || completeEvent?.timestamp || sessionMeta?.timestamp || turnContext?.timestamp
  );

  if (!sessionId || !completeEvent || !lastTokenEvent || !tokenUsage || !completedTimestamp) {
    return null;
  }

  const turnId = String(completeEvent?.payload?.turn_id || sessionMeta?.parent_thread_id || sessionId).trim();
  const startedTimestamp = isoTimestampFromMillis(sessionMeta?.timestamp || turnContext?.timestamp || completedTimestamp);
  const model = String(turnContext?.model || sessionMeta?.model || turnContext?.payload?.model || "Unknown model").trim() || "Unknown model";
  const originator = String(sessionMeta?.originator || turnContext?.originator || sessionMeta?.source?.subagent?.other || "unknown").trim() || "unknown";
  const threadSource = String(sessionMeta?.thread_source || turnContext?.thread_source || "unknown").trim() || "unknown";
  const parentThreadId = String(sessionMeta?.parent_thread_id || turnContext?.parent_thread_id || "").trim();
  const cwd = String(sessionMeta?.cwd || turnContext?.cwd || context.filePath || "").trim();
  const cliVersion = String(sessionMeta?.cli_version || "unknown").trim() || "unknown";

  const inputTokens = numberFromValue(tokenUsage.input_tokens);
  const cachedInputTokens = numberFromValue(tokenUsage.cached_input_tokens);
  const outputTokens = numberFromValue(tokenUsage.output_tokens);
  const totalTokens = numberFromValue(tokenUsage.total_tokens) || inputTokens + cachedInputTokens + outputTokens;

  return {
    sessionId,
    turnId,
    completedDate: completedTimestamp.slice(0, 10),
    completedAt: completedAt || null,
    tokenTimestamp: lastTokenEvent.timestamp || completedTimestamp,
    startedTimestamp,
    model,
    originator,
    threadSource,
    parentThreadId,
    cwd,
    cliVersion,
    inputTokens,
    cachedInputTokens,
    outputTokens,
    totalTokens,
    durationMs: numberFromValue(completeEvent?.payload?.duration_ms),
    timeToFirstTokenMs: numberFromValue(completeEvent?.payload?.time_to_first_token_ms),
    lastMessage
  };
}

function buildLedgerReport({ db, query = {}, sessionRoot, dbPath, lastScanSummary }) {
  const startDate = normalizeDateString(query.startDate, "2026-04-01");
  const endDate = normalizeDateString(query.endDate, isoToday());
  const workspaceId = String(query.workspaceId || "").trim();
  const model = String(query.model || "").trim();
  const originator = String(query.originator || "").trim();
  const sourcePath = String(query.sourcePath || "").trim().toLowerCase();

  const allRows = selectLedgerRows(db, { startDate, endDate });
  const rows = filterLedgerRows(allRows, { model, originator, sourcePath });
  const totals = sumLedgerRows(rows);

  return {
    ok: true,
    source: "session-ledger",
    workspaceId,
    sessionRoot,
    dbPath,
    startDate,
    endDate,
    bucketWidth: String(query.bucketWidth || "day"),
    modelFilter: model,
    originatorFilter: originator,
    sourcePathFilter: sourcePath,
    availableModels: uniqueSorted(allRows.map((row) => row.model)),
    availableOriginators: uniqueSorted(allRows.map((row) => row.originator)),
    availableThreadSources: uniqueSorted(allRows.map((row) => row.threadSource)),
    rowCount: rows.length,
    totals,
    rows,
    sessions: rows,
    lastScanSummary,
    lastScannedAt: lastScanSummary?.lastScannedAt || 0
  };
}

function selectLedgerRows(db, { startDate, endDate }) {
  const statement = db.prepare(`
    SELECT
      session_id AS sessionId,
      source_path AS sourcePath,
      file_size AS fileSize,
      file_mtime_ms AS fileMtimeMs,
      file_digest AS fileDigest,
      completed_date AS date,
      completed_at AS completedAt,
      token_timestamp AS tokenTimestamp,
      model,
      originator,
      thread_source AS threadSource,
      parent_thread_id AS parentThreadId,
      cwd,
      cli_version AS cliVersion,
      input_tokens AS inputTokens,
      cached_input_tokens AS cachedInputTokens,
      output_tokens AS outputTokens,
      total_tokens AS totalTokens,
      turn_id AS turnId,
      duration_ms AS durationMs,
      time_to_first_token_ms AS timeToFirstTokenMs,
      last_message AS lastMessage
    FROM codex_sessions
    WHERE completed_date BETWEEN ? AND ?
    ORDER BY completed_date ASC, completed_at ASC, session_id ASC
  `);

  return statement.all(startDate, endDate);
}

function filterLedgerRows(rows, { model, originator, sourcePath }) {
  return rows.filter((row) => {
    if (model && row.model !== model) return false;
    if (originator && row.originator !== originator) return false;
    if (sourcePath) {
      const haystack = `${row.sourcePath || ""} ${row.cwd || ""} ${row.sessionId || ""}`.toLowerCase();
      if (!haystack.includes(sourcePath)) return false;
    }
    return true;
  });
}

function sumLedgerRows(rows) {
  return rows.reduce((accumulator, row) => {
    accumulator.inputTokens += numberFromValue(row.inputTokens);
    accumulator.cachedInputTokens += numberFromValue(row.cachedInputTokens);
    accumulator.outputTokens += numberFromValue(row.outputTokens);
    accumulator.totalTokens += numberFromValue(row.totalTokens);
    return accumulator;
  }, {
    inputTokens: 0,
    cachedInputTokens: 0,
    outputTokens: 0,
    totalTokens: 0
  });
}

function digestSessionRecord(record, fileInfo) {
  return crypto.createHash("sha1").update(JSON.stringify({
    sessionId: record.sessionId,
    filePath: fileInfo.filePath,
    fileSize: fileInfo.fileSize,
    fileMtimeMs: fileInfo.fileMtimeMs,
    completedDate: record.completedDate,
    tokenTimestamp: record.tokenTimestamp,
    totalTokens: record.totalTokens
  })).digest("hex");
}

function extractMessageText(content) {
  if (!Array.isArray(content)) return "";
  const values = [];
  for (const item of content) {
    if (!item || typeof item !== "object") continue;
    if (typeof item.text === "string") values.push(item.text);
    if (typeof item.content === "string") values.push(item.content);
  }
  return values.join("\n").trim();
}

function uniqueSorted(values) {
  return [...new Set(values.map((value) => String(value || "").trim()).filter(Boolean))].sort((left, right) => left.localeCompare(right));
}

function normalizeDateString(value, fallback) {
  const text = String(value || "").trim();
  if (!text) return fallback;
  const parsed = parseUtcDateKey(text);
  return parsed ? formatIsoDate(parsed) : fallback;
}

function parseUtcDateKey(value) {
  const text = String(value || "").trim();
  if (!text) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatIsoDate(date) {
  return date.toISOString().slice(0, 10);
}

function isoToday() {
  return new Date().toISOString().slice(0, 10);
}

function isoTimestampFromMillis(value) {
  if (value == null || value === "") return "";
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value).toISOString();
  }
  const text = String(value || "").trim();
  if (!text) return "";
  const numeric = Number(text);
  if (Number.isFinite(numeric) && text === String(Math.trunc(numeric))) {
    return new Date(numeric < 1e12 ? numeric * 1000 : numeric).toISOString();
  }
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString();
}

function numberFromValue(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

function getDefaultLedgerDbPath() {
  const baseDir = getAppDataDir();
  return path.join(baseDir, "codex-token-dashboard", "codex-usage-ledger.sqlite");
}

function getAppDataDir() {
  if (process.platform === "win32") {
    return process.env.LOCALAPPDATA || process.env.APPDATA || path.join(os.homedir(), "AppData", "Local");
  }
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support");
  }
  return process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
}

function relativeSessionPath(sessionRoot, filePath) {
  const relativePath = path.relative(sessionRoot, filePath);
  return relativePath.startsWith("..") ? path.basename(filePath) : relativePath;
}

module.exports = {
  DEFAULT_LEDGER_DB_PATH,
  DEFAULT_SESSION_ROOT,
  createCodexSessionStore,
  parseCodexSessionFile
};
