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

const FETCH_TIMEOUT_MS = 20_000
const PUBLIC_DIR = path.resolve(process.cwd(), 'public')

/**
 * Resolve @TAGs to reference images.
 * Supports:
 * 1. Convex stored references
 * 2. Client-provided project references (from Project Assets / projectMedia)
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
  }
): Promise<ReferenceResolution> {
  if (tags.length === 0) return { references: [], applied: [], missing: [], skipped: [] }

  // 1. Index client-provided references by normalized tag
  const clientRefMap = new Map<string, ClientReferenceItem>()
  for (const cr of options.clientReferences ?? []) {
    const t = normalizeTag(cr.tag)
    if (t && (cr.url || cr.dataUrl)) {
      clientRefMap.set(t, cr)
    }
  }

  // 2. Query Convex for references
  const convexUrl = options.convexUrl ?? process.env.NEXT_PUBLIC_CONVEX_URL
  const foundMap = new Map<string, any>()

  if (convexUrl) {
    try {
      const client = new ConvexHttpClient(convexUrl)
      const convexFound = await client.query(api.references.getByTags, { tags })
      for (const rec of convexFound ?? []) {
        if (rec?.tag) {
          const t = normalizeTag(rec.tag)
          if (t) foundMap.set(t, rec)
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
    if (!norm) continue

    if (foundMap.has(norm)) {
      const rec = foundMap.get(norm)
      candidateRecords.push({
        ...rec,
        size: rec.size || 1024 * 500, // 500KB default if missing
      })
    } else if (clientRefMap.has(norm)) {
      const cr = clientRefMap.get(norm)!
      candidateRecords.push({
        tag: norm,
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
