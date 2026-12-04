#!/usr/bin/env node
// Classify a repository's worktrees, remove caller-listed merged-clean ones, and
// keep the per-worktree resource records that test environments write.
// Usage: see USAGE below or run with --help.

import { execFile, spawn, spawnSync } from "node:child_process";
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync,
  renameSync, rmSync, rmdirSync, symlinkSync, writeFileSync,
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
  sweep.mjs record release <kind> <id> [--worktree <path>] [--repo <path>]
  sweep.mjs --self-test

Kinds: session (multiplexer=tmux|zellij|herdr name= [socket=]), process (pid= [label=]),
simulator (udid= name= platform=ios|android ownership=owned|borrowed [authority=]),
backend (stateDir= [ports=3210,3211]).`;

// Worktree classes in report order. remove accepts only merged-clean and prunable.
const CLASSES = {
  "merged-clean": "removal candidate",
  "app-managed": "merged and clean; archive its session in the app instead",
  prunable: "directory is gone; remove clears its Git record",
  "in-use": "keep",
  dirty: "keep",
  unmerged: "keep",
  unknown: "keep until PR state is known",
  broken: "keep; never force",
  current: "keep",
  primary: "keep",
};
const REMOVABLE = new Set(["merged-clean", "prunable"]);

// Resource kinds a record can hold: the field naming each entry, then its fields
// (true: required, false: optional, array: required enum).
const KINDS = {
  session: { id: "name", fields: { multiplexer: ["tmux", "zellij", "herdr"], name: true, socket: false } },
  process: { id: "pid", fields: { pid: true, label: false } },
  simulator: { id: "udid", fields: { udid: true, name: true, platform: ["ios", "android"], ownership: ["owned", "borrowed"], authority: false } },
  backend: { id: "stateDir", fields: { stateDir: true, ports: false } },
};

function run(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, {
    encoding: "utf8", maxBuffer: 512 * 1024 * 1024, timeout: 120_000, env: { ...process.env, LC_ALL: "C" }, ...options,
  });
  return {
    ok: result.status === 0,
    status: result.status,
    out: (result.stdout ?? "").trim(),
    err: ((result.stderr ?? "").trim() || result.error?.message || `exit ${result.status ?? result.signal}`).split("\n")[0],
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

// Resolve symlinks even when the path's tail no longer exists, so a deleted
// worktree named through an alias (macOS /var for /private/var) still matches.
function canonical(path) {
  const absolute = resolve(path);
  try {
    return realpathSync(absolute);
  } catch {
    const parent = dirname(absolute);
    return parent === absolute ? absolute : join(canonical(parent), basename(absolute));
  }
}

function tilde(path) {
  const home = homedir();
  return path.startsWith(home + sep) ? `~${path.slice(home.length)}` : path;
}

function commonDirOf(start) {
  return canonical(resolve(start, gitOut(start, "rev-parse", "--git-common-dir")));
}

// ---------------------------------------------------------------- records

// A record is keyed by the worktree's Git admin directory name, which survives
// `git worktree move` and is the same from every subdirectory of the worktree.
function recordFile(commonDir, id) {
  return join(commonDir, "jstack", "resources", `${id}.json`);
}

// A worktree whose directory is gone resolves through Git's admin mapping, so
// its record can still be released.
function worktreeIdentity(path, repo = process.cwd()) {
  if (!existsSync(path)) {
    const commonDir = commonDirOf(repo);
    const wt = listWorktrees(commonDir).find((item) => item.real === canonical(path));
    if (!wt?.id) throw new Error(`${path} is not a worktree of ${commonDir}`);
    return { root: wt.real, commonDir, file: recordFile(commonDir, wt.id) };
  }
  const root = canonical(gitOut(path, "rev-parse", "--show-toplevel"));
  const commonDir = commonDirOf(root);
  const gitDir = canonical(resolve(root, gitOut(root, "rev-parse", "--git-dir")));
  const id = gitDir === commonDir ? "primary" : `worktree-${basename(gitDir)}`;
  return { root, commonDir, file: recordFile(commonDir, id) };
}

function readRecord(file) {
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
}

const sleeper = new Int32Array(new SharedArrayBuffer(4));

function withLock(file, update) {
  mkdirSync(dirname(file), { recursive: true });
  const lock = `${file}.lock`;
  for (let attempt = 0; ; attempt += 1) {
    try {
      mkdirSync(lock);
      break;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      if (attempt === 50) throw new Error(`${lock} is held; remove it if no sweep.mjs is running`);
      Atomics.wait(sleeper, 0, 0, 100);
    }
  }
  try {
    const record = update(readRecord(file));
    const temp = `${file}.${process.pid}.tmp`;
    writeFileSync(temp, `${JSON.stringify(record, null, 2)}\n`);
    renameSync(temp, file);
  } finally {
    rmdirSync(lock);
  }
}

function processStart(pid) {
  const result = run("ps", ["-o", "lstart=", "-p", String(pid)]);
  return result.ok && result.out ? result.out.replace(/\s+/g, " ") : null;
}

function parseEntry(kind, pairs) {
  const spec = KINDS[kind];
  if (!spec) throw new Error(`unknown kind ${kind}; use ${Object.keys(KINDS).join(", ")}`);
  const entry = { kind };
  for (const pair of pairs) {
    const at = pair.indexOf("=");
    const key = at > 0 ? pair.slice(0, at) : "";
    if (!(key in spec.fields)) throw new Error(`${kind} takes ${Object.keys(spec.fields).join(", ")}; got ${pair}`);
    entry[key] = pair.slice(at + 1);
  }
  for (const [key, rule] of Object.entries(spec.fields)) {
    if (rule && !entry[key]) throw new Error(`${kind} needs ${key}=`);
    if (Array.isArray(rule) && !rule.includes(entry[key])) throw new Error(`${key} must be one of ${rule.join(", ")}`);
  }
  if (kind === "process") {
    entry.pid = Number(entry.pid);
    entry.start = Number.isInteger(entry.pid) ? processStart(entry.pid) : null;
    if (!entry.start) throw new Error(`process ${entry.pid} is not running`);
    entry.command = run("ps", ["-ww", "-o", "command=", "-p", String(entry.pid)]).out;
  }
  if (kind === "backend") {
    entry.stateDir = resolve(entry.stateDir);
    if (entry.ports) entry.ports = entry.ports.split(",").map(Number);
  }
  entry.id = String(entry[spec.id]);
  return entry;
}

function recordAdd(path, kind, pairs, task) {
  const { root, file } = worktreeIdentity(path);
  const now = new Date().toISOString();
  const entry = { ...parseEntry(kind, pairs), added: now, released: null };
  withLock(file, (existing) => {
    const record = existing ?? {
      worktree: root,
      branch: git(root, "symbolic-ref", "--short", "-q", "HEAD").out || null,
      task: task ?? null,
      created: now,
      resources: [],
    };
    record.resources = record.resources.filter((item) => item.released || item.kind !== kind || item.id !== entry.id);
    record.resources.push(entry);
    return record;
  });
  return file;
}

function recordRelease(path, kind, id, repo) {
  const { file } = worktreeIdentity(path, repo);
  withLock(file, (record) => {
    const matches = (record?.resources ?? []).filter((item) => !item.released && item.kind === kind && item.id === String(id));
    if (matches.length === 0) throw new Error(`no unreleased ${kind} ${id} in ${file}`);
    const now = new Date().toISOString();
    for (const item of matches) item.released = now;
    return record;
  });
  return file;
}

// What a record still holds. A recorded process counts only while its PID runs
// with the recorded start time, because PIDs are reused.
function unreleased(record) {
  return (record?.resources ?? [])
    .filter((item) => !item.released && (item.kind !== "process" || processStart(item.pid) === item.start))
    .map((item) => `${item.kind} ${item.id}`);
}

// ---------------------------------------------------------------- inventory

function listWorktrees(commonDir) {
  const ids = new Map();
  const admin = join(commonDir, "worktrees");
  for (const id of existsSync(admin) ? readdirSync(admin) : []) {
    const gitdir = join(admin, id, "gitdir");
    if (existsSync(gitdir)) ids.set(canonical(dirname(readFileSync(gitdir, "utf8").trim())), id);
  }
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
    wt.real = canonical(wt.path);
    wt.id = wt.primary ? "primary" : ids.has(wt.real) ? `worktree-${ids.get(wt.real)}` : null;
    return wt;
  }).filter((wt) => !wt.bare);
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

function noPrs(note) {
  return { available: false, note, byBranch: new Map(), byHead: new Map(), autoDelete: null };
}

function loadPullRequests(commonDir, remote) {
  const url = git(commonDir, "remote", "get-url", remote).out;
  const match = url.match(/^(?:[a-z+]+:\/\/)?(?:[^@/]+@)?([^/:]+)(?::\d+)?(?::|\/)(.+?)(?:\.git)?\/?$/);
  if (!match) return noPrs(`cannot read a repository from ${remote}'s URL`);
  const repo = `${match[1]}/${match[2]}`;
  const result = run("gh", ["pr", "list", "--repo", repo, "--state", "all", "--limit", String(PR_LIMIT),
    "--json", "number,state,baseRefName,headRefName,headRefOid"]);
  if (!result.ok) return noPrs(`gh unavailable: ${result.err}`);
  const list = JSON.parse(result.out);
  const prs = noPrs(list.length >= PR_LIMIT ? `gh returned its ${PR_LIMIT}-PR limit; older PRs count as not found` : null);
  prs.available = true;
  for (const pr of list) {
    if (!prs.byBranch.has(pr.headRefName)) prs.byBranch.set(pr.headRefName, pr);
    if (!prs.byHead.has(pr.headRefOid) || pr.state === "MERGED") prs.byHead.set(pr.headRefOid, pr);
  }
  const settings = run("gh", ["repo", "view", repo, "--json", "deleteBranchOnMerge"]);
  prs.autoDelete = settings.ok ? JSON.parse(settings.out).deleteBranchOnMerge : null;
  return prs;
}

