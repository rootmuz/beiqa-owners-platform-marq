# Instrucciones para agentes (AGENTS.md)

## Contexto (Context)
Caso práctico BEIQA: reglas de coincidencia de inmuebles, sus pruebas y un prototipo
HTML. Las decisiones están en DECISIONS.md; el diseño completo, en el documento técnico.

## Estructura (Repository map)
- src/matching/  reglas de coincidencia (funciones puras, sin dependencias)
- tests/         pruebas con Vitest, incluidos casos difíciles
- prototype/     prototipo HTML que usa las mismas reglas de src/matching

## Comandos (Commands)
- npm install
- npm test

## Convenciones (Conventions)
- Código y nombres en inglés; documentación y comentarios en español.
- Cada regla devuelve puntos y una razón legible para el revisor.
- Pesos y umbrales viven en un solo archivo de configuración.
- Commits con Conventional Commits (feat, test, docs, ci, chore); un commit por tarea.
- Al cerrar una tarea: marcarla en PLAN.md y actualizar su sección del README.

## Cómo trabajar (Workflow)
- Una tarea pequeña a la vez; si toca más de 5 archivos, detente y pregunta.
- Trabaja en tu propia rama y solo en los archivos de tu tarea.
- Antes de terminar, corre npm test y muestra el resultado como evidencia.

## Nunca sin aprobación humana (Requires human approval)
- Cambiar pesos o umbrales de coincidencia.
- Borrar, saltar o debilitar pruebas.
- Modificar .github/ (workflows, CODEOWNERS, plantillas).
- Agregar dependencias.
- Hacer push directo a main.
- Usar datos reales o secretos.
