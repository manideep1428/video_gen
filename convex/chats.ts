import { mutation, query } from './_generated/server'
import { v } from 'convex/values'

const messageValidator = v.object({
  role: v.union(v.literal('user'), v.literal('assistant')),
  content: v.string(),
  attachmentName: v.optional(v.string()),
  attachmentKind: v.optional(v.string()),
  mediaUrl: v.optional(v.string()),
  attachmentsPayload: v.optional(v.string()),
  storageProvider: v.optional(v.string()),
  bunnyPath: v.optional(v.string()),
  mediaMimeType: v.optional(v.string()),
  mediaSize: v.optional(v.number()),
  referenceTags: v.optional(v.array(v.string())),
  createdAt: v.number(),
})

export const get = query({
  args: { chatId: v.string() },
  handler: async (ctx, args) => {
    const chat = await ctx.db.query('chats').withIndex('by_chat_id', (q) => q.eq('chatId', args.chatId)).unique()
    const messages = await ctx.db.query('messages').withIndex('by_chat_id', (q) => q.eq('chatId', args.chatId)).collect()
    return { chat, messages: messages.sort((a, b) => a.createdAt - b.createdAt) }
  },
})

export const save = mutation({
  args: {
    chatId: v.string(),
    projectId: v.optional(v.string()),
    title: v.string(),
    model: v.string(),
    messages: v.array(messageValidator),
  },
  handler: async (ctx, args) => {
    const now = Date.now()
    const existing = await ctx.db.query('chats').withIndex('by_chat_id', (q) => q.eq('chatId', args.chatId)).unique()
    if (existing) {
      await ctx.db.patch(existing._id, {
        title: args.title,
        model: args.model,
        updatedAt: now,
        // Claim unscoped legacy chats for their project on first save.
        ...(args.projectId && !existing.projectId ? { projectId: args.projectId } : {}),
      })
    } else {
      await ctx.db.insert('chats', {
        chatId: args.chatId,
        projectId: args.projectId,
        title: args.title,
        model: args.model,
        createdAt: now,
        updatedAt: now,
      })
    }
    const oldMessages = await ctx.db.query('messages').withIndex('by_chat_id', (q) => q.eq('chatId', args.chatId)).collect()
    await Promise.all(oldMessages.map((message) => ctx.db.delete(message._id)))
    await Promise.all(args.messages.map((message) => ctx.db.insert('messages', { chatId: args.chatId, ...message })))
  },
})

export const list = query({
  args: { projectId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    // Project-scoped sidebar: strictly return only this project's chats
    if (args.projectId) {
      const own = await ctx.db
        .query('chats')
        .withIndex('by_project', (q) => q.eq('projectId', args.projectId))
        .take(100)
      return own.sort((a, b) => b.updatedAt - a.updatedAt)
    }
    return await ctx.db.query('chats').withIndex('by_updated_at').order('desc').take(100)
  },
})

export const remove = mutation({
  args: { chatId: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db.query('chats').withIndex('by_chat_id', (q) => q.eq('chatId', args.chatId)).unique()
    if (existing) {
      await ctx.db.delete(existing._id)
    }
    const oldMessages = await ctx.db.query('messages').withIndex('by_chat_id', (q) => q.eq('chatId', args.chatId)).collect()
    await Promise.all(oldMessages.map((message) => ctx.db.delete(message._id)))
  },
})

export const rename = mutation({
  args: { chatId: v.string(), title: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db.query('chats').withIndex('by_chat_id', (q) => q.eq('chatId', args.chatId)).unique()
    if (existing) {
      await ctx.db.patch(existing._id, { title: args.title, updatedAt: Date.now() })
    }
  },
})
