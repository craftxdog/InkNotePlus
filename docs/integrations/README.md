# Integraciones de InkNote

Activa el servidor en **Preferencias > Integraciones**. Solo acepta conexiones desde
tu equipo y todas las solicitudes necesitan el usuario `inknote` y la contraseña
que aparece en esa pantalla.

### Notas accesibles

En la misma pantalla, **Notas accesibles** limita la API y el MCP a un notebook (con
sus sub-notebooks) o a una etiqueta:

- Las notas de fuera no aparecen en listas ni búsquedas, y leerlas, editarlas o
  enviarlas a la papelera responde `404`.
- Las notas nuevas se crean dentro del alcance (en el notebook o con la etiqueta).
- Mover una nota fuera del alcance o quitarle la etiqueta responde `400`.
- `/books` y `/tags` solo muestran lo que hay dentro.

## API HTTP

La dirección predeterminada es `http://127.0.0.1:19840`.

| Método   | Ruta          | Acción                                                                        |
| -------- | ------------- | ----------------------------------------------------------------------------- |
| `GET`    | `/`           | Nombre y versión de la app                                                    |
| `GET`    | `/notes`      | Lista notas: `keyword`, `limit`, `skip`, `bookId`, `tag`, `status`, `trashed` |
| `POST`   | `/notes`      | Crea una nota: `title`, `body`, `bookId`, `tags`, `status`, `pinned`          |
| `GET`    | `/notes/{id}` | Lee una nota                                                                  |
| `PATCH`  | `/notes/{id}` | Edita los campos enviados. Con `revision` evita sobrescribir cambios          |
| `DELETE` | `/notes/{id}` | Mueve la nota a la papelera                                                   |
| `GET`    | `/books`      | Lista los notebooks                                                           |
| `GET`    | `/tags`       | Lista las etiquetas                                                           |

Las solicitudes que envían una cabecera `Origin` se rechazan, salvo las de las extensiones
autorizadas, así que las páginas web no pueden usar esta API. La contraseña sigue siendo
obligatoria para todas.

## Agentes de IA (MCP)

**Claude Desktop, Cursor, Windsurf y Gemini CLI:** pulsa **Conectar** en Integraciones y
reinicia el cliente. InkNote añade una entrada `inknote` a su archivo de configuración y
conserva el resto. Si el archivo no es un JSON válido, avisa y no lo toca.

**Claude Code, VS Code, Codex y otros:** copia su configuración desde la misma pantalla.

Todos lanzan `InkNote --mcp-stdio`. Ese modo no abre ventanas: hace de puente entre
stdin/stdout y la app abierta, y lee el puerto y la contraseña en cada mensaje. Ninguna
configuración guarda la contraseña. Si InkNote está cerrado, el asistente recibe un mensaje
que pide abrirlo. También hay un servidor HTTP en `http://127.0.0.1:19840/mcp`.

| Herramienta      | Qué hace                                                | Solo lectura |
| ---------------- | ------------------------------------------------------- | ------------ |
| `search_notes`   | Busca notas o lista las recientes, por páginas (`skip`) | Sí           |
| `read_note`      | Lee una nota completa                                   | Sí           |
| `list_notebooks` | Lista los notebooks                                     | Sí           |
| `list_tags`      | Lista las etiquetas                                     | Sí           |
| `create_note`    | Crea una nota                                           | No           |
| `edit_note`      | Cambia un fragmento que aparece una sola vez            | No           |
| `append_to_note` | Añade texto al final                                    | No           |
| `update_note`    | Reemplaza campos completos; exige la revisión leída     | No           |

Las notas también se ofrecen como recursos `inknote://note/{id}`. Ninguna herramienta borra
notas, y cada edición conserva la versión anterior en el historial.

### Solo lectura

Con **Solo lectura** activado, el MCP ofrece únicamente las cuatro primeras herramientas y la
API HTTP responde `403` a cualquier escritura, incluido el Web Clipper. Se combina con
**Notas accesibles**.

## Web Clipper

La extensión de [`extensions/web-clipper`](../../extensions/web-clipper) guarda páginas o
fragmentos como notas desde Chrome, Edge, Brave y otros navegadores Chromium. Todavía no
está publicada en las tiendas.

