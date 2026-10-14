import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'

export default defineSchema({
  chats: defineTable({
    chatId: v.string(),
    title: v.string(),
    model: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index('by_chat_id', ['chatId']).index('by_updated_at', ['updatedAt']),
  messages: defineTable({
    chatId: v.string(),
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
  }).index('by_chat_id', ['chatId']),
  // Reference image library: one image per canonical @TAG (e.g. XERATH_V1).
  // Existing rows use Convex file storage; generated images can point to Bunny.
  references: defineTable({
    projectId: v.optional(v.string()),
    tag: v.string(),
    label: v.optional(v.string()),
    storageId: v.optional(v.id('_storage')),
    externalUrl: v.optional(v.string()),
    bunnyPath: v.optional(v.string()),
    provider: v.optional(v.union(v.literal('convex'), v.literal('bunny'))),
    source: v.optional(v.union(v.literal('upload'), v.literal('generated'))),
    checksum: v.optional(v.string()),
    mimeType: v.string(),
    size: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_tag', ['tag'])
    .index('by_project', ['projectId'])
    .index('by_project_tag', ['projectId', 'tag']),
})
