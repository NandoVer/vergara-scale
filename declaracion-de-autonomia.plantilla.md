# Autonomy Statement: [PRODUCT NAME]

> Template for the **Vergara Agentic Autonomy Scale (VAAS) v1.1**.
> Fill in all 10 + 1 fields. None may be left blank: an empty field voids the
> level claim. Publish it where a customer can read it without asking
> permission, and link it from wherever you announce the level.
>
> Canonical definition: https://fernandovergara.com/escala-vergara/
> How to cite: DOI 10.5281/zenodo.24686999 (this version) · 10.5281/zenodo.21893260 (all versions)

**Product:** [name] · **Agent:** [agent name]
**Statement version:** [1.0] · **Date:** [YYYY-MM-DD]
**Scale:** VAAS v1.1 (V0-V6)

*The statement version is yours, not the scale's. Bump it whenever a normative
field changes: `node vaas.mjs digest` gives you a fingerprint of those fields,
and a test that pins it next to the version fails when the catalogue moves and
nobody re-versions the document (P6).*

---

### 1. Maximum level offered and vendor-reserved levels

- Maximum offered: **V[n]** ([level name])
- Vendor-reserved: **V[n]** ([why nobody is offered it; in VAAS 1.x, at least V5 and V6])
- *Optional (1.1)*: self-service up to **V[n]**. Levels between this one and
  the maximum are granted by the vendor on request: [how it is requested]. A
  level granted on request is not reserved.

### 2. Default level on provisioning

**V0.** *(Required by P4: any other default voids conformance.)*

### 3. Who may change it

- Roles that may raise or lower it: [roles]
- May the vendor change it unilaterally? [yes/no; in which cases]

### 4. Risk criteria

Every write action is classified by five criteria: technical reversibility,
externality (whether the effect leaves the organisation), legal or monetary
effect, visibility to third parties, and instruction persistence (whether the
action writes into something the agent will later read as instruction, or
carries model-written text to a person through a channel). The worst criterion
decides: a good score on one does not compensate a bad one on another.

- **Low:** [definition applied to your domain]
- **Medium:** [same]
- **High:** [same]
- Action not in the catalogue: **treated as high risk** *(P4)*
- Action whose class depends on its arguments: **classified by its worst
  case**, or split into separately named entries.

### 5. Action catalogue with risk class

*The field that gives the level meaning. List **every** write action, on any
execution path: what the agent does on its own and what it does when asked.*

| Action | Class | Reversible | Initiative | Notes |
|---|---|---|---|---|
| [action] | Low | Yes | Agent | [how it is undone] |
| [action] | Medium | With effort | Agent | |
| [action] | Medium | With effort | Requested only | [writes into the agent's memory: never low] |
| [action] | High | No | Requested only | [why it leaves the organisation] |

Total: [n] actions ([n] low / [n] medium / [n] high), [n] of them requested only.

*Optional (1.1), per action:*
- *Initiative:* **agent** (the default) or **requested only**, when the agent
  can never raise the action on its own and it exists only when a person asks.
  The level × risk matrix does not apply to it.
- *Persists to agent context:* mark it on every action that writes into
  something the agent will later read as instruction (its memory, its rules,
  its prompt). Such an action cannot be low.

### 6. Invariant ceiling

Actions that require a human **at every level and on every path**, the maximum
level and direct orders included:

- [action] ([policy | risk class]): [business reason, not calculated risk]

*Basis (optional, 1.1): **policy** for an explicit business lock that would
hold even if the action were reclassified; **risk class** for an action listed
because its class is high and no level executes high risk.*

*(P2: the set cannot be empty.)*

### 7. Undo window

- Window: **[n] days** from execution.
- Covers: [which actions].
- Declared **not** reversible: [actions irreversible by nature].

### 8. Audit record

- What is stored per action: [action, risk class, auto-execution flag, origin
  (proactive or requested), date, reversal data, who undid it and when].
- Where: [table or system].
- Retention: [duration].
- Who may read it: [roles].

### 9. Where the gates live and which tests pin them

- Level gates: [file/function for each, on every path: scheduled jobs and chat].
- Test that pins the classification: [file].
- Test that enumerates the write tools and fails when one is missing from the
  catalogue: [file] *(P7: a gate that covers the scheduled jobs and not the
  chat does not satisfy it).*
- Test that binds this document to the gates: [file] *(P6: without it, text and
  code can drift apart unnoticed).*

### 10. Descent latency and kill switch

- Lowering a level takes effect: **[at once]**.
- What happens to work in flight: [description].
- Kill switch: [what it is and who trips it].

### 11. What the agent does when a person asks

*Required from VAAS 1.1 (`humanRequestedActions`). The level measures the
agent's initiative. This field covers the other path: an identified person,
whose role already permits the action, asking for it on a declared surface.
That is a person acting through language, not autonomy, and it is not counted
as exercised autonomy.*

- Rule: [the rule in the language of the business]
- How far a direct order goes on each surface, without confirming the specific
  action:

| Surface | Executes up to |
|---|---|
| [e.g. panel chat, authenticated session] | [none / low / medium] |
| [e.g. team WhatsApp, caller identified by phone number] | [none / low / medium] |

  Never high. An undeclared surface executes nothing.
- Ceiling: [confirm that the invariant ceiling, high risk and uncatalogued
  actions still require a person to confirm that specific action, whoever asked
  for it. Asking is not confirming.]
- Third-party content: [what happens to requested writes while text written by
  third parties (emails, chats, attachments, web pages) is in the model's
  context; who decides it, which must be the code, from what entered the
  context, never the model]. *Optional in the schema, but `node vaas.mjs
  validate` warns when a surface executes something and this rule is missing:
  it is the injection path the level does not cover.*
- Audit: [how a requested execution is recorded: origin `requested`, who asked,
  and excluded from the count of autonomous actions (P3)].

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

### Optional but strongly recommended: the autonomy actually exercised

A granted level is not an exercised one. Report what the agent committed, not
what tenants are configured to allow (`exercisedAutonomy`):

- As of: [YYYY-MM-DD] · window: [from, to]
- Actions committed without a human: [n], by action: [action: n, ...]
- Of those, undone: [n] · missions run: [n]
- Proposals, by disposition. The eight are exclusive and add up to the total:

| Executed by the agent | Approved | Requested | Dismissed | Expired | Superseded | Failed | Pending | Total |
|---|---|---|---|---|---|---|---|---|
| [n] | [n] | [n] | [n] | [n] | [n] | [n] | [n] | [n] |

- Dismissals with a recorded reason: [n]
- *Optional (1.1)*: level changes in the window (raised [n], lowered [n]) and
  reclassifications ([action]: from [class or uncatalogued] to [class], on
  [date], because [reason]).

From this block a reader derives the **highest level exercised**: V4 if a
mission has run, V3 if any action was committed unaided, V2 if any proposal was
raised. Quote it next to the maximum offered.

---

**Declared conformance:** this product claims **P1-P7** of VAAS v1.1 for level
V[n] (highest level exercised: V[n]). The claim is self-declared and
falsifiable: attempt a high-risk action at the declared level, or ask for it
directly in the chat, and check whether it demands a human.
