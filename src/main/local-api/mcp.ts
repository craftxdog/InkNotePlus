import { z } from '../../shared/validation';
import { noteStatusSchema } from '../../shared/note-metadata';
import type { NotesBackend } from './notes-backend';
import { handleApiRequest, type ApiResponse } from './routes';
import { linkedNoteId } from '../../shared/note-link';

// https://modelcontextprotocol.io/specification/2025-06-18/basic/transports
export const mcpProtocolVersions = [
  '2025-11-25',
  '2025-06-18',
  '2025-03-26',
  '2024-11-05',
] as const;

const messageSchema = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string(),
  params: z.unknown().optional(),
});
const callSchema = z.object({
  name: z.string(),
  arguments: z.record(z.string(), z.unknown()).optional(),
});

const text = { type: 'string' } as const;
const noteProperties = {
  title: text,
  body: { type: 'string', description: 'Contenido en Markdown.' },
  bookId: { type: 'string', description: 'ID del notebook.' },
  tags: { type: 'array', items: text },
  status: { type: 'string', enum: noteStatusSchema.options },
} as const;
const object = (
  properties: Record<string, unknown> = {},
  required: string[] = [],
) => ({ type: 'object', properties, required, additionalProperties: false });

const tools = [
  {
    name: 'search_notes',
    description:
      'Busca notas por texto. Sin consulta devuelve las más recientes. Usa skip para pedir la página siguiente.',
    readOnly: true,
    inputSchema: object({
      query: text,
      limit: { type: 'integer', minimum: 1, maximum: 100 },
      skip: { type: 'integer', minimum: 0 },
      bookId: text,
      tag: text,
      status: noteProperties.status,
    }),
  },
  {
    name: 'read_note',
    description: 'Lee una nota completa por su ID.',
    readOnly: true,
    inputSchema: object({ id: text }, ['id']),
  },
  {
    name: 'create_note',
    description: 'Crea una nota nueva.',
    readOnly: false,
    inputSchema: object(noteProperties, ['title', 'body']),
  },
  {
    name: 'update_note',
    description:
      'Reemplaza campos completos de una nota. Lee antes la nota y envía su revisión para no sobrescribir cambios. Para cambios pequeños usa edit_note.',
    readOnly: false,
    inputSchema: object(
      {
        id: text,
        revision: { type: 'integer', minimum: 1 },
        ...noteProperties,
      },
      ['id', 'revision'],
    ),
  },
  {
    name: 'edit_note',
    description:
      'Cambia un fragmento de una nota sin reenviarla entera. old_text debe aparecer exactamente una vez.',
    readOnly: false,
    inputSchema: object({ id: text, old_text: text, new_text: text }, [
      'id',
      'old_text',
      'new_text',
    ]),
  },
  {
    name: 'append_to_note',
    description: 'Añade Markdown al final de una nota.',
    readOnly: false,
    inputSchema: object({ id: text, text }, ['id', 'text']),
  },
  {
    name: 'list_notebooks',
    description: 'Lista los notebooks.',
    readOnly: true,
    inputSchema: object(),
  },
  {
    name: 'list_tags',
    description: 'Lista las etiquetas.',
    readOnly: true,
    inputSchema: object(),
  },
];

const failedTool = (message: string) => ({
  content: [{ type: 'text', text: JSON.stringify({ error: message }) }],
  isError: true,
});
const toolResult = ({ status, body }: ApiResponse) =>
  status < 400
    ? { content: [{ type: 'text', text: JSON.stringify(body) }] }
    : failedTool((body as { error: string }).error);

