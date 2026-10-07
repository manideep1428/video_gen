import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import ffmpegPath from 'ffmpeg-static'
import { ConvexHttpClient } from 'convex/browser'
import { api } from '../convex/_generated/api'
import { POST as generate } from '../app/api/chat/route'
import {
  bunnyPublicUrl,
  deleteFromBunny,
  downloadFromBunny,
  getBunnyStorageConfig,
  uploadToBunny,
} from '../lib/bunny-storage'

const EPISODE = 1
const LANGUAGE = 'telugu'
const EARTH_ROOT = path.resolve(process.cwd(), '..', 'earth-reborn')
const EPISODE_FILE = path.join(EARTH_ROOT, 'ep-1.md')
const ASSETS_FILE = path.join(EARTH_ROOT, 'ASSETS.md')
const OUTPUT_ROOT = path.join(EARTH_ROOT, 'episodes', 'ep-01')
const SHARED_ROOT = path.join(EARTH_ROOT, 'shared', 'references')
const FRAME_ROOT = path.join(OUTPUT_ROOT, 'frames')
const VIDEO_ROOT = path.join(OUTPUT_ROOT, 'videos')
const PROMPT_ROOT = path.join(OUTPUT_ROOT, 'prompts')
const MANIFEST_PATH = path.join(OUTPUT_ROOT, 'manifest.json')
const BUNNY_ROOT = 'earth-reborn'

const EXTEND_FROM: Record<string, string> = {
  'S1-B': 'S1-A',
  'S5-B': 'S5-A',
}

const REQUIRED_SMOKE_TAG = 'ENV_EARTH_ORBIT_V1'
const SMOKE_FRAME = 'H1'
const SMOKE_VIDEO = 'H1'

interface ImagePrompt { key: string; prompt: string }
interface VideoPrompt { key: string; heading: string; prompt: string; duration: number; tags: string[] }
interface ParsedEpisode {
  requiredTags: string[]
  assetPrompts: Map<string, string>
  imagePrompts: Map<string, ImagePrompt>
  videoPrompts: VideoPrompt[]
}
interface Artifact {
  status: 'pending' | 'running' | 'complete' | 'failed'
  localPath?: string
  bunnyPath?: string
  url?: string
  model?: string
  interactionId?: string
  size?: number
  checksum?: string
  error?: string
  updatedAt: string
}
interface Manifest {
  version: 1
  episode: number
  language: string
  status: 'pending' | 'running' | 'complete' | 'failed'
  createdAt: string
  updatedAt: string
  references: Record<string, Artifact>
  frames: Record<string, Artifact>
  videos: Record<string, Artifact>
  submittedPrompts: Record<string, string>
}

function now() { return new Date().toISOString() }
function ensureDirectories() {
  for (const dir of [OUTPUT_ROOT, SHARED_ROOT, FRAME_ROOT, VIDEO_ROOT, PROMPT_ROOT]) mkdirSync(dir, { recursive: true })
}
function relativeToEarth(file: string) { return path.relative(EARTH_ROOT, file).replace(/\\/g, '/') }
function loadManifest(): Manifest {
  if (existsSync(MANIFEST_PATH)) return JSON.parse(readFileSync(MANIFEST_PATH, 'utf8').replace(/^\uFEFF/, ''))
  const timestamp = now()
  return { version: 1, episode: EPISODE, language: LANGUAGE, status: 'pending', createdAt: timestamp, updatedAt: timestamp, references: {}, frames: {}, videos: {}, submittedPrompts: {} }
}
function saveManifest(manifest: Manifest) {
  manifest.updatedAt = now()
  writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2), 'utf8')
}
function updateArtifact(manifest: Manifest, group: 'references' | 'frames' | 'videos', key: string, patch: Partial<Artifact>) {
  const current = manifest[group][key] ?? { status: 'pending' as const, updatedAt: now() }
  manifest[group][key] = { ...current, ...patch, updatedAt: now() }
  saveManifest(manifest)
}
function safeKey(value: string) { return value.replace(/[^A-Za-z0-9_-]/g, '_') }
function checksum(bytes: Uint8Array) { return createHash('sha256').update(bytes).digest('hex').toUpperCase() }
function quotedRegex(value: string) { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }

