#!/usr/bin/env node
// Bump package.json's semver PATCH by one in the commit being made. The
// pre-commit hook (.githooks/pre-commit) runs this on every commit, so each
// commit carries a fresh version.
//
// The bump is written to the INDEX — the copy of package.json being committed —
// and the same one-line change is made to the working-tree file, nothing else.
// It used to rewrite the working-tree file and `git add` it, which committed
// whatever else was in that file: several sessions work in this checkout at
// once (CLAUDE.md → "Beberapa sesi sekaligus"), and a peer's half-done
// `pnpm add` would ride along in someone else's commit, without its lockfile.
//
// Only the "version" value is replaced, in place, so the diff stays one line
// and the rest of the file keeps its exact formatting.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

// Inherits GIT_INDEX_FILE, so `git commit <paths>` (a temporary index) works too.
const git = (args, input) =>
  execFileSync("git", args, { encoding: "utf8", input, stdio: ["pipe", "pipe", "inherit"] });

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Replace the first `"version": "<from>"` in `text` with `<to>`. */
function setVersion(text, from, to) {
  const re = new RegExp(`("version"\\s*:\\s*")${escape(from)}(")`);
  if (!re.test(text)) return null;
  // A function, not "$1" + to: "$1" followed by "0.1.54" reads as group $10.
  return text.replace(re, (_, open, close) => open + to + close);
}

/** Write `text` as package.json's entry in the index GIT_INDEX_FILE names. */
function stage(text) {
  const blob = git(["hash-object", "-w", "--stdin", "--path=package.json"], text).trim();
  const mode = git(["ls-files", "-s", "--", "package.json"]).split(" ")[0] || "100644";
  git(["update-index", "--cacheinfo", `${mode},${blob},package.json`]);
}

// --sync-index, from .githooks/post-commit. `git commit <paths>` (and ship.sh's
// private index) runs pre-commit against a TEMPORARY index, so the bump went
// into the commit but the real index still holds the old version, and
// `git status` shows a staged change undoing the bump. Set the real index's
// version to HEAD's — that line only, so anything else staged there stays.
if (process.argv.includes("--sync-index")) {
  const head = String(JSON.parse(git(["show", "HEAD:package.json"])).version ?? "");
  const indexed = git(["show", ":package.json"]);
  const was = String(JSON.parse(indexed).version ?? "");
  if (was !== head) {
    const synced = setVersion(indexed, was, head);
    if (synced !== null) stage(synced);
  }
  process.exit(0);
}

const staged = git(["show", ":package.json"]);
const current = String(JSON.parse(staged).version ?? "");
if (!/^\d+\.\d+\.\d+$/.test(current)) {
  console.error(`bump-version: "${current}" is not a plain MAJOR.MINOR.PATCH version`);
  process.exit(1);
}
const [maj, min, pat] = current.split(".").map(Number);
const next = `${maj}.${min}.${pat + 1}`;

// 1. The index.
const bumped = setVersion(staged, current, next);
if (bumped === null) {
  console.error(`bump-version: could not find "version": "${current}" in the staged package.json`);
  process.exit(1);
}
stage(bumped);

// 2. The working tree — the version line only, so it doesn't show the bump
//    reversed as an unstaged change, and anyone else's edits in it stay theirs.
const file = path.join(git(["rev-parse", "--show-toplevel"]).trim(), "package.json");
const worktree = setVersion(readFileSync(file, "utf8"), current, next);
if (worktree === null) {
  console.warn(`bump-version: package.json in the working tree is not at ${current}; left as it is`);
} else {
  writeFileSync(file, worktree);
}

console.log(`version -> ${next}`);
