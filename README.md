# The Vergara Agentic Autonomy Scale (V0–V6)

*Vergara Agentic Autonomy Scale (VAAS) · v1.0 · 11 August 2026*

[Español](README.es.md) · **English**

**An operational, risk-gated scale for AI agents acting on business systems.**
Today «autonomous agent» means nothing measurable: a product that drafts a
paragraph and one that files a tax document without review are sold under the
same adjective. This scale turns autonomy into a level: one you can state, one
you can enforce in code, one your customer can check.

- **Canonical definition:** https://fernandovergara.com/escala-vergara/ · [in English](https://fernandovergara.com/en/vergara-scale/)
- **Paper (preprint):** DOI [10.5281/zenodo.21893260](https://doi.org/10.5281/zenodo.21893260) · [Zenodo record](https://zenodo.org/records/21893261) · v1.0: `10.5281/zenodo.21893261`
- **Author:** Fernando Vergara · Hubents Tech S.L. · Koble
  · ORCID [0009-0000-7355-7107](https://orcid.org/0009-0000-7355-7107)
- **Licence:** [CC BY 4.0](LICENSE.md) — use it freely, cite the source

---

## The seven levels

Each level includes the previous one. They are ordered by **the smallest
increment of authority granted**, not by how sophisticated the behaviour looks.

| | Level | What it grants over the previous one |
|---|---|---|
| **V0** | Responder | Nothing. It answers when asked; it writes only on a direct, confirmed order. |
| **V1** | Briefer | The right to **address you** unprompted: periodic briefing, alerts anchored to a fact. |
| **V2** | Proposer | The right to **prepare work**: concrete proposals that someone approves one by one. |
| **V3** | Bounded executor | The right to **execute** low-risk actions, audited and undoable within the declared window. |
| **V4** | Mission manager | The right to **chain** those executions toward a goal, with caps and blocking escalation. |
| **V5** | Orchestrator | The right to **delegate** to other agents under a coordinator, inheriting every ceiling. |
| **V6** | Federated | Not more of the same: the right to act **across organisations**, under explicit composition rules. It moves a third axis; it does not climb a rung. |

Only two transitions genuinely matter: **V2 → V3** is the only one that changes
who commits the write, and **V3 → V4** does not remove the human decision — it
moves its *location*.

**V5 and V6 are specified and reserved**: their semantics are defined but have
not been exercised in production, so nobody can claim conformance to them today.
They are specified for the same reason SAE J3016 defined level 5 years before a
car could claim it: a scale is normative, and the level that does not yet exist
is the one that says where the building is headed.

### V6: the cross-organisation case

V0–V5 share an assumption so basic it is easy to miss: there is **a single
domain of authority** — one controller sets the level, one Statement defines the
catalogue, one ceiling, one undo window, one audit log. Two organisations whose
agents coordinate are **two domains**, and that breaks three things at once:
authority is no longer set by a single Statement, undo stops being local
(reversing what your agent committed inside someone else's system requires their
cooperation) and the audit trail splits into two logs.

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
   interaction at once — no negotiation, no drain period.

V6 grants no authority the parties did not already hold separately: it grants the
right to exercise the intersection **without a human courier between the two**.

## The level is never enough on its own

The decision is not made by the level: it is made by the **level × action risk
class** matrix, with a ceiling no level ever clears.

```
if the action is in the invariant ceiling  → human   (at any level, V5 and V6 included)
if the risk is high                        → human
if the risk is low and level ≥ 3           → execute, audited and undoable
in any other case                          → proposal to the tray

action not in the catalogue                → treated as high risk
failure while executing                    → degrades to a pending proposal, never to silence
```

The three classes are assigned by four criteria: technical reversibility,
externality (whether the effect leaves the organisation), legal or monetary
effect, and visibility to third parties.

## The seven conformance properties

| | Property |
|---|---|
| **P1** | **Monotonicity** — V*n* ⊂ V*(n+1)*; no level trades oversight for authority. |
| **P2** | **Invariant ceiling** — a non-empty, public set of actions requires a human at every level. |
| **P3** | **Reversibility and audit** — every autonomous action leaves a record and an undo within a declared window. |
| **P4** | **Fail-safe defaults** — initial level V0; unknown action, maximum risk; failure degrades to a proposal. |
| **P5** | **Immediate descent** — lowering takes effect at once and never costs more than raising. |
| **P6** | **Controller legibility** — the customer sets the level, in business language; what is reserved is marked as such. |
| **P7** | **Enforcement in code** — gates and risk classes in program logic, under test. Not in the prompt. |

## Implement it in five minutes

The whole standard fits in **one executable file, zero dependencies**:
[`vaas.mjs`](vaas.mjs) (Node ≥ 18). Download it and you have the gate, the
validator, the matrix, the Statement in two formats, the badge and V6 federated
composition:

```bash
curl -O https://fernandovergara.com/escala-vergara/vaas.mjs

node vaas.mjs init                        # creates your autonomy-statement.json
node vaas.mjs validate statement.json     # schema + P1–P7 coherence
node vaas.mjs matrix   statement.json     # the level × risk matrix, action by action
node vaas.mjs render   statement.json     # the Statement as Markdown, ready to publish
node vaas.mjs selftest                    # 74 embedded checks (P7)
```

And in your code, the gate is a function:

```js
import { createGate } from './vaas.mjs';

const gate = createGate(statement);       // throws if the Statement does not validate
gate.decide('createTask', 3);             // → { outcome: 'execute', obligations: [...] }
gate.decide('sendEmail', 5);              // → { outcome: 'human', rule: 'high-risk' }
gate.onFailure('createTask');             // → pending proposal, never silence (P4)
```

The module fails closed (P4): an uncatalogued action is high risk, an invalid
level is V0, a skeleton with unfilled fields does not validate. The CLI speaks
English and Spanish (`--lang`), and `--json` makes it usable in CI. It is CC BY
4.0, like the rest of the kit: use it, adapt it, translate it.

## How to claim conformance

1. Meet **P1–P7** for the level you are going to declare.
2. Fill in the [Autonomy Statement template](declaracion-de-autonomia.plantilla.md)
   — all ten fields, none left blank — or its machine-readable version
   ([`autonomy-statement.schema.json`](autonomy-statement.schema.json)):
   `node vaas.mjs init` gives you the skeleton and `node vaas.mjs validate`
   tells you what is missing.
3. Publish it where a customer can read it without asking permission, link the
   canonical definition and cite the paper.
4. Optional: use the badge.

```markdown
[![VAAS V3](https://fernandovergara.com/escala-vergara/badges/vaas-v3.svg)](https://your-domain.com/autonomy-statement)
```

Conditions on the use of the name: [`NAME-POLICY.md`](NAME-POLICY.md). There is
no certifying body: conformance is self-declared and **falsifiable** — attempt a
high-risk action at the declared level and check whether it demands a human.

## Two real Statements

The scale did not come off a whiteboard. These are the Statements of the two
products it was built in, validated against the schema:

| | [Hubents · SofIA](examples/hubents-autonomy-statement.json) | [Koble · KobIA](examples/koble-autonomy-statement.json) |
|---|---|---|
| Domain | Event management | Agency operations / CRM |
| Levels | V0–V4 (V5–V6 reserved) | V0–V4 (V5–V6 reserved) |
| Classified actions | 29 · 13 low / 6 medium / 10 high | 21 · 11 / 5 / 5 |
| Invariant ceiling | 10 actions | 5 actions |
| Undo window | 7 days | 7 days |

The files in `examples/` are snapshots; the live version is served by each
product, generated from the same constants its gates use (P6 applied to the
document itself): [app.hubents.com/autonomy-statement.json](https://app.hubents.com/autonomy-statement.json)
· [app.koble.es/autonomy-statement.json](https://app.koble.es/autonomy-statement.json).

They differ in **every free parameter** and agree on **every fixed one**: that is
the shape two conformant systems should have. Fixed is the semantics of the
levels, the risk classes, P1–P7 and the level × risk rule; free is the threshold,
the window, the ceiling, the catalogue and the self-service cap.

## Support the standard

The scale, the kit and the module are free and will stay free (CC BY 4.0). If you
use them in production, there are three ways to give something back, in order of
value:

1. **Publish your Autonomy Statement** and link it here with a PR: every real
   Statement makes the unit more comparable.
2. **Cite the paper** (DOI [10.5281/zenodo.21893260](https://doi.org/10.5281/zenodo.21893260))
   and give the repo a ⭐.
3. **Donate** — [GitHub Sponsors](https://github.com/sponsors/NandoVer) — if the
   module saved you the work of building this yourself.

## How to cite

```bibtex
@article{vergara2026scale,
  author = {Vergara, Fernando},
  title  = {The Vergara Agentic Autonomy Scale (V0--V6): A Risk-Gated,
            Operational Standard for Agents Acting on Business Systems},
  year   = {2026},
  doi    = {10.5281/zenodo.21893260}
}
```

Also in [`CITATION.cff`](CITATION.cff) — GitHub turns it into the «Cite this
repository» button.

## The international process

**The UN does not legislate on AI**, and this scale does not pretend otherwise.
What exists is a shared assessment mechanism: resolution **A/RES/79/325**
(26 August 2025) created the *Independent International Scientific Panel on AI*
— 40 members appointed in February 2026 — and the *Global Dialogue on AI
Governance*, whose first session was held in Geneva on 6–7 July 2026. The
Panel's mandate is scientific assessment with an annual report.

That mandate has the same measurement problem this scale starts from: an
assessment of how much autonomy is being deployed cannot be built out of vendor
self-descriptions, because «autonomous» is not a quantity you can compare across
products or jurisdictions. What a process like that can consume is a unit. Three
properties matter at that altitude:

- **It interoperates without harmonising law:** the Statement is published under
  the AI Act, under a US framework or under none at all, and the ten fields
  remain comparable.
- **It separates autonomy from capability:** what a model can do and what it is
  allowed to commit without a human are different questions.
- **It is auditable in the small:** P7 puts the boundary in code and under test,
  so conformance is examined action by action.

## Prior art

The idea that autonomy comes in levels predates this work and is cited as such:
Sheridan and Verplank (1978), Endsley and Kaber (1999), Parasuraman, Sheridan and
Wickens (2000), SAE J3016, Feng, McDonald and Zhang (2025) and the Cloud Security
Alliance framework (January 2026). What this scale contributes is the
**operational** construction: the level × risk matrix with an invariant ceiling,
the seven properties and the Autonomy Statement.

## Actual state (11 August 2026)

Read from the production database, not from memory:

| Measure | Observed |
|---|---|
| Organisations | 160 · 157 at V0, 1 at V1, 1 at V2, **1 at V4** |
| Agent in production since | 17 Feb 2026 (268 conversations, 789 messages) |
| Proposals (Jun–Aug) | 266 · **161 dismissed (61 %)**, 91 pending, 14 auto-executed |
| Autonomous actions | 7 `createTask` + 7 `updateTask`, from 28 Jul to 10 Aug |
| Undo used | 0 of 14 |
| Missions in the V4 tenant | **0** |

Three readings: **P4 works** (157 of 160 sit at the default); **a level granted
is not a level exercised** (the V4 tenant has run no missions, so its real
autonomy is V3's); and **the weak point is the tray, not the executor** (61 %
dismissals and 91 pending, against zero reversals of what was executed).

With 14 actions over two weeks you can talk about mechanism, not effectiveness:
they do not distinguish «well classified» from «nobody looked».
