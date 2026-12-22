import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { posix } from "node:path";
import { parseChangesetFile } from "@changesets/parse";

const rolldownConfig = "rolldown.config.mjs";
const baseSha = process.env.BASE_SHA;
if (!/^[\da-f]{40}$/i.test(baseSha ?? "")) {
  throw new Error("Provide the full pull request base commit in BASE_SHA.");
}

function changedFiles(...options) {
  return execFileSync("git", ["diff", "--name-only", "--no-renames", "-z", ...options, baseSha, "HEAD"], {
    encoding: "utf8",
  })
    .split("\0")
    .filter(Boolean);
}

const packages = new Map();
for (const root of ["packages", "packages/plugins"]) {
  if (!existsSync(root)) continue;

  for (const directory of readdirSync(root, { withFileTypes: true })) {
    if (!directory.isDirectory()) continue;

    const path = `${root}/${directory.name}`;
    const manifestPath = `${path}/package.json`;
    if (!existsSync(manifestPath)) continue;

    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    const configArg = posix.relative(path, rolldownConfig);
    const compileArgs = (manifest.scripts?.compile ?? "").split(/\s+/);
    const usesRolldownConfig = compileArgs.some(
      (arg, index) => arg === "--config" && compileArgs[index + 1] === configArg,
    );
    packages.set(path, { name: manifest.name, private: manifest.private, usesRolldownConfig });
  }
}

const changedPaths = new Set();
for (const file of changedFiles()) {
  if (file === rolldownConfig) {
    for (const [path, { usesRolldownConfig }] of packages) {
      if (usesRolldownConfig) changedPaths.add(path);
    }
    continue;
  }
  const match = /^(packages\/(?:plugins\/)?[^/]+)\//.exec(file);
  if (!match) continue;

  const [, path] = match;
  if (packages.has(path)) changedPaths.add(path);
}

const changesetPackages = new Set();
const knownNames = new Set([...packages.values()].map(({ name }) => name));
for (const file of changedFiles("--diff-filter=AM")) {
  const changeset = /^\.changeset\/(?:pre\/)?([^./][^/]*\.md)$/.exec(file);
  if (!changeset || /^(?:README|AGENTS|CLAUDE|GEMINI)\.md$/i.test(changeset[1])) continue;

  const contents = execFileSync("git", ["show", `HEAD:${file}`], { encoding: "utf8" });
  const { releases } = parseChangesetFile(contents);
  for (const { name, type } of releases) {
    if (!knownNames.has(name)) throw new Error(`${file} references an unknown workspace package: ${name}.`);
    if (type !== "none") changesetPackages.add(name);
  }
}

const affected = [...changedPaths].map((path) => packages.get(path));
const missing = affected.filter(({ name, private: isPrivate }) => !isPrivate && !changesetPackages.has(name));
if (missing.length) {
  throw new Error(
    `Add or update a .changeset/*.md file with a version bump for each changed package: ${missing.map(({ name }) => name).join(", ")}.`,
  );
}

if (affected.length === 0) {
  console.log("The pull request contains no package changes to build or test.");
} else {
  console.log(`Validating ${affected.map(({ name }) => name).join(", ")}.`);
  const filters = affected.flatMap(({ name }) => ["--filter", name]);

  execFileSync("pnpm", ["--recursive", "--fail-if-no-match", ...filters, "run", "build"], { stdio: "inherit" });
  execFileSync("pnpm", ["--recursive", "--fail-if-no-match", ...filters, "run", "typecheck"], { stdio: "inherit" });
  execFileSync(
    "pnpm",
    [
      "exec",
      "eslint",
      "--no-error-on-unmatched-pattern",
      "--ignore-pattern",
      "**/src/test.ts",
      ...[...changedPaths].map((path) => `${path}/src/**/*.ts`),
    ],
    { stdio: "inherit" },
  );

  const { jest } = JSON.parse(readFileSync("package.json", "utf8"));
  const config = {
    ...jest,
    roots: [...changedPaths].map((path) => `<rootDir>/${path}`),
    collectCoverageFrom: [
      ...[...changedPaths].map((path) => `${path}/src/**/*.ts`),
      ...jest.collectCoverageFrom.filter((pattern) => pattern.startsWith("!")),
    ],
  };
  execFileSync(
    "pnpm",
    ["exec", "jest", "--coverage", "--runInBand", "--passWithNoTests", "--config", JSON.stringify(config)],
    { stdio: "inherit" },
  );

  if (
    process.env.GITHUB_OUTPUT &&
    existsSync("coverage/coverage-final.json") &&
    existsSync("coverage/coverage-summary.json")
  ) {
    appendFileSync(process.env.GITHUB_OUTPUT, "coverage=true\n");
  }
}
