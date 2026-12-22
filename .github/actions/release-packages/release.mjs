import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const { BEFORE_SHA, VERSION_SHA, npm_execpath: pnpmPath } = process.env;
const sha = /^[0-9a-f]{40}$/;
if (!sha.test(BEFORE_SHA ?? "") || !sha.test(VERSION_SHA ?? "")) {
  throw new Error("Expected full commit SHAs for the version commit and its parent.");
}

const [pnpmCommand, ...pnpmArgs] = /\.[cm]?js$/i.test(pnpmPath ?? "")
  ? [process.execPath, pnpmPath]
  : [pnpmPath || "pnpm"];

function pnpm(...args) {
  execFileSync(pnpmCommand, [...pnpmArgs, ...args], { stdio: "inherit" });
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8" });
}

function verifyReleaseTags(refs) {
  for (const ref of refs) {
    const commit = git("rev-list", "-n1", ref, "--").trim();
    if (commit !== VERSION_SHA) {
      throw new Error(`Release tag ${ref} points to ${commit}, expected ${VERSION_SHA}.`);
    }
  }
}

function getVersionChanges() {
  const manifests = git(
    "diff",
    "--no-renames",
    "--name-only",
    "--diff-filter=M",
    "-z",
    BEFORE_SHA,
    VERSION_SHA,
    "--",
    ":(glob)packages/*/package.json",
    ":(glob)packages/plugins/*/package.json",
  );
  const packages = new Map();
  for (const path of manifests.split("\0").filter(Boolean)) {
    const previous = JSON.parse(git("show", `${BEFORE_SHA}:${path}`));
    const current = JSON.parse(git("show", `${VERSION_SHA}:${path}`));
    if (!current.private && current.name === previous.name && current.version && current.version !== previous.version) {
      packages.set(current.name, { version: current.version, directory: dirname(path) });
    }
  }
  return packages;
}

function createGitHubRelease(tag, { version, directory }) {
  const release = spawnSync("gh", ["release", "view", tag], { encoding: "utf8" });
  if (release.status === 0) {
    return;
  }
  if (release.error || !/release not found/i.test(release.stderr)) {
    throw new Error(`Could not check the GitHub release for ${tag}. ${release.error?.message ?? release.stderr}`);
  }

  const changelog = readFileSync(join(directory, "CHANGELOG.md"), "utf8");
  const headings = [...changelog.matchAll(/^## (.+)$/gm)];
  const index = headings.findIndex((heading) => heading[1].trim() === version);
  if (index === -1) {
    throw new Error(`Could not find release notes for ${tag} in the package changelog.`);
  }
  const heading = headings[index];
  const notes = changelog.slice(heading.index + heading[0].length, headings[index + 1]?.index).trim();
  execFileSync("gh", ["release", "create", tag, "--verify-tag", "--title", tag, "--notes", notes], {
    stdio: "inherit",
  });
}

const packages = getVersionChanges();
if (packages.size === 0) {
  console.log("No public package versions changed.");
  process.exit(0);
}

const tagRefs = [...packages].map(([name, { version }]) => `refs/tags/${name}@${version}`);
const existingRefs = new Set(
  git("for-each-ref", "--format=%(refname)", "--", ...tagRefs)
    .trim()
    .split(/\r?\n/),
);
verifyReleaseTags(tagRefs.filter((ref) => existingRefs.has(ref)));

const tempRoot = realpathSync(tmpdir());
const releaseDir = mkdtempSync(join(tempRoot, "figmatic-release-"));
try {
  const planPath = join(releaseDir, "publish-plan.json");
  const packDir = join(releaseDir, "packed");

  pnpm("exec", "changeset", "publish-plan", "--output", planPath);
  const plan = JSON.parse(readFileSync(planPath, "utf8"));
  if (plan?.version !== 1 || !Array.isArray(plan.plan) || !plan.plan.every(Array.isArray)) {
    throw new Error("Expected a Changesets version 1 publish plan with release groups.");
  }

  const matchingPlan = plan.plan
    .map((group) => group.filter(({ name, version }) => packages.get(name)?.version === version))
    .filter((group) => group.length > 0);
  const publishPackages = matchingPlan.flat().filter(({ kind }) => kind === "publish");
  if (publishPackages.length > 0) {
    const filters = publishPackages.flatMap(({ name }) => ["--filter", name]);
    pnpm("--recursive", "--fail-if-no-match", ...filters, "run", "build");
  }

  if (matchingPlan.length > 0) {
    writeFileSync(planPath, JSON.stringify({ ...plan, plan: matchingPlan }));
    pnpm("exec", "changeset", "pack", "--from-publish-plan", planPath, "--out-dir", packDir);
    pnpm("exec", "changeset", "publish", "--from-pack-dir", packDir);
  }

  // Each selected version is now published or was already on npm when the plan was read.
  verifyReleaseTags(tagRefs);
  execFileSync("git", ["push", "origin", ...tagRefs], { stdio: "inherit" });
  for (const [name, pkg] of packages) {
    createGitHubRelease(`${name}@${pkg.version}`, pkg);
  }
} finally {
  const resolvedDir = realpathSync(releaseDir);
  if (resolvedDir !== releaseDir || dirname(resolvedDir) !== tempRoot) {
    throw new Error("Unexpected Changesets temporary directory path.");
  }
  rmSync(resolvedDir, { recursive: true });
}
