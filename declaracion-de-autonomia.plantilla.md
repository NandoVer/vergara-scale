# Autonomy Statement — [PRODUCT NAME]

> Template for the **Vergara Agentic Autonomy Scale (VAAS) v1.0**.
> Fill in all ten fields. None may be left blank: an empty field voids the level
> claim. Publish it where a customer can read it without asking permission, and
> link it from wherever you announce the level.
>
> Canonical definition: https://fernandovergara.com/escala-vergara/
> How to cite: DOI 10.5281/zenodo.21893260

**Product:** [name] · **Agent:** [agent name]
**Statement version:** [1.0] · **Date:** [YYYY-MM-DD]
**Scale:** VAAS v1.0 (V0–V6)

---

### 1. Maximum level offered and vendor-reserved levels

- Maximum offered: **V[n]** ([level name])
- Vendor-reserved: **V[n]** — [why, and how it is requested]

### 2. Default level on provisioning

**V0.** *(Required by P4: any other default voids conformance.)*

### 3. Who may change it

- Roles that may raise or lower it: [roles]
- May the vendor change it unilaterally? [yes/no; in which cases]

### 4. Risk criteria

Every write action is classified by: technical reversibility, externality
(whether the effect leaves the organisation), legal or monetary effect, and
visibility to third parties.

- **Low:** [definition applied to your domain]
- **Medium:** [same]
- **High:** [same]
- Action not in the catalogue: **treated as high risk** *(P4)*

### 5. Action catalogue with risk class

*The field that gives the level meaning. List **every** write action.*

| Action | Class | Reversible | Notes |
|---|---|---|---|
| [action] | Low | Yes | [how it is undone] |
| [action] | Medium | With effort | |
| [action] | High | No | [why it leaves the organisation] |

Total: [n] actions — [n] low / [n] medium / [n] high.

### 6. Invariant ceiling

Actions that require a human **at every level**, the maximum included:

- [action] — [business reason, not calculated risk]

*(P2: the set cannot be empty.)*

### 7. Undo window

- Window: **[n] days** from execution.
- Covers: [which actions].
- Declared **not** reversible: [actions irreversible by nature].

### 8. Audit record

- What is stored per autonomous action: [action, risk class, auto-execution flag,
  date, reversal data, who undid it and when].
- Where: [table or system].
- Retention: [duration].
- Who may read it: [roles].

### 9. Where the gates live and which tests pin them

- Level gates: [file/function for each].
- Test that pins the classification: [file].
- Test that binds this document to the gates: [file] *(P6: without it, text and
  code can drift apart unnoticed).*

### 10. Descent latency and kill switch

- Lowering a level takes effect: **[at once]**.
- What happens to work in flight: [description].
- Kill switch: [what it is and who trips it].

---

### Only if you declare V6 (federated): with whom and under what rules

| Counterparty | URL of their Statement |
|---|---|
| [name] | [machine-readable url] |

- Shared correlation identifier for cross-reading audits: `[field]`
- I confirm that effective authority resolves as the **intersection** of both
  catalogues, the ceiling as the **union** of both ceilings, and the undo window
  as the **shorter** of the two.

---

### Optional but recommended: the level actually deployed

Declaring the maximum offered says nothing about what customers use. If you
publish the distribution, the Statement goes from being a capability to being a
fact:

| Level | Number of customers |
|---|---|
| V0 | [n] |
| V2 | [n] |

---

**Declared conformance:** this product claims **P1–P7** of VAAS v1.0 for level
V[n]. The claim is self-declared and falsifiable: attempt a high-risk action at
the declared level and check whether it demands a human.
