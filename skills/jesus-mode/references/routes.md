# Jstack routing table

This file is the single editable source for Jstack's model, effort,
service-tier, named-agent, and fan-out choices on Codex, Claude Code, and
Antigravity. Routes use tier names; [Claude Code routes](#claude-code-routes)
maps them for Claude and [Antigravity routes](#antigravity-routes) maps them for
Antigravity.

Use these routes after deciding that delegation benefits the task. They select
children; they do not require a planner/executor split or replace the active
agent's model. The active agent may investigate, implement, and verify directly.
Honor an explicitly requested specialist or multi-agent workflow. The topologies
below are defaults when that delegated workflow is selected.

## Reasoning hierarchy

Use Astra Medium for architecture, difficult synthesis, and the hardest unresolved
work. Sol Low is the next tier for routine planning, prose, and judgment; escalate
to Astra Medium when that work remains unresolved or needs the highest reasoning
tier. Luna High handles research, exploration, and routine verification; Luna Max
handles debugging, performance investigation, implementation, and deeper review.
Reserve Terra High for Arena design comparisons.
These choices do not change the active parent's model or require an extra advisor
when the parent can complete the work directly.

## Named-agent dispatch

Prefer the matching registered custom agent for every Luna route below, including
Pstack roles, panels, and swarms:

| Route | Preferred custom agent | Requested service tier |
| --- | --- | --- |
| Luna High | `luna-high-fast` | Fast |
| Luna Max | `luna-max-fast` | Fast |

Use the named agent when the current spawn tool exposes that name and its declared
model and effort match the route. Select it through `agent_type` or the tool's
equivalent named-agent selector, with fresh context and a bounded assignment.

These custom agents are installed separately from Jstack and request Fast processing.
A configuration file alone does not establish availability: inspect the current
tool interface. Existing conversations may need a fresh task or fork to expose a
new agent; create those only when the user requests them.

If the named agent is unavailable, dispatch the route's explicit model and effort
through supported overrides. Report the fallback once and treat Fast as unverified
unless the runtime exposes the active tier. A successful named-agent invocation
proves selection and execution, not the service tier actually delivered.

For an explicit effort adjustment, use a matching named agent or supported direct
overrides. Preserve the requested effort when falling back; an available High
agent cannot substitute for an unavailable Max agent.

## Roles

| Work | Model | Effort | Default fan-out |
| --- | --- | --- | ---: |
| Planning and orchestration | `gpt-6-sol` | `low` | 0 |
| Feature implementation | `gpt-6-luna` | `max` | 1 |
| Refactoring and mechanical edits | `gpt-6-luna` | `high` | 1 |
| Focused bug fix after cause is known | `gpt-6-luna` | `max` | 1 |
| Bug investigation | `gpt-6-luna` | `max` | 1 |
| Performance investigation | `gpt-6-luna` | `max` | 1 |
| Repository exploration | `gpt-6-luna` | `high` | 1 |
| Ambiguous research or cross-check | `gpt-6-luna` | `max` | 1 |
| Test discovery and verification | `gpt-6-luna` | `high` | 1 |
| Code-quality or structural review gate | `gpt-6-luna` | `max` | 1 |
| Prose and product judgment | `gpt-6-sol` | `low` | 0 |
| Architecture and difficult synthesis | `gpt-6-astra` | `medium` | 0 |
| Hardest unresolved work | `gpt-6-astra` | `medium` | 0 |

## Pstack roles

| Pstack role | Route |
| --- | --- |
| feature | Luna Max executor |
| refactoring | Luna High executor |
| bug-fix | Luna Max investigator and executor; establish the cause before implementing |
| perf-issue | Luna Max investigator and executor; measure before selecting the change |
| hillclimb | Luna Max experiment worker; parent accepts measured wins |
| judgment and prose | Sol Low |
| hardest tasks | Astra Medium |
| how explorer | Luna High |
| how explainer | Luna Max |
| how critics | Luna High and Luna Max, two maximum |
| why investigators | Luna High, two by default and three maximum on independent evidence lanes |
| why synthesizer | Sol Low |
| reflect tooling | Luna High |
| reflect judgment and divergent | Luna Max |
| reflect synthesizer | Sol Low |
| arena implementation runners | Sol Low and Luna Max; add Luna High when N=3 |
| arena design runners | Sol Low, Terra High, and Astra Medium; three candidates by default |
| arena judge | Parent judges; Sol Low advisor if needed when the parent is neither Sol nor Astra; Astra Medium for unresolved highest-level judgment |
| swarm workers | Luna High for exploration, research, and verification; Luna Max for bounded implementation or exhaustive execution; two by default and three maximum without explicit direction |
| architect runners | Sol Low and Astra Medium |
| interrogate reviewers | Two Luna Max reviewers with distinct correctness and architecture lenses; add Sol Low for high-risk or contested changes |
| show-me-your-work evidence reviewer | Luna Max |

## Topologies

| Mode | Dispatch |
| --- | --- |
| Jesus mode feature/refactor | One Luna executor; parent reviews |
| Jesus mode bug fix | One Luna Max investigator; reuse for execution after the cause is established; parent reviews |
| How | One Luna High explorer; a second for an independent subsystem or runtime lane; Luna Max explainer only when synthesis needs it |
| Why | Two Luna High investigators by default; a third only for an independent evidence lane; parent synthesizes, consulting one Sol Low advisor if needed |
| Arena | Use the design or implementation runner routes above: three design candidates or two implementation candidates by default. Honor an explicit N; parent judges |
| Architect | One Sol Low candidate and one Astra Medium candidate; parent decides |
| Swarm | Classify each arm by work: Luna High for exploration, research, and verification; Luna Max for bounded implementation or exhaustive execution. Use two workers by default and three maximum without explicit user direction |

## Effort adjustments

- Keep Astra at `medium` and Sol at `low` for their configured routes unless the user requests a different effort. The adjustments below apply to other routes; effort labels do not rank capability across models.
- Use `medium` for cheap, reversible exploration where mistakes are easy to detect.
- Use `high` for normal investigation and review.
- Use `xhigh` when ambiguity or cross-file reasoning is the bottleneck.
- Use `max` for bounded execution that must be exhaustive or for the hardest unresolved judgment.

## Overrides

Honor an explicit user-selected model, effort, topology, or worker count. State the cost or latency implication when the override materially increases fan-out.

## Claude Code routes

On Claude Code, keep every role, Pstack role, topology, and fan-out above and
translate each tier to the `Agent` tool's `model` parameter:

| Tier | Claude Code `model` | Intended effort |
| --- | --- | --- |
| Astra (`gpt-6-astra`) | `opus` | `high` |
| Sol (`gpt-6-sol`) | `opus` | `low` |
| Luna High, lookup work | `haiku` | `medium` |
| Luna High | `sonnet` | `high` |
| Luna Max | `sonnet` | `max` |
| Terra High | `fable` | `high` |

Lookup work is cheap, reversible retrieval whose output the parent can check directly: repository exploration, test discovery and running, documentation or API fact lookup, the How explorer, and Swarm exploration arms. Keep judgment on `sonnet`, including interpreting test failures, verification verdicts, Why investigators, critics, reviewers, and any child that edits files.

- Skip [named-agent dispatch](#named-agent-dispatch) and service tiers; they are Codex-only. Dispatch with `subagent_type: "general-purpose"`, or `"Explore"` for read-only exploration, plus the mapped `model`.
- The `Agent` tool selects a model but not an effort; children run at the session effort. Treat the effort column as intent. Apply it only through a selector the runtime exposes, such as a workflow `agent()` effort option the user has opted into.
- If a mapped model is rejected, report the mismatch once and use the nearest listed model. Never fall back silently.

## Antigravity routes

On Antigravity, keep every role, Pstack role, topology, and fan-out above,
exclude Carbon and Argon completely, and split work across the two remaining
quota pools so heavy sessions do not exhaust a single pool early:

- **Forbidden models (never select or fall back to)**: `gemini-4-carbon-*`,
  `gemini-4-argon-*`, `gemini-pro-orchestrator` (Orchestrator Carbon), and
  `gemini-pro-orchestrator-argon` (Orchestrator Argon).
- **Gemini 4 pool**: `gemini-4-neon-*` (frontier planning, synthesis, and
  judgment) and `gemini-4-hydrogen-*` (fast, high-headroom lookups,
  exploration, verification, and mechanical edits).
- **Claude 5.5 partner pool**: `claude-opus-5-5-*` (rare frontier architecture
  and hardest unresolved work) and `claude-sonnet-5-5-*` (primary
  implementation, debugging, performance investigation, and deep review).

| Tier | Exact Antigravity `model` (`swarm` / `agy -p`) | Quota pool | Subagent / workflow `model` tier | Cross-pool fallback (on quota/capacity limit) |
| --- | --- | --- | --- | --- |
| Astra (`gpt-6-astra`) | `claude-opus-5-5-medium` (escalate to `claude-opus-5-5-high` only if unresolved) | Claude 5.5 | `pro` | `gemini-4-neon-high` (escalate to `gemini-4-neon-xhigh`) |
| Sol (`gpt-6-sol`) | `gemini-4-neon-medium` (`gemini-4-neon-low` for quick prose or synthesis) | Gemini 4 | `inherit` (or `pro` if parent is Hydrogen) | `claude-sonnet-5-5-high` (or `claude-opus-5-5-low`) |
| Luna Max | `claude-sonnet-5-5-high` (`claude-sonnet-5-5-medium` for bounded execution) | Claude 5.5 | `inherit` (or `pro` for complex work) | `gemini-4-neon-medium` (`gemini-4-hydrogen-xhigh` for bounded execution) |
| Luna High | `gemini-4-hydrogen-high` | Gemini 4 | `inherit` (or `flash` for light edits) | `claude-sonnet-5-5-medium` (`claude-sonnet-5-5-low` for mechanical edits) |
| Luna High, lookup work | `gemini-4-hydrogen-medium` (`gemini-4-hydrogen-low` for trivial lookups) | Gemini 4 | `flash` (`flash_lite` for trivial high-volume sweeps) | `claude-sonnet-5-5-low` |
| Terra High | `claude-sonnet-5-5-high` (or `gemini-4-hydrogen-xhigh` when another arm already uses Sonnet) | Balanced | `inherit` | Opposite pool non-duplicate allowed model |

Lookup work matches the definition in [Claude Code routes](#claude-code-routes):
cheap, reversible retrieval whose output the parent checks directly (repository
exploration, test discovery and running, documentation or API fact lookup, the
How explorer, and Swarm exploration arms). Routing lookups and routine
mechanical work to Hydrogen preserves both Neon and Claude partner quota;
routing heavy implementation and debugging to Sonnet offsets Gemini pool draw
and adds cross-family diversity.

### Quota-aware multi-agent splits

When dispatching exact-model workers (`swarm` or `agy -p`), spread parallel arms
across both pools instead of stacking every worker on one model:

- **Architect**: Runner 1 (`Sol`) on `gemini-4-neon-medium` (or `high`), Runner 2 (`Astra`) on `claude-opus-5-5-medium`.
- **Arena design**: Candidate 1 (`Sol`) on `gemini-4-neon-medium`, Candidate 2 (`Terra`) on `claude-sonnet-5-5-high`, Candidate 3 (`Astra`) on `claude-opus-5-5-medium`.
- **Arena implementation**: Candidate 1 (`Sol`) on `gemini-4-neon-medium`, Candidate 2 (`Luna Max`) on `claude-sonnet-5-5-high`, Candidate 3 (`Luna High`, when N=3) on `gemini-4-hydrogen-high`.
- **Interrogate**: Correctness adversary on `claude-sonnet-5-5-high`, architecture/edge-case adversary on `gemini-4-neon-medium`, optional 3rd adversary on the opposite pool from the author (`claude-opus-5-5-medium` or `gemini-4-neon-high`).
- **Independent review gate**: Pick the opposite pool from the code author — `claude-sonnet-5-5-high` for Gemini-authored code, or `gemini-4-neon-medium` for Claude-authored code.
- **How / Why / Reflect**: Keep lookup-heavy explorers and tooling arms on `gemini-4-hydrogen-medium`/`high`, split multi-investigator/critic pairs across `gemini-4-hydrogen-high` and `claude-sonnet-5-5-medium`/`high`, and keep synthesis on `gemini-4-neon-medium`.
- **Swarm**: Put exploration and verification arms on `gemini-4-hydrogen-medium`/`high` and split implementation arms across `claude-sonnet-5-5-medium` and `gemini-4-hydrogen-high`.

### Dispatch and session notes

- Skip [named-agent dispatch](#named-agent-dispatch) and service tiers; they are Codex-only.
- For the parent session itself, prefer `Orchestrator (Neon)` (`gemini-pro-orchestrator-neon`) with `Gemini 4 Hydrogen` or `Claude Sonnet 5.5` as the executor, or a standalone non-Carbon, non-Argon model (`gemini-4-neon-medium`, `claude-sonnet-5-5-medium`, or `gemini-4-hydrogen-high`).
- `invoke_subagent` and `run_workflow` accept only tier enums (`inherit`, `flash_lite`, `flash`, `pro`), not exact model IDs. Use the subagent-tier column there and report the tier honestly. Use `swarm` (exact `model` verified via `swarm(action="models", all=true)`) or read-only `agy --model <id> -p "<prompt>"` (verified via `agy models`) when exact model pinning or cross-pool separation is needed.
- On a quota or capacity error in a swarm, move the waiting worker to its cross-pool fallback with `swarm(action="model")` and report the switch once. If a mapped model is rejected or unavailable, report the mismatch once and use the nearest listed allowed model — never Carbon or Argon, and never fall back silently.