1. Abre `chrome://extensions`, activa el modo desarrollador y elige **Cargar descomprimida**
   con la carpeta `extensions/web-clipper`.
2. En sus opciones, copia el origen `chrome-extension://…`.
3. En InkNote, pégalo en **Preferencias > Integraciones > Extensiones autorizadas**.
4. Vuelve a las opciones, escribe la contraseña del servidor local y pulsa **Probar conexión**.

Para guardar, usa el botón de la extensión o el menú contextual de la página. Las imágenes
remotas quedan enlazadas y la vista previa solo las carga si lo permites.

La API también acepta `POST /clip` con `url`, `title`, `html` y, de forma opcional, `tags`
y `bookId`.

## Raycast

1. Copia [`inknote-capture.sh`](inknote-capture.sh) a tu carpeta de Script Commands.
2. Define `INKNOTE_API_PASSWORD` en el script o en tu entorno.

## Alfred

1. Crea un workflow con una entrada **Keyword** y una acción **Run Script**.
2. Elige `/bin/bash`, pega [`inknote-capture.sh`](inknote-capture.sh) y define
   `INKNOTE_API_PASSWORD` en las variables del workflow.

## Apple Notes

En macOS, usa **Archivo > Importar desde Apple Notes**. El sistema te pedirá permiso la
primera vez. Las notas protegidas con contraseña no se importan.

## Kindle

Conecta el Kindle e importa `documents/My Clippings.txt` desde **Importar archivos**.
InkNote crea una nota por libro con sus subrayados y notas.

## Plugins

Instala un plugin desde **Preferencias > Plugins > Explorar catálogo** (el catálogo
de Inkdrop) o desde **Instalar desde una carpeta**. La carpeta necesita un
`package.json` con `name`, `version` y `main`. Los atajos se leen de
`keymaps/*.json` y los estilos de `styles/*.css`.

Como en Inkdrop, los plugins activados se ejecutan en la ventana con acceso
completo a Node, a tus archivos y a la red. Instala solo plugins en los que
confíes. Al activar el primer plugin, o desactivar el último, InkNote pide
reiniciar; sin plugins la ventana sigue aislada.

Al instalar desde el catálogo, InkNote descarga las dependencias de npm del
plugin desde registry.npmjs.org, comprueba su SHA-512 y no ejecuta scripts de
instalación. Los archivos `"use babel"` o con `import` se convierten a CommonJS
una vez, al instalar. `inkdrop`, `event-kit`, React y `@codemirror/*` los
proporciona InkNote.

Disponible en el objeto global `inkdrop`:

| API                                                                 | Uso                                              |
| ------------------------------------------------------------------- | ------------------------------------------------ |
| `commands.add`, `commands.dispatch`                                 | Registrar y ejecutar comandos                    |
| `notifications.addInfo` y variantes                                 | Mostrar avisos                                   |
| `main.dataStore.getLocalDB()`                                       | Leer y guardar notas, notebooks y etiquetas      |
| `editor.getValue`, `editor.getSelection`, `editor.replaceSelection` | Trabajar con la nota abierta, de forma asíncrona |
| `config.get`, `config.set`, `config.observe`                        | Ajustes, guardados entre sesiones                |
| `getActiveEditor`, `onEditorLoad`                                   | La vista de CodeMirror 6 de la nota abierta      |
| `store.dispatch(actions.mde.addExtension(ext))`                     | Añadir extensiones de CodeMirror                 |
| `contextMenu.add`                                                   | Opciones en el menú del clic derecho             |
| `markdownRenderer.remarkPlugins`, `remarkCodeComponents`            | Ampliar el preview                               |

| `components.registerClass`, `layouts.addComponentToLayout` | Componentes en los layouts (`modal`, `editor-toolbar`…) |
| `components.getComponentClass('Dialog' \| 'Modal' \| 'Button')` | Componentes de Inkdrop 6 |
| `useModal`, `store.getState()`, `localDB`, `window.setOpacity` | Diálogos, estado, notas y ventana |

Solo se pueden instalar plugins compatibles con Inkdrop 6; los de Inkdrop 5 usan
CodeMirror 5. Si un plugin falla al dibujar, solo su bloque o componente muestra
un aviso.
