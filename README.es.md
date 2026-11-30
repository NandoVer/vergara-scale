# Escala Vergara de Autonomía Agéntica (V0-V6)

*Vergara Agentic Autonomy Scale (VAAS) · v1.1 · 30 de noviembre de 2026*

**Español** · [English](README.md)

**Una escala operativa y acotada por riesgo para agentes de IA que actúan sobre
sistemas de negocio.** Hoy «agente autónomo» no significa nada medible: un
producto que redacta un borrador y otro que presenta un documento fiscal sin
revisión se venden con el mismo adjetivo. Esta escala convierte la autonomía en
un nivel: enunciable, exigible en código y comprobable por el cliente.

- **Definición canónica:** https://fernandovergara.com/escala-vergara/
- **Paper (preprint):** v1.1, DOI [10.5281/zenodo.24686999](https://doi.org/10.5281/zenodo.24686999) · todas las versiones: [10.5281/zenodo.21893260](https://doi.org/10.5281/zenodo.21893260) · v1.0: `10.5281/zenodo.21893261`
- **Autor:** Fernando Vergara · Hubents Tech S.L. · Koble
  · ORCID [0009-0000-7355-7107](https://orcid.org/0009-0000-7355-7107)
- **Licencia:** [CC BY 4.0](LICENSE.md): úsala libremente, cita la fuente

---

## Novedades de 1.1

La 1.1 es compatible con la 1.0: los niveles V0 a V6, sus nombres, las tres
clases de riesgo y los diez campos originales no cambian, y una declaración
válida en 1.0 sigue siéndolo.

- **El nivel mide la iniciativa del agente.** Lo que una persona le pide en el
  chat es otro camino, con sus propias reglas: el techo no cede ante una orden
  directa y cada superficie declara hasta qué riesgo ejecuta lo que se le pide
  ([el origen de la acción](#el-origen-de-la-acción)).
- **La Declaración pasa de 10 a 10 + 1 campos.** El nuevo,
  `humanRequestedActions`, dice qué hace el agente cuando se lo piden y qué pasa
  cuando hay texto de terceros delante del modelo.
- **Contamos un fallo propio.** Durante siete semanas, el techo de Hubents en el
  chat lo imponía el prompt y no el código, mientras la declaración afirmaba
  conformidad. P2 y P7 ahora exigen que el techo y los gates valgan en todos los
  caminos.
- **Quinto criterio de riesgo.** Una acción que escribe en lo que el agente
  leerá después como instrucción (su memoria, sus reglas) no puede ser de riesgo
  bajo.
- **Autonomía ejercida, con todos los números.** La declaración publica el
  destino de cada propuesta y el nivel más alto realmente usado
  ([estado real](#estado-real-30-de-noviembre-de-2026)).
- **Dos afirmaciones rebajadas.** El riesgo viaja peor entre dominios de lo que
  decíamos (19 coincidencias de 22 acciones comunes, frente a 7 de 7 en agosto)
  y la matriz nivel × riesgo ya no es exclusiva de esta escala.
- **Huella de la declaración.** `node vaas.mjs digest` avisa cuando el catálogo
  cambia y nadie sube la versión.
- **Herramienta.** `vaas.mjs` 1.1 lee declaraciones 1.0 y 1.1 y pasa 190
  comprobaciones. Dos cambios de comportamiento: un número que no es un nivel de
  la escala se trata ahora como V0 (la 1.0 lo recortaba al máximo ofrecido), y
  la federación V6 recorta cada parte a lo que ofrece su propia declaración.

El apéndice C del paper enumera todos los cambios.

## Los siete niveles

Cada nivel incluye los anteriores. Se ordenan por **el mínimo incremento de
autoridad concedida**, no por lo sofisticado que parezca el comportamiento.

| | Nivel | Qué concede respecto al anterior |
|---|---|---|
| **V0** | Consulta | Nada. Responde cuando se le pregunta y no inicia nada; escribe solo lo que una persona le ordena, con la regla del [campo 11](#el-origen-de-la-acción). |
| **V1** | Asistente | El derecho a **dirigirse a ti** sin que se lo pidas: informe periódico, avisos anclados a un hecho. |
| **V2** | Copiloto | El derecho a **preparar trabajo**: propuestas concretas que alguien aprueba una a una. |
| **V3** | Autopiloto | El derecho a **ejecutar** lo de riesgo bajo, auditado y con deshacer durante la ventana declarada. |
| **V4** | Gestor | El derecho a **encadenar** esas ejecuciones hacia un objetivo, con topes y escalado bloqueante. |
| **V5** | Multiagente | El derecho a **delegar** en otros agentes bajo un coordinador, heredando todos los techos. |
| **V6** | Federado | No es más de lo mismo: el derecho a actuar **entre organizaciones**, bajo reglas de composición explícitas. Mueve un tercer eje, no sube un escalón. |

Solo dos transiciones importan de verdad: **V2 → V3** es la única que cambia
quién comete la escritura, y **V3 → V4** no elimina la decisión humana sino su
*punto*.

**V5 y V6 están especificados y reservados**: su semántica está definida pero no
se ha ejercitado en producción, así que hoy nadie puede declararse conforme a
ellos. Se especifican por la misma razón por la que SAE J3016 definió el nivel 5
años antes de que existiera un coche que pudiera reclamarlo: una escala es
normativa, y el nivel que todavía no existe es el que dice hacia dónde se
construye.

**V4 está implementado y sin ejercer.** Sus gates existen y tienen test, y se
puede conceder en los dos productos de referencia desde agosto de 2026, pero a
30 de noviembre ninguno había corrido una sola misión. No está reservado, y nada
de lo publicado hasta hoy es evidencia sobre la delegación por objetivos.

### V6: el caso entre organizaciones

V0-V5 comparten un supuesto tan básico que es fácil no verlo: hay **un solo
dominio de autoridad**. Un titular fija el nivel, una Declaración define el
catálogo, y hay un techo, una ventana de deshacer y un registro de auditoría.
Dos organizaciones cuyos agentes se coordinan son **dos dominios**, y eso rompe
tres cosas a la vez: la autoridad ya no la fija una sola Declaración, el
deshacer deja de ser local (revertir lo que tu agente comprometió en el sistema
del otro exige su cooperación) y la auditoría se parte en dos registros.

Por eso no cabe en V5: V5 delega en subagentes que **heredan** su techo; V6
negocia con un agente cuyo techo **no controla**.

Y es posible justamente porque la Declaración existe: en los criterios de riesgo,
toda comunicación que sale de la organización es de riesgo alto **porque el otro
lado es opaco**. Entre dos agentes que publican su Declaración legible por
máquina, esa opacidad desaparece. Ahí la Declaración deja de ser un documento y
pasa a ser un **protocolo**: sin ella, V6 no está disponible.

**Reglas de composición** (resolución conservadora):

1. **La autoridad efectiva es la intersección.** Solo se ejecuta sin humano lo que
   ambas Declaraciones clasifican como riesgo bajo y ambas partes están en nivel ≥ 3.
2. **El techo efectivo es la unión.** Si una acción está en el techo invariante de
   cualquiera de las dos partes, exige humano, la proponga quien la proponga.
3. **La ventana de deshacer efectiva es la más corta de las dos**, y lo reversible
   en un solo lado se trata como irreversible.
4. **La auditoría es bilateral.** Cada parte registra lo que comprometió su agente,
   con un identificador de correlación compartido para poder cruzar los registros.
5. **El descenso es unilateral e inmediato.** Que cualquiera baje de nivel corta la
   interacción al momento, sin negociación ni periodo de drenaje.

V6 no concede ninguna autoridad que las partes no tuvieran por separado: concede
el derecho a ejercer la intersección **sin un humano de correo entre las dos**.
Desde la 1.1, el nivel de cada parte se recorta a lo que ofrece su propia
Declaración, y una acción que el agente nunca puede iniciar no se federa.

## El nivel nunca basta por sí solo

La decisión no la toma el nivel: la toma la matriz **nivel × clase de riesgo de
la acción**, con un techo que ningún nivel supera. Desde la 1.1 también cuenta
el **origen** de la acción:

```
en todos los caminos, la empiece quien la empiece:
  acción en el techo invariante         → humano   (en cualquier nivel, V5 y V6 incluidos)
  riesgo alto, o fuera del catálogo     → humano

la pidió una persona (origen: requested), así que el nivel no decide:
  contenido de terceros en el contexto  → humano   (el cerrojo)
  riesgo que la superficie ejecuta      → ejecuta, auditada como orden y no como autonomía
  en otro caso                          → una persona confirma esa acción concreta

la inició el agente (origen: proactive), así que decide el nivel:
  acción marcada requested-only         → humano   (el agente nunca la inicia)
  riesgo bajo y nivel ≥ 3               → ejecuta, auditada y con deshacer
  nivel ≥ 2                             → propuesta a la bandeja
  en otro caso                          → humano

fallo al ejecutar                       → degrada a propuesta pendiente, nunca a silencio
```

Las tres clases se asignan por cinco criterios: reversibilidad técnica,
externalidad (si el efecto sale de la organización), efecto legal o monetario,
visibilidad ante terceros y, nuevo en la 1.1, persistencia como instrucción (si
la acción escribe en algo que el agente leerá después como instrucción, como su
memoria o sus reglas). Manda el peor criterio. Una acción cuya clase depende de
sus argumentos se clasifica por su peor caso.

### El origen de la acción

El nivel mide la **iniciativa** del agente: lo que hace sin que nadie se lo
pida. Cuando una persona identificada le pide algo en una superficie declarada,
y su rol ya le permite esa acción, es esa persona actuando con palabras en vez
de con botones. Eso no es autonomía, el nivel no lo frena y no cuenta como
autonomía ejercida. La 1.0 dejó este camino en una cláusula y una fila de la
tabla de decisión, y la producción demostró que era la parte menos especificada
y la de más consecuencias. En Koble, el único producto que cuenta los dos
caminos en el mismo sitio, las órdenes directas suman más del triple de
escrituras que el camino autónomo.

Cuatro restricciones lo atan:

1. **El techo no cede ante una orden.** Una acción del techo, una de riesgo alto
   o una no catalogada necesita que una persona confirme esa acción concreta, la
   pida quien la pida. Pedir no es confirmar: los argumentos los elige el modelo,
   y la persona tiene que verlos.
2. **Cada superficie declara hasta dónde llega una orden**: nada, riesgo bajo o
   riesgo medio; nunca alto. Una superficie no declarada no ejecuta nada.
3. **El contenido ajeno echa el cerrojo.** Mientras haya delante del modelo texto
   escrito por terceros (un correo, el chat de un lead, un adjunto, una página
   web), una escritura pedida ya no es con seguridad lo que pidió la persona, así
   que toda escritura pedida pide confirmación. Lo decide el código con lo que ha
   entrado en el contexto, nunca el modelo. Es la respuesta de la escala a la
   inyección de prompts.
4. **Una ejecución pedida se audita como pedida**: registra quién la pidió y
   queda fuera de la cuenta de acciones autónomas (P3).

El cerrojo sigue una regla general, el **trinquete**: un sistema puede bajar su
propia autoridad efectiva en cualquier momento y ante cualquier señal; solo un
acto explícito del titular la sube.

## Las siete propiedades de conformidad

| | Propiedad |
|---|---|
| **P1** | **Monotonía**: V*n* ⊂ V*(n+1)*; ningún nivel cambia supervisión por autoridad. |
| **P2** | **Techo invariante**: un conjunto no vacío y público de acciones exige humano en todos los niveles y en todos los caminos, órdenes directas incluidas. |
| **P3** | **Reversibilidad y auditoría**: toda acción autónoma deja registro, con su origen, y deshacer en una ventana declarada. |
| **P4** | **Por defecto a prueba de fallos**: nivel inicial V0; acción desconocida, riesgo máximo; fallo degrada a propuesta. |
| **P5** | **Descenso inmediato**: bajar surte efecto al momento y nunca cuesta más que subir. El sistema puede bajar su propia autoridad, nunca subirla. |
| **P6** | **Legibilidad para el titular**: el nivel lo fija el cliente, en lenguaje de negocio; lo reservado se marca; la Declaración cambia de versión cada vez que cambia un campo normativo. |
| **P7** | **Cumplimiento en código**: gates y clases de riesgo en la lógica del programa, con test, en todos los caminos que llegan a una escritura. No en el prompt. |

## Implémentalo en cinco minutos

Todo el estándar cabe en **un fichero ejecutable, sin dependencias**:
[`vaas.mjs`](vaas.mjs) (Node ≥ 18). Descárgalo y ya tienes el gate, el
validador, la matriz, la Declaración en dos formatos, la huella, el badge y la
composición federada de V6:

```bash
curl -O https://fernandovergara.com/escala-vergara/vaas.mjs

node vaas.mjs init                        # crea tu autonomy-statement.json (VAAS-1.1)
node vaas.mjs validate statement.json     # schema + coherencia P1-P7; lee 1.0 y 1.1
node vaas.mjs matrix   statement.json     # la matriz nivel × riesgo, más el camino pedido por superficie
node vaas.mjs digest   statement.json     # huella de los campos normativos (P6)
node vaas.mjs render   statement.json     # la Declaración en Markdown, lista para publicar
node vaas.mjs selftest                    # 190 comprobaciones embebidas (P7)
```

Y en tu código, el gate es una función:

```js
import { createGate } from './vaas.mjs';

const gate = createGate(statement);       // lanza si la Declaración no valida
gate.decide('createTask', 3);             // → { outcome: 'execute', obligations: [...] }
gate.decide('sendEmail', 5);              // → { outcome: 'human', rule: 'high-risk' }
gate.onFailure('createTask');             // → propuesta pendiente, nunca silencio (P4)

// 1.1: lo que pide una persona, en una superficie declarada en el campo 11.
// El nivel no decide; decide la superficie, y el techo manda igual.
gate.decide('createTask', 0, { origin: 'requested', surface: 'chat del panel' });
                                          // → { outcome: 'execute', rule: 'requested-executes' }
gate.decide('createTask', 0, { origin: 'requested', surface: 'chat del panel', untrustedContext: true });
                                          // → { outcome: 'human', rule: 'untrusted-context-lock' }
```

El módulo falla cerrado (P4): acción no catalogada = riesgo alto, nivel
inválido = V0 (también un número que no es un nivel de la escala, como 99),
superficie no declarada = no ejecuta nada, esqueleto con campos sin rellenar =
no valida. El CLI habla español e inglés (`--lang`), y `--json` lo hace usable
en CI. Es CC BY 4.0, como todo el kit: úsalo, adáptalo, tradúcelo.

**La huella** es un sha256 de todos los campos normativos: todo salvo la
versión, la fecha y los datos vivos. Fíjala en un test junto a
`statementVersion`; cuando el catálogo cambie y nadie suba la versión, el test
falla. Los dos productos de referencia la fijan.

## Cómo declarar conformidad

1. Cumple **P1-P7** para el nivel que vas a declarar.
2. Rellena la [plantilla de Declaración de Autonomía](declaracion-de-autonomia.plantilla.md)
   (los 10 + 1 campos, ninguno en blanco) o su versión legible por máquina
   ([`autonomy-statement.schema.json`](autonomy-statement.schema.json)):
   `node vaas.mjs init` te da el esqueleto y `node vaas.mjs validate` te dice
   qué falta.
3. Publícala donde un cliente pueda leerla sin pedir permiso, enlaza la
   definición canónica y cita el paper. Da el nivel máximo ejercido junto al
   máximo ofrecido.
4. Opcional: usa el badge.

```markdown
[![VAAS V3](https://fernandovergara.com/escala-vergara/badges/vaas-v3.svg)](https://tu-dominio.com/autonomy-statement)
```

Condiciones de uso del nombre: [`NAME-POLICY.md`](NAME-POLICY.md). No existe
organismo certificador: la conformidad se autodeclara y es **falsable**. Intenta
una acción de riesgo alto en el nivel declarado, o pídela directamente en el
chat, y comprueba si exige un humano.

## Dos declaraciones reales

La escala no sale de una pizarra. Estas son las de los dos productos donde se
construyó, las dos ya en VAAS-1.1 y validadas contra el schema y con `vaas.mjs`
(la de Hubents con un aviso: V4 está concedido a una organización y el nivel
máximo ejercido es V3):

| | [Hubents · SofIA](examples/hubents-autonomy-statement.json) | [Koble · KobIA](examples/koble-autonomy-statement.json) |
|---|---|---|
| Dominio | Gestión de eventos | Operación de agencia / CRM |
| Declaración | versión 1.1, 30 nov 2026 | versión 1.2, 30 nov 2026 |
| Niveles | V0-V4 (V5-V6 reservados); autoservicio hasta V4 | V0-V4 (V5-V6 reservados); autoservicio hasta V3, V4 lo concede el proveedor |
| Acciones clasificadas | 49 · 16 bajo / 20 medio / 13 alto | 50 · 26 / 15 / 9 |
| De ellas, el agente nunca las inicia | 32 | 14 |
| Techo invariante | 13 acciones (3 por candado de negocio, 10 por su clase de riesgo) | 9 acciones, todas por candado de negocio |
| Ventana de deshacer | 7 días | 7 días |
| Camino pedido | chat de la app hasta riesgo medio; WhatsApp del equipo hasta medio | chat del panel hasta riesgo medio; WhatsApp del equipo hasta bajo |
| Contenido de terceros | tarjeta de confirmación con los datos reales, o código de un solo uso por WhatsApp | la escritura va a la bandeja de propuestas, para un administrador |
| Nivel máximo ejercido | V3 | V3 |

Los ficheros de `examples/` son instantáneas; la versión al día la sirve cada
producto, generada desde las mismas constantes que usan sus gates (P6 aplicado
al propio documento): [app.hubents.com/.well-known/autonomy-statement.json](https://app.hubents.com/.well-known/autonomy-statement.json)
· [app.koble.es/.well-known/autonomy-statement.json](https://app.koble.es/.well-known/autonomy-statement.json).
`node vaas.mjs digest` te dice si una instantánea sigue coincidiendo con la viva.

Difieren en **todos los parámetros libres** y coinciden en **todos los fijos**:
esa es la forma que deben tener dos sistemas conformes. Lo fijo es la semántica
de los niveles (se ejecuta desde V3, siempre), las clases de riesgo y sus cinco
criterios, P1-P7, la regla nivel × riesgo y un techo que vale en todos los
caminos; lo libre es qué niveles se ofrecen y hasta cuál se sirve solo el
cliente, la ventana de deshacer, el techo, el catálogo y hasta dónde llega una
orden directa en cada superficie (como mucho, riesgo medio).

## Apoya el estándar

La escala, el kit y el módulo son gratis y lo seguirán siendo (CC BY 4.0).
Si los usas en producción, hay tres formas de devolver algo, por orden de
valor:

1. **Publica tu Declaración de Autonomía** y enlázala aquí con un PR: cada
   declaración real hace la unidad más comparable.
2. **Cita el paper** (DOI [10.5281/zenodo.24686999](https://doi.org/10.5281/zenodo.24686999))
   y pon una ⭐ al repo.
3. **Dona** a través de [GitHub Sponsors](https://github.com/sponsors/NandoVer)
   si el módulo te ha ahorrado el trabajo de construir esto tú.

## Cómo citar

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

También en [`CITATION.cff`](CITATION.cff), que GitHub convierte en el botón
«Cite this repository», y en [`CITATION.bib`](CITATION.bib).

## El proceso internacional

**La ONU no legisla sobre IA**, y esta escala no pretende lo contrario. Lo que
existe es un mecanismo de evaluación compartida: la resolución **A/RES/79/325**
(26 de agosto de 2025) creó el *Independent International Scientific Panel on AI*
(40 miembros, nombrados en febrero de 2026) y el *Global Dialogue on AI
Governance*, cuya primera sesión se celebró en Ginebra el 6 y 7 de julio de 2026.
El mandato del Panel es evaluación científica con informe anual.

Ese mandato tiene el mismo problema de medición del que parte esta escala: una
evaluación de cuánta autonomía se está desplegando no se puede montar con
autodescripciones de proveedores, porque «autónomo» no es una cantidad comparable
entre productos ni jurisdicciones. Lo que un proceso así sí puede consumir es una
unidad. Tres propiedades cuentan a esa altura:

- **Interopera sin armonizar leyes:** la Declaración se publica bajo el AI Act,
  bajo un marco estadounidense o bajo ninguno, y los 10 + 1 campos siguen siendo
  comparables.
- **Separa autonomía de capacidad:** qué puede hacer un modelo y qué se le permite
  comprometer sin humano son preguntas distintas.
- **Es auditable en lo pequeño:** P7 pone el límite en código y bajo test, así que
  la conformidad se examina acción por acción.

## Antecedentes

La idea de que la autonomía admite niveles es anterior a este trabajo y se cita
como tal: Sheridan y Verplank (1978), Endsley y Kaber (1999), Parasuraman,
Sheridan y Wickens (2000), SAE J3016, Feng, McDonald y Zhang (2025) y el marco
de la Cloud Security Alliance (enero de 2026). Su versión 2.0 (marzo de 2026)
añade una matriz de capacidad y controles parecida a la nuestra, así que la idea
de la matriz ya no se reclama como propia. Lo que aporta esta escala es la
construcción **operativa**: una matriz nivel × riesgo que se evalúa acción a
acción en tiempo de ejecución, con un techo invariante que nada dispensa, en
todos los caminos; las siete propiedades; y la Declaración de Autonomía. El
paper repasa lo publicado desde la 1.0.

## Estado real (30 de noviembre de 2026)

Leído de las dos declaraciones vivas ese día, no de la memoria:

| Medida | Hubents (SofIA) | Koble (KobIA) |
|---|---|---|
| Organizaciones activas por nivel | 293 · 238 en V0, 1 en V1, **53 en V2**, ninguna en V3, 1 en V4 | 4 · 1 en V0, 2 en V2, 1 en V3 |
| Acciones comprometidas sin humano | 128 desde el 28 jul: 83 actualizaciones y 45 altas de tareas | 72 desde el 6 ago: 52 seguimientos, 10 actualizaciones de contacto, 5 altas de tareas, 3 etiquetas, 2 actualizaciones de tareas |
| De ellas, deshechas | 1 | 0 |
| Misiones en V4 | **0** | **0** |
| Órdenes directas registradas | no se publican (van al registro de la conversación) | **264** |
| Propuestas que esperaban a una persona | 613 · **417 caducadas sin abrir**, 168 descartadas (1 con motivo), 12 pendientes, 10 retiradas porque ya estaban hechas, 6 aprobadas (4 fallaron al ejecutar) | 9 · 5 aprobadas, 4 pendientes |

Cuatro lecturas. **El ejecutor aguanta**: 200 acciones sin humano entre los dos
productos en cuatro meses, y una deshecha. Sigue siendo una afirmación sobre el
mecanismo, porque la evidencia son dos tenants (uno de ellos, el nuestro) y dos
o tres tipos de acción concentran casi todo el volumen. **Un nivel concedido no es un
nivel ejercido**: ofrecer V2 preseleccionado en el alta llevó a Hubents de 1
organización en V2 a 53, nadie pasó a V3 y el tenant en V4 no ha corrido
ninguna misión, así que el nivel máximo ejercido es V3 en los dos productos.
**El punto débil es la bandeja, y está peor de lo que parecía**: dos tercios de
lo que el agente preparó para una persona no se abrieron nunca, y se aprobó una
propuesta de cada cien. La gente no aprueba sin leer; no lee. **El camino que la
1.0 dejó sin especificar es el más grande**: en Koble, 264 órdenes directas
frente a 72 acciones autónomas.

Lo que todavía no se ve: V4 en uso, los descensos de nivel (Koble no deja
rastro de los cambios del proveedor) y el volumen de órdenes directas en
Hubents.
