import { z } from './validation';
import { noteMetadataSchema, noteStatusSchema } from './note-metadata';
import { maxNoteTags, tagNameSchema } from './tags';

export const maxTitleLength = 512;
export const maxBodyLength = 1_000_000;
const maxSearchQueryLength = 512;

const noteIdSchema = z.uuid();
const limitSchema = z.number().int().min(1).max(100);
const timestampSchema = z.string().datetime({ offset: true });

export const noteSortValues = [
  'updated-desc',
  'updated-asc',
  'created-desc',
  'created-asc',
  'title-asc',
  'title-desc',
] as const;
// Earlier versions stored only the field, each with one implicit direction.
export const noteSortSchema = z.preprocess(
  (value) =>
    value === 'updated'
      ? 'updated-desc'
      : value === 'title'
        ? 'title-asc'
        : value,
  z.enum(noteSortValues),
);
export type NoteSort = (typeof noteSortValues)[number];
export const maxTagFilters = 8;

export const IPC_CHANNELS = {
  notes: {
    create: 'notes:create',
    update: 'notes:update',
    list: 'notes:list',
    search: 'notes:search',
    moveToTrash: 'notes:move-to-trash',
    restore: 'notes:restore',
    manageTrash: 'notes:manage-trash',
    listRevisions: 'notes:list-revisions',
    getRevision: 'notes:get-revision',
  },
  events: {
    noteChanged: 'notes:changed',
  },
} as const;

export const createNoteInputSchema = z
  .object({
    title: z.string().max(maxTitleLength),
    body: z.string().max(maxBodyLength),
    metadata: noteMetadataSchema.optional(),
  })
  .strict();

// Detail can focus a notebook subtree or Inbox, the notes without a notebook.
export const unfiledScope = 'unfiled';
export const notebookScopeSchema = z.union([z.uuid(), z.literal(unfiledScope)]);

export const listNotesInputSchema = z
  .object({
    id: noteIdSchema.optional(),
    titleContains: z.string().trim().min(1).max(120).optional(),
    limit: limitSchema.optional(),
    offset: z.number().int().min(0).max(1_000_000).optional(),
    scopeId: notebookScopeSchema.optional(),
    includeDescendants: z.boolean().optional(),
    sort: noteSortSchema.optional(),
    trashed: z.boolean().optional(),
    notebookId: z.uuid().nullable().optional(),
    status: noteStatusSchema.optional(),
    tag: tagNameSchema.optional(),
    tags: z.array(tagNameSchema).min(1).max(maxTagFilters).optional(),
    templates: z.boolean().optional(),
    excludeFinished: z.boolean().optional(),
  })
  .strict();

export const updateNoteInputSchema = z
  .object({
    id: noteIdSchema,
    title: z.string().max(maxTitleLength),
    body: z.string().max(maxBodyLength),
    expectedRevision: z.number().int().positive(),
    metadata: noteMetadataSchema.optional(),
    isPinned: z.boolean().optional(),
  })
  .strict();

export const searchNotesInputSchema = listNotesInputSchema
  .extend({
    query: z.string().trim().min(1).max(maxSearchQueryLength),
  })
  .strict();

export const noteIdInputSchema = z
  .object({
    id: noteIdSchema,
  })
  .strict();

const selectedNoteIds = z.array(noteIdSchema).min(1).max(10_000);
export const manageTrashSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('trash'), ids: selectedNoteIds }).strict(),
  z
    .object({
      action: z.literal('restore'),
      ids: selectedNoteIds,
      notebookId: z.uuid().nullable(),
    })
    .strict(),
  z
    .object({
      action: z.literal('move'),
      ids: selectedNoteIds,
      notebookId: z.uuid().nullable(),
    })
    .strict(),
  z
    .object({
      action: z.literal('status'),
      ids: selectedNoteIds,
      status: noteStatusSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal('tag'),
      ids: selectedNoteIds,
      add: z.array(tagNameSchema).max(maxNoteTags),
      remove: z.array(tagNameSchema).max(1000),
    })
    .strict(),
  z.object({ action: z.literal('delete'), ids: selectedNoteIds }).strict(),
  z.object({ action: z.literal('empty') }).strict(),
]);
export const affectedCountSchema = z.number().int().nonnegative();

export const noteSchema = z
  .object({
    id: noteIdSchema,
    title: z.string(),
    body: z.string(),
    isPinned: z.boolean(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
    deletedAt: timestampSchema.nullable(),
    revision: z.number().int().positive(),
    metadata: noteMetadataSchema.optional(),
  })
  .strict();

export const noteListSchema = z.array(noteSchema);

export const noteRevisionInputSchema = z
  .object({ id: noteIdSchema, revision: z.number().int().positive() })
  .strict();
export const noteRevisionSummarySchema = z
  .object({
    revision: z.number().int().positive(),
    title: z.string(),
    createdAt: timestampSchema,
    current: z.boolean(),
  })
  .strict();
export const noteRevisionSchema = z
  .object({
    revision: z.number().int().positive(),
    title: z.string(),
    body: z.string(),
    createdAt: timestampSchema,
  })
  .strict();
export const noteRevisionListSchema = z.array(noteRevisionSummarySchema);
export type NoteRevisionInput = z.output<typeof noteRevisionInputSchema>;
export type NoteRevisionSummary = z.output<typeof noteRevisionSummarySchema>;
export type NoteRevision = z.output<typeof noteRevisionSchema>;

export const noteChangedEventSchema = z
  .object({
    type: z.enum(['created', 'updated', 'trashed', 'restored']),
    note: noteSchema,
  })
  .strict();

export const appErrorSchema = z
  .object({
    code: z.enum(['invalid_input', 'not_found', 'conflict', 'unavailable']),
  })
  .strict();

export const affectedCountResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), data: affectedCountSchema }).strict(),
  z.object({ ok: z.literal(false), error: appErrorSchema }).strict(),
]);

export const noteResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), data: noteSchema }).strict(),
  z.object({ ok: z.literal(false), error: appErrorSchema }).strict(),
]);

export const noteRevisionListResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), data: noteRevisionListSchema }).strict(),
  z.object({ ok: z.literal(false), error: appErrorSchema }).strict(),
]);
export const noteRevisionResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), data: noteRevisionSchema }).strict(),
  z.object({ ok: z.literal(false), error: appErrorSchema }).strict(),
]);

export const noteListResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), data: noteListSchema }).strict(),
  z.object({ ok: z.literal(false), error: appErrorSchema }).strict(),
]);

export type CreateNoteInput = z.output<typeof createNoteInputSchema>;
export type UpdateNoteInput = z.output<typeof updateNoteInputSchema>;
export type ListNotesInput = z.output<typeof listNotesInputSchema>;
export type SearchNotesInput = z.output<typeof searchNotesInputSchema>;
export type NoteIdInput = z.output<typeof noteIdInputSchema>;
export type ManageTrashInput = z.output<typeof manageTrashSchema>;
export type NoteProjection = z.output<typeof noteSchema>;
export type NoteChangedEvent = z.output<typeof noteChangedEventSchema>;
export type AppError = z.output<typeof appErrorSchema>;
export type AppErrorCode = AppError['code'];

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError };

export function success<T>(data: T): Result<T> {
  return { ok: true, data };
}

export function failure<T = never>(code: AppErrorCode): Result<T> {
  return { ok: false, error: { code } };
}
