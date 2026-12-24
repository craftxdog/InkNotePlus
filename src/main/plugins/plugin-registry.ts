import { z } from '../../shared/validation';

const metadata = z.object({
  name: z.string(),
  version: z.string(),
  description: z.string().default(''),
  theme: z.union([z.boolean(), z.string()]).optional(),
  dependencies: z.record(z.string(), z.string()).optional(),
});
const packageInfo = z.object({
  name: z.string(),
  downloads: z.number().default(0),
  metadata,
  releases: z.object({ latest: z.string() }),
  // Inkdrop versions the plugin works with. Inkdrop 5 plugins use
  // CodeMirror 5 and cannot run on InkNote's CodeMirror 6 editor.
  compatibleMajors: z.array(z.number()).optional(),
});
const compatible = (row: { compatibleMajors?: number[] }) =>
  !row.compatibleMajors || row.compatibleMajors.includes(6);
const base = 'https://api.inkdrop.app/v2/packages';
// The service slows down when asked for many pages together.
const pagesAtOnce = 3;
const pageAttempts = 3;
const maxPages = 60;
const cacheTime = 10 * 60_000;
export type FetchResource = (
  url: string,
  maxBytes: number,
) => Promise<Uint8Array>;

export interface RegistryPlugin {
  name: string;
  version: string;
  description: string;
  downloads: number;
  /** npm packages InkNote installs with the plugin. */
  dependencies: number;
}

// Inkdrop's package catalog: the routes `ipm` uses, without the themes.
export class PluginRegistry {
  private cached: { at: number; plugins: Promise<RegistryPlugin[]> } | null =
    null;
  constructor(private readonly download: FetchResource) {}
  private async json(url: string) {
    return JSON.parse(
      new TextDecoder().decode(await this.download(url, 4_000_000)),
    ) as unknown;
  }
  // The catalog answers ten packages at a time, with themes and Inkdrop 5
  // plugins among them, so a single page may hold no plugin at all. Read it
  // whole once and let the list search and paginate what InkNote can run.
  async browse({ query = '' }: { query?: string } = {}): Promise<
    RegistryPlugin[]
  > {
    const term = query.trim().toLowerCase();
    const plugins = await this.catalog();
    return term
      ? plugins.filter(({ name, description }) =>
          `${name} ${description}`.toLowerCase().includes(term),
        )
      : plugins;
  }
  private catalog(): Promise<RegistryPlugin[]> {
    if (this.cached && Date.now() - this.cached.at < cacheTime)
      return this.cached.plugins;
    const entry = { at: Date.now(), plugins: this.readCatalog() };
    this.cached = entry;
    // A failure is not remembered, so the next visit tries again.
    entry.plugins.catch(() => {
      if (this.cached === entry) this.cached = null;
    });
    return entry.plugins;
  }
  // With some twenty requests, one slow answer must not lose the whole list.
  private async page(number: number): Promise<unknown> {
    const url = `${base}/?sort=majority&page=${number}`;
    for (let attempt = 1; attempt < pageAttempts; attempt++) {
      try {
        return await this.json(url);
      } catch {
        // Try again; the last attempt reports its error.
      }
    }
    return this.json(url);
  }
  private async readCatalog(): Promise<RegistryPlugin[]> {
    const plugins = new Map<string, RegistryPlugin>();
    for (let start = 0; start < maxPages; start += pagesAtOnce) {
      const pages = await Promise.all(
        Array.from({ length: pagesAtOnce }, async (_, index) =>
          z
            .array(packageInfo)
            .max(500)
            .parse(await this.page(start + index)),
        ),
      );
      for (const row of pages.flat())
        if (!row.metadata.theme && compatible(row) && !plugins.has(row.name))
          plugins.set(row.name, {
            name: row.name,
            version: row.releases.latest,
            description: row.metadata.description,
            downloads: row.downloads,
            dependencies: Object.keys(row.metadata.dependencies ?? {}).length,
          });
      if (pages.some((page) => page.length === 0)) break;
    }
    return [...plugins.values()];
  }
  async package(name: string) {
    let raw: unknown;
    try {
      raw = await this.json(`${base}/${encodeURIComponent(name)}`);
    } catch (error) {
      // Asked as Inkdrop 6, the catalog answers 404 for Inkdrop 5 plugins.
      if (error instanceof Error && error.message === 'not_found')
        throw new Error('not_compatible');
      throw error;
    }
    const info = packageInfo.parse(raw);
    if (info.metadata.theme) throw new Error('not_a_plugin');
    if (!compatible(info)) throw new Error('not_compatible');
    const version = info.releases.latest;
    if (!/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version))
      throw new Error('invalid_package');
    return {
      bytes: await this.download(
        `${base}/${encodeURIComponent(name)}/versions/${version}/tarball`,
        50_000_000,
      ),
      dependencies: info.metadata.dependencies ?? {},
    };
  }
}
