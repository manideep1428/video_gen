import { ConvexHttpClient } from 'convex/browser'
import { api } from '@/convex/_generated/api'
import { bunnyPathFromPublicUrl, getBunnyStorageConfig } from '@/lib/bunny-storage'
import { MAX_REFERENCE_BYTES, planReferences, normalizeTag } from '@/lib/reference-tags'
import path from 'path'
import { existsSync, readFileSync } from 'fs'

export type ClientReferenceItem = {
  tag: string
  url?: string
  dataUrl?: string
  label?: string
  mimeType?: string
  size?: number
  projectId?: string
}

export type ResolvedReference = {
  tag: string
  label?: string
  mimeType: string
  /** Base64 image bytes for inline Gemini input. */
  data: string
  size: number
}

export type ReferenceResolution = {
  references: ResolvedReference[]
  applied: string[]
  missing: string[]
  skipped: string[]
}

const FETCH_TIMEOUT_MS = 10_000
const PUBLIC_DIR = path.resolve(process.cwd(), 'public')
const resolvedImageCache = new Map<string, { mimeType: string; data: string; size: number }>()
const MAX_CACHE_SIZE = 100

/**
 * Resolve @TAGs to reference images.
 * Supports:
 * 1. Convex stored references (strictly isolated per project)
 * 2. Client-provided project references (strictly isolated per project)
 * 3. Local disk files (/uploads/..., /generated/...)
 * 4. Data URLs (data:image/...;base64,...)
 * 5. Bunny.net pull-zone CDN URLs
 * 6. Safe HTTP/HTTPS storage URLs
 */
