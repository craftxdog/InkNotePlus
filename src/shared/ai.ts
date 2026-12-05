import { z } from './validation';
import { appErrorSchema } from './ipc';

export const AI_CHANNELS = {
  status: 'ai:status',
  setKey: 'ai:set-key',
  clearKey: 'ai:clear-key',
  run: 'ai:run',
  cancel: 'ai:cancel',
} as const;

export const aiProviderSchema = z.enum(['anthropic', 'openai', 'ollama']);
export type AiProvider = z.output<typeof aiProviderSchema>;

// Inkdrop v6: Anthropic plus any number of OpenAI-compatible providers.
export const compatibleProviderSchema = z
  .object({
    id: z
      .string()
      .trim()
      .regex(/^[a-z0-9][a-z0-9-]{0,39}$/),
    name: z.string().trim().min(1).max(60),
    baseUrl: z.string().trim().min(1).max(2048),
    model: z.string().trim().max(200),
  })
  .strict();
export type CompatibleProvider = z.output<typeof compatibleProviderSchema>;
// "auto" uses the first configured provider, like Inkdrop's default.
export const aiProviderChoiceSchema = z.union([
  z.enum(['auto', 'anthropic', 'openai', 'ollama']),
  z.string().regex(/^compatible:[a-z0-9][a-z0-9-]{0,39}$/),
]);
export type AiProviderChoice = z.output<typeof aiProviderChoiceSchema>;
export const defaultAiModels: Readonly<Record<AiProvider, string>> = {
  anthropic: 'claude-opus-5-5',
  openai: '',
  ollama: '',
};

const maxAiText = 200_000;
export const aiRequestSchema = z.discriminatedUnion('kind', [
  z
    .object({
      requestId: z.uuid(),
      kind: z.literal('transform'),
      instruction: z.string().trim().min(1).max(2000),
      text: z.string().max(maxAiText),
    })
    .strict(),
  z
    .object({
      requestId: z.uuid(),
      kind: z.literal('continue'),
      before: z.string().max(maxAiText),
      after: z.string().max(maxAiText),
    })
    .strict(),
]);
export type AiRequest = z.output<typeof aiRequestSchema>;

export const aiResponseSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('ok'), text: z.string() }).strict(),
  z
    .object({
      status: z.enum([
        'disabled',
        'no_key',
        'bad_address',
        'auth',
        'rate_limit',
        'billing',
        'refused',
        'cancelled',
        'failed',
      ]),
    })
    .strict(),
]);
export type AiResponse = z.output<typeof aiResponseSchema>;
export type AiErrorStatus = Exclude<AiResponse['status'], 'ok'>;

export const aiStatusSchema = z
  .object({
    hasKey: z.boolean(),
    persisted: z.boolean(),
    /** The key comes from ANTHROPIC_API_KEY or <PROVIDER>_API_KEY. */
    fromEnvironment: z.boolean(),
  })
  .strict();
export type AiStatus = z.output<typeof aiStatusSchema>;
export const aiKeySchema = z.string().trim().min(1).max(512);
// Keys are kept per provider: Anthropic, OpenAI or a compatible provider.
export const aiKeyProviderSchema = z.union([
  z.enum(['anthropic', 'openai']),
  z.string().regex(/^compatible:[a-z0-9][a-z0-9-]{0,39}$/),
]);
export const aiSetKeySchema = z
  .object({ provider: aiKeyProviderSchema, key: aiKeySchema })
  .strict();
export const aiCancelSchema = z.uuid();

const result = <T extends z.ZodType>(data: T) =>
  z.discriminatedUnion('ok', [
    z.object({ ok: z.literal(true), data }).strict(),
    z.object({ ok: z.literal(false), error: appErrorSchema }).strict(),
  ]);
export const aiStatusResultSchema = result(aiStatusSchema);
export const aiRunResultSchema = result(aiResponseSchema);
export const aiCancelResultSchema = result(z.boolean());
