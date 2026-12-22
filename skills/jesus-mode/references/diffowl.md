# DiffOwl coverage contract

Use DiffOwl as the source of truth for expensive model-review coverage. DiffOwl
does not replace repository checks, hands-on QA, or decisions that need product
or publishing authority.

Apply this contract to executable code changes and pull-request review. Skip
model review for text-only documentation, prompts, metadata, and instruction
changes unless the user asks for it or the repository requires it.

## Ownership

- DiffOwl owns reviewer configuration, review execution, findings, dispositions,
  timestamped reports, and the commit or range each report covers. Read reviewer
  models and providers from DiffOwl configuration instead of choosing them in
  Jstack.
- Repository tests and hosted CI own deterministic checks.
- The active workflow owns architecture, implementation, real-surface QA, and
  authorization.
- GitHub owns PR state, hosted checks, and review threads.

## Review twice per PR

Run a full review of the exact `base...head` change at two points:

1. **When the PR opens.** Review the committed branch before or while publishing
   it. A fast-lane change waits for this point like any other.
2. **Before merge.** If executable code changed since the first review, or the
   base or history changed in a way that invalidates it, review the final head
   once. Otherwise reuse the first review.

Between those points, verify each commit with focused checks and start no model
review. A change that lands without a PR gets one review before it lands.

Run each review with `diffowl review --base <base-oid>` from a checkout whose
`HEAD` equals the intended head OID, or use `$run-diffowl-review` when available.
Consume an adequate running or completed review before launching another. A
workflow transition alone never justifies a new review.

Batch the repairs from a review into one commit and verify each one directly.
Repairs from the first review are covered by the second. Repairs from the second
need another review only when they change security, authorization, data,
migration, or concurrency behavior, or redesign what was reviewed; cover them
with one `diffowl review --commit <repair-oid>`. For other repairs, the direct
verification closes the finding. `diffowl readiness` then lists the repair commit
as uncovered; name that commit and its verification in the receipt.

A repository may still have a hook that reviews each commit. Do not wait for its
reviews between the two points. Take their findings as input to the next one.

Preserve the report identity, exact base and head, result, and finding
dispositions. Prove coverage from report metadata and Git OIDs. A mutable
`latest` alias is not proof by itself.

For a read-only PR review, review its committed `base...head` range and report
findings without making repairs. Lack of commit authority does not change the
review target.

For uncommitted implementation when commits are not authorized, review the staged
or working tree only when the user asks for a review.

If a required review fails, retry it once with the same exact scope. If DiffOwl
still cannot prove coverage, record the gap and keep any readiness verdict
`INCONCLUSIVE`.

## Findings and corrections

Treat every finding as a claim. Verify it against the current code, record its
disposition, and clear it only with a proven fix, a reproducible non-bug result,
or an accepted decision from the required authority.

After a correction, put the lesson in the strongest practical place:

1. Change the architecture or data structure when it can prevent the invalid
   state.
2. Add a test, lint rule, or CI check when the failure is deterministic.
3. Change a skill or instruction when the decision still needs agent judgment.
4. Leave a human gate only for product intent, accepted risk, or new authority.

Apply an in-scope structural fix now. Record a concrete follow-up when the right
fix belongs outside the task. Do not add another instruction when code or a test
can enforce the rule.

## Independent review

Use Codex's review agent as a second opinion when the user requests it or the
change has meaningful security, authorization, data, migration, concurrency, or
architectural risk. Run it while DiffOwl or hosted reviewers are already working
when that saves time. Pin it to the same exact scope and keep one successful
record per scope.

Prefer a native Codex subagent with fresh context for the independent review.
Use the existing reviewer route in [routes.md](routes.md). Give it the exact
checkout, base/head OIDs or frozen uncommitted snapshot, review question, and
relevant repository instructions. Request findings with file/line evidence;
keep the assignment read-only and exclude implementation conclusions that could
bias it. Wait for its result and verify and dispose findings in the parent.
Record the reviewer identity and covered scope; a parent's self-review does not
count as an independent result. The reviewer must not edit, launch DiffOwl, or
publish.

Use a separate CLI reviewer only when native delegation is unavailable or the
user specifically requests it. Before launching, follow the
[review authorization checks](codex-compatibility.md#review-authorization).
Use a clean checkout and read-only sandbox: `codex review --base <base-ref>` for
an initial branch review or `codex review --commit <head-sha>` for a material
repair, with `-c 'sandbox_mode="read-only"'`. Reuse applicable user authorization
instead of asking again for the same data, destination, and purpose.

An independent Codex review is not a default requirement for every repair
commit. When a repair warrants an independent review, scope that review to the
commit. DiffOwl provides the ordinary coverage.

## Handoff receipt

Pass this receipt between implementation, Open PR, Babysit, and Shipping:

```text
base: <SHA>
head: <SHA>
opening-review: <base...head, report identity, result, dispositions>
merge-review: <base...head, report identity, result, dispositions> | reused opening review | pending
repairs-after-merge-review: <commits, direct verification or commit review> | none
pending-review: <scope and runner> | none
independent-review: <scope, result, dispositions> | not required
coverage-gap: <missing or stale evidence> | none
```

Publishing an already reviewed commit preserves DiffOwl coverage when the remote
OID matches the reviewed local OID. It invalidates hosted verification and final
acceptance, which must refresh against the remote head.
