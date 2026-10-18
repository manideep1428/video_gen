import { ConvexHttpClient } from 'convex/browser'
import { api } from '@/convex/_generated/api'
import { bunnyPathFromPublicUrl, getBunnyStorageConfig } from '@/lib/bunny-storage'
import { MAX_REFERENCE_BYTES, planReferences, normalizeTag } from '@/lib/reference-tags'
import path from 'path'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'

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

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
}

const EXT_TO_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
}

const PROJECT_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/

/**
 * Project-scoped reference disk cache: public/ref/<projectId>/.
 * Falls back to flat public/ref/ when no project is supplied.
 */
export function projectRefDir(projectId?: string): string {
  const clean = projectId?.trim()
  if (clean && PROJECT_ID_PATTERN.test(clean)) {
    return path.resolve(PUBLIC_DIR, 'ref', clean)
  }
  return REF_DIR
}

function mimeForExt(ext: string): string {
  return EXT_TO_MIME[ext] ?? 'image/jpeg'
}

function extForMime(mimeType: string): string {
  return MIME_TO_EXT[mimeType] ?? 'png'
}

/** Case/hyphen/underscore filename candidates for a tag, matching the old lookup. */
function tagFilenameCandidates(tag: string): string[] {
  const clean = tag.replace(/^@/, '').trim()
  if (!clean) return []
  const norm = normalizeTag(clean)
  const out = new Set<string>()
  const push = (v: string) => {
    if (v) out.add(v)
  }
  push(clean)
  push(clean.toLowerCase())
  push(clean.toUpperCase())
  push(clean.replace(/-/g, '_'))
  push(clean.replace(/_/g, '-'))
  push(clean.replace(/-/g, '_').toLowerCase())
  push(clean.replace(/-/g, '_').toUpperCase())
  push(clean.replace(/_/g, '-').toLowerCase())
  push(clean.replace(/_/g, '-').toUpperCase())
  const compact = clean.replace(/[-_]/g, '')
  if (compact) {
    push(compact)
    push(compact.toLowerCase())
    push(compact.toUpperCase())
  }
  if (norm) {
    push(norm)
    push(norm.toLowerCase())
    push(norm.toUpperCase())
    push(norm.replace(/_/g, '-'))
    push(norm.replace(/_/g, '-').toLowerCase())
  }
  return Array.from(out)
}

export type LocalCacheHit = {
  filePath: string
  mimeType: string
  fileName: string
  /** bunnyPath recorded in the sidecar when this file was cached from Bunny. */
  bunnyPath?: string
  isProjectScoped: boolean
}

function readSidecarBunnyPath(sidecarPath: string): string | undefined {
  try {
    if (!existsSync(sidecarPath)) return undefined
    const parsed = JSON.parse(readFileSync(sidecarPath, 'utf8'))
    return typeof parsed?.bunnyPath === 'string' ? parsed.bunnyPath : undefined
  } catch {
    return undefined
  }
}

function scanRefDir(dir: string, candidates: string[], isProjectScoped: boolean): LocalCacheHit | null {
  if (!existsSync(dir)) return null
  // 1. Direct path existence checks
  for (const cand of candidates) {
    for (const ext of REF_EXTENSIONS) {
      const p = path.join(dir, `${cand}${ext}`)
      if (existsSync(p)) {
        return {
          filePath: p,
          mimeType: mimeForExt(ext),
          fileName: `${cand}${ext}`,
          bunnyPath: readSidecarBunnyPath(path.join(dir, `${cand}.json`)),
          isProjectScoped,
        }
      }
    }
  }

  // 2. Directory scan fallback (case-insensitive filename search)
  try {
    const { readdirSync } = require('fs')
    const files: string[] = readdirSync(dir)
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
          return {
            filePath: path.join(dir, file),
            mimeType: mimeForExt(ext),
            fileName: file,
            bunnyPath: readSidecarBunnyPath(path.join(dir, `${base.replace(/^@/, '')}.json`)),
            isProjectScoped,
          }
        }
      }
    }
  } catch (err) {
    console.warn('public/ref directory scan notice:', err)
  }

  return null
}

export function findLocalRefFile(
  tag: string,
  projectId?: string
): { filePath: string; mimeType: string; fileName: string } | null {
  const hit = findLocalCachedRef(tag, projectId)
  return hit ? { filePath: hit.filePath, mimeType: hit.mimeType, fileName: hit.fileName } : null
}

