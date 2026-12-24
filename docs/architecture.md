# Arquitectura de InkNote

**Estado:** aplicación local-first con sincronización cifrada opcional  
**Última revisión:** 2026-12-22

Este es el único documento vivo de arquitectura. No se crean planes ni
especificaciones Markdown en la raíz.

## Alcance actual

InkNote es una aplicación de escritorio para notas Markdown. Todo funciona sin
conexión y sin cuenta. La sincronización, la IA, la API local y los plugins son
opcionales y vienen desactivados.

Principios que el código mantiene:

- **La base local manda.** Una escritura se confirma en SQLite antes de avisar a
  la interfaz, a los respaldos o a la sincronización.
- **Flujo unidireccional.** Acción, IPC validado, comando, transacción, evento y
  proyección de estado.
- **Fronteras explícitas.** Solo el proceso principal toca SQLite, archivos,
  llavero y red. La interfaz usa el puente `InkNoteApi`, validado con Zod.
- **Compatible con Inkdrop 6** en temas, plugins, comandos y atajos. No comparte su
  base de datos, su protocolo ni su servicio de cuenta.

React y TypeScript construyen la interfaz y Zustand gestiona el estado
compartido.

## Lo que existe

```text
src/
  main.ts                         composición de módulos de confianza
  main/                           CSP, IPC, rutas de datos, opciones de ventana
  preload/                        bridge InkNoteApi mínimo y validado
  renderer.tsx                    createRoot y composición React
  renderer/
    app.tsx                       lifecycle React y conexión al bridge
    components/                   componentes TSX de sidebar, lista y editor
    editor/                       CodeMirror 6, formato y preview seguro
    themes/                       catálogo validado y hojas externas de tema
    layout/                       contrato main:full/slim/distraction-free
    state/                        store Zustand, acciones y proyecciones tipadas
  domain/                         notas, repositorios y contrato de sync
  application/                    comandos, configuración y lifecycle de módulos
  infrastructure/
    sqlite/                       DB, migraciones, FTS, revisiones y mantenimiento
    config/                       persistencia JSON atómica de configuración
  shared/                         contratos IPC y manifiestos declarativos
tests/
  unit/                           contratos, seguridad, módulos y configuración
  integration/                    SQLite, respaldos, MCP y sincronización
  renderer/                       acciones Zustand y componentes React
themes/
  inknote-light/                  paquete de tema Inkdrop-compatible
  inknote-dark/                   paquete de tema Inkdrop-compatible
```

El runtime incluye React, React DOM, Zustand, Zod, CodeMirror 6,
react-markdown con remark-gfm, iconos SVG de Lucide, electron-squirrel-startup y
los estilos de `@inkdropapp/css` 0.10.4. Electron aporta la plataforma de
escritorio y SQLite viene de Node mediante node:sqlite. Vite, tipos React,
Testing Library y jsdom son herramientas de desarrollo. El helper de temas y
Puppeteer permanecen en los paquetes de desarrollo bajo `themes/`; no entran
al bundle distribuido. No hay librerías de cliente HTTP, SDK cloud ni driver SQLite nativo
externo. Los lenguajes adicionales cargados son JavaScript/TypeScript y JSON.

## Flujo canónico

```text
Evento de UI
  -> acción tipada del store Zustand
  -> actualización atómica de estado compartido
  -> selector Zustand
  -> componente React TSX

Mutación persistente
  -> InkNoteApi del preload
  -> IPC con emisor, entrada y salida validados
  -> CommandRegistry con nombre namespace:action
  -> transacción SQLite en proceso principal
       nota + revisión
  -> evento notes:changed confirmado
  -> acción Zustand / proyección confirmada / componente React
```

SQLite no sale del proceso principal. Zustand sólo proyecta resultados
confirmados y estado transitorio; nunca escribe SQLite ni inicia sync. El
renderer no llama a SQLite. Los componentes invocan acciones del store;
la persistencia cruza únicamente el bridge validado.

## Base de datos local

- Archivo `inknote-v2.sqlite` dentro de `userData`, con `node:sqlite`.
- Migraciones versionadas e idempotentes, SQL parametrizado y límites acotados.
- Búsqueda local con FTS5.
- Cada cambio de una nota ocurre en una transacción inmediata junto con su
  revisión: si algo falla, la nota también revierte.

### Historial y tamaño

Cada autoguardado añade a `note_revisions` una copia completa de la nota. Sin
límite, 31 notas llegaron a ocupar 1,27 GB. `maintenance.ts` se ejecuta 20
segundos después de arrancar y una vez al día:

| Antigüedad de la revisión | Qué se conserva           |
| ------------------------- | ------------------------- |
| Menos de 24 horas         | Todas                     |
| Hasta 30 días             | La última de cada hora    |
| Más de 30 días            | La última de cada día     |
| Siempre                   | La primera y la más nueva |

Es el historial «Equilibrado». En Preferencias hay otros dos: «Amplio» conserva todo 30
días y luego una versión por día, y «Completo» no borra nada.

Cuando se pueden recuperar al menos 16 MB, compacta el archivo con `VACUUM`. En
aquella biblioteca bajó a 21 MB en alrededor de un segundo.

`sync_outbox` pertenece a un diseño anterior de sincronización. Ya no se escribe
y el mantenimiento la vacía. `sync_local_state` sigue en uso: guarda la identidad
del dispositivo, que también identifica al dueño de un respaldo.

## Sincronización

Opcional, contra un servidor CouchDB propio. El kit de instalación está en
[`deploy/couchdb`](deploy/couchdb/README.md).

- **Qué viaja:** notas, notebooks, etiquetas e imágenes, cifradas con AES-256-GCM
  antes de salir del equipo. La clave se deriva de la frase de cifrado con PBKDF2;
  el servidor nunca la recibe.
- **Cómo decide qué enviar:** `sync_documents` guarda la revisión del servidor y el
  hash del último contenido común. Cada ciclo lee `_changes`, aplica lo remoto y
  envía solo los documentos cuyo hash cambió. No hay cola de operaciones.
- **Cuándo:** al arrancar, 5 segundos después del último cambio y cada 5 minutos.
- **Conflictos:** gana la versión más reciente y la otra se guarda como copia. Una
  edición local sobrevive a un borrado remoto.
- **Protección:** si faltan más de la mitad de los documentos conocidos (y al menos
  10), no se envía ningún borrado.
- **Secretos:** la contraseña y la clave se guardan cifradas con el llavero del
  sistema.

## Configuración

La configuración sigue la idea de Inkdrop: claves por namespace, esquema,
valor por defecto, lectura, escritura y observación de cambios.

- Archivo: config.json en userData; se crea al primer cambio.
- Configuración no válida o malformada no obtiene privilegios: usa defaults.
- Cada definición pasa por Zod. Las claves ajenas, prototype y constructor no
  entran en el registro.
- La escritura usa archivo temporal, rename atómico y permisos de usuario.
- Configuración de módulos actuales:
  - core.window.initialWidth: 1280
  - core.window.initialHeight: 800
  - core.window.minimumWidth: 640
  - core.window.minimumHeight: 480
  - core.appearance: tema, paneles, tipografía, opciones del editor/preview,
    notebook predeterminado, contexto de biblioteca y atajos personalizados.

Las preferencias pasan por un IPC propio validado y persisten en config.json.
Los cambios se ordenan para evitar que una respuesta antigua reemplace la
selección reciente. Un fallo de escritura restaura la última preferencia
confirmada y se informa en Preferencias.
La pantalla reúne General, Edición, Vista previa, Temas y Atajos. Sólo muestra
opciones implementadas. Los ajustes de CodeMirror se reconfiguran con un
Compartment, conservando documento, selección e historial. Los atajos usan
comandos/contextos, admiten secuencias y detectan conflictos de prefijo. Los
atajos de aplicación se resuelven fuera del keymap interno de CodeMirror;
Buscar abre el panel oficial de búsqueda/reemplazo del editor.

