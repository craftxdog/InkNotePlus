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
  constructor(private readonly download: FetchResource) {}
  private async json(url: string) {
    return JSON.parse(
      new TextDecoder().decode(await this.download(url, 4_000_000)),
    ) as unknown;
  }
  async browse({
    query = '',
    page = 0,
    sort = 'majority',
  }: {
    query?: string;
    page?: number;
    sort?: 'majority' | 'recency' | 'newness';
  }): Promise<RegistryPlugin[]> {
    const url = query.trim()
      ? `${base}/search?q=${encodeURIComponent(query.trim())}`
      : `${base}/?sort=${sort}&page=${page}`;
    return z
      .array(packageInfo)
      .max(500)
      .parse(await this.json(url))
      .filter((row) => !row.metadata.theme && compatible(row))
      .map((row) => ({
        name: row.name,
        version: row.releases.latest,
        description: row.metadata.description,
        downloads: row.downloads,
        dependencies: Object.keys(row.metadata.dependencies ?? {}).length,
      }));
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