async function callTool(
  name: string,
  args: Record<string, unknown>,
  backend: NotesBackend,
) {
  const api = (method: string, path: string, body?: unknown, query = {}) =>
    handleApiRequest(
      { method, path, query: new URLSearchParams(query), body },
      backend,
    );
  const noteId = encodeURIComponent(String(args.id ?? ''));
  // Reads and writes against the same revision, so a change made in between is
  // reported instead of overwritten.
  const changeBody = async (
    change: (body: string) => { body: string } | { error: string },
  ) => {
    const current = await api('GET', `/notes/${noteId}`);
    if (current.status >= 400) return toolResult(current);
    const { body, revision } = current.body as {
      body: string;
      revision: number;
    };
    const changed = change(body);
    if ('error' in changed) return failedTool(changed.error);
    const saved = await api('PATCH', `/notes/${noteId}`, {
      body: changed.body,
      revision,
    });
    if (saved.status >= 400) return toolResult(saved);
    const { id, title, revision: next } = saved.body as Record<string, unknown>;
    return toolResult({ status: 200, body: { id, title, revision: next } });
  };
  switch (name) {
    case 'search_notes': {
      const { query, ...filters } = args;
      const response = await api('GET', '/notes', undefined, {
        ...Object.fromEntries(
          Object.entries(filters).map(([key, value]) => [key, String(value)]),
        ),
        ...(typeof query === 'string' ? { keyword: query } : {}),
      });
      if (response.status >= 400) return toolResult(response);
      const notes = response.body as { body: string }[];
      return toolResult({
        status: 200,
        body: notes.map(({ body, ...note }) => ({
          ...note,
          excerpt: body.slice(0, 200),
        })),
      });
    }
    case 'read_note':
      return toolResult(await api('GET', `/notes/${noteId}`));
    case 'create_note':
      return toolResult(await api('POST', '/notes', args));
    case 'update_note': {
      if (!Number.isInteger(args.revision))
        return failedTool('Lee la nota y envía su revisión.');
      const { id: _id, ...patch } = args;
      return toolResult(await api('PATCH', `/notes/${noteId}`, patch));
    }
    case 'edit_note': {
      const { old_text: previous, new_text: next } = args;
      if (typeof previous !== 'string' || !previous || typeof next !== 'string')
        return failedTool('Envía old_text y new_text.');
      return changeBody((body) => {
        const at = body.indexOf(previous);
        if (at < 0) return { error: 'old_text no aparece en la nota.' };
        if (body.indexOf(previous, at + 1) >= 0)
          return {
            error: 'old_text aparece varias veces. Incluye más contexto.',
          };
        return {
          body: body.slice(0, at) + next + body.slice(at + previous.length),
        };
      });
    }
    case 'append_to_note': {
      const { text: addition } = args;
      if (typeof addition !== 'string' || !addition)
        return failedTool('Envía el texto que quieres añadir.');
      return changeBody((body) => ({
        body: body.trimEnd() ? `${body.trimEnd()}\n\n${addition}` : addition,
      }));
    }
    case 'list_notebooks':
      return toolResult(await api('GET', '/books'));
    default:
      return toolResult(await api('GET', '/tags'));
  }
}

export async function handleMcpMessage(
  value: unknown,
  backend: NotesBackend,
  version: string,
  { readOnly = false }: { readOnly?: boolean } = {},
) {
  const message = messageSchema.safeParse(value);
  if (!message.success)
    return {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Invalid Request' },
    };
  const { id, method, params } = message.data;
  if (id === undefined) return null;
  const result = (data: unknown) => ({ jsonrpc: '2.0', id, result: data });
  const error = (code: number, text: string) => ({
    jsonrpc: '2.0',
    id,
    error: { code, message: text },
  });
  const available = readOnly ? tools.filter((tool) => tool.readOnly) : tools;
  switch (method) {
    case 'initialize': {
      const requested = (params as { protocolVersion?: string } | undefined)
        ?.protocolVersion;
      return result({
        protocolVersion:
          mcpProtocolVersions.find((item) => item === requested) ??
          mcpProtocolVersions[0],
        capabilities: { tools: {}, resources: {} },
        serverInfo: { name: 'InkNote', version },
        instructions: readOnly
          ? 'Notas de InkNote en Markdown, en modo de solo lectura.'
          : 'Notas de InkNote en Markdown. Lee una nota antes de cambiarla y prefiere edit_note o append_to_note a reenviarla entera.',
      });
    }
    case 'ping':
      return result({});
    case 'tools/list':
      return result({
        tools: available.map(({ readOnly: readOnlyHint, ...tool }) => ({
          ...tool,
          annotations: {
            readOnlyHint,
            // Every edit keeps the previous version in the note's history.
            destructiveHint: false,
            openWorldHint: false,
          },
        })),
      });
    case 'resources/templates/list':
      return result({
        resourceTemplates: [
          {
            uriTemplate: 'inknote://note/{id}',
            name: 'Nota',
            mimeType: 'text/markdown',
          },
        ],
      });
    case 'resources/list': {
      const notes = await backend.list({ limit: 50 });
      return notes.ok
        ? result({
            resources: notes.data.map((note) => ({
              uri: `inknote://note/${note.id}`,
              name: note.title || 'Nota sin título',
              mimeType: 'text/markdown',
            })),
          })
        : error(-32603, 'Library unavailable');
    }
    case 'resources/read': {
      const uri = (params as { uri?: unknown } | undefined)?.uri;
      const noteId = typeof uri === 'string' ? linkedNoteId(uri) : null;
      const note = noteId ? await backend.get(noteId) : null;
      return note?.ok
        ? result({
            contents: [
              {
                uri,
                mimeType: 'text/markdown',
                text: `# ${note.data.title}\n\n${note.data.body}`,
              },
            ],
          })
        : error(-32002, 'Resource not found');
    }
    case 'tools/call': {
      const call = callSchema.safeParse(params);
      if (
        !call.success ||
        !available.some(({ name }) => name === call.data.name)
      )
        return error(-32602, 'Unknown tool');
      return result(
        await callTool(call.data.name, call.data.arguments ?? {}, backend),
      );
    }
    default:
      return error(-32601, 'Method not found');
  }
}