Los contadores se consultan en SQLite, separados de las páginas de 50 notas.
Detail limita notas, estados y etiquetas al notebook y sus descendientes;
los breadcrumbs permiten volver a sus padres o a la biblioteca. Un notebook
expandido filtra notas directas; uno contraído incluye descendientes. Los
filtros y la ordenación se aplican antes de paginar. Los eventos vuelven a
consultar la ventana cargada para evitar omisiones al fijar/desfijar notas.
La migración 4 añade iconos persistentes a notebooks sin modificar notas.
La migración 7 añade `position` para ordenar notebooks entre hermanos y conserva
el orden alfabético de las bibliotecas existentes. Mover un notebook valida ciclos
en SQLite y reordena sus hermanos en una transacción. El arrastre de notas y
notebooks vive dentro de la ventana y no interpreta datos externos.
El filtro de etiquetas se aplica sobre la vista actual con lógica AND, no se
guarda en la sesión y admite hasta ocho etiquetas. Las acciones en lote usan una
sola transacción: si una nota superaría 32 etiquetas, no cambia ninguna.

El selector del editor y la búsqueda lateral comparten la jerarquía de notebooks.
La búsqueda conserva padres como contexto y no modifica la expansión guardada.
`NotebookPicker` usa un popover nativo con búsqueda, navegación por teclado y
posición anclada al botón. Consume las variables `--dropdown-*` de cada tema;
confirmar la selección invoca el mismo autoguardado de metadata que el editor.

`StatusPicker` comparte ese lifecycle de popover y los tokens de dropdown. Sus
cinco opciones usan los mismos iconos y colores de estado que la biblioteca y
la lista de notas; la selección guardada aparece en negrita. Las flechas mueven
el foco, Enter confirma y Escape cancela. Los iconos laterales de estado se
alinean con los de notebooks sin desplazar sus contadores.

La ventana es redimensionable. Las dimensiones iniciales nunca bajan de sus
mínimos. El `--page-min-width: 320px` de `@inkdropapp/css` queda como límite
CSS de la base; el mínimo nativo de InkNote sigue siendo 640 porque la fuente
de Inkdrop no publica un mínimo de ventana ni una regla de cambio de layout.

### Perfil de desarrollo y versiones

`development-profile.ts` cambia `userData` a `inknote-dev` cuando la app no está
empaquetada, antes de leer nada. SQLite, `config.json`, los plugins y el bloqueo de
instancia única dependen de esa carpeta, así que desarrollo y app instalada no se cruzan.

Al leer las preferencias se ignoran las opciones desconocidas. Si se rechazaran, abrir una
versión anterior descartaría el registro entero y arrancaría con los valores de fábrica.
Las versiones hasta la 1.10.0 sí las rechazan.

## React, Zustand y distribución principal

Cada ventana crea su propio `createWorkspaceStore(api)` con Zustand vanilla.
El store agrupa notas confirmadas, selección, búsqueda, borrador y layout.
Sus acciones actualizan las partes relacionadas en una sola operación; no
existen dependencias `waitFor` ni una segunda capa de dispatch. Un contexto
React inyecta la instancia y `useStore(store, selector)` suscribe cada
componente sólo a los valores que consume. El texto de búsqueda pendiente es
estado local de React, con debounce de 200 ms antes de consultar SQLite.

El lifecycle de `App` conecta eventos IPC y limpia la suscripción al desmontar.
Soporta el montaje y desmontaje adicional de StrictMode. Los identificadores
de petición descartan resultados antiguos de búsquedas; al desconectar se
invalidan las peticiones pendientes. Los guardados conservan texto escrito
mientras la operación está en curso y no reemplazan el documento de otra nota.
Los cambios de título, cuerpo, notebook, estado, etiquetas, pin y plantilla se
guardan automáticamente, también en borradores aparcados al cambiar de nota.
InkNote agrupa escrituras después de 600 ms de pausa, con un límite de 2 s durante
escritura continua; estos intervalos son decisiones de InkNote. Un guardado en
curso conserva las ediciones nuevas y actualiza su revisión antes de la siguiente
escritura. Los títulos preservan espacios mientras se escribe.

Al cerrar la ventana, un handshake IPC con UUID y validación de emisor espera a
que terminen preferencias y borradores pendientes. Si SQLite rechaza la escritura,
la ventana permanece abierta y el borrador conserva su contenido. La DB y módulos
se cierran en `will-quit`, después de ese guardado. No se promete recuperación
del texto pendiente ante un cierre forzado del proceso o fallo del sistema.

El preview sigue el Markdown en vivo y usa posiciones del AST para mapear bloques
entre ambos paneles. El scroll se sincroniza en ambas direcciones, con anclajes
de línea/columna compatibles con LF y CRLF, caché de medidas, listeners pasivos
y una actualización por frame. Las medidas se invalidan al cambiar contenido,
anchura o tema; la conexión sigue la instancia real de CodeMirror en StrictMode.
El estado de scroll no pasa por Zustand ni provoca un render de React.

El preview divide la nota en bloques de primer nivel (`markdown-blocks.ts`) y
analiza cada uno por separado con un componente memoizado. Al escribir solo
se vuelve a analizar el bloque editado. Nunca corta dentro de código cercado ni
de fórmulas `$$`, y mantiene juntas las listas sueltas. Una nota con
definiciones de referencia o de notas al pie se analiza entera, porque esas
definiciones afectan a todo el documento. Las líneas del AST se desplazan a su
posición en la nota (`remarkLineOffset`). Los offsets quedan relativos al
bloque: el texto de antes puede cambiar sin volver a analizarlo, y las tareas
suman el offset del bloque al marcarse. Las claves de los bloques sobreviven a
las ediciones, así que React actualiza el bloque editado en su sitio. El
contexto del preview separa las acciones estables (enlaces, tareas, nota) del
texto renderizado, de modo que escribir no vuelve a renderizar los bloques de
código, enlaces o diagramas que no cambian.

Los enlaces `#id` se resuelven al hacer clic: primero contra los `id` del
preview (notas al pie) y después contra los encabezados, con las reglas de
GitHub (`heading-slug.ts`), incluidos los repetidos. Calcular el `id` al hacer
clic evita que cada bloque tenga que contar los encabezados anteriores. Un
doble clic en el texto del preview usa `caretPositionFromPoint` y el mapa de
offsets del texto para colocar el cursor del editor en esa letra exacta, a la
misma altura en pantalla.

El preview confirma su contenido desde `useLayoutEffect`, con la misma
normalización LF/CRLF que CodeMirror. Guarda la referencia inmutable del
documento correspondiente al DOM renderizado; un cambio pendiente del editor
invalida esa referencia aunque React todavía muestre el borrador anterior.
La comparación usa `Text.eq`: dos acciones rápidas pueden restaurar el mismo
texto en otro documento inmutable sin que el preview necesite un nuevo commit.
Al confirmar un preview diferido, cancela el frame anterior y alinea el scroll
antes de pintar. Los callbacks de CodeMirror conservan su actualización por
frame para medir fuera de una transacción del editor. En límites de wrap usa
las coordenadas de la letra renderizada, porque el cursor puede estar ya en la
siguiente línea visual. El guardado y su consulta de la lista ocurren en segundo
plano, sin insertar una fila de carga en cada actualización.
La dirección cambia al interactuar con un panel (rueda, puntero, toque o
teclado), no por un evento `scroll` de reflow o de una corrección anterior.
Los bloques de código normalizan CRLF/LF para conservar los diagramas cuando
CodeMirror normaliza una nota al editarla por primera vez.

Editor, preview y exportación comparten el catálogo oficial
`@codemirror/language-data` (6.5.2). El autocompletado se genera de sus nombres,
alias y extensiones; las gramáticas adicionales se cargan bajo demanda y se
reutilizan entre bloques. `bash`/`sh` usan Shell, `diff`/`patch` usan diff y
`github-actions` usa YAML. Git y GitHub no se presentan como lenguajes propios.
JavaScript, JSX, TypeScript, TSX, JSON y Markdown conservan soporte inmediato.
Un lenguaje desconocido conserva el código como texto, sin detección heurística.

El resaltado sigue usando `highlightTree` de `@lezer/highlight`, con las etiquetas
semánticas de cada gramática. El adaptador genera las clases públicas `.tok-*`
de `@inkdropapp/css/syntax.css`, incluidos comentarios, funciones, definiciones y
cambios diff. Los colores proceden de las variables del tema. El paquete antiguo
`@codemirror/highlight` está deprecado; no se añade como dependencia.

Las cabeceras interpretan `title`, `filename`, `line`, `commit` y `url`, conforme
a los [atributos documentados por Inkdrop](https://docs.inkdrop.app/reference/agent-skills)
y sus [ejemplos oficiales](https://github.com/inkdropapp/note-driven-agentic-coding-workflow/blob/main/commands/plan.md).
Reutilizan los estilos `codeblock-meta` y `mde-preview-code` del paquete CSS.
La numeración aparece al indicar una línea inicial positiva; título y archivo
son texto escapado. Sólo las URL HTTP(S) sin credenciales pueden abrirse mediante
la acción externa de la app. HTML/PDF precargan las gramáticas antes del render
estático y conservan esos metadatos. Mermaid y matemáticas mantienen su renderer.

El botón Detail del notebook se muestra al pasar el puntero o usar foco visible
de teclado; el foco que deja un clic no lo mantiene abierto en otra fila.
`smoke-notebook-detail.mjs` verifica ambos casos y la navegación en tres temas.
`smoke-code-blocks.mjs` prueba doce lenguajes, metadatos, autocompletado y contraste
en los siete temas usando la aplicación empaquetada y un perfil temporal.

`scripts/smoke-preview-stability.mjs` compara coordenadas DOM en cada fotograma
mientras se escribe y se confirma el autoguardado, incluyendo celdas de tablas
y texto posterior a diagramas en los cuatro modos de wrap. Incluye cambio de
notas con contenido idéntico y saltos CRLF, comprueba el texto guardado y que se
conserve la instancia del editor y los SVG existentes. Se ejecuta con perfiles
temporales dentro del QA de los instaladores y conserva sus medidas en
`preview-stability.json`.
También aplica y revierte formato dentro de una misma tarea de eventos y
verifica el desplazamiento posterior con una rueda real de Chromium.

El renderer conserva posiciones de texto inline además de las de bloque.
Las coordenadas reales de CodeMirror y DOM Range siguen el cursor dentro de
una línea partida visualmente, incluso con enlaces cuyo destino no aparece
en el preview. El punto de referencia al desplazar es el texto visible en la
zona de lectura; al escribir es la posición del cursor. Un preview diferido
sólo participa cuando corresponde al borrador actual. Si el cursor no tiene
un glifo en el preview, por ejemplo tras Enter en una línea vacía, conserva el
anclaje visual y acompaña únicamente el desplazamiento real del editor. Al
volver a escribir, retoma las coordenadas del texto renderizado.

Al desplazar el editor, el preview interpola entre la letra que está en la
fila de referencia, o justo antes, y la primera letra de la fila siguiente o
del siguiente bloque con texto. Entre ambas usa los bordes medidos de los
bloques intermedios (líneas en blanco, código, fórmulas, imágenes o diagramas),
de modo que avanza de forma continua y nunca retrocede al cruzar un bloque.
Los rangos de texto del preview se ordenan una sola vez por medición y se
buscan con búsqueda binaria en lugar de recorrer el DOM en cada frame. Al
desplazar el preview se aplica lo mismo en sentido inverso: las letras que
rodean su fila de referencia, ordenadas por su posición vertical medida, fijan
el scroll del editor, y un diagrama alto ya no lo hace saltar al pasar. Si no
hay letra a un lado, interpola desde el inicio o hacia el final de ambos
paneles. La fila de referencia está al 35 % de la altura, pero se desliza hasta
el borde superior al inicio y hasta el inferior al final, de modo que los
extremos coinciden sin saltos. El mapa de bloques sigue siendo el respaldo
cuando no hay texto que comparar.

La regresión `scripts/smoke-enter-scroll.mjs` reproduce Enter con un preview
más alto que el editor, verifica el anclaje antes de escribir y cubre Backspace,
Enter repetido y párrafos. Forma parte de las pruebas de la app empaquetada.

Preferencias → Edición incluye los cuatro modos de Inkdrop 6.2: desactivado,
todas las líneas, sólo prosa y sin ajuste en el bloque del cursor. El último
es el valor inicial para perfiles nuevos. Valores antiguos `true` y `false`
se conservan como `all` y `off`. Los cambios reconfiguran la instancia existente
de CodeMirror; no modifican Markdown, selección ni historial de deshacer.
Los comandos `editor:toggle-line-wrapping` y `editor:toggle-line-numbers`
pueden asignarse en Atajos; no se inventan combinaciones predeterminadas.

Fuente: [wrap de Inkdrop 6.2](https://forum.inkdrop.app/t/inkdrop-desktop-v6-2-0/5603),
[extensión del editor](https://developers.inkdrop.app/modules/markdown-editor),
[configuración y comandos del editor](https://developers.inkdrop.app/guides/customize-the-editor)
y [plugins del renderer](https://developers.inkdrop.app/modules/markdown-renderer).

Tab y Mayús+Tab cambian la jerarquía de un elemento de lista según el ancho
del marcador padre y mueven también su contenido. En tablas, esas teclas
recorren las celdas y Enter avanza de fila. Escape seguido de Tab mueve el
foco fuera del editor. La barra y los atajos aplican el mismo formato al
Markdown, con historial de deshacer y autoguardado.

En una línea vacía, `/` abre las inserciones Markdown. `[[` busca notas por
título y crea enlaces `inknote://note/` que se abren dentro de la app. El sistema
entrega esos enlaces al proceso principal, que los retiene hasta que el renderer
está listo. El menú de la app se genera desde el registro de comandos y los envía
al renderer, donde se ejecutan igual que un atajo. Las actualizaciones consultan
la última versión en GitHub y abren su descarga, porque las versiones publicadas
no están firmadas y no pueden instalarse con `autoUpdater`.

El servidor local (`src/main/local-api`) es opcional y escucha solo en `127.0.0.1`.
Exige autenticación básica y rechaza solicitudes con `Origin` o con un `Host` ajeno,
lo que impide que una página web lo use. Solo
las extensiones que el usuario autoriza por su origen exacto pueden enviar `Origin`, y aun así
necesitan la contraseña. Sus cambios pasan por los mismos comandos
de notas que la interfaz y usan el control de revisiones. La contraseña se guarda
cifrada con el llavero del sistema. Las rutas están en `docs/integrations/README.md`.

El usuario puede limitar el servidor local a un notebook (con sus sub-notebooks) o a
una etiqueta (`notes-scope.ts`). El límite se aplica en la consulta, a la API REST y
al MCP por igual, porque comparten la contraseña. Lo que queda fuera responde como si
no existiera, las notas nuevas se crean dentro y ninguna edición puede sacar una nota
del alcance.

Las versiones publican AppImage para Linux x64 y ARM64 (`scripts/make-appimage.mjs`).
`appimagetool` y el runtime vienen de versiones fijas comprobadas por SHA-256. El
`AppRun` desactiva el sandbox de Chromium solo donde el sistema bloquea los
namespaces sin privilegios (Ubuntu 24.04+), porque el auxiliar setuid no funciona
dentro de la imagen. Los paquetes `.deb` y `.rpm` conservan el sandbox.

El asistente de IA (`src/main/ai`) se ejecuta en el proceso principal. El renderer
envía solo el texto que el usuario elige y nunca recibe la clave. Claude usa el SDK
oficial de Anthropic, y los demás proveedores usan HTTPS o una dirección local.

La sincronización (`src/main/sync`) compara el estado local con `sync_documents` y
usa la API HTTP de CouchDB. Cada documento se cifra con AES-256-GCM y se autentica
con su ID. Primero descarga y después sube. Si faltan muchas notas de golpe, se
detiene para que una biblioteca dañada no borre las copias de los demás equipos.
El kit para desplegar el servidor está en `docs/deploy/couchdb`.
Cmd/Ctrl+K abre la paleta, con fuentes de comandos (`>`), notebooks (`b`),
etiquetas (`t`), esquema (`#`) y temas (`h`). El esquema sale del árbol Lezer, por
lo que ignora el código. `<mark>`, `<sub>` y `<sup>` sólo se aceptan como pares
exactos; el resto del HTML de las notas sigue sin renderizarse.
La búsqueda del preview usa la CSS Custom Highlight API y no modifica su DOM. Pegar
una URL sobre una selección crea el enlace sin acceder a la red.

El título de un enlace pegado sólo se consulta con la preferencia
`linkTitleFetch`, desactivada por defecto, o al pedirlo en ese enlace. La petición
sale del proceso principal sin cookies ni referrer, valida cada redirección y cada
dirección IP al conectar, y rechaza redes privadas y de loopback. En Preferencias → Edición se elige la
barra flotante o fija, el teclado estándar o Vim y la anchura de lectura.
La variable `--inknote-editor-readable-width` controla el límite de lectura,
con 1024 px como valor inicial de InkNote.

[Comandos de Inkdrop](https://developers.inkdrop.app/guides/list-of-commands#editor-commands) ·
[Edición de listas en Inkdrop 6.1](https://forum.inkdrop.app/t/inkdrop-desktop-v6-1-0-better-editing-experience/5579)

Las fórmulas inline, display y fences `math` usan el componente MIT público de
Inkdrop con KaTeX 0.19.0, estilos aislados y fuentes WOFF2 locales. Mermaid usa
su componente público y Pele 1.9.0, la versión fijada por ese repositorio.
Ambos se cargan a demanda. Los commits, licencias y cambios locales constan en
`src/renderer/vendor/sources.json`; las licencias se incluyen en el paquete.
`pnpm run build:math-styles` regenera la hoja aislada usando el generador de Inkdrop.
La dependencia opcional de KaTeX del parser se unifica con la versión revisada
del host: sólo consume `renderToString`, y evita distribuir la copia vulnerable
0.16 de `micromark-extension-math` (GHSA-238p-pmpm-9mq7).

Los diagramas conservan controles, pantalla completa, pinch/zoom, arrastre,
teclado y colores de los tokens oficiales. En línea, Inkdrop sólo habilita zoom
cuando el diagrama se reduce para caber; en pantalla completa siempre puede
ampliarse. Pele cubre las 33 familias de las muestras del repositorio de Inkdrop;
su layout no promete equivalencia geométrica con Mermaid.js ni versiones futuras.
No se ejecutan directivas de JavaScript ni se cargan imágenes remotas del diagrama.

Las tareas GFM del preview son controles accesibles: cambian sólo el carácter del
marcador correspondiente en el Markdown, actualizan CodeMirror y entran en el
autoguardado. Se conserva el cursor con cambios mínimos y el cambio admite deshacer.
Los callbacks de un preview desactualizado no sobreescriben texto nuevo. Las notas
de la papelera permanecen de sólo lectura; el código con apariencia de tarea no
se interpreta como una casilla editable.

Las cinco alertas GFM (`NOTE`, `TIP`, `IMPORTANT`, `WARNING`, `CAUTION`) usan las
clases `.gfm-alert` y los tokens `--gfm-alert-*` oficiales de Inkdrop, con título
e icono en el preview y marcadores/barras del mismo color en CodeMirror. Un
transformador del AST elimina sólo la línea de control del render; conserva
el Markdown almacenado y las posiciones originales del contenido, también con
CRLF. Las tareas dentro de alertas siguen siendo editables y se autoguardan.
El editor decora sólo bloques visibles; no altera medidas, cursor ni historial.
Las alertas requieren un marcador completo al inicio de una cita, en su propia
línea. Código, marcadores escapados y marcadores posteriores del mismo nivel
permanecen literales. InkNote admite alertas anidadas con `> > [!TIP]` y dentro
de listas, según la referencia visual solicitada. Esta es una adaptación de
InkNote: la [guía pública de Inkdrop](https://docs.inkdrop.app/writing/basic-writing-and-formatting-syntax#alerts)
indica que las alertas no se pueden anidar. La barra continua conserva el color
de la cita exterior y cada marcador interior usa el color de su propia alerta.
Las citas ordinarias usan `--md-blockquote-border-color`.

El menú `/` usa las secciones, iconos SVG y detalles de sintaxis de la API de
[autocompletado de CodeMirror](https://codemirror.net/docs/ref/#autocomplete.CompletionConfig).
Agrupa formato básico, alertas e inserción; conserva los identificadores de los
comandos existentes. CodeMirror mantiene filtrado, teclado, selección y ubicación
del popup. Los snippets continúan los prefijos de cita para insertar alertas
anidadas sin perder su contexto. El menú usa la fuente de la interfaz y los
[tokens oficiales de Inkdrop](https://github.com/inkdropapp/css/blob/main/syntax.css)
`--editor-tooltip-*` y `--editor-completion-*`; los cinco iconos de alerta comparten
`--gfm-alert-*` con el preview. No ejecuta HTML de las notas ni monta raíces React
por opción. Los SVG estáticos proceden de Lucide e incluyen su licencia.

`scripts/smoke-editor-decorations.mjs`, integrado en la prueba nativa de escritorio,
verifica los siete temas con un perfil temporal: tipografía, contraste WCAG AA,
grupos, iconos, teclado, ratón, deshacer y colores de alertas anidadas. Las capturas
y medidas se guardan como evidencia fuera de los archivos versionados.

Vite transpila TSX con el runtime JSX automático configurado en TypeScript.
El renderer usa el soporte nativo de Vite, sin el plugin de React Fast Refresh
que inyecta un preámbulo inline. Los cambios de componentes recargan la página
en desarrollo; los estilos usan el HMR de Vite. La política `script-src 'self'`
se conserva tanto en desarrollo como en producción.

`index.html` carga primero `renderer-startup.ts`, un módulo mínimo que importa
`renderer.tsx` de forma asíncrona y captura fallos anteriores al montaje de React.
Esto corrige el montaje vacío reproducido en el arranque frío de Electron con
el entry estático de desarrollo; no se añade una recarga automática ni un retraso.
La CSP de estilos de desarrollo usa `unsafe-inline` para HMR sin mezclar un
nonce, porque esa mezcla hace que el navegador ignore `unsafe-inline`.
Producción conserva hojas locales y nonce para los elementos de estilo dinámicos.
`style-src-attr 'unsafe-inline'` permite las medidas que KaTeX y Pele generan
en atributos de estilo; no autoriza scripts inline ni HTML crudo de las notas.

`pnpm run test:desktop` arranca Forge y Electron con un perfil temporal, sin
mocks de preload o IPC. Comprueba el primer montaje, CSS aplicado, escritura
SQLite sin guardado manual, metadata, tareas y deshacer, scroll bidireccional,
última edición al cerrar, preferencias persistidas tras recargar y CSP.
También verifica fuentes de math, Mermaid con pinch/pan/reset, iconos de
notebooks, contadores visibles, Detail y breadcrumbs. La opción
`--notes-database=/ruta/a/base.sqlite` revisa notas existentes mediante copias
en el perfil temporal; abre la base original exclusivamente en modo lectura.
`pnpm run test:desktop:package` comprueba el paquete nativo previamente construido.
La prueba incluye los siete temas, protocolo de recursos instalados, CSS personal
con recarga, imágenes importadas y pegadas, tamaños Marp, plantillas, búsquedas
calificadas y fijado. `pnpm run test:desktop --catalog` añade una prueba con red:
consulta el catálogo público e instala y activa un tema desde Preferencias.
Las descargas usan `fetch` de Node en main, con redirecciones HTTPS validadas;
el modo manual de `net.fetch` cancela la redirección del tarball en esta versión
de Electron. Los temas y notas de prueba sólo se escriben en perfiles temporales.
El cliente `puppeteer-core` es sólo de desarrollo y usa Electron existente;
no descarga ni distribuye otro navegador. Estas pruebas necesitan un escritorio
gráfico disponible y cierran únicamente sus procesos temporales.

El contrato de layouts conserva los nombres, orden y componentes publicados
por Inkdrop:

| Layout                  | Componentes                                                         | Columnas documentadas |
| ----------------------- | ------------------------------------------------------------------- | --------------------- |
| `main:full`             | `ModalLayout`, `SideBarLayout`, `NoteListBarLayout`, `EditorLayout` | 3                     |
| `main:slim`             | `ModalLayout`, `NoteListBarLayout`, `EditorLayout`                  | 2                     |
| `main:distraction-free` | `ModalLayout`, `EditorLayout`                                       | editor solamente      |

El estado conserva el par publicado por Inkdrop: `sidebarVisible` y
`distractionFreeEnabled`. InkNote añade una política de ajuste basada en el
espacio disponible: oculta primero la biblioteca y después alterna lista y
editor, manteniendo 320 px para el documento. La biblioteca puede abrirse como
panel superpuesto. El editor ofrece modos editar, split y preview, con proporción
ajustable entre 20% y 80%.

`@inkdropapp/css` no publica tamaños de sidebar, lista o editor ni asigna sus
breakpoints a estos modos. Sus únicos límites disponibles para esta base son
`--page-min-width: 320px` y los tokens generales de utilities: mobile 320px,
tablet 768px, computer 992px, monitor grande 1200px y widescreen 1920px. Se
importan como tokens. Los anchos iniciales de 220 px para biblioteca y 300 px
para lista son decisiones de InkNote basadas en las referencias, no medidas
publicadas por Inkdrop. Se ajustan por arrastre o teclado y se persisten.
El header del documento se adapta mediante una container query de 480 px;
también es una regla propia de InkNote.

## Editor: posición, ajuste y barras

- **Volver al mismo sitio.** `localStorage` guarda la nota abierta y, por nota, la
  selección y la primera línea visible (posición en el documento y desplazamiento
  dentro de ella). No se guardan píxeles, que cambian con la ventana, la letra o el
  ajuste. Se recuerdan las 200 notas más recientes.
- **Ajuste de línea.** «Todas las líneas» parte todo. «Solo prosa» mantiene enteros
  código y tablas. «Sin ajuste en el bloque del cursor» mantiene entero solo el
  bloque que se edita, para que una tabla ancha no desplace toda la nota.
- **Barras.** Ocultar la barra superior no quita funciones: el formato flota sobre la
  selección y los tamaños de imagen, sobre la imagen.
- **Buscar.** `search-panel.ts` sustituye el formulario de CodeMirror por una tarjeta
  flotante. Las búsquedas y los comandos siguen siendo los de CodeMirror.
- **Estado del guardado.** Solo aparece en la barra inferior.

## Tokens y desarrollo de temas

`src/index.css` consume directamente la fuente MIT `@inkdropapp/css` en el
orden exigido: `layers`, `reset`, `tokens`, `utilities`, `ui`, `status`,
`task-progress`, `tags`, `syntax` y `markdown`. Sus capas preservan la precedencia de Inkdrop.
El shell usa variables semánticas de `ui.css`, incluidas
`--sidebar-*`, `--note-list-bar-*`, `--editor-*`, `--input-*`,
`--button-*`, `--text-color` y `--border-color`. Los temas eligen sus valores
desde las primitivas publicadas por Inkdrop.
Los tokens de estado, progreso y tags quedan disponibles con
`--note-status-*`, `--task-progress-view-*` y `--tag-*`.

Los paquetes `themes/inknote-light` y `themes/inknote-dark` siguen el manifest
de tema unificado de Inkdrop 6: `theme: true`, `themeAppearance`, las tres
hojas `ui.css`, `syntax.css` y `preview.css`, y
`prepublishOnly: generate-palette`. Cada tema define sus overrides en
`theme.ui`, `theme.syntax` y `theme.preview`, sobre las subcapas base oficiales.
El catálogo valida los manifests y respeta el orden de `styleSheets`, incluido
un archivo de tokens o paleta compartida antes de las tres áreas. Incluye los
temas oficiales Solarized Light/Dark y Kanagawa Wave/Dragon/Lotus, con origen,
revisión y hashes en `themes/upstream-sources.json`. Sus fuentes se conservan;
sólo se añade un LF final a los JSON de paletas. Por eso el formateador excluye
esos cinco paquetes, y una prueba comprueba sus hashes contra las fuentes.

ThemeManager precarga todas las hojas sin aplicarlas y cambia el paquete de
forma atómica. `onDidChangeActiveThemes` se emite después de cargar las hojas;
Mermaid vuelve a renderizar con los colores efectivos. Una carga fallida
mantiene el tema anterior y cancela selecciones pendientes obsoletas.

El corrector de contraste compara el texto con las superficies donde realmente
se pinta. En el editor incluye selección con foco y sin foco, línea activa y
código en línea. La capa de selección de CodeMirror usa los tokens públicos del
tema con la especificidad de su componente, para evitar su fondo claro por
defecto en temas oscuros. Las filas activas de biblioteca, notas y Preferencias
resuelven texto y etiquetas por contexto: un único color no siempre puede servir
en una fila amarilla y un panel oscuro. Editor y preview comparten los tokens
`--gfm-alert-*` también en temas que declaran colores directos para sus títulos.

Los colores modernos que `getComputedStyle()` conserva como `color(srgb ...)`,
P3 u `oklch()` se convierten a sRGB con un canvas de un píxel, creado sólo si hace
falta durante el cambio de tema. No se añade trabajo al escribir o seleccionar.
`scripts/smoke-theme-selection.mjs` mide contraste sobre las capas realmente
pintadas, con selección total, parcial y múltiple, pérdida de foco y cambios de
tema en vivo. Admite `--theme-directory=<userData>/themes` para probar copias de
los CSS instalados en un perfil aislado; no copia notas ni preferencias del
usuario. La prueba por defecto incluye los siete temas y un paquete de regresión
con `color-mix()`, `oklch()` y P3. Las capturas y medidas quedan en los artefactos
de QA.

Preferencias consulta el catálogo público de Inkdrop mediante las rutas v2 y
la cabecera de versión que usa su IPM. Permite instalar temas unificados de
Inkdrop 6 e importar carpetas descargadas. Los paquetes se guardan bajo
`<userData>/themes`, sin ejecutar scripts ni instalar sus dependencias. La
importación rechaza enlaces de archivos, rutas que escapan del paquete,
archivos excesivos, CSS remoto y paquetes v5. El protocolo restringido
`inknote-asset:` sirve únicamente CSS, fuentes e imágenes permitidas.
El catálogo depende de un servicio externo: si no responde, la interfaz
muestra el error y ofrece reintentar o importar una carpeta local.

`<userData>/styles.css` sobreescribe el tema después de sus hojas. El editor
de Preferencias guarda automáticamente CSS válido; conserva el borrador si
hay errores y lo incluye en el protocolo de cierre. Un watcher recarga cambios
externos. No se ejecuta JavaScript de temas o de estilos.

CodeMirror mapea tags Lezer a las clases públicas `.tok-*`. El preview usa
`.mde-preview-container` y `.mde-preview`, con variables `--mde-preview-*`.
`react-markdown` construye elementos React y omite HTML de notas; GFM añade
tablas, tareas y tachado. Las imágenes externas no se solicitan automáticamente.
Los enlaces HTTP/HTTPS sólo se abren por clic mediante un IPC validado; URLs
con credenciales y otros protocolos se rechazan.

El helper declara su propia línea `@inkdropapp/css` 0.9.x para resolver una
paleta, mientras el renderer consume 0.10.4 directamente. Por eso el
`palette.json` es el artefacto de desarrollo compatible que produce la
herramienta oficial, no una afirmación de identidad byte a byte con los tokens
del shell.

Con Node 24 o superior, los comandos se ejecutan desde el paquete de tema, no
desde la raíz de InkNote:

```sh
cd themes/inknote-light
npx dev-server
npx generate-palette
```

En Windows, la guía oficial de Inkdrop exige WSL para `dev-server`. Puppeteer
permanece aislado en esos paquetes porque lo necesita el generador de paleta;
no forma parte de la aplicación distribuida. `generate-palette` requiere que
Puppeteer tenga un navegador Chromium disponible: la instalación local intenta
obtenerlo, y si esa descarga falla por red se debe instalar o configurar un
ejecutable compatible antes de correr el comando. Los workflows omiten esa
descarga porque no generan paletas.

## Módulos y extensiones

ModuleRegistry registra módulos de confianza antes del arranque, los activa en
orden y los desactiva en orden inverso. Si falla una activación, limpia los
módulos ya activos.

Módulos actuales:

- core.config: carga definiciones tipadas y config.json.
- core.appearance: expone preferencias y nonce de estilos por IPC validado.
- core.themes: catálogo, importación, eliminación y estilos personales.
- core.images: importación validada de imágenes y archivos locales gestionados.
- core.links: abre enlaces web permitidos mediante el navegador del sistema.
- core.notes: abre SQLite, crea comandos e IPC de notas y biblioteca, y arranca
  respaldos, sincronización, API local y mantenimiento.

Los plugins de terceros tienen dos modos. Si hay plugins activados al arrancar,
la ventana principal se crea con `nodeIntegration`, sin `contextIsolation` ni
sandbox, y sin `app.enableSandbox()`, como en Inkdrop. El renderer instala los
módulos del host (`inkdrop`, `event-kit`, React y `@codemirror/*`) con un parche
de `Module._load` y carga cada plugin con `Module.createRequire` desde su
carpeta. Cada plugin recibe un entorno `inkdrop` propio sobre registros
compartidos: comandos, configuración, editor, menú contextual y renderer del
preview. Cambiar el primer o el último plugin pide reiniciar. Sin plugins
activados, la ventana sigue aislada y los plugins (si se activan sin reiniciar)
se ejecutan en un iframe con `sandbox="allow-scripts"` y una CSP sin red.

El catálogo de plugins usa la API v2 de Inkdrop. Las dependencias de npm se
resuelven con `semver` contra registry.npmjs.org, se verifican con SHA-512 y se
extraen en `node_modules` anidados sin ejecutar scripts. Los archivos del
plugin con `"use babel"` o sintaxis de módulos se convierten a CommonJS con
sucrase al instalar. Todo se extrae en una carpeta temporal y solo reemplaza la
copia anterior si la instalación termina bien.

Los componentes visuales usan el mismo `UiRegistry` que los módulos internos.
Cada plugin registra con el propietario `plugin:<nombre>` y, al detenerse, se
quitan sus componentes. InkNote registra `Dialog`, `Modal` y `Button` con el
marcado de Inkdrop 6 (`.modal-container` > `.modal-content`, `.ui.button`) y
los estiliza con las variables de tema de Inkdrop. Cada layout y cada bloque de
código de un plugin tiene su error boundary. La barra lateral y el editor llevan
también algunas clases de Inkdrop (`sidebar-menu-book-list-item`, `editor`)
que plugins como narrow-book y narrow-tag buscan.

Además del registro de componentes, los plugins disponen de:

- **`layouts.insertComponentToLayoutBefore/After`.** Lo que se coloca junto al editor
  o la vista previa aparece como panel lateral (`mde-side`), por ejemplo sidetoc.
- **`markdownRenderer.embeddings`.** Un enlace solo en su párrafo muestra lo que
  ofrece el plugin, por ejemplo embed-x y embed-youtube.
- **`CustomNoteListItemView`.** Sustituye el aspecto de cada fila de la lista, con las
  piezas de Inkdrop (`note-list-components.tsx`), por ejemplo simple-note-list. La
  selección, el arrastre y los menús siguen siendo de InkNote.
- **`themes`** y **`editor.linkFormatsConfig`.**

`foldGutter()` no hace nada para un plugin, porque el editor ya dibuja esas flechas.
Un paquete con `"type": "module"` se convierte entero a CommonJS al instalarlo, o al
cargarlo si ya estaba instalado.

El catálogo de Inkdrop responde de diez en diez y mezcla temas y plugins de Inkdrop 5.
InkNote lo lee completo, de tres en tres páginas y con reintentos, lo guarda 10 minutos y muestra solo los compatibles, por
páginas. Si hay una versión posterior a la instalada, ofrece actualizarla.

El renderer tiene un registro de componentes React de confianza y contribuciones
a los layouts publicados por Inkdrop. Las altas devuelven Disposable y sólo el
propietario puede eliminar una contribución. El botón de elegir plantilla usa
este registro. Las extensiones se aíslan con un error boundary; no se evalúan
archivos JavaScript descargados del catálogo de temas.

## Organización, búsqueda, plantillas e imágenes

Las notas nuevas empiezan en `none` (Sin estado); los estados ya guardados se
conservan. Todas las notas, los notebooks y las etiquetas ocultan `completed` y
`dropped`, también en sus contadores. Las búsquedas sí las encuentran y cada
estado sigue accesible en la biblioteca. El menú contextual permite crear subnotebooks, abrir Detail
y cambiar iconos. Las notas se fijan desde el menú contextual o con P cuando
la fila tiene foco; Mod-J abre las acciones del editor.

La búsqueda distingue filtro de vista y búsqueda global. Acepta `book:`,
`tag:`, `status:`, `title:` y `body:`, frases entre comillas y exclusiones `-`.
Los términos se combinan con AND y los valores se enlazan como parámetros SQL;
las búsquedas de texto usan FTS5 y no realizan coincidencias por subcadena.
No se admiten consultas formadas sólo por exclusiones. Listado y contador
comparten el compilador de búsqueda. Mod-Shift-F filtra la vista;
Mod-Alt-Shift-F busca globalmente y Escape limpia el filtro.

Una nota vacía ofrece un selector de plantillas con búsqueda, navegación por
teclado y preview. Mod-T lo abre. Las plantillas personales se almacenan como
notas con `isTemplate`; el selector pagina los resultados. El parser YAML
procesa `_template` sin aliases y conserva otro frontmatter. Aplica título,
notebook local, etiquetas y estado; no borra etiquetas o estados ya elegidos.
La fecha usa los marcadores documentados (`%Y`, `%m`, `%d`, `%H`, `%M`, `%A`,
etc.) y `{% uuid %}` genera identificadores. No es un intérprete Liquid general.
Los blockquotes de instrucciones con encabezado `!` se omiten al generar la nota.
Se incluye el ejemplo Daily Report publicado en la guía, adaptado sin notebook
fijo; el resto de la biblioteca privada de plantillas de Inkdrop no se inventa.
Personalizar el ejemplo crea una plantilla propia y conserva el original.

El editor importa, pega o recibe por arrastre PNG, JPEG, GIF, WebP, SVG, HEIC y
HEIF. Los SVG se reconstruyen sin contenido activo y HEIC se convierte a JPEG con
`sips`, por lo que sólo se admite en macOS. Se limitan a 10 MiB y 16 megapíxeles
antes de decodificar; se validan en main y se almacenan
por hash bajo `<userData>/images`. Markdown sólo renderiza estas URLs gestionadas;
las imágenes remotas solo se
solicitan si el usuario las permite para una nota o en Preferencias, siempre por HTTPS y sin
enviar la página de origen. Los archivos se guardan junto al
perfil y todavía no tienen transporte de sincronización remota.
La sintaxis Marp de alt admite `width:`, `height:`, `w:` y `h:`, números en px
y las unidades documentadas. Con el cursor dentro de una imagen, la toolbar
ofrece Automático, 30 %, 50 % y 100 %. El cambio conserva deshacer, actualiza
el Markdown y el preview y se guarda automáticamente.

## Respaldo, restauración y exportación

Preferencias permite elegir una carpeta fuera del perfil. InkNote escribe en una
subcarpeta `InkNote Backup`:

```text
InkNote Backup/
  state/manifest.json     estado actual: qué archivos lo forman y su SHA-256
  state/copies/*.json     un manifiesto por día, hasta 14 días
  data/notes              un JSON por nota, revisión y contenido
  data/notebooks, images  notebooks e imágenes
  _deleted/notes          notas en la papelera
```

- **Escritura segura:** los archivos nuevos se escriben antes de cambiar el
  manifiesto de forma atómica. Un fallo deja legible la última copia.
- **Copias por día:** el primer cambio de cada día guarda el manifiesto anterior.
  Solo ocupan lo que cambió, porque comparten archivos. «Respaldar ahora» también
  deja una copia. Un archivo se borra cuando ningún manifiesto lo usa.
- **Misma carpeta, mismo respaldo:** elegir de nuevo la ubicación continúa el
  respaldo propio. El de otro perfil no se toca.
- **Comprobar** relee cada archivo, copias incluidas, y compara su contenido con el
  checksum.
- **Fallos:** se distingue carpeta ausente, falta de permiso y disco lleno, y se
  reintenta cada 30 segundos.

Restaurar mezcla la biblioteca sin sobrescribir notas locales diferentes: los
conflictos generan copias recuperadas, y `backup_recoveries` evita duplicarlas al
restaurar otra vez. Los respaldos del formato 1 siguen siendo legibles.

**Exportar** crea Markdown con adjuntos, HTML o PDF. **Compartir** usa la misma
conversión sin elegir un archivo: el menú de macOS (texto o PDF), copiar con
formato, copiar Markdown o copiar el enlace `inknote://`. El PDF compartido vive en
una carpeta temporal hasta el siguiente uso o hasta cerrar la app.

La importación se ejecuta en main y guarda todo en una sola transacción. Solo lee
imágenes dentro de la carpeta elegida y convierte HTML y ENML sin ejecutar su
contenido.

## Seguridad

- Sin plugins activados: `contextIsolation`, sandbox y `webSecurity`, sin Node en la
  ventana. Con plugins, la ventana principal tiene Node, como Inkdrop: un plugin
  puede leer tus archivos y usar la red. Preferencias lo advierte.
- Sin ventanas emergentes ni navegación. Permisos de Electron denegados.
- El IPC valida emisor, marco principal, entrada y salida.
- La CSP solo admite scripts propios y hojas de estilo con nonce.
- `frame-src` admite dos orígenes: el iframe aislado de plugins y
  `https://em.ink.md`, la página que usan los plugins de incrustación (X, YouTube).
  Lo que esa página muestra dentro conserva su propia CSP. Un plugin aislado no
  puede cargarla, porque podría usar la dirección para sacar notas.
- Las notas no pasan por un parser de HTML crudo.
- Zod usa `jitless: true`: no genera código bajo la CSP.
- Los fuses desactivan `RunAsNode`, `NODE_OPTIONS` y los argumentos de inspección;
  ASAR valida su integridad.
- Contraseñas, claves y tokens se cifran con el llavero. `ai.log` no guarda el texto
  de las notas.

La red solo se usa para lo que el usuario activa: sincronización, IA, catálogos de
temas y plugins, imágenes remotas, incrustaciones, títulos de enlaces, GitHub y el
aviso de versiones nuevas.

## Distribución

La identidad visual utiliza los PNG, ICO e ICNS suministrados en `assets`.
Forge incorpora el ICNS en macOS y el ICO en los ejecutables de Windows;
Squirrel aplica el ICO a Setup y Update. Al arrancar la app instalada, el icono
de Aplicaciones instaladas se registra con el ejecutable local para funcionar
sin descargas externas.
Linux instala el PNG de 512 px y su entrada desktop. El PNG principal se
distribuye también como recurso local para ventana, Dock y panel Acerca de;
el renderer usa los tamaños de 32/64 px para favicon y marca de la aplicación.

Electron Forge empaqueta la aplicación. Los makers de Forge generan Windows y
Linux; macOS empaqueta la app con Forge y crea un DMG UDZO con
`diskutil image create from`, o `hdiutil` cuando la API nueva no existe.
El volumen contiene `InkNote.app` y el acceso a `/Applications`. La firma se
aplica después de modificar plist, fuses y metadatos ASAR; se comprueba antes
de crear la imagen. Cada DMG incluye un archivo SHA-256.
Forge verifica las descargas y los archivos cacheados con los checksums
oficiales incluidos en la dependencia Electron instalada. La verificación
SHA-256 sigue activa sin exigir una consulta adicional a GitHub para obtener
el archivo de sumas.

| Plataforma | Arquitectura | Formato            | Script                  |
| ---------- | ------------ | ------------------ | ----------------------- |
| macOS      | arm64        | DMG                | pnpm run make:mac:arm64 |
| macOS      | x64          | DMG                | pnpm run make:mac:x64   |
| Windows    | x64          | Squirrel Setup.exe | pnpm run make:win:x64   |
| Linux      | x64          | DEB y RPM          | pnpm run make:linux:x64 |

El workflow de calidad corre en PR y main. Valida lockfile, audit de
high/critical, lint, tipos, tests y package. El workflow de instaladores sólo
corre manualmente o en tags v*, y también ejecuta audit, lint, tipos y tests
antes de usar builders nativos para ARM macOS, Intel macOS, Windows y Linux.
Las acciones de GitHub están fijadas a commits. El workflow monta y copia el
DMG a una carpeta temporal, instala Setup en Windows, DEB mediante apt en
Ubuntu y RPM mediante dnf en Fedora 44. Cada instalación inicia la aplicación
con un perfil temporal y ejecuta las pruebas reales del editor. No se desactiva
el sandbox para ejecutar estas pruebas.

En Ubuntu, `scripts/setup-ubuntu-ci.sh` instala las bibliotecas del runtime con
una lista de réplicas: kernel.org, Azure y el archivo de Canonical. Cada una falló en
los runners en algún momento, así que apt prueba la siguiente y siempre comprueba la
firma de Ubuntu. apt usa IPv4 porque los runners no tienen ruta IPv6. La configuración
temporal se comparte con la instalación del DEB. El workflow de calidad comprueba
ese acceso antes de crear un tag de publicación.

Los tags `vX.Y.Z` deben coincidir con `package.json`. El job de versión rechaza
desajustes antes de construir. Tras pasar los cuatro destinos, el job de
publicación reúne cinco descargas con nombres que incluyen versión, plataforma
y arquitectura y genera `SHA256SUMS`. Sólo ese job recibe `contents: write`.
Usa el `GITHUB_TOKEN` de Actions y GitHub CLI; no necesita un PAT ni certificados
de pago. Una release permanece como borrador hasta comprobar los archivos
subidos, sus tamaños y los digests que devuelve GitHub. No reemplaza versiones
públicas ni publica si el tag cambió durante los builds. Los builds manuales
guardan artefactos sin publicar. `pnpm release` crea un tag local desde `main`
limpio y sincronizado; su push activa la distribución automática.

`Publish release` corre desde las herramientas de la rama principal tras
`Build installers`, o mediante recuperación explícita. Comprueba que el run sea
un push de tag del mismo repositorio, que hayan pasado versión y los cuatro
destinos, y que el commit probado siga siendo el destino del tag. Lee metadata
desde ese commit y descarga únicamente sus artefactos a una carpeta temporal
fuera del checkout; no ejecuta contenido del build. Así se puede corregir el
publicador sin reconstruir los binarios ni mover tags. El ID del borrador se
obtiene directamente de la respuesta de creación de GitHub; la recuperación
admite un ID existente y comprueba que pertenezca al mismo tag. La publicación
y verificación de archivos usan ese ID, conservando las restricciones contra
reemplazar versiones públicas. Sólo este workflow tiene escritura de contenidos
y lectura de artefactos.

Los DMG locales usan firma ad hoc, sin Team ID ni runtime endurecido. No son
distribuciones notarizadas. `INKNOTE_MAC_SIGN_IDENTITY` permite usar Developer
ID Application con runtime endurecido; `INKNOTE_MAC_NOTARY_PROFILE` selecciona
credenciales ya guardadas en el llavero. `INKNOTE_REQUIRE_SIGNING=1` impide
generar una distribución sin identidad real. La validación local de firma no
equivale a aprobación de Gatekeeper. Las releases públicas actuales son gratuitas:
macOS usa firma ad hoc sin notarización y Windows no usa Authenticode. Pueden
requerir autorización local ante Gatekeeper o SmartScreen; no se promete omitir
esos controles sin certificados. La licencia MIT declarada en `package.json` se
incluye como `LICENSE` en los recursos de la app. Android queda para una entrega
posterior con una implementación móvil; Electron no genera paquetes Android.

Fuentes: [firma macOS de Forge](https://www.electronforge.io/guides/code-signing/code-signing-macos),
[notarización de Apple](https://developer.apple.com/documentation/security/resolving-common-notarization-issues),
[instalación Squirrel](https://github.com/Squirrel/Squirrel.Windows/blob/develop/docs/using/install-process.md)
y [Electron en CI sin pantalla](https://www.electronjs.org/docs/latest/tutorial/testing-on-headless-ci).

## Comandos

```sh
pnpm run lint
pnpm run typecheck
pnpm test
pnpm run verify
pnpm run test:desktop
pnpm run test:desktop:audit
pnpm run test:desktop:daily
pnpm run test:desktop:plugins
pnpm run build
pnpm run test:desktop:package
pnpm run make:mac:arm64
pnpm run make:mac:x64
pnpm run make:win:x64
pnpm run make:linux:x64

cd themes/inknote-light && npx dev-server
cd themes/inknote-light && npx generate-palette
```

pnpm se fija en 11.25.0. La instalación usa el lockfile y permite únicamente
los builds revisados de Electron, electron-winstaller y Puppeteer. Puppeteer
se aprueba sólo para generar palettes en los paquetes de temas.

La auditoría del 2026-11-11 no reporta vulnerabilidades conocidas. Los avisos de
`glob` y `minimatch` se corrigen con overrides acotados a ASAR 4.3.1, conservando
las versiones de callback que utilizan otras herramientas. La instalación y el
arranque de los paquetes comprueban la compatibilidad de estas actualizaciones
antes de publicar. El gate sigue bloqueando vulnerabilidades high/critical.

## Límites de la siguiente entrega

- Instalar actualizaciones sin pasos manuales exige firmar los instaladores.
- No hay enlace público de lectura: compartir es local.
- De la API de Inkdrop faltan los fragmentos de búsqueda y las notas compartidas en
  las vistas de lista propias. Existen, pero no muestran nada.
- No hay aplicación móvil.

El inventario completo está en [implementations.md](implementations.md).

## Fuentes

- Inkdrop, [gestor de temas](https://developers.inkdrop.app/modules/theme-manager), [extender la UI](https://developers.inkdrop.app/guides/extend-the-ui) y [ajustes CSS](https://developers.inkdrop.app/guides/style-tweaks).
- Inkdrop, [imágenes Marp](https://docs.inkdrop.app/reference/resize-images), [plantillas](https://docs.inkdrop.app/reference/note-templates), [búsqueda](https://docs.inkdrop.app/reference/search-and-filter-notes), [estados](https://docs.inkdrop.app/reference/note-statuses) y [fijado](https://docs.inkdrop.app/reference/pin-notes-to-top).
- Inkdrop, [catálogo público](https://my.inkdrop.app/plugins/theme) y [cliente IPM v2](https://github.com/inkdropapp/ipm/blob/main/src/registry.ts).
- [node-tar](https://isaacs.github.io/node-tar/) y [YAML](https://eemeli.org/yaml/).

- Inkdrop, [base local y flujo de sync](https://developers.inkdrop.app/guides/access-the-local-database), [Flux](https://developers.inkdrop.app/guides/flux-architecture), [configuración](https://developers.inkdrop.app/modules/config), [comandos](https://developers.inkdrop.app/modules/command-registry), [Environment](https://developers.inkdrop.app/modules/environment) y [lifecycle de paquetes](https://developers.inkdrop.app/modules/package-manager).
- Inkdrop, [layouts](https://developers.inkdrop.app/states/layouts), [estado mainLayout](https://developers.inkdrop.app/states/main-layout) y [creación de temas](https://developers.inkdrop.app/guides/create-a-theme).
- Inkdrop CSS: [layers](https://github.com/inkdropapp/css/blob/main/layers.css), [tokens](https://github.com/inkdropapp/css/blob/main/tokens.css), [utilities](https://github.com/inkdropapp/css/blob/main/utilities.css), [UI](https://github.com/inkdropapp/css/blob/main/ui.css), [status](https://github.com/inkdropapp/css/blob/main/status.css), [tags](https://github.com/inkdropapp/css/blob/main/tags.css) y [task progress](https://github.com/inkdropapp/css/blob/main/task-progress.css).
- Inkdrop, [template de tema de ipm](https://github.com/inkdropapp/ipm-cli/tree/main/templates/theme) y [theme-dev-helpers](https://github.com/inkdropapp/theme-dev-helpers).
- Inkdrop, [formatos y arquitecturas de instalación](https://docs.inkdrop.app/start-guide).
- API docs de Inkdrop: [flujo Flux fuente](https://github.com/inkdropapp/api-docs/blob/2f7bae8a656b439c6226ed060de89e9cf76c18aa/src/app/guides/flux-architecture/page.mdx) y [base local fuente](https://github.com/inkdropapp/api-docs/blob/2f7bae8a656b439c6226ed060de89e9cf76c18aa/src/app/guides/access-the-local-database/page.mdx).
- Electron, [seguridad](https://www.electronjs.org/docs/latest/tutorial/security/).
- Zod, [validación sin compilación dinámica bajo CSP](https://zod.dev/compile#content-security-policy).
- [React Markdown](https://github.com/remarkjs/react-markdown) y [Lucide](https://github.com/lucide-icons/lucide).
- Inkdrop, [organización de notebooks, Detail y contadores](https://docs.inkdrop.app/reference/organize-notebooks), [atajos](https://docs.inkdrop.app/reference/key-customizations) y [comandos](https://developers.inkdrop.app/guides/list-of-commands).
- Inkdrop, [renderer Mermaid](https://github.com/inkdropapp/mermaid/tree/3ab64f2f470de0be11119d816d032902c12a23e7/packages/mermaid) y [renderer Math](https://github.com/inkdropapp/inkdrop-math/tree/dd3cc053b73d7f5abf2bc9b49e7273948a9ee94f/packages/math).
- KaTeX, [opciones y trust](https://katex.org/docs/options), y CodeMirror, [búsqueda](https://github.com/codemirror/search).
- Electron Forge, [CLI](https://www.electronforge.io/cli), [Squirrel.Windows](https://www.electronforge.io/config/makers/squirrel.windows), [DEB](https://www.electronforge.io/config/makers/deb) y [RPM](https://www.electronforge.io/config/makers/rpm).
- npm audit, [advisory de minimatch](https://github.com/advisories/GHSA-g3hv-75wg-m249) y [advisory de glob](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4).
