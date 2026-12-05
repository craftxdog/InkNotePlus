import { z } from '../shared/validation';

// Inkdrop v6 titles pasted GitHub links from the GitHub API, so private
// repositories work with the connected account.

export type GithubLink =
  | { kind: 'repo'; owner: string; repo: string }
  | { kind: 'issue' | 'pull'; owner: string; repo: string; number: number }
  | { kind: 'commit'; owner: string; repo: string; sha: string }
  | { kind: 'file'; owner: string; repo: string; ref: string; path: string };

// Top-level github.com pages that are not owners.
const reserved = new Set([
  'settings',
  'orgs',
  'marketplace',
  'notifications',
  'explore',
  'topics',
  'login',
  'features',
  'sponsors',
  'apps',
  'search',
]);
const segment = /^[\w.-]+$/u;

export function parseGithubUrl(value: string): GithubLink | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.hostname !== 'github.com') return null;
  const [owner, repo, type, id, ...rest] = url.pathname
    .split('/')
    .filter(Boolean)
    .map(decodeURIComponent);
  if (!owner || !repo || reserved.has(owner)) return null;
  if (!segment.test(owner) || !segment.test(repo)) return null;
  const base = { owner, repo: repo.replace(/\.git$/u, '') };
  if (!type) return { kind: 'repo', ...base };
  if ((type === 'issues' || type === 'pull') && /^\d+$/u.test(id ?? ''))
    return {
      kind: type === 'issues' ? 'issue' : 'pull',
      ...base,
      number: Number(id),
    };
  if (type === 'commit' && /^[0-9a-f]{7,40}$/iu.test(id ?? ''))
    return { kind: 'commit', ...base, sha: id! };
  if ((type === 'blob' || type === 'tree') && id && rest.length)
    return { kind: 'file', ...base, ref: id, path: rest.join('/') };
  return null;
}

const repoSchema = z.object({
  full_name: z.string(),
  description: z.string().nullable().optional(),
});
const titledSchema = z.object({ title: z.string() });
const commitSchema = z.object({ commit: z.object({ message: z.string() }) });

async function api(
  path: string,
  token: string | null,
  fetcher: typeof fetch,
): Promise<unknown> {
  const response = await fetcher(`https://api.github.com${path}`, {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
    headers: {
      accept: 'application/vnd.github+json',
      'user-agent': 'InkNote',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  return response.json();
}

export async function githubLinkTitle(
  url: string,
  token: string | null,
  fetcher: typeof fetch = fetch,
): Promise<string | null> {
  const link = parseGithubUrl(url);
  if (!link) return null;
  const name = `${link.owner}/${link.repo}`;
  const repoPath = `/repos/${encodeURIComponent(link.owner)}/${encodeURIComponent(link.repo)}`;
  try {
    switch (link.kind) {
      case 'repo': {
        const repo = repoSchema.parse(await api(repoPath, token, fetcher));
        return repo.description
          ? `${repo.full_name}: ${repo.description}`
          : repo.full_name;
      }
      case 'issue':
      case 'pull': {
        const item = titledSchema.parse(
          await api(
            `${repoPath}/${link.kind === 'issue' ? 'issues' : 'pulls'}/${link.number}`,
            token,
            fetcher,
          ),
        );
        const label = link.kind === 'issue' ? 'Issue' : 'Pull Request';
        return `${item.title} · ${label} #${link.number} · ${name}`;
      }
      case 'commit': {
        const commit = commitSchema.parse(
          await api(`${repoPath}/commits/${link.sha}`, token, fetcher),
        );
        const subject = commit.commit.message.split('\n')[0]!.trim();
        return `${subject} · ${name}@${link.sha.slice(0, 7)}`;
      }
      case 'file':
        return `${link.path} at ${link.ref} · ${name}`;
    }
  } catch {
    return null;
  }
}
