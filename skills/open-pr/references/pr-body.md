# PR body and evidence

For an authorized edit, read the live PR, preserve unrelated content, and
verify the result through the [GitHub transport contract](../../jesus-mode/references/codex-compatibility.md#github-transport).
Use the calling workflow's scope and draft rules.

## PR body contract

Lead with the problem. Write for a reviewer who has the diff open: the body
carries what the diff cannot show. Size the body to the change, not to a word
count. A one-line fix may need three sentences; a new subsystem may need every
section below. Before publishing, read the body as that reviewer and cut each
sentence that does not help them understand, trust, or merge the change:

- anything the diff or file list already shows, such as a list of what a new
  file covers
- process history, such as review rounds, rebases, and resolved follow-ups,
  unless it changes what was verified
- a fact another section already states, such as a QA journey that repeats a
  device check

Never cut evidence, gaps, or risks to make the body shorter. Instead, layer a
large body so it stays easy to take in. Why and the first lines of Evidence
tell the reviewer the problem, the result, how it was verified, and what is
not. Per-test lists, per-journey QA steps, mutant or measurement tables, and
long logs go below that summary in a collapsed `<details>` block or a link.

```markdown
## Why
<Two or three sentences: the problem, constraint, or decision behind the change,
and the result this PR delivers.>

## What
<Optional. One line per separable change that Why does not already name.>

## How
<Decisions, constraints, and surprises the diff cannot show.>

## Evidence
<Checks run with their results, then the gaps.>

<Closing model line. See Model contributions.>
```

- Why states the result as well as the problem, so most PRs need only a short
  What or none. Add What when the change has several separable parts.
- How records the reasoning a reviewer cannot recover from the diff: rejected
  alternatives, constraints that shaped the code, and surprises found along the
  way. The file list already shows which files and folders changed. Omit How
  when the diff explains itself.
- Write Evidence by the [evidence rules](#evidence-rules).
- Add `## Reviewer notes` after Evidence for risks, rollout steps, or recovery
  instructions that change how someone reviews or merges the PR.
- Add `## Release impact` before Reviewer notes when merging changes what a
  release must do: backend contracts, schema or indexes, migrations or data
  writes, native dependencies or configuration, or release tooling. Name each
  affected surface and whether the repository's automation ships it or it needs
  a manual deploy, migration approval, or new binary, using the repository's
  release instructions for those terms.
- Add `## Follow-ups` last, before the model line, for work the session found
  but left out of this PR: one line each, linking its issue or naming the
  session it was handed to.
  Update it when later work raises or settles one;
  [$ship](../../ship/references/merge.md#record-follow-ups) reads it before merging.

## Model contributions

End the body with one line that names each contributing model, the work it
did, and the harness that ran it. Give each model one clause, even when
several contributed:

```markdown
Claude Opus 5.5 (`claude-opus-5-5`) in Claude Code wrote and verified this change; <review model> in DiffOwl reviewed it.
```

Results such as review findings, coverage limits, and check outcomes belong in
Evidence, so the line stays one sentence. Replace it with this table only when
several models did materially different work whose scope a clause cannot state,
for example reviews or QA runs that each covered a different revision:

```markdown
## Model contributions

| Role | Model | Scope and result |
| --- | --- | --- |
| Implementation | <model> | <Changes authored, including repairs.> |
| Review | <model> | <Review type, covered revision or range, and result.> |
| QA | <model> | <User journeys exercised, revision or build, and result.> |
| Verification | <model> | <Tests or checks run, covered revision, and result.> |
| PR preparation | <model> | <PR creation or description update.> |
```

Record contributions as work happens and retain them through handoffs and
compaction. Include the parent and contributing children. Ask delegated workers
to return their model identity, harness, role, scope, and result with their
evidence. Collect those records before creating or updating the PR body.

- Use the model identifier exposed by the runtime or execution receipt. Preserve
  the version when available. If only a family or alias is exposed, label it as
  such; use `Unknown (not exposed)` when no identity is available. Routing
  defaults, tool names, and the model opening the PR do not establish who did
  earlier work. Record actual fallbacks when known.
- Name the harness that ran each model, such as Claude Code, Codex CLI, or Codex
  Desktop, when the runtime exposes it.
- Credit each model only for work it performed; a model may fill several roles.
  Label an author's review as self-review.
- When you use the table, keep the five roles above visible. Use one row per
  contributor and role, split further by scope when needed, and add roles such
  as research or design when useful. For an unperformed role, use `None` as the
  model and state `Not run`, `Pending`, or `Not applicable` with a reason.
- With the closing line, report a role the change needed but did not get, such
  as review of the head or QA for a UI change, as an Evidence gap.
- Record failed and blocked attempts accurately. Attribution does not require
  running optional work or change acceptance gates.
- Identify human and automated contributions as `Human` or the named CI or tool
  when applicable. Credit a model that ran or assessed checks for that action;
  identify the underlying checks in Evidence. Use a review report's model identity
  when available instead of treating its tool name as a model.
- Preserve earlier contributors when another model takes over or repairs the PR.
  Update outcomes and covered revisions as work progresses. Mark stale evidence
  explicitly; prior participation does not establish current-head coverage.
- Keep the record consistent with Evidence. Before completing an authorized PR
  body edit, read the remote body back and confirm the record survived. For
  read-only work, return proposed attribution in the handoff.

## Evidence rules

- Write Evidence as the checks run with their results, then the gaps. Name the
  exact tests, checks, or manual flows. Link durable logs or artifacts when a
  summary is not enough. State what each kind
  of evidence proves: focused tests can establish recovery logic, while native
  layout or screen-reader behavior needs observation on that surface.
- Honor repository and linked-issue requirements, including any specified native
  journeys. Record user-approved alternatives or scope changes in the PR.
- When a native failure path cannot be reproduced safely and reliably, report
  the device gap and use focused tests for the behavior they cover. Do not add
  artificial failure hooks solely to obtain screenshots.
- Explain an environment failure only when it affects the head commit, for
  example a check that could not run there. A failure confined to an earlier
  revision or local setup, with passing runs on the head, needs no mention.
- Include current model-review results when they already provide useful evidence.
  Keep local report paths out of the body.
- For UI changes, select screenshots that substantiate material visual claims
  and help reviewers understand the affected states. Use before-and-after images
  when the old behavior matters. Reproduce the base in an isolated checkout
  when practical. Prefer a consistent viewport, theme, account, and fixture.
  If an exact match is impractical, use a relevant historical
  baseline labeled with its source revision or date, known configuration
  differences, and comparison limits. Claim only differences the images support;
  an exact match is not required merely for presentation polish. Remove sensitive
  data, add captions that identify the journey and state, and make the
  images native GitHub attachments through the GitHub transport contract. Embed
  the reviewer-relevant set directly in the Evidence section with captions;
  supplemental links may accompany it. Complete screenshot-publication acceptance
  using the GitHub transport contract.
- Present comparable before-and-after captures in a two-column table, with each
  state on the same row and any historical baseline labeled. Use separately
  captioned images when pairing would imply an unsupported comparison. Crop
  review copies to the changed area while retaining enough surrounding UI to
  orient the reviewer; use the same crop and scale when practical. For phone
  captures, aim for 300–360 displayed pixels per image and about twice that width
  in the uploaded file. Link each displayed image to its attachment so the
  reviewer can open it at full resolution. Use a wider crop or larger display
  size when the relevant text would otherwise be hard to read.
  Check the rendered table on GitHub before treating the evidence as complete.
- For requested video or claims about interaction over time, follow the
  [video evidence contract](../../jesus-mode/references/video-evidence.md). Reuse
  compact delivery clips whose receipts cover the prepared change, present them
  beside relevant screenshots, and verify playback through the GitHub transport contract.
- For performance changes, report a like-for-like baseline and result. Include
  the command or workload, environment, units, sample count, summary statistic,
  and variance when it matters. Measure the resource named by the change, such
  as latency, throughput, peak RSS, heap size, allocation count, CPU time,
  bundle size, or query count.
- For bug fixes, include the failing reproduction and the passing result when
  practical.

Keep large raw output out of the body. Summarize it and link the full artifact.
For remaining gaps, state what is missing, what collection or recovery was
attempted, and the effect on review.

## Evidence storage and cleanup

The PR description is the primary home for reviewer-facing evidence. Put concise
test results, relevant measurements, reproduction steps, and selected captioned
screenshots in its Evidence section. Choose the smallest set that supports the
material claims and affected states. Update that section as results change;
keep intermediate captures, repeated logs, and working notes out of it.

Keep working evidence in a task-owned scratch directory outside tracked source
or an existing ignored artifact directory. Publish selected images through the
GitHub transport contract and embed their durable URLs in the description.
Link larger logs or recordings only when they help review, using an authorized
artifact service; record any expiry that limits their usefulness.

Keep one-off screenshots, logs, receipts, and evidence summaries out of Git by
default. Commit artifacts when they serve a maintained repository purpose, such
as regression fixtures, visual-test baselines, or documentation assets, or when
the user explicitly requests a versioned audit trail. Large or complex work
alone does not justify committing its evidence archive. Inspect staged files
before committing; deleting an artifact in a later commit still leaves its
contents in history. When repairing a PR that added one-off screenshots, first
publish and verify their embedded attachments, then remove the authorized
screenshot files from the proposed source diff. Update references in retained
evidence documents to use the attachment URLs. Screenshot cleanup alone does not
authorize deleting those documents; remove them only when that cleanup is also
in scope. Rewriting existing history still requires separate authorization.

After verifying the published evidence and finishing dependent checks, remove
task-owned disposable captures and logs that are no longer needed. Retain files
needed for unresolved failures, review coverage, or an active handoff until that
work closes. If publication is blocked, preserve the selected evidence and report
its location. Cleanup covers only this task's disposable files; leave maintained
assets and unrelated files intact.
