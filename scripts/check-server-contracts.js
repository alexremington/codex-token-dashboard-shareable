#!/usr/bin/env node

const childProcess = require("node:child_process");
const fs = require("node:fs/promises");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const {
  codexUsageDashboardSmokeFixture,
  createCompletedCodexSessionFixture
} = require("../tests/fixtures/codex-usage-dashboard");
const { buildRuntimeFingerprint, getCheckoutIdentity } = require("./runtime-fingerprint");

const PROJECT_DIR = path.resolve(__dirname, "..");
const SERVER_SCRIPT = path.join("server", "server.js");
const PUBLIC_DIR = path.join(PROJECT_DIR, "public");
const APP_ID = "codex-token-dashboard";
const API_CONTRACT_VERSION = "codex-token-dashboard-usage-contract-v2";
const CHECKOUT_IDENTITY = getCheckoutIdentity(PROJECT_DIR);
const EXPECTED_RUNTIME_STATE = buildRuntimeFingerprint({
  featureVersion: "codex-token-dashboard-v3",
  checkoutIdentity: CHECKOUT_IDENTITY
});

let serverProcess = null;
let tempDir = "";

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});

async function main() {
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "codex-token-dashboard-contracts-"));
  const sessionRoot = path.join(tempDir, "sessions");
  const dbPath = path.join(tempDir, "codex-usage-ledger.sqlite");
  await writeSessionFixtures(sessionRoot);
  await assertSessionLedgerPersistence(sessionRoot, dbPath);

  serverProcess = childProcess.spawn(process.execPath, [SERVER_SCRIPT], {
    cwd: PROJECT_DIR,
    env: {
      ...process.env,
      HOST: "127.0.0.1",
      PORT: String(port),
      CODEX_TOKEN_DASHBOARD_STATIC_DIR: PUBLIC_DIR,
      CODEX_SESSION_LOG_ROOT: sessionRoot,
      CODEX_USAGE_DB_PATH: dbPath
    },
    stdio: ["ignore", "pipe", "pipe"]
  });

  const logs = captureProcessLogs(serverProcess);
  try {
    const health = await waitForHealth(baseUrl, logs);
    assertEqual(health.appId, APP_ID, "health appId");
    assertEqual(health.featureVersion, "codex-token-dashboard-v3", "health featureVersion");
    assertEqual(health.apiContractVersion, API_CONTRACT_VERSION, "health apiContractVersion");
    assertEqual(health.runtimeFingerprint, EXPECTED_RUNTIME_STATE.runtimeFingerprint, "health runtimeFingerprint");
    assertEqual(health.codexUsageDashboard, true, "health codexUsageDashboard");
    assertEqual(health.codexUsageProxy, true, "health codexUsageProxy");
    assertEqual(health.codexUsageLedger, true, "health codexUsageLedger");

    await assertStaticPage(baseUrl);
    await assertCommandLaunchersExecutable();
    await assertLauncherSurvivesShellExit(sessionRoot, dbPath);
    await assertLauncherReplacesStaleRuntime(sessionRoot, dbPath);
    await assertLauncherIgnoresInheritedAnalyticsEnv(sessionRoot, dbPath);
    await assertLauncherRejectsNonCanonicalCheckout();
    await assertServerRejectsNonCanonicalCheckout();
    await assertUsageContract(baseUrl, sessionRoot, dbPath);
    await assertAnalyticsApiRequestRegression();
  } finally {
    await stopProcess(serverProcess);
    if (tempDir) await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }

  console.log("Server contract checks passed.");
}