// One lsof call maps every process's cwd and open files to the deepest
// worktree containing them, so nested worktrees are attributed correctly.
// lsof sees only processes this user may inspect.
function processesByWorktree(roots) {
  const found = new Map();
  const result = run("lsof", ["-nP", "-w", "-F", "pcn"], { timeout: 60_000 });
  if (!result.ok) return { found, failure: `process scan failed (lsof: ${result.err})` };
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
  return { found, failure: null };
}

function managedBy(path) {
  if (path.includes(`${sep}.claude${sep}worktrees${sep}`)) return "Claude";
  if (path.startsWith(join(homedir(), ".codex", "worktrees") + sep)) return "Codex";
  return null;
}

// Head identity is the integration proof: the head is on the default branch,
// or it is exactly the head of a PR that merged into the default branch.
function mergeProof(commonDir, wt, ctx) {
  const ancestor = git(commonDir, "merge-base", "--is-ancestor", wt.head, ctx.base);
  if (ancestor.status !== 0 && ancestor.status !== 1) return { status: "error", reason: `cannot compare with ${ctx.base}: ${ancestor.err}` };
  if (ancestor.ok) {
    return { status: "merged", reason: wt.pr?.state === "MERGED" ? `PR #${wt.pr.number} merged; head is on ${ctx.base}` : `no commits beyond ${ctx.base}` };
  }
  const landed = ctx.prs.byHead.get(wt.head);
  if (landed?.state === "MERGED" && landed.baseRefName === ctx.defaultBranch) {
    return { status: "merged", reason: `head is the merged head of PR #${landed.number}` };
  }
  if (!ctx.prs.available) return { status: "unknown", reason: `not on ${ctx.base}; ${ctx.prs.note}` };
  const why = landed?.state === "MERGED" ? `PR #${landed.number} merged into ${landed.baseRefName}, not ${ctx.defaultBranch}`
    : wt.pr ? `PR #${wt.pr.number} is ${wt.pr.state.toLowerCase()} at another head` : "no PR has this head";
  return { status: "unmerged", reason: `commits beyond ${ctx.base}; ${why}` };
}

