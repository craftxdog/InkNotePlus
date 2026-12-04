import { PassThrough } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import {
  createHttpSender,
  runStdioBridge,
} from '../../src/main/local-api/stdio-bridge';

function streams() {
  const input = new PassThrough();
  const output = new PassThrough();
  const lines: string[] = [];
  output.on('data', (chunk) => lines.push(...String(chunk).split('\n')));
  return { input, output, lines: () => lines.filter(Boolean) };
}

describe('MCP stdio bridge', () => {
  it('forwards each line in order and writes each reply on its own line', async () => {
    const { input, output, lines } = streams();
    const send = vi.fn(async (message: string) => {
      const { id, method } = JSON.parse(message);
      // Notifications get no reply.
      return id === undefined
        ? null
        : JSON.stringify({ jsonrpc: '2.0', id, result: { method } });
    });
    const done = runStdioBridge({ input, output, send });
    input.write('{"jsonrpc":"2.0","id":1,"method":"initialize"}\n');
    input.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n\n');
    input.end('{"jsonrpc":"2.0","id":2,"method":"tools/list"}\n');
    await done;
    expect(send).toHaveBeenCalledTimes(3);
    expect(lines().map((line) => JSON.parse(line))).toEqual([
      { jsonrpc: '2.0', id: 1, result: { method: 'initialize' } },
      { jsonrpc: '2.0', id: 2, result: { method: 'tools/list' } },
    ]);
  });

  it('answers requests with a JSON-RPC error when InkNote cannot be reached', async () => {
    const { input, output, lines } = streams();
    const done = runStdioBridge({
      input,
      output,
      send: async () => {
        throw new Error('Abre InkNote y activa el servidor local.');
      },
    });
    input.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
    input.end('{"jsonrpc":"2.0","id":"a","method":"tools/list"}\n');
    await done;
    expect(lines().map((line) => JSON.parse(line))).toEqual([
      {
        jsonrpc: '2.0',
        id: 'a',
        error: {
          code: -32000,
          message: 'Abre InkNote y activa el servidor local.',
        },
      },
    ]);
  });
});

describe('HTTP sender', () => {
  it('posts to the local MCP endpoint with the stored credentials', async () => {
    const fetcher = vi.fn(
      async () => new Response('{"jsonrpc":"2.0","id":1,"result":{}}'),
    );
    const send = createHttpSender({
      credentials: () => ({ port: 19840, username: 'inknote', password: 'pw' }),
      fetch: fetcher,
    });
    expect(await send('{"id":1}')).toBe('{"jsonrpc":"2.0","id":1,"result":{}}');
    expect(fetcher).toHaveBeenCalledWith(
      'http://127.0.0.1:19840/mcp',
      expect.objectContaining({
        method: 'POST',
        body: '{"id":1}',
        headers: expect.objectContaining({
          authorization: `Basic ${Buffer.from('inknote:pw').toString('base64')}`,
          'content-type': 'application/json',
        }),
      }),
    );
  });

  it('returns nothing for accepted notifications', async () => {
    const send = createHttpSender({
      credentials: () => ({ port: 1, username: 'u', password: 'p' }),
      fetch: async () => new Response(null, { status: 202 }),
    });
    expect(await send('{}')).toBeNull();
  });

  it('explains how to fix a disabled server, missing password or wrong password', async () => {
    await expect(
      createHttpSender({ credentials: () => null, fetch: vi.fn() })('{}'),
    ).rejects.toThrow('Activa el servidor local');
    await expect(
      createHttpSender({
        credentials: () => ({ port: 1, username: 'u', password: 'p' }),
        fetch: async () => {
          throw new TypeError('fetch failed');
        },
      })('{}'),
    ).rejects.toThrow('Abre InkNote');
    await expect(
      createHttpSender({
        credentials: () => ({ port: 1, username: 'u', password: 'p' }),
        fetch: async () => new Response(null, { status: 401 }),
      })('{}'),
    ).rejects.toThrow('contraseña');
  });
});
