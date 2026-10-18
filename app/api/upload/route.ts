import { NextResponse } from 'next/server'
import { ConvexHttpClient } from 'convex/browser'
import { api } from '@/convex/_generated/api'
import { normalizeTag } from '@/lib/reference-tags'

export const maxDuration = 60

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get('content-type') || ''

    let fileName = ''
    let mimeType = ''
    let buffer: Buffer | null = null
    let mode = 'image'
    let chatId = 'default'
    let tagParam = ''
    let projectIdParam: string | undefined = undefined
    let labelParam: string | undefined = undefined
    let skipReferenceSync = false

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData()
      const file = formData.get('file') as File | null
      mode = (formData.get('mode') as string) || 'image'
      chatId = (formData.get('chatId') as string) || 'default'
      tagParam = (formData.get('tag') as string) || ''
      projectIdParam = (formData.get('projectId') as string) || (chatId.startsWith('proj-') ? chatId : undefined)
      labelParam = (formData.get('label') as string) || undefined

      if (!file) {
        return NextResponse.json({ error: 'No file uploaded' }, { status: 400 })
      }

      fileName = file.name
      mimeType = file.type || 'application/octet-stream'
      // The reference library saves the Convex row itself, with the project id it
      // already knows. Letting this route write too would duplicate every reference.
      skipReferenceSync = (formData.get('skipReferenceSync') as string) === 'true'

      const bytes = await file.arrayBuffer()
      buffer = Buffer.from(bytes)
    } else if (contentType.includes('application/json')) {
      const body = await request.json()
      mode = body.mode || 'image'
      chatId = body.chatId || 'default'
      fileName = body.name || `attachment-${Date.now()}`
      mimeType = body.mimeType || 'image/png'
      tagParam = body.tag || ''
      projectIdParam = body.projectId || (chatId.startsWith('proj-') ? chatId : undefined)
      labelParam = body.label || undefined
      skipReferenceSync = body.skipReferenceSync === true

      const rawDataUrl = body.dataUrl || ''
      if (!rawDataUrl) {
        return NextResponse.json({ error: 'No media data provided' }, { status: 400 })
      }

      const base64Data = rawDataUrl.includes('base64,')
        ? rawDataUrl.split('base64,')[1]
        : rawDataUrl

      buffer = Buffer.from(base64Data, 'base64')
    } else {
      return NextResponse.json({ error: 'Unsupported Content-Type' }, { status: 400 })
    }

    if (!buffer || buffer.length === 0) {
      return NextResponse.json({ error: 'Empty file payload' }, { status: 400 })
    }

    const isVideo = mimeType.startsWith('video/')
    const kind = isVideo ? 'Video' : 'Image'

    // MODEL RESTRICTIONS:
    // Image models (Nano Banana series) strictly reject video during chat input
    if (mode === 'image' && isVideo && !chatId.startsWith('proj-') && chatId !== 'references') {
      return NextResponse.json(
        {
          error: 'Model restriction: Image models (Nano Banana) only support image files. Switch to Gemini Omni for video inputs.',
        },
        { status: 400 }
      )
    }

    // Maximum file size restrictions:
    // Image: 20MB, Video: 50MB
    const maxSizeBytes = isVideo ? 50 * 1024 * 1024 : 20 * 1024 * 1024
    if (buffer.length > maxSizeBytes) {
      return NextResponse.json(
        {
          error: `File size exceeds allowed limit (${isVideo ? '50MB for video' : '20MB for image'}).`,
        },
        { status: 400 }
      )
    }

    const extMatch = fileName.match(/\.([a-zA-Z0-9]+)$/)
    const rawExt = extMatch ? extMatch[1].toLowerCase() : isVideo ? 'mp4' : 'png'
    const cleanExt = rawExt.replace(/[^a-z0-9]/g, '')
    const safeName = `ref-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${cleanExt}`

    // Derive tag if provided or present in filename (e.g. "@HERO_V1.png" -> "HERO_V1")
    let finalTag = tagParam ? normalizeTag(tagParam) : null
    if (!finalTag) {
      const matchTag = fileName.match(/@([a-zA-Z0-9_-]+)/)
      if (matchTag) {
        finalTag = normalizeTag(matchTag[1])
      }
    }

    let finalUrl = ''
    let provider: 'bunny' | 'convex' = 'bunny'
    let bunnyPath: string | undefined = undefined
    let storageWarning: string | undefined = undefined

    // 1. Primary path: Upload buffer directly to Bunny CDN storage (never written to local disk)
    try {
      const { uploadUploadedFile } = await import('@/lib/bunny-storage')
      const uploaded = await uploadUploadedFile(new Uint8Array(buffer), fileName || safeName, mimeType, {
        projectId: projectIdParam,
      })
      finalUrl = uploaded.url
      provider = 'bunny'
      bunnyPath = uploaded.path

      // If tagged or chatId is 'references', save reference in Convex.
      // Skipped when the caller owns the Convex write (reference library), otherwise
      // every reference would be written twice.
      const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL
      if (convexUrl && finalTag && !isVideo && !skipReferenceSync) {
        try {
          const client = new ConvexHttpClient(convexUrl)
          await client.mutation(api.references.saveBunny, {
            projectId: projectIdParam,
            tag: finalTag,
            label: labelParam || fileName.replace(/\.[^/.]+$/, ''),
            externalUrl: uploaded.url,
            bunnyPath: uploaded.path,
            mimeType,
            size: buffer.length,
            checksum: uploaded.checksum,
            source: 'upload',
          })
        } catch (convexSyncErr) {
          console.warn('Convex reference record sync notice:', convexSyncErr)
        }
      }
    } catch (bunnyErr: any) {
      console.warn('Bunny upload notice, attempting Convex storage fallback:', bunnyErr?.message || bunnyErr)
      storageWarning = bunnyErr instanceof Error ? bunnyErr.message : 'Bunny storage unavailable'

      // 2. Fallback path: Direct storage in Convex (preserving zero local storage writes)
      const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL
      if (convexUrl) {
        try {
          const client = new ConvexHttpClient(convexUrl)
          const uploadUrl = await client.mutation(api.references.generateUploadUrl)
          const convRes = await fetch(uploadUrl, {
            method: 'POST',
            headers: { 'Content-Type': mimeType },
            body: buffer,
          })
          if (convRes.ok) {
            const { storageId } = await convRes.json()
            provider = 'convex'
            if (finalTag && !isVideo) {
              await client.mutation(api.references.save, {
                projectId: projectIdParam,
                tag: finalTag,
                label: labelParam || fileName.replace(/\.[^/.]+$/, ''),
                storageId,
              })
            }
          }
        } catch (convexStoreErr) {
          console.error('Convex storage fallback failed:', convexStoreErr)
        }
      }
    }

    if (!finalUrl && provider !== 'convex') {
      return NextResponse.json(
        { error: 'Storage upload failed. Ensure Bunny Storage or Convex is configured.' },
        { status: 502 }
      )
    }

    return NextResponse.json({
      success: true,
      url: finalUrl,
      provider,
      storageProvider: provider,
      bunnyPath,
      storageWarning,
      tag: finalTag || undefined,
      name: fileName,
      kind,
      mimeType,
      size: buffer.length,
      chatId,
      projectId: projectIdParam,
    })
  } catch (error) {
    console.error('Upload processing error:', error)
    return NextResponse.json(
      { error: 'Internal error processing attachment upload' },
      { status: 500 }
    )
  }
}