function classify(commonDir, wt, ctx, scan) {
  if (wt.primary) return ["primary", "main worktree"];
  if (wt.current) return ["current", "this command runs here"];
  if (scan.failure && !wt.prunable) return ["unknown", scan.failure];
  if (wt.recordError) return ["broken", `unreadable resource record: ${wt.recordError}`];
  const busy = [];
  if (wt.locked) busy.push(`locked: ${wt.locked}`);
  if (wt.processes.length) busy.push(`${wt.processes.length} process(es) inside (${wt.processes.filter((p) => p.recorded).length} recorded)`);
  if (wt.held.length) busy.push(`record holds ${wt.held.join(", ")}`);
  if (busy.length) return ["in-use", busy.join("; ")];
  if (wt.prunable) return ["prunable", wt.prunable];
  if (!wt.status.ok) return ["broken", `git status failed: ${wt.status.err}`];
  if (wt.status.out) return ["dirty", `${wt.status.out.split("\n").length} changed or untracked path(s)`];
  const proof = mergeProof(commonDir, wt, ctx);
  if (proof.status === "error") return ["broken", proof.reason];
  if (proof.status !== "merged") return [proof.status, proof.reason];
  if (wt.managed) return ["app-managed", `${proof.reason}; archive its session in the ${wt.managed} app`];
  return ["merged-clean", proof.reason];
}

