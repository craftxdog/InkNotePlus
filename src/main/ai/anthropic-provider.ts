import Anthropic from '@anthropic-ai/sdk';
import { AiProviderError } from './compatible-provider';
import type { AiPrompt } from './prompts';

// These models accept effort and server-side fallback after a safety refusal.
const currentModels = new Set([
  'claude-fable-5-2',
  'claude-fable-5-1',
  'claude-opus-5-5',
  'claude-opus-5',
  'claude-sonnet-5-5',
]);

export function anthropicRequest(model: string, prompt: AiPrompt) {
  return {
    model,
    max_tokens: prompt.maxTokens,
    system: prompt.system,
    messages: [{ role: 'user' as const, content: prompt.user }],
    ...(currentModels.has(model)
      ? {
          output_config: { effort: prompt.effort },
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default' as const,
        }
      : {}),
  };
}

export async function completeWithAnthropic(options: {
  model: string;
  apiKey: string;
  prompt: AiPrompt;
  signal?: AbortSignal;
  fetch?: typeof fetch;
}) {
  const client = new Anthropic({
    apiKey: options.apiKey,
    timeout: 120_000,
    maxRetries: 1,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });
  try {
    const response = await client.beta.messages.create(
      anthropicRequest(options.model, options.prompt),
      { signal: options.signal },
    );
    if (response.stop_reason === 'refusal')
      throw new AiProviderError('refused');
    return response.content
      .flatMap((block) => (block.type === 'text' ? [block.text] : []))
      .join('');
  } catch (error) {
    if (error instanceof Anthropic.APIUserAbortError)
      throw new AiProviderError('cancelled');
    if (error instanceof AiProviderError) throw error;
    if (!(error instanceof Anthropic.APIError))
      throw new AiProviderError('failed');
    const status = error.status;
    if (
      error instanceof Anthropic.AuthenticationError ||
      error instanceof Anthropic.PermissionDeniedError
    )
      throw new AiProviderError('auth', status);
    if (error instanceof Anthropic.RateLimitError)
      throw new AiProviderError('rate_limit', status);
    // A key that isn't scoped to a workspace can't be used on its own.
    if (status === 400 && /not scoped to a workspace/i.test(error.message))
      throw new AiProviderError('auth', status);
    // Anthropic answers 400 when the account has no credit left.
    if (status === 400 && /credit balance/i.test(error.message))
      throw new AiProviderError('billing', status);
    throw new AiProviderError('failed', status);
  }
}
