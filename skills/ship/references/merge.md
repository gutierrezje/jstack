# Merge

Use the [GitHub transport contract](../../jesus-mode/references/codex-compatibility.md#github-transport).
Resolve the intended PR set, dependency order, base branches, and repository merge
policy. Use ordinary GitHub flow; use Graphite only when configured and requested.

## Accept the current head

Freeze each PR's base and head. Apply
[current-head acceptance](../../babysit-pr/references/acceptance.md) and the
[DiffOwl coverage contract](../../jesus-mode/references/diffowl.md), which runs one
review of the final head when code changed since the PR opened. Reuse completed
coverage and wait for an adequate running review.

Resolve every finding from reviews that ran, including automatic reviews, with
evidence. A suspected false positive needs a relevant reproduction or source
proof. Use disposable fixtures or authorized read-only queries when checking
storage behavior. Record dispositions in the review record; update the PR body
or threads only within the user's publication authority.

A verdict counts only from a verifier that did not write the change and ran it
the way a user would. Green CI and an approving bot review are not verdicts.
A verdict covers a patch, not a SHA: after a rebase or retarget, compare
`git patch-id` at the verdict head with the current head before trusting it.
When only tests, docs, or lint config differ, a lane's result stands if what it
ran builds the same at both heads apart from noise you can name; the changed
files still get fresh checks and review.

Use [$babysit-pr](../../babysit-pr/SKILL.md) for missing acceptance evidence or
in-scope repairs. Retain its authority boundaries. Merge readiness requires
passing required checks and current review and QA evidence for the frozen head.
If the head or base changes, refresh acceptance and the affected coverage before
merging.

## Record follow-ups

Before landing, give every follow-up the session raised a home that outlives
the session. Gather work recommended but not done, findings marked out of
scope, questions still waiting for the user, and pending new-task proposals
from the conversation, its handoffs, and the PR's `## Follow-ups` section.
Record each one in one of these places:

- **Issue.** Create it in the repository's issue format and link the PR, when
  the user's request or a standing instruction covers follow-up issues (see
  [issues](issues.md#reconcile-after-delivery)). Otherwise draft the set in
  chat and ask once for all of it.
- **PR body.** When issue creation is outside scope and PR edits are authorized,
  list it under [Follow-ups](../../open-pr/references/pr-body.md#pr-body-contract).
- **Separate session.** When the runtime can start another user-visible
  session or task, offer one for work that deserves it. It becomes a home only
  once the user starts it or asks you to; a pending offer or proposal ends with
  this session. Give it a self-contained brief, and also list it under
  `## Follow-ups` as handed off, naming the session, so the PR keeps the trail
  when either session is archived.
- **Dropped.** Give a one-line reason in the ship report when it turned out
  not to be real work.

A question still waiting for the user blocks the merge until it is answered or
recorded as an issue or PR follow-up. Read back each created issue and the
edited PR body before landing. A body edit leaves the head unchanged and does
not reopen acceptance.

## Land and confirm

Use the repository's permitted merge method and an expected-head guard. For a
squash merge through GitHub CLI:

```bash
gh pr merge <pr> --squash --match-head-commit <reviewed-head-sha>
```

Recheck the live PR and target base immediately before the operation. A changed
head or base returns to acceptance. Use merge-when-ready when requested, and use
a merge queue when repository policy requires it within the authorized merge
scope. Queue enrollment is pending; wait for the platform to confirm the actual
merge.

For dependent PRs, land the contiguous verified run from the bottom, one at a
time. After each merge, fetch the base, read back the merged state and resulting
commit, and refresh the next PR's base, head, checks, and coverage. On GitHub a
PR whose base is still its parent's branch merges into that branch, so retarget
it to trunk before merging and recheck its verdict. A verified PR above an
unverified one waits; one that does not need the code below it may move onto
trunk and land alone after a fresh verdict. Change no other branch or base while
a merge is in flight. Stop at the first failed gate or the first unverified PR;
extending the run is a new acceptance pass. Retargeting or rewriting a
descendant still needs the applicable authority.

Confirm the resulting merge revision is present on the intended base and record
its relationship to the reviewed PR. Preserve the PR head and actual landed
diff for release and cleanup; squash and rebase merges can change commit identity.

## Post-merge obligations

Read the repository's release instructions and each PR's release impact for
work the merge starts or requires, such as backend deploys, sync workflows, or
migrations. Observe automatic runs for the landed revision to completion and
read their result. Prepare a manual obligation's exact operation and ask for
its authority, unless the user's request already covers it. Report a PR as
merged but not deployed while any obligation is pending, failed, or handed off.

Completion: each landed PR had valid acceptance at merge time, every follow-up
it raised lives in an issue or its PR body or was dropped with a reason, the
forge confirms it merged, the intended base contains its resulting revision,
and each post-merge obligation finished or is reported with its owner.
