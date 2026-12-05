import { describe, expect, it, vi } from 'vitest';
import {
  AiProviderError,
  completeWithCompatibleApi,
} from '../../src/main/ai/compatible-provider';
import { completeWithAnthropic } from '../../src/main/ai/anthropic-provider';
import { createAiService } from '../../src/main/ai/service';

const prompt = {
  system: 'S',
  user: 'U',
  maxTokens: 10,
  effort: 'low' as const,
};
const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

async function anthropicError(response: Response) {
  return completeWithAnthropic({
    model: 'claude-haiku-5-5',
    apiKey: 'sk-ant-test',
    prompt,
    fetch: (async () => response) as unknown as typeof fetch,
  }).catch((error: unknown) => error);
}

describe('provider errors the user can act on', () => {
  it('tells an empty Anthropic balance apart from a generic failure', async () => {
    const error = await anthropicError(
      json(
        {
          type: 'error',
          error: {
            type: 'invalid_request_error',
            message:
              'Your credit balance is too low to access the Anthropic API.',
          },
        },
        400,
      ),
    );
    expect(error).toBeInstanceOf(AiProviderError);
    expect(error).toMatchObject({ code: 'billing', httpStatus: 400 });
  });

  it('treats a key without a workspace as a key problem', async () => {
    const error = await anthropicError(
      json(
        {
          type: 'error',
          error: {
            type: 'invalid_request_error',
            message:
              'This API key is not scoped to a workspace, so this request must include the anthropic-workspace-id header.',
          },
        },
        400,
      ),
    );
    expect(error).toMatchObject({ code: 'auth', httpStatus: 400 });
  });

  it('keeps the HTTP status of any other Anthropic failure', async () => {
    const error = await anthropicError(
      json(
        { type: 'error', error: { type: 'not_found_error', message: 'model' } },
        404,
      ),
    );
    expect(error).toMatchObject({ code: 'failed', httpStatus: 404 });
  });

  it('reports 402 Payment Required from a compatible provider as billing', async () => {
    const error = await completeWithCompatibleApi({
      provider: 'openai',
      model: 'm',
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'k',
      prompt,
      fetcher: (async () => json({}, 402)) as unknown as typeof fetch,
    }).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'billing', httpStatus: 402 });
  });

  it('writes the HTTP status to ai.log', async () => {
    const log = vi.fn();
    const service = createAiService({
      getSettings: () => ({
        aiEnabled: true,
        aiProvider: 'anthropic',
        aiModel: 'claude-haiku-5-5',
        aiBaseUrl: '',
        aiCompatibleProviders: [],
        aiLogging: true,
      }),
      getKey: () => 'sk-ant',
      complete: async () => {
        throw new AiProviderError('billing', 400);
      },
      log,
    });
    await expect(
      service.run({
        requestId: 'r',
        kind: 'transform',
        instruction: 'i',
        text: 't',
      }),
    ).resolves.toEqual({ status: 'billing' });
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'billing', httpStatus: 400 }),
    );
  });
});
