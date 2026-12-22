# Jstack contributor guide

Jstack is a Codex, Claude Code, and Antigravity plugin containing portable agent skills. Keep changes small, inspectable, and compatible with Codex Desktop and CLI, Claude Code, and Antigravity (App, CLI, and IDE).

## Structure

- `.codex-plugin/plugin.json`: Codex plugin metadata.
- `.claude-plugin/plugin.json` and `marketplace.json`: Claude Code plugin and marketplace metadata. Keep the name in sync with the Codex manifest. Leave `version` out of the Claude manifest so Claude Code updates on every commit.
- `.antigravity-plugin/plugin.json`: Antigravity plugin metadata. Keep the name in sync with the Codex manifest.
- `rules/AGENTS.md`: Antigravity always-on plugin rule steering sessions to `jesus-mode`, the Antigravity compatibility overlay, and unconditional quota-aware routing.
- `hooks.json`: Antigravity lifecycle hooks (`SessionStart` injects `# Antigravity routes` from `routes.md`; `PreToolUse` blocks forbidden Carbon/Argon models). Keep Claude Code's hook manifest at `hooks/hooks.json`.
- `skills/<name>/SKILL.md`: one skill per directory.
- `skills/<name>/agents/openai.yaml`: user-facing metadata for each skill. When it sets `allow_implicit_invocation: false`, also set `disable-model-invocation: true` in the skill's frontmatter for Claude Code and Antigravity.
- `skills/jesus-mode/references/principles/`: engineering principles as guides, reached through `principles-index.md`. Keep principles out of `skills/` so they never compete for skill discovery.
- Make a skill only when a person or model should start there. Material reached from another document, such as agent briefs, checklists, and writing standards, is a guide under the skill that links it.
- `skills/jesus-mode/references/routes.md`: the single source of truth for model, effort, and fan-out defaults.
- `skills/jesus-mode/references/codex-compatibility.md`: mappings from upstream Cursor concepts to Codex behavior.
- `skills/jesus-mode/references/claude-compatibility.md`: Claude Code overrides layered on the Codex contract. Put Claude-specific behavior here, not in individual skills.
- `skills/jesus-mode/references/antigravity-compatibility.md`: Antigravity overrides layered on the Codex contract. Put Antigravity-specific behavior here, not in individual skills.
- `skills/jesus-mode/references/t3-code-compatibility.md`: T3 Code harness overrides layered on the Claude Code or Codex overlay. Put T3-specific behavior here.
- `scripts/validate.mjs`: repository-level structural and link checks.
- Tests, fixtures, and eval corpora never live on `main`, because every file there ships in each install. See [Statechart](#statechart) for the one suite Jstack runs.

## Rules

- Follow the writing-for-agents style: state what to do, front-load critical constraints, and use direct instructions.
- Do not add user-specific absolute paths.
- Lead each model-invoked skill description with its trigger and keep it within 100 characters; skill listings truncate the rest.
- Do not duplicate model routing in individual skills. Link to the shared routing table.
- Keep upstream attribution in `LICENSE` and `NOTICE.md`.
- Preserve Codex authorization boundaries. A skill must not grant itself permission to publish, deploy, merge, delete, or message third parties.
- Internal agents share a checkout. Parallel writers must use disjoint files or separate worktrees.
- Rename colliding upstream skills instead of overwriting broadly installed skills. This repo uses `$pstack-tdd` and `$pstack-teach`.

## Statechart

When you change `skills/statechart/`:

- Its tests live on the `statechart-tests` branch. Mount them with `git worktree add skills/statechart/scripts/test statechart-tests`, then in `skills/statechart/scripts` run `npm ci`, `npm run typecheck`, and `npm test` with `JAVA` (Java 21) and `TLA2TOOLS` (from `node setup-tlc.ts --download --dir <new dir>`) set. Use Node 24, as CI does; Node 22.14 fails the launcher and pipeline tests.
- When behavior changes, push the updated tests to `statechart-tests` first. CI on `main` runs against that branch's tip.
- Record upstream-derived changes in `skills/statechart/UPSTREAM.json`.

## Verification

Run:

```bash
node scripts/validate.mjs
agy plugin validate .
claude plugin validate .
python3 ~/.codex/skills/.system/plugin-creator/scripts/validate_plugin.py .
```

When the system validators are unavailable, `node scripts/validate.mjs` remains the portable minimum check.

When you change `skills/ship/scripts/sweep.mjs`, also run `node skills/ship/scripts/sweep.mjs --self-test`. Like `check-plan.mjs --self-test`, it is an inline self-check that builds and deletes a disposable repository, the one allowed exception to keeping tests off `main`.
