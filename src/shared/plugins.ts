import { z } from './validation';
import { appErrorSchema } from './ipc';

export const PLUGIN_CHANNELS = {
  list: 'plugins:list',
  install: 'plugins:install',
  remove: 'plugins:remove',
  load: 'plugins:load',
  loadNative: 'plugins:load-native',
  openInit: 'plugins:open-init',
  browse: 'plugins:browse',
  installFromCatalog: 'plugins:install-from-catalog',
} as const;

export const pluginHostUrl = 'inknote-asset://plugin-host/index.html';
export const pluginNameSchema = z
  .string()
  .max(64)
  .regex(/^[a-z0-9][a-z0-9._-]*$/);
export const pluginInfoSchema = z
  .object({
    name: pluginNameSchema,
    version: z.string().max(64),
    description: z.string().max(500),
  })
  .strict();
export type PluginInfo = z.output<typeof pluginInfoSchema>;
export const pluginKeymapEntrySchema = z
  .object({
    selector: z.string().min(1).max(200),
    keystroke: z.string().min(1).max(80),
    command: z
      .string()
      .regex(/^[a-z0-9._-]+:[a-z0-9._-]+$/)
      .max(120),
  })
  .strict();
export type PluginKeymapEntry = z.output<typeof pluginKeymapEntrySchema>;
export const pluginBundleSchema = z
  .object({
    name: z.string().max(64),
    main: z.string().max(300),
    files: z.record(z.string().max(300), z.string()),
    keymap: z.array(pluginKeymapEntrySchema).max(200),
  })
  .strict();
export type PluginBundle = z.output<typeof pluginBundleSchema>;
// With plugins enabled the window has Node, so a plugin runs from its folder.
export const pluginNativeBundleSchema = z
  .object({
    name: z.string().max(64),
    root: z.string().max(4096),
    main: z.string().max(300),
    styles: z.array(z.string().max(1_000_000)).max(16),
    keymap: z.array(pluginKeymapEntrySchema).max(200),
    /** package.json's `configSchema`: setting defaults, as in Inkdrop. */
    configSchema: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();
export type PluginNativeBundle = z.output<typeof pluginNativeBundleSchema>;
export const pluginInstallResponseSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), name: z.string() }).strict(),
  z.object({ ok: z.literal(false), message: z.string().max(300) }).strict(),
]);
export type PluginInstallResponse = z.output<
  typeof pluginInstallResponseSchema
>;

const result = <T extends z.ZodType>(data: T) =>
  z.discriminatedUnion('ok', [
    z.object({ ok: z.literal(true), data }).strict(),
    z.object({ ok: z.literal(false), error: appErrorSchema }).strict(),
  ]);
export const pluginListResultSchema = result(z.array(pluginInfoSchema));
export const pluginInstallResultSchema = result(
  pluginInstallResponseSchema.nullable(),
);
export const pluginLoadResultSchema = result(pluginBundleSchema.nullable());
export const pluginNativeLoadResultSchema = result(
  pluginNativeBundleSchema.nullable(),
);
export const pluginDoneResultSchema = result(z.boolean());

export const pluginBrowseInputSchema = z
  .object({
    query: z.string().trim().max(100).default(''),
  })
  .strict();
export type PluginBrowseInput = z.input<typeof pluginBrowseInputSchema>;
export const registryPluginSchema = z
  .object({
    name: pluginNameSchema,
    version: z.string().max(64),
    description: z.string().max(2000),
    downloads: z.number().nonnegative(),
    dependencies: z.number().int().nonnegative(),
  })
  .strict();
export type RegistryPlugin = z.output<typeof registryPluginSchema>;

/** Whether the catalog has a later release than the installed one. */
export function isNewerVersion(available: string, installed: string) {
  const parts = (version: string) =>
    version.split('-')[0].split('.').map(Number);
  const current = parts(installed);
  for (const [index, part] of parts(available).entries())
    if (part !== (current[index] ?? 0)) return part > (current[index] ?? 0);
  return false;
}
export const pluginBrowseResultSchema = result(z.array(registryPluginSchema));
export const pluginCatalogInstallResultSchema = result(
  pluginInstallResponseSchema,
);
