import { z } from './validation';
import { appErrorSchema } from './ipc';
export const WINDOW_CHANNELS = {
  readiness: 'window:save-readiness',
  prepare: 'window:prepare-close',
  confirm: 'window:confirm-close',
  background: 'window:set-background',
  opacity: 'window:set-opacity',
  reload: 'window:reload',
} as const;
export const MENU_COMMAND_CHANNEL = 'menu:command';
export const NOTE_WINDOW_CHANNEL = 'window:open-note';
// A note id, null for a new note, or a new note in a given notebook.
export const noteWindowInputSchema = z.union([
  z.uuid().nullable(),
  z.object({ noteId: z.null(), notebookId: z.uuid().nullable() }).strict(),
]);
export const noteWindowResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), data: z.boolean() }).strict(),
  z.object({ ok: z.literal(false), error: appErrorSchema }).strict(),
]);
export const windowBackgroundSchema = z.string().regex(/^#[a-f0-9]{6}$/i);
/** Plugins such as transparency; never fully invisible. */
export const windowOpacitySchema = z.number().min(0.2).max(1);
export const closeRequestSchema = z.object({ requestId: z.uuid() }).strict();
export const closeConfirmationSchema = closeRequestSchema
  .extend({ saved: z.boolean() })
  .strict();
export const closeReadinessSchema = z.object({ ready: z.boolean() }).strict();
export const closeResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), data: z.boolean() }),
  z.object({ ok: z.literal(false), error: appErrorSchema }),
]);
