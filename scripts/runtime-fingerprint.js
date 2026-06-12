const childProcess = require("node:child_process");
const path = require("node:path");

function getCheckoutIdentity(rootDir) {
  const resolvedRootDir = path.resolve(rootDir);
  const gitHead = execGit(resolvedRootDir, ["rev-parse", "HEAD"]) || "unknown";

  return {
    rootDir: resolvedRootDir,
    gitHead
  };
}

function buildRuntimeFingerprint({ featureVersion, checkoutIdentity }) {
  const normalizedFeatureVersion = String(featureVersion || "").trim();
  const normalizedCheckoutIdentity = {
    rootDir: String(checkoutIdentity?.rootDir || "").trim(),
    gitHead: String(checkoutIdentity?.gitHead || "").trim()
  };

  return {
    featureVersion: normalizedFeatureVersion,
    checkoutIdentity: normalizedCheckoutIdentity,
    runtimeFingerprint: [
      normalizedFeatureVersion,
      normalizedCheckoutIdentity.gitHead || "unknown",
      normalizedCheckoutIdentity.rootDir || "unknown-root"
    ].join("::")
  };
}

function execGit(cwd, args) {
  try {
    return String(childProcess.execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"]
    })).trim();
  } catch {
    return "";
  }
}

module.exports = {
  buildRuntimeFingerprint,
  getCheckoutIdentity
};
