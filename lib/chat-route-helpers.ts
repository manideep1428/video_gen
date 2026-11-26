import { GoogleGenAI } from '@google/genai'
import { writeFileSync, existsSync, mkdirSync, readFileSync } from 'fs'
import path from 'path'
import { NextResponse } from 'next/server'
import {
  bunnyPathFromPublicUrl,
  downloadFromBunny,
  getBunnyStorageConfig,
  uploadGeneratedImage,
  uploadGeneratedVideo,
} from '@/lib/bunny-storage'
import { restoreAudioFromBase64Video } from '@/lib/video-frames'
import type { ReferenceResolution } from '@/lib/reference-resolver'
import { normalizeTag } from '@/lib/reference-tags'

// Service Account credentials locator (strictly used for video generation via Vertex AI)
export function getServiceAccountPath(): string | null {
  const envPath =
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON || process.env.GOOGLE_APPLICATION_CREDENTIALS
  if (envPath) {
    const candidate = path.isAbsolute(envPath) ? envPath : path.join(process.cwd(), envPath)
    if (existsSync(candidate)) return candidate
  }
  const rootClientSecrets = path.join(process.cwd(), 'client_secrets.json')
  if (existsSync(rootClientSecrets)) return rootClientSecrets

  const rootServiceAccount = path.join(process.cwd(), 'service_account.json')
  if (existsSync(rootServiceAccount)) return rootServiceAccount

  return null
}

const defaultApiKey =
  process.env.GOOGLE_API_KEY ||
  process.env.GOOGLE_CLOUD_API_KEY

let imageApiKeyServiceBlocked = false

export function isImageApiKeyServiceBlocked(): boolean {
  return imageApiKeyServiceBlocked
}

export function setImageApiKeyServiceBlocked(blocked: boolean): void {
  imageApiKeyServiceBlocked = blocked
}

// Vertex AI client (Gemini Omni Flash Video) - strictly authenticated via Service Account JSON file (client_secrets.json)
export function getVideoAiClient() {
  const resolvedSecretsPath = getServiceAccountPath()
  if (!resolvedSecretsPath) {
    throw new Error(
      'Service account JSON file (client_secrets.json) not found. Video generation requires Google Cloud Service Account credentials.'
    )
  }

  let serviceAccountProjectId = 'project-a43845aa-9649-47b8-b6f'
  try {
    const secrets = JSON.parse(readFileSync(resolvedSecretsPath, 'utf8'))
    if (secrets.project_id) {
      serviceAccountProjectId = secrets.project_id
    }
  } catch (err) {
    console.warn('Could not parse service account JSON file:', err)
  }

  return new GoogleGenAI({
    vertexai: true,
    project: serviceAccountProjectId,
    location: 'global',
    googleAuthOptions: {
      keyFilename: resolvedSecretsPath,
    },
    httpOptions: {
      headers: { 'x-goog-api-client': 'vertex-agent-studio-getcode/1' },
    },
  })
}

// Image client (Gemini Nano Banana 2.1) - strictly uses API key only (never client_secrets.json / service account)
export function getImageAiClient(useVertexExpress = false) {
  const key =
    process.env.GOOGLE_CLOUD_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    defaultApiKey

  if (!key) {
    throw new Error(
      'Google API key is required for image generation. Please configure GOOGLE_CLOUD_API_KEY or GOOGLE_API_KEY in .env.local.'
    )
  }

  if (useVertexExpress) {
    return new GoogleGenAI({
      apiKey: key,
      vertexai: true,
      httpOptions: {
        headers: { 'x-goog-api-client': 'vertex-agent-studio-getcode/1' },
      },
    })
  }

  return new GoogleGenAI({
    apiKey: key,
  })
}

export async function persistGeneratedVideo(bytes: Buffer, projectId?: string): Promise<{
  url: string
  provider: 'bunny' | 'local'
  bunnyPath?: string
  warning?: string
}> {
  let localUrl = ''
  try {
    const genDir = path.join(process.cwd(), 'public', 'generated')
    if (!existsSync(genDir)) mkdirSync(genDir, { recursive: true })
    const filename = `omni-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.mp4`
    writeFileSync(path.join(genDir, filename), bytes)
    localUrl = `/generated/${filename}`
  } catch (err) {
    console.warn('Local video backup notice:', err)
  }

  try {
    const uploaded = await uploadGeneratedVideo(new Uint8Array(bytes), 'video/mp4', { projectId })
    return { url: uploaded.url, provider: 'bunny', bunnyPath: uploaded.path }
  } catch (error) {
    console.error('Bunny generated-video upload failed; saved locally instead:', error)
    return {
      url: localUrl || `/generated/omni-fallback.mp4`,
      provider: 'local',
      warning: error instanceof Error ? `Bunny unavailable: ${error.message}` : 'Bunny unavailable; video saved locally.',
    }
  }
}

