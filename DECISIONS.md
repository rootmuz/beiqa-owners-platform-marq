# Decisiones de arquitectura (Architecture Decision Records)

El detalle de cada decisión está en el documento técnico.

## Supuestos (Assumptions)
Donde el caso no da información, parto de estos supuestos, por confirmar con BEIQA:
- S-01. La app interna y el portal están en Next.js + TypeScript con PostgreSQL.
- S-02. Los agentes de IA actuales usan Mastra (TypeScript).
- S-03. El equipo técnico es pequeño (unas 3 personas).

## Decisiones (Decisions)

| # | Tema | Decisión | Por qué | Descartado |
|---|---|---|---|---|
| D-001 | Esqueleto | App de owners aparte (Next.js), cruce como worker y una sola instancia de PostgreSQL con esquemas y roles propios | Separa a los usuarios externos sin sumar otra base; el cambio y su evento se guardan en la misma transacción | Rutas dentro de la app interna; app y base separadas |
| D-002 | Cruce con el catálogo | Inmueble canónico con fuentes enlazadas; ID generado (UUID); unidad rentable = inmueble; gana la autoridad verificada; aviso rápido y revisión humana | Deshacer es quitar un enlace; ataca duplicados, owner desconocido, frescura y datos incompletos | Fusionar registros; ID desde el domicilio; gana el dato más reciente |
| D-003 | Contrato de integración | Mismo ID para todos, eventos (outbox → webhook firmado con reintentos) y API de lectura con una vista por audiencia | Ningún cambio se pierde; la privacidad vive en el contrato, no en la pantalla | Consulta periódica; leer directo la base |
| D-004 | Autenticación | Clerk con organizaciones; la autoridad sobre inmuebles vive en nuestra base | Organizaciones listas; los permisos son de la organización, no de la persona | Better Auth; Supabase Auth |
| D-005 | Trabajo asíncrono | pg-boss (fila de tareas en PostgreSQL) y workers | Nada nuevo que operar; la tarea se guarda junto con el cambio | BullMQ con Redis; Inngest o Trigger.dev; Temporal |
| D-006 | Archivos | AWS S3 con subida por enlace firmado; zona privada y zona publicable | El servidor nunca carga el archivo; separa lo sensible de lo publicable | Cloudflare R2; Vercel Blob o UploadThing; Supabase Storage; guardar en PostgreSQL |
| D-007 | Permisos | Relación organización–inmueble (rol, autoridad, vigencia); se aplican en código y con Row-Level Security | Un chequeo olvidado no expone datos de otro actor | Solo en código; motor externo como OpenFGA |
| D-008 | Fallas de integración | Reintentos con espera creciente, ID único por evento (idempotencia) y cola de fallidos con alerta; los permisos fallan cerrados | Ninguna falla externa bloquea al owner ni pierde datos | Reintento fijo; reenvío manual |
| D-009 | Visibilidad del inmueble nuevo | El asesor lo ve desde que se guarda, con su estado; el portal solo recibe inmuebles validados | Llegar antes es la apuesta del caso; la etiqueta protege la calidad | Mostrarlo solo después de validar |
| D-010 | Reglas de coincidencia | Filtros (tipo e identificador de unidad) y puntos por ubicación, dirección, superficie, owner, unidad y precio; ≥85 probable duplicado, 60–84 revisión humana, <60 nuevo | Reglas deterministas y probables; ninguna fusión sin humano y toda fusión reversible | Fusión automática; modelo aprendido desde el inicio |
