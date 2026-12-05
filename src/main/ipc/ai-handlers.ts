import type { IpcMain, IpcMainInvokeEvent, WebContents } from 'electron';
import type { ZodType } from 'zod';
import {
  AI_CHANNELS,
  aiCancelSchema,
  aiKeySchema,
  aiKeyProviderSchema,
  aiSetKeySchema,
  aiRequestSchema,
  type AiRequest,
  type AiResponse,
  type AiStatus,
} from '../../shared/ai';
import {
  GITHUB_CHANNELS,
  githubTokenSchema,
  githubUrlSchema,
  type GithubSnippetResponse,
} from '../../shared/github-snippet';
import type { createGithubConnection } from '../github-oauth';
import type { createAiKeyring } from '../ai/keyring';
import { failure, success } from '../../shared/ipc';
import { isTrustedIpcEvent } from './note-handlers';

interface Secret {
  get(): string | null;
  set(value: string): void;
  clear(): void;
  persisted(): boolean;
}

export function registerAiHandlers(options: {
  ipc: Pick<IpcMain, 'handle' | 'removeHandler'>;
  getMainWebContents: () => WebContents | null;
  aiKeys: ReturnType<typeof createAiKeyring>;
  githubToken: Secret;
  run: (request: AiRequest) => Promise<AiResponse>;
  cancel: (requestId: string) => void;
  snippet: (url: string) => Promise<GithubSnippetResponse>;
  github: ReturnType<typeof createGithubConnection>;
}) {
  const channels: string[] = [];
  function handle<T>(
    channel: string,
    schema: ZodType<T>,
    run: (input: T) => unknown,
  ) {
    options.ipc.handle(
      channel,
      async (event: IpcMainInvokeEvent, input: unknown) => {
        if (!isTrustedIpcEvent(event, options.getMainWebContents()))
          return failure('unavailable');
        const parsed = schema.safeParse(input);
        if (!parsed.success) return failure('invalid_input');
        try {
          return success(await run(parsed.data));
        } catch {
          return failure('unavailable');
        }
      },
    );
    channels.push(channel);
  }
  const none = aiKeySchema.optional() as unknown as ZodType<undefined>;
  // The renderer learns only whether a key exists, never its value.
  const status = (provider: string): AiStatus => ({
    hasKey: !!options.aiKeys.get(provider),
    persisted: options.aiKeys.persisted(),
    fromEnvironment: options.aiKeys.fromEnvironment(provider),
  });
  handle(AI_CHANNELS.status, aiKeyProviderSchema, status);
  handle(AI_CHANNELS.setKey, aiSetKeySchema, ({ provider, key }) => {
    options.aiKeys.set(provider, key);
    return status(provider);
  });
  handle(AI_CHANNELS.clearKey, aiKeyProviderSchema, (provider) => {
    options.aiKeys.clear(provider);
    return status(provider);
  });
  handle(AI_CHANNELS.run, aiRequestSchema, options.run);
  handle(AI_CHANNELS.cancel, aiCancelSchema, (id) => {
    options.cancel(id);
    return true;
  });
  handle(GITHUB_CHANNELS.snippet, githubUrlSchema, options.snippet);
  handle(GITHUB_CHANNELS.status, none, () => !!options.githubToken.get());
  handle(GITHUB_CHANNELS.setToken, githubTokenSchema, (token) => {
    options.githubToken.set(token);
    return true;
  });
  handle(GITHUB_CHANNELS.clearToken, none, () => {
    options.github.cancel();
    options.githubToken.clear();
    return false;
  });
  handle(GITHUB_CHANNELS.connect, none, () => options.github.start());
  handle(GITHUB_CHANNELS.connectWait, none, () => options.github.wait());
  handle(GITHUB_CHANNELS.connectCancel, none, () => options.github.cancel());
  handle(GITHUB_CHANNELS.account, none, () => options.github.account());
  return {
    dispose() {
      for (const channel of channels) options.ipc.removeHandler(channel);
    },
  };
}
