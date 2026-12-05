import { describe, expect, it, vi } from 'vitest';
import { createAiKeyring } from '../../src/main/ai/keyring';
import { createAiService, type AiCompletion } from '../../src/main/ai/service';

const request = {
  requestId: '11111111-1111-4111-8111-111111111111',
  kind: 'transform' as const,
  instruction: 'Resume',
  text: 'Texto',
};

function memorySecret(initial: string | null = null) {
  let value = initial;
  return {
    get: () => value,
    set: (next: string) => void (value = next),
    clear: () => void (value = null),
    persisted: () => true,
  };
}

describe('AI keys per provider, like Inkdrop', () => {
  it('keeps one key per provider in the keychain secret', () => {
    const keys = createAiKeyring(memorySecret(), {}, () => 'anthropic');
    keys.set('anthropic', 'sk-ant');
    keys.set('compatible:groq', 'gsk');
    expect(keys.get('anthropic')).toBe('sk-ant');
    expect(keys.get('compatible:groq')).toBe('gsk');
    keys.clear('anthropic');
    expect(keys.get('anthropic')).toBeNull();
    expect(keys.get('compatible:groq')).toBe('gsk');
  });

  it('keeps the key saved by older versions for the provider it was for', () => {
    const keys = createAiKeyring(memorySecret('sk-old'), {}, () => 'openai');
    expect(keys.get('openai')).toBe('sk-old');
    expect(keys.get('anthropic')).toBeNull();
  });

  it('reads ANTHROPIC_API_KEY and <PROVIDER>_API_KEY from the environment', () => {
    const keys = createAiKeyring(
      memorySecret(),
      { ANTHROPIC_API_KEY: 'env-ant', GROQ_API_KEY: 'env-groq' },
      () => 'anthropic',
    );
    expect(keys.get('anthropic')).toBe('env-ant');
    expect(keys.fromEnvironment('anthropic')).toBe(true);
    expect(keys.get('compatible:groq')).toBe('env-groq');
  });
});

describe('AI provider selection', () => {
  const groq = {
    id: 'groq',
    name: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-4',
  };
  const settings = {
    aiEnabled: true,
    aiProvider: 'auto',
    aiModel: 'claude-opus-5-5',
    aiBaseUrl: '',
    aiCompatibleProviders: [groq],
    aiLogging: true,
  };
  function setup(keys: Record<string, string>, overrides = {}) {
    const complete = vi.fn(async (_input: AiCompletion) => 'Resultado');
    const log = vi.fn();
    const service = createAiService({
      getSettings: () => ({ ...settings, ...overrides }),
      getKey: (provider) => keys[provider] ?? null,
      complete,
      log,
    });
    return { service, complete, log };
  }

  it('uses the first configured provider in Auto mode', async () => {
    let { service, complete } = setup({ anthropic: 'sk-ant' });
    await service.run(request);
    expect(complete.mock.calls[0][0]).toMatchObject({
      provider: 'anthropic',
      apiKey: 'sk-ant',
    });
    ({ service, complete } = setup({ 'compatible:groq': 'gsk' }));
    await service.run(request);
    expect(complete.mock.calls[0][0]).toMatchObject({
      provider: 'openai',
      baseUrl: groq.baseUrl,
      model: 'llama-4',
      apiKey: 'gsk',
    });
  });

  it('runs a chosen OpenAI-compatible provider with its address and model', async () => {
    const { service, complete } = setup({}, { aiProvider: 'compatible:groq' });
    expect(await service.run(request)).toMatchObject({ status: 'ok' });
    expect(complete.mock.calls[0][0]).toMatchObject({
      provider: 'openai',
      baseUrl: groq.baseUrl,
      apiKey: null,
    });
  });

  it('logs every call without the note text, unless logging is off', async () => {
    const { service, log } = setup({ anthropic: 'sk-ant' });
    await service.run(request);
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'anthropic',
        model: 'claude-opus-5-5',
        kind: 'transform',
        status: 'ok',
        sentCharacters: 11,
        receivedCharacters: 9,
      }),
    );
    expect(JSON.stringify(log.mock.calls[0][0])).not.toContain('Texto');
    const quiet = setup({ anthropic: 'sk-ant' }, { aiLogging: false });
    await quiet.service.run(request);
    expect(quiet.log).not.toHaveBeenCalled();
  });
});
