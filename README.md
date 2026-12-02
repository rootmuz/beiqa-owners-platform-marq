# BEIQA · Plataforma de owners

Caso práctico para el puesto de Full Stack con IA.

## Contenido del repo (Repository map)

Pendiente.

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

Vistas:
- **Alta de inmueble (owner):** formulario con los campos de las reglas. Los botones "Cargar ejemplo" llenan cuatro escenarios: duplicado probable, revisión, nuevo y otro piso del mismo edificio.
- **¿Es este tu inmueble?:** si hay coincidencias `probable_duplicate` o `review`, las muestra sin datos del otro owner (tipo, calle y colonia, superficie) con "Sí, es este" / "No, es otro". Si no hay, confirma el alta como nuevo.
- **Revisor interno:** cola en memoria con cada caso enviado: score, decisión, tabla de razones (señal, puntos, texto) por coincidencia y la respuesta del owner. "Es duplicado" / "Es distinto" solo cambian el estado en pantalla.

El prototipo importa las mismas reglas que corren las pruebas (`src/matching/index.js`); no tiene backend, build ni dependencias. Los datos de `prototype/data.js` son ficticios.

## Documento técnico (Design document)

Pendiente.

## Uso de IA (AI usage)

Pendiente.
