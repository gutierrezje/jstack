# T3 Code compatibility overlay

T3 Code is a harness that runs Claude Code and Codex sessions. Detect it by the `T3 Code orchestration` section in your instructions or by listed `t3-code` MCP tools. Under T3, read your provider overlay first, [claude-compatibility.md](claude-compatibility.md) or the [Codex contract](codex-compatibility.md), then apply this overlay on top. Where they conflict, T3's injected instructions and this overlay win. Sections not mentioned here apply unchanged.

## Skills

- T3 loads Jstack from the provider's own plugin install, so there is nothing T3-specific to install. Claude threads read `~/.claude/plugins`, and Codex threads use Codex's `skills/list`.
- Users mention skills in T3's composer as `$jstack:<name>`. On Claude, T3 rewrites the last mention as a leading `/jstack:<name>` command and leaves earlier mentions inline as `/jstack:<name>`. Treat an inline `/jstack:<name>` as a user invocation: call it with `Skill`. If it carries a `Follow the instructions at: <path>` note, read that `SKILL.md` instead.

## Delegation

- On Claude, run same-provider `Agent` children with `run_in_background: false`. This replaces the overlay's background default. Several `Agent` calls in one message still run in parallel, so panels and fan-out keep their shape.
- Use T3 `delegate_task` for a background child, another provider's model, or a child in its own worktree. Call `orchestrator_capabilities` once per thread before the first one. Follow the delegate's `next` instead of polling. Starting new top-level threads with `t3_thread_launch` or `create_threads` needs an explicit user request.

## GitHub and PRs

T3's PR and CI tools are the host tools that [GitHub transport](codex-compatibility.md#github-transport) prefers over `gh`:

- Create with `pull_request_create`. It pushes the thread's branch and links the PR. Edit with `pull_request_update`, and read state with `pull_request_read`. Read and rerun checks with `ci_logs` and `ci_rerun`.
- Mark a draft ready with `pull_request_update` and `ready: true`. It replaces `gh pr ready`.
- Merge with `pull_request_merge` and set `expectedHeadSha` to the reviewed head. It replaces `gh pr merge --match-head-commit`.
- The T3 PR tools take a text body and cannot attach files. `t3_attachment_prepare_upload` attaches files to T3 threads, not PRs. For screenshots or video, create the PR with `pull_request_create` and a text body first. Then run `gh pr edit --attach` to upload the files, read back `body_html` with `gh api`, and confirm the final body with `pull_request_read`.
- Link every PR you create or push to, as T3 instructs.
- To wait on checks or reviews, call `watch_pull_request` and end the turn. T3 wakes the thread on check results, comments, conflicts, and merge or close. This replaces `/loop`, `ScheduleWakeup`, `Monitor`, and `gh pr checks --watch` for PR waits. A wake is not a readiness verdict, so re-check the current head. Call `unwatch_pull_request` before handback.

## Evidence and background work

- Use T3 `preview_*` tools only when the current request asks for browser work. Otherwise, capture UI evidence with the project's verifier or another UI-control path.
- Before ending a turn that waits on a background command or `Monitor`, call `t3_background_wait` with its task ID.
