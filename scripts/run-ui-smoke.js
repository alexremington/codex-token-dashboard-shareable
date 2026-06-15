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
const APP_NAME = "Codex Token Dashboard";
const URL_ENV = "CODEX_TOKEN_DASHBOARD_URL";
const READY_PATH = "/api/health";
const READY_ATTEMPTS = 80;
const READY_DELAY_MS = 250;
const EXPECTED_RUNTIME_STATE = buildRuntimeFingerprint({
  featureVersion: "codex-token-dashboard-v3",
  checkoutIdentity: getCheckoutIdentity(PROJECT_DIR)
});

let serverProcess = null;
let smokeStagingDir = "";

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  smokeStagingDir = await fs.mkdtemp(path.join(os.tmpdir(), "codex-token-dashboard-staging-"));
  const sessionRoot = path.join(smokeStagingDir, "sessions");
  const dbPath = path.join(smokeStagingDir, "codex-usage-ledger.sqlite");
  await writeSmokeSessionFixtures(sessionRoot);

  const serverEnv = {
    ...process.env,
    HOST: "127.0.0.1",
    PORT: String(port),
    CODEX_TOKEN_DASHBOARD_STATIC_DIR: PUBLIC_DIR,
    CODEX_SESSION_LOG_ROOT: sessionRoot,
    CODEX_USAGE_DB_PATH: dbPath
  };

  serverProcess = childProcess.spawn(process.execPath, [SERVER_SCRIPT], {
    cwd: PROJECT_DIR,
    env: serverEnv,
    stdio: ["ignore", "pipe", "pipe"]
  });

  const serverLogs = captureProcessLogs(serverProcess, APP_NAME);

  try {
    await waitForReady(baseUrl, serverProcess, serverLogs);
    const health = await requestJson(`${baseUrl}${READY_PATH}`);
    if (health.runtimeFingerprint !== EXPECTED_RUNTIME_STATE.runtimeFingerprint) {
      throw new Error(`Unexpected runtime fingerprint from ${READY_PATH}: ${JSON.stringify(health)}`);
    }
    const smokeExitCode = await runCommand(process.execPath, ["tests/playwright-smoke.js"], {
      ...process.env,
      [URL_ENV]: baseUrl,
      CODEX_SESSION_LOG_ROOT: sessionRoot,
      CODEX_USAGE_DB_PATH: dbPath
    });
    process.exitCode = smokeExitCode;
  } finally {
    await stopProcess(serverProcess);
    if (smokeStagingDir) {
      await fs.rm(smokeStagingDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}

async function writeSmokeSessionFixtures(sessionRoot) {
  await fs.mkdir(path.join(sessionRoot, "nested"), { recursive: true });
  await fs.writeFile(path.join(sessionRoot, "session-a.jsonl"), codexUsageDashboardSmokeFixture(), "utf8");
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
  }), "utf8");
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
  }), "utf8");

  const juneSpikeSessions = [
    { file: "session-d.jsonl", sessionId: "019ebc40-3560-77f2-82d0-4692b1fea020", timestamp: "2026-06-08T10:15:00.000Z", originator: "codex-cli" },
    { file: "session-e.jsonl", sessionId: "019ebc40-3560-77f2-82d0-4692b1fea021", timestamp: "2026-06-08T15:45:00.000Z", originator: "codex-tui" },
    { file: "session-f.jsonl", sessionId: "019ebc40-3560-77f2-82d0-4692b1fea022", timestamp: "2026-06-09T10:15:00.000Z", originator: "codex-cli" },
    { file: "session-g.jsonl", sessionId: "019ebc40-3560-77f2-82d0-4692b1fea023", timestamp: "2026-06-09T15:45:00.000Z", originator: "codex-tui" },
    { file: "session-h.jsonl", sessionId: "019ebc40-3560-77f2-82d0-4692b1fea024", timestamp: "2026-06-10T10:15:00.000Z", originator: "codex-cli" },
    { file: "session-i.jsonl", sessionId: "019ebc40-3560-77f2-82d0-4692b1fea025", timestamp: "2026-06-10T15:45:00.000Z", originator: "codex-tui" },
    { file: "session-j.jsonl", sessionId: "019ebc40-3560-77f2-82d0-4692b1fea026", timestamp: "2026-06-11T10:15:00.000Z", originator: "codex-cli" },
    { file: "session-k.jsonl", sessionId: "019ebc40-3560-77f2-82d0-4692b1fea027", timestamp: "2026-06-11T15:45:00.000Z", originator: "codex-tui" },
    { file: "session-l.jsonl", sessionId: "019ebc40-3560-77f2-82d0-4692b1fea028", timestamp: "2026-06-12T10:15:00.000Z", originator: "codex-cli" },
    { file: "session-m.jsonl", sessionId: "019ebc40-3560-77f2-82d0-4692b1fea029", timestamp: "2026-06-12T15:45:00.000Z", originator: "codex-tui" }
  ];

  await Promise.all(juneSpikeSessions.map((session) => fs.writeFile(
    path.join(sessionRoot, "nested", session.file),
    createCompletedCodexSessionFixture({
      sessionId: session.sessionId,
      parentThreadId: "019ebc2d-2f07-77c3-a745-32901f2e040d",
      timestamp: session.timestamp,
      originator: session.originator,
      cliVersion: "0.139.0",
      model: "gpt-5.4 medium",
      firstTokens: {
        input_tokens: 500,
        cached_input_tokens: 100,
        output_tokens: 100,
        total_tokens: 700
      },
      finalTokens: {
        input_tokens: 900,
        cached_input_tokens: 150,
        output_tokens: 150,
        total_tokens: 1200
      },
      durationMs: 940,
      timeToFirstTokenMs: 220,
      lastMessage: "Captured the June density spike."
    }),
    "utf8"
  )));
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

function captureProcessLogs(processHandle, label) {
  const lines = [];
  const append = (streamName, chunk) => {
    const text = String(chunk || "");
    text.split(/\r?\n/).filter(Boolean).forEach((line) => {
      lines.push(`[${label} ${streamName}] ${line}`);
      if (lines.length > 120) lines.shift();
    });
  };

  processHandle.stdout.on("data", (chunk) => append("stdout", chunk));
  processHandle.stderr.on("data", (chunk) => append("stderr", chunk));
  return lines;
}

async function waitForReady(baseUrl, processHandle, serverLogs) {
  for (let attempt = 1; attempt <= READY_ATTEMPTS; attempt += 1) {
    if (processHandle.exitCode !== null) {
      throw new Error(`${APP_NAME} server exited before it became ready.\n${serverLogs.join("\n")}`);
    }

    try {
      const health = await requestJson(`${baseUrl}${READY_PATH}`);
      if (health.appId !== "codex-token-dashboard") {
        throw new Error(`Unexpected app id from ${READY_PATH}: ${JSON.stringify(health)}`);
      }
      return;
    } catch (error) {
      if (attempt === READY_ATTEMPTS) {
        throw new Error(`${APP_NAME} did not become ready at ${baseUrl}.\n${serverLogs.join("\n")}\nLast error: ${error.message}`);
      }
      await delay(READY_DELAY_MS);
    }
  }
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

function runCommand(command, args, env) {
  return new Promise((resolve, reject) => {
    const child = childProcess.spawn(command, args, {
      cwd: PROJECT_DIR,
      env,
      stdio: "inherit"
    });
    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (signal) {
        reject(new Error(`${command} exited with signal ${signal}`));
        return;
      }
      resolve(code || 0);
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

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
