import { mutation, query, type QueryCtx } from './_generated/server'
import type { Doc } from './_generated/dataModel'
import { ConvexError, v } from 'convex/values'
import { MAX_REFERENCE_BYTES, normalizeTag } from '../lib/reference-tags'

const MAX_LABEL_LENGTH = 120
const MAX_LOOKUP_TAGS = 50
const MAX_LIBRARY_SIZE = 500

function inferredProvider(reference: Doc<'references'>): 'convex' | 'bunny' {
  return reference.provider ?? (reference.storageId ? 'convex' : 'bunny')
}

async function withUrl(ctx: QueryCtx, reference: Doc<'references'>) {
  const provider = inferredProvider(reference)
  return {
    _id: reference._id,
    projectId: reference.projectId,
    tag: reference.tag,
    label: reference.label,
    mimeType: reference.mimeType,
    size: reference.size,
    updatedAt: reference.updatedAt,
    url: reference.externalUrl ?? (reference.storageId ? await ctx.storage.getUrl(reference.storageId) : null),
    provider,
    source: reference.source ?? (provider === 'convex' ? 'upload' : 'generated'),
    bunnyPath: reference.bunnyPath,
  }
}

function validBunnyPath(path: string): boolean {
  return (
    path.length > 0 &&
    path.length <= 512 &&
    !path.startsWith('/') &&
    !path.endsWith('/') &&
    !path.includes('\\') &&
    !/[?#\0-\x1f]/.test(path) &&
    path.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..')
  )
}

function validatedTag(input: string): string {
  const tag = normalizeTag(input)
  if (!tag) throw new ConvexError('Tag must start with a letter and use 2-64 letters, digits, hyphens or underscores.')
  return tag
}

function validateImage(mimeType: string, size: number) {
  if (!mimeType.startsWith('image/')) throw new ConvexError('Reference files must be images.')
  if (!Number.isFinite(size) || size <= 0 || size > MAX_REFERENCE_BYTES) {
    throw new ConvexError('Reference images must be non-empty and 20 MB or smaller.')
  }
}

/** Short-lived URL the browser POSTs an image file to (legacy/manual Convex upload flow). */
export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => await ctx.storage.generateUploadUrl(),
})

/** Attach a manually uploaded Convex file to a tag. */
export const save = mutation({
  args: {
    projectId: v.optional(v.string()),
    tag: v.string(),
    label: v.optional(v.string()),
    storageId: v.id('_storage'),
  },
  handler: async (ctx, args) => {
    const file = await ctx.db.system.get('_storage', args.storageId)
    if (!file) throw new ConvexError('Uploaded file was not found in storage.')

    let tag: string
    try {
      tag = validatedTag(args.tag)
      validateImage(file.contentType ?? '', file.size)
    } catch (error) {
      await ctx.storage.delete(args.storageId)
      throw error
    }

    const label = args.label?.trim().slice(0, MAX_LABEL_LENGTH) || undefined
    const now = Date.now()
    const existing = args.projectId
      ? await ctx.db
          .query('references')
          .withIndex('by_project', (q) => q.eq('projectId', args.projectId))
          .filter((q) => q.eq(q.field('tag'), tag))
          .first()
      : await ctx.db.query('references').withIndex('by_tag', (q) => q.eq('tag', tag)).first()

    const document = {
      projectId: args.projectId,
      tag,
      label,
      storageId: args.storageId,
      provider: 'convex' as const,
      source: 'upload' as const,
      mimeType: file.contentType ?? 'image/png',
      size: file.size,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }

    if (existing) {
      if (existing.storageId && existing.storageId !== args.storageId) await ctx.storage.delete(existing.storageId)
      await ctx.db.replace('references', existing._id, document)
    } else {
      await ctx.db.insert('references', document)
    }
    return {
      tag,
      replaced: Boolean(existing),
      previousBunnyPath: existing?.bunnyPath,
      previousSource: existing?.source,
    }
  },
})

