import { describe, expect, it, vi } from 'vitest';
import { githubLinkTitle, parseGithubUrl } from '../../src/main/github-titles';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

describe('rich titles for GitHub links, like Inkdrop', () => {
  it('recognises repositories, issues, pull requests, commits and files', () => {
    expect(parseGithubUrl('https://github.com/o/r')).toEqual({
      kind: 'repo',
      owner: 'o',
      repo: 'r',
    });
    expect(parseGithubUrl('https://github.com/o/r/issues/12')).toMatchObject({
      kind: 'issue',
      number: 12,
    });
    expect(parseGithubUrl('https://github.com/o/r/pull/5/files')).toMatchObject(
      { kind: 'pull', number: 5 },
    );
    expect(
      parseGithubUrl('https://github.com/o/r/commit/abcdef1234567'),
    ).toMatchObject({ kind: 'commit', sha: 'abcdef1234567' });
    expect(
      parseGithubUrl('https://github.com/o/r/blob/main/src/a.ts#L1-L3'),
    ).toMatchObject({ kind: 'file', ref: 'main', path: 'src/a.ts' });
    expect(parseGithubUrl('https://example.com/o/r')).toBeNull();
    expect(parseGithubUrl('https://github.com/settings/profile')).toBeNull();
  });

  it('asks the GitHub API with the connected account and builds the title', async () => {
    const fetcher = vi.fn(async (url: string) =>
      url.endsWith('/issues/12')
        ? json({ title: 'Tab no crea columnas' })
        : url.endsWith('/pulls/5')
          ? json({ title: 'Tablas como Inkdrop' })
          : url.includes('/commits/')
            ? json({ commit: { message: 'feat: tablas\n\ncuerpo' } })
            : json({ full_name: 'o/r', description: 'Notas en Markdown' }),
    );
    const title = (url: string) =>
      githubLinkTitle(url, 'gho_t', fetcher as unknown as typeof fetch);
    await expect(title('https://github.com/o/r')).resolves.toBe(
      'o/r: Notas en Markdown',
    );
    await expect(title('https://github.com/o/r/issues/12')).resolves.toBe(
      'Tab no crea columnas · Issue #12 · o/r',
    );
    await expect(title('https://github.com/o/r/pull/5')).resolves.toBe(
      'Tablas como Inkdrop · Pull Request #5 · o/r',
    );
    await expect(
      title('https://github.com/o/r/commit/abcdef1234567'),
    ).resolves.toBe('feat: tablas · o/r@abcdef1');
    await expect(
      title('https://github.com/o/r/blob/main/src/a.ts'),
    ).resolves.toBe('src/a.ts at main · o/r');
    const [url, init] = fetcher.mock.calls[1] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe('https://api.github.com/repos/o/r/issues/12');
    expect((init.headers as Record<string, string>).authorization).toBe(
      'Bearer gho_t',
    );
  });

  it('gives up quietly so the page title is used instead', async () => {
    await expect(
      githubLinkTitle('https://github.com/o/r/issues/1', null, (async () =>
        json({}, 404)) as unknown as typeof fetch),
    ).resolves.toBeNull();
    await expect(
      githubLinkTitle('https://example.com', null),
    ).resolves.toBeNull();
  });
});