/**
 * Find a reference image on local disk for a tag.
 * Searches public/ref/<projectId>/ first, then the flat public/ref/ fallback.
 */
export function findLocalCachedRef(tag: string, projectId?: string): LocalCacheHit | null {
  const candidates = tagFilenameCandidates(tag)
  if (candidates.length === 0) return null
  const scoped = projectRefDir(projectId)
  const scopedIsFlat = scoped === REF_DIR
  const hit = scanRefDir(scoped, candidates, !scopedIsFlat)
  if (hit || scopedIsFlat) return hit
  return scanRefDir(REF_DIR, candidates, false)
}

/**
 * Write-through cache: persist Bunny-downloaded bytes to
 * public/ref/<projectId>/<TAG>.<ext> with a sidecar recording the source
 * object, so the next request is a local disk read. Failures are non-fatal
 * (the current request still uses the in-memory bytes).
 */
export function cacheReferenceToDisk(
  tag: string,
  projectId: string | undefined,
  bytes: Uint8Array,
  mimeType: string,
  bunnyPath: string | undefined,
  externalUrl: string | undefined
): string | null {
  const norm = normalizeTag(tag)
  if (!norm) return null
  if (!bytes || bytes.byteLength === 0 || bytes.byteLength > MAX_REFERENCE_BYTES) return null
  const cleanProject = projectId?.trim()
  if (!cleanProject || !PROJECT_ID_PATTERN.test(cleanProject)) return null
  try {
    const dir = projectRefDir(cleanProject)
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
    const ext = extForMime(mimeType)
    writeFileSync(path.join(dir, `${norm}.${ext}`), bytes)
    writeFileSync(
      path.join(dir, `${norm}.json`),
      JSON.stringify({
        bunnyPath: bunnyPath ?? null,
        externalUrl: externalUrl ?? null,
        mimeType,
        size: bytes.byteLength,
        savedAt: Date.now(),
      })
    )
    return path.join(dir, `${norm}.${ext}`)
  } catch (err) {
    console.warn(`Failed to cache reference @${norm} locally:`, err)
    return null
  }
}

/**
 * Resolve @TAGs to reference images with 3-tier hierarchy:
 * Tier 1: Local public/ref/<projectId>/ directory (cached images for this project,
 *         falling back to the flat public/ref/)
 * Tier 2: Bunny CDN / Convex stored references (strictly isolated per project).
 *         On a Bunny hit the bytes are written through to the project cache for
 *         later, and a stale cache (re-uploaded tag) is refreshed automatically.
 * Tier 3: If not found in Tier 1 or Tier 2, report tag as missing (the UI asks to upload)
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
  // TIER 1: Check local disk public/ref/<projectId>/ directory first.
  // Project-scoped so another project's cached file can never satisfy this
  // project's prompt.
  // -------------------------------------------------------------
  const localRefMap = new Map<string, any>()
  const tagsNeedingRemote: string[] = []

  for (const tag of tags) {
    const norm = normalizeTag(tag)
    const found = findLocalCachedRef(tag, options.projectId)
    if (found) {
      try {
        const buf = readFileSync(found.filePath)
        if (buf.byteLength > 0 && buf.byteLength <= MAX_REFERENCE_BYTES) {
          const rec = {
            tag: norm ?? tag,
            // Keep the URL in sync with the physical file so the byte loader's
            // Case B path still resolves it on disk (project dir or flat).
            url: found.isProjectScoped
              ? `/ref/${options.projectId?.trim()}/${found.fileName}`
              : `/ref/${found.fileName}`,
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
        tag: norm ?? rec.tag,
        url: rec.url,
        label: rec.label,
        mimeType: rec.mimeType,
        provider: rec.provider,
        bunnyPath: rec.bunnyPath,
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
                // Write-through cache: keep the downloaded image on disk for
                // later, so the next prompt for this project is a Tier-1 read.
                if (record.provider === 'bunny' && options.projectId) {
                  cacheReferenceToDisk(
                    record.tag,
                    options.projectId,
                    new Uint8Array(bytes),
                    mimeType,
                    record.bunnyPath ?? undefined,
                    rawUrl
                  )
                }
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
