import type {
  AiProvider,
  AiRequest,
  AiResponse,
  CompatibleProvider,
} from '../../shared/ai';
import { AiProviderError, usableBaseUrl } from './compatible-provider';
import { buildAiPrompt, type AiPrompt } from './prompts';

export interface AiCompletion {
  provider: AiProvider;
  model: string;
  baseUrl: string;
  apiKey: string | null;
  prompt: AiPrompt;
  signal: AbortSignal;
}

/** One line of ai.log: what was called and how it went, never the text. */
export interface AiLogEntry {
  time: string;
  provider: string;
  model: string;
  kind: AiRequest['kind'];
  status: AiResponse['status'];
  durationMs: number;
  sentCharacters: number;
  receivedCharacters: number;
  httpStatus?: number;
}

const defaultBaseUrls: Readonly<Record<AiProvider, string>> = {
  anthropic: 'https://api.anthropic.com',
  openai: 'https://api.openai.com/v1',
  ollama: 'http://127.0.0.1:11434',
};

interface Settings {
  aiEnabled: boolean;
  aiProvider: string;
  aiModel: string;
  aiBaseUrl: string;
  aiCompatibleProviders?: readonly CompatibleProvider[];
  aiLogging?: boolean;
}

interface Target {
  /** The provider's key id, as stored in the keyring and written to ai.log. */
  id: string;
  provider: AiProvider;
  model: string;
  baseUrl: string;
  apiKey: string | null;
}

function resolve(
  settings: Settings,
  getKey: (provider: string) => string | null,
): Target | null {
  const compatible = settings.aiCompatibleProviders ?? [];
  const custom = (entry: CompatibleProvider): Target => {
    const id = `compatible:${entry.id}`;
    return {
      id,
      provider: 'openai',
      model: entry.model,
      baseUrl: entry.baseUrl,
      apiKey: getKey(id),
    };
  };
  const builtIn = (provider: AiProvider): Target => ({
    id: provider,
    provider,
    model: settings.aiModel,
    baseUrl: settings.aiBaseUrl || defaultBaseUrls[provider],
    apiKey: provider === 'ollama' ? null : getKey(provider),
  });
  const choice = settings.aiProvider;
  if (choice === 'auto') {
    for (const provider of ['anthropic', 'openai'] as const)
      if (getKey(provider)) return builtIn(provider);
    return compatible[0] ? custom(compatible[0]) : null;
  }
  if (choice.startsWith('compatible:')) {
    const entry = compatible.find((item) => `compatible:${item.id}` === choice);
    return entry ? custom(entry) : null;
  }
  return builtIn(choice as AiProvider);
}

export function createAiService(options: {
  getSettings: () => Settings;
  getKey: (provider: string) => string | null;
  complete: (completion: AiCompletion) => Promise<string>;
  log?: (entry: AiLogEntry) => void;
}) {
  const running = new Map<string, AbortController>();
  return {
    async run(request: AiRequest): Promise<AiResponse> {
      const settings = options.getSettings();
      if (!settings.aiEnabled) return { status: 'disabled' };
      const target = resolve(settings, options.getKey);
      if (!target) return { status: 'no_key' };
      const baseUrl = usableBaseUrl(target.baseUrl);
      if (!baseUrl) return { status: 'bad_address' };
      if (
        !target.apiKey &&
        target.provider !== 'ollama' &&
        !target.id.startsWith('compatible:')
      )
        return { status: 'no_key' };
      const controller = new AbortController();
      running.set(request.requestId, controller);
      const prompt = buildAiPrompt(request);
      const started = Date.now();
      let response: AiResponse;
      let httpStatus: number | undefined;
      try {
        const text = await options.complete({
          provider: target.provider,
          model: target.model,
          baseUrl,
          apiKey: target.apiKey,
          prompt,
          signal: controller.signal,
        });
        response = { status: 'ok', text };
      } catch (error) {
        if (error instanceof AiProviderError) httpStatus = error.httpStatus;
        response = controller.signal.aborted
          ? { status: 'cancelled' }
          : {
              status: error instanceof AiProviderError ? error.code : 'failed',
            };
      } finally {
        running.delete(request.requestId);
      }
      if (settings.aiLogging !== false)
        options.log?.({
          time: new Date(started).toISOString(),
          provider: target.id,
          model: target.model,
          kind: request.kind,
          status: response.status,
          durationMs: Date.now() - started,
          sentCharacters:
            request.kind === 'transform'
              ? request.text.length + request.instruction.length
              : request.before.length + request.after.length,
          receivedCharacters:
            response.status === 'ok' ? response.text.length : 0,
          ...(httpStatus ? { httpStatus } : {}),
        });
      return response;
    },
    cancel(requestId: string) {
      running.get(requestId)?.abort();
    },
    dispose() {
      for (const controller of running.values()) controller.abort();
      running.clear();
    },
  };
}
