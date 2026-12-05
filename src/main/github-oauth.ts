import { z } from '../shared/validation';

// GitHub's OAuth device flow, the same "Connect GitHub" Inkdrop v6 offers.
// It needs only the OAuth App's public client ID: no secret ships in the app.
// https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps#device-flow

const deviceCodeSchema = z.object({
  device_code: z.string().min(1),
  user_code: z.string().min(1),
  verification_uri: z
    .url()
    .refine((value) => new URL(value).hostname === 'github.com'),
  interval: z.number().int().positive().default(5),
  expires_in: z.number().int().positive(),
});

const tokenSchema = z.union([
  z.object({ access_token: z.string().min(1) }),
  z.object({ error: z.string() }),
]);

export interface DeviceCode {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  interval: number;
  expiresIn: number;
}

export type DeviceTokenResult =
  | { status: 'connected'; token: string }
  | { status: 'denied' | 'expired' | 'cancelled' | 'failed' };

const form = (values: Record<string, string>) =>
  new URLSearchParams(values).toString();

async function post(url: string, body: string, fetcher: typeof fetch) {
  const response = await fetcher(url, {
    method: 'POST',
    body,
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
    headers: {
      accept: 'application/json',
      'content-type': 'application/x-www-form-urlencoded',
      'user-agent': 'InkNote',
    },
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  return response.json() as Promise<unknown>;
}

export async function requestDeviceCode(
  clientId: string,
  fetcher: typeof fetch = fetch,
): Promise<DeviceCode> {
  const data = deviceCodeSchema.parse(
    await post(
      'https://github.com/login/device/code',
      // `repo` is the only scope that lets snippets read private repositories.
      form({ client_id: clientId, scope: 'repo' }),
      fetcher,
    ),
  );
  return {
    deviceCode: data.device_code,
    userCode: data.user_code,
    verificationUri: data.verification_uri,
    interval: data.interval,
    expiresIn: data.expires_in,
  };
}

export async function waitForDeviceToken(
  clientId: string,
  flow: Pick<DeviceCode, 'deviceCode' | 'interval' | 'expiresIn'>,
  {
    fetcher = fetch,
    sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
    signal,
  }: {
    fetcher?: typeof fetch;
    sleep?: (ms: number) => Promise<unknown>;
    signal?: AbortSignal;
  } = {},
): Promise<DeviceTokenResult> {
  let interval = flow.interval * 1000;
  const deadline = Date.now() + flow.expiresIn * 1000;
  while (Date.now() < deadline) {
    if (signal?.aborted) return { status: 'cancelled' };
    await sleep(interval);
    if (signal?.aborted) return { status: 'cancelled' };
    let answer: z.output<typeof tokenSchema>;
    try {
      answer = tokenSchema.parse(
        await post(
          'https://github.com/login/oauth/access_token',
          form({
            client_id: clientId,
            device_code: flow.deviceCode,
            grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
          }),
          fetcher,
        ),
      );
    } catch {
      return { status: 'failed' };
    }
    if ('access_token' in answer)
      return { status: 'connected', token: answer.access_token };
    if (answer.error === 'authorization_pending') continue;
    if (answer.error === 'slow_down') {
      interval += 5000;
      continue;
    }
    if (answer.error === 'access_denied') return { status: 'denied' };
    if (answer.error === 'expired_token') return { status: 'expired' };
    return { status: 'failed' };
  }
  return { status: 'expired' };
}

export async function fetchGithubLogin(
  token: string,
  fetcher: typeof fetch = fetch,
): Promise<string | null> {
  try {
    const response = await fetcher('https://api.github.com/user', {
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'user-agent': 'InkNote',
      },
    });
    if (!response.ok) return null;
    const user = z
      .object({ login: z.string() })
      .safeParse(await response.json());
    return user.success ? user.data.login : null;
  } catch {
    return null;
  }
}

interface TokenStore {
  get(): string | null;
  set(value: string): void;
}

export type GithubConnectStart =
  | { status: 'pending'; userCode: string; verificationUri: string }
  | { status: 'not_configured' | 'failed' };

export type GithubConnectResult =
  | { status: 'connected'; login: string | null }
  | { status: 'denied' | 'expired' | 'cancelled' | 'failed' };

// One "Connect GitHub" attempt at a time: start shows the code and opens
// github.com, wait resolves when the user approves (or not).
export function createGithubConnection({
  clientId,
  token,
  openExternal,
  fetcher = fetch,
  sleep,
}: {
  clientId: string;
  token: TokenStore;
  openExternal: (url: string) => unknown;
  fetcher?: typeof fetch;
  sleep?: (ms: number) => Promise<unknown>;
}) {
  let pending: { flow: DeviceCode; controller: AbortController } | null = null;
  return {
    async start(): Promise<GithubConnectStart> {
      if (!clientId) return { status: 'not_configured' };
      pending?.controller.abort();
      pending = null;
      try {
        const flow = await requestDeviceCode(clientId, fetcher);
        pending = { flow, controller: new AbortController() };
        await openExternal(flow.verificationUri);
        return {
          status: 'pending',
          userCode: flow.userCode,
          verificationUri: flow.verificationUri,
        };
      } catch {
        return { status: 'failed' };
      }
    },
    async wait(): Promise<GithubConnectResult> {
      const current = pending;
      if (!current) return { status: 'cancelled' };
      const result = await waitForDeviceToken(clientId, current.flow, {
        fetcher,
        sleep,
        signal: current.controller.signal,
      });
      if (pending === current) pending = null;
      if (result.status !== 'connected') return result;
      token.set(result.token);
      return {
        status: 'connected',
        login: await fetchGithubLogin(result.token, fetcher),
      };
    },
    cancel() {
      pending?.controller.abort();
      pending = null;
      return true;
    },
    async account() {
      const value = token.get();
      return value ? fetchGithubLogin(value, fetcher) : null;
    },
  };
}