async function writeSessionFixtures(sessionRoot) {
  await fs.mkdir(path.join(sessionRoot, "nested"), { recursive: true });
  await fs.writeFile(path.join(sessionRoot, "session-a.jsonl"), codexUsageDashboardSmokeFixture());
  await fs.writeFile(path.join(sessionRoot, "nested", "session-b.jsonl"), createCompletedCodexSessionFixture({
    sessionId: "019ebc36-3560-77f2-82d0-4692b1fea014",
    parentThreadId: "019ebc2d-2f07-77c3-a745-32901f2e040d",
    timestamp: "2026-04-08T14:35:45.000Z",
    originator: "codex-cli",
    cliVersion: "0.139.0",
    model: "gpt-5.4 medium",
    firstTokens: {
      input_tokens: 620,
      cached_input_tokens: 80,
      output_tokens: 100,
      total_tokens: 800
    },
    finalTokens: {
      input_tokens: 740,
      cached_input_tokens: 120,
      output_tokens: 140,
      total_tokens: 1000
    },
    durationMs: 980,
    timeToFirstTokenMs: 240,
    lastMessage: "Completed the session tracker implementation."
  }));
  await fs.writeFile(path.join(sessionRoot, "session-c.jsonl"), createCompletedCodexSessionFixture({
    sessionId: "019ebc37-3560-77f2-82d0-4692b1fea015",
    parentThreadId: "019ebc2d-2f07-77c3-a745-32901f2e040d",
    timestamp: "2026-05-02T14:35:45.000Z",
    originator: "codex-tui",
    cliVersion: "0.139.0",
    model: "gpt-5.4 mini low",
    firstTokens: {
      input_tokens: 430,
      cached_input_tokens: 70,
      output_tokens: 90,
      total_tokens: 590
    },
    finalTokens: {
      input_tokens: 520,
      cached_input_tokens: 110,
      output_tokens: 170,
      total_tokens: 800
    },
    durationMs: 860,
    timeToFirstTokenMs: 210,
    lastMessage: "Verified the historical usage ledger."
  }));
}

async function assertSessionLedgerPersistence(sessionRoot, dbPath) {
  const first = await buildSessionLedgerReport({ sessionRoot, dbPath });
  if (first.rowCount !== 3) {
    throw new Error(`Expected 3 ingested sessions on first pass, got ${first.rowCount}`);
  }
  assertEqual(first.totals.totalTokens, 4020, "ledger first pass totalTokens");
  assertEqual(first.availableModels.length, 3, "ledger first pass availableModels");

  const second = await buildSessionLedgerReport({ sessionRoot, dbPath });
  assertEqual(second.rowCount, first.rowCount, "ledger replay rowCount");
  assertEqual(second.totals.totalTokens, first.totals.totalTokens, "ledger replay totalTokens");
  assertEqual(second.availableOriginators.length, first.availableOriginators.length, "ledger replay originators");
}

async function buildSessionLedgerReport({ sessionRoot, dbPath }) {
  const { buildCodexUsageReport } = require("../server/codex-usage");
  return buildCodexUsageReport({
    sessionRoot,
    dbPath,
    startDate: "2026-04-01",
    endDate: "2026-06-12",
    usageSource: "auto"
  });
}

async function assertLauncherSurvivesShellExit(sessionRoot, dbPath) {
  const launcherPort = await getFreePort();
  const launcherUrl = `http://127.0.0.1:${launcherPort}`;
  const launcherProcess = childProcess.spawn(process.execPath, [path.join(PROJECT_DIR, "scripts", "launch-local-app.js")], {
    cwd: PROJECT_DIR,
    env: {
      ...process.env,
      CODEX_TOKEN_DASHBOARD_PORT: String(launcherPort),
      CODEX_TOKEN_DASHBOARD_NO_OPEN: "1",
      CODEX_SESSION_LOG_ROOT: sessionRoot,
      CODEX_USAGE_DB_PATH: dbPath
    },
    stdio: ["ignore", "pipe", "pipe"]
  });

  const logs = captureProcessLogs(launcherProcess);
  let health = null;
  try {
    await onceExit(launcherProcess);
    if (launcherProcess.exitCode !== 0) {
      throw new Error(`Launcher exited with code ${launcherProcess.exitCode}.\n${logs.join("\n")}`);
    }

    health = await waitForPostExitHealth(launcherUrl, logs);
    assertEqual(health.appId, APP_ID, "launcher health appId");
    assertEqual(health.featureVersion, "codex-token-dashboard-v3", "launcher health featureVersion");
    assertEqual(health.apiContractVersion, API_CONTRACT_VERSION, "launcher health apiContractVersion");
    assertEqual(health.runtimeFingerprint, EXPECTED_RUNTIME_STATE.runtimeFingerprint, "launcher health runtimeFingerprint");
    assertEqual(health.codexUsageDashboard, true, "launcher health codexUsageDashboard");
    assertEqual(health.codexUsageProxy, true, "launcher health codexUsageProxy");
  } finally {
    if (health?.pid) {
      await stopPid(Number(health.pid));
    }
    if (launcherProcess.exitCode === null) {
      await stopProcess(launcherProcess);
    }
  }
}

