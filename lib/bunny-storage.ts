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

export function generatedImagePath(extension = 'png', now = new Date()): string {
  const cleanExtension = extension.toLowerCase().replace(/[^a-z0-9]/g, '') || 'png'
  const year = now.getUTCFullYear()
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  const day = String(now.getUTCDate()).padStart(2, '0')
  return `gemini/generated/${year}/${month}/${day}/${Date.now()}-${randomUUID()}.${cleanExtension}`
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
  options: BunnyRequestOptions = {}
) {
  const extension = contentType === 'image/jpeg' ? 'jpg' : contentType === 'image/webp' ? 'webp' : 'png'
  return await uploadToBunny(bytes, generatedImagePath(extension), contentType, options)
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
