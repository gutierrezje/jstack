# Jstack

Jstack is a Codex, Claude Code, and Antigravity plugin for software work. It routes tasks between models and
bundles skills for planning, investigation, implementation, review, and
verification.

The project began as a port of Lauren Tan's
[pstack](https://github.com/cursor/plugins/tree/main/pstack). The current
workflows use Codex skills, collaboration agents, plans, and permission rules.
Jstack integrates with [DiffOwl](https://github.com/gutierrezje/diffowl),
uses a silly `jesus-mode`, and will try its best to sync with pstack.

All credit goes to @poteto :)

## Skills

Jstack is the name of the plugin. `$jesus-mode` is its general-purpose workflow.
It uses [DiffOwl coverage](skills/jesus-mode/references/diffowl.md) as the record
of model review, reusing one full review and exact repair ranges across
implementation, babysitting, and shipping.

- [$open-pr](skills/open-pr/SKILL.md) publishes the branch, verifies the PR
  description and evidence on GitHub, and returns the link and current check
  status. Updates preserve draft state by default.
- [$babysit-pr](skills/babysit-pr/SKILL.md) takes an existing PR through review,
  repairs, QA, and CI. It marks a draft ready only after the latest commit
  passes acceptance. Ask for both to continue from publication through acceptance.

[$ship](skills/ship/SKILL.md) carries selected work through merge, release,
live verification, issue reconciliation, and cleanup, reusing review evidence
and reporting results in chat.
Use `$how` to learn how something works and `$why` to find out why it ended up that way.
Use [$ketchup](skills/ketchup/SKILL.md) to catch up on this chat since your last
message, including the context needed for each decision waiting on you, or
[$ketchup-video](skills/ketchup-video/SKILL.md) for the same catch-up as a short
subtitled video. [$in-your-own-words](skills/in-your-own-words/SKILL.md) restates
your goal before work starts, and [$sharpen](skills/sharpen/SKILL.md) makes a task
deeper before it is handed off.

Use [$prose](skills/prose/SKILL.md) to turn notes into posts or rewrite a message
in your voice. It checks recent Codex and Claude Code chats about the same
work to understand the point you want to make. It draws on other writing
for style, giving extra weight to drafts you explicitly liked.
Say “use only this draft” to skip history. It saves no profile.
For technical editing, use [$unslop](skills/unslop/SKILL.md).

Use the explicitly invoked [$statechart](skills/statechart/SKILL.md) to check a finite
TLA+ model and explain rule failures as paths through states. It writes a local
Mermaid chart, report, and machine-readable model-check receipt. The check needs
an installed Java runtime and a separately supplied, pinned TLC jar; setup is
explicit. A model result covers its stated bounds, and product behavior needs
separate replay or tests.

`$architect`, `$arena`, `$swarm`, and `$interrogate` handle work that needs more
than one independent pass. Other skills cover verification, retrospectives,
teaching, and writing. The engineering principles behind Jesus mode are guides,
not skills, listed in the [principles index](skills/jesus-mode/references/principles-index.md).

Use the [benchmark checklist](skills/jesus-mode/references/benchmark-checklist.md) guide to vet measured
performance and [$correct](skills/correct/SKILL.md) to prevent recurring repository
mistakes with architecture, types, checks, or behavioral tests.

Astra handles the highest-level reasoning, with Sol next for routine orchestration
and judgment. Luna handles investigation and bounded tasks; Terra is reserved for
Arena design comparisons. Change the
models, effort levels, and fan-out in
[`skills/jesus-mode/references/routes.md`](skills/jesus-mode/references/routes.md),
or use `$setup-jstack`.

## Install

Clone the repository and install it through Codex's plugin UI, or add the
checkout as a local plugin source. The manifest is at
`.codex-plugin/plugin.json`. Jstack does not require a build step or an external
service.

Codex runs Jstack's [startup reminder](hooks/hooks.json) only after you review
and trust the hook. To make Jesus mode your default across projects without
relying on hooks, add the following rule to `~/.codex/AGENTS.md`.

```markdown
When a request or follow-up calls for a code change, read and follow
`$jstack:jesus-mode` before investigating, planning, or editing. This
includes features, bug fixes, refactors, and tests. Handle small layout,
styling, copy, icon, and mechanical edits directly: edit, look once in the
running app, show the result, and stop. Leave tests, docs, and reviews for
the PR.
```

If you only want the skills, copy the directories under `skills/` into
`~/.agents/skills/`, which Codex, Antigravity, Pi, and Cursor all read. Claude
Code reads `~/.claude/skills/` instead. Keep the directory names unchanged
because some skills link to files in neighboring directories.

### Claude Code

Add the repository as a marketplace and install the plugin:

```text
/plugin marketplace add gutierrezje/jstack
/plugin install jstack@jstack
```

For a local checkout, run `/plugin marketplace add <path-to-checkout>`. Skills
are namespaced, so `$arena` becomes `/jstack:arena`. Claude Code reads the same
`skills/` directory; tier names map to Claude models in
[Claude Code routes](skills/jesus-mode/references/routes.md#claude-code-routes),
and runtime differences live in the
[Claude Code compatibility overlay](skills/jesus-mode/references/claude-compatibility.md).

### T3 Code

T3 Code runs Claude Code and Codex sessions, and it uses the Jstack plugin you
installed for each provider. Mention skills in T3's composer as `$jstack:<name>`.
The [T3 Code compatibility overlay](skills/jesus-mode/references/t3-code-compatibility.md)
maps Jstack's delegation, PR, and evidence steps to T3's tools.

### Antigravity

Install from a local checkout (or repository URL) using the Antigravity CLI:

```bash
agy plugin validate .
agy plugin install .
```

Antigravity reads `.antigravity-plugin/plugin.json`, `rules/AGENTS.md`, and the
shared `skills/` directory; skills invoke via `/<name>` (such as `/jesus-mode`
or `/arena`). Tier names map across Gemini 4 (`Neon`, `Hydrogen`) and Claude
5.5 (`Opus`, `Sonnet`) in
[Antigravity routes](skills/jesus-mode/references/routes.md#antigravity-routes)
— excluding Carbon and Argon and balancing load across both quota pools — and
runtime differences live in the
[Antigravity compatibility overlay](skills/jesus-mode/references/antigravity-compatibility.md).

### Full setup

The plugin is all you need to start. These tools are separate installs that
complete the workflow:

- [DiffOwl](https://github.com/gutierrezje/diffowl) records model-review
  coverage for `$jesus-mode`, `$babysit-pr`, and `$ship`. Without it, Jstack
  records the coverage gap and keeps readiness verdicts `INCONCLUSIVE`.
- The [GitHub CLI](https://cli.github.com) (`gh`) handles PR, issue, CI, and
  attachment operations that your host's GitHub tools do not cover.
- The [Codex CLI](https://github.com/openai/codex) runs `codex review` as a
  cross-model second opinion. It sends source to the provider Codex is
  configured for, so Jstack runs it only with your authorization.
- Java 21 and a pinned TLC jar run `$statechart`. See its skill for setup.
- Companion skills such as `skill-creator` and
  [Cursor Team Kit](https://github.com/cursor/plugins/tree/main/cursor-team-kit)
  are used when installed. Each has a fallback, listed in
  [Companion skills](skills/jesus-mode/references/codex-compatibility.md#companion-skills).

## Use

Use `$jesus-mode` for general work, or invoke a specialist directly:

```text
Use $jesus-mode to diagnose and fix this bug with evidence.
Use $arena to compare two implementation approaches and judge them.
Use $open-pr to open a PR for this branch with evidence and send me the link.
Use $babysit-pr to address feedback on this PR and follow CI until it’s ready.
Use $ship to merge this PR, release to production if applicable, verify delivery, close or reconcile related issues, and clean up its worktree and local and remote branches.
```

## How delegation works

The parent agent owns the task and reviews the result. It usually starts alone.
It adds a child when there is a separate question to investigate or a piece of
work that can be handled independently. It can also add one to compare another
implementation.

Model names must exist in the active Codex runtime. Internal agents share the
same checkout, so Jstack gives overlapping files to one writer at a time. You
reuse the authority granted by the user's request for routine edits and cleanup.
Publishing, deployment, merging, contacting third parties, and destructive actions
require authorization covering that action and target; ask when it is missing.

## Validate

```bash
node scripts/validate.mjs
```

## Provenance

Jstack is based on pstack `0.15.36` at commit `de8ee15dd1194627d21eb5fcd41cb1873208dabb`. See [`NOTICE.md`](NOTICE.md) and [`LICENSE`](LICENSE).