// Facts classify() reads. Sizes are filled in separately because du is slow.
function gather(commonDir, wt, ctx, scan) {
  wt.current = wt.real === ctx.current;
  wt.managed = managedBy(wt.real);
  wt.recordFile = wt.id ? recordFile(commonDir, wt.id) : null;
  try {
    wt.record = wt.recordFile ? readRecord(wt.recordFile) : null;
  } catch (error) {
    wt.recordError = error.message;
  }
  wt.held = unreleased(wt.record);
  const recorded = new Map((wt.record?.resources ?? []).filter((item) => item.kind === "process" && !item.released).map((item) => [item.pid, item.start]));
  wt.processes = [...(scan.found.get(wt.real) ?? new Map())].map(([pid, command]) => (
    { pid, command, recorded: recorded.has(pid) && recorded.get(pid) === processStart(pid) }));
  wt.pr = (wt.branch && ctx.prs.byBranch.get(wt.branch)) || ctx.prs.byHead.get(wt.head) || null;
  const age = wt.prunable ? null : git(commonDir, "show", "-s", "--format=%ct", wt.head);
  wt.ageDays = age?.ok ? Math.floor((Date.now() / 1000 - Number(age.out)) / 86400) : null;
  wt.status = wt.prunable ? null : git(wt.path, "status", "--porcelain", "--untracked-files=normal");
}

function assess(wt, ctx, scan) {
  gather(ctx.commonDir, wt, ctx, scan);
  [wt.class, wt.reason] = classify(ctx.commonDir, wt, ctx, scan);
  const ignored = wt.class === "merged-clean" ? git(wt.path, "ls-files", "--others", "--ignored", "--exclude-standard", "--directory").out : "";
  wt.ignoredEnv = ignored.split("\n").filter((path) => /(^|\/)\.env[^/]*$/.test(path));
  return wt;
}

