#!/usr/bin/env node
// Classify a repository's worktrees, remove caller-listed merged-clean ones, and
// keep the per-worktree resource records that test environments write.
// Usage: see USAGE below or run with --help.

import { execFile, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync,
  renameSync, rmSync, writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import process from "node:process";
import { promisify } from "node:util";

const USAGE = `Usage:
  sweep.mjs [report] [--repo <path>] [--remote <name>] [--json] [--no-size] [--no-gh]
  sweep.mjs remove <path>=<head>... [--repo <path>] [--remote <name>] [--no-gh]
  sweep.mjs record show|path [--worktree <path>]
  sweep.mjs record add <kind> key=value... [--worktree <path>] [--task <id>]
  sweep.mjs record release <kind> <id> [--worktree <path>]
  sweep.mjs --self-test

Kinds: session (multiplexer=tmux|zellij|herdr name= [socket=]), process (pid= [label=]),
simulator (udid= name= platform=ios|android ownership=owned|borrowed [authority=]),
backend (stateDir= [ports=3210,3211]).`;

// Worktree classes in report order. Only merged-clean is ever removed.
const CLASSES = {
  "merged-clean": "removal candidate",
  "app-managed": "merged and clean; archive its session in the app instead",
  prunable: "directory is gone; remove runs git worktree prune",
  "in-use": "keep",
  dirty: "keep",
  unmerged: "keep",
  unknown: "keep until PR state is known",
  broken: "keep; never force",
  current: "keep",
  primary: "keep",
};

const KINDS = {
  session: { list: "sessions", key: "name", fields: { multiplexer: ["tmux", "zellij", "herdr"], name: true, socket: false } },
  process: { list: "processes", key: "pid", fields: { pid: true, label: false } },
  simulator: {
    list: "simulators", key: "udid",
    fields: { udid: true, name: true, platform: ["ios", "android"], ownership: ["owned", "borrowed"], authority: false },
  },
  backend: { list: "backends", key: "stateDir", fields: { stateDir: true, ports: false } },
};

function run(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, {
    encoding: "utf8", maxBuffer: 512 * 1024 * 1024, env: { ...process.env, LC_ALL: "C" }, ...options,
  });
  return {
    ok: result.status === 0,
    status: result.status,
    out: (result.stdout ?? "").trim(),
    err: ((result.stderr ?? "").trim() || result.error?.message || "").split("\n")[0],
  };
}

function git(cwd, ...args) {
  return run("git", ["-C", cwd, ...args]);
}

function gitOut(cwd, ...args) {
  const result = git(cwd, ...args);
  if (!result.ok) throw new Error(`git ${args.join(" ")}: ${result.err}`);
  return result.out;
}

function canonical(path) {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
}

function tilde(path) {
  const home = homedir();
  return path.startsWith(home + sep) ? `~${path.slice(home.length)}` : path;
}

// ---------------------------------------------------------------- records

function recordFile(commonDir, worktree) {
  const real = canonical(worktree);
  const id = `${basename(real)}-${createHash("sha256").update(real).digest("hex").slice(0, 12)}`;
  return join(commonDir, "jstack", "resources", `${id}.json`);
}

function readRecord(file) {
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
}

function writeRecord(file, record) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, `${JSON.stringify(record, null, 2)}\n`);
  renameSync(`${file}.tmp`, file);
}

function processStart(pid) {
  const result = run("ps", ["-o", "lstart=", "-p", String(pid)]);
  return result.ok && result.out ? result.out.replace(/\s+/g, " ") : null;
}

function processCommand(pid) {
  return run("ps", ["-ww", "-o", "command=", "-p", String(pid)]).out;
}

