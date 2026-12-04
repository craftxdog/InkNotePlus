import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';

// MCP clients such as Claude Desktop launch local servers as a command and
// talk JSON-RPC over stdin/stdout, one message per line. `InkNote --mcp-stdio`
// runs this bridge, which forwards each message to the local HTTP server of
// the open app, so the client's configuration never holds the password.
// https://modelcontextprotocol.io/specification/2025-06-18/basic/transports#stdio
export function runStdioBridge({
  input,
  output,
  send,
}: {
  input: Readable;
  output: Writable;
  send: (message: string) => Promise<string | null>;
}): Promise<void> {
  const lines = createInterface({ input, crlfDelay: Infinity });
  let queue = Promise.resolve();
  const write = (text: string) => output.write(`${text}\n`);
  lines.on('line', (line) => {
    const message = line.trim();
    if (!message) return;
    // Replies keep the order of the requests.
    queue = queue.then(async () => {
      try {
        const reply = await send(message);
        if (reply) write(reply);
      } catch (error) {
        const id = requestId(message);
        if (id !== undefined)
          write(
            JSON.stringify({
              jsonrpc: '2.0',
              id,
              error: { code: -32000, message: (error as Error).message },
            }),
          );
      }
    });
  });
  return new Promise((resolve) =>
    lines.on('close', () => void queue.then(resolve)),
  );
}

// Notifications have no id and must get no reply.
function requestId(message: string): string | number | undefined {
  try {
    const id = (JSON.parse(message) as { id?: unknown }).id;
    return typeof id === 'string' || typeof id === 'number' ? id : undefined;
  } catch {
    return undefined;
  }
}

export interface BridgeCredentials {
  port: number;
  username: string;
  password: string;
}

export function createHttpSender({
  credentials,
  fetch: fetcher,
}: {
  // Read on every message, so a new password or port applies at once.
  credentials: () => BridgeCredentials | null;
  fetch: typeof fetch;
}) {
  return async (message: string): Promise<string | null> => {
    const current = credentials();
    if (!current)
      throw new Error(
        'Activa el servidor local en InkNote › Preferencias › Integraciones.',
      );
    const token = Buffer.from(
      `${current.username}:${current.password}`,
    ).toString('base64');
    let response: Response;
    try {
      response = await fetcher(`http://127.0.0.1:${current.port}/mcp`, {
        method: 'POST',
        headers: {
          authorization: `Basic ${token}`,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: message,
      });
    } catch {
      throw new Error(
        'Abre InkNote para que el asistente pueda acceder a tus notas.',
      );
    }
    if (response.status === 401)
      throw new Error(
        'InkNote rechazó la contraseña. Vuelve a conectar el cliente desde Preferencias › Integraciones.',
      );
    const text = await response.text();
    return text.trim() ? text : null;
  };
}
