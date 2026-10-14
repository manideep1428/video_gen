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
const REF_DIR = path.resolve(PUBLIC_DIR, 'ref')
const resolvedImageCache = new Map<string, { mimeType: string; data: string; size: number }>()
const MAX_CACHE_SIZE = 100

const REF_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg']

export function findLocalRefFile(tag: string): { filePath: string; mimeType: string; fileName: string } | null {
  if (!existsSync(REF_DIR)) return null
  const clean = tag.replace(/^@/, '').trim()
  if (!clean) return null

  const norm = normalizeTag(clean)
  const candidates = new Set<string>()
  candidates.add(clean)
  candidates.add(clean.toLowerCase())
  candidates.add(clean.toUpperCase())
  candidates.add(clean.replace(/-/g, '_'))
  candidates.add(clean.replace(/_/g, '-'))
  candidates.add(clean.replace(/-/g, '_').toLowerCase())
  candidates.add(clean.replace(/-/g, '_').toUpperCase())
  candidates.add(clean.replace(/_/g, '-').toLowerCase())
  candidates.add(clean.replace(/_/g, '-').toUpperCase())
  const compact = clean.replace(/[-_]/g, '')
  if (compact) {
    candidates.add(compact)
    candidates.add(compact.toLowerCase())
    candidates.add(compact.toUpperCase())
  }
  if (norm) {
    candidates.add(norm)
    candidates.add(norm.toLowerCase())
    candidates.add(norm.toUpperCase())
    candidates.add(norm.replace(/_/g, '-'))
    candidates.add(norm.replace(/_/g, '-').toLowerCase())
  }

  // 1. Direct path existence checks
  for (const cand of candidates) {
    for (const ext of REF_EXTENSIONS) {
      const p = path.join(REF_DIR, `${cand}${ext}`)
      if (existsSync(p)) {
        const mimeType = ext === '.png' ? 'image/png'
          : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg'
          : ext === '.webp' ? 'image/webp'
          : ext === '.gif' ? 'image/gif'
          : 'image/svg+xml'
        return { filePath: p, mimeType, fileName: `${cand}${ext}` }
      }
    }
  }

  // 2. Directory scan fallback (case-insensitive filename search)
  try {
    const { readdirSync } = require('fs')
    const files: string[] = readdirSync(REF_DIR)
    for (const file of files) {
      const ext = path.extname(file).toLowerCase()
      if (!REF_EXTENSIONS.includes(ext)) continue
      const base = path.basename(file, ext)
      const baseNorm = normalizeTag(base) || base
      const baseCompact = base.replace(/[-_]/g, '').toLowerCase()

      for (const cand of candidates) {
        if (
          base.toLowerCase() === cand.toLowerCase() ||
          baseNorm.toLowerCase() === cand.toLowerCase() ||
          (baseCompact && baseCompact === cand.replace(/[-_]/g, '').toLowerCase())
        ) {
          const filePath = path.join(REF_DIR, file)
          const mimeType = ext === '.png' ? 'image/png'
            : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg'
            : ext === '.webp' ? 'image/webp'
            : ext === '.gif' ? 'image/gif'
            : 'image/svg+xml'
          return { filePath, mimeType, fileName: file }
        }
      }
    }
  } catch (err) {
    console.warn('public/ref directory scan notice:', err)
  }

  return null
}

/**
 * Resolve @TAGs to reference images with 3-tier hierarchy:
 * Tier 1: Local public/ref/ directory (matching @TAG image files on local disk)
 * Tier 2: Bunny CDN / Convex stored references (strictly isolated per project)
 * Tier 3: If not found in Tier 1 or Tier 2, report tag as missing so chat can ask for it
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

  // -------------------------------------------------------------
  // TIER 1: Check local disk public/ref/ directory first
  // -------------------------------------------------------------
  const localRefMap = new Map<string, any>()
  const tagsNeedingRemote: string[] = []

  for (const tag of tags) {
    const norm = normalizeTag(tag)
    const found = findLocalRefFile(tag)
    if (found) {
      try {
        const buf = readFileSync(found.filePath)
        if (buf.byteLength > 0 && buf.byteLength <= MAX_REFERENCE_BYTES) {
          const rec = {
            tag: norm ?? tag,
            url: `/ref/${found.fileName}`,
            dataUrl: `data:${found.mimeType};base64,${buf.toString('base64')}`,
            label: found.fileName,
            mimeType: found.mimeType,
            size: buf.byteLength,
            provider: 'local-ref',
          }
          const registerLocal = (k?: string | null) => {
            if (!k) return
            localRefMap.set(k, rec)
            localRefMap.set(k.toUpperCase(), rec)
            localRefMap.set(k.toLowerCase(), rec)
            localRefMap.set(k.replace(/-/g, '_'), rec)
            localRefMap.set(k.replace(/_/g, '-'), rec)
          }
          registerLocal(tag)
          registerLocal(norm)
          continue
        }
      } catch (err) {
        console.warn(`Failed to read local ref file ${found.filePath}:`, err)
      }
    }
    // Tag was not in public/ref/, proceed to Tier 2 (Bunny/Convex)
    tagsNeedingRemote.push(tag)
  }

  // -------------------------------------------------------------
  // TIER 2: Check Bunny CDN / Convex & clientReferences (strictly isolated to projectId)
  // -------------------------------------------------------------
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

  const convexUrl = options.convexUrl ?? process.env.NEXT_PUBLIC_CONVEX_URL
  const foundMap = new Map<string, any>()

  if (convexUrl && tagsNeedingRemote.length > 0) {
    try {
      const client = new ConvexHttpClient(convexUrl)
      const convexFound = await client.query(api.references.getByTags, {
        tags: tagsNeedingRemote,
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
      // If no local or client references are available at all, surface error
      if (localRefMap.size === 0 && (!options.clientReferences || options.clientReferences.length === 0)) {
        throw convexErr
      }
    }
  }

  // -------------------------------------------------------------
  // Synthesize candidate records: Tier 1 (local ref) -> Tier 2 (Convex / Bunny / Client)
  // -------------------------------------------------------------
  const candidateRecords: any[] = []
  for (const tag of tags) {
    const norm = normalizeTag(tag)
    // Tier 1 check: local public/ref
    const localRec =
      (norm ? localRefMap.get(norm) : undefined) ??
      localRefMap.get(tag) ??
      localRefMap.get(tag.toUpperCase()) ??
      localRefMap.get(tag.toLowerCase())

    if (localRec) {
      candidateRecords.push(localRec)
      continue
    }

    // Tier 2 check: Convex & clientReferences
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
        size: rec.size || 1024 * 500,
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

  // -------------------------------------------------------------
  // TIER 3: planReferences automatically marks unfindable tags as missing
  // -------------------------------------------------------------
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
        // Case B: Local public file path (/ref/..., /uploads/..., or /generated/...)
        else if (
          typeof rawUrl === 'string' &&
          (rawUrl.includes('/ref/') || rawUrl.includes('/uploads/') || rawUrl.includes('/generated/'))
        ) {
          let cleanPath = rawUrl
          const rIdx = cleanPath.indexOf('/ref/')
          const uIdx = cleanPath.indexOf('/uploads/')
          const gIdx = cleanPath.indexOf('/generated/')
          if (rIdx !== -1) cleanPath = cleanPath.slice(rIdx)
          else if (uIdx !== -1) cleanPath = cleanPath.slice(uIdx)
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
