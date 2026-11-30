# Name use policy: The Vergara Agentic Autonomy Scale

*Vergara Agentic Autonomy Scale (VAAS)*

**Version 1.1 · 30 November 2026 · Fernando Vergara**

The scale is published to be used. This policy does not restrict use: it defines
what it takes for a level claim to mean something. Without it, «we are V3» would
be one more adjective, exactly what the scale exists to eliminate.

---

## You may say «V*n*-conformant» (VAAS-V*n*) if all three hold

1. **You meet the seven properties P1-P7** for that level: monotonicity,
   invariant ceiling, reversibility and audit, fail-safe defaults, immediate
   descent, controller legibility and enforcement in code.
2. **You publish a complete, accessible Autonomy Statement** (all eleven fields,
   none left blank), somewhere a customer can consult without asking permission.
3. **You link the canonical definition** and **cite the paper** in the
   documentation where you declare the level.

If any of the three is missing, you may still use the scale's vocabulary to
describe your product (that is free), but not claim conformance.

## What you may not do

- **Say «certified»**: there is no certifying body. Conformance is self-declared
  and checked against the Statement; whoever declares falsely is refuted by their
  own document.
- **Imply endorsement or backing from the author** because you use the scale.
- **Publish a level your own code does not enforce.** This is the defect the
  scale documents as a real case: a ladder that promises what its gates deny
  violates P6 even with P7 intact.
- **Redefine what a level means while keeping its name.** If you change the
  semantics, call it something else: the parameters are free (threshold, undo
  window, invariant ceiling, catalogue, self-service cap), the semantics of the
  levels are not.

## What is free, with nothing to ask for

Translating the scale, adapting it to your domain, extending it with your own
levels above or below, writing your own action catalogue, implementing it in any
language, or criticising it and publishing why it is wrong. All under
**CC BY 4.0**: attribution is the only requirement.

## Badge

Anyone meeting the three conditions may use the badge in `badges/` in their README
or their documentation, linked to their own Autonomy Statement.

```markdown
[![VAAS V3](https://fernandovergara.com/escala-vergara/badges/vaas-v3.svg)](https://your-domain.com/autonomy-statement)
```

## Why there is no trademark

It would be possible and it would be counterproductive. A standard with a locked
name does not get adopted: the cost of using it becomes legal rather than
technical, and whoever is evaluating it picks another one. The name is worth what
it demands, not what it is registered as. This policy is the mechanism: what makes
saying «we are V3» valuable is that it forces you to publish the eleven fields.
