import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { ConvexHttpClient } from 'convex/browser'
import { NextResponse } from 'next/server'
import { api } from '@/convex/_generated/api'
import {
  bunnyPathFromPublicUrl,
  bunnyPublicUrl,
  deleteFromBunny,
  downloadFromBunny,
  getBunnyStorageConfig,
  uploadGeneratedImage,
} from '@/lib/bunny-storage'
import { MAX_REFERENCE_BYTES, normalizeTag } from '@/lib/reference-tags'

export const maxDuration = 60

function convexClient() {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL
  if (!url) throw new Error('NEXT_PUBLIC_CONVEX_URL is not configured.')
  return new ConvexHttpClient(url)
}

function imageMimeFromPath(value: string): string {
  const extension = path.extname(value).toLowerCase()
  return extension === '.jpg' || extension === '.jpeg'
    ? 'image/jpeg'
    : extension === '.webp'
      ? 'image/webp'
      : extension === '.gif'
        ? 'image/gif'
        : 'image/png'
}

function localGeneratedImage(sourceUrl: string): { bytes: Uint8Array; contentType: string } | null {
  if (!sourceUrl.startsWith('/generated/')) return null
  const publicRoot = path.resolve(process.cwd(), 'public')
  const generatedRoot = path.join(publicRoot, 'generated') + path.sep
  const filePath = path.resolve(publicRoot, sourceUrl.slice(1))
  if (!filePath.startsWith(generatedRoot) || !existsSync(filePath)) return null
  return { bytes: new Uint8Array(readFileSync(filePath)), contentType: imageMimeFromPath(filePath) }
}

function validateImage(bytes: Uint8Array, contentType: string) {
  if (!contentType.startsWith('image/')) throw new Error('The selected media is not an image.')
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_REFERENCE_BYTES) {
    throw new Error('Reference images must be non-empty and 20 MB or smaller.')
  }
}

let cachedLocalReferences: {
  items: {
    tag: string
    url: string
    label: string
    fileName: string
    mimeType: string
    size: number
  }[]
  expiresAt: number
} | null = null

/**
 * List local reference files in public/ref/ so the UI can detect them as ready
 * and point them to chat.
 */