function parseAssets(markdown: string): Map<string, string> {
  const prompts = new Map<string, string>()

function mp4Duration(buffer: Buffer): number | null {
  const boxes = (start = 0, end = buffer.length) => {
    const result: Array<{ p: number; size: number; type: string; head: number }> = []
    for (let p = start; p + 8 <= end;) {
      let size = buffer.readUInt32BE(p)
      const type = buffer.toString('ascii', p + 4, p + 8)
      let head = 8
      if (size === 1 && p + 16 <= end) { size = Number(buffer.readBigUInt64BE(p + 8)); head = 16 }
      else if (size === 0) size = end - p
      if (size < 8 || p + size > end) break
      result.push({ p, size, type, head }); p += size
    }
    return result
  }
  const moov = boxes().find((box) => box.type === 'moov'); if (!moov) return null
  const mvhd = boxes(moov.p + moov.head, moov.p + moov.size).find((box) => box.type === 'mvhd'); if (!mvhd) return null
  const offset = mvhd.p + mvhd.head
  return buffer[offset] === 0
    ? buffer.readUInt32BE(offset + 16) / buffer.readUInt32BE(offset + 12)
    : Number(buffer.readBigUInt64BE(offset + 24)) / buffer.readUInt32BE(offset + 20)
}

function trimExtensionTail(bytes: Uint8Array, expectedSeconds: number, key: string): Uint8Array {
  const input = Buffer.from(bytes)
  const actual = mp4Duration(input)
  if (actual === null || actual <= expectedSeconds + 0.15) return bytes
  if (!ffmpegPath) throw new Error('ffmpeg-static did not provide an executable path.')
  const tempInput = path.join(OUTPUT_ROOT, `.tmp-${safeKey(key)}-combined.mp4`)
  const tempOutput = path.join(OUTPUT_ROOT, `.tmp-${safeKey(key)}-tail.mp4`)
  writeFileSync(tempInput, input)
  try {
    const start = Math.max(0, actual - expectedSeconds)
    const result = spawnSync(
      ffmpegPath,
      ['-y', '-ss', start.toFixed(3), '-i', tempInput, '-t', String(expectedSeconds), '-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', tempOutput],
      { encoding: 'utf8', windowsHide: true }
    )
    if (result.status !== 0 || !existsSync(tempOutput)) throw new Error(`FFmpeg trim failed for ${key}: ${(result.stderr || result.stdout).slice(-1200)}`)
    const trimmed = readFileSync(tempOutput)
    const trimmedDuration = mp4Duration(trimmed)
    if (trimmedDuration === null || Math.abs(trimmedDuration - expectedSeconds) > 0.2) {
      throw new Error(`Trimmed ${key} duration ${trimmedDuration} does not match ${expectedSeconds}s.`)
    }
    console.log(`✓ trimmed ${key} combined ${actual.toFixed(3)}s -> ${trimmedDuration.toFixed(3)}s tail segment`)
    return new Uint8Array(trimmed)
  } finally {
    rmSync(tempInput, { force: true }); rmSync(tempOutput, { force: true })
  }
}

  for (const line of markdown.split(/\r?\n/)) {
    const match = line.match(/^\|\s*`@([A-Z0-9_]+)`\s*\|\s*(.*?)\s*\|\s*[^|]+\|\s*$/)
    if (match) prompts.set(match[1], match[2].trim())
  }
  return prompts
}