export async function extractOmniVideoMedia(
  interaction: any,
  projectId?: string,
  restoreAudioSourceBase64?: string
): Promise<{ url: string; provider: 'bunny' | 'local'; bunnyPath?: string } | undefined> {
  if (interaction?.output_video?.data) {
    let videoBytes: Buffer = Buffer.from(interaction.output_video.data, 'base64')
    if (restoreAudioSourceBase64 && typeof restoreAudioFromBase64Video === 'function') {
      videoBytes = await restoreAudioFromBase64Video(videoBytes, restoreAudioSourceBase64)
    }
    return await persistGeneratedVideo(videoBytes, projectId)
  }
  if (interaction?.output_video?.uri) {
    return { url: interaction.output_video.uri, provider: 'local' }
  }

  if (interaction?.steps) {
    for (const step of interaction.steps) {
      if (step.type === 'model_output' && step.content) {
        for (const part of step.content) {
          if (part.type === 'video') {
            if (part.data) {
              let videoBytes: Buffer = Buffer.from(part.data, 'base64')
              if (restoreAudioSourceBase64 && typeof restoreAudioFromBase64Video === 'function') {
                videoBytes = await restoreAudioFromBase64Video(videoBytes, restoreAudioSourceBase64)
              }
              return await persistGeneratedVideo(videoBytes, projectId)
            }
            if (part.uri) {
              return { url: part.uri, provider: 'local' }
            }
          }
        }
      }
    }
  }
  return undefined
}

export function extractOmniText(interaction: any): string {
  let generatedText = interaction?.output_text || ''
  if (Array.isArray(interaction?.outputs)) {
    for (const out of interaction.outputs) {
      if (out?.type === 'text' && out.text && !generatedText.includes(out.text)) {
        generatedText = (generatedText ? generatedText + '\n\n' : '') + out.text
      }
    }
  }
  if (Array.isArray(interaction?.steps)) {
    for (const step of interaction.steps) {
      if (step?.content && Array.isArray(step.content)) {
        for (const part of step.content) {
          if (part?.type === 'text' && part.text && !generatedText.includes(part.text)) {
            generatedText = (generatedText ? generatedText + '\n\n' : '') + part.text
          }
        }
      }
    }
  }
  return generatedText
}

/**
 * Sanitizes prompt for image_to_video fallback when Google Omni rejects speech edits on video extend/edit.
 * Strips extend/edit command prefixes that would otherwise confuse image_to_video task,
 * and formats a clean visual continuation directive.
 */
export function buildContinuationPrompt(
  prompt: string,
  mode: 'extend' | 'edit',
  directives = ''
): string {
  const cleaned = prompt
    .replace(/^Extend this video:\s*/i, '')
    .replace(/^Extend this scene:\s*/i, '')
    .replace(/^Continue the video:\s*/i, '')
    .replace(/^Extend:\s*/i, '')
    .replace(/^Keep everything else the same,\s*but\s*/i, '')
    .replace(/^Edit this video:\s*/i, '')
    .replace(/^Modify this video:\s*/i, '')
    .trim()

  if (mode === 'extend') {
    const action = cleaned || 'continue the scene seamlessly with natural cinematic motion'
    return `Continuing seamlessly from this final keyframe: ${action}${directives || ''}`
  } else {
    const action = cleaned || 'apply seamless cinematic visual enhancements while preserving scene motion'
    return `Synthesize video starting from this keyframe with the following visual modification: ${action}${directives || ''}`
  }
}

export function isPositionalDirectTag(tag: string, directImgCount: number, directVidCount = 0): boolean {
  const mImg = tag.match(/^IMAGE_?(\d+)$/i)
  if (mImg) {
    const idx = Number.parseInt(mImg[1], 10)
    return idx >= 1 && idx <= directImgCount
  }
  const mVid = tag.match(/^VIDEO_?(\d+)$/i)
  if (mVid) {
    const idx = Number.parseInt(mVid[1], 10)
    return idx >= 1 && idx <= directVidCount
  }
  return false
}

export function hashString(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i)
    hash |= 0
  }
  return hash
}

