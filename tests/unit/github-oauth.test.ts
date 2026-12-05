import { describe, expect, it, vi } from 'vitest';
import {
  requestDeviceCode,
  waitForDeviceToken,
} from '../../src/main/github-oauth';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

describe('GitHub device flow, like Inkdrop "Connect GitHub"', () => {
  it('asks GitHub for a user code with only the client ID', async () => {
    const fetcher = vi.fn(async () =>
      json({
        device_code: 'dev',
        user_code: 'ABCD-1234',
        verification_uri: 'https://github.com/login/device',
        interval: 5,
        expires_in: 900,
      }),
    );
    await expect(
      requestDeviceCode('client', fetcher as typeof fetch),
    ).resolves.toEqual({
      deviceCode: 'dev',
      userCode: 'ABCD-1234',
      verificationUri: 'https://github.com/login/device',
      interval: 5,
      expiresIn: 900,
    });
    const [url, init] = fetcher.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe('https://github.com/login/device/code');
    expect(String(init.body)).toBe('client_id=client&scope=repo');
  });

  it('refuses a verification page outside github.com', async () => {
    const fetcher = async () =>
      json({
        device_code: 'dev',
        user_code: 'X',
        verification_uri: 'https://evil.example/login',
        interval: 5,
        expires_in: 900,
      });
    await expect(requestDeviceCode('client', fetcher)).rejects.toThrow();
  });

  it('waits while pending, slows down when asked and returns the token', async () => {
    const answers = [
      { error: 'authorization_pending' },
      { error: 'slow_down' },
      { access_token: 'gho_token', token_type: 'bearer' },
    ];
    const fetcher = vi.fn(async () => json(answers.shift()));
    const waits: number[] = [];
    const result = await waitForDeviceToken(
      'client',
      { deviceCode: 'dev', interval: 5, expiresIn: 900 },
      {
        fetcher: fetcher as typeof fetch,
        sleep: async (ms) => void waits.push(ms),
      },
    );
    expect(result).toEqual({ status: 'connected', token: 'gho_token' });
    expect(waits).toEqual([5000, 5000, 10000]);
  });

  it('reports a denied or expired code', async () => {
    const options = (error: string) => ({
      fetcher: (async () => json({ error })) as typeof fetch,
      sleep: async () => {},
    });
    const flow = { deviceCode: 'dev', interval: 1, expiresIn: 900 };
    await expect(
      waitForDeviceToken('client', flow, options('access_denied')),
    ).resolves.toEqual({ status: 'denied' });
    await expect(
      waitForDeviceToken('client', flow, options('expired_token')),
    ).resolves.toEqual({ status: 'expired' });
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      waitForDeviceToken(
        'client',
        { deviceCode: 'dev', interval: 1, expiresIn: 900 },
        {
          fetcher: (async () =>
            json({ error: 'authorization_pending' })) as typeof fetch,
          sleep: async () => {},
          signal: controller.signal,
        },
      ),
    ).resolves.toEqual({ status: 'cancelled' });
  });
});

describe('GitHub connection session', () => {
  const secret = () => {
    let value: string | null = null;
    return {
      get: () => value,
      set: (next: string) => void (value = next),
      clear: () => void (value = null),
      persisted: () => true,
    };
  };

  it('opens github.com, saves the token and reports the account', async () => {
    const { createGithubConnection } =
      await import('../../src/main/github-oauth');
    const token = secret();
    const opened: string[] = [];
    const fetcher = vi.fn(async (url: string) => {
      if (url.endsWith('/device/code'))
        return json({
          device_code: 'dev',
          user_code: 'ABCD-1234',
          verification_uri: 'https://github.com/login/device',
          interval: 1,
          expires_in: 900,
        });
      if (url.endsWith('/access_token')) return json({ access_token: 'gho_t' });
      return json({ login: 'octocat' });
    });
    const connection = createGithubConnection({
      clientId: 'client',
      token,
      openExternal: (url) => void opened.push(url),
      fetcher: fetcher as unknown as typeof fetch,
      sleep: async () => {},
    });
    await expect(connection.start()).resolves.toEqual({
      status: 'pending',
      userCode: 'ABCD-1234',
      verificationUri: 'https://github.com/login/device',
    });
    expect(opened).toEqual(['https://github.com/login/device']);
    await expect(connection.wait()).resolves.toEqual({
      status: 'connected',
      login: 'octocat',
    });
    expect(token.get()).toBe('gho_t');
    await expect(connection.account()).resolves.toBe('octocat');
  });

  it('explains when the OAuth App is not configured yet', async () => {
    const { createGithubConnection } =
      await import('../../src/main/github-oauth');
    const connection = createGithubConnection({
      clientId: '',
      token: secret(),
      openExternal: () => {},
    });
    await expect(connection.start()).resolves.toEqual({
      status: 'not_configured',
    });
  });
});