function parseEpisode(episode: string, assets: string): ParsedEpisode {
  const requiredSection = episode.match(/^# (?:BEFORE YOU GENERATE — )?REQUIRED PLATES[\s\S]*?(?=\n---)/m)?.[0] ?? ''
  const requiredTags = [...new Set([...requiredSection.matchAll(/^\|\s*`@([A-Z0-9_]+)`\s*\|/gm)].map((match) => match[1]))]
  const assetPrompts = parseAssets(assets)

  const imagePrompts = new Map<string, ImagePrompt>()
  for (const match of episode.matchAll(/^## NEW IMAGE —\s*([^\r\n]+)\r?\n\r?\n```text\r?\n([\s\S]*?)\r?\n```/gm)) {
    const key = match[1].trim().split(/\s+/)[0]
    imagePrompts.set(key, { key, prompt: match[2].trim() })
  }

  const videoPrompts: VideoPrompt[] = []
  for (const match of episode.matchAll(/^## VIDEO PROMPT —\s*([^\r\n]+)\r?\n\r?\n```text\r?\n([\s\S]*?)\r?\n```/gm)) {
    const heading = match[1].trim()
    const keyMatch = heading.match(/^(H\d+)|^S(\d+)\s+CLIP\s+([AB])/i)
    if (!keyMatch) throw new Error(`Cannot identify video heading: ${heading}`)
    const key = keyMatch[1]?.toUpperCase() ?? `S${keyMatch[2]}-${keyMatch[3].toUpperCase()}`
    const prompt = match[2].trim()
    const duration = Number(prompt.match(/(?:take|sequence),\s*(\d+)\s*seconds/i)?.[1] ?? 0)
    const activeSection = prompt.match(/ACTIVE REFERENCES\r?\n([\s\S]*?)(?=\r?\nLOCATION MAP)/)?.[1] ?? ''
    const tags = [...new Set([...activeSection.matchAll(/@([A-Z0-9_]+)/g)].map((tag) => tag[1]))]
    videoPrompts.push({ key, heading, prompt, duration, tags })
  }

  if (requiredTags.length !== 7) throw new Error(`Expected 7 Episode 1 reference tags, found ${requiredTags.length}`)
  for (const tag of requiredTags) if (!assetPrompts.has(tag)) throw new Error(`No ASSETS.md prompt found for @${tag}`)
  if (imagePrompts.size !== 13) throw new Error(`Expected 13 NEW IMAGE prompts, found ${imagePrompts.size}`)
  if (videoPrompts.length !== 15) throw new Error(`Expected 15 video prompts, found ${videoPrompts.length}`)
  if (videoPrompts.some((clip) => clip.duration < 4 || clip.duration > 10)) throw new Error('All video durations must be 4–10 seconds.')
  return { requiredTags, assetPrompts, imagePrompts, videoPrompts }
}

/** Keep only Telugu dialogue choices before sending the prompt to Omni. */
export function selectTeluguTrack(prompt: string): string {
  const lines = prompt.split(/\r?\n/)
  const selected: string[] = []
  for (const line of lines) {
    if (/^ENGLISH:\s*/.test(line) || /^HINGLISH:\s*/.test(line)) continue
    const telugu = line.match(/^TELUGU-ENGLISH:\s*\*\*"(.*)"\*\*\s*$/)
    if (telugu) {
      selected.push(`"${telugu[1]}"`)
      continue
    }
    if (/^KEEP EXACTLY ONE of ENGLISH/.test(line)) {
      selected.push('TELUGU LANGUAGE LOCK: Generate every spoken line in Telugu only. The Telugu line below is mandatory.')
      continue
    }
    selected.push(line)
  }
  const result = selected.join('\n')
  if (/^ENGLISH:|^HINGLISH:|^TELUGU-ENGLISH:/m.test(result)) throw new Error('Language selector left non-Telugu track labels in prompt.')
  return result
}

async function routeJson(body: Record<string, unknown>) {
  const waits = [15_000, 30_000, 60_000, 90_000, 120_000]
  for (let attempt = 0; ; attempt++) {
    const response = await generate(new Request('http://localhost/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))
    const data = await response.json().catch(() => null)
    if (response.ok && !data?.error && !data?.isError) return data
    const message = `${data?.error || `HTTP ${response.status}`}${data?.details ? `\n${String(data.details).slice(0, 1200)}` : ''}`
    const quotaLimited = response.status === 429 || data?.statusCode === 429 || /RESOURCE_EXHAUSTED|quota exceeded/i.test(message)
    if (!quotaLimited || attempt >= waits.length) throw new Error(message)
    const wait = waits[attempt]
    console.warn(`Gemini quota is temporarily exhausted; retrying in ${Math.round(wait / 1000)}s (attempt ${attempt + 2}/${waits.length + 1}).`)
    await new Promise((resolve) => setTimeout(resolve, wait))
  }
}

async function bytesFromGeneratedResponse(data: any): Promise<{ bytes: Uint8Array; temporaryBunnyPath?: string; temporaryLocalPath?: string }> {
  if (data.bunnyPath) {
    const downloaded = await downloadFromBunny(data.bunnyPath)
    return { bytes: downloaded.bytes, temporaryBunnyPath: data.bunnyPath }
  }
  if (typeof data.mediaUrl === 'string' && data.mediaUrl.startsWith('/')) {
    const local = path.resolve(process.cwd(), 'public', data.mediaUrl.slice(1))
    const allowed = path.resolve(process.cwd(), 'public', 'generated') + path.sep
    if (!local.startsWith(allowed) || !existsSync(local)) throw new Error(`Unsafe or missing generated path: ${data.mediaUrl}`)
    return { bytes: new Uint8Array(readFileSync(local)), temporaryLocalPath: local }
  }
  if (typeof data.mediaUrl === 'string' && data.mediaUrl.startsWith('https://')) {
    const response = await fetch(data.mediaUrl)
    if (!response.ok) throw new Error(`Could not download generated media (HTTP ${response.status})`)
    return { bytes: new Uint8Array(await response.arrayBuffer()) }
  }
  throw new Error('Generation completed without a downloadable media URL.')
}

async function saveStructuredMedia(
  source: { bytes: Uint8Array; temporaryBunnyPath?: string; temporaryLocalPath?: string },
  localPath: string,
  bunnyPath: string,
  contentType: string
) {
  mkdirSync(path.dirname(localPath), { recursive: true })
  writeFileSync(localPath, source.bytes)
  const uploaded = await uploadToBunny(source.bytes, bunnyPath, contentType)
  if (source.temporaryBunnyPath && source.temporaryBunnyPath !== bunnyPath) await deleteFromBunny(source.temporaryBunnyPath).catch(() => undefined)
  if (source.temporaryLocalPath && source.temporaryLocalPath !== localPath) rmSync(source.temporaryLocalPath, { force: true })
  return { localPath: relativeToEarth(localPath), bunnyPath: uploaded.path, url: uploaded.url, size: uploaded.size, checksum: uploaded.checksum }
}

function referencePrompt(tag: string, assetPrompt: string) {
  const character = /^(XERATH|OFFICER)/.test(tag)
  return [
    `Create one production reference plate for @${tag}.`,
    assetPrompt,
    character
      ? 'Full body, neutral standing pose, plain dark grey background, even soft light, complete figure visible head to toe.'
      : 'One clean isolated production reference image with readable shape, scale, materials and no unrelated subjects.',
    'No poster layout, no second figure, no headline, no stat panel, no banner text, no letters, no numbers, no watermark.',
  ].join('\n')
}

async function generateReference(tag: string, parsed: ParsedEpisode, manifest: Manifest) {
  const localPath = path.join(SHARED_ROOT, `${tag}.png`)
  const bunnyPath = `${BUNNY_ROOT}/shared/references/${tag}.png`
  if (manifest.references[tag]?.status === 'complete' && existsSync(localPath)) return
  updateArtifact(manifest, 'references', tag, { status: 'running', error: undefined })
  try {
    const model = /^(XERATH|OFFICER)/.test(tag) ? 'gemini-3-pro-image' : 'gemini-3.1-flash-image'
    const data = await routeJson({ prompt: referencePrompt(tag, parsed.assetPrompts.get(tag)!), model, mode: 'image', aspectRatio: '1:1', imageSize: '2K', thinkingLevel: 'high' })
    const source = await bytesFromGeneratedResponse(data)
    const saved = await saveStructuredMedia(source, localPath, bunnyPath, 'image/png')
    const config = getBunnyStorageConfig()
    const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL
    if (!convexUrl) throw new Error('NEXT_PUBLIC_CONVEX_URL missing.')
    const convex = new ConvexHttpClient(convexUrl)
    await convex.mutation(api.references.saveBunny, {
      tag,
      label: `Earth Reborn @${tag}`,
      externalUrl: bunnyPublicUrl(bunnyPath, config),
      bunnyPath,
      mimeType: 'image/png',
      size: source.bytes.byteLength,
      checksum: checksum(source.bytes),
      source: 'generated',
    })
    updateArtifact(manifest, 'references', tag, { status: 'complete', model, ...saved })
    console.log(`✓ reference @${tag} -> ${saved.localPath}`)
  } catch (error) {
    updateArtifact(manifest, 'references', tag, { status: 'failed', error: error instanceof Error ? error.message : String(error) })
    throw error
  }
}

async function generateFrame(frame: ImagePrompt, clip: VideoPrompt, manifest: Manifest) {
  const localPath = path.join(FRAME_ROOT, `${safeKey(frame.key)}.png`)
  const bunnyPath = `${BUNNY_ROOT}/episodes/ep-01/frames/${safeKey(frame.key)}.png`
  if (manifest.frames[frame.key]?.status === 'complete' && existsSync(localPath)) return
  updateArtifact(manifest, 'frames', frame.key, { status: 'running', error: undefined })
  try {
    const correction =
      frame.key === 'H1'
        ? '\n\nCRITICAL FRAME LOCK: No large ship or large hull may occupy the foreground. The only foreground object is one small broken debris fragment confined to the lower-left corner, less than 12% of the frame area. Keep the centre and right foreground completely open so Earth remains dominant.'
        : ''
    const prompt = `${frame.prompt}${correction}\n\nUse the supplied tagged plates only for identity, design, materials and geography. The camera/framing instructions above control this exact first frame.`
    const data = await routeJson({ prompt, model: 'gemini-3.1-flash-image', mode: 'image', aspectRatio: '16:9', imageSize: '2K', thinkingLevel: 'high', referenceTags: clip.tags })
    const source = await bytesFromGeneratedResponse(data)
    const saved = await saveStructuredMedia(source, localPath, bunnyPath, 'image/png')
    updateArtifact(manifest, 'frames', frame.key, { status: 'complete', model: 'gemini-3.1-flash-image', ...saved })
    console.log(`✓ frame ${frame.key} -> ${saved.localPath}`)
  } catch (error) {
    updateArtifact(manifest, 'frames', frame.key, { status: 'failed', error: error instanceof Error ? error.message : String(error) })
    throw error
  }
}

function imageAttachment(localPath: string) {
  const bytes = readFileSync(localPath)
  return { name: path.basename(localPath), kind: 'Image', mimeType: 'image/png', dataUrl: `data:image/png;base64,${bytes.toString('base64')}`, size: bytes.byteLength }
}

async function generateVideo(clip: VideoPrompt, manifest: Manifest) {
  const localPath = path.join(VIDEO_ROOT, `${safeKey(clip.key)}.mp4`)
  const bunnyPath = `${BUNNY_ROOT}/episodes/ep-01/videos/${safeKey(clip.key)}.mp4`
  if (manifest.videos[clip.key]?.status === 'complete' && existsSync(localPath)) return
  const selectedPrompt = selectTeluguTrack(clip.prompt)
  const promptPath = path.join(PROMPT_ROOT, `${safeKey(clip.key)}-telugu.txt`)
  writeFileSync(promptPath, selectedPrompt, 'utf8')
  manifest.submittedPrompts[clip.key] = relativeToEarth(promptPath)
  updateArtifact(manifest, 'videos', clip.key, { status: 'running', error: undefined })
  try {
    const previousKey = EXTEND_FROM[clip.key]
    const previousInteractionId = previousKey ? manifest.videos[previousKey]?.interactionId : undefined
    if (previousKey && !previousInteractionId) throw new Error(`${clip.key} requires completed ${previousKey} interaction for extension.`)
    const framePath = path.join(FRAME_ROOT, `${safeKey(clip.key)}.png`)
    const body: Record<string, unknown> = {
      prompt: previousKey ? `Extend the prior video with this next beat.\n\n${selectedPrompt}` : selectedPrompt,
      model: 'gemini-omni-1.1-flash-preview',
      mode: 'video',
      aspectRatio: '16:9',
      resolution: '720p',
      task: previousKey ? 'extend' : 'image_to_video',
      previousInteractionId: previousInteractionId ?? '',
      referenceTags: clip.tags,
    }
    if (!previousKey) {
      if (!existsSync(framePath)) throw new Error(`Missing local first frame for ${clip.key}: ${framePath}`)
      body.attachment = imageAttachment(framePath)
    }
    const data = await routeJson(body)
    const source = await bytesFromGeneratedResponse(data)
    const saved = await saveStructuredMedia(source, localPath, bunnyPath, 'video/mp4')
    updateArtifact(manifest, 'videos', clip.key, { status: 'complete', model: 'gemini-omni-1.1-flash-preview', interactionId: data.interactionId, ...saved })
    console.log(`✓ video ${clip.key} (${clip.duration}s prompt) -> ${saved.localPath}`)
  } catch (error) {
    updateArtifact(manifest, 'videos', clip.key, { status: 'failed', error: error instanceof Error ? error.message : String(error) })
    throw error
  }
}

async function main() {
  const args = new Set(process.argv.slice(2))
  const dryRun = args.has('--dry-run')
  const smoke = args.has('--smoke')
  const full = args.has('--full')
  if (![dryRun, smoke, full].some(Boolean)) throw new Error('Use --dry-run, --smoke, or --full.')
  ensureDirectories()
  const parsed = parseEpisode(readFileSync(EPISODE_FILE, 'utf8'), readFileSync(ASSETS_FILE, 'utf8'))
  console.log(`Episode ${EPISODE}: ${parsed.requiredTags.length} refs, ${parsed.imagePrompts.size} new frames, ${parsed.videoPrompts.length} clips; language=${LANGUAGE}`)
  console.log(`Local output: ${OUTPUT_ROOT}`)
  console.log(`Bunny output: ${BUNNY_ROOT}/episodes/ep-01`)
  if (dryRun) {
    for (const clip of parsed.videoPrompts) {
      const selected = selectTeluguTrack(clip.prompt)
      console.log(`${clip.key}: ${clip.duration}s refs=[${clip.tags.join(',')}] TeluguLabelsRemaining=${/(ENGLISH|HINGLISH|TELUGU-ENGLISH):/.test(selected)}`)
    }
    return
  }

  const manifest = loadManifest()
  manifest.status = 'running'; saveManifest(manifest)
  try {
    if (smoke) {
      await generateReference(REQUIRED_SMOKE_TAG, parsed, manifest)
      const frame = parsed.imagePrompts.get(SMOKE_FRAME)!
      const clip = parsed.videoPrompts.find((item) => item.key === SMOKE_VIDEO)!
      await generateFrame(frame, clip, manifest)
      await generateVideo(clip, manifest)
      manifest.status = 'pending'
      saveManifest(manifest)
      console.log('SMOKE TEST COMPLETE')
      return
    }

    for (const tag of parsed.requiredTags) await generateReference(tag, parsed, manifest)
    for (const clip of parsed.videoPrompts) {
      if (EXTEND_FROM[clip.key]) continue
      const frame = parsed.imagePrompts.get(clip.key)
      if (!frame) throw new Error(`No NEW IMAGE prompt for ${clip.key}`)
      await generateFrame(frame, clip, manifest)
    }
    for (const clip of parsed.videoPrompts) await generateVideo(clip, manifest)
    manifest.status = 'complete'; saveManifest(manifest)
    console.log('EPISODE 1 GENERATION COMPLETE')
  } catch (error) {
    manifest.status = 'failed'; saveManifest(manifest)
    console.error(error)
    process.exitCode = 1
  }
}

main().catch((error) => { console.error(error); process.exit(1) })
