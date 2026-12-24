import { describe, expect, it } from 'vitest';

import {
  createContentSecurityPolicy,
  isEmbedRequest,
} from '../../src/main/security';

describe('createContentSecurityPolicy', () => {
  it('keeps Vite styles usable when the main process also provides an editor nonce', () => {
    const policy = createContentSecurityPolicy(
      true,
      'http://localhost:5173',
      'testNonce012345678901234567890123',
    );
    expect(policy).toContain("style-src 'self' 'unsafe-inline'");
    // CSP ignores unsafe-inline if a nonce is also present in the source list.
    expect(policy).not.toContain('nonce-');
    expect(policy).toContain("script-src 'self'");
  });
  it('does not allow development servers in production', () => {
    const policy = createContentSecurityPolicy(false);

    expect(policy).toContain("connect-src 'self'");
    expect(policy).not.toContain('localhost');
    expect(policy).toContain("style-src-attr 'unsafe-inline'");
    expect(policy).not.toContain("style-src 'self' 'unsafe-inline'");
  });

  it('allows only local Vite connections during development without inline scripts', () => {
    const policy = createContentSecurityPolicy(true, 'http://localhost:5174');

    expect(policy).toContain('ws://localhost:5174');
    expect(policy).toContain('http://localhost:5174');
    expect(policy).toContain("script-src 'self'");
    expect(policy).not.toContain("script-src 'self' 'unsafe-inline'");
    expect(policy).toContain("style-src 'self' 'unsafe-inline'");
  });
});

describe('isEmbedRequest', () => {
  const isolated = 'inknote-asset://plugin-host/index.html';
  const page = { url: 'file:///index.html', parent: null };
  const embed = { url: 'https://em.ink.md/youtube.html', parent: page };
  const allowed = (url: string, frame: typeof embed | typeof page) =>
    isEmbedRequest(url, frame, isolated);

  it('lets a frame load the embed page and what that page shows', () => {
    expect(allowed('https://em.ink.md/twitter.html?url=x', page)).toBe(true);
    expect(
      allowed('https://www.youtube.com/embed/1', {
        url: 'about:blank',
        parent: embed,
      } as never),
    ).toBe(true);
  });

  it('refuses any other site, look-alikes and isolated plugins', () => {
    expect(allowed('https://www.youtube.com/embed/1', page)).toBe(false);
    expect(allowed('https://em.ink.md.example.com/', page)).toBe(false);
    expect(allowed('http://em.ink.md/', page)).toBe(false);
    expect(
      allowed('https://em.ink.md/?note=secret', {
        url: isolated,
        parent: page,
      }),
    ).toBe(false);
  });
});
