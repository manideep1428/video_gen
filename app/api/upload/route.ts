import { NextResponse } from 'next/server'
import { writeFileSync, existsSync, mkdirSync } from 'fs'
import path from 'path'

export const maxDuration = 60

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get('content-type') || ''
    const uploadsDir = path.join(process.cwd(), 'public', 'uploads')

    if (!existsSync(uploadsDir)) {
      mkdirSync(uploadsDir, { recursive: true })
    }

    let fileName = ''
    let mimeType = ''
    let buffer: Buffer | null = null
    let mode = 'image'
    let chatId = 'default'

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData()
      const file = formData.get('file') as File | null
      mode = (formData.get('mode') as string) || 'image'
      chatId = (formData.get('chatId') as string) || 'default'

      if (!file) {
        return NextResponse.json({ error: 'No file uploaded' }, { status: 400 })
      }

      fileName = file.name
      mimeType = file.type || 'application/octet-stream'

      const bytes = await file.arrayBuffer()
      buffer = Buffer.from(bytes)
    } else if (contentType.includes('application/json')) {
      const body = await request.json()
      mode = body.mode || 'image'
      chatId = body.chatId || 'default'
      fileName = body.name || `attachment-${Date.now()}`
      mimeType = body.mimeType || 'image/png'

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
    const targetFilePath = path.join(uploadsDir, safeName)

    writeFileSync(targetFilePath, buffer)
    const publicUrl = `/uploads/${safeName}`

    let finalUrl = publicUrl
    let provider: 'bunny' | 'local' = 'local'
    let bunnyPath: string | undefined = undefined
    let storageWarning: string | undefined = undefined

    try {
      const { uploadUploadedFile } = await import('@/lib/bunny-storage')
      const uploaded = await uploadUploadedFile(new Uint8Array(buffer), fileName || safeName, mimeType)
      finalUrl = uploaded.url
      provider = 'bunny'
      bunnyPath = uploaded.path
    } catch (bunnyErr: any) {
      console.warn('Bunny upload notice (falling back to local file):', bunnyErr?.message || bunnyErr)
      storageWarning = bunnyErr instanceof Error ? bunnyErr.message : 'Saved to local storage fallback'
    }

    return NextResponse.json({
      success: true,
      url: finalUrl,
      localUrl: publicUrl,
      provider,
      storageProvider: provider,
      bunnyPath,
      storageWarning,
      name: fileName,
      kind,
      mimeType,
      size: buffer.length,
      chatId,
    })
  } catch (error) {
    console.error('Upload processing error:', error)
    return NextResponse.json(
      { error: 'Internal error processing attachment upload' },
      { status: 500 }
    )
  }
}
