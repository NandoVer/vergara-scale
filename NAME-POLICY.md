# Política de uso del nombre — Escala Vergara de Autonomía Agéntica

*Vergara Agentic Autonomy Scale (VAAS)*

**Versión 1.0 · 11 de agosto de 2026 · Fernando Vergara**

La escala se publica para que se use. Esta política no restringe el uso: define
qué hace falta para que una afirmación de nivel signifique algo. Sin ella,
«somos V3» sería un adjetivo más, que es exactamente lo que la escala existe
para eliminar.

---

## Puedes decir «conforme a V*n*» (VAAS-V*n*) si cumples las tres

1. **Cumples las siete propiedades P1–P7** para ese nivel: monotonía, techo
   invariante, reversibilidad y auditoría, valores por defecto a prueba de
   fallos, descenso inmediato, legibilidad para el titular y cumplimiento en
   código.
2. **Publicas una Declaración de Autonomía completa y accesible** (los diez
   campos, sin dejar ninguno en blanco), en un sitio que un cliente pueda
   consultar sin pedir permiso.
3. **Enlazas a la definición canónica** y **citas el paper** en la documentación
   donde declares el nivel.

Si no cumples alguna de las tres, puedes seguir usando el vocabulario de la
escala para describir tu producto —eso es libre— pero no afirmar conformidad.

## Lo que no puedes hacer

- **Decir «certificado»**: no existe organismo certificador. La conformidad se
  autodeclara y se comprueba contra la Declaración; quien declare falso queda
  refutado por su propio documento.
- **Dar a entender aval o respaldo del autor** por usar la escala.
- **Publicar un nivel que tu propio código no impone.** Es el defecto que la
  escala documenta como caso real: una escalera que promete lo que sus gates
  niegan viola P6 aunque P7 esté intacto.
- **Redefinir el significado de un nivel** conservando el nombre. Si cambias la
  semántica, llámalo de otra manera: los parámetros son libres (umbral, ventana
  de deshacer, techo invariante, catálogo, tope de autoservicio), la semántica
  de los niveles no.

## Lo que sí es libre, sin pedir nada

Traducir la escala, adaptarla a tu dominio, extenderla con niveles propios por
encima o por debajo, escribir tu propio catálogo de acciones, implementarla en
cualquier lenguaje, o criticarla y publicar por qué está mal. Todo bajo
**CC BY 4.0**: lo único obligatorio es la atribución.

## Badge

Quien cumpla las tres condiciones puede usar el badge de `badges/` en su README
o en su documentación, enlazado a su propia Declaración de Autonomía.

```markdown
[![VAAS V3](https://fernandovergara.com/escala-vergara/badges/vaas-v3.svg)](https://tu-dominio.com/autonomy-statement)
```

## Por qué no hay marca registrada

Sería posible y sería contraproducente. Un estándar con el nombre bloqueado no
se adopta: el coste de usarlo pasa a ser legal en vez de técnico, y quien lo
evalúa elige otro. El nombre vale por lo que exige, no por estar registrado.
Esta política es el mecanismo: lo que hace valioso decir «somos V3» es que
obliga a publicar los diez campos.
