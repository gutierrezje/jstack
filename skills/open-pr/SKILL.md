---
name: open-pr
description: "Open or update a PR with the intended commits, a clear description, and verified evidence."
---

# Open PR

Publish the intended change and verify what reviewers see on GitHub. Finish
once you confirm the remote PR, even if CI is running or feedback has arrived.

## Scope and authorization

Use the [GitHub transport contract](../jesus-mode/references/codex-compatibility.md#github-transport).
An explicit `$open-pr` invocation or a direct request to prepare, open, or update
a PR authorizes committing the intended work, a non-force push to its branch,
and creating or updating that PR. Honor narrower requests. Automatic selection
grants no publishing authority. Force pushes, history rewrites, retargeting,
public comments, review-thread actions, closing, and merging need separate
authorization.

For a title, description, or attachment edit alone, read the live PR and follow
the [PR body guide](references/pr-body.md) for the requested fields. Preserve
unrelated content, the branch, and draft state. Verify the edit on GitHub and
return to the caller. Skip branch preparation and checks.

## Publish the branch

1. Identify the repository, base, head branch, linked issue, and any existing PR.
   Inspect the complete intended diff against the base, including staged and
   unstaged changes. Exclude unrelated work.
2. Verify the claims in the [PR body](references/pr-body.md) against that diff.
   Reuse current tests, artifacts, and review results. Run missing checks required
   by the change, repository, or issue and collect missing evidence on the most
   faithful practical surface. Narrow unsupported claims and disclose gaps.
   When executable code changed, run the
   [PR-opening review](../jesus-mode/references/diffowl.md#review-twice-per-pr)
   on the prepared commit while you gather evidence and write the body. Repair
   confirmed defects before publishing when this task made the change;
   otherwise report them.
3. Follow the [evidence storage rules](references/pr-body.md#evidence-storage-and-cleanup)
   before staging. Commit coherent units using repository conventions. Keep
   commit bodies from restating their subject. Push to the intended branch and
   confirm the remote SHA matches the prepared commit.
4. Create or update the PR with the verified description, evidence, and
   [model contributions](references/pr-body.md#model-contributions). Apply the
   draft rules below.
5. Read back the remote head, draft state, title, body, links, and current checks.
   Confirm the head matches the prepared commit. Verify that native attachments
   render inline and videos play. Correct publication errors and verify the
   result again.

Prefer narrow PRs. For a stack, target each child at its parent's branch and
base it on the parent's exact tip. After the parent merges, follow
[$ship](../ship/SKILL.md) to move the child onto trunk.

## Draft state

Open a new PR for review by default. Create a draft if the user asks for a
draft, asks to open and babysit the PR, or a blocker remains. Preserve draft
state on updates unless the user explicitly asks to change it.

Blockers include a known material defect, a failed required check, an unmet
verification requirement, or missing evidence needed to assess a material claim.
Name the affected requirement or claim. Pending CI alone does not block review.
Omit a failed optional capture and disclose the gap when other evidence suffices.

## Handoff

Return the PR URL, base and head SHAs, draft state, verification and artifact
summary, current check status, and any blockers. Report hosted checks as a
snapshot. Leave monitoring, feedback, repairs, and the acceptance verdict to
[$babysit-pr](../babysit-pr/SKILL.md).

If the user also asked to babysit, shepherd, or finish the PR, pass that
snapshot and any existing review receipts to Babysit in the same task.
Otherwise stop.