function parseEntry(kind, pairs) {
  const spec = KINDS[kind];
  if (!spec) throw new Error(`unknown kind ${kind}; use ${Object.keys(KINDS).join(", ")}`);
  const entry = {};
  for (const pair of pairs) {
    const at = pair.indexOf("=");
    const key = pair.slice(0, at);
    if (at < 1 || !(key in spec.fields)) throw new Error(`${kind} takes ${Object.keys(spec.fields).join(", ")}; got ${pair}`);
    entry[key] = pair.slice(at + 1);
  }
  for (const [key, rule] of Object.entries(spec.fields)) {
    if (rule && !entry[key]) throw new Error(`${kind} needs ${key}=`);
    if (Array.isArray(rule) && !rule.includes(entry[key])) throw new Error(`${key} must be one of ${rule.join(", ")}`);
  }
  if (kind === "process") {
    entry.pid = Number(entry.pid);
    entry.start = processStart(entry.pid);
    if (!Number.isInteger(entry.pid) || !entry.start) throw new Error(`process ${entry.pid} is not running`);
    entry.command = processCommand(entry.pid);
  }
  if (kind === "backend") {
    entry.stateDir = resolve(entry.stateDir);
    if (entry.ports) entry.ports = entry.ports.split(",").map(Number);
  }
  return entry;
}

function recordAdd(worktree, kind, pairs, task) {
  const commonDir = commonDirOf(worktree);
  const file = recordFile(commonDir, worktree);
  const now = new Date().toISOString();
  const record = readRecord(file) ?? {
    version: 1,
    repository: commonDir,
    worktree: canonical(worktree),
    branch: git(worktree, "symbolic-ref", "--short", "-q", "HEAD").out || null,
    task: task ?? null,
    created: now,
    sessions: [], processes: [], simulators: [], backends: [],
  };
  const spec = KINDS[kind];
  const entry = { ...parseEntry(kind, pairs), added: now, released: null };
  const list = record[spec.list];
  const index = list.findIndex((item) => !item.released && String(item[spec.key]) === String(entry[spec.key]));
  if (index >= 0) list[index] = entry;
  else list.push(entry);
  writeRecord(file, record);
  return file;
}

function recordRelease(worktree, kind, id) {
  const file = recordFile(commonDirOf(worktree), worktree);
  const record = readRecord(file);
  const spec = KINDS[kind];
  if (!spec) throw new Error(`unknown kind ${kind}`);
  const matches = (record?.[spec.list] ?? []).filter((item) => !item.released && String(item[spec.key]) === String(id));
  if (matches.length === 0) throw new Error(`no unreleased ${kind} ${id} in ${file}`);
  const now = new Date().toISOString();
  for (const item of matches) item.released = now;
  writeRecord(file, record);
  return file;
}

// What a record still holds. A recorded process counts only while its PID runs
// with the recorded start time, because PIDs are reused.
function unreleased(record) {
  if (!record) return [];
  const held = [];
  for (const [kind, spec] of Object.entries(KINDS)) {
    for (const item of record[spec.list] ?? []) {
      if (item.released) continue;
      if (kind === "process" && processStart(item.pid) !== item.start) continue;
      held.push(`${kind} ${item[spec.key]}`);
    }
  }
  return held;
}

// ---------------------------------------------------------------- inventory

function commonDirOf(start) {
  return canonical(resolve(start, gitOut(start, "rev-parse", "--git-common-dir")));
}

