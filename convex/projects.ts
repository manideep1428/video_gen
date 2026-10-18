import { mutation, query } from './_generated/server'
import { ConvexError, v } from 'convex/values'

const MAX_NAME_LENGTH = 120
const MAX_DESCRIPTION_LENGTH = 500
const MAX_PROJECTS = 200
const PROJECT_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/
const COLOR_PATTERN = /^#[0-9A-Fa-f]{3,8}$/

function validatedProjectId(input: string): string {
  const value = input.trim()
  if (!PROJECT_ID_PATTERN.test(value)) throw new ConvexError('Invalid project id.')
  return value
}

function cleaned(value: string | undefined, max: number): string | undefined {
  const trimmed = value?.trim()
  if (!trimmed) return undefined
  return trimmed.slice(0, max)
}

function documentFor(args: {
  projectId: string
  name: string
  description?: string
  color?: string
  activeChatId?: string
  createdAt?: number
}) {
  return {
    projectId: args.projectId,
    name: cleaned(args.name, MAX_NAME_LENGTH) || 'Untitled Project',
    description: cleaned(args.description, MAX_DESCRIPTION_LENGTH),
    color: args.color && COLOR_PATTERN.test(args.color) ? args.color : undefined,
    activeChatId: args.activeChatId,
    createdAt: args.createdAt ?? Date.now(),
    updatedAt: Date.now(),
  }
}

/** Every project the browser knows about, newest first. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query('projects').withIndex('by_updated_at').order('desc').take(MAX_PROJECTS)
  },
})

/**
 * Create or update a project. Keyed on `projectId`, so replaying the same sync
 * (StrictMode double-invoke, retries, multiple tabs) can never create a
 * duplicate row.
 */
export const save = mutation({
  args: {
    projectId: v.string(),
    name: v.string(),
    description: v.optional(v.string()),
    color: v.optional(v.string()),
    activeChatId: v.optional(v.string()),
    createdAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const projectId = validatedProjectId(args.projectId)
    if (!args.name || !args.name.trim()) throw new ConvexError('Project name is required.')

    const existing = await ctx.db
      .query('projects')
      .withIndex('by_project_id', (q) => q.eq('projectId', projectId))
      .unique()

    const document = documentFor({ ...args, projectId, createdAt: existing?.createdAt ?? args.createdAt })

    if (existing) await ctx.db.patch('projects', existing._id, document)
    else await ctx.db.insert('projects', document)

    return { projectId, created: !existing }
  },
})

/** Remove a project and its chats/messages so a delete cannot be resurrected by the next sync. */
export const remove = mutation({
  args: { projectId: v.string() },
  handler: async (ctx, args) => {
    const projectId = validatedProjectId(args.projectId)
    const existing = await ctx.db
      .query('projects')
      .withIndex('by_project_id', (q) => q.eq('projectId', projectId))
      .unique()

    if (existing) await ctx.db.delete('projects', existing._id)

    const chats = await ctx.db.query('chats').withIndex('by_chat_id', (q) => q.eq('chatId', projectId)).collect()
    for (const chat of chats) {
      await ctx.db.delete('chats', chat._id)
    }

    return { projectId, removed: Boolean(existing) }
  },
})
