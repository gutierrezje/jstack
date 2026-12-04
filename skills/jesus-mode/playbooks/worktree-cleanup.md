# Worktree cleanup

1. Audit disk and run [sweep.mjs](../../ship/scripts/sweep.mjs) (`--json` for automation) from any worktree of each repository. It reports every worktree's branch, head, class, reason, size, age, PR state, processes inside, and resource record.
2. Take removal candidates only from `merged-clean`. Archive `app-managed` checkouts through the app. Every other class stays unless the user decides otherwise.
3. Present exact deletion candidates, sizes, recovery paths, and separate simulator/cache targets. Obtain confirmation for destructive sets not already explicitly authorized.
4. Preserve WIP with a branch, patch, or archive before removal. Prefer recoverable deletion.
5. Remove only confirmed targets with `sweep.mjs remove <path>=<head>...`, including `prunable` records, then remeasure disk. Delete merged remote branches through [ship cleanup](../../ship/references/cleanup.md)'s lease rule.
6. Report removed targets, bytes reclaimed, preserved WIP, and remaining unknowns.

Completion: every removed target was resolved and authorized, and no dirty or active work was lost.