// A fresh worktree list and process scan. remove takes one per target.
function snapshot(ctx) {
  const worktrees = listWorktrees(ctx.commonDir);
  return { worktrees, scan: processesByWorktree(new Set(worktrees.map((wt) => wt.real))) };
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

function mergedRemoteBranches(commonDir, remote, ctx, checkedOut) {
  const refs = gitOut(commonDir, "for-each-ref", "--format=%(refname:short) %(objectname)", `refs/remotes/${remote}`);
  const merged = [];
  for (const line of refs.split("\n").filter(Boolean)) {
    const [ref, tip] = line.split(" ");
    const branch = ref.slice(remote.length + 1);
    if (!branch || branch === "HEAD" || ref === ctx.base || checkedOut.has(branch)) continue;
    const pr = ctx.prs.byBranch.get(branch);
    if (pr && pr.state !== "MERGED") continue;
    const landed = ctx.prs.byHead.get(tip);
    const viaPr = landed?.state === "MERGED" && landed.baseRefName === ctx.defaultBranch;
    if (viaPr || git(commonDir, "merge-base", "--is-ancestor", tip, ctx.base).ok) merged.push({ branch, tip, pr: pr?.number ?? null });
  }
  return merged;
}

function context({ repo, remote, gh, prs }) {
  const commonDir = commonDirOf(repo);
  const name = defaultBranch(commonDir, remote);
  const here = git(process.cwd(), "rev-parse", "--show-toplevel");
  return {
    commonDir,
    base: `${remote}/${name}`,
    defaultBranch: name,
    prs: prs ?? (gh ? loadPullRequests(commonDir, remote) : noPrs("PR lookup skipped (--no-gh)")),
    current: here.ok ? canonical(here.out) : null,
  };
}

async function inventory(options) {
  const ctx = context(options);
  const { commonDir } = ctx;
  const { worktrees, scan } = snapshot(ctx);
  const sizeMap = options.sizes ? await sizesKB(worktrees.filter((wt) => !wt.prunable).map((wt) => wt.path)) : new Map();
  for (const wt of worktrees) {
    assess(wt, ctx, scan);
    wt.sizeKB = sizeMap.get(wt.path) ?? null;
  }

  const liveIds = new Set(worktrees.map((wt) => wt.id).filter(Boolean));
  const recordsDir = join(commonDir, "jstack", "resources");
  const orphanRecords = existsSync(recordsDir)
    ? readdirSync(recordsDir).filter((file) => file.endsWith(".json") && !liveIds.has(file.slice(0, -5))).map((file) => join(recordsDir, file))
    : [];
  const checkedOut = new Set(worktrees.map((wt) => wt.branch).filter(Boolean));
  return {
    repository: commonDir, base: ctx.base, notes: [ctx.prs.note, scan.failure].filter(Boolean), worktrees,
    remoteBranches: { autoDeleteOnMerge: ctx.prs.autoDelete, merged: mergedRemoteBranches(commonDir, options.remote, ctx, checkedOut) },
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
    const sized = group.filter((wt) => wt.sizeKB != null);
    const total = sized.length ? `, ${formatSize(sized.reduce((sum, wt) => sum + wt.sizeKB, 0))}` : "";
    console.log(`\n${name} (${group.length}${total}): ${action}`);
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
  console.log(`\nMerged remote branches: ${merged.length} (auto-delete on merge: ${setting})`);
  for (const item of merged.slice(0, 20)) console.log(`  ${item.branch}${item.pr ? ` (#${item.pr})` : ""}`);
  if (merged.length > 20) console.log(`  ... ${merged.length - 20} more in --json`);
  if (report.orphanRecords.length) console.log(`\nRecords for worktrees that no longer exist: ${report.orphanRecords.map(tilde).join(", ")}`);
}

// ---------------------------------------------------------------- remove

async function remove(targets, options) {
  const parsed = targets.map((target) => {
    const at = target.lastIndexOf("=");
    const head = target.slice(at + 1);
    if (at < 1 || !/^([0-9a-f]{40}|[0-9a-f]{64})$/.test(head)) throw new Error(`target must be <path>=<full head sha>; got ${target}`);
    return { path: canonical(target.slice(0, at)), head };
  });
  const ctx = context(options);
  return parsed.map((target) => {
    const { worktrees, scan } = snapshot(ctx);
    const found = worktrees.find((item) => item.real === target.path);
    if (!found) return { ...target, removed: false, outcome: "not a worktree of this repository" };
    const wt = assess(found, ctx, scan);
    if (wt.head !== target.head) return { ...target, removed: false, outcome: `head moved to ${wt.head}; re-run the report` };
    if (!REMOVABLE.has(wt.class)) return { ...target, removed: false, outcome: `kept: ${wt.class} (${wt.reason})` };
    const result = git(ctx.commonDir, "worktree", "remove", wt.path);
    const listed = listWorktrees(ctx.commonDir).some((item) => item.real === wt.real);
    if (!result.ok || listed || existsSync(wt.path)) return { ...target, removed: false, outcome: `git refused: ${result.err || "still listed"}` };
    if (wt.recordFile) rmSync(wt.recordFile, { force: true });
    const env = wt.ignoredEnv.length ? `; deleted ignored env files ${wt.ignoredEnv.join(", ")}` : "";
    return { ...target, removed: true, outcome: `removed ${wt.class} worktree${env}` };
  });
}

// ---------------------------------------------------------------- self-test

async function selfTest() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sweep-self-test-")));
  const sh = (cwd, ...args) => gitOut(cwd, "-c", "user.name=t", "-c", "user.email=t@t", ...args);
  const check = (condition, message) => {
    if (!condition) throw new Error(`self-test: ${message}`);
  };
  let child;
  try {
    const remoteDir = join(root, "remote.git");
    const repo = join(root, "repo");
    sh(root, "init", "-q", "--bare", "-b", "main", remoteDir);
    sh(root, "clone", "-q", remoteDir, repo);
    sh(repo, "commit", "-q", "--allow-empty", "-m", "base");
    sh(repo, "push", "-q", "origin", "HEAD:main");
    sh(repo, "remote", "set-head", "origin", "main");
    const add = (name, where = join(root, name)) => {
      sh(repo, "worktree", "add", "-q", "-b", `feat/${name}`, where, "origin/main");
      return where;
    };
    const commit = (path) => {
      sh(path, "commit", "-q", "--allow-empty", "-m", basename(path));
      return gitOut(path, "rev-parse", "HEAD");
    };
    const merged = add("merged");
    commit(merged);
    sh(merged, "push", "-q", "origin", "HEAD:main");
    const dirty = add("dirty");
    writeFileSync(join(dirty, "scratch.txt"), "x");
    const unmerged = add("unmerged");
    commit(unmerged);
    const squashed = add("squashed");
    const squashedHead = commit(squashed);
    const stacked = add("stacked");
    const stackedHead = commit(stacked);
    const managed = add("managed", join(repo, ".claude", "worktrees", "managed"));
    const recorded = add("recorded");
    mkdirSync(join(recorded, "sub"));
    recordAdd(join(recorded, "sub"), "session", ["multiplexer=tmux", "name=qa"], "self-test");
    const moved = join(root, "recorded-moved");
    sh(repo, "worktree", "move", recorded, moved);
    const busy = add("busy");
    child = spawn("sleep", ["30"], { cwd: busy, stdio: "ignore" });
    recordAdd(busy, "process", [`pid=${child.pid}`, "label=sleeper"]);
    const corrupt = add("corrupt");
    writeFileSync(worktreeIdentity(corrupt).file, "{");
    const named = add("primary");
    check(worktreeIdentity(named).file !== worktreeIdentity(repo).file, "a worktree named primary shares the primary record");
    const gone = add("gone");
    const alsoGone = add("also-gone");
    const goneHeld = add("gone-held");
    recordAdd(goneHeld, "simulator", ["udid=SIM", "name=feat/gone-held", "platform=ios", "ownership=owned"]);
    for (const path of [gone, alsoGone, goneHeld]) rmSync(path, { recursive: true, force: true });

    const pr = (number, head, base) => ({ number, state: "MERGED", baseRefName: base, headRefName: "", headRefOid: head });
    const prs = { ...noPrs(null), available: true };
    prs.byHead.set(squashedHead, pr(7, squashedHead, "main"));
    prs.byHead.set(stackedHead, pr(8, stackedHead, "feat/other"));
    const options = { repo: dirty, remote: "origin", gh: false, sizes: false, prs };
    const report = await inventory(options);
    const classOf = (path) => report.worktrees.find((wt) => wt.real === canonical(path))?.class;
    const expected = {
      [repo]: "primary", [merged]: "merged-clean", [dirty]: "dirty", [unmerged]: "unmerged", [squashed]: "merged-clean",
      [stacked]: "unmerged", [managed]: "app-managed", [moved]: "in-use", [busy]: "in-use", [corrupt]: "broken", [gone]: "prunable", [goneHeld]: "in-use", [named]: "merged-clean",
    };
    for (const [path, name] of Object.entries(expected)) check(classOf(path) === name, `${basename(path)} is ${classOf(path)}, expected ${name}`);
    const busyEntry = report.worktrees.find((wt) => wt.real === busy);
    check(busyEntry.processes.some((p) => p.pid === child.pid && p.recorded), "recorded process not matched by start time");
    check(toJson(report).summary["merged-clean"] === 3, "summary counts merged-clean");

    recordRelease(moved, "session", "qa");
    check(unreleased(readRecord(worktreeIdentity(moved).file)).length === 0, "release clears the session");

    const headOf = (path) => gitOut(path, "rev-parse", "HEAD");
    const results = await remove([
      `${merged}=${headOf(merged)}`, `${dirty}=${headOf(dirty)}`, `${squashed}=${"0".repeat(40)}`,
      `${moved}=${headOf(moved)}`, ...[gone, goneHeld].map((path) => `${path}=${report.worktrees.find((wt) => wt.real === path).head}`),
    ], options);
    const outcome = (path) => results.find((item) => item.path === path);
    check(outcome(merged).removed && !existsSync(merged), `merged: ${outcome(merged).outcome}`);
    check(!outcome(dirty).removed && outcome(dirty).outcome.startsWith("kept: dirty"), `dirty: ${outcome(dirty).outcome}`);
    check(outcome(squashed).outcome.startsWith("head moved"), `squashed: ${outcome(squashed).outcome}`);
    check(outcome(moved).removed && !existsSync(join(repo, ".git", "jstack", "resources", "worktree-recorded.json")), `moved: ${outcome(moved).outcome}`);
    const aliasedGone = add("aliased-gone");
    const aliasedHead = headOf(aliasedGone);
    rmSync(aliasedGone, { recursive: true, force: true });
    symlinkSync(root, join(root, "alias"));
    const [aliased] = await remove([`${join(root, "alias", "aliased-gone")}=${aliasedHead}`], options);
    check(aliased.removed, `a missing worktree named through a symlink: ${aliased.outcome}`);
    const left = listWorktrees(commonDirOf(repo)).map((wt) => wt.real);
    check(outcome(gone).removed && !left.includes(gone), `gone: ${outcome(gone).outcome}`);
    check(left.includes(alsoGone), "remove must not prune worktrees it was not given");
    check(!outcome(goneHeld).removed && existsSync(report.worktrees.find((wt) => wt.real === goneHeld).recordFile), `gone-held: ${outcome(goneHeld).outcome}`);
    recordRelease(goneHeld, "simulator", "SIM", repo);
    const [released] = await remove([`${goneHeld}=${outcome(goneHeld).head}`], options);
    check(released.removed, `gone-held after release: ${released.outcome}`);
    console.log("sweep self-test passed");
  } finally {
    child?.kill();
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
    const results = await remove(rest, options);
    for (const item of results) console.log(`${item.removed ? "removed" : "skipped"}  ${tilde(item.path)}: ${item.outcome}`);
    if (results.some((item) => !item.removed)) process.exitCode = 1;
    return;
  }
  if (command === "record") {
    const [action, kind, ...args] = rest;
    if (action === "path") return console.log(worktreeIdentity(options.worktree, options.repo).file);
    if (action === "show") return console.log(JSON.stringify(readRecord(worktreeIdentity(options.worktree, options.repo).file), null, 2));
    if (action === "add") return console.log(recordAdd(options.worktree, kind, args, options.task));
    if (action === "release") {
      if (!kind || args.length !== 1) throw new Error("record release needs <kind> <id>");
      return console.log(recordRelease(options.worktree, kind, args[0], options.repo));
    }
  }
  throw new Error(`unknown command\n${USAGE}`);
}

main().catch((error) => {
  console.error(`sweep: ${error.message}`);
  process.exitCode = 2;
});
