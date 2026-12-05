import { describe, expect, it, vi } from 'vitest';
import { PluginRegistry } from '../../src/main/plugins/plugin-registry';
import { downloadResource } from '../../src/main/themes/download';

const info = (name: string, extra: object = {}) => ({
  name,
  downloads: 10,
  releases: { latest: '1.0.0' },
  compatibleMajors: [5, 6],
  metadata: { name, version: '1.0.0', description: `${name} plugin`, ...extra },
});

describe('plugin catalog', () => {
  it('lists plugins only, with their npm dependencies', async () => {
    const download = vi.fn(async () =>
      new TextEncoder().encode(
        JSON.stringify([
          info('vim'),
          info('math', { dependencies: { katex: '^0.16.0' } }),
          info('nord', { theme: true }),
        ]),
      ),
    );
    const registry = new PluginRegistry(download);
    expect(await registry.browse({})).toEqual([
      {
        name: 'vim',
        version: '1.0.0',
        description: 'vim plugin',
        downloads: 10,
        dependencies: 0,
      },
      {
        name: 'math',
        version: '1.0.0',
        description: 'math plugin',
        downloads: 10,
        dependencies: 1,
      },
    ]);
    expect(download).toHaveBeenCalledWith(
      'https://api.inkdrop.app/v2/packages/?sort=majority&page=0',
      4_000_000,
    );
    await registry.browse({ query: 'vim mode' });
    expect(download).toHaveBeenLastCalledWith(
      'https://api.inkdrop.app/v2/packages/search?q=vim%20mode',
      4_000_000,
    );
  });

  it('downloads the latest release and returns its dependencies', async () => {
    const download = vi.fn(async (url: string) =>
      url.endsWith('/tarball')
        ? new Uint8Array([1])
        : new TextEncoder().encode(
            JSON.stringify(
              info('math', { dependencies: { katex: '^0.16.0' } }),
            ),
          ),
    );
    const registry = new PluginRegistry(download);
    expect(await registry.package('math')).toEqual({
      bytes: new Uint8Array([1]),
      dependencies: { katex: '^0.16.0' },
    });
    expect(download).toHaveBeenLastCalledWith(
      'https://api.inkdrop.app/v2/packages/math/versions/1.0.0/tarball',
      50_000_000,
    );
    await expect(
      new PluginRegistry(async () =>
        new TextEncoder().encode(JSON.stringify(info('nord', { theme: true }))),
      ).package('nord'),
    ).rejects.toThrow('not_a_plugin');
  });
});

describe('resource downloads', () => {
  it('starts only from the allowed origins', async () => {
    const fetcher = vi.fn(async () => new Response(new Uint8Array([1])));
    expect(
      await downloadResource(fetcher, 'https://registry.npmjs.org/katex', 10, [
        'https://registry.npmjs.org',
      ]),
    ).toEqual(new Uint8Array([1]));
    await expect(
      downloadResource(fetcher, 'https://api.inkdrop.app/v2/packages/', 10, [
        'https://registry.npmjs.org',
      ]),
    ).rejects.toThrow();
  });

  it('leaves out plugins written only for Inkdrop 5 (CodeMirror 5)', async () => {
    const old = { ...info('table-editor'), compatibleMajors: [5] };
    const download = vi.fn(async () =>
      new TextEncoder().encode(JSON.stringify([info('vim'), old])),
    );
    const registry = new PluginRegistry(download);
    expect((await registry.browse({})).map((row) => row.name)).toEqual(['vim']);
    download.mockImplementation(async () =>
      new TextEncoder().encode(JSON.stringify(old)),
    );
    await expect(registry.package('table-editor')).rejects.toThrow(
      'not_compatible',
    );
  });

  it('reports a plugin the catalog has no Inkdrop 6 release of as not compatible', async () => {
    const response = new Response(
      JSON.stringify({ error: 'not_found', message: 'No compatible version' }),
      { status: 404 },
    );
    const registry = new PluginRegistry((url, max) =>
      downloadResource(async () => response, url, max, [
        'https://api.inkdrop.app',
      ]),
    );
    await expect(registry.package('table-editor')).rejects.toThrow(
      'not_compatible',
    );
  });
});
