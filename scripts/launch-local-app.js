#!/usr/bin/env node

const childProcess = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");

const PROJECT_DIR = path.resolve(__dirname, "..");
const APP_ID = "codex-token-dashboard";
const APP_NAME = "Codex Token Dashboard";
const SERVER_SCRIPT = path.join("server", "server.js");
const PORT_CANDIDATES = [5195, 5196, 5197, 5198, 5199, 5200];
const EXPECTED_FEATURE_VERSION = "codex-token-dashboard-v3";

assertCanonicalCheckout(PROJECT_DIR);

const managedPlatform = require("../vendor/managed-app/scripts/platform");
const { buildRuntimeFingerprint, getCheckoutIdentity } = require("./runtime-fingerprint");

const CHECKOUT_IDENTITY = getCheckoutIdentity(PROJECT_DIR);
const EXPECTED_RUNTIME_STATE = buildRuntimeFingerprint({
  featureVersion: EXPECTED_FEATURE_VERSION,
  checkoutIdentity: CHECKOUT_IDENTITY
});
const REQUIRED_HEALTH = {
  appId: APP_ID,
  featureVersion: EXPECTED_FEATURE_VERSION,
  apiContractVersion: "codex-token-dashboard-usage-contract-v2",
  runtimeFingerprint: EXPECTED_RUNTIME_STATE.runtimeFingerprint,
  codexUsageDashboard: true,
  codexUsageProxy: true
};

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});

async function main() {
  loadDotEnv(path.join(PROJECT_DIR, ".env"));

  const configuredPort = String(process.env.CODEX_TOKEN_DASHBOARD_PORT || process.env.PORT || "").trim();
  const usageSource = String(process.env.CODEX_USAGE_SOURCE || "").trim().toLowerCase();
  const port = await selectPort({ configuredPort });
  const url = `http://127.0.0.1:${port}`;
  const env = launchEnvironment({
    port,
    preserveAnalyticsEnv: usageSource === "api"
  });

  if (!(await isPortListening(port))) {
    console.log(`Starting ${APP_NAME}...`);
    startServer({ env });
  } else if (await appReady(port)) {
    console.log(`${APP_NAME} is already running.`);
  } else if (await appMatchesApp(port)) {
    console.log(`Restarting ${APP_NAME} to load the current runtime.`);
    await stopPortProcess(port);
    startServer({ env });
  } else {
    throw new Error(`Port ${port} is already in use by a different local process. Stop that process or set CODEX_TOKEN_DASHBOARD_PORT in .env.`);
  }

  console.log(`Waiting for ${url}...`);
  await waitForReady({ port });
  console.log(`Opening ${url}`);
  managedPlatform.openUrl(url, { noOpen: process.env.CODEX_TOKEN_DASHBOARD_NO_OPEN === "1" });
}

function assertCanonicalCheckout(projectDir) {
  const requiredMarkers = [
    path.join(projectDir, "package.json"),
    path.join(projectDir, "vendor", "managed-app", "scripts", "platform.js"),
    path.join(projectDir, "server", "server.js"),
    path.join(projectDir, "scripts", "runtime-fingerprint.js")
  ];
  if (requiredMarkers.every((filePath) => fs.existsSync(filePath))) return;

  throw new Error(
    `This launcher only runs from the canonical checkout for this repo. ` +
    `Current checkout: ${projectDir}.`
  );
}