async function assertLauncherReplacesStaleRuntime(sessionRoot, dbPath) {
  const stalePort = await getFreePort();
  const staleProcess = childProcess.spawn(
    process.execPath,
    ["-e", `
      const http = require("node:http");
      const port = Number(process.env.PORT);
      const server = http.createServer((request, response) => {
        if (request.url === "/api/health") {
          response.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
          response.end(JSON.stringify({
            ok: true,
            appId: "codex-token-dashboard",
            featureVersion: "codex-token-dashboard-v1",
            apiContractVersion: "codex-token-dashboard-usage-contract-v0",
            runtimeFingerprint: "stale-runtime-fingerprint",
            checkoutIdentity: { rootDir: "/stale", gitHead: "stale" },
            codexUsageDashboard: true,
            codexUsageProxy: true,
            pid: process.pid,
            port
          }));
          return;
        }
        response.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
        response.end("stale runtime");
      });
      server.listen(port, "127.0.0.1", () => {
        console.log("stale runtime listening on " + port);
      });
    `],
    {
      cwd: PROJECT_DIR,
      env: {
        ...process.env,
        PORT: String(stalePort)
      },
      stdio: ["ignore", "pipe", "pipe"]
    }
  );

  const staleLogs = captureProcessLogs(staleProcess);
  const launcherProcess = childProcess.spawn(process.execPath, [path.join(PROJECT_DIR, "scripts", "launch-local-app.js")], {
    cwd: PROJECT_DIR,
    env: {
      ...process.env,
      CODEX_TOKEN_DASHBOARD_PORT: String(stalePort),
      CODEX_TOKEN_DASHBOARD_NO_OPEN: "1",
      CODEX_SESSION_LOG_ROOT: sessionRoot,
      CODEX_USAGE_DB_PATH: dbPath
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  const launcherLogs = captureProcessLogs(launcherProcess);
  let health = null;

  try {
    await onceExit(launcherProcess);
    if (launcherProcess.exitCode !== 0) {
      throw new Error(`Launcher exited with code ${launcherProcess.exitCode}.\n${launcherLogs.join("\n")}`);
    }

    health = await waitForPostExitHealth(`http://127.0.0.1:${stalePort}`, launcherLogs);
    assertEqual(health.appId, APP_ID, "stale runtime launcher health appId");
    assertEqual(health.featureVersion, "codex-token-dashboard-v3", "stale runtime launcher health featureVersion");
    assertEqual(health.apiContractVersion, API_CONTRACT_VERSION, "stale runtime launcher health apiContractVersion");
    assertEqual(health.runtimeFingerprint, EXPECTED_RUNTIME_STATE.runtimeFingerprint, "stale runtime launcher health runtimeFingerprint");
    assertEqual(health.codexUsageDashboard, true, "stale runtime launcher health codexUsageDashboard");
    assertEqual(health.codexUsageProxy, true, "stale runtime launcher health codexUsageProxy");
  } finally {
    if (health?.pid) {
      await stopPid(Number(health.pid));
    }
    if (launcherProcess.exitCode === null) {
      await stopProcess(launcherProcess);
    }
    if (staleProcess.exitCode === null) {
      await stopProcess(staleProcess);
    }
  }

  if (staleLogs.length && !/stale runtime listening/.test(staleLogs.join("\n"))) {
    throw new Error(`Stale runtime server did not start as expected.\n${staleLogs.join("\n")}`);
  }
}

async function assertLauncherIgnoresInheritedAnalyticsEnv(sessionRoot, dbPath) {
  const pollutedPort = await getFreePort();
  const pollutedUrl = `http://127.0.0.1:${pollutedPort}`;
  const launcherProcess = childProcess.spawn(process.execPath, [path.join(PROJECT_DIR, "scripts", "launch-local-app.js")], {
    cwd: PROJECT_DIR,
    env: {
      ...process.env,
      CODEX_TOKEN_DASHBOARD_PORT: String(pollutedPort),
      CODEX_TOKEN_DASHBOARD_NO_OPEN: "1",
      CODEX_SESSION_LOG_ROOT: sessionRoot,
      CODEX_USAGE_DB_PATH: dbPath,
      CODEX_USAGE_SOURCE: "auto",
      CODEX_USAGE_WORKSPACE_ID: "not-a-uuid",
      OPENAI_WORKSPACE_ID: "still-not-a-uuid",
      CODEX_ANALYTICS_API_KEY: "sk-test",
      OPENAI_API_KEY: "sk-test"
    },
    stdio: ["ignore", "pipe", "pipe"]
  });

  const launcherLogs = captureProcessLogs(launcherProcess);
  let health = null;

  try {
    await onceExit(launcherProcess);
    if (launcherProcess.exitCode !== 0) {
      throw new Error(`Launcher exited with code ${launcherProcess.exitCode} when analytics env was polluted.\n${launcherLogs.join("\n")}`);
    }

    health = await waitForPostExitHealth(pollutedUrl, launcherLogs);
    assertEqual(health.codexUsageSource, "session-ledger", "polluted env launcher usage source");

    const report = await requestJson(`${pollutedUrl}/api/codex/usage?startDate=2026-04-01&endDate=2026-06-12`);
    assertEqual(report.source, "session-ledger", "polluted env report source");
    assertEqual(report.rowCount, 3, "polluted env report rowCount");
  } finally {
    if (health?.pid) {
      await stopPid(Number(health.pid));
    }
    if (launcherProcess.exitCode === null) {
      await stopProcess(launcherProcess);
    }
  }
}

async function assertLauncherRejectsNonCanonicalCheckout() {
  const tempCheckout = await fs.mkdtemp(path.join(tempDir, "launcher-copy-"));
  const copiedLauncher = path.join(tempCheckout, "launch-local-app.js");
  await fs.copyFile(path.join(PROJECT_DIR, "scripts", "launch-local-app.js"), copiedLauncher);

  const result = childProcess.spawnSync(process.execPath, [copiedLauncher], {
    cwd: tempCheckout,
    env: {
      ...process.env,
      CODEX_TOKEN_DASHBOARD_NO_OPEN: "1"
    },
    encoding: "utf8"
  });

  if (result.status === 0) {
    throw new Error("Expected a copied launcher to reject a non-canonical checkout, but it exited successfully.");
  }

  const output = `${result.stdout || ""}\n${result.stderr || ""}`;
  if (!output.includes("This launcher only runs from the canonical checkout")) {
    throw new Error(`Copied launcher did not report the canonical checkout guard.\n${output}`);
  }
}

async function assertServerRejectsNonCanonicalCheckout() {
  const tempCheckout = await fs.mkdtemp(path.join(tempDir, "server-copy-"));
  const copiedServer = path.join(tempCheckout, "server.js");
  await fs.copyFile(path.join(PROJECT_DIR, "server", "server.js"), copiedServer);

  const result = childProcess.spawnSync(process.execPath, [copiedServer], {
    cwd: tempCheckout,
    env: process.env,
    encoding: "utf8"
  });

  if (result.status === 0) {
    throw new Error("Expected a copied server to reject a non-canonical checkout, but it exited successfully.");
  }

  const output = `${result.stdout || ""}\n${result.stderr || ""}`;
  if (!output.includes("This server only runs from the canonical checkout")) {
    throw new Error(`Copied server did not report the canonical checkout guard.\n${output}`);
  }
}

async function assertStaticPage(baseUrl) {
  const response = await requestText(`${baseUrl}/`);
  if (response.statusCode !== 200 || !response.body.includes("Codex Token Dashboard") || !response.body.includes("app.js")) {
    throw new Error(`Static page contract failed: HTTP ${response.statusCode}: ${response.body}`);
  }
}

async function assertUsageContract(baseUrl) {
  const report = await requestJson(`${baseUrl}/api/codex/usage?startDate=2026-04-01&endDate=2026-06-12`);
  assertEqual(report.source, "session-ledger", "usage source");
  assertEqual(report.rowCount, 3, "usage rowCount");
  if (!report.rows.some((row) => row.date > "2026-04-03")) {
    throw new Error(`Expected usage rows after 2026-04-03, got ${JSON.stringify(report.rows.map((row) => row.date))}`);
  }
  assertEqual(report.totals.inputTokens, 3060, "usage inputTokens");
  assertEqual(report.totals.cachedInputTokens, 430, "usage cachedInputTokens");
  assertEqual(report.totals.outputTokens, 530, "usage outputTokens");
  assertEqual(report.totals.totalTokens, 4020, "usage totalTokens");
  assertEqual(report.availableModels.length, 3, "usage availableModels");
  assertEqual(report.availableOriginators.length, 2, "usage availableOriginators");
  assertEqual(report.rows[0].date, "2026-04-08", "usage first row date");

  const filtered = await requestJson(`${baseUrl}/api/codex/usage?startDate=2026-04-01&endDate=2026-06-12&model=gpt-5.4%20medium`);
  assertEqual(filtered.rowCount, 1, "filtered rowCount");
  assertEqual(filtered.totals.totalTokens, 1000, "filtered totalTokens");

  const empty = await requestJson(`${baseUrl}/api/codex/usage?startDate=2026-04-01&endDate=2026-06-12&model=does-not-exist`);
  assertEqual(empty.rowCount, 0, "empty filtered rowCount");
}

async function assertAnalyticsApiRequestRegression() {
  const originalFetch = global.fetch;
  const requests = [];
  const pages = [
    {
      page: {
        rows: [
          {
            date: "2026-04-01",
            scopeType: "workspace",
            scopeId: "workspace-001",
            scopeLabel: "POLITICO Workspace",
            model: "gpt-5.5 xfast",
            inputTokens: 10,
            cachedInputTokens: 2,
            outputTokens: 3,
            totalTokens: 15
          }
        ],
        has_more: true,
        next_page: "page-2"
      }
    },
    {
      page: {
        rows: [
          {
            date: "2026-04-02",
            scopeType: "user",
            scopeId: "user-001",
            scopeLabel: "Jane Doe",
            model: "gpt-5.4 mini medium",
            inputTokens: 4,
            cachedInputTokens: 1,
            outputTokens: 2,
            totalTokens: 7
          }
        ],
        has_more: false,
        next_page: ""
      }
    }
  ];

  global.fetch = async (url) => {
    requests.push(String(url));
    const payload = pages[requests.length - 1] || pages[pages.length - 1];
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify(payload)
    };
  };

  try {
    const { buildCodexUsageReport } = require("../server/codex-usage");
    const report = await buildCodexUsageReport({
      workspaceId: "workspace-123",
      startDate: "2026-04-01",
      endDate: "2026-04-03",
      usageSource: "api",
      apiKey: "test-key"
    });

    assertEqual(requests.length, 2, "analytics pagination request count");

    const firstRequest = new URL(requests[0]);
    assertEqual(firstRequest.origin + firstRequest.pathname, "https://api.chatgpt.com/v1/analytics/codex/workspaces/workspace-123/usage", "analytics request path");
    assertEqual(firstRequest.searchParams.get("start_time"), "1775001600", "analytics start_time");
    assertEqual(firstRequest.searchParams.get("end_time"), "1775260800", "analytics end_time");
    assertEqual(firstRequest.searchParams.get("group_by"), "day", "analytics group_by");
    assertEqual(firstRequest.searchParams.get("limit"), "100", "analytics limit");
    assertEqual(firstRequest.searchParams.get("group"), "workspace", "analytics group");
    assertEqual(firstRequest.searchParams.get("page"), null, "analytics first page token");

    const secondRequest = new URL(requests[1]);
    assertEqual(secondRequest.searchParams.get("page"), "page-2", "analytics next page token");
    assertEqual(report.rowCount, 2, "analytics normalized rowCount");
    assertEqual(report.availableModels.length, 2, "analytics normalized availableModels");
    assertEqual(report.availableScopes.length, 2, "analytics normalized availableScopes");
    assertEqual(report.totals.totalTokens, 22, "analytics normalized totalTokens");
  } finally {
    global.fetch = originalFetch;
  }
}

async function waitForPostExitHealth(baseUrl, logs) {
  for (let attempt = 1; attempt <= 40; attempt += 1) {
    try {
      return await requestJson(`${baseUrl}/api/health`);
    } catch (error) {
      if (attempt === 40) {
        throw new Error(`Launcher did not leave a listening server at ${baseUrl}.\n${logs.join("\n")}\nLast error: ${error.message}`);
      }
      await delay(250);
    }
  }
}

async function assertCommandLaunchersExecutable() {
  const commandFiles = await findCommandFiles(PROJECT_DIR);
  for (const filePath of commandFiles) {
    const stat = await fs.stat(filePath);
    if ((stat.mode & 0o111) !== 0o111) {
      throw new Error(`Launcher is not executable: ${path.relative(PROJECT_DIR, filePath)}. Run npm run prepare or reinstall to repair permissions.`);
    }
  }
}

function assertEqual(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(`${label} mismatch: expected ${expected}, got ${actual}`);
  }
}

function captureProcessLogs(processHandle) {
  const lines = [];
  const append = (streamName, chunk) => {
    const text = String(chunk || "");
    for (const line of text.split(/\r?\n/).filter(Boolean)) {
      lines.push(`[server ${streamName}] ${line}`);
      if (lines.length > 120) lines.shift();
    }
  };
  processHandle.stdout.on("data", (chunk) => append("stdout", chunk));
  processHandle.stderr.on("data", (chunk) => append("stderr", chunk));
  return lines;
}

async function findCommandFiles(rootDir) {
  const results = [];
  await walk(rootDir, results);
  return results;
}

async function walk(currentDir, results) {
  const entries = await fs.readdir(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === ".git" || entry.name === "node_modules") continue;
      await walk(fullPath, results);
      continue;
    }
    if (entry.isFile() && entry.name.endsWith(".command")) {
      results.push(fullPath);
    }
  }
}

