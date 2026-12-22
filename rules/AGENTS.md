# Jstack on Antigravity

- **Default workflow**: For any code change, bug fix, investigation, feature, refactor, or PR work beyond a trivial one-line edit or pure Q&A, load the `jesus-mode` skill before starting.
- **Unconditional Antigravity routing**: Apply Jstack's Antigravity routing rules in every session — even when another skill is active or `jesus-mode` was not explicitly invoked:
  - Follow the `# Antigravity routes` table injected at session start (or read `references/routes.md` from the `jesus-mode` skill directory if absent) before spawning subagents, swarm workers, workflows, or independent reviewers.
  - Never select or fall back to Carbon or Argon models (`gemini-4-carbon-*`, `gemini-4-argon-*`, `gemini-pro-orchestrator`, `gemini-pro-orchestrator-argon`).
  - Split work across the Gemini 4 (`Neon`, `Hydrogen`) primary pool and the Claude 5.5 (`Opus`, `Sonnet`) partner pool (opposite-pool independent reviews, adversarial arms, and 5h Gemini burst overflow) per `routes.md`.
- **Resolving Jstack references**: Outside the `jstack` repository, resolve `references/antigravity-compatibility.md` and `references/routes.md` relative to the `jesus-mode` skill's `SKILL.md` directory listed in `<skills>`, not relative to the current workspace.
- **Compatibility overlay**: While any Jstack skill is active on Antigravity, read `antigravity-compatibility.md` before `codex-compatibility.md`; it overrides Codex-specific mechanics where they conflict.
- **Authorization boundaries**: Preserve each skill's authorization boundaries; Jstack grants no authority to publish, deploy, merge, delete, or contact third parties.
