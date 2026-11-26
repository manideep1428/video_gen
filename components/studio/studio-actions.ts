import { inferMediaMimeType, isVideoMedia } from '@/lib/reference-tags'
import {
  addProjectMediaItems,
  loadProjectMediaFromStorage,
  type ProjectMediaItem,
} from '@/components/project-types'
import type {
  AspectRatio,
  MediaAttachment,
  Message,
  ParallelTakeProgress,
} from './studio-types'

export async function syncBunnyProjectAssets(
  activeProjectId: string,
  activeProjectName?: string
): Promise<{
  media: ProjectMediaItem[]
  notice: string | null
}> {
  try {
    await fetch('/api/bunny', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: activeProjectId }),
    })
  } catch (postErr) {
    console.warn('Bunny reference sync to Convex notice:', postErr)
  }

  const listRes = await fetch(`/api/bunny?projectId=${encodeURIComponent(activeProjectId)}`)
  const listData = await listRes.json()

  if (!listData?.success) {
    return {
      media: loadProjectMediaFromStorage(activeProjectId),
      notice: null,
    }
  }

  const incoming: ProjectMediaItem[] = []

  if (activeProjectId === 'proj-earth-reborn') {
    for (const f of listData.frames || []) {
      incoming.push({
        id: f.id,
        projectId: 'proj-earth-reborn',
        kind: 'image',
        url: f.url,
        name: f.name,
        prompt: f.prompt,
        modelId: 'gemini-nano-banana-2.1',
        modelName: 'Gemini Nano Banana 2.1',
        aspectRatio: '16:9',
        resolution: '2K',
        tag: f.tag,
        folder: f.folder || 'Scene Sequences',
        storageProvider: 'bunny',
        createdAt: f.dateCreated ? new Date(f.dateCreated).getTime() : 1774000000000,
      })
    }
    for (const v of listData.videos || []) {
      incoming.push({
        id: v.id,
        projectId: 'proj-earth-reborn',
        kind: 'video',
        url: v.url,
        name: v.name,
        prompt: v.prompt,
        modelId: 'gemini-omni-1.1-flash-preview',
        modelName: 'Gemini Omni Flash 1.1',
        aspectRatio: '16:9',
        resolution: '720p',
        duration: '4s',
        tag: v.tag,
        folder: v.folder || 'Scene Sequences',
        storageProvider: 'bunny',
        createdAt: v.dateCreated ? new Date(v.dateCreated).getTime() : 1774000000000,
      })
    }
  } else if (activeProjectId === 'proj-default-studio') {
    for (const g of listData.generated || []) {
      incoming.push({
        id: g.id,
        projectId: 'proj-default-studio',
        kind: g.kind,
        url: g.url,
        name: g.name,
        prompt: g.prompt,
        modelId: g.modelId,
        modelName: g.modelName,
        aspectRatio: '1:1',
        resolution: '1K',
        folder: g.folder || 'R&D Experiments',
        storageProvider: 'bunny',
        createdAt: g.dateCreated ? new Date(g.dateCreated).getTime() : Date.now(),
      })
    }
    for (const u of listData.uploads || []) {
      incoming.push({
        id: u.id,
        projectId: 'proj-default-studio',
        kind: u.kind,
        url: u.url,
        name: u.name,
        prompt: 'Uploaded file from Bunny Storage.',
        modelId: 'upload',
        modelName: 'User Upload',
        folder: u.folder || 'Uploaded Media',
        storageProvider: 'bunny',
        createdAt: u.dateCreated ? new Date(u.dateCreated).getTime() : Date.now(),
      })
    }
  } else {
    for (const g of listData.generated || []) {
      incoming.push({
        id: g.id,
        projectId: activeProjectId,
        kind: g.kind,
        url: g.url,
        name: g.name,
        prompt: g.prompt,
        modelId: g.modelId,
        modelName: g.modelName,
        folder: g.folder || 'R&D Experiments',
        storageProvider: 'bunny',
        createdAt: g.dateCreated ? new Date(g.dateCreated).getTime() : Date.now(),
      })
    }
    for (const u of listData.uploads || []) {
      incoming.push({
        id: u.id,
        projectId: activeProjectId,
        kind: u.kind,
        url: u.url,
        name: u.name,
        prompt: 'Uploaded file from Bunny Storage.',
        modelId: 'upload',
        modelName: 'User Upload',
        folder: u.folder || 'Uploaded Media',
        storageProvider: 'bunny',
        createdAt: u.dateCreated ? new Date(u.dateCreated).getTime() : Date.now(),
      })
    }
  }

  const updated =
    incoming.length > 0
      ? addProjectMediaItems(activeProjectId, incoming)
      : loadProjectMediaFromStorage(activeProjectId)

  if (typeof window !== 'undefined') {
    try {
      sessionStorage.setItem(`gemini_bunny_synced_${activeProjectId}`, '1')
    } catch {}
  }

  return {
    media: updated,
    notice: `Connected Bunny Storage: synced assets strictly for "${activeProjectName || activeProjectId}" (${listData.counts?.references ?? 0} references)!`,
  }
}