const PUBLIC_DIR = path.join(process.cwd(), 'public')
const SERVABLE_MEDIA_DIRS = ['uploads', 'generated', 'ref'].map((dir) => path.join(PUBLIC_DIR, dir) + path.sep)

/**
 * Base64 bytes for the primary attachment: a file under public/ref, public/generated,
 * public/uploads, or an inline data URL. Paths that escape those folders
 * (e.g. "/ref/../../client_secrets.json") are rejected.
 */
export function loadAttachmentBase64(attachment: any): string {
  const urlCandidate =
    typeof attachment?.uploadUrl === 'string' && attachment.uploadUrl
      ? attachment.uploadUrl
      : typeof attachment?.dataUrl === 'string'
        ? attachment.dataUrl
        : ''

  if (!urlCandidate) return ''

  let normalizedUrl = urlCandidate
  const refIdx = normalizedUrl.indexOf('/ref/')
  const uploadsIdx = normalizedUrl.indexOf('/uploads/')
  const generatedIdx = normalizedUrl.indexOf('/generated/')
  if (refIdx !== -1) {
    normalizedUrl = normalizedUrl.slice(refIdx)
  } else if (uploadsIdx !== -1) {
    normalizedUrl = normalizedUrl.slice(uploadsIdx)
  } else if (generatedIdx !== -1) {
    normalizedUrl = normalizedUrl.slice(generatedIdx)
  }

  if (normalizedUrl.startsWith('/ref/') || normalizedUrl.startsWith('/uploads/') || normalizedUrl.startsWith('/generated/')) {
    const cleanRelPath = normalizedUrl.split(/[?#]/)[0].slice(1)
    const filePath = path.resolve(PUBLIC_DIR, cleanRelPath)
    if (!SERVABLE_MEDIA_DIRS.some((dir) => filePath.startsWith(dir))) return ''
    if (existsSync(filePath)) {
      try {
        return readFileSync(filePath).toString('base64')
      } catch (readErr) {
        console.warn('Attachment read notice:', readErr)
        return ''
      }
    }
  }

  const rawData = typeof attachment?.dataUrl === 'string' ? attachment.dataUrl : ''
  if (rawData.includes('base64,')) {
    return rawData.split('base64,')[1]
  }

  if (
    rawData &&
    !rawData.startsWith('/') &&
    !rawData.startsWith('http://') &&
    !rawData.startsWith('https://') &&
    !rawData.startsWith('blob:')
  ) {
    return rawData
  }

  return ''
}

const inflightAttachmentFetches = new Map<string, Promise<string>>()
const remoteAttachmentCache = new Map<string, { data: string; expiresAt: number }>()
const REMOTE_ATTACHMENT_CACHE_TTL_MS = 60_000
const REMOTE_ATTACHMENT_CACHE_MAX = 12

export async function loadAttachmentBase64Async(attachment: any): Promise<string> {
  const syncLoaded = loadAttachmentBase64(attachment)
  if (syncLoaded) return syncLoaded

  const urlCandidate =
    typeof attachment?.uploadUrl === 'string' && attachment.uploadUrl
      ? attachment.uploadUrl
      : typeof attachment?.dataUrl === 'string'
        ? attachment.dataUrl
        : ''

  if (!urlCandidate) return ''

  try {
    if (urlCandidate.includes('/ref/') || urlCandidate.includes('/uploads/') || urlCandidate.includes('/generated/')) {
      const match = urlCandidate.match(/\/(ref|uploads|generated)\/[^\s?#]+/)
      if (match) {
        const filePath = path.resolve(PUBLIC_DIR, match[0].slice(1))
        if (SERVABLE_MEDIA_DIRS.some((dir) => filePath.startsWith(dir)) && existsSync(filePath)) {
          return readFileSync(filePath).toString('base64')
        }
      }
    }
  } catch (fsErr) {
    console.warn('Local file fallback check notice:', fsErr)
  }

  if (urlCandidate.startsWith('http://') || urlCandidate.startsWith('https://')) {
    if (process.env.NODE_ENV !== 'test') {
      const cached = remoteAttachmentCache.get(urlCandidate)
      if (cached && cached.expiresAt > Date.now()) {
        return cached.data
      }
    }

    const existingInflight = inflightAttachmentFetches.get(urlCandidate)
    if (existingInflight) {
      return await existingInflight
    }

    const fetchPromise = (async (): Promise<string> => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const resp = await fetch(urlCandidate, { signal: AbortSignal.timeout(25000) })
          if (resp.ok) {
            const buf = Buffer.from(await resp.arrayBuffer())
            if (buf.length > 0) {
              const b64 = buf.toString('base64')
              if (process.env.NODE_ENV !== 'test') {
                if (remoteAttachmentCache.size >= REMOTE_ATTACHMENT_CACHE_MAX) {
                  const oldest = remoteAttachmentCache.keys().next().value
                  if (oldest) remoteAttachmentCache.delete(oldest)
                }
                remoteAttachmentCache.set(urlCandidate, {
                  data: b64,
                  expiresAt: Date.now() + REMOTE_ATTACHMENT_CACHE_TTL_MS,
                })
              }
              return b64
            }
          } else {
            console.warn(`Fetch attachment failed with status ${resp.status} for ${urlCandidate} (attempt ${attempt + 1})`)
          }
        } catch (fetchErr: any) {
          console.warn('Attachment remote fetch notice:', urlCandidate, fetchErr?.message || fetchErr)
        }
      }

      try {
        const bunnyConfig = getBunnyStorageConfig()
        const bunnyPath = bunnyPathFromPublicUrl(urlCandidate, bunnyConfig)
        if (bunnyPath) {
          const downloaded = await downloadFromBunny(bunnyPath, { config: bunnyConfig })
          if (downloaded.bytes.byteLength > 0) {
            const b64 = Buffer.from(downloaded.bytes).toString('base64')
            if (process.env.NODE_ENV !== 'test') {
              remoteAttachmentCache.set(urlCandidate, {
                data: b64,
                expiresAt: Date.now() + REMOTE_ATTACHMENT_CACHE_TTL_MS,
              })
            }
            return b64
          }
        }
      } catch {
        // Not a Bunny URL or Bunny storage credentials unavailable
      }

      return ''
    })()

    inflightAttachmentFetches.set(urlCandidate, fetchPromise)
    try {
      return await fetchPromise
    } finally {
      inflightAttachmentFetches.delete(urlCandidate)
    }
  }

  return ''
}

/** Canonical, de-duplicated @TAGs requested by the client (never trusted beyond format). */
export function parseReferenceTags(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const tags = value
    .filter((tag): tag is string => typeof tag === 'string')
    .map(normalizeTag)
    .filter((tag): tag is string => tag !== null)
  return [...new Set(tags)].slice(0, 50)
}

export function base64ByteLength(data: string): number {
  return Math.floor((data.length * 3) / 4)
}

export function referenceReport(refs: ReferenceResolution) {
  return {
    appliedReferenceTags: refs.applied,
    missingReferenceTags: refs.missing,
    skippedReferenceTags: refs.skipped,
  }
}

export function referenceLookupError(err: unknown, model: string) {
  const message = err instanceof Error ? err.message : String(err)
  console.error('Reference image lookup failed:', err)
  return NextResponse.json(
    {
      error: `Reference Lookup Error: could not load @TAG images from Convex (${message}). Nothing was generated.`,
      details: err instanceof Error ? err.stack : message,
      model,
      isError: true,
    },
    { status: 502 }
  )
}

export async function persistGeneratedImage(bytes: Buffer, projectId?: string): Promise<{
  url: string
  provider: 'bunny' | 'local'
  bunnyPath?: string
  warning?: string
}> {
  try {
    const uploaded = await uploadGeneratedImage(new Uint8Array(bytes), 'image/png', { projectId })
    return { url: uploaded.url, provider: 'bunny', bunnyPath: uploaded.path }
  } catch (error) {
    console.error('Bunny generated-image upload failed; saved locally instead:', error)
    const genDir = path.join(process.cwd(), 'public', 'generated')
    if (!existsSync(genDir)) mkdirSync(genDir, { recursive: true })
    const filename = `image-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.png`
    writeFileSync(path.join(genDir, filename), bytes)
    return {
      url: `/generated/${filename}`,
      provider: 'local',
      warning: error instanceof Error ? `Bunny unavailable: ${error.message}` : 'Bunny unavailable; image saved locally.',
    }
  }
}

export function isApiKeyServiceBlocked(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.message}\n${JSON.stringify((error as any).error ?? (error as any).details ?? '')}`
      : String(error)
  return (
    message.includes('API_KEY_SERVICE_BLOCKED') ||
    message.includes('GenerativeService.GenerateContent are blocked') ||
    message.includes('SERVICE_DISABLED') ||
    message.includes('generativelanguage.googleapis.com') ||
    message.includes('Gemini API has not been used in project')
  )
}
