import { createHash, randomUUID } from 'node:crypto'

export type BunnyStorageConfig = {
  storageZone: string
  accessKey: string
  storageHostname: string
  pullZoneUrl: string
}

type BunnyRequestOptions = {
  config?: BunnyStorageConfig
  fetchImpl?: typeof fetch
}

const DEFAULT_STORAGE_HOSTNAME = 'storage.bunnycdn.com'
const REQUEST_TIMEOUT_MS = 60_000
const STORAGE_HOST_PATTERN = /^(?:[a-z0-9-]+\.)?storage\.bunnycdn\.com$/i

export function getBunnyStorageConfig(env: NodeJS.ProcessEnv = process.env): BunnyStorageConfig {
  const storageZone = env.BUNNY_STORAGE_ZONE?.trim()
  const accessKey = env.BUNNY_STORAGE_ACCESS_KEY?.trim()
  const pullZoneUrl = env.BUNNY_PULL_ZONE_URL?.trim()
  const storageHostname = (env.BUNNY_STORAGE_HOSTNAME?.trim() || DEFAULT_STORAGE_HOSTNAME)
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '')

  if (!storageZone || !accessKey || !pullZoneUrl) {
    throw new Error('Bunny Storage is not configured. Set BUNNY_STORAGE_ZONE, BUNNY_STORAGE_ACCESS_KEY and BUNNY_PULL_ZONE_URL.')
  }
  if (!STORAGE_HOST_PATTERN.test(storageHostname)) {
    throw new Error('BUNNY_STORAGE_HOSTNAME must be an official Bunny Storage hostname.')
  }

  const pullUrl = new URL(pullZoneUrl)
  if (pullUrl.protocol !== 'https:') throw new Error('BUNNY_PULL_ZONE_URL must use HTTPS.')

  return {
    storageZone,
    accessKey,
    storageHostname,
    pullZoneUrl: pullUrl.toString().replace(/\/+$/, ''),
  }
}

