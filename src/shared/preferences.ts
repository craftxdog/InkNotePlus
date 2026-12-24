import { pluginNameSchema } from './plugins';
import {
  aiProviderChoiceSchema,
  compatibleProviderSchema,
  defaultAiModels,
} from './ai';
import { z } from './validation';
import {
  appErrorSchema,
  noteSortSchema,
  notebookScopeSchema,
  unfiledScope,
} from './ipc';
import { keybindingsSchema, keystrokeSchema } from './keybindings';
import { tagNameSchema } from './tags';

export const themeIdSchema = z
  .string()
  .max(100)
  .regex(/^[a-z][a-z0-9-]*$/);
// Chrome extension ids use the letters a to p, and Firefox uses a UUID.
export const extensionOriginSchema = z
  .string()
  .regex(
    /^(?:chrome-extension:\/\/[a-p]{32}|moz-extension:\/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/,
  );
// What apps and AI agents can reach through the local API and MCP.
export const localApiScopeSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('all') }).strict(),
  z.object({ type: z.literal('notebook'), notebookId: z.uuid() }).strict(),
  z.object({ type: z.literal('tag'), tag: tagNameSchema }).strict(),
]);
export type LocalApiScope = z.output<typeof localApiScopeSchema>;
export const editorModeSchema = z.enum(['edit', 'split', 'preview']);
export const lineWrappingSchema = z.preprocess(
  (value) => (value === true ? 'all' : value === false ? 'off' : value),
  z.enum(['off', 'all', 'prose', 'cursor']),
);
export type LineWrapping = z.output<typeof lineWrappingSchema>;
// Balanced thins after a day, extended after 30 days, and all never deletes.
export const revisionHistorySchema = z.enum(['balanced', 'extended', 'all']);
export type RevisionHistory = z.output<typeof revisionHistorySchema>;
// `theme` keeps the accent the theme author chose.
export const accentColorSchema = z.enum([
  'theme',
  'blue',
  'violet',
  'pink',
  'red',
  'orange',
  'green',
  'teal',
]);
const fontFamilySchema = z
  .string()
  .max(240)
  .regex(/^[\p{L}\p{N}\s_,'"\u002e-]*$/u);
const fields = {
  developmentMode: z.boolean(),
  checkForUpdates: z.boolean(),
  globalToggleShortcut: keystrokeSchema,
  globalQuickNoteShortcut: keystrokeSchema,
  trayEnabled: z.boolean(),
  aiEnabled: z.boolean(),
  aiProvider: aiProviderChoiceSchema,
  aiCompatibleProviders: z.array(compatibleProviderSchema).max(10),
  // Inkdrop appends every provider call to ai.log; on by default.
  aiLogging: z.boolean(),
  aiModel: z.string().max(200),
  aiBaseUrl: z.string().max(2048),
  // Inkdrop's next edit suggestions: Automatic, Manual (Alt+\) or Disabled.
  aiSuggestMode: z.enum(['manual', 'auto', 'disabled']),
  // The user's own assistant actions, next to the presets, like Inkdrop.
  aiCustomPrompts: z
    .array(
      z
        .object({
          label: z.string().trim().min(1).max(60),
          instruction: z.string().trim().min(1).max(2000),
        })
        .strict(),
    )
    .max(20),
  syncProxy: z.string().max(300),
  remoteImages: z.enum(['blocked', 'allowed']),
  remoteImageNotes: z.array(z.uuid()).max(1000),
  enabledPlugins: z.array(pluginNameSchema).max(100),
  initScriptEnabled: z.boolean(),
  localApiEnabled: z.boolean(),
  localApiPort: z.number().int().min(1024).max(65_535),
  localApiExtensionOrigins: z.array(extensionOriginSchema).max(10),
  localApiScope: localApiScopeSchema,
  localApiReadOnly: z.boolean(),
  theme: themeIdSchema,
  followSystemTheme: z.boolean(),
  lightTheme: themeIdSchema,
  darkTheme: themeIdSchema,
  sidebarWidth: z.number().int().min(160).max(400),
  noteListWidth: z.number().int().min(220).max(480),
  editorMode: editorModeSchema,
  // Where the Editor / Both / Preview selector sits: top bar or right edge.
  editorModeSwitchPlacement: z.enum(['top', 'side']),
  splitRatio: z.number().int().min(20).max(80),
  defaultNotebookId: z.uuid().nullable(),
  notebookScopeId: notebookScopeSchema.nullable(),
  expandedNotebookIds: z.array(z.uuid()).max(1000),
  showNoteCounts: z.boolean(),
  noteSort: noteSortSchema,
  editorFontFamily: fontFamilySchema,
  editorFontSize: z.number().int().min(10).max(40),
  editorLineHeight: z.number().min(1).max(3),
  lineNumbers: z.boolean(),
  lineWrapping: lineWrappingSchema,
  readableLineLength: z.boolean(),
  readableWidth: z.number().int().min(500).max(1600),
  dimInactiveLines: z.boolean(),
  steadyCaret: z.boolean(),
  accentColor: accentColorSchema,
  noteListDensity: z.enum(['comfortable', 'compact']),
  reduceMotion: z.boolean(),
  showStatusBar: z.boolean(),
  reopenLastNote: z.boolean(),
  // How many tags the sidebar lists before «Ver todas»; 0 lists them all.
  sidebarTagLimit: z.number().int().min(0).max(100),
  wrapTables: z.boolean(),
  findBarPlacement: z.enum(['floating', 'fixed']),
  blurDialogBackdrop: z.boolean(),
  showShareButton: z.boolean(),
  revisionHistory: revisionHistorySchema,
  keyboardMode: z.enum(['standard', 'vim']),
  activeLine: z.boolean(),
  spellcheck: z.boolean(),
  linkTitleFetch: z.boolean(),
  showToolbar: z.boolean(),
  toolbarPlacement: z.enum(['fixed', 'floating']),
  previewFontFamily: fontFamilySchema,
  previewFontSize: z.number().int().min(10).max(40),
  previewLineHeight: z.number().min(1).max(3),
  syncScroll: z.boolean(),
  mathEnabled: z.boolean(),
  mermaidEnabled: z.boolean(),
  mermaidPanZoom: z.boolean(),
  mermaidToolbar: z.boolean(),
  codeLineNumbers: z.boolean(),
  keybindings: keybindingsSchema,
};
const recordSchema = z.object(fields).strict();
export type Preferences = z.output<typeof recordSchema>;
export const defaultPreferences: Preferences = {
  developmentMode: false,
  checkForUpdates: true,
  globalToggleShortcut: '',
  globalQuickNoteShortcut: '',
  trayEnabled: false,
  aiEnabled: false,
  aiProvider: 'anthropic',
  aiCompatibleProviders: [],
  aiLogging: true,
  aiModel: defaultAiModels.anthropic,
  aiBaseUrl: '',
  aiSuggestMode: 'manual',
  aiCustomPrompts: [],
  syncProxy: '',
  remoteImages: 'blocked',
  remoteImageNotes: [],
  enabledPlugins: [],
  initScriptEnabled: false,
  localApiEnabled: false,
  localApiPort: 19840,
  localApiExtensionOrigins: [],
  localApiScope: { type: 'all' },
  localApiReadOnly: false,
  theme: 'inknote-light',
  followSystemTheme: false,
  lightTheme: 'inknote-light',
  darkTheme: 'inknote-dark',
  sidebarWidth: 220,
  noteListWidth: 300,
  editorMode: 'split',
  editorModeSwitchPlacement: 'top',
  splitRatio: 50,
  defaultNotebookId: null,
  notebookScopeId: null,
  expandedNotebookIds: [],
  showNoteCounts: true,
  noteSort: 'updated-desc',
  // Empty families inherit the theme/platform stack instead of downloading fonts.
  editorFontFamily: '',
  editorFontSize: 14,
  editorLineHeight: 1.6,
  lineNumbers: true,
  lineWrapping: 'cursor',
  readableLineLength: false,
  readableWidth: 1024,
  dimInactiveLines: false,
  steadyCaret: false,
  accentColor: 'theme',
  noteListDensity: 'comfortable',
  reduceMotion: false,
  showStatusBar: true,
  reopenLastNote: true,
  sidebarTagLimit: 8,
  wrapTables: true,
  findBarPlacement: 'floating',
  blurDialogBackdrop: true,
  showShareButton: true,
  revisionHistory: 'balanced',
  keyboardMode: 'standard',
  activeLine: true,
  spellcheck: true,
  linkTitleFetch: false,
  showToolbar: true,
  toolbarPlacement: 'floating',
  previewFontFamily: '',
  previewFontSize: 16,
  previewLineHeight: 1.5,
  syncScroll: true,
  mathEnabled: true,
  mermaidEnabled: true,
  mermaidPanZoom: true,
  mermaidToolbar: true,
  codeLineNumbers: false,
  keybindings: [],
};
// Fill newly introduced settings on existing installations, preserving every
// stored value. Patches use raw fields so defaults never reset another setting.
export const preferencesSchema = z.preprocess(
  (value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? { ...defaultPreferences, ...value }
      : value,
  // Settings of a newer version are ignored. Rejecting them would discard the
  // whole record and start with default settings after going back a version.
  z.object(fields),
);
export const preferencesPatchSchema = recordSchema.partial().strict();
export const bootstrapSchema = z
  .object({
    preferences: preferencesSchema,
    styleNonce: z.string().regex(/^[a-zA-Z0-9+/=]{24,128}$/),
    platform: z.enum(['darwin', 'win32', 'linux']),
  })
  .strict();
export type ThemeId = z.output<typeof themeIdSchema>;
export type EditorMode = z.output<typeof editorModeSchema>;
export type PreferencesPatch = z.output<typeof preferencesPatchSchema>;

export function pruneNotebookPreferences(
  preferences: Preferences,
  missing: (id: string) => boolean,
): PreferencesPatch {
  const patch: PreferencesPatch = {};
  if (preferences.defaultNotebookId && missing(preferences.defaultNotebookId))
    patch.defaultNotebookId = null;
  if (
    preferences.notebookScopeId &&
    preferences.notebookScopeId !== unfiledScope &&
    missing(preferences.notebookScopeId)
  )
    patch.notebookScopeId = null;
  const expanded = preferences.expandedNotebookIds.filter((id) => !missing(id));
  if (expanded.length !== preferences.expandedNotebookIds.length)
    patch.expandedNotebookIds = expanded;
  return patch;
}
export type AppBootstrap = z.output<typeof bootstrapSchema>;
export const PREFERENCES_CHANNELS = {
  get: 'preferences:get',
  update: 'preferences:update',
} as const;
export const emptyPreferencesInputSchema = z.object({}).strict();
export const bootstrapResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), data: bootstrapSchema }).strict(),
  z.object({ ok: z.literal(false), error: appErrorSchema }).strict(),
]);
export const preferencesResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), data: preferencesSchema }).strict(),
  z.object({ ok: z.literal(false), error: appErrorSchema }).strict(),
]);
