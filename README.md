# BEIQA · Plataforma de owners

Caso práctico para el puesto de Full Stack con IA.

## Contenido del repo (Repository map)

| Ruta | Qué es |
|---|---|
| `docs/` | Documento técnico en PDF y Markdown (A–F, Uso de IA, anexos) |
| `src/matching/` | Reglas de coincidencia; pesos y umbrales en `config.js` |
| `tests/` | Pruebas con Vitest, incluidos casos difíciles |
| `prototype/` | Prototipo HTML sin backend que usa las mismas reglas |
| `.github/` | CI, plantilla de PR y CODEOWNERS |
| `AGENTS.md`, `CLAUDE.md` | Instrucciones para agentes de IA |
| `DECISIONS.md` · `PLAN.md` | Registro de decisiones y plan de trabajo |

## Cómo correr las pruebas (Running tests)

```bash
npm install
npm test
```

Casos difíciles cubiertos en `tests/matching.test.js`:
- Otra unidad del mismo edificio: "Piso 3" vs "Piso 5" → `distinct`.
- Misma ubicación y solo uno tiene identificador de unidad → `review` aunque el score sea menor a 60.
- Limitación conocida: la misma dirección escrita distinto ("Av. Reforma 222" vs "Avenida Paseo de la Reforma 222") no suma puntos por dirección; con el mismo RFC queda en `review`, sin owner queda como `new`.
- El CI corre estas pruebas en cada PR hacia main (`.github/workflows/ci.yml`), con Node 22.

## Cómo ver el prototipo (Prototype)

En línea (GitHub Pages): https://rootmuz.github.io/beiqa-owners-platform-marq/prototype/

En local, desde la raíz del repo (los ES modules no cargan si se abre el archivo con `file://`):

```bash
python3 -m http.server   # macOS/Linux
python -m http.server    # Windows
```

Y abre http://localhost:8000/prototype/

Flujo (inicio → owner → asesor):
- **Inicio:** inicio de sesión simulado con "Entrar como owner" o "Entrar como asesor BEIQA" (en producción: Clerk con organizaciones, D-004). Cada rol ve solo su vista y ambas tienen "Cerrar sesión". La cola de revisión sigue en memoria al cambiar de rol.
- **Owner · Plataforma de owners:** alta de inmueble con los campos de las reglas, más dos campos obligatorios: "Tu relación con este inmueble" (propietario directo, administradora o FIBRA, broker con mandato) y "Documento que lo acredita" (solo texto; el ejemplo cambia según la relación). Si falta alguno, se marca el error junto al campo y no se registra. Después de registrar, en el mismo flujo aparece "¿Es este tu inmueble?" con las coincidencias `probable_duplicate` o `review`, sin datos del otro owner (tipo, calle y colonia, superficie), y los botones "Sí, es este" / "No, es otro". Si no hay coincidencias, confirma el alta. El owner nunca ve términos internos (decisión ni score).
- **Asesor · App interna · Revisor:** cola con cada caso enviado: score, decisión, tabla de razones (señal, puntos, texto) por coincidencia, respuesta del owner, relación y documento del nuevo registro y relación de quien registró el existente (por ejemplo, "Nuevo: Broker con mandato · Existente: Administradora o FIBRA"). La relación no suma puntos; informa la decisión de autoridad (D-002, D-007). "Vincular al inmueble existente" / "Es distinto" solo cambian el estado en pantalla.

Barra de demo: en la vista owner, una franja arriba marcada "Demo · no es parte del producto" llena el formulario (incluidos relación y documento ficticio) con cuatro situaciones:

| Botón | Relación | Decisión esperada |
|---|---|---|
| Oficina ya registrada | Broker con mandato (el existente lo registró una FIBRA) | `probable_duplicate` |
| Mismo edificio, sin número de piso | Propietario directo | `review` |
| Inmueble nuevo | Administradora o FIBRA | `new` |
| Otro piso del mismo edificio | Propietario directo | `distinct` |

El prototipo importa las mismas reglas que corren las pruebas (`src/matching/index.js`); no tiene backend, build ni dependencias. Los datos de `prototype/data.js` son ficticios.

## Documento técnico (Design document)

[PDF](docs/design-document.pdf) · [Markdown](docs/design-document.md)

## Uso de IA (AI usage)

- Claude Code implementó en el repo con especificaciones y criterios de aceptación; Claude (chat) propuso opciones con sus trade-offs, redactó el documento conmigo y validó cada commit. Codex o ChatGPT cumplirían el mismo papel.
- Todo entró por PR con CI y plantilla (#1 a #4); el agente se detenía antes del commit para mi revisión.
- Las decisiones fueron mías: reglas y umbrales, casos de prueba, protección de main, separación owner/asesor y autoridad por inmueble.
- Detalle en la sección "Uso de IA" del documento técnico.