/** Canonical object path. Reject traversal, query fragments, backslashes and empty paths. */
export function normalizeBunnyPath(input: string): string {
  const value = input.trim().replace(/^\/+|\/+$/g, '')
  if (!value || value.includes('\\') || /[?#\0-\x1f]/.test(value)) throw new Error('Invalid Bunny object path.')
  const segments = value.split('/')
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) throw new Error('Invalid Bunny object path.')
  return segments.join('/')
}

function encodedPath(pathname: string): string {
  return normalizeBunnyPath(pathname)
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/')
}

function storageUrl(pathname: string, config: BunnyStorageConfig): string {
  return `https://${config.storageHostname}/${encodeURIComponent(config.storageZone)}/${encodedPath(pathname)}`
}

export function bunnyPublicUrl(pathname: string, config = getBunnyStorageConfig()): string {
  return `${config.pullZoneUrl}/${encodedPath(pathname)}`
}

/** Return a canonical Bunny path only when URL belongs to the configured pull zone. */
export function bunnyPathFromPublicUrl(value: string, config = getBunnyStorageConfig()): string | null {
  let candidate: URL
  try {
    candidate = new URL(value)
  } catch {
    return null
  }
  const base = new URL(`${config.pullZoneUrl}/`)
  if (candidate.protocol !== 'https:' || candidate.origin !== base.origin) return null
  const basePath = base.pathname.replace(/\/+$/, '')
  if (basePath && !candidate.pathname.startsWith(`${basePath}/`)) return null
  const relative = candidate.pathname.slice(basePath.length).replace(/^\/+/, '')
  try {
    return normalizeBunnyPath(
      relative
        .split('/')
        .map((segment) => decodeURIComponent(segment))
        .join('/')
    )
  } catch {
    return null
  }
}

/**
 * Storage prefix for model-generated media. Namespaced per project so a sync
 * for project A never attributes project B's generations to itself.
 * Falls back to the legacy shared prefix when no project is supplied.
 */
export function generatedPrefix(projectId?: string): string {
  const clean = projectId?.trim()
  if (!clean || !/^[A-Za-z0-9_-]{1,128}$/.test(clean)) return 'gemini/generated'
  return `gemini/projects/${clean}/generated`
}

export function generatedImagePath(extension = 'png', now = new Date(), projectId?: string): string {
  const cleanExtension = extension.toLowerCase().replace(/[^a-z0-9]/g, '') || 'png'
  const year = now.getUTCFullYear()
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  const day = String(now.getUTCDate()).padStart(2, '0')
  return `${generatedPrefix(projectId)}/${year}/${month}/${day}/${Date.now()}-${randomUUID()}.${cleanExtension}`
}

export async function uploadToBunny(
  bytes: Uint8Array,
  pathname: string,
  contentType = 'application/octet-stream',
  options: BunnyRequestOptions = {}
): Promise<{ path: string; url: string; checksum: string; size: number }> {
  const config = options.config ?? getBunnyStorageConfig()
  const path = normalizeBunnyPath(pathname)
  const checksum = createHash('sha256').update(bytes).digest('hex').toUpperCase()
  const response = await (options.fetchImpl ?? fetch)(storageUrl(path, config), {
    method: 'PUT',
    headers: {
      AccessKey: config.accessKey,
      'Content-Type': contentType,
      Checksum: checksum,
    },
    body: bytes as BodyInit,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).slice(0, 300)
    throw new Error(`Bunny upload failed (HTTP ${response.status})${detail ? `: ${detail}` : ''}`)
  }
  return { path, url: bunnyPublicUrl(path, config), checksum, size: bytes.byteLength }
}

export async function uploadGeneratedImage(
  bytes: Uint8Array,
  contentType = 'image/png',
  options: BunnyRequestOptions & { projectId?: string } = {}
) {
  const extension = contentType === 'image/jpeg' ? 'jpg' : contentType === 'image/webp' ? 'webp' : 'png'
  return await uploadToBunny(bytes, generatedImagePath(extension, new Date(), options.projectId), contentType, options)
}

export async function deleteFromBunny(pathname: string, options: BunnyRequestOptions = {}): Promise<void> {
  const config = options.config ?? getBunnyStorageConfig()
  const path = normalizeBunnyPath(pathname)
  const response = await (options.fetchImpl ?? fetch)(storageUrl(path, config), {
    method: 'DELETE',
    headers: { AccessKey: config.accessKey },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (!response.ok && response.status !== 404) {
    const detail = (await response.text().catch(() => '')).slice(0, 300)
    throw new Error(`Bunny delete failed (HTTP ${response.status})${detail ? `: ${detail}` : ''}`)
  }
}


export async function downloadFromBunny(
  pathname: string,
  options: BunnyRequestOptions = {}
): Promise<{ bytes: Uint8Array; contentType: string }> {
  const config = options.config ?? getBunnyStorageConfig()
  const path = normalizeBunnyPath(pathname)
  const response = await (options.fetchImpl ?? fetch)(storageUrl(path, config), {
    method: 'GET',
    headers: { AccessKey: config.accessKey },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).slice(0, 300)
    throw new Error(`Bunny download failed (HTTP ${response.status})${detail ? `: ${detail}` : ''}`)
  }
  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    contentType: response.headers.get('content-type')?.split(';')[0] || 'application/octet-stream',
  }
}

export function generatedVideoPath(extension = 'mp4', now = new Date(), projectId?: string): string {
  const cleanExtension = extension.toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4'
  const year = now.getUTCFullYear()
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  const day = String(now.getUTCDate()).padStart(2, '0')
  return `${generatedPrefix(projectId)}/${year}/${month}/${day}/${Date.now()}-${randomUUID()}.${cleanExtension}`
}

export async function uploadGeneratedVideo(
  bytes: Uint8Array,
  contentType = 'video/mp4',
  options: BunnyRequestOptions & { projectId?: string } = {}
) {
  const extension = contentType.includes('webm') ? 'webm' : contentType.includes('quicktime') ? 'mov' : 'mp4'
  return await uploadToBunny(bytes, generatedVideoPath(extension, new Date(), options.projectId), contentType, options)
}

/**
 * Storage prefix for user uploads. Files are namespaced per project so a sync
 * for project A can never attribute project B's uploads to itself.
 * Falls back to the legacy shared prefix when no project is supplied.
 */
export function uploadsPrefix(projectId?: string): string {
  const clean = projectId?.trim()
  if (!clean || !/^[A-Za-z0-9_-]{1,128}$/.test(clean)) return 'gemini/uploads'
  return `gemini/projects/${clean}/uploads`
}

export function uploadedFilePath(fileName: string, now = new Date(), projectId?: string): string {
  const extMatch = fileName.match(/\.([a-zA-Z0-9]+)$/)
  const rawExt = extMatch ? extMatch[1].toLowerCase() : 'bin'
  const cleanExt = rawExt.replace(/[^a-z0-9]/g, '') || 'bin'
  const baseName = fileName.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 50) || 'upload'
  const year = now.getUTCFullYear()
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  const day = String(now.getUTCDate()).padStart(2, '0')
  return `${uploadsPrefix(projectId)}/${year}/${month}/${day}/${Date.now()}-${baseName}.${cleanExt}`
}

export async function uploadUploadedFile(
  bytes: Uint8Array,
  fileName: string,
  contentType = 'application/octet-stream',
  options: BunnyRequestOptions & { projectId?: string } = {}
) {
  const targetPath = uploadedFilePath(fileName, new Date(), options.projectId)
  return await uploadToBunny(bytes, targetPath, contentType, options)
}

export interface BunnyObjectInfo {
  name: string
  path: string
  url: string
  isDirectory: boolean
  size: number
  dateCreated: string
}

export async function listBunnyDirectory(
  dirPath = '',
  options: BunnyRequestOptions = {}
): Promise<BunnyObjectInfo[]> {
  const config = options.config ?? getBunnyStorageConfig()
  const cleanPath = dirPath.trim().replace(/^\/+|\/+$/g, '')
  const listEndpoint = cleanPath
    ? `https://${config.storageHostname}/${encodeURIComponent(config.storageZone)}/${cleanPath}/`
    : `https://${config.storageHostname}/${encodeURIComponent(config.storageZone)}/`

  const response = await (options.fetchImpl ?? fetch)(listEndpoint, {
    method: 'GET',
    headers: { AccessKey: config.accessKey },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })

  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).slice(0, 300)
    throw new Error(`Bunny directory list failed (HTTP ${response.status})${detail ? `: ${detail}` : ''}`)
  }

  const items = (await response.json()) as any[]
  if (!Array.isArray(items)) return []

  return items.map((item) => {
    const objectPath = cleanPath ? `${cleanPath}/${item.ObjectName}` : item.ObjectName
    return {
      name: item.ObjectName,
      path: objectPath,
      url: item.IsDirectory ? '' : bunnyPublicUrl(objectPath, config),
      isDirectory: Boolean(item.IsDirectory),
      size: Number(item.Length || 0),
      dateCreated: item.DateCreated || '',
    }
  })
}

export async function listAllBunnyFiles(
  prefix = '',
  options: BunnyRequestOptions = {}
): Promise<BunnyObjectInfo[]> {
  const allFiles: BunnyObjectInfo[] = []
  async function crawl(dir: string) {
    const entries = await listBunnyDirectory(dir, options)
    const subdirs: string[] = []
    for (const entry of entries) {
      if (entry.isDirectory) {
        subdirs.push(entry.path)
      } else {
        allFiles.push(entry)
      }
    }
    if (subdirs.length > 0) {
      await Promise.all(subdirs.map((sub) => crawl(sub)))
    }
  }
  await crawl(prefix)
  return allFiles
}

