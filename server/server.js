#!/usr/bin/env node

const fsSync = require("node:fs");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const { URL } = require("node:url");

const ROOT_DIR = path.resolve(__dirname, "..");
assertCanonicalCheckout(ROOT_DIR);

const { createCodexSessionStore, DEFAULT_SESSION_ROOT } = require("./session-ledger");
const { buildRuntimeFingerprint, getCheckoutIdentity } = require("../scripts/runtime-fingerprint");

loadDotEnv(path.join(ROOT_DIR, ".env"));

const PUBLIC_DIR = path.resolve(process.env.CODEX_TOKEN_DASHBOARD_STATIC_DIR || path.join(ROOT_DIR, "public"));
const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.CODEX_TOKEN_DASHBOARD_PORT || process.env.PORT || 5195);
const APP_ID = "codex-token-dashboard";
const FEATURE_VERSION = "codex-token-dashboard-v3";
const API_CONTRACT_VERSION = "codex-token-dashboard-usage-contract-v2";
const CODEX_ANALYTICS_BASE_URL = process.env.CODEX_ANALYTICS_BASE_URL || "https://api.chatgpt.com/v1/analytics/codex";
const CODEX_ANALYTICS_API_KEY = String(process.env.CODEX_ANALYTICS_API_KEY || process.env.OPENAI_API_KEY || "").trim();
const CODEX_USAGE_WORKSPACE_ID = String(process.env.CODEX_USAGE_WORKSPACE_ID || process.env.OPENAI_WORKSPACE_ID || "").trim();
const CODEX_USAGE_FIXTURE_PATH = String(process.env.CODEX_USAGE_FIXTURE_PATH || "").trim();
const CODEX_USAGE_SOURCE = String(process.env.CODEX_USAGE_SOURCE || "auto").trim().toLowerCase();
const CODEX_SESSION_LOG_ROOT = String(process.env.CODEX_SESSION_LOG_ROOT || "").trim() || DEFAULT_SESSION_ROOT;
const CODEX_USAGE_DB_PATH = String(process.env.CODEX_USAGE_DB_PATH || "").trim();
const LEDGER_REFRESH_INTERVAL_MS = Math.max(15000, Number(process.env.CODEX_USAGE_REFRESH_INTERVAL_MS || 60000));
const CHECKOUT_IDENTITY = getCheckoutIdentity(ROOT_DIR);
const RUNTIME_STATE = buildRuntimeFingerprint({
  featureVersion: FEATURE_VERSION,
  checkoutIdentity: CHECKOUT_IDENTITY
});
const sessionStore = createCodexSessionStore({
  dbPath: CODEX_USAGE_DB_PATH || undefined,
  sessionRoot: CODEX_SESSION_LOG_ROOT
});

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  await sessionStore.refresh({ force: false }).catch((error) => {
    console.error(`Initial Codex session scan failed: ${error.message || error}`);
  });
  const refreshTimer = setInterval(() => {
    sessionStore.refresh({ force: false }).catch((error) => {
      console.error(`Background Codex session scan failed: ${error.message || error}`);
    });
  }, LEDGER_REFRESH_INTERVAL_MS);
  refreshTimer.unref?.();

  const server = http.createServer((request, response) => {
    handleRequest(request, response).catch((error) => {
      sendJson(response, { ok: false, error: { message: error.message || String(error) } }, 500);
    });
  });

  server.once("close", () => {
    clearInterval(refreshTimer);
    sessionStore.close();
  });

  server.listen(PORT, HOST, () => {
    console.log(`Codex Token Dashboard running at http://${HOST}:${PORT}`);
  });
}

function assertCanonicalCheckout(rootDir) {
  const requiredMarkers = [
    path.join(rootDir, "package.json"),
    path.join(rootDir, "vendor", "managed-app", "scripts", "platform.js"),
    path.join(rootDir, "server", "server.js"),
    path.join(rootDir, "scripts", "runtime-fingerprint.js")
  ];
  if (requiredMarkers.every((filePath) => fsSync.existsSync(filePath))) return;

  throw new Error(
    `This server only runs from the canonical checkout for this repo. ` +
    `Current checkout: ${rootDir}.`
  );
}

