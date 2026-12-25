import { z } from './validation';
import { appErrorSchema } from './ipc';

export const LOCAL_API_CHANNELS = {
  status: 'local-api:status',
  regenerate: 'local-api:regenerate',
  restart: 'local-api:restart',
  changed: 'local-api:changed',
  mcpClient: 'local-api:mcp-client',
} as const;

export const localApiStatusSchema = z
  .object({
    enabled: z.boolean(),
    running: z.boolean(),
    port: z.number().int().min(0).max(65_535),
    username: z.string().max(64),
    password: z.string().max(256).nullable(),
    persisted: z.boolean(),
    error: z.enum(['port_in_use', 'keychain', 'failed']).nullable(),
  })
  .strict();
export const localApiResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), data: localApiStatusSchema }).strict(),
  z.object({ ok: z.literal(false), error: appErrorSchema }).strict(),
]);
export type LocalApiStatus = z.output<typeof localApiStatusSchema>;

// Connecting a client edits its own configuration file to launch InkNote.
export const mcpClientSchema = z.enum([
  'claude-desktop',
  'cursor',
  'windsurf',
  'gemini-cli',
]);
export type McpClient = z.output<typeof mcpClientSchema>;
export const mcpClientInputSchema = z
  .object({
    client: mcpClientSchema,
    action: z.enum(['status', 'connect', 'disconnect']),
  })
  .strict();
export type McpClientInput = z.output<typeof mcpClientInputSchema>;
export const mcpClientResultSchema = z.discriminatedUnion('ok', [
  z
    .object({
      ok: z.literal(true),
      data: z
        .object({
          connected: z.boolean(),
          path: z.string(),
          // The stdio command other MCP clients can use as well.
          launch: z
            .object({ command: z.string(), args: z.array(z.string()) })
            .strict(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      ok: z.literal(false),
      error: z.object({ code: z.enum(['invalid_config', 'unavailable']) }),
    })
    .strict(),
]);
export type McpClientResult = z.output<typeof mcpClientResultSchema>;
