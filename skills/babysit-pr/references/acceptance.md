# Accept the current head

Refresh the snapshot and reread the live PR, all current threads, review
dispositions, the DiffOwl coverage reports, hosted results, required real-surface
QA, and mergeability. Issue:

- `READY` only when every blocker has a disposition, required hosted checks pass,
  the [DiffOwl merge review](../../jesus-mode/references/diffowl.md#review-twice-per-pr)
  covers the current head, apart from repairs that contract allows, with every
  finding disposed,
  every independent review that ran has every finding disposed,
  every thread cleared by the current head is resolved, mergeability is
  acceptable, matching project verification recipes cover the changed
  user-visible journeys and are current or real-surface QA explicitly does not
  apply, and all live evidence covers that head.
- `NOT READY` when a known code defect, required check failure, unresolved
  blocking feedback, unresolved DiffOwl blocker, or mergeability problem remains.
- `INCONCLUSIVE` when evidence or required QA is stale or missing, the required
  DiffOwl review did not complete, checks are unsettled, or an infrastructure
  failure cannot yet be attributed or resolved.

For a draft PR, treat `READY` as provisional until the PR is open for review.
Respect the [user's authorization](../SKILL.md#user-authorization). If the
request excludes promotion, leave the draft unchanged and report the checks
and remaining transition without issuing `READY`. Otherwise, once every
acceptance condition passes and promotion is authorized, run `gh pr ready <number>`
or its platform equivalent. Refresh the live PR immediately. Issue `READY`
only when the head SHA is unchanged and the PR is no longer a draft. If the
transition fails or the head changes, issue `INCONCLUSIVE`. A PR already open
for review needs no transition.

Include the [DiffOwl handoff receipt](../../jesus-mode/references/diffowl.md#handoff-receipt)
and add the current PR acceptance evidence:

```text
hosted-checks: <coverage and result for all checks at head>
real-surface-qa: <feature IDs, exact client/build, backend/data target, artifacts, cleanup, result> | not applicable because <reason>
feedback: <unresolved claims and dispositions, grouped>
mergeability: <current state>
review-state: <draft or ready; transition result when applicable>
verdict: READY | NOT READY | INCONCLUSIVE
```