async function handleRequest(request, response) {
  const url = new URL(request.url, `http://${request.headers.host || `${HOST}:${PORT}`}`);

  if (request.method === "GET" && url.pathname === "/api/health") {
    sendJson(response, {
      ok: true,
      appId: APP_ID,
      featureVersion: FEATURE_VERSION,
      apiContractVersion: API_CONTRACT_VERSION,
      runtimeFingerprint: RUNTIME_STATE.runtimeFingerprint,
      checkoutIdentity: RUNTIME_STATE.checkoutIdentity,
      codexUsageDashboard: true,
      codexUsageProxy: true,
      codexUsageLedger: true,
      codexUsageSource: "session-ledger",
      sessionLedgerPath: sessionStore.dbPath,
      sessionRoot: sessionStore.sessionRoot,
      lastScanSummary: sessionStore.getLastScanSummary(),
      staticAssetRoot: Boolean(process.env.CODEX_TOKEN_DASHBOARD_STATIC_DIR),
      pid: process.pid,
      port: PORT
    });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/codex/usage") {
    const report = sessionStore.readReport({
      workspaceId: url.searchParams.get("workspaceId") || CODEX_USAGE_WORKSPACE_ID,
      startDate: url.searchParams.get("startDate") || undefined,
      endDate: url.searchParams.get("endDate") || undefined,
      model: url.searchParams.get("model") || "",
      originator: url.searchParams.get("originator") || "",
      sourcePath: url.searchParams.get("sourcePath") || "",
      bucketWidth: url.searchParams.get("bucketWidth") || "day"
    });
    sendJson(response, report);
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/codex/usage/refresh") {
    await sessionStore.refresh({ force: true });
    const report = sessionStore.readReport({
      workspaceId: url.searchParams.get("workspaceId") || CODEX_USAGE_WORKSPACE_ID,
      startDate: url.searchParams.get("startDate") || undefined,
      endDate: url.searchParams.get("endDate") || undefined,
      model: url.searchParams.get("model") || "",
      originator: url.searchParams.get("originator") || "",
      sourcePath: url.searchParams.get("sourcePath") || "",
      bucketWidth: url.searchParams.get("bucketWidth") || "day"
    });
    sendJson(response, report);
    return;
  }

  if (request.method === "GET") {
    const filePath = resolvePublicPath(url.pathname);
    if (!filePath) {
      sendText(response, "Not found", 404);
      return;
    }

    const body = await fs.readFile(filePath);
    response.writeHead(200, {
      "Content-Type": contentTypeFor(filePath),
      "Cache-Control": "no-store"
    });
    response.end(body);
    return;
  }

  sendText(response, "Method not allowed", 405);
}

function loadDotEnv(filePath) {
  if (!fsSync.existsSync(filePath)) return;

  const text = fsSync.readFileSync(filePath, "utf8");
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const equalsIndex = line.indexOf("=");
    if (equalsIndex < 1) continue;

    const key = line.slice(0, equalsIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || Object.prototype.hasOwnProperty.call(process.env, key)) continue;

    let value = line.slice(equalsIndex + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

function resolvePublicPath(requestPath) {
  const pathname = requestPath === "/" ? "/index.html" : requestPath;
  const relativePath = pathname.replace(/^\/+/, "");
  const candidate = path.resolve(PUBLIC_DIR, relativePath);
  if (!candidate.startsWith(path.resolve(PUBLIC_DIR) + path.sep) && candidate !== path.resolve(PUBLIC_DIR, "index.html")) {
    return null;
  }
  if (!fsSync.existsSync(candidate) || fsSync.statSync(candidate).isDirectory()) {
    return null;
  }
  return candidate;
}

function contentTypeFor(filePath) {
  switch (path.extname(filePath).toLowerCase()) {
    case ".html": return "text/html; charset=utf-8";
    case ".css": return "text/css; charset=utf-8";
    case ".js": return "text/javascript; charset=utf-8";
    case ".json": return "application/json; charset=utf-8";
    case ".svg": return "image/svg+xml";
    default: return "application/octet-stream";
  }
}

function sendJson(response, payload, statusCode = 200) {
  const body = `${JSON.stringify(payload, null, 2)}\n`;
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(body);
}

function sendText(response, body, statusCode = 200) {
  response.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(body);
}
