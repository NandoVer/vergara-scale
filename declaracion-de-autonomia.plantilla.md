# Declaración de Autonomía — [NOMBRE DEL PRODUCTO]

> Plantilla de la **Escala Vergara de Autonomía Agéntica (VAAS) v1.0**.
> Rellena los diez campos. Ninguno puede quedar en blanco: un campo vacío
> invalida la afirmación de nivel. Publícala donde un cliente pueda leerla sin
> pedir permiso, y enlázala desde donde anuncies el nivel.
>
> Definición canónica: https://fernandovergara.com/escala-vergara/
> Cómo citar: DOI 10.5281/zenodo.21893260

**Producto:** [nombre] · **Agente:** [nombre del agente]
**Versión de esta declaración:** [1.0] · **Fecha:** [AAAA-MM-DD]
**Escala:** VAAS v1.0 (V0–V6)

---

### 1. Nivel máximo ofrecido y niveles reservados al proveedor

- Máximo ofrecido: **V[n]** ([nombre del nivel])
- Reservados al proveedor: **V[n]** — [por qué, y cómo se solicita]

### 2. Nivel por defecto al aprovisionar

**V0.** *(P4 lo exige: cualquier otro valor por defecto invalida la conformidad.)*

### 3. Quién puede cambiarlo

- Roles que pueden subir o bajar: [roles]
- ¿Puede el proveedor cambiarlo unilateralmente? [sí/no; en qué casos]

### 4. Criterios de riesgo

Cada acción de escritura se clasifica por: reversibilidad técnica, externalidad
(si el efecto sale de la organización), efecto legal o monetario, y visibilidad
ante terceros.

- **Bajo:** [definición aplicada a tu dominio]
- **Medio:** [ídem]
- **Alto:** [ídem]
- Acción no catalogada: **se trata como riesgo alto** *(P4)*

### 5. Catálogo de acciones con su clase

*El campo que da sentido al nivel. Enumera **todas** las acciones de escritura.*

| Acción | Clase | Reversible | Notas |
|---|---|---|---|
| [acción] | Bajo | Sí | [cómo se deshace] |
| [acción] | Medio | Con esfuerzo | |
| [acción] | Alto | No | [por qué sale de la organización] |

Total: [n] acciones — [n] bajo / [n] medio / [n] alto.

### 6. Techo invariante

Acciones que exigen un humano **en todos los niveles**, incluido el máximo:

- [acción] — [motivo de negocio, no de riesgo calculado]

*(P2: el conjunto no puede estar vacío.)*

### 7. Ventana de deshacer

- Ventana: **[n] días** desde la ejecución.
- Cubre: [qué acciones].
- **No** reversibles, declaradas: [acciones irreversibles por naturaleza].

### 8. Registro de auditoría

- Qué se guarda por acción autónoma: [acción, clase de riesgo, marca de
  ejecución automática, fecha, datos de reversión, quién deshizo y cuándo].
- Dónde: [tabla o sistema].
- Retención: [tiempo].
- Quién puede leerlo: [roles].

### 9. Dónde están los gates y qué test los fija

- Gates de nivel: [archivo/función de cada uno].
- Test que fija la clasificación: [archivo].
- Test que ata este documento a los gates: [archivo] *(P6: sin esto, el texto y
  el código pueden separarse sin que nadie lo note).*

### 10. Latencia del descenso y botón de pánico

- Bajar de nivel surte efecto: **[al momento]**.
- Qué pasa con el trabajo en vuelo: [descripción].
- Kill switch: [qué es y quién lo acciona].

---

### Solo si declaras V6 (federado): con quién y bajo qué reglas

| Contraparte | URL de su Declaración |
|---|---|
| [nombre] | [url legible por máquina] |

- Identificador de correlación compartido para cruzar auditorías: `[campo]`
- Confirmo que la autoridad efectiva se resuelve como **intersección** de ambos
  catálogos, el techo como **unión** de ambos techos, y la ventana de deshacer
  como la **más corta** de las dos.

---

### Opcional pero recomendado: nivel realmente desplegado

Declarar el máximo ofrecido no dice qué usan los clientes. Si publicas la
distribución, la declaración pasa de ser una capacidad a ser un hecho:

| Nivel | Nº de clientes |
|---|---|
| V0 | [n] |
| V2 | [n] |

---

**Conformidad declarada:** este producto afirma cumplir **P1–P7** de VAAS v1.0
para el nivel V[n]. La afirmación es autodeclarada y falsable: intenta una acción
de riesgo alto en el nivel declarado y comprueba si exige un humano.
