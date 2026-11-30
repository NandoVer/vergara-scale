# The Vergara Agentic Autonomy Scale (V0-V6)

*Vergara Agentic Autonomy Scale (VAAS) · v1.1 · 30 November 2026*

[Español](README.es.md) · **English**

**An operational, risk-gated scale for AI agents acting on business systems.**
Today «autonomous agent» means nothing measurable: a product that drafts a
paragraph and one that files a tax document without review are sold under the
same adjective. This scale turns autonomy into a level: one you can state, one
you can enforce in code, one your customer can check.

- **Canonical definition:** https://fernandovergara.com/escala-vergara/ · [in English](https://fernandovergara.com/en/vergara-scale/)
- **Paper (preprint):** v1.1, DOI [10.5281/zenodo.24686999](https://doi.org/10.5281/zenodo.24686999) · all versions: [10.5281/zenodo.21893260](https://doi.org/10.5281/zenodo.21893260) · v1.0: `10.5281/zenodo.21893261`
- **Author:** Fernando Vergara · Hubents Tech S.L. · Koble
  · ORCID [0009-0000-7355-7107](https://orcid.org/0009-0000-7355-7107)
- **Licence:** [CC BY 4.0](LICENSE.md): use it freely, cite the source

---

## What's new in 1.1

Version 1.1 is compatible with 1.0: the levels V0 to V6, their names, the three
risk classes and the ten original fields do not change, and a Statement that
was valid under 1.0 still is.

- **The level measures the agent's initiative.** What a person asks for in the
  chat is another path, with its own rules: the ceiling does not yield to a
  direct order, and each surface declares up to which risk it executes what it
  is asked ([the origin of the action](#the-origin-of-the-action)).
- **The Statement goes from 10 to 10 + 1 fields.** The new one,
  `humanRequestedActions`, says what the agent does when asked and what happens
  when third-party text is in front of the model.
- **We report a failure of our own.** For seven weeks, Hubents enforced its
  ceiling in the chat through the prompt and not in code, while its Statement
  claimed conformance. P2 and P7 now require the ceiling and the gates to hold
  on every path.
- **A fifth risk criterion.** An action that writes into what the agent will
  later read as instruction (its memory, its rules) cannot be low risk.
- **Exercised autonomy, with every number.** The Statement publishes what
  became of every proposal and the highest level actually used
  ([actual state](#actual-state-30-november-2026)).
- **Two claims weakened.** Risk class travels across domains less well than we
  said (19 of 22 shared actions agree, against 7 of 7 in August), and the
  level × risk matrix is no longer unique to this scale.
- **Statement digest.** `node vaas.mjs digest` warns you when the catalogue
  changes and nobody bumps the version.
- **Tooling.** `vaas.mjs` 1.1 reads 1.0 and 1.1 Statements and passes 190
  checks. Two behaviour changes: a number that is not a level of the scale is
  now treated as V0 (1.0 clamped it to the maximum offered), and V6 federation
  clamps each party to what its own Statement offers.

Appendix C of the paper lists every change.

## The seven levels

Each level includes the previous one. They are ordered by **the smallest
increment of authority granted**, not by how sophisticated the behaviour looks.

| | Level | What it grants over the previous one |
|---|---|---|
| **V0** | Responder | Nothing. It answers when asked and starts nothing; it writes only what a person orders, under the rule of [field 11](#the-origin-of-the-action). |
| **V1** | Briefer | The right to **address you** unprompted: periodic briefing, alerts anchored to a fact. |
| **V2** | Proposer | The right to **prepare work**: concrete proposals that someone approves one by one. |
| **V3** | Bounded executor | The right to **execute** low-risk actions, audited and undoable within the declared window. |
| **V4** | Mission manager | The right to **chain** those executions toward a goal, with caps and blocking escalation. |
| **V5** | Orchestrator | The right to **delegate** to other agents under a coordinator, inheriting every ceiling. |
| **V6** | Federated | Not more of the same: the right to act **across organisations**, under explicit composition rules. It moves a third axis; it does not climb a rung. |

Only two transitions genuinely matter: **V2 → V3** is the only one that changes
who commits the write, and **V3 → V4** does not remove the human decision: it
moves its *location*.

**V5 and V6 are specified and reserved**: their semantics are defined but have
not been exercised in production, so nobody can claim conformance to them today.
They are specified for the same reason SAE J3016 defined level 5 years before a
car could claim it: a scale is normative, and the level that does not yet exist
is the one that says where the building is headed.

**V4 is implemented and unexercised.** Its gates exist and are tested, and it
has been grantable in both reference products since August 2026, but by 30
November no mission had run in either. It is not reserved, and nothing
published so far is evidence about objective-level delegation.

### V6: the cross-organisation case

V0-V5 share an assumption so basic it is easy to miss: there is **a single
domain of authority**. One controller sets the level, one Statement defines the
catalogue, and there is one ceiling, one undo window, one audit log. Two
organisations whose agents coordinate are **two domains**, and that breaks three
things at once: authority is no longer set by a single Statement, undo stops
being local (reversing what your agent committed inside someone else's system
requires their cooperation) and the audit trail splits into two logs.

That is why it does not fit inside V5: V5 delegates to sub-agents that
**inherit** its ceiling; V6 negotiates with an agent whose ceiling it **does not
control**.

And it is possible precisely because the Statement exists: under the risk
criteria, every communication leaving the organisation is high risk **because the
other side is opaque**. Between two agents that publish a machine-readable
Statement, that opacity disappears. At that point the Statement stops being a
document and becomes a **protocol**: without it, V6 is not available.

**Composition rules** (conservative resolution):

1. **Effective authority is the intersection.** Only what both Statements
   classify as low risk executes without a human, and only if both parties are at level ≥ 3.
2. **The effective ceiling is the union.** If an action sits in either party's
   invariant ceiling, it requires a human, no matter which side proposes it.
3. **The effective undo window is the shorter of the two**, and whatever is
   reversible on only one side is treated as irreversible.
4. **Audit is bilateral.** Each party logs what its own agent committed, with a
   shared correlation identifier so the two logs can be cross-read.
5. **Descent is unilateral and immediate.** Either side dropping a level cuts the
   interaction at once, with no negotiation and no drain period.

V6 grants no authority the parties did not already hold separately: it grants the
right to exercise the intersection **without a human courier between the two**.
In 1.1, each party's level is clamped to what its own Statement offers, and an
action the agent can never initiate is not federated.

## The level is never enough on its own

The decision is not made by the level: it is made by the **level × action risk
class** matrix, with a ceiling no level ever clears. Since 1.1 it also takes the
**origin** of the action into account:

```
on every path, whoever started it:
  action in the invariant ceiling        → human   (at any level, V5 and V6 included)
  high risk, or not in the catalogue     → human

a person asked for it (origin: requested), so the level does not decide:
  third-party content in the context     → human   (the lock)
  risk within what the surface executes  → execute, audited as an order, not as autonomy
  otherwise                              → a person confirms that specific action

the agent started it (origin: proactive), so the level decides:
  action marked requested-only           → human   (the agent never initiates it)
  low risk and level ≥ 3                 → execute, audited and undoable
  level ≥ 2                              → proposal to the tray
  otherwise                              → human

failure while executing                  → degrades to a pending proposal, never to silence
```

The three classes are assigned by five criteria: technical reversibility,
externality (whether the effect leaves the organisation), legal or monetary
effect, visibility to third parties and, new in 1.1, instruction persistence
(whether the action writes into something the agent will later read as
instruction, such as its memory or its rules). The worst criterion decides. An
action whose class depends on its arguments is classified by its worst case.

### The origin of the action

The level measures the agent's **initiative**: what it does without anyone
asking. When an identified person asks for something on a declared surface, and
that person's role already permits it, it is the person acting through language.
That is not autonomy, the level does not gate it, and it does not count as
exercised autonomy. Version 1.0 left this path to one clause and one row
of the decision table, and production showed it was the least specified and most consequential part of the
scale. In Koble, the one product that counts both paths in the same place,
direct orders carry more than three times the writes of the autonomous path.

Four constraints bind it:

1. **The ceiling does not yield to an order.** A ceiling action, a high-risk
   action or an uncatalogued one needs a person to confirm that specific action,
   whoever asked for it. Asking is not confirming: the model chooses the
   arguments, and the person has to see them.
2. **Each surface declares how far an order goes**: none, low or medium, never
   high. An undeclared surface executes nothing.
3. **Third-party content locks it.** While text written by a third party (an
   email, a lead's chat, an attachment, a web page) is in the model's context, a
   requested write is no longer reliably the person's request, so every
   requested write needs confirmation. The code decides that from what entered
   the context, never the model. This is the scale's answer to prompt injection.
4. **A requested execution is audited as requested**: it records who asked and
   stays out of the count of autonomous actions (P3).

The lock follows a general rule, the **ratchet**: a system may lower its own
effective authority at any time, on any signal; only an explicit act of the
controller raises it.

## The seven conformance properties

| | Property |
|---|---|
| **P1** | **Monotonicity**: V*n* ⊂ V*(n+1)*; no level trades oversight for authority. |
| **P2** | **Invariant ceiling**: a non-empty, public set of actions requires a human at every level and on every path, direct orders included. |
| **P3** | **Reversibility and audit**: every autonomous action leaves a record, with its origin, and an undo within a declared window. |
| **P4** | **Fail-safe defaults**: initial level V0; unknown action, maximum risk; failure degrades to a proposal. |
| **P5** | **Immediate descent**: lowering takes effect at once and never costs more than raising. The system may lower its own authority, never raise it. |
| **P6** | **Controller legibility**: the customer sets the level, in business language; what is reserved is marked as such; the Statement is re-versioned whenever its normative fields change. |
| **P7** | **Enforcement in code**: gates and risk classes in program logic, under test, on every path that reaches a write. Not in the prompt. |

## Implement it in five minutes

The whole standard fits in **one executable file, zero dependencies**:
[`vaas.mjs`](vaas.mjs) (Node ≥ 18). Download it and you have the gate, the
validator, the matrix, the Statement in two formats, the digest, the badge and
V6 federated composition:

```bash
curl -O https://fernandovergara.com/escala-vergara/vaas.mjs

node vaas.mjs init                        # creates your autonomy-statement.json (VAAS-1.1)
node vaas.mjs validate statement.json     # schema + P1-P7 coherence; reads 1.0 and 1.1
node vaas.mjs matrix   statement.json     # the level × risk matrix, plus the requested path per surface
node vaas.mjs digest   statement.json     # fingerprint of the normative fields (P6)
node vaas.mjs render   statement.json     # the Statement as Markdown, ready to publish
node vaas.mjs selftest                    # 190 embedded checks (P7)
```

And in your code, the gate is a function:

```js
import { createGate } from './vaas.mjs';

const gate = createGate(statement);       // throws if the Statement does not validate
gate.decide('createTask', 3);             // → { outcome: 'execute', obligations: [...] }
gate.decide('sendEmail', 5);              // → { outcome: 'human', rule: 'high-risk' }
gate.onFailure('createTask');             // → pending proposal, never silence (P4)

// 1.1: what a person asks for, on a surface declared in field 11.
// The level does not decide; the surface does, and the ceiling still rules.
gate.decide('createTask', 0, { origin: 'requested', surface: 'panel chat' });
                                          // → { outcome: 'execute', rule: 'requested-executes' }
gate.decide('createTask', 0, { origin: 'requested', surface: 'panel chat', untrustedContext: true });
                                          // → { outcome: 'human', rule: 'untrusted-context-lock' }
```

The module fails closed (P4): an uncatalogued action is high risk, an invalid
level is V0 (a number that is not a level of the scale, such as 99, included),
an undeclared surface executes nothing, and a skeleton with unfilled fields does
not validate. The CLI speaks English and Spanish (`--lang`), and `--json` makes
it usable in CI. It is CC BY 4.0, like the rest of the kit: use it, adapt it,
translate it.

**The digest** is a sha256 of every normative field: everything except the
version, the date and the live data. Pin it in a test next to
`statementVersion`; when the catalogue changes and nobody bumps the version, the
test fails. Both reference products pin it.

## How to claim conformance

1. Meet **P1-P7** for the level you are going to declare.
2. Fill in the [Autonomy Statement template](declaracion-de-autonomia.plantilla.md)
   (all 10 + 1 fields, none left blank) or its machine-readable version
   ([`autonomy-statement.schema.json`](autonomy-statement.schema.json)):
   `node vaas.mjs init` gives you the skeleton and `node vaas.mjs validate`
   tells you what is missing.
3. Publish it where a customer can read it without asking permission, link the
   canonical definition and cite the paper. Quote the highest level exercised
   next to the maximum offered.
4. Optional: use the badge.

```markdown
[![VAAS V3](https://fernandovergara.com/escala-vergara/badges/vaas-v3.svg)](https://your-domain.com/autonomy-statement)
```

Conditions on the use of the name: [`NAME-POLICY.md`](NAME-POLICY.md). There is
no certifying body: conformance is self-declared and **falsifiable**. Attempt a
high-risk action at the declared level, or ask for it directly in the chat, and
check whether it demands a human.

## Two real Statements

The scale did not come off a whiteboard. These are the Statements of the two
products it was built in, both declaring VAAS-1.1 and validated against the
schema and with `vaas.mjs` (Hubents with one warning: V4 is granted to one
organisation and the highest level exercised is V3):

| | [Hubents · SofIA](examples/hubents-autonomy-statement.json) | [Koble · KobIA](examples/koble-autonomy-statement.json) |
|---|---|---|
| Domain | Event management | Agency operations / CRM |
| Statement | version 1.1, 30 Nov 2026 | version 1.2, 30 Nov 2026 |
| Levels | V0-V4 (V5-V6 reserved); self-service up to V4 | V0-V4 (V5-V6 reserved); self-service up to V3, V4 granted by the vendor |
| Classified actions | 49 · 16 low / 20 medium / 13 high | 50 · 26 / 15 / 9 |
| Of which the agent never initiates | 32 | 14 |
| Invariant ceiling | 13 actions (3 by policy, 10 by risk class) | 9 actions, all by policy |
| Undo window | 7 days | 7 days |
| Requested path | app chat up to medium; team WhatsApp up to medium | panel chat up to medium; team WhatsApp up to low |
| Third-party content | confirmation card with the real arguments, or a one-time code on WhatsApp | the write goes to the proposal tray, for an administrator |
| Highest level exercised | V3 | V3 |

The files in `examples/` are snapshots; the live version is served by each
product, generated from the same constants its gates use (P6 applied to the
document itself): [app.hubents.com/.well-known/autonomy-statement.json](https://app.hubents.com/.well-known/autonomy-statement.json)
· [app.koble.es/.well-known/autonomy-statement.json](https://app.koble.es/.well-known/autonomy-statement.json).
`node vaas.mjs digest` tells you whether a snapshot still matches the live one.

They differ in **every free parameter** and agree on **every fixed one**: that is
the shape two conformant systems should have. Fixed is the semantics of the
levels (execution from V3, always), the risk classes and their five criteria,
P1-P7, the level × risk rule and a ceiling that holds on every path; free is
which levels are offered and up to which one the customer serves itself, the
undo window, the ceiling, the catalogue, and how far a direct order goes on each
surface (up to medium).

## Support the standard

The scale, the kit and the module are free and will stay free (CC BY 4.0). If you
use them in production, there are three ways to give something back, in order of
value:

1. **Publish your Autonomy Statement** and link it here with a PR: every real
   Statement makes the unit more comparable.
2. **Cite the paper** (DOI [10.5281/zenodo.24686999](https://doi.org/10.5281/zenodo.24686999))
   and give the repo a ⭐.
3. **Donate** through [GitHub Sponsors](https://github.com/sponsors/NandoVer) if
   the module saved you the work of building this yourself.

## How to cite

```bibtex
@article{vergara2026scale,
  author  = {Vergara, Fernando},
  title   = {The Vergara Agentic Autonomy Scale (V0-V6): A Risk-Gated,
             Operational Standard for Agents Acting on Business Systems},
  year    = {2026},
  version = {1.1},
  doi     = {10.5281/zenodo.24686999},
  note    = {All versions: doi:10.5281/zenodo.21893260}
}
```

Also in [`CITATION.cff`](CITATION.cff), which GitHub turns into the «Cite this
repository» button, and in [`CITATION.bib`](CITATION.bib).

## The international process

**The UN does not legislate on AI**, and this scale does not pretend otherwise.
What exists is a shared assessment mechanism: resolution **A/RES/79/325**
(26 August 2025) created the *Independent International Scientific Panel on AI*
(40 members, appointed in February 2026) and the *Global Dialogue on AI
Governance*, whose first session was held in Geneva on 6-7 July 2026. The
Panel's mandate is scientific assessment with an annual report.

That mandate has the same measurement problem this scale starts from: an
assessment of how much autonomy is being deployed cannot be built out of vendor
self-descriptions, because «autonomous» is not a quantity you can compare across
products or jurisdictions. What a process like that can consume is a unit. Three
properties matter at that altitude:

- **It interoperates without harmonising law:** the Statement is published under
  the AI Act, under a US framework or under none at all, and the 10 + 1 fields
  remain comparable.
- **It separates autonomy from capability:** what a model can do and what it is
  allowed to commit without a human are different questions.
- **It is auditable in the small:** P7 puts the boundary in code and under test,
  so conformance is examined action by action.

## Prior art

The idea that autonomy comes in levels predates this work and is cited as such:
Sheridan and Verplank (1978), Endsley and Kaber (1999), Parasuraman, Sheridan and
Wickens (2000), SAE J3016, Feng, McDonald and Zhang (2025) and the Cloud Security
Alliance framework (January 2026). Its version 2.0 (March 2026) adds a
capability and control matrix close to ours, so the matrix idea is no longer
claimed as distinctive. What this scale contributes is the **operational**
construction: a level × risk matrix evaluated per action at run time, with an
invariant ceiling that nothing waives, on every path; the seven properties; and
the Autonomy Statement. The paper discusses the work published since 1.0.

## Actual state (30 November 2026)

Read from the two live Statements on that day, not from memory:

| Measure | Hubents (SofIA) | Koble (KobIA) |
|---|---|---|
| Active organisations by level | 293 · 238 at V0, 1 at V1, **53 at V2**, none at V3, 1 at V4 | 4 · 1 at V0, 2 at V2, 1 at V3 |
| Actions committed without a human | 128 since 28 Jul: 83 task updates, 45 task creations | 72 since 6 Aug: 52 follow-ups, 10 contact updates, 5 task creations, 3 tags, 2 task updates |
| Of those, undone | 1 | 0 |
| Missions run at V4 | **0** | **0** |
| Direct orders recorded | not published (kept in the conversation log) | **264** |
| Proposals that needed a person | 613 · **417 expired unopened**, 168 dismissed (1 with a reason), 12 pending, 10 withdrawn as already done, 6 approved (4 of them failed on execution) | 9 · 5 approved, 4 pending |

Four readings. **The executor holds**: 200 actions without a human across the
two products in four months, and one undone. It is still a claim about
mechanism, because the evidence is two tenants (one of them ours) and two or
three action types carry most of the volume. **A level granted
is not a level exercised**: offering V2 preselected at onboarding took Hubents
from 1 organisation at V2 to 53, nobody moved to V3, and the V4 tenant has run
no missions, so the highest level exercised is V3 in both products. **The weak
point is the tray, and it is worse than it looked**: two thirds of what the
agent prepared for a person was never opened, and one proposal in a hundred was
approved. People do not approve without reading; they do not read. **The path
1.0 left unspecified is the larger one**: in Koble, 264 direct orders against
72 autonomous actions.

What still cannot be seen: V4 in use, level descents (Koble leaves no record of
the vendor's changes) and the volume of direct orders in Hubents.
