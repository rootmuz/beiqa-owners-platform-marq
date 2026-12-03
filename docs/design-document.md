# **Plataforma de Owners: documento técnico**

Caso práctico BEIQA · Marcel Márquez

**Repositorio:** [github.com/rootmuz/beiqa-owners-platform-marq](https://github.com/rootmuz/beiqa-owners-platform-marq) · **Prototipo:** [rootmuz.github.io/beiqa-owners-platform-marq/prototype/](https://rootmuz.github.io/beiqa-owners-platform-marq/prototype/)

## **Supuestos (Assumptions)**

Donde el caso no da información, trabajo con estos supuestos, por confirmar con BEIQA:

> * S-01. La app interna y el portal están en Next.js \+ TypeScript con PostgreSQL.  
> * S-02. Los agentes de IA actuales usan Mastra (TypeScript).  
> * S-03. El equipo técnico es pequeño (unas 3 personas).

## **A. Arquitectura y stack**

### **Componentes**

| Pieza | Qué hace | Por qué así |
| :---- | :---- | :---- |
| App de owners (Next.js) | Alta, actualización, reclamo y visitas | Separa a los usuarios externos de la app interna |
| Cruce con el catálogo (worker) | Responde: ¿ya lo tenemos? ¿quién tiene autoridad? | Procesa lo que suben los owners y \~200 mil anuncios externos |
| PostgreSQL (una instancia) | Catálogo y eventos (outbox) | Una sola base que operar; el cambio y su evento se guardan juntos |

Descartado: poner a los owners dentro de la app interna (riesgo de exponer datos internos) y usar una base separada (habría que sincronizar dos bases).  
![][image1]

### **Cruce con el catálogo**

| Decisión | Efecto |
| :---- | :---- |
| Un inmueble, muchas fuentes | Las fuentes se enlazan y nunca se borran; deshacer una fusión es quitar un enlace |
| ID generado, no el domicilio | La dirección sirve para encontrar el inmueble, no para identificarlo |
| Unidad rentable \= inmueble | Cada bodega tiene su propia autoridad, precio y disponibilidad |
| Gana la autoridad | Owner \> administradora o FIBRA \> broker \> fuente externa; las diferencias generan alertas |
| Aviso rápido \+ revisión humana | El owner ve el aviso; nada se fusiona sin un asesor |

Resultado: el cliente ve un inmueble; el asesor ve todas las fuentes.  
*“La caja punteada no es solo un detector de duplicados: es donde lo que sube el owner corrige al catálogo externo.”*

![][image2]

### 

### **Contrato de integración (integration contract)**

*“Las apps no se leen las tablas entre sí. Se comunican por un contrato con tres partes: un inmueble con el mismo ID para todos, eventos cuando algo cambia y una vista distinta para cada audiencia. La privacidad se garantiza en el contrato, no en la pantalla.”*

Cómo funciona: cada cambio guarda un evento en la misma transacción (outbox) y se envía a la app interna como webhook firmado, con reintentos. El evento solo avisa qué cambió; el detalle se consulta en una API de lectura que entrega a cada audiencia solo lo que puede ver.

| Dato | Asesor | Cliente (portal) | Owner |
| :---- | :---- | :---- | :---- |
| Datos del inmueble | Todos y sus fuentes | Solo si un asesor lo validó | Los suyos |
| Contacto del owner | Sí | Nunca | El suyo |
| Identidad del cliente | Sí | La suya | Nunca sin autorización |
| Interés (búsquedas, visitas) | Detalle | No aplica | Solo agregado |
| Diferencias: fuentes y alertas | Sí | No | No |

Ejemplo de evento: { "tipo": "inmueble.actualizado", "version": 1, "inmueble\_id": "uuid", "cambios": \["precio"\], "ocurrido\_en": "2026-11-30T18:00:00Z" }

Descartado: que la app interna consulte cada cierto tiempo (los cambios llegan tarde) y que lea directo la base (acopla las apps y la privacidad dependería de cada consumidor).

### **Stack: qué evalué, elegí y descarté**

| Pieza | Elegí | Evalué y descarté | Por qué |
| :---- | :---- | :---- | :---- |
| Frontend | Next.js \+ TypeScript | Otro framework distinto al de la app interna | Mismo stack que la app interna (S-01) |
| Backend | Route Handlers y Server Actions de Next.js, con una capa de dominio en TS que comparte el worker | FastAPI (Python): se reserva para cuando los modelos predictivos (ML) lo justifiquen | Un lenguaje y un equipo |
| Datos | PostgreSQL \+ PostGIS | Buscador aparte (OpenSearch o Typesense) u otra base | Una sola base que operar; PostGIS busca candidatos cercanos |
| Autenticación | Clerk: organizaciones, invitaciones, roles y verificación en dos pasos (MFA) | Better Auth (más que construir) y Supabase Auth (organizaciones a mano) | Organizaciones listas; la autoridad sobre inmuebles vive en nuestra base |
| Trabajo asíncrono | pg-boss: fila de tareas dentro de PostgreSQL, con reintentos y tareas programadas | BullMQ con Redis (otro servicio), Inngest o Trigger.dev (costo y proveedor) y Temporal (pesado para un equipo pequeño) | Nada nuevo que operar; la tarea se guarda junto con el cambio |
| Archivos | AWS S3, con subida directa por enlace firmado y dos zonas: privada (documentos de autoridad) y publicable (fotos ya validadas) | Cloudflare R2 (otro proveedor), Vercel Blob o UploadThing (menos control), Supabase Storage (otra pieza) y guardar en PostgreSQL (base pesada) | Estándar de la industria; el servidor nunca carga el archivo |

![][image3]

Modelo: cada usuario pertenece a una organización (FIBRA, administradora, broker o propietario) con un rol en ella. Los asesores entran con el login de la app interna, separado del de los owners.

*“El proveedor de identidad dice quién eres; nuestra base de datos dice qué puedes hacer con cada inmueble. Los permisos son de la organización, no de la persona.”*

*“El trabajo pesado nunca hace esperar al usuario: se guarda como tarea en la misma base de datos y un worker la procesa con reintentos.”*

*“Los archivos nunca pasan por nuestro servidor ni viven en la base: el navegador los sube directo con enlaces temporales y un worker los procesa.”*

Agentes dentro de los workers: un agente (LLM, modelo de lenguaje) solo entra donde hay que entender un documento, como extraer datos de un brochure en PDF o detectar un teléfono en una foto. Su resultado es un borrador que el owner confirma, nunca un dato final.

### 

### **Permisos con varios actores**

*“Los permisos se deciden por inmueble, no por pantalla. Cada organización tiene una relación con cada inmueble, con su rol, su autoridad y su vigencia, y la base de datos bloquea lo que no le toca aunque el código falle.”*

Modelo: una relación organización–inmueble con tres datos: rol (dueño, administradora o FIBRA, broker), autoridad (por verificar, verificada o vencida) y vigencia (por ejemplo, la fecha en que vence un mandato).

| Acción | Dueño verificado | Administradora o FIBRA verificada | Broker con mandato vigente | Actor por verificar |
| :---- | :---- | :---- | :---- | :---- |
| Editar su unidad | Sí | Sí | Solo sus unidades | Solo su borrador |
| Sus datos ganan en el canónico | 1.º | 2.º | 3.º | No |
| Ver interés agregado y responder visitas | Sí | Sí | Sí | No |
| Ver datos o precios de otros actores | No | No | No | No |

Dónde se aplica: en dos capas. La capa de dominio revisa cada acción y Row-Level Security (RLS) de PostgreSQL filtra las filas según la organización, así que un chequeo olvidado no expone datos de otro actor.

Descartado: aplicar permisos solo en el código (un chequeo olvidado expone datos) y un motor de autorización externo como OpenFGA (otro servicio para un equipo pequeño).

### **Qué pasa si una integración falla**

*“Una falla externa nunca bloquea al owner ni pierde datos: el aviso se reintenta, se procesa una sola vez aunque llegue dos veces y, si sigue fallando, alguien se entera.”*

| Si falla… | Qué pasa |
| :---- | :---- |
| La app interna no recibe el webhook | El evento sigue en el outbox y se reintenta con espera creciente; tras varios intentos pasa a una cola de fallidos (dead-letter queue) y se genera una alerta |
| El mismo evento llega dos veces | La app interna lo ignora porque ya procesó ese ID de evento (idempotencia) |
| El cruce con el catálogo | La alta ya está guardada; el inmueble queda pendiente de cruce, se reintenta y no se publica mientras tanto |
| Clerk (login) | Los owners no pueden entrar, pero nada se pierde; asesores y portal siguen funcionando |
| AWS S3 | La subida se reintenta desde el navegador; los datos del inmueble se guardan igual |
| El agente LLM | El owner llena los campos a mano; el agente es una ayuda, no un requisito |
| La verificación de permisos | Falla cerrada (fail closed): si hay duda, se niega el acceso |

Cómo se reintenta: espera creciente entre intentos (1, 5, 30 minutos…), un ID único por evento para que procesarlo dos veces no cause efectos dobles (idempotencia) y una cola de fallidos con alerta para lo que no se recupera solo.  
Descartado: reintento fijo cada pocos segundos (satura al receptor caído y puede duplicar acciones) y reenvío manual (los cambios se pierden en silencio).

## **B. Flujos clave (a alto nivel)**

### **Registro de un inmueble nuevo**

*“Guardar nunca depende de que algo más funcione: el inmueble entra al catálogo de inmediato, marcado con su estado, y se valida en segundo plano.”*

1\. El owner guarda; se validan los campos obligatorios según el tipo de inmueble.  
2\. En una sola transacción se guardan el inmueble (en revisión), su fuente, el evento inmueble.registrado y la tarea de cruce.  
3\. Aviso rápido: si parece que ya existe, el owner ve “¿Es este tu inmueble?” y puede asociarse o continuar.  
4\. El worker de cruce calcula el puntaje y, en paralelo, se verifica la autoridad si hace falta.  
5\. El asesor lo ve desde el inicio con su estado (en revisión, posible duplicado, autoridad por verificar), confirma coincidencias, completa datos y lo valida. Solo entonces puede llegar al portal.

### **¿Ya lo tenemos en el catálogo?**

*“El sistema calcula y sugiere; ninguna fusión ocurre sin un humano, y toda fusión se puede deshacer.”*

| Señal | Comparación | Puntos |
| :---- | :---- | :---- |
| Tipo de inmueble | Debe coincidir | Filtro |
| Identificador de unidad | Distinto \= otra unidad del conjunto | Filtro; igual suma 15 |
| Ubicación | A menos de 100 m / 250 m | 30 / 15 |
| Dirección normalizada | Igual / parecida | 20 / 10 |
| Superficie | Diferencia de hasta 10 % / 15 % | 15 / 8 |
| Owner (RFC, dominio de correo o teléfono) | Coincide | 15 |
| Precio | Diferencia de hasta 15 % | 5 |

**Umbrales:** 85 o más, probable duplicado (aviso al owner y revisión prioritaria); de 60 a 84, revisión humana con las razones del puntaje; menos de 60, inmueble nuevo.  
El sistema solo busca candidatos, calcula el puntaje y crea inmuebles nuevos. Cualquier fusión la decide un asesor. Deshacer es quitar el enlace: queda auditado y genera un evento.

### **Owners conocidos y verificación de autoridad**

*“Reconocer a alguien no le da autoridad: la autoridad se demuestra por inmueble y con documentos.”*  
**Reconocer:** el mismo RFC es la misma organización; el mismo dominio de correo o teléfono es una sugerencia que confirma un humano; un nombre parecido nunca se une en automático.  
**Verificar:** el dueño con escritura o predial a nombre de su RFC; la administradora o FIBRA con su contrato de administración; el broker con un mandato firmado y vigente. Los documentos van a la zona privada; un agente puede extraer los datos como borrador, pero el asesor verifica. La autoridad pasa por tres estados: por verificar, verificada (con vigencia) y vencida.

## **C. Desarrollo con agentes de IA**

*“El agente escribe; las reglas del repo y una persona deciden qué entra. Lo sensible no depende de buenas intenciones: lo bloquea GitHub.”*

| Pregunta | Cómo lo hago | Evidencia en el repo |
| :---- | :---- | :---- |
| Herramientas | Claude Code o Codex para código y pruebas; Claude o ChatGPT para diseño, opciones y validación | Commits con Co-Authored-By |
| Contexto | Instrucciones versionadas, tarea como especificación (objetivo, archivos permitidos, criterio de aceptación), registro de decisiones y MCP para issues y documentación. Antes de construir, itero sobre el problema y sus posibles soluciones | AGENTS.md, CLAUDE.md, DECISIONS.md |
| Varios agentes | Hoy trabajo con un agente principal y a veces con dos LLMs en tareas separadas. Propuesta: tareas que no se cruzan, cada una en su rama, y PRs integrados de uno en uno con CI | Rama feat/matching-rules |
| Verificación | Pruebas y CI obligatorios; staging antes de producción, un cambio a la vez | ci.yml, PR \#1 |
| Nunca sin una persona | Producción y datos reales, permisos y seguridad, reglas de negocio y pruebas, merge a main | AGENTS.md (Nunca sin aprobación humana) |
| Cómo se impone | Protección de main, CODEOWNERS en zonas sensibles, despliegue a producción con aprobador y agentes con mínimo privilegio (sin credenciales de producción ni secretos) | Ruleset main-protection, CODEOWNERS |

Descartado: varios agentes trabajando sobre la misma copia del código y dejar que un agente haga el merge.

## **D. GitHub a profundidad**

*“La máquina revisa que funcione (CI) y una persona revisa que tenga sentido (CODEOWNERS); main solo acepta cambios que pasaron las dos.”*  
**Flujo:** rama por tarea → PR con plantilla → CI → revisión del líder (CODEOWNERS) → merge a main protegida.

| Pieza | Qué garantiza | En el repo |
| :---- | :---- | :---- |
| Rama por tarea | Nadie trabaja directo en main | feat/matching-rules |
| Plantilla de PR | Cada PR explica qué cambia, por qué, cómo se probó y el uso de IA | .github/pull\_request\_template.md |
| CI | Ningún cambio entra si fallan las pruebas | .github/workflows/ci.yml (job test, Node 22\) |
| CODEOWNERS | Pide la revisión del líder en reglas, pruebas, .github, decisiones y reglas de agentes | .github/CODEOWNERS |
| Protección de main | Exige PR, el chequeo test y 1 aprobación de Code Owner; bloquea force push y borrado | Ruleset main-protection |

*“Primero escribí las reglas y luego las activé; desde ese momento todo entra por PR.”*  
*“Configuré main como en un equipo real. La única excepción es mi bypass de administrador, solo dentro de PRs, porque soy la única persona en el repo; en BEIQA nadie tendría bypass.”*  
**Prueba:** intenté hacer push directo a main. La primera vez entró porque el ruleset no se había guardado (queda un commit vacío en main como huella); lo creé, repetí la prueba y GitHub lo rechazó. El CI del PR \#1 se retrasó por un incidente de GitHub Actions; no usé el bypass hasta que el chequeo pasó.  
*“No confié en que la regla estaba bien configurada: intenté hacer push directo a main y GitHub lo rechazó.”*

*![][image4]*

**Cómo lo operaría en BEIQA:**

*“El PR responde rápido, lo lento corre al integrar y producción siempre pasa por una persona.”*

| Tema | Propuesta |
| :---- | :---- |
| Workflows | En cada PR: pruebas rápidas (el check obligatorio). Al integrar a main: integración con PostgreSQL, build y despliegue a staging. Producción: a mano o por tag, con aprobador |
| Rápidos y confiables | En el PR solo corre lo que da una señal rápida. Acciones al día: se leen las annotations (aquí, checkout y setup-node pasaron a v6 antes del merge) |
| Ambientes y secretos | Staging y producción en GitHub Environments; secretos por ambiente, nunca en el código ni en los PRs; vista previa por PR para revisar la UI |
| Migraciones | Viven en el repo, se prueban en staging, solo agregan (no rompen la versión anterior) y las revisa CODEOWNERS |
| PRs de agentes | Etiqueta "agente" automática (autor bot o Co-Authored-By de un agente) que exige revisión de CODEOWNERS y la evidencia de la plantilla |
| Otras herramientas | Dependabot y secret scanning; revisión automática con IA como primer revisor, sin reemplazar la aprobación humana; monitoreo de errores (Sentry o similar) |

Descartado: 0 aprobaciones (la revisión humana no sería obligatoria), la protección clásica de ramas (los rulesets son el sistema actual de GitHub) y una matriz con Node 22 y 24 (duplica el tiempo del CI sin aportar).

## **E. Estrategia de pruebas**

*“Elegí tres casos difíciles: dos inmuebles que parecen iguales y no lo son, uno donde falta información y uno donde mi regla falla y lo dejo documentado.”*

| Caso difícil | Resultado esperado | Qué demuestra |
| :---- | :---- | :---- |
| Piso 3 vs Piso 5 del mismo edificio | distinct | El identificador de unidad distinto los separa aunque todo lo demás coincida |
| Misma ubicación y solo uno tiene identificador de unidad | review, aunque sume 30 puntos | Ante la duda, decide un humano |
| "Av. Reforma 222" vs "Avenida Paseo de la Reforma 222" | Con el mismo RFC: review. Sin owner: new (50 puntos) | Limitación conocida, documentada en la prueba |

*“Mi regla falla aquí y la prueba lo deja escrito; lo resolvería libpostal (Anexo B).”*  
**Qué corre en cada PR:** npm test con Vitest en el CI, con Node 22\. Las 4 pruebas están en tests/matching.test.js.  
**Validado a mano, sin prueba automática:** teléfono con y sin \+52 (coincide), teléfono con menos de 10 dígitos (no se compara) y dominio de correo público (no suma).  
*“Comparo los últimos 10 dígitos, que es el número nacional en México; así el \+52 o un prefijo viejo no rompen la coincidencia.”*  
**Cómo lo probaría en BEIQA:**

*“Lo que protege los datos de un actor se prueba contra la base real, no contra una simulación.”*

| Tema | Propuesta |
| :---- | :---- |
| Tipos y herramientas | Unitarias con Vitest (reglas y normalización); integración con Vitest contra PostgreSQL real (consultas, PostGIS, RLS y outbox) |
| Detección de duplicados | Dataset de pares etiquetados por asesores; cada cambio de reglas se compara contra él. Cada error que encuentre un asesor se vuelve un caso difícil en las pruebas |
| Permisos y aislamiento | La matriz de permisos de la sección A se vuelve casos (actor × acción × resultado), probados contra RLS real y en la API (otra organización recibe 403 o 404); autoridad vencida o por verificar: acceso negado |
| Qué corre y cuándo | En cada PR: unitarias e integración, obligatorias. El dataset de duplicados corre solo si el PR toca src/matching/ |
| Pruebas inestables | Cuarentena fuera del check obligatorio, con un issue con dueño y fecha; nunca se reintenta en silencio |

Descartado: cubrir todos los casos en pruebas (elegí los que muestran criterio) y una prueba que solo pase en el caso favorable de la dirección (ocultaría la limitación). También descarto probar los permisos solo con simulaciones (mocks), porque no ejercitan RLS, y las pruebas extremo a extremo en cada PR (lentas para la señal que dan).

## **F. Si te diéramos los datos de nuestros PRs**

*“Antes de medir velocidad, mido si lo que entra se queda: un PR rápido que luego se revierte no es un PR rápido.”*

| Pregunta a los datos | Métrica | Engañosa si se mira sola |
| :---- | :---- | :---- |
| ¿Cuánto tarda un PR en integrarse? | Mediana de PR a merge, por etapa (revisión, CI, correcciones) | Número de PRs o commits: los agentes lo inflan |
| ¿Los PRs de agentes salen igual? | Tasa de reversión por autor (agente o persona) | Líneas de código: premian código largo |
| ¿Qué tan confiable es el CI? | Tasa de pruebas inestables | % de CI en verde: sube con pruebas débiles o con reintentos |
| ¿La revisión es real? | Tamaño del PR frente a comentarios y tiempo de revisión |  |

**Qué cambiaría según lo que encuentre:**

| Si veo… | Haría… |
| :---- | :---- |
| PRs de agentes que se revierten más que los de personas | Tareas más chicas, criterio de aceptación obligatorio y etiqueta "agente" que exige revisión de CODEOWNERS |
| Pruebas que fallan y pasan sin cambios | Cuarentena fuera del check obligatorio, con un issue con dueño y fecha; nunca reintentar en silencio |
| PRs grandes aprobados en minutos sin comentarios | Límite de tamaño de PR y evidencia obligatoria en la plantilla (salida de las pruebas) |

## **Uso de IA (AI usage)**

*“Uso la IA para escribir y revisar; las decisiones y lo que entra a main son mías.”*

* **Herramientas:** Claude Code para implementar en el repo (Codex cumple el mismo papel) y Claude en chat para proponer opciones con sus trade-offs, redactar este documento y validar.  
* **Commits:** los hizo Claude Code por instrucción mía, con Co-Authored-By; por eso “claude” aparece en Contributors. Revisé cada cambio antes de autorizarlo.  
* Claude Code siguió AGENTS.md: al agregar Vitest avisó que una dependencia nueva requiere aprobación humana y explicó por qué la tomó como aprobada.  
* Para trabajar en main y modificar .github/ di la aprobación explícita en la instrucción, como pide AGENTS.md.  
* **Validación:** Claude (chat) clonó el repo en cada commit y corrió los casos contra las reglas. Así detecté que una dirección escrita distinto, sin owner, sale como inmueble nuevo (ajusté la prueba y mi frase), el incidente de GitHub Actions que retrasó el CI y la advertencia de Node 20 (subí las acciones a v6).  
* **Prototipo:** Claude Code lo implementó a partir de una especificación y se detuvo antes de cada commit. Yo decidí separar owner y asesor, dejar fuera el portal de clientes, pedir la relación con cada inmueble y no mostrar datos de otro owner en el aviso, y lo probé en el navegador. Con el tiempo encima mantuve el flujo de PR en lugar de empujar directo a main.  
* Las decisiones de reglas (teléfono, casos de prueba, protección de main) fueron mías; la IA propuso opciones con sus ventajas y desventajas.


![][image5]

## **Anexo A (lectura opcional): casos límite (edge cases) y cómo se resuelven**

★ \= caso que el repo ya cubre en las pruebas, las reglas o el prototipo.

### **Identidad del inmueble**

| Caso | Cómo se resuelve |
| :---- | :---- |
| ★ Nave dividida en bodegas con el mismo domicilio; unas las renta el owner y otras un broker | Cada bodega es un inmueble dentro de un conjunto. Mismo domicilio sin identificador de unidad va a revisión humana |
| ★ Dirección escrita distinto ("Av." vs "Avenida", "Km 12.5 Carr. Qro–SLP") | Normalizar la dirección; la ubicación pesa más que el texto |
| Coordenada genérica (pin en el centro de la colonia) | Si muchos inmuebles comparten la misma coordenada exacta, baja su peso |
| m² brutos vs rentables | Tolerancia en superficie y campo con el tipo de m² |
| El owner junta o divide unidades | Se crea la nueva unidad; la anterior queda inactiva con historial |
| Vuelve a rentarse años después | Mismo inmueble, nueva disponibilidad |
| En construcción o build-to-suit, sin dirección definitiva | Ubicación aproximada y revisión humana |
| Terrenos sin número ni límites claros | Ubicación y superficie pesan más; revisión humana |
| Mismo inmueble en venta y en renta | Supuesto: BEIQA solo maneja renta |

### **Actores y autoridad**

| Caso | Cómo se resuelve |
| :---- | :---- |
| ★ Dos brokers dicen tener mandato sobre la misma unidad | Ambos quedan por verificar; si el mandato es exclusivo, solo uno; lo resuelve un humano |
| ★ Owner falso que sube un inmueble ajeno | No llega al portal sin autoridad verificada y validación del asesor |
| El mandato del broker vence | La autoridad tiene vigencia; al vencer, pierde permisos |
| El owner vende el inmueble | Se transfiere la autoridad |
| Copropiedad | Supuesto: un representante designado |
| Una persona deja la FIBRA | Los permisos son de la organización, no de la persona |
| El inquilino actual quiere subarrendar | Supuesto: sin autoridad salvo autorización del owner |
| Owner ya conocido por otro inmueble (mismo RFC) | Se asocia a su ficha existente |
| El owner dice "no disponible" y el broker dice "disponible" | Gana la autoridad mayor y se alerta al asesor |

### **Datos y frescura**

| Caso | Cómo se resuelve |
| :---- | :---- |
| ★ Precios en USD vs MXN, por m² vs total, con o sin mantenimiento | Normalizar antes de comparar |
| El owner nunca actualiza | La disponibilidad caduca; se le pide confirmar cada cierto tiempo |
| Una fuente externa intenta sobrescribir al owner | Prioridad por autoridad |
| El owner declara datos incorrectos | El asesor valida antes del portal |

### **Revisión humana**

| Caso | Cómo se resuelve |
| :---- | :---- |
| El asesor fusiona por error | Se quita el enlace; queda auditado |
| Dos asesores revisan la misma coincidencia | Se asigna a uno solo |
| El owner dice "ese no es mi inmueble" | Disputa con revisión humana |
| Cambia un inmueble que ya está en una shortlist | La shortlist apunta al inmueble canónico; se alerta al asesor |

### **Privacidad**

| Caso | Cómo se resuelve |
| :---- | :---- |
| El owner pone su teléfono en la descripción o en una foto | Revisión antes del portal; detección automática en el roadmap |
| ★ Actores del mismo inmueble ven los datos del otro | Cada actor ve solo lo suyo |
| El interés agregado permite deducir quién es el cliente | Se muestra solo a partir de un mínimo de clientes (k-anonimato) |

## **Anexo B (lectura opcional): arquitectura desde cero (visión)**

Si BEIQA empezara de cero, estas son las dos opciones que evalué:

| Capa | Propuesta 1: backend en Python | Propuesta 2: TS \+ servicio de datos en Python |
| :---- | :---- | :---- |
| Interfaz | Next.js \+ TypeScript | Next.js \+ TypeScript |
| Backend | FastAPI | Next.js |
| Agentes | Pydantic AI o LangGraph | Mastra |
| Duplicados y modelos predictivos | Python (Splink, libpostal) | Servicio aparte en Python |
| Base de datos | PostgreSQL \+ PostGIS \+ pgvector | PostgreSQL \+ PostGIS \+ pgvector |
| Servicios a operar | 2 | 3 |

Cuándo evolucionar: con señales medibles, no por preferencia. La precisión de las reglas se estanca, muchas direcciones quedan mal normalizadas, el volumen frena el producto o llegan perfiles de datos al equipo. Elegiría la propuesta 1 si los modelos predictivos (ML, Machine Learning) se vuelven clave para detectar duplicados, estimar precios o recomendar, y la 2 para avanzar rápido manteniendo Mastra.  
*“Empiezo con lo que ya tienen; Python entra cuando los datos lo pidan, no antes.”*

### **¿Cambia algo con una arquitectura en Python?**

Los casos límite son del negocio, no del stack. El stack solo cambia la herramienta para resolverlos:

| Caso | Con TypeScript (lo que ya tienen) | Con Python (desde cero) |
| :---- | :---- | :---- |
| Direcciones escritas distinto | Reglas propias de normalización | libpostal, librería especializada en direcciones |
| Pesos de las señales | Se ajustan a mano con pruebas | Splink los aprende de datos etiquetados |
| Coordenadas genéricas, precios raros | Reglas | Modelos predictivos |

[image1]: img/image1.png

[image2]: img/image2.png

[image3]: img/image3.png

[image4]: img/image4.png

[image5]: img/image5.png