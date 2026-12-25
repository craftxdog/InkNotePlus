# Historial de versiones

## Sin publicar

### Corregido

- Si el llavero falla al abrir InkNote, Preferencias ofrece **Reiniciar InkNote**. Antes
  se reintentaba al despertar el equipo, pero Electron recuerda el fallo hasta que se
  cierra la app y el servidor local no llegaba a arrancar.

## 2.0.0 — 2026-12-22

### Añadido

- Compartir la nota abierta sin exportarla: menú de macOS (texto o PDF), copiar con
  formato, copiar Markdown y copiar el enlace.
- Respaldos con una copia por día durante 14 días, comprobación de integridad y acceso a
  la carpeta desde Preferencias.
- «Ver todas» en Etiquetas: la barra lateral muestra las 8 más usadas y un panel ofrece
  el resto con búsqueda y orden.
- Buscador nuevo en la nota: tarjeta flotante con contador, mayúsculas, palabra completa,
  expresiones regulares y reemplazo.
- MCP: `edit_note`, `append_to_note`, recursos, modo de solo lectura y conexión con un
  botón para Cursor, Windsurf y Gemini CLI.
- Actualización de plugins desde el catálogo.
- Preferencias: cuántas etiquetas se muestran, tablas partidas o enteras, buscador
  flotante o fijo, fondo desenfocado, botón Compartir, historial de versiones
  (equilibrado, amplio o completo), color de acento, densidad de la lista, modo enfoque, cursor sin
  parpadeo, anchura de lectura, reducir animaciones, barra de estado con tiempo de
  lectura y volver a la última nota.

### Cambiado

- `pnpm start` usa un perfil propio y puede convivir con la app instalada.
- El historial guarda todas las versiones de las últimas 24 horas, una por hora hasta 30
  días y una por día después. **La primera vez se borran las versiones intermedias
  antiguas** y la base se compacta.
- Las tablas se parten al ajustar líneas, salvo la que estás editando.
- Ventanas, menús y campos de búsqueda con un aspecto común.
- Barra lateral y lista con filas redondeadas, cabecera de la nota más clara y pantallas
  vacías que explican por qué lo están y qué puedes hacer.
- El pie de la barra lateral muestra el estado real de la sincronización y abre sus
  preferencias. Antes decía siempre «Almacenamiento local».

### Corregido

- El avance de tareas cuenta también las que están en citas y en listas numeradas, y no
  las de los bloques de código.
- Las etiquetas de la lista bajan de fila cuando no caben, en vez de cortarse.
- El menú `/` funciona dentro de listas, tareas y citas.
- Volver a una versión anterior ya no descarta todas las preferencias.
- El aviso de autoguardado ya no mueve los botones de vista.
- En macOS, InkNote se abre aunque un asistente de IA mantenga su puente en marcha.
  Antes, pulsar el icono no hacía nada.
- InkNote reabre en la misma nota y línea. También recuerda que estabas en Inbox.
- El catálogo muestra todos los plugins compatibles, no solo los de la primera página.
- Funcionan embed-x, embed-youtube, sidetoc, simple-note-list y mermaid 4.1.
- Una sola flecha de plegado con el plugin code-fold.
- Al ocultar la barra del editor, el formato y el tamaño de imagen siguen disponibles.
- El texto con anchura limitada empieza a la izquierda.
- Volver a elegir la carpeta de respaldo ya no crea otra carpeta.

## 1.10.0 — 2026-12-05

### Añadido

- Logos de lenguaje en los bloques de código (unos 50 lenguajes, de Simple
  Icons).
- Pestañas de categorías en el selector de iconos de notebook.
- Orden de la lista de notas visible bajo el buscador.
- Búsqueda aproximada en los menús de notebooks y etiquetas, como Telescope.
- Títulos de enlaces de GitHub desde su API, también en repositorios privados
  con GitHub conectado.
- Tooltips propios en toda la app, plugins incluidos.
- «Consultar» (Look Up) en el clic derecho sobre texto seleccionado, en macOS.
- Nueva nota en una ventana aparte con Cmd+Shift+N, en el notebook que estás
  viendo. «Abrir nota en una ventana» se queda sin atajo, como en Inkdrop v6.

### Corregido

- El botón Detail ya no tapa el nombre del notebook: flota en el lugar del
  contador, como en Inkdrop v6.
- Mermaid a pantalla completa (plugin): se puede ampliar, arrastrar y cerrar
  con ✕ o Escape; antes los clics iban a la app de debajo.
- `pnpm start` avisa cuando otro InkNote con el mismo perfil está abierto, en
  vez de cerrarse sin decir nada.

## 1.9.0 — 2026-12-05

### Añadido

- Tablas como Inkdrop: Tab y Enter crean columnas y filas y saltan entre
  celdas; la tabla se realinea sola.
- Barra flotante de tabla sobre el cursor: formatear, alinear e insertar o
  quitar filas y columnas. Las filas de tabla ya no se parten.
- Botón para copiar los bloques de código, en el editor y en la vista previa.
- Iconos Lucide y fuente de Inkdrop v6, botón Detail más limpio e **Inbox** (antes
  «Sin notebook») con su propio Detail.
- Barra de formato con resaltado (`<mark>`, Cmd+Shift+H), bloque de código y
  alerta.
- «Conectar con GitHub» en Preferencias › Integraciones, con OAuth: sin pegar
  tokens.
- Integraciones de IA como Inkdrop: proveedor Automático, proveedores
  compatibles con OpenAI, una clave por proveedor (o `<PROVEEDOR>_API_KEY`),
  registro `ai.log` sin el texto de las notas, acciones nuevas del asistente
  y sugerencias manuales, automáticas o desactivadas.

### Corregido

- Los errores del proveedor de IA se explican: clave de Anthropic sin workspace
  y cuenta sin saldo, en vez de «No se pudo contactar con el proveedor».
- Si guardar la clave de IA falla, se avisa y la clave no se pierde; Enter
  también la guarda.

## 1.8.0 — 2026-12-05

### Añadido

- Al enfocar «Añadir etiquetas» se listan tus etiquetas con su color. Se filtran
  mientras escribes y puedes crear una nueva si no existe.
- El selector Editor / Ambos / Vista previa puede ir arriba o como barra vertical
  en el borde derecho (Preferencias › Edición).
- «Conectar con Claude Desktop» en Preferencias › Integraciones. InkNote hace de
  puente (`--mcp-stdio`) y lee la contraseña del llavero, así que la
  configuración de Claude no la guarda. También hay configuraciones para copiar
  para Claude Code, Cursor, Windsurf y VS Code.
- «Explorar catálogo» en Preferencias › Plugins instala plugins del catálogo de
  Inkdrop con sus dependencias de npm. Se probaron vim, code-fold, todo-support,
  insert-date, toc, markdown-emoji y math.
- Los plugins pueden añadir componentes visuales: diálogos, botones en la barra
  del editor y visores a pantalla completa. Funcionan narrow-note, narrow-book,
  narrow-tag, mermaid y transparency.
- El catálogo solo muestra plugins compatibles con Inkdrop 6; los de Inkdrop 5
  explican por qué no se pueden instalar.
- Preferencias con el estilo de Inkdrop: barra lateral con el icono a la
  derecha, Plugins › Instalar como subsección, avisos de ayuda y plugins en
  tarjetas con interruptor, filtro y botón de eliminar.
- Si la ventana falla al dibujarse, por ejemplo por un plugin, aparece una
  pantalla para recargar o desactivar los plugins en vez de una ventana vacía.
- Pruebas de escritorio nuevas: alineación de editor y vista previa
  (`test:desktop:alignment`, incluida en la batería QA) y plugins reales del
  catálogo (`test:desktop:plugins`, necesita red).

### Corregido

- La vista previa se desfasaba una línea (unos 23 px) al desplazar el editor
  por listas anidadas: el borde del elemento anterior ganaba a la letra de la
  fila de lectura.
- La pantalla completa de mermaid dejaba un margen de 16 px arriba y abajo; ahora
  ocupa toda la ventana.
- Un plugin que falla al dibujar un bloque del preview ya no deja la ventana en
  blanco: solo ese bloque muestra un aviso.
- Las dependencias de npm de un plugin se instalan una sola vez, como en npm,
  aunque haya ciclos entre paquetes.
- 1319 pruebas automatizadas, lint y TypeScript aprobados.

### Cambiado

- Con algún plugin activado, los plugins se ejecutan en la ventana con acceso
  completo a Node, como en Inkdrop, en lugar de aislados. Activar o desactivar
  el primer plugin pide reiniciar. Sin plugins, la ventana sigue aislada.
- El botón para mostrar la lista de notas ya no aparece en la barra del editor
  cuando la lista está visible. Solo se muestra en ventanas estrechas, donde la
  lista queda oculta.

## 1.7.0 — 2026-11-20

### Añadido

- En Preferencias › Integraciones puedes limitar lo que ven Claude y otras
  aplicaciones a un notebook (con sus sub-notebooks) o a una etiqueta.
- AppImage para Linux x64 y ARM64 en cada versión. En Ubuntu 24.04 o posterior
  arranca sin el sandbox de Chromium; para conservarlo, usa el paquete `.deb`.

### Corregido

- Las etiquetas de la fila bajo el ratón vuelven a tener un contraste legible.

### Pruebas

- Las comprobaciones de contraste, de alineación del preview y de las fuentes de
  KaTeX ya no fallan de forma intermitente.
- 1222 pruebas automatizadas, lint y TypeScript aprobados.

## 1.6.1 — 2026-11-20

### Corregido

- Los temas del catálogo de Inkdrop ya se pueden instalar. Antes ningún tema
  descargado se instalaba: los paquetes de Inkdrop 6 no tienen carpeta raíz,
  algunos usan imágenes SVG en línea y otros incluyen capturas grandes.
- Los temas instalados se muestran con un nombre legible, como «Catppuccin Mocha».
- Las casillas de Temas, Integraciones, Plugins e IA vuelven a estar alineadas con
  su texto, y los campos de atajos tienen el mismo estilo que el resto.
- La racha de actividad dice «1 día» en lugar de «1 días».

### Pruebas

- 1207 pruebas automatizadas, lint y TypeScript aprobados.
- Los 20 temas del catálogo de Inkdrop se instalaron en la app empaquetada.

## 1.6.0 — 2026-11-19

### Añadido

- Doble clic en el texto del preview para llevar el cursor del editor a esa
  letra, a la misma altura en pantalla, sin mover el preview.
- Los enlaces a encabezados dentro de la nota, como `[ver](#instalación)`,
  llevan al encabezado. Siguen las reglas de GitHub, incluidos los repetidos
  (`#notas-1`).

### Mejorado

- Al escribir, los bloques de código, diagramas y enlaces de otros bloques ya
  no se vuelven a renderizar.

### Pruebas

- 1203 pruebas automatizadas, lint y TypeScript aprobados.
- El doble clic y los enlaces a encabezados se probaron en la app empaquetada.

## 1.5.1 — 2026-11-19

### Corregido

- Al desplazar el editor en notas largas, el preview avanza de forma continua.
  Ya no sube y baja al cruzar líneas en blanco, bloques de código, tablas o
  diagramas, y busca la posición sin recorrer todo el preview en cada frame.
- Al desplazar el preview, el editor lo acompaña sin saltos, también al pasar
  por diagramas Mermaid altos.
- Escribir en notas largas es más fluido: el preview solo vuelve a procesar el
  bloque que cambia, en lugar de toda la nota en cada tecla.

### Pruebas

- 1199 pruebas automatizadas, lint y TypeScript aprobados.
- Scroll y escritura medidos con la app empaquetada en una nota de 1104 líneas
  y en dos notas reales con tablas y diagramas.

## 1.5.0 — 2026-11-19

### Añadido

- La vista previa puede mostrar imágenes de Internet si las permites para una nota o
  en Preferencias. Siguen bloqueadas por defecto y solo se cargan por HTTPS.
- Extensión Web Clipper para navegadores Chromium, que guarda páginas o selecciones
  como notas a través del servidor local.

### Corregido

- La integración continua instala sus dependencias de Ubuntu aunque falle una de
  las réplicas del archivo.

### Pruebas

- 1188 pruebas automatizadas, lint y TypeScript aprobados.
- El Web Clipper se probó de extremo a extremo con Brave y la app empaquetada.

## 1.4.1 — 2026-11-19

### Corregido

- En Preferencias, los campos de dirección, contraseña y frase de cifrado ya no
  parecen desactivados. Ahora usan el mismo estilo que el resto de campos.

### Pruebas

- 1165 pruebas automatizadas, lint y TypeScript aprobados.

## 1.4.0 — 2026-11-18

### Añadido

- Importación desde Apple Notes en macOS.
- Las notas se pueden abrir en una ventana propia con Cmd/Ctrl+Mayús+N, y la nota
  rápida usa esa misma ventana.
- Archivos ZIP portables, también para Windows y Linux ARM64.
- Plugins aislados, sin Node, sin red y sin acceso a tus archivos, compatibles con
  parte de la API de Inkdrop: comandos, atajos, notas y notificaciones.
- Script `init.js` opcional, con las mismas limitaciones que un plugin.
- Sincronización con tu propio servidor CouchDB, con cifrado de extremo a extremo.
  Incluye notas, notebooks, etiquetas e imágenes de hasta 4 MB. Si dos equipos
  editan la misma nota, se conservan ambas versiones.
- Proxy configurable y diagnóstico de conexión para la sincronización.
- Kit de Docker para desplegar CouchDB en un servidor propio.
- Asistente de IA opcional para mejorar, corregir, resumir o traducir texto, con
  Anthropic, proveedores compatibles con OpenAI u Ollama. Está desactivado por
  defecto y usa tu propia clave.
- Sugerencias con texto fantasma: Tab las acepta y Esc las descarta.
- Inserción de fragmentos de código desde enlaces de GitHub.
- Servidor local opcional con API HTTP y MCP para que otras aplicaciones y agentes
  de IA trabajen con tus notas. Está desactivado por defecto, solo acepta conexiones
  desde el equipo y exige contraseña.
- Los recortes de Kindle se importan como una nota por libro, y hay un script de
  captura para Raycast y Alfred.
- `keymap.json` permite definir atajos por selector CSS y secuencias, con
  `native!`, `unset!` y `abort!`. Los errores aparecen en Preferencias.
- Los temas pueden seguir la apariencia del sistema.
- Atajos globales, nota rápida e icono en la bandeja, desactivados por defecto.
- Diez plantillas integradas en cinco categorías y todo el catálogo de iconos
  de Lucide para los notebooks.
- Los códigos de emoji como `:smile:` se muestran en el preview y al exportar.
- Preferencias muestra la actividad de 52 semanas y las rachas.
- Se puede copiar el ID de notas y notebooks, y arrastrar una nota al editor para
  insertar su enlace.
- Los enlaces `inknote://note/<id>` abren la nota desde otras apps, tanto con
  InkNote abierto como cerrado.
- Menú propio de la aplicación con Archivo, Edición, Vista, Navegar, Ventana y
  Ayuda, que muestra los atajos personalizados.
- InkNote avisa de nuevas versiones publicadas en GitHub y abre la descarga. La
  comprobación se puede desactivar en Preferencias y no envía datos de las notas.
- El editor, el preview y la exportación comparten 143 gramáticas del catálogo
  oficial de CodeMirror. El autocompletado incluye sus alias y extensiones, con
  carga bajo demanda para Bash, Python, C/C++, Go, Rust, Java y otros lenguajes.
- Los bloques `diff`/`patch` resaltan cambios de Git; `github-actions` utiliza
  YAML. Los lenguajes desconocidos conservan su contenido como texto legible.
- Los bloques de código admiten título, nombre de archivo, línea inicial,
  referencia de commit y enlace HTTP(S) de origen. HTML y PDF conservan las
  cabeceras, la numeración y el resaltado.

- Los notebooks se pueden renombrar, mover a otro notebook y ordenar a mano, con
  arrastre o desde su menú contextual. El orden se conserva en los respaldos.
- Las notas se mueven arrastrándolas a un notebook o a «Sin notebook», también
  con varias seleccionadas.
- Cmd/Ctrl+D duplica la nota. Borrar línea queda disponible sin atajo por defecto.
- Las notas seleccionadas se pueden mover, etiquetar y cambiar de estado en lote.
- Pulsar etiquetas en la lista acumula filtros, y Alt+clic deja solo la pulsada.
- Las notas se ordenan por título, creación o modificación, en ambos sentidos.
- Cmd/Ctrl+K busca comandos, notebooks, etiquetas, encabezados, tareas y temas,
  con los prefijos `>`, `b`, `t`, `#` y `h`.
- El panel Esquema lista encabezados y tareas y resalta la posición actual.
- El preview, HTML y PDF muestran subíndices y superíndices con `<sub>` y `<sup>`.
- Cmd/Ctrl+F fuera del editor busca en la vista previa, incluido el código.
- Las imágenes del preview se amplían con doble clic o Enter.
- Pegar una URL sobre texto seleccionado crea un enlace Markdown.
- Pegar una URL en el cursor ofrece mantenerla, crear un enlace o usar el título
  de la página. El título sólo se consulta con permiso y nunca en redes internas.
- El clic derecho en el editor ofrece sugerencias ortográficas, añadir palabras al
  diccionario, cortar, copiar y pegar.
- Los colores `#hex`, `rgb()` y `hsl()` en código en línea muestran una muestra.
- El historial de revisiones compara versiones, las restaura y permite deshacer
  la restauración.
- Se importan archivos y carpetas Markdown o HTML con sus imágenes, exportaciones
  de Evernote (.enex) y las de Notion y Bear. Las subcarpetas crean notebooks.
- También se importan respaldos de Inkdrop con su jerarquía, etiquetas, estados y
  enlaces internos.
- Notebooks y selecciones de notas se exportan a Markdown o HTML.
- Las imágenes admiten hasta 10 MB y los formatos SVG, HEIC y HEIF. Las etiquetas
  llegan a 64 caracteres y cada nota admite hasta 1000.
- Los bloques de código ofrecen botón de copiar, icono de su familia de lenguaje
  y una preferencia para numerar siempre sus líneas.

### Corregido

- Copiar el enlace de una nota o del cursor funciona aunque el sistema deniegue
  el acceso directo al portapapeles.
- Detail aparece al pasar el puntero o navegar con teclado, sin quedarse
  visible en un notebook previamente seleccionado. Su diseño conserva el
  contorno compacto y evita solaparse con nombres largos.
- El resaltado conserva las etiquetas semánticas de cada gramática, incluidos
  funciones, definiciones, comentarios y cambios diff, con los colores del tema.
- Los bloques TSX utilizan su gramática correspondiente en el preview.
- Cmd+← y Cmd+→ mueven el cursor dentro del editor y de los campos de texto en
  macOS, en lugar de cambiar de nota.
- Abrir InkNote de nuevo con el mismo perfil activa la ventana existente, sin
  iniciar un segundo proceso sobre la misma base de datos.
- Las notas completadas y descartadas se ocultan en Todas las notas, etiquetas y
  notebooks, y sus contadores coinciden. La búsqueda las sigue encontrando.
- Un guion suelto o una comilla sin cerrar ya no vacían los resultados de búsqueda.
- Las notas al pie del preview llevan a su definición y permiten volver al texto.

### Pruebas

- 1165 pruebas automatizadas, lint y TypeScript aprobados.
- QA nativo local completo en macOS Apple Silicon: edición, autoguardado,
  sincronización, respaldos, HTML/PDF, papelera, temas y búsqueda con 3.000 notas.
- Doce lenguajes comprobados en siete temas; 972 mediciones de contraste por
  tema, con un mínimo de 5,03:1 en los bloques evaluados.
- Los paquetes de esta versión se construyen y comprueban en los cuatro
  destinos nativos antes de ofrecer sus artefactos en GitHub Actions.

## 1.3.2 — 2026-11-16

### Corregido

- El autoguardado actualiza la lista actual en segundo plano, evitando mostrar
  su indicador de carga mientras se escribe en notas filtradas u ordenadas.
- El preview alinea su desplazamiento antes de pintar el Markdown actualizado.
  La sincronización espera al documento real de CodeMirror, sin confundir un
  render anterior de React con el texto actual del editor.
- El anclaje usa la letra que produjo el texto del preview, evitando el salto
  de una línea en límites de ajuste de texto y celdas de tablas.
- Los cambios de tamaño y el scroll provocado por el navegador no invierten
  la sincronización ni desplazan el editor mientras se escribe.
- Editar una nota CRLF conserva los diagramas cuando su contenido no cambia.
- Aplicar y revertir formato rápidamente conserva la sincronización aunque
  CodeMirror cree otro documento con el mismo texto.
- Añadidas regresiones de autoguardado y sincronización antes de pintar, además
  de una prueba nativa por fotogramas durante escritura y guardado real.

### Pruebas

- 393 pruebas automatizadas, lint y TypeScript aprobados.
- El paquete de macOS Apple Silicon pasó el QA completo de editor, temas,
  respaldo, exportación, papelera y búsqueda con 3.000 notas.
- Nueve escenarios de escritura en cuatro modos de wrap midieron 1.813
  fotogramas, con una desviación máxima de 0,211 px y sin recargas de la lista,
  reemplazos del editor ni reconstrucciones de diagramas.
- La prueba de formato aplicado y revertido dentro de una misma tarea de
  eventos confirmó que el desplazamiento posterior sigue sincronizado.

## 1.3.1 — 2026-11-16

### Corregido

- La selección del editor respeta el fondo de cada tema, con foco y sin foco,
  en lugar de imponer el lavanda predeterminado de CodeMirror.
- El contraste de texto normal, sintaxis y alertas contempla el fondo de la
  selección, la línea activa y el código en línea.
- Las filas activas, sus etiquetas y las pestañas de Preferencias ajustan el
  texto a su propio fondo. Los temas con `color-mix()`, `oklch()` y colores P3
  se convierten con el motor del navegador.
- El QA nativo cubre selección parcial, múltiple, cambios de tema en vivo y
  temas instalados, además de los siete incluidos.

### Pruebas

- 384 pruebas automatizadas aprobadas.
- El paquete de macOS Apple Silicon pasó el QA de editor, guardado, backups,
  exportación, papelera, búsqueda con 3.000 notas y paneles responsivos.
- La comprobación local de nueve temas reales y un tema de regresión incluye
  4.830 mediciones de contraste, selección de código en línea y las cinco alertas.
- Los instaladores se publican tras aprobar los cuatro destinos nativos en CI.

## 1.3.0 — 2026-11-13

### Añadido y mejorado

- El menú `/` agrupa formato básico, alertas e inserción con separadores, iconos
  SVG y ejemplos de sintaxis. Usa la fuente de la interfaz y los tokens del tema.
- Las alertas anidadas conservan sus colores en editor y preview. Los snippets
  continúan los prefijos de cita y las tareas mantienen su edición y deshacer.
- El corrector de contraste cubre también texto, coincidencias y selección del
  autocompletado, conservando las paletas de los temas.

### Pruebas

- 384 pruebas automatizadas cubren la base existente y las nuevas regresiones.
- El QA nativo verifica el menú y las alertas en siete temas, con teclado,
  ratón, deshacer, contraste y ventanas de 640 y 360 px.
- La publicación conserva la verificación de instalación y uso en macOS Apple
  Silicon, macOS Intel, Windows y Linux antes de ofrecer las descargas.

## 1.2.3 — 2026-11-11

### Publicación

- Incluye las correcciones de recarga, editor, temas y dependencias descritas en
  1.2.2, cuyo build de Linux no pudo completar la instalación de dependencias.
- CI utiliza la réplica HTTPS de kernel.org con verificación de firmas de Ubuntu,
  comprueba los índices y prepara las bibliotecas del runtime antes de construir.
  La instalación del DEB utiliza la misma configuración verificada.
- Se conservan las pruebas de instalación y uso en los cuatro destinos. Los
  paquetes se publican únicamente después de aprobarlas.

## 1.2.2 — 2026-11-11 (sin publicación de paquetes)

El tag se conserva como registro del intento. Los paquetes no se publicaron
porque el runner de Linux falló dos veces al resolver el mirror de Ubuntu.

### Corregido

- La recarga guarda los cambios pendientes y recupera la nota seleccionada,
  su cursor, desplazamiento, búsqueda y contexto de navegación.
- Los botones anterior y siguiente recorren el historial de notas visitadas.
- El editor y la vista previa sincronizan el texto visible de líneas con wrap,
  enlaces largos y fuentes o anchuras diferentes.
- La interfaz espera al tema antes de mostrarse y conserva el color de fondo
  durante la recarga. Si falla la lectura inicial de Preferencias, carga un tema
  básico para mantener visible la aplicación.
- Los temas, etiquetas y Preferencias mejoran su contraste conservando el estilo
  de sus paletas. Solarized Dark mantiene sus colores al compilar el instalador.
- Cmd+/ y Ctrl+/ alternan la biblioteca, incluido el panel de ventanas pequeñas,
  conforme al atajo documentado de Inkdrop.

### Seguridad

- Corregidos los avisos de `glob` y `minimatch` en las dependencias de empaquetado
  de ASAR mediante actualizaciones acotadas y verificadas.

### Pruebas

- Añadidas regresiones para recarga, historial, cursor, alineación del editor,
  recuperación del arranque y conservación de colores en producción.
- La auditoría visual repetible cubre siete temas, catorce colores de etiquetas,
  las seis secciones de Preferencias y cuatro tamaños de ventana.

La sincronización entre dispositivos sigue pendiente. Android requiere una
adaptación móvil y queda fuera de esta publicación de escritorio.
