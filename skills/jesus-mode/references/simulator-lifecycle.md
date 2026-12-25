# Simulator lifecycle

Use this contract when setup or shipping involves a mobile simulator. Follow
repository commands and existing authority; this contract grants no permission
to create, rename, shut down, or delete a resource.

## Select and record

Prefer iOS unless the bug is confirmed on Android; record the Android
reproduction evidence when selecting that exception. If iOS is unavailable,
report the blocker rather than silently substituting Android.

Inventory before creating a simulator. Leave pre-existing, shared, and
unknown-owner simulators untouched. A matching name alone does not establish
ownership. For an authorized disposable simulator, use the actual branch name
as its name; add a suffix only to resolve a collision. Record both the actual
branch and the final name.

Reuse the project's verifier run manifest or receipt for lifecycle state. When
none exists, record the simulator in the checkout's resource record, which
persists across resume and is readable by the shipping session; do not create a
separate ship receipt. `<skills-dir>` is the parent of the `jesus-mode` skill
directory.

```bash
node <skills-dir>/ship/scripts/sweep.mjs record add simulator udid=<udid> name=<name> platform=ios ownership=owned authority="<cleanup authority>"
```

The record adds the repository, checkout, branch, and creating task (`--task`).
Keep the creation observation and evidence locations with the task's evidence. A borrowed simulator is never a deletion target. Carry this state into
setup handoff, delegation, and resumed shipping; conversation history alone is
insufficient when ownership cannot be reconstructed.

## Keep one per thread

Use one simulator for the whole thread, from the first check until its last PR
merges.
Keep its app, local backend, disposable test account, and multiplexer session
running between requests, so a follow-up starts from a working app.

Before creating anything, look for what this thread already owns:

```bash
node <skills-dir>/ship/scripts/sweep.mjs record show
```

Restart a component that died and rebuild the client after a native change.
Neither needs a new simulator. Give a subagent the existing UDID and let one
agent drive the simulator at a time.

Create a second simulator only when the user asks, or when PR checks need another
device size. Remove that extra one after the check.

The end of a request, a passing check, or an opened PR is not a reason to tear
down. Remove the environment after the last PR merges, when the user asks, or when
the user abandons the work. A thread that stops without shipping leaves its
entries in the resource record, where a later cleanup sweep finds them.

## Release owned resources

When the thread finishes its selected shipping phases, include branch-owned
disposable simulators in cleanup when already authorized. Read the lifecycle
state and inspect each UDID again. Confirm creation ownership and that no other
task still needs it. Missing ownership or deletion authority is a retention
blocker; retain the simulator and report the reason.

Before removing the worktree, save required evidence outside every removal
target, finish dependent checks, and release owned processes and simulator
resources. Shut down and delete only the recorded, authorized, unused disposable
simulator through the platform's supported tools or project adapter. Never use
name matching, bulk deletion, or shutdown of shared simulators as cleanup.
Read the simulator inventory back and verify the UDID is absent, then run
`sweep.mjs record release simulator <udid>`. Release a borrowed simulator's
entry once the task stops using it. Leave a retained owned simulator unreleased
and report why.

Account for every scoped simulator as verified removed or retained with a reason.
Full cleanup requires verified removal of every eligible owned simulator. An
explicit retained blocker means cleanup remains partial; do not describe it as
fully cleaned up.