export function restoreSavedMessages(savedMessages: any[], prevMessages: Message[]): Message[] {
  return savedMessages.map((msg, idx) => {
    const isVideo = isVideoMedia(msg.attachmentKind, msg.mediaUrl)
    const isErrorMsg =
      msg.role === 'assistant' &&
      (msg.content.startsWith('Gemini Omni Video Error:') ||
        msg.content.startsWith('Image Model Error:') ||
        msg.content.startsWith('Pipeline Error:') ||
        msg.content.startsWith('Error:') ||
        msg.content.includes('Pipeline request failed'))

    const retryPrompt =
      isErrorMsg && idx > 0 && savedMessages[idx - 1]?.role === 'user'
        ? savedMessages[idx - 1].content
        : undefined

    let restoredAttachments: MediaAttachment[] | undefined
    let restoredMediaUrls: string[] | undefined
    let restoredOutputCount: number | undefined
    let restoredParallelTakes: ParallelTakeProgress[] | undefined
    let restoredAspectRatio: AspectRatio | undefined
    let restoredResolution: string | undefined
    let restoredDuration: string | undefined
    let restoredInteractionId: string | undefined
    let restoredMediaItems: Message['mediaItems'] | undefined
    let restoredModel: string | undefined

    if (msg.attachmentsPayload) {
      try {
        const parsed = JSON.parse(msg.attachmentsPayload)
        if (Array.isArray(parsed) && parsed.length > 0) {
          restoredAttachments = parsed
        } else if (parsed && typeof parsed === 'object') {
          if (Array.isArray(parsed.mediaUrls) && parsed.mediaUrls.length > 0) {
            restoredMediaUrls = parsed.mediaUrls
            restoredOutputCount = parsed.outputCount || parsed.mediaUrls.length
            restoredParallelTakes = parsed.parallelTakes
            restoredAspectRatio = parsed.aspectRatio
            restoredResolution = parsed.resolution
            restoredDuration = parsed.duration
            restoredInteractionId = parsed.interactionId
            restoredMediaItems = parsed.mediaItems
            restoredModel = parsed.model
          }
        }
      } catch (err) {
        console.warn('Failed parsing attachmentsPayload:', err)
      }
    }

    const prevMsg = prevMessages[idx]
    if ((!restoredAttachments || restoredAttachments.length === 0) && prevMsg?.attachments && prevMsg.attachments.length > 0) {
      restoredAttachments = prevMsg.attachments
    }
    if ((!restoredMediaUrls || restoredMediaUrls.length === 0) && prevMsg?.mediaUrls && prevMsg.mediaUrls.length > 0) {
      restoredMediaUrls = prevMsg.mediaUrls
      restoredOutputCount = prevMsg.outputCount || prevMsg.mediaUrls.length
      restoredParallelTakes = prevMsg.parallelTakes
      restoredAspectRatio = prevMsg.aspectRatio as AspectRatio
      restoredResolution = prevMsg.resolution
      restoredDuration = prevMsg.duration
      restoredInteractionId = prevMsg.interactionId
      restoredMediaItems = prevMsg.mediaItems
      restoredModel = prevMsg.model
    }

    const primaryAtt =
      restoredAttachments && restoredAttachments.length > 0
        ? restoredAttachments[0]
        : msg.role === 'user' && (msg.attachmentName || msg.mediaUrl)
          ? {
              name: msg.attachmentName || (isVideo ? 'Reference Video' : 'Reference Image'),
              kind: isVideo ? 'Video' : (msg.attachmentKind as any) || 'Image',
              mimeType: inferMediaMimeType(
                msg.mediaUrl || msg.attachmentName,
                msg.mediaMimeType,
                isVideo ? 'video/mp4' : 'image/png'
              ),
              dataUrl: msg.mediaUrl ?? '',
              uploadUrl: msg.mediaUrl ?? '',
            }
          : undefined

    return {
      role: msg.role,
      content: msg.content,
      attachments: restoredAttachments && restoredAttachments.length > 0 ? restoredAttachments : undefined,
      attachment: primaryAtt,
      mediaUrl: msg.mediaUrl,
      mediaUrls: restoredMediaUrls && restoredMediaUrls.length > 0 ? restoredMediaUrls : (msg.mediaUrl ? [msg.mediaUrl] : undefined),
      outputCount: restoredOutputCount || (restoredMediaUrls ? restoredMediaUrls.length : (msg.mediaUrl ? 1 : undefined)),
      parallelTakes: restoredParallelTakes,
      aspectRatio: restoredAspectRatio || (prevMsg?.aspectRatio as AspectRatio),
      resolution: restoredResolution || prevMsg?.resolution,
      duration: restoredDuration || prevMsg?.duration,
      interactionId: restoredInteractionId || prevMsg?.interactionId,
      mediaItems: restoredMediaItems || prevMsg?.mediaItems,
      model: restoredModel || prevMsg?.model,
      mediaKind: isVideo ? 'Video' : (msg.attachmentKind as any) || 'Image',
      storageProvider: msg.storageProvider,
      bunnyPath: msg.bunnyPath,
      mediaMimeType: msg.mediaMimeType,
      mediaSize: msg.mediaSize,
      timestamp: msg.createdAt,
      isError: isErrorMsg,
      retryPrompt,
      referenceTags: msg.role === 'user' ? msg.referenceTags : undefined,
      appliedReferenceTags: msg.role === 'assistant' ? msg.referenceTags : undefined,
    }
  })
}

