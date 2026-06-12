#!/usr/bin/env node

const childProcess = require("node:child_process");
const path = require("node:path");
const { defaultCommandPath } = require("../vendor/managed-app/scripts/platform");

const PROJECT_DIR = path.resolve(__dirname, "..");

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});

async function main() {
  assertWindowsPathHelpers();

  const result = childProcess.spawnSync(process.execPath, [path.join(PROJECT_DIR, "scripts", "check-server-contracts.js")], {
    cwd: PROJECT_DIR,
    env: process.env,
    stdio: "inherit"
  });
  if (result.error) throw result.error;
  if (result.status) process.exit(result.status);

  console.log("Windows portability checks passed.");
}

function assertWindowsPathHelpers() {
  const simulated = defaultCommandPath({
    platform: "win32",
    env: {
      Path: "C:\\Windows\\System32",
      ProgramFiles: "C:\\Program Files",
      "ProgramFiles(x86)": "C:\\Program Files (x86)",
      LOCALAPPDATA: "C:\\Users\\runner\\AppData\\Local",
      APPDATA: "C:\\Users\\runner\\AppData\\Roaming"
    },
    execPath: "C:\\Program Files\\nodejs\\node.exe",
    homeDir: "C:\\Users\\runner"
  });

  if (!simulated.includes("nodejs") || !simulated.includes("Program Files")) {
    throw new Error(`Windows PATH resolution regression: ${simulated}`);
  }
}