function listWorktrees(commonDir) {
  return gitOut(commonDir, "worktree", "list", "--porcelain").split(/\n\n+/).filter(Boolean).map((block, index) => {
    const wt = { primary: index === 0, branch: null };
    for (const line of block.split("\n")) {
      const space = line.indexOf(" ");
      const key = space < 0 ? line : line.slice(0, space);
      const value = space < 0 ? "" : line.slice(space + 1);
      if (key === "worktree") wt.path = value;
      else if (key === "HEAD") wt.head = value;
      else if (key === "branch") wt.branch = value.replace(/^refs\/heads\//, "");
      else if (key === "bare") wt.bare = true;
      else if (key === "locked") wt.locked = value || "no reason given";
      else if (key === "prunable") wt.prunable = value || "gitdir points to a missing location";
    }
    return wt;
  });
}

function defaultBranch(commonDir, remote) {
  const head = git(commonDir, "symbolic-ref", "--short", `refs/remotes/${remote}/HEAD`);
  if (head.ok) return head.out.slice(remote.length + 1);
  for (const name of ["main", "master"]) {
    if (git(commonDir, "rev-parse", "--verify", "--quiet", `refs/remotes/${remote}/${name}`).ok) return name;
  }
  throw new Error(`cannot find ${remote}'s default branch; run git remote set-head ${remote} --auto`);
}

const PR_LIMIT = 4000;

function loadPullRequests(cwd) {
  const result = run("gh", ["pr", "list", "--state", "all", "--limit", String(PR_LIMIT),
    "--json", "number,state,headRefName,headRefOid"], { cwd });
  const prs = { available: result.ok, note: result.ok ? null : `gh unavailable: ${result.err}`, byBranch: new Map(), byHead: new Map() };
  if (!result.ok) return prs;
  const list = JSON.parse(result.out);
  if (list.length >= PR_LIMIT) prs.note = `gh returned its ${PR_LIMIT}-PR limit; older PRs count as not found`;
  for (const pr of list) {
    if (!prs.byBranch.has(pr.headRefName)) prs.byBranch.set(pr.headRefName, pr);
    if (!prs.byHead.has(pr.headRefOid) || pr.state === "MERGED") prs.byHead.set(pr.headRefOid, pr);
  }
  const repo = run("gh", ["repo", "view", "--json", "deleteBranchOnMerge"], { cwd });
  prs.autoDelete = repo.ok ? JSON.parse(repo.out).deleteBranchOnMerge : null;
  return prs;
}

// One lsof call maps every process's cwd and open files to the deepest
// worktree containing them, so nested worktrees are attributed correctly.
function processesByWorktree(roots) {
  const found = new Map();
  const result = run("lsof", ["-nP", "-w", "-F", "pcn"]);
  if (!result.out) return { found, note: `lsof failed: ${result.err}` };
  const commands = new Map(run("ps", ["-axww", "-o", "pid=,command="]).out.split("\n")
    .map((line) => line.trim().match(/^(\d+) (.*)$/)).filter(Boolean).map(([, pid, command]) => [Number(pid), command]));
  let pid = 0;
  let command = "";
  for (const line of result.out.split("\n")) {
    const tag = line[0];
    if (tag === "p") pid = Number(line.slice(1));
    else if (tag === "c") command = commands.get(pid) ?? line.slice(1);
    else if (tag === "n" && line[1] === "/" && pid !== process.pid) {
      for (let path = line.slice(1); path !== dirname(path); path = dirname(path)) {
        if (!roots.has(path)) continue;
        const pids = found.get(path) ?? new Map();
        pids.set(pid, command);
        found.set(path, pids);
        break;
      }
    }
  }
  return { found, note: null };
}

function managedBy(path) {
  if (path.includes(`${sep}.claude${sep}worktrees${sep}`)) return "Claude";
  if (path.startsWith(join(homedir(), ".codex", "worktrees") + sep)) return "Codex";
  return null;
}

function mergeProof(commonDir, wt, base, prs) {
  const ancestor = git(commonDir, "merge-base", "--is-ancestor", wt.head, base);
  if (ancestor.status !== 0 && ancestor.status !== 1) return { error: `cannot compare with ${base}: ${ancestor.err}` };
  if (ancestor.ok) return { merged: true, reason: wt.pr?.state === "MERGED" ? `PR #${wt.pr.number} merged; head is on ${base}` : `no commits beyond ${base}` };
  const landed = prs.byHead.get(wt.head);
  if (landed?.state === "MERGED") return { merged: true, reason: `head is the merged head of PR #${landed.number}` };
  if (!prs.available) return { merged: false, known: false, reason: `not on ${base}; ${prs.note}` };
  const why = wt.pr ? `PR #${wt.pr.number} is ${wt.pr.state.toLowerCase()} at another head` : "no PR has this head";
  return { merged: false, known: true, reason: `commits beyond ${base}; ${why}` };
}

function classify(commonDir, wt, context) {
  if (wt.primary) return ["primary", "main worktree"];
  if (wt.current) return ["current", "this command runs here"];
  if (wt.prunable) return ["prunable", wt.prunable];
  const status = git(wt.path, "status", "--porcelain", "--untracked-files=normal");
  if (!status.ok) return ["broken", `git status failed: ${status.err}`];
  const busy = [];
  if (wt.locked) busy.push(`locked: ${wt.locked}`);
  if (wt.processes.length) busy.push(`${wt.processes.length} process(es) inside (${wt.processes.filter((p) => p.recorded).length} recorded)`);
  const held = unreleased(wt.record);
  if (held.length) busy.push(`record holds ${held.join(", ")}`);
  if (busy.length) return ["in-use", busy.join("; ")];
  if (status.out) return ["dirty", `${status.out.split("\n").length} changed or untracked path(s)`];
  const proof = mergeProof(commonDir, wt, context.base, context.prs);
  if (proof.error) return ["broken", proof.error];
  if (!proof.merged) return [proof.known ? "unmerged" : "unknown", proof.reason];
  if (wt.managed) return ["app-managed", `${proof.reason}; archive its session in the ${wt.managed} app`];
  return ["merged-clean", proof.reason];
}

const execFileAsync = promisify(execFile);

async function sizesKB(paths, limit = 8) {
  const sizes = new Map();
  const queue = [...paths];
  const worker = async () => {
    for (let path = queue.shift(); path; path = queue.shift()) {
      try {
        const { stdout } = await execFileAsync("du", ["-sk", path], { maxBuffer: 1024 * 1024 });
        sizes.set(path, Number(stdout.split("\t")[0]));
      } catch (error) {
        const partial = Number(String(error.stdout ?? "").split("\t")[0]);
        sizes.set(path, Number.isFinite(partial) && partial > 0 ? partial : null);
      }
    }
  };
  await Promise.all(Array.from({ length: limit }, worker));
  return sizes;
}

function mergedRemoteBranches(commonDir, remote, base, prs, checkedOut) {
  const refs = gitOut(commonDir, "for-each-ref", "--format=%(refname:short) %(objectname)", `refs/remotes/${remote}`);
  const merged = [];
  for (const line of refs.split("\n").filter(Boolean)) {
    const [ref, tip] = line.split(" ");
    const branch = ref.slice(remote.length + 1);
    if (!branch || branch === "HEAD" || ref === base || checkedOut.has(branch)) continue;
    const pr = prs.byBranch.get(branch);
    if (pr && pr.state !== "MERGED") continue;
    const onBase = git(commonDir, "merge-base", "--is-ancestor", tip, base).ok;
    if (onBase || prs.byHead.get(tip)?.state === "MERGED") merged.push({ branch, tip, pr: pr?.number ?? null });
  }
  return merged;
}

async function inventory({ repo, remote, gh, sizes, prs: givenPrs }) {
  const commonDir = commonDirOf(repo);
  const base = `${remote}/${defaultBranch(commonDir, remote)}`;
  const worktrees = listWorktrees(commonDir).filter((wt) => !wt.bare);
  const ghCwd = worktrees.find((wt) => wt.primary && existsSync(wt.path))?.path ?? commonDir;
  const prs = givenPrs ?? (gh ? loadPullRequests(ghCwd) : { available: false, note: "PR lookup skipped (--no-gh)", byBranch: new Map(), byHead: new Map() });
  const here = git(process.cwd(), "rev-parse", "--show-toplevel");
  const current = here.ok ? canonical(here.out) : null;

  for (const wt of worktrees) wt.real = canonical(wt.path);
  const scan = processesByWorktree(new Set(worktrees.map((wt) => wt.real)));
  const sizeMap = sizes ? await sizesKB(worktrees.filter((wt) => !wt.prunable).map((wt) => wt.path)) : new Map();
  const notes = [prs.note, scan.note].filter(Boolean);
  const context = { base, prs };

  for (const wt of worktrees) {
    wt.current = wt.real === current;
    wt.managed = managedBy(wt.real);
    wt.recordFile = recordFile(commonDir, wt.path);
    wt.record = readRecord(wt.recordFile);
    const recorded = new Map((wt.record?.processes ?? []).filter((p) => !p.released).map((p) => [p.pid, p.start]));
    wt.processes = [...(scan.found.get(wt.real) ?? new Map())].map(([pid, command]) => (
      { pid, command, recorded: recorded.has(pid) && recorded.get(pid) === processStart(pid) }));
    wt.pr = (wt.branch && prs.byBranch.get(wt.branch)) || prs.byHead.get(wt.head) || null;
    const age = wt.prunable ? null : git(commonDir, "show", "-s", "--format=%ct", wt.head);
    wt.ageDays = age?.ok ? Math.floor((Date.now() / 1000 - Number(age.out)) / 86400) : null;
    wt.sizeKB = sizeMap.get(wt.path) ?? null;
    [wt.class, wt.reason] = classify(commonDir, wt, context);
    const env = wt.class === "merged-clean"
      ? git(wt.path, "ls-files", "--others", "--ignored", "--exclude-standard", "--directory").out
      : "";
    wt.ignoredEnv = env.split("\n").filter((path) => /(^|\/)\.env[^/]*$/.test(path));
  }

  const live = new Set(worktrees.map((wt) => wt.real));
  const recordsDir = join(commonDir, "jstack", "resources");
  const orphanRecords = existsSync(recordsDir)
    ? readdirSync(recordsDir).filter((name) => name.endsWith(".json"))
      .map((name) => join(recordsDir, name))
      .filter((file) => !live.has(canonical(readRecord(file)?.worktree ?? "")))
    : [];
  const checkedOut = new Set(worktrees.map((wt) => wt.branch).filter(Boolean));
  return {
    repository: commonDir, base, notes, worktrees,
    remoteBranches: { autoDeleteOnMerge: prs.autoDelete ?? null, merged: mergedRemoteBranches(commonDir, remote, base, prs, checkedOut) },
    orphanRecords,
  };
}

// ---------------------------------------------------------------- output

function toJson(report) {
  const summary = Object.fromEntries(Object.keys(CLASSES).map((name) => [name, report.worktrees.filter((wt) => wt.class === name).length]));
  return {
    repository: report.repository, base: report.base, notes: report.notes, summary,
    worktrees: report.worktrees.map((wt) => ({
      path: wt.path, branch: wt.branch, head: wt.head, class: wt.class, reason: wt.reason,
      sizeKB: wt.sizeKB, ageDays: wt.ageDays, pr: wt.pr && { number: wt.pr.number, state: wt.pr.state },
      managed: wt.managed, processes: wt.processes, record: wt.record ? wt.recordFile : null, ignoredEnv: wt.ignoredEnv,
    })),
    remoteBranches: report.remoteBranches, orphanRecords: report.orphanRecords,
  };
}

function formatSize(kb) {
  if (kb == null) return "?";
  if (kb >= 1024 * 1024) return `${(kb / 1024 / 1024).toFixed(1)}G`;
  return kb >= 1024 ? `${Math.round(kb / 1024)}M` : `${kb}K`;
}

function printReport(report) {
  console.log(`Repository ${tilde(report.repository)}, compared with ${report.base}`);
  for (const note of report.notes) console.log(`Note: ${note}`);
  for (const [name, action] of Object.entries(CLASSES)) {
    const group = report.worktrees.filter((wt) => wt.class === name);
    if (group.length === 0) continue;
    const total = group.reduce((sum, wt) => sum + (wt.sizeKB ?? 0), 0);
    console.log(`\n${name} (${group.length}, ${formatSize(total)}): ${action}`);
    for (const wt of group) {
      const pr = wt.pr ? `#${wt.pr.number} ${wt.pr.state.toLowerCase()}` : "no PR";
      const age = wt.ageDays == null ? "?" : `${wt.ageDays}d`;
      console.log(`  ${formatSize(wt.sizeKB).padStart(6)} ${age.padStart(5)}  ${pr.padEnd(14)} ${wt.branch ?? `(detached ${wt.head?.slice(0, 7)})`}`);
      console.log(`         ${tilde(wt.path)}`);
      console.log(`         ${wt.reason}${wt.ignoredEnv.length ? `; ignored env files: ${wt.ignoredEnv.join(", ")}` : ""}`);
    }
  }
  const { merged, autoDeleteOnMerge } = report.remoteBranches;
  const setting = autoDeleteOnMerge == null ? "unknown" : autoDeleteOnMerge ? "on" : "off";
  console.log(`\nMerged remote branches: ${merged.length} (GitHub auto-delete on merge: ${setting})`);
  for (const item of merged.slice(0, 20)) console.log(`  ${item.branch}${item.pr ? ` (#${item.pr})` : ""}`);
  if (merged.length > 20) console.log(`  ... ${merged.length - 20} more in --json`);
  if (report.orphanRecords.length) console.log(`\nRecords for worktrees that no longer exist: ${report.orphanRecords.map(tilde).join(", ")}`);
}

// ---------------------------------------------------------------- remove

async function remove(targets, options) {
  const parsed = targets.map((target) => {
    const at = target.lastIndexOf("=");
    const head = target.slice(at + 1);
    if (at < 1 || !/^[0-9a-f]{40}$/.test(head)) throw new Error(`target must be <path>=<full head sha>; got ${target}`);
    return { path: canonical(target.slice(0, at)), head };
  });
  const report = await inventory({ ...options, sizes: false });
  const results = [];
  for (const target of parsed) {
    const wt = report.worktrees.find((item) => item.real === target.path);
    let outcome;
    if (!wt) outcome = "not a worktree of this repository";
    else if (wt.class === "prunable") outcome = "prunable; cleared by the prune below";
    else if (wt.head !== target.head) outcome = `head moved to ${wt.head}; re-run the report`;
    else if (wt.class !== "merged-clean") outcome = `kept: ${wt.class} (${wt.reason})`;
    else {
      const removed = git(report.repository, "worktree", "remove", wt.path);
      const listed = listWorktrees(report.repository).some((item) => canonical(item.path) === wt.real);
      if (removed.ok && !listed && !existsSync(wt.path)) {
        rmSync(wt.recordFile, { force: true });
        outcome = "removed";
      } else outcome = `git refused: ${removed.err || "still listed"}`;
    }
    results.push({ path: target.path, outcome });
  }
  const prune = git(report.repository, "worktree", "prune");
  return { results, prune: prune.ok ? "ok" : prune.err };
}

// ---------------------------------------------------------------- self-test

async function selfTest() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sweep-self-test-")));
  const sh = (cwd, ...args) => gitOut(cwd, "-c", "user.name=t", "-c", "user.email=t@t", ...args);
  const check = (condition, message) => {
    if (!condition) throw new Error(`self-test: ${message}`);
  };
  let sleeper;
  try {
    const remoteDir = join(root, "remote.git");
    const repo = join(root, "repo");
    sh(root, "init", "-q", "--bare", "-b", "main", remoteDir);
    sh(root, "clone", "-q", remoteDir, repo);
    sh(repo, "commit", "-q", "--allow-empty", "-m", "base");
    sh(repo, "push", "-q", "origin", "HEAD:main");
    sh(repo, "remote", "set-head", "origin", "main");
    const add = (name, branch, where = join(root, name)) => {
      sh(repo, "worktree", "add", "-q", "-b", branch, where, "origin/main");
      return where;
    };
    const merged = add("merged", "feat/merged");
    sh(merged, "commit", "-q", "--allow-empty", "-m", "merged work");
    sh(merged, "push", "-q", "origin", "HEAD:main");
    sh(repo, "fetch", "-q");
    const dirty = add("dirty", "feat/dirty");
    writeFileSync(join(dirty, "scratch.txt"), "x");
    const unmerged = add("unmerged", "feat/unmerged");
    sh(unmerged, "commit", "-q", "--allow-empty", "-m", "unique work");
    const squashed = add("squashed", "feat/squashed");
    sh(squashed, "commit", "-q", "--allow-empty", "-m", "squashed work");
    const squashedHead = gitOut(squashed, "rev-parse", "HEAD");
    const managed = add("managed", "feat/managed", join(repo, ".claude", "worktrees", "managed"));
    const recorded = add("recorded", "feat/recorded");
    recordAdd(recorded, "session", ["multiplexer=tmux", "name=qa"], "self-test");
    const busy = add("busy", "feat/busy");
    sleeper = spawn("sleep", ["30"], { cwd: busy, stdio: "ignore" });
    recordAdd(busy, "process", [`pid=${sleeper.pid}`, "label=sleeper"]);
    const gone = add("gone", "feat/gone");
    rmSync(gone, { recursive: true, force: true });

    const prs = {
      available: true, note: null, byBranch: new Map(),
      byHead: new Map([[squashedHead, { number: 7, state: "MERGED", headRefName: "feat/squashed", headRefOid: squashedHead }]]),
    };
    const options = { repo: dirty, remote: "origin", gh: false, sizes: false, prs };
    const report = await inventory(options);
    const classOf = (path) => report.worktrees.find((wt) => wt.real === canonical(path))?.class;
    const expected = {
      [repo]: "primary", [merged]: "merged-clean", [dirty]: "dirty", [unmerged]: "unmerged",
      [squashed]: "merged-clean", [managed]: "app-managed", [recorded]: "in-use", [busy]: "in-use", [gone]: "prunable",
    };
    for (const [path, name] of Object.entries(expected)) check(classOf(path) === name, `${basename(path)} is ${classOf(path)}, expected ${name}`);
    const busyEntry = report.worktrees.find((wt) => wt.real === busy);
    check(busyEntry.processes.some((p) => p.pid === sleeper.pid && p.recorded), "recorded process not matched by start time");
    check(report.remoteBranches.merged.length === 0, "merged branch was never pushed, so none should be reported");
    check(toJson(report).summary["merged-clean"] === 2, "summary counts merged-clean");

    recordRelease(recorded, "session", "qa");
    check(unreleased(readRecord(recordFile(commonDirOf(repo), recorded))).length === 0, "release clears the session");

    const headOf = (path) => gitOut(path, "rev-parse", "HEAD");
    const result = await remove([
      `${merged}=${headOf(merged)}`, `${dirty}=${headOf(dirty)}`, `${squashed}=${"0".repeat(40)}`, `${recorded}=${headOf(recorded)}`,
    ], options);
    const outcome = (path) => result.results.find((item) => item.path === path).outcome;
    check(outcome(merged) === "removed" && !existsSync(merged), `merged: ${outcome(merged)}`);
    check(outcome(dirty).startsWith("kept: dirty") && existsSync(dirty), `dirty: ${outcome(dirty)}`);
    check(outcome(squashed).startsWith("head moved"), `squashed: ${outcome(squashed)}`);
    check(outcome(recorded) === "removed" && !existsSync(recordFile(commonDirOf(repo), recorded)), `recorded: ${outcome(recorded)}`);
    check(!listWorktrees(commonDirOf(repo)).some((wt) => canonical(wt.path) === canonical(gone)), "prune clears the missing worktree");
    console.log("sweep self-test passed");
  } finally {
    sleeper?.kill();
    rmSync(root, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------- main

function parseArgs(argv) {
  const options = { repo: process.cwd(), remote: "origin", json: false, sizes: true, gh: true, worktree: process.cwd(), task: null };
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--json") options.json = true;
    else if (arg === "--no-size") options.sizes = false;
    else if (arg === "--no-gh") options.gh = false;
    else if (["--repo", "--remote", "--worktree", "--task"].includes(arg)) {
      if (argv[i + 1] === undefined) throw new Error(`${arg} needs a value`);
      options[arg.slice(2)] = argv[(i += 1)];
    } else if (arg.startsWith("--") && arg !== "--self-test" && arg !== "--help") throw new Error(`unknown option ${arg}`);
    else positional.push(arg);
  }
  return { options, positional };
}

async function main() {
  const { options, positional } = parseArgs(process.argv.slice(2));
  const [command = "report", ...rest] = positional;
  if (command === "--help") return console.log(USAGE);
  if (command === "--self-test") return selfTest();
  if (command === "report") {
    const report = await inventory(options);
    return options.json ? console.log(JSON.stringify(toJson(report), null, 2)) : printReport(report);
  }
  if (command === "remove") {
    if (rest.length === 0) throw new Error("remove needs at least one <path>=<head> target");
    const result = await remove(rest, options);
    for (const item of result.results) console.log(`${item.outcome === "removed" ? "removed" : "skipped"}  ${tilde(item.path)}: ${item.outcome}`);
    console.log(`git worktree prune: ${result.prune}`);
    if (result.results.some((item) => item.outcome !== "removed")) process.exitCode = 1;
    return;
  }
  if (command === "record") {
    const [action, kind, ...args] = rest;
    const worktree = canonical(options.worktree);
    if (action === "path") return console.log(recordFile(commonDirOf(worktree), worktree));
    if (action === "show") return console.log(JSON.stringify(readRecord(recordFile(commonDirOf(worktree), worktree)), null, 2));
    if (action === "add") return console.log(recordAdd(worktree, kind, args, options.task));
    if (action === "release" && args.length === 1) return console.log(recordRelease(worktree, kind, args[0]));
  }
  throw new Error(`unknown command\n${USAGE}`);
}

main().catch((error) => {
  console.error(`sweep: ${error.message}`);
  process.exitCode = 2;
});
