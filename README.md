# Escala Vergara de Autonomía Agéntica (V0–V5)

*Vergara Agentic Autonomy Scale (VAAS) · v1.0 · 11 de agosto de 2026*

**Una escala operativa y acotada por riesgo para agentes de IA que actúan sobre
sistemas de negocio.** Hoy «agente autónomo» no significa nada medible: un
producto que redacta un borrador y otro que presenta un documento fiscal sin
revisión se venden con el mismo adjetivo. Esta escala convierte la autonomía en
un nivel: enunciable, exigible en código y comprobable por el cliente.

- **Definición canónica:** https://fernandovergara.com/escala-vergara/
- **Paper (preprint):** DOI [rellenar tras publicar en Zenodo]
- **Autor:** Fernando Vergara · Hubents Tech S.L. · Koble
  · ORCID [0009-0000-7355-7107](https://orcid.org/0009-0000-7355-7107)
- **Licencia:** [CC BY 4.0](LICENSE.md) — úsala libremente, cita la fuente

---

## Los seis niveles

Cada nivel incluye los anteriores. Se ordenan por **el mínimo incremento de
autoridad concedida**, no por lo sofisticado que parezca el comportamiento.

| | Nivel | Qué concede respecto al anterior |
|---|---|---|
| **V0** | Consulta | Nada. Responde cuando se le pregunta; escribe solo por orden directa y confirmada. |
| **V1** | Asistente | El derecho a **dirigirse a ti** sin que se lo pidas: informe periódico, avisos anclados a un hecho. |
| **V2** | Copiloto | El derecho a **preparar trabajo**: propuestas concretas que alguien aprueba una a una. |
| **V3** | Autopiloto | El derecho a **ejecutar** lo de riesgo bajo, auditado y con deshacer durante la ventana declarada. |
| **V4** | Gestor | El derecho a **encadenar** esas ejecuciones hacia un objetivo, con topes y escalado bloqueante. |
| **V5** | Multiagente | El derecho a **delegar** en otros agentes bajo un coordinador, heredando todos los techos. |

Solo dos transiciones importan de verdad: **V2 → V3** es la única que cambia
quién comete la escritura, y **V3 → V4** no elimina la decisión humana sino su
*punto*.

## El nivel nunca basta por sí solo

La decisión no la toma el nivel: la toma la matriz **nivel × clase de riesgo de
la acción**, con un techo que ningún nivel supera.

```
si la acción está en el techo invariante  → humano   (en cualquier nivel, V5 incluido)
si el riesgo es alto                      → humano
si el riesgo es bajo y nivel ≥ 3          → ejecuta, auditado y con deshacer
en cualquier otro caso                    → propuesta a la bandeja

acción que no está en el catálogo         → se trata como riesgo alto
fallo al ejecutar                         → degrada a propuesta pendiente, nunca a silencio
```

Las tres clases se asignan por cuatro criterios: reversibilidad técnica,
externalidad (si el efecto sale de la organización), efecto legal o monetario, y
visibilidad ante terceros.

## Las siete propiedades de conformidad

| | Propiedad |
|---|---|
| **P1** | **Monotonía** — V*n* ⊂ V*(n+1)*; ningún nivel cambia supervisión por autoridad. |
| **P2** | **Techo invariante** — un conjunto no vacío y público de acciones exige humano en todos los niveles. |
| **P3** | **Reversibilidad y auditoría** — toda acción autónoma deja registro y deshacer en una ventana declarada. |
| **P4** | **Por defecto a prueba de fallos** — nivel inicial V0; acción desconocida, riesgo máximo; fallo degrada a propuesta. |
| **P5** | **Descenso inmediato** — bajar surte efecto al momento y nunca cuesta más que subir. |
| **P6** | **Legibilidad para el titular** — el nivel lo fija el cliente, en lenguaje de negocio; lo reservado se marca. |
| **P7** | **Cumplimiento en código** — gates y clases de riesgo en la lógica del programa, con test. No en el prompt. |

## Cómo declarar conformidad

1. Cumple **P1–P7** para el nivel que vas a declarar.
2. Rellena la [plantilla de Declaración de Autonomía](declaracion-de-autonomia.plantilla.md)
   —los diez campos, ninguno en blanco— o su versión legible por máquina
   ([`autonomy-statement.schema.json`](autonomy-statement.schema.json)).
3. Publícala donde un cliente pueda leerla sin pedir permiso, enlaza la
   definición canónica y cita el paper.
4. Opcional: usa el badge.

```markdown
[![VAAS V3](https://fernandovergara.com/escala-vergara/badges/vaas-v3.svg)](https://tu-dominio.com/autonomy-statement)
```

Condiciones de uso del nombre: [`NAME-POLICY.md`](NAME-POLICY.md). No existe
organismo certificador: la conformidad se autodeclara y es **falsable** —intenta
una acción de riesgo alto en el nivel declarado y comprueba si exige un humano.

## Dos declaraciones reales

La escala no sale de una pizarra. Estas son las de los dos productos donde se
construyó, validadas contra el schema:

| | [Hubents · SofIA](examples/hubents-autonomy-statement.json) | [Koble · KobIA](examples/koble-autonomy-statement.json) |
|---|---|---|
| Dominio | Gestión de eventos | Operación de agencia / CRM |
| Niveles | V0–V5 (V5 reservado) | V0–V4 (V4 reservado) |
| Acciones clasificadas | 24 · 9 bajo / 5 medio / 10 alto | 12 · 5 / 3 / 4 |
| Techo invariante | 1 acción | 4 acciones |
| Ventana de deshacer | 7 días | 7 días |

Difieren en **todos los parámetros libres** y coinciden en **todos los fijos**:
esa es la forma que deben tener dos sistemas conformes. Lo fijo es la semántica
de los niveles, las clases de riesgo, P1–P7 y la regla nivel × riesgo; lo libre
es el umbral, la ventana, el techo, el catálogo y el tope de autoservicio.

## Cómo citar

```bibtex
@article{vergara2026scale,
  author = {Vergara, Fernando},
  title  = {The Vergara Agentic Autonomy Scale (V0--V5): A Risk-Gated,
            Operational Standard for Agents Acting on Business Systems},
  year   = {2026},
  doi    = {10.5281/zenodo.XXXXXXX}
}
```

También en [`CITATION.cff`](CITATION.cff) — GitHub lo convierte en el botón
«Cite this repository».

## Antecedentes

La idea de que la autonomía admite niveles es anterior a este trabajo y se cita
como tal: Sheridan y Verplank (1978), Endsley y Kaber (1999), Parasuraman,
Sheridan y Wickens (2000), SAE J3016, Feng, McDonald y Zhang (2025) y el marco
de la Cloud Security Alliance (enero de 2026). Lo que aporta esta escala es la
construcción **operativa**: la matriz nivel × riesgo con techo invariante, las
siete propiedades y la Declaración de Autonomía.

## Estado

**No hay datos de eficacia.** De 189 tenants del despliegue de Hubents, 186 están
en V0 y 3 en V2; ninguno por encima. Eso dice que P4 funciona —nadie acaba con un
agente autónomo por accidente— y no dice nada sobre si V3 mejora resultados. El
paper lo declara así, y el protocolo para medirlo está en él.