export async function GET() {
  try {
    if (cachedLocalReferences && cachedLocalReferences.expiresAt > Date.now()) {
      return NextResponse.json({
        success: true,
        localReferences: cachedLocalReferences.items,
      })
    }

    const publicRefDir = path.resolve(process.cwd(), 'public', 'ref')
    const localReferences: {
      tag: string
      url: string
      label: string
      fileName: string
      mimeType: string
      size: number
    }[] = []

    if (existsSync(publicRefDir)) {
      const { readdirSync, statSync } = await import('node:fs')
      const files = readdirSync(publicRefDir)
      for (const file of files) {
        const ext = path.extname(file).toLowerCase()
        if (!['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'].includes(ext)) continue
        const fullPath = path.join(publicRefDir, file)
        const stat = statSync(fullPath)
        const base = path.basename(file, ext)
        const cleanTag = normalizeTag(base.replace(/^@/, '')) || base.replace(/^@/, '').toUpperCase()

        localReferences.push({
          tag: cleanTag,
          url: `/ref/${file}`,
          label: base,
          fileName: file,
          mimeType: imageMimeFromPath(file),
          size: stat.size,
        })
      }
    }

    cachedLocalReferences = {
      items: localReferences,
      expiresAt: Date.now() + 10_000,
    }

    return NextResponse.json({
      success: true,
      localReferences,
    })
  } catch (error) {
    console.error('Failed to list public/ref references:', error)
    return NextResponse.json({ error: 'Failed to list local references' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  let uploadedPath: string | null = null
  try {
    const body = await request.json()
    const projectId = typeof body.projectId === 'string' ? body.projectId.trim() : undefined
    const tag = normalizeTag(typeof body.tag === 'string' ? body.tag : '')
    const label = typeof body.label === 'string' ? body.label.trim().slice(0, 500) : undefined
    const sourceUrl = typeof body.sourceUrl === 'string' ? body.sourceUrl.trim() : ''
    if (!tag) return NextResponse.json({ error: 'Enter a valid @TAG using letters, numbers, hyphens or underscores.' }, { status: 400 })
    if (!sourceUrl) return NextResponse.json({ error: 'A generated image URL is required.' }, { status: 400 })

    const config = getBunnyStorageConfig()
    let bunnyPath = bunnyPathFromPublicUrl(sourceUrl, config)
    let externalUrl: string
    let bytes: Uint8Array
    let contentType: string

    if (bunnyPath) {
      const downloaded = await downloadFromBunny(bunnyPath, { config })
      bytes = downloaded.bytes
      contentType = downloaded.contentType === 'application/octet-stream' ? imageMimeFromPath(bunnyPath) : downloaded.contentType
      externalUrl = bunnyPublicUrl(bunnyPath, config)
    } else {
      const local = localGeneratedImage(sourceUrl)
      if (!local) {
        return NextResponse.json(
          { error: 'Only Gemini-generated images from this app or its configured Bunny pull zone can be tagged.' },
          { status: 400 }
        )
      }
      bytes = local.bytes
      contentType = local.contentType
      validateImage(bytes, contentType)
      const uploaded = await uploadGeneratedImage(bytes, contentType, { config })
      uploadedPath = uploaded.path
      bunnyPath = uploaded.path
      externalUrl = uploaded.url
    }

    validateImage(bytes, contentType)
    const checksum = createHash('sha256').update(bytes).digest('hex').toUpperCase()
    const result = await convexClient().mutation(api.references.saveBunny, {
      projectId,
      tag,
      label: label || undefined,
      externalUrl,
      bunnyPath,
      mimeType: contentType,
      size: bytes.byteLength,
      checksum,
      source: 'generated',
    })

    // Only disposable Bunny reference uploads are removed on replacement. Generated media
    // remains archived because chat history may still display it.
    if (result.previousBunnyPath && result.previousBunnyPath !== bunnyPath && result.previousSource === 'upload') {
      await deleteFromBunny(result.previousBunnyPath, { config }).catch((error) =>
        console.warn('Old Bunny reference cleanup notice:', error)
      )
    }

    return NextResponse.json({
      success: true,
      tag: result.tag,
      replaced: result.replaced,
      provider: 'bunny',
      source: 'generated',
      url: externalUrl,
      bunnyPath,
      size: bytes.byteLength,
      mimeType: contentType,
    })
  } catch (error) {
    if (uploadedPath) await deleteFromBunny(uploadedPath).catch(() => undefined)
    console.error('Generated reference save failed:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Could not save generated image as a reference.' },
      { status: 500 }
    )
  }
}

export async function DELETE(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get('id')
    if (!id) return NextResponse.json({ error: 'Reference id is required.' }, { status: 400 })
    const client = convexClient()
    const reference = await client.query(api.references.getById, { id: id as never })
    if (!reference) return NextResponse.json({ error: 'Reference was not found.' }, { status: 404 })

    // Delete the underlying file in Bunny CDN if present
    try {
      const config = getBunnyStorageConfig()
      let bunnyPath: string | null = reference.bunnyPath || null
      const targetUrl = reference.url
      if (!bunnyPath && targetUrl) {
        bunnyPath = bunnyPathFromPublicUrl(targetUrl, config)
      }
      if (bunnyPath) {
        await deleteFromBunny(bunnyPath, { config })
      }
    } catch (bunnyErr) {
      console.warn('Bunny delete notice on reference delete:', bunnyErr)
    }

    await client.mutation(api.references.remove, { id: id as never })
    return NextResponse.json({ success: true, tag: reference.tag })
  } catch (error) {
    console.error('Reference delete failed:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Could not delete reference.' },
      { status: 500 }
    )
  }
}
