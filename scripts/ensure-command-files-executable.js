#!/usr/bin/env node

const fs = require("node:fs/promises");
const path = require("node:path");

const PROJECT_DIR = path.resolve(__dirname, "..");
const IGNORED_DIRS = new Set([".git", "node_modules"]);

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});

async function main() {
  const commandFiles = await findCommandFiles(PROJECT_DIR);
  for (const filePath of commandFiles) {
    await ensureExecutable(filePath);
  }
  if (commandFiles.length) {
    console.log(`Ensured executable permissions for ${commandFiles.length} Mac launcher${commandFiles.length === 1 ? "" : "s"}.`);
  }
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
      if (IGNORED_DIRS.has(entry.name)) continue;
      await walk(fullPath, results);
      continue;
    }
    if (entry.isFile() && entry.name.endsWith(".command")) {
      results.push(fullPath);
    }
  }
}

async function ensureExecutable(filePath) {
  const stat = await fs.stat(filePath);
  const desiredMode = stat.mode | 0o111;
  if ((stat.mode & 0o111) === 0o111) return;
  await fs.chmod(filePath, desiredMode);
}