async function waitForHealth(baseUrl, logs) {
  for (let attempt = 1; attempt <= 40; attempt += 1) {
    if (serverProcess.exitCode !== null) {
      throw new Error(`Server exited before readiness.\n${logs.join("\n")}`);
    }

    try {
      return await requestJson(`${baseUrl}/api/health`);
    } catch (error) {
      if (attempt === 40) {
        throw new Error(`Server did not become ready at ${baseUrl}.\n${logs.join("\n")}\nLast error: ${error.message}`);
      }
      await delay(250);
    }
  }
}

function requestText(url) {
  return new Promise((resolve, reject) => {
    const request = http.get(url, { timeout: 1500 }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => {
        body += chunk;
      });
      response.on("end", () => resolve({ statusCode: response.statusCode, body }));
    });
    request.on("timeout", () => request.destroy(new Error("request timed out")));
    request.on("error", reject);
  });
}

function requestJson(url) {
  return new Promise((resolve, reject) => {
    const request = http.get(url, { timeout: 1500 }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => {
        body += chunk;
      });
      response.on("end", () => {
        if (response.statusCode < 200 || response.statusCode >= 300) {
          reject(new Error(`HTTP ${response.statusCode}: ${body}`));
          return;
        }
        try {
          resolve(JSON.parse(body));
        } catch (error) {
          reject(error);
        }
      });
    });
    request.on("timeout", () => request.destroy(new Error("request timed out")));
    request.on("error", reject);
  });
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function stopProcess(processHandle) {
  if (!processHandle || processHandle.exitCode !== null) return;
  if (process.platform === "win32") {
    childProcess.spawnSync("taskkill", ["/pid", String(processHandle.pid), "/T", "/F"], { stdio: "ignore" });
    return;
  }
  processHandle.kill("SIGTERM");
  await Promise.race([
    onceExit(processHandle),
    delay(3000).then(() => {
      if (processHandle.exitCode === null) processHandle.kill("SIGKILL");
    })
  ]);
}

function onceExit(processHandle) {
  return new Promise((resolve) => {
    if (processHandle.exitCode !== null) {
      resolve();
      return;
    }
    processHandle.once("exit", resolve);
  });
}

async function stopPid(pid) {
  if (!pid || !Number.isFinite(pid) || pid <= 0) return;
  if (process.platform === "win32") {
    childProcess.spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
    return;
  }

  try {
    process.kill(pid, "SIGTERM");
    await Promise.race([
      delay(500),
      waitForPidExit(pid)
    ]);
  } catch {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // Ignore stale process races.
    }
  }
}

function waitForPidExit(pid) {
  return new Promise((resolve) => {
    const timer = setInterval(() => {
      try {
        process.kill(pid, 0);
      } catch {
        clearInterval(timer);
        resolve();
      }
    }, 100);
    setTimeout(() => {
      clearInterval(timer);
      resolve();
    }, 1500);
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