export function formatMessagesForPersistence(nextMessages: Message[]) {
  return nextMessages.map((m) => {
    const isVideo = isVideoMedia(m.mediaKind, m.mediaUrl || m.attachment?.dataUrl)
    let safeUrl = m.mediaUrl || m.attachment?.uploadUrl || m.attachment?.dataUrl
    if (safeUrl && safeUrl.startsWith('data:') && safeUrl.length > 50000) {
      safeUrl = undefined
    }

    let attachmentsPayload: string | undefined
    if (m.role === 'assistant') {
      if (
        (m.mediaUrls && m.mediaUrls.length > 0) ||
        (m.parallelTakes && m.parallelTakes.length > 0) ||
        m.mediaUrl
      ) {
        attachmentsPayload = JSON.stringify({
          mediaUrls: m.mediaUrls || (m.mediaUrl ? [m.mediaUrl] : []),
          outputCount: m.outputCount || (m.mediaUrls ? m.mediaUrls.length : 1),
          parallelTakes: m.parallelTakes,
          aspectRatio: m.aspectRatio,
          resolution: m.resolution,
          duration: m.duration,
          interactionId: m.interactionId,
          mediaItems: m.mediaItems,
          model: m.model,
          mediaKind: m.mediaKind || (isVideo ? 'Video' : 'Image'),
        })
      }
    } else if (m.attachments && m.attachments.length > 0) {
      const cleanAttachments = m.attachments.map((att) => ({
        name: att.name,
        kind: att.kind,
        mimeType: att.mimeType,
        uploadUrl: att.uploadUrl,
        dataUrl:
          att.uploadUrl ||
          (att.dataUrl && !att.dataUrl.startsWith('data:')
            ? att.dataUrl
            : att.dataUrl && att.dataUrl.length < 50000
              ? att.dataUrl
              : ''),
        size: att.size,
      }))
      attachmentsPayload = JSON.stringify(cleanAttachments)
    }

    const persistedTags = m.role === 'user' ? m.referenceTags : m.appliedReferenceTags
    return {
      role: m.role,
      content: m.content,
      attachmentName: m.attachment?.name,
      attachmentKind: isVideo ? 'Video' : (m.mediaKind || m.attachment?.kind || 'Image'),
      mediaUrl: safeUrl,
      attachmentsPayload,
      storageProvider: m.storageProvider,
      bunnyPath: m.bunnyPath,
      mediaMimeType: m.mediaMimeType,
      mediaSize: m.mediaSize,
      referenceTags: persistedTags && persistedTags.length > 0 ? persistedTags : undefined,
      createdAt: m.timestamp ?? Date.now(),
    }
  })
}

export async function copyImageBlobOrUrlToClipboard(imageUrl: string): Promise<'blob' | 'url' | 'failed'> {
  try {
    const response = await fetch(imageUrl)
    const blob = await response.blob()
    let pngBlob = blob
    if (blob.type !== 'image/png') {
      pngBlob = await new Promise<Blob>((resolve, reject) => {
        const img = new Image()
        img.crossOrigin = 'anonymous'
        img.onload = () => {
          const canvas = document.createElement('canvas')
          canvas.width = img.naturalWidth || 1024
          canvas.height = img.naturalHeight || 1024
          const ctx = canvas.getContext('2d')
          if (!ctx) return reject(new Error('No 2d context'))
          ctx.drawImage(img, 0, 0)
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png')
        }
        img.onerror = reject
        img.src = URL.createObjectURL(blob)
      })
    }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })])
    return 'blob'
  } catch {
    try {
      await navigator.clipboard.writeText(imageUrl)
      return 'url'
    } catch {
      return 'failed'
    }
  }
}