/** Upsert a Bunny object as the image for an @TAG. Called by the server-side API route. */
export const saveBunny = mutation({
  args: {
    projectId: v.optional(v.string()),
    tag: v.string(),
    label: v.optional(v.string()),
    externalUrl: v.string(),
    bunnyPath: v.string(),
    mimeType: v.string(),
    size: v.number(),
    checksum: v.optional(v.string()),
    source: v.union(v.literal('upload'), v.literal('generated')),
  },
  handler: async (ctx, args) => {
    const tag = validatedTag(args.tag)
    validateImage(args.mimeType, args.size)
    if (!args.externalUrl.startsWith('https://') || !validBunnyPath(args.bunnyPath)) {
      throw new ConvexError('Invalid Bunny reference URL or path.')
    }
    if (args.checksum && !/^[A-F0-9]{64}$/.test(args.checksum)) throw new ConvexError('Invalid Bunny checksum.')

    const label = args.label?.trim().slice(0, MAX_LABEL_LENGTH) || undefined
    const now = Date.now()
    const existing = args.projectId
      ? await ctx.db
          .query('references')
          .withIndex('by_project', (q) => q.eq('projectId', args.projectId))
          .filter((q) => q.eq(q.field('tag'), tag))
          .first()
      : await ctx.db.query('references').withIndex('by_tag', (q) => q.eq('tag', tag)).first()

    const document = {
      projectId: args.projectId,
      tag,
      label,
      externalUrl: args.externalUrl,
      bunnyPath: args.bunnyPath,
      provider: 'bunny' as const,
      source: args.source,
      checksum: args.checksum,
      mimeType: args.mimeType,
      size: args.size,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }

    if (existing) {
      if (existing.storageId) await ctx.storage.delete(existing.storageId)
      await ctx.db.replace('references', existing._id, document)
    } else {
      await ctx.db.insert('references', document)
    }
    return {
      tag,
      replaced: Boolean(existing),
      previousBunnyPath: existing?.bunnyPath,
      previousSource: existing?.source,
    }
  },
})

/** Read metadata needed by the server-side delete route. */
export const getById = query({
  args: { id: v.id('references') },
  handler: async (ctx, args) => {
    const reference = await ctx.db.get('references', args.id)
    return reference ? await withUrl(ctx, reference) : null
  },
})

/** Delete reference metadata and any Convex-stored file. Bunny deletion is handled by the Next API first. */
export const remove = mutation({
  args: { id: v.id('references') },
  handler: async (ctx, args) => {
    const reference = await ctx.db.get('references', args.id)
    if (!reference) return null
    if (reference.storageId) await ctx.storage.delete(reference.storageId)
    await ctx.db.delete('references', args.id)
    return {
      bunnyPath: reference.bunnyPath,
      provider: inferredProvider(reference),
      source: reference.source,
    }
  },
})

/** Full library, sorted by tag, with display URLs and provider metadata, optionally filtered by project. */
export const list = query({
  args: { projectId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    let references: Doc<'references'>[]
    if (args.projectId) {
      references = await ctx.db
        .query('references')
        .withIndex('by_project', (q) => q.eq('projectId', args.projectId))
        .take(MAX_LIBRARY_SIZE)

      if (args.projectId === 'proj-earth-reborn') {
        const legacy = await ctx.db
          .query('references')
          .filter((q) => q.eq(q.field('projectId'), undefined))
          .take(MAX_LIBRARY_SIZE)
        const seenIds = new Set(references.map((r) => r._id))
        for (const leg of legacy) {
          if (!seenIds.has(leg._id)) {
            references.push(leg)
          }
        }
      }
    } else {
      references = await ctx.db.query('references').withIndex('by_tag').take(MAX_LIBRARY_SIZE)
    }
    return await Promise.all(references.map((reference) => withUrl(ctx, reference)))
  },
})

/** Look up references for the @TAGs found in a script, optionally scoped to active project. Unknown tags are omitted. */
export const getByTags = query({
  args: {
    tags: v.array(v.string()),
    projectId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const tags = [...new Set(args.tags.map(normalizeTag).filter((tag): tag is string => tag !== null))].slice(0, MAX_LOOKUP_TAGS)
    const found = await Promise.all(
      tags.map(async (tag) => {
        const candidates = [
          tag,
          tag.replace(/_/g, ''),
          tag.replace(/_/g, '-'),
          tag.toLowerCase(),
          tag.replace(/_/g, '').toLowerCase(),
          tag.replace(/_/g, '-').toLowerCase(),
        ]
        const uniqueCandidates = [...new Set(candidates)]

        if (args.projectId) {
          for (const cand of uniqueCandidates) {
            const inProj = await ctx.db
              .query('references')
              .withIndex('by_project', (q) => q.eq('projectId', args.projectId))
              .filter((q) => q.eq(q.field('tag'), cand))
              .first()
            if (inProj) return inProj
          }

          if (args.projectId === 'proj-earth-reborn') {
            for (const cand of uniqueCandidates) {
              const legacy = await ctx.db
                .query('references')
                .withIndex('by_tag', (q) => q.eq('tag', cand))
                .filter((q) => q.eq(q.field('projectId'), undefined))
                .first()
              if (legacy) return legacy
            }
          }
          return null
        }

        for (const cand of uniqueCandidates) {
          const rec = await ctx.db.query('references').withIndex('by_tag', (q) => q.eq('tag', cand)).first()
          if (rec) return rec
        }
        return null
      })
    )
    return await Promise.all(
      found.filter((reference): reference is Doc<'references'> => reference !== null).map((reference) => withUrl(ctx, reference))
    )
  },
})