function loadDotEnv(filePath) {
  const fs = require("node:fs");
  if (!fs.existsSync(filePath)) return;

  const text = fs.readFileSync(filePath, "utf8");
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

function launchEnvironment({ port, preserveAnalyticsEnv }) {
  const defaultPath = managedPlatform.defaultCommandPath();
  const env = {
    ...process.env,
    ...(defaultPath ? { PATH: defaultPath, Path: process.platform === "win32" ? defaultPath : process.env.Path } : {}),
    CODEX_TOKEN_DASHBOARD_PORT: String(port),
    PORT: String(port),
    CODEX_TOKEN_DASHBOARD_STATIC_DIR: path.join(PROJECT_DIR, "public")
  };

  if (!preserveAnalyticsEnv) {
    delete env.CODEX_USAGE_SOURCE;
    delete env.CODEX_USAGE_WORKSPACE_ID;
    delete env.OPENAI_WORKSPACE_ID;
    delete env.CODEX_ANALYTICS_API_KEY;
    delete env.OPENAI_API_KEY;
  }

  return env;
}

async function selectPort({ configuredPort }) {
  if (configuredPort) return Number(configuredPort);

  for (const port of PORT_CANDIDATES) {
    if ((await appMatchesApp(port)) || !(await isPortListening(port))) {
      return port;
    }
  }

  throw new Error("No Codex Token Dashboard port is available. Set CODEX_TOKEN_DASHBOARD_PORT in .env.");
}

async function appReady(port) {
  const health = await appHealth(port);
  return Boolean(
    health &&
    health.appId === REQUIRED_HEALTH.appId &&
    health.featureVersion === REQUIRED_HEALTH.featureVersion &&
    health.apiContractVersion === REQUIRED_HEALTH.apiContractVersion &&
    health.runtimeFingerprint === REQUIRED_HEALTH.runtimeFingerprint &&
    health.codexUsageDashboard === REQUIRED_HEALTH.codexUsageDashboard &&
    health.codexUsageProxy === REQUIRED_HEALTH.codexUsageProxy
  );
}

async function appMatchesApp(port) {
  const health = await appHealth(port);
  return Boolean(health && health.appId === APP_ID);
}

function appHealth(port) {
  return requestJson(`http://127.0.0.1:${port}/api/health`).catch(() => null);
}

async function waitForReady({ port }) {
  const url = `http://127.0.0.1:${port}`;
  for (let attempt = 1; attempt <= 80; attempt += 1) {
    if (await appReady(port)) {
      console.log(url);
      return;
    }
    await delay(250);
  }
  throw new Error(`Codex Token Dashboard server did not become ready in time at ${url}.`);
}

function requestJson(url) {
  return new Promise((resolve, reject) => {
    const request = http.request(url, { method: "GET", timeout: 1500 }, (response) => {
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
    request.end();
  });
}

function startServer({ env }) {
  const child = childProcess.spawn(process.execPath, [SERVER_SCRIPT], {
    cwd: PROJECT_DIR,
    env,
    stdio: "ignore",
    detached: true
  }).unref?.();
  return child;
}

async function isPortListening(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: "127.0.0.1", port });
    socket.once("connect", () => {
      socket.end();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}

async function stopPortProcess(port) {
  const health = await appHealth(port);
  if (health?.pid && Number.isFinite(Number(health.pid)) && Number(health.pid) > 0) {
    await stopProcessByPid(Number(health.pid));
    return;
  }

  if (process.platform === "win32") {
    const pidResult = childProcess.spawnSync(
      "powershell",
      [
        "-NoProfile",
        "-Command",
        `(Get-NetTCPConnection -LocalPort ${port} -State Listen | Select-Object -First 1 -ExpandProperty OwningProcess)`
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
    );
    const pid = Number(String(pidResult.stdout || "").trim());
    if (Number.isFinite(pid) && pid > 0) {
      childProcess.spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
    }
    return;
  }

  const pid = await getListeningPid(port);
  if (!pid) return;
  await stopProcessByPid(pid);
}

async function stopProcessByPid(pid) {
  try {
    if (process.platform === "win32") {
      childProcess.spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
      return;
    }

    process.kill(pid, "SIGTERM");
    await Promise.race([
      delay(500),
      waitForPidExit(pid)
    ]);
  } catch {
    try {
      if (process.platform !== "win32") process.kill(pid, "SIGKILL");
    } catch {
      // Ignore stale process races.
    }
  }
}

function getListeningPid(port) {
  return new Promise((resolve) => {
    const child = childProcess.spawn("lsof", ["-tiTCP:" + port, "-sTCP:LISTEN", "-n", "-P"], { stdio: ["ignore", "pipe", "ignore"] });
    let output = "";
    child.stdout.on("data", (chunk) => {
      output += chunk;
    });
    child.on("exit", () => {
      const pid = Number(String(output).trim().split(/\s+/)[0] || 0);
      resolve(Number.isFinite(pid) && pid > 0 ? pid : 0);
    });
    child.on("error", () => resolve(0));
  });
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
