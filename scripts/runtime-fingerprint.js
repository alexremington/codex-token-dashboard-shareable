const childProcess = require("node:child_process");
const crypto = require("node:crypto");
const path = require("node:path");

function getCheckoutIdentity(rootDir) {
  const resolvedRootDir = path.resolve(rootDir);
  const gitHead = execGit(resolvedRootDir, ["rev-parse", "HEAD"]) || "unknown";
  const workingTreeStatus = execGit(resolvedRootDir, ["status", "--porcelain=v1", "--untracked-files=normal"]);
  const workingTreeDigest = workingTreeStatus
    ? crypto.createHash("sha1").update(workingTreeStatus).digest("hex").slice(0, 12)
    : "clean";

  return {
    rootDir: resolvedRootDir,
    gitHead,
    workingTreeDigest
  };
}

function buildRuntimeFingerprint({ featureVersion, checkoutIdentity }) {
  const normalizedFeatureVersion = String(featureVersion || "").trim();
  const normalizedCheckoutIdentity = {
    rootDir: String(checkoutIdentity?.rootDir || "").trim(),
    gitHead: String(checkoutIdentity?.gitHead || "").trim(),
    workingTreeDigest: String(checkoutIdentity?.workingTreeDigest || "").trim()
  };

  return {
    featureVersion: normalizedFeatureVersion,
    checkoutIdentity: normalizedCheckoutIdentity,
    runtimeFingerprint: [
      normalizedFeatureVersion,
      normalizedCheckoutIdentity.gitHead || "unknown",
      normalizedCheckoutIdentity.workingTreeDigest || "clean",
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
