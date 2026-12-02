# Antigravity compatibility overlay

On Antigravity (App, CLI `agy`, or IDE), apply the [Codex compatibility contract](codex-compatibility.md) with the substitutions below. Where they conflict, this overlay wins. Sections not mentioned here, including GitHub transport and external and destructive actions, apply unchanged.

## Skill references

- Read `$name` and `$jstack:<name>` as the Jstack skill `name`. Invoke it with `/<name>` or read its `SKILL.md` through the relative link.
- Skills marked `disable-model-invocation: true` run only when the user invokes them via `/<name>` or another active skill links them explicitly.
- Strip Cursor plugin prefixes (`$cursor-team-kit:<name>` → installed `<name>` skill, such as `workflow-from-chats`, `control-ui`, or `control-cli`; fall back to the native Antigravity tools below when absent).
- Replace `$humanizer` with Jstack's `unslop` skill when no standalone `humanizer` skill is installed.
- Replace `$skill-creator` and `$writing-for-agents` with an installed skill-authoring skill when available; otherwise follow the writing-for-agents rules in this repository's `AGENTS.md`.
- Map Codex global skill paths (`~/.codex/skills`) to `~/.gemini/config/skills/` (or `~/.agents/skills/` when used locally) when discovering, creating, or updating global skills.

## Model exclusions and delegation

- Never select Carbon or Argon (`gemini-4-carbon-*`, `gemini-4-argon-*`, `gemini-pro-orchestrator`, `gemini-pro-orchestrator-argon`) for any session, subagent, swarm worker, workflow agent, reviewer, or fallback.
- Map every tier through [Antigravity routes](routes.md#antigravity-routes), splitting work across the remaining Gemini 4 (`Neon`, `Hydrogen`) and Claude 5.5 (`Opus`, `Sonnet`) quota pools.
- **Standard subagents (`invoke_subagent`)**: Replace Cursor `Task` and Codex internal subagents with `invoke_subagent`. Use built-in `research` for read-only codebase exploration, `self` for write-capable bounded execution, `browser` for live web UI verification (`Model: "flash"` by default), or transient `define_subagent` when a specialized prompt or restricted toolset is needed. Because `invoke_subagent` accepts only tier enums (`inherit`, `flash_lite`, `flash`, `pro`), pass the mapped tier from [Antigravity routes](routes.md#antigravity-routes) and report the actual tier passed rather than claiming an exact model ID.
- **Exact-model multi-agent workflows (`swarm` / `agy -p`)**: When `/swarm` is active or a multi-model Jstack skill (`/arena`, `/architect`, `/interrogate`, `/swarm`, or an independent cross-model review gate) needs exact model pinning and quota-pool splitting, use Antigravity's native `swarm` tool (`action: "add"` with exact `model` from [Antigravity routes](routes.md#antigravity-routes), verified via `swarm(action="models", all=true)` with Carbon and Argon excluded). Outside an active swarm, read-only headless `agy --model <id> -p "<prompt>"` (from `agy models`) is a valid exact-model path for independent reviews or advisor passes.
- **Route inspection and probing (`/setup-jstack`)**: Inspect available exact model IDs with `agy models` (never call `swarm(action="models")` outside an active swarm unless the user explicitly asks to verify swarm models). Confirm exact-model routes with a tiny read-only `agy --model <id> -p "<prompt>"` probe, and tier-enum routes with a tiny `invoke_subagent` probe; mark `swarm` pinning as verified only when checked in a swarm-authorized run.
- **Live quota fallback**: When a swarm worker hits a quota or capacity limit, use `swarm(action="model")` to switch that waiting worker to its cross-pool fallback in [Antigravity routes](routes.md#antigravity-routes) instead of killing and recreating it. Report the switch once; never fall back to Carbon or Argon.
- **Dynamic workflows (`run_workflow`)**: Use `run_workflow` for scripted multi-item fan-outs or staged pipelines when appropriate or requested. Its `agent(..., model=...)` parameter uses the same tier enum (`inherit`, `flash_lite`, `flash`, `pro`) as `invoke_subagent`.
- **Workspace isolation and lifecycle**: Subagents and swarm workers run asynchronously and wake the parent on completion or message; follow up with `send_message` (subagents) or `@<worker>` board posts (swarm) and never poll. Pass `Workspace: "share"` (or `"branch"` for an isolated clone) when parallel writers edit overlapping files, or assign disjoint files under `"inherit"`. Leave idle `browser` subagents idle rather than killing them; land swarm worker changes before retiring workers with `swarm(action="kill")`.
- Map Cursor `file_attachments` to a list of paths in the brief (or stage files under `<Artifact Directory Path>/browser_sandbox/references/` or `uploads/` when delegating to `browser`), and map `cloud_base_branch` to an explicit branch or commit checkout instruction.

## Antigravity tools

- Replace `TodoWrite` and Codex `update_plan` with `update_steps` for multi-step work (3+ distinct steps) and `update_focus` for live status transitions. Do not use `manage_task` as a planning checklist; it manages background shell processes.
- Replace `request_user_input` and `AskQuestion` with `ask_question` for material multi-choice choices only. Ask trivial yes/no questions in plain text (and use plain text in headless `agy -p` runs).
- Replace recurring automation and `/loop` with `schedule` (`CronExpression` or `DurationSeconds`) only when the user requested monitoring or a recurring run. Never use shell `sleep` as a timer.
- Replace Codex UI-control helpers with the `browser` subagent or installed browser/Chrome DevTools MCP tools, and replace CLI-control helpers with `run_command` and `manage_task`.
- Map `Read`, `Grep`, and `Glob` references in subagent prompts to `read_file` and `run_command`.
- Map `mcp_auth` references to `list_plugin_accounts` (and prompt the user to reconnect in the Plugins Manager if unauthenticated) alongside `call_mcp_tool` for MCP calls.
- Replace Codex's `~/.codex/skills/.system/plugin-creator/scripts/validate_plugin.py .` check (for example in `/sync-pstack`) with `agy plugin validate .` alongside `node scripts/validate.mjs`; treat unavailable third-party system validators as skipped rather than blocking.

## Review authorization

- Prefer a fresh independent reviewer on the opposite model pool from the code author: `claude-sonnet-5-5-medium` (`high` only for high-risk/security/concurrency diffs) for Gemini-authored changes, or `gemini-4-neon-medium` for Claude-authored changes, dispatched via `swarm` or read-only `agy --model <id> -p "<prompt>"` (permitted by Antigravity Terms/FAQ for unmodified local CLI runs).
- When running an independent review through `invoke_subagent` (`research` or a read-only `define_subagent`), note that `invoke_subagent` provides fresh context but cannot pin a cross-family model ID directly.
- `codex review` remains an optional external CLI second opinion when installed and authorized under the Codex contract.
- Report the actual review path (`swarm`, `agy -p`, `invoke_subagent`, or external CLI) and exact model ID or tier used.

## State and history

- Reconstruct prior context from the current conversation, git and PR state, artifacts under `<appDataDir>/brain/<conversation-id>`, and the conversation transcript (`transcript.jsonl` / `transcript_full.jsonl`) when needed. Do not scan unrelated sessions unless the user points to them.
- Skill paths for retrospectives include `.agents/skills/`, `~/.gemini/config/skills/`, and `~/.gemini/config/plugins/` in addition to Codex and Claude paths.

## Authorization

- Follow Antigravity's active tool-execution policy, sandbox settings, non-workspace file policy, and internet-access policy. A denied tool call is a denial; adjust the approach instead of retrying or switching tools to evade it.
- "Current Codex task" means the current Antigravity conversation.