export async function resolveReferences(
  tags: string[],
  options: {
    limit: number
    byteBudget: number
    convexUrl?: string
    clientReferences?: ClientReferenceItem[]
    projectId?: string
  }
): Promise<ReferenceResolution> {
  if (tags.length === 0) return { references: [], applied: [], missing: [], skipped: [] }

  // 1. Index client-provided references by normalized tag and all case/hyphen variants
  const clientRefMap = new Map<string, ClientReferenceItem>()
  for (const cr of options.clientReferences ?? []) {
    if (cr && (cr.url || cr.dataUrl)) {
      // Strict project isolation: ignore client references from other projects
      if (cr.projectId && options.projectId && cr.projectId !== options.projectId) {
        continue
      }
      const registerClient = (k?: string | null) => {
        if (!k) return
        clientRefMap.set(k, cr)
        clientRefMap.set(k.toUpperCase(), cr)
        clientRefMap.set(k.toLowerCase(), cr)
        clientRefMap.set(k.replace(/-/g, '_'), cr)
        clientRefMap.set(k.replace(/_/g, '-'), cr)
        clientRefMap.set(k.replace(/-/g, '_').toUpperCase(), cr)
        clientRefMap.set(k.replace(/_/g, '-').toUpperCase(), cr)
        const compact = k.replace(/[_-]/g, '')
        if (compact) {
          clientRefMap.set(compact, cr)
          clientRefMap.set(compact.toUpperCase(), cr)
          clientRefMap.set(compact.toLowerCase(), cr)
        }
      }
      registerClient(cr.tag)
      registerClient(normalizeTag(cr.tag))
    }
  }

  // 2. Query Convex for references
  const convexUrl = options.convexUrl ?? process.env.NEXT_PUBLIC_CONVEX_URL
  const foundMap = new Map<string, any>()

  if (convexUrl) {
    try {
      const client = new ConvexHttpClient(convexUrl)
      const convexFound = await client.query(api.references.getByTags, {
        tags,
        projectId: options.projectId,
      })
      for (const rec of convexFound ?? []) {
        if (rec?.tag) {
          const registerFound = (k?: string | null) => {
            if (!k) return
            foundMap.set(k, rec)
            foundMap.set(k.toUpperCase(), rec)
            foundMap.set(k.toLowerCase(), rec)
            foundMap.set(k.replace(/-/g, '_'), rec)
            foundMap.set(k.replace(/_/g, '-'), rec)
            foundMap.set(k.replace(/-/g, '_').toUpperCase(), rec)
            foundMap.set(k.replace(/_/g, '-').toUpperCase(), rec)
            const compact = k.replace(/[_-]/g, '')
            if (compact) {
              foundMap.set(compact, rec)
              foundMap.set(compact.toUpperCase(), rec)
              foundMap.set(compact.toLowerCase(), rec)
            }
          }
          registerFound(rec.tag)
          registerFound(normalizeTag(rec.tag))
        }
      }
    } catch (convexErr) {
      console.warn('Convex reference query notice:', convexErr)
      // If no client references are available at all, surface error
      if (!options.clientReferences || options.clientReferences.length === 0) {
        throw convexErr
      }
    }
  }

  // 3. Synthesize candidate records for planning (Convex first, then client-provided project media)
  const candidateRecords: any[] = []
  for (const tag of tags) {
    const norm = normalizeTag(tag)
    const rec =
      (norm ? foundMap.get(norm) : undefined) ??
      foundMap.get(tag) ??
      foundMap.get(tag.toUpperCase()) ??
      foundMap.get(tag.toLowerCase()) ??
      foundMap.get(tag.replace(/-/g, '_').toUpperCase()) ??
      foundMap.get(tag.replace(/[_-]/g, '').toUpperCase())

    const cr =
      (norm ? clientRefMap.get(norm) : undefined) ??
      clientRefMap.get(tag) ??
      clientRefMap.get(tag.toUpperCase()) ??
      clientRefMap.get(tag.toLowerCase()) ??
      clientRefMap.get(tag.replace(/-/g, '_').toUpperCase()) ??
      clientRefMap.get(tag.replace(/[_-]/g, '').toUpperCase())

    if (rec) {
      candidateRecords.push({
        ...rec,
        tag: norm ?? rec.tag,
        size: rec.size || 1024 * 500, // 500KB default if missing
      })
    } else if (cr) {
      candidateRecords.push({
        tag: norm ?? cr.tag,
        url: cr.url || cr.dataUrl,
        label: cr.label,
        mimeType: cr.mimeType || 'image/jpeg',
        size: cr.size || 1024 * 500,
      })
    }
  }

  const plan = planReferences(tags, candidateRecords, options.limit, options.byteBudget)
  const convexOrigin = convexUrl ? new URL(convexUrl).origin : null

  const references = await Promise.all(
    plan.applied.map(async (record): Promise<ResolvedReference | null> => {
      const rawUrl = record.url || record.dataUrl
      if (!rawUrl) return null

      // Check cache first for instant resolution
      const cached = resolvedImageCache.get(rawUrl)
      if (cached) {
        return {
          tag: record.tag,
          label: record.label,
          mimeType: cached.mimeType,
          data: cached.data,
          size: cached.size,
        }
      }

      try {
        let mimeType = record.mimeType || 'image/jpeg'
        let base64Data = ''

        // Case A: Data URL (data:image/...;base64,...)
        if (typeof rawUrl === 'string' && rawUrl.startsWith('data:')) {
          const commaIdx = rawUrl.indexOf(',')
          if (commaIdx !== -1) {
            base64Data = rawUrl.slice(commaIdx + 1)
            const match = rawUrl.match(/^data:([^;]+);/)
            if (match) mimeType = match[1]
          }
        }
        // Case B: Local public file path (/uploads/... or /generated/...)
        else if (
          typeof rawUrl === 'string' &&
          (rawUrl.includes('/uploads/') || rawUrl.includes('/generated/'))
        ) {
          let cleanPath = rawUrl
          const uIdx = cleanPath.indexOf('/uploads/')
          const gIdx = cleanPath.indexOf('/generated/')
          if (uIdx !== -1) cleanPath = cleanPath.slice(uIdx)
          else if (gIdx !== -1) cleanPath = cleanPath.slice(gIdx)

          const filePath = path.resolve(PUBLIC_DIR, cleanPath.replace(/^\//, ''))
          if (existsSync(filePath)) {
            const buf = readFileSync(filePath)
            base64Data = buf.toString('base64')
            const ext = path.extname(filePath).toLowerCase()
            if (ext === '.png') mimeType = 'image/png'
            else if (ext === '.webp') mimeType = 'image/webp'
            else mimeType = 'image/jpeg'
          }
        }
        // Case C: Bunny CDN, Convex, or external HTTP/HTTPS URL
        else if (typeof rawUrl === 'string' && (rawUrl.startsWith('http://') || rawUrl.startsWith('https://'))) {
          // If Bunny provider, validate pull-zone
          if (record.provider === 'bunny') {
            const bunnyConfig = getBunnyStorageConfig()
            const parsedPath = bunnyPathFromPublicUrl(rawUrl, bunnyConfig)
            if (!parsedPath || (record.bunnyPath && parsedPath !== record.bunnyPath)) {
              console.warn(`Reference @${record.tag} has an invalid Bunny pull-zone URL.`)
            }
          }

          const response = await fetch(rawUrl, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
          if (response.ok) {
            const respType = response.headers.get('content-type')?.split(';')[0] || mimeType
            if (respType.startsWith('image/')) {
              mimeType = respType
              const bytes = Buffer.from(await response.arrayBuffer())
              if (bytes.length <= MAX_REFERENCE_BYTES) {
                base64Data = bytes.toString('base64')
              }
            }
          }
        }

        if (base64Data) {
          const size = Math.floor((base64Data.length * 3) / 4)
          if (size <= MAX_REFERENCE_BYTES) {
            if (resolvedImageCache.size >= MAX_CACHE_SIZE) {
              const oldestKey = resolvedImageCache.keys().next().value
              if (oldestKey) resolvedImageCache.delete(oldestKey)
            }
            resolvedImageCache.set(rawUrl, { mimeType, data: base64Data, size })
            return {
              tag: record.tag,
              label: record.label,
              mimeType,
              data: base64Data,
              size,
            }
          }
        }
      } catch (err) {
        console.warn(`Could not resolve reference @${record.tag}:`, err)
      }
      return null
    })
  )

  const resolved = references.filter((r): r is ResolvedReference => r !== null)
  const appliedTags = resolved.map((r) => r.tag)
  const missing = plan.missing.filter((t) => !appliedTags.includes(t))

  return {
    references: resolved,
    applied: appliedTags,
    missing,
    skipped: plan.skipped,
  }
}
