import type { ReferenceItem } from '@/components/reference-library'
import React from 'react'
import { cn } from '@/lib/utils'

export type Mode = 'image' | 'video' | 'chat'
export type VideoResolution = '360p' | '720p' | '1080p' | '4k'
export type VideoTask =
  | 'text_to_video'
  | 'image_to_video'
  | 'reference_to_video'
  | 'interpolate'
  | 'extend'
  | 'edit'
export type ImageSize = '512px' | '1K' | '2K' | '4K'
export type ThinkingLevel = 'minimal' | 'high'
export type AspectRatio = '1:1' | '16:9' | '9:16' | '4:3' | '3:2' | '2:3' | '4:5' | '21:9'
export type OutputCount = 1 | 2 | 3 | 4

export function getVideoAspectRatioClass(ar?: string): string {
  switch (ar) {
    case '9:16':
      return 'aspect-[9/16] max-h-[520px]'
    case '1:1':
      return 'aspect-square'
    case '4:3':
      return 'aspect-[4/3]'
    case '21:9':
      return 'aspect-[21/9]'
    case '3:2':
      return 'aspect-[3/2]'
    case '2:3':
      return 'aspect-[2/3] max-h-[520px]'
    case '4:5':
      return 'aspect-[4/5] max-h-[520px]'
    case '16:9':
    default:
      return 'aspect-video'
  }
}

export type Model = {
  id: string
  name: string
  code: string
  mode: Mode
  badge: string
  spec: string
  description: string
}

export type MediaAttachment = {
  name: string
  kind: 'Image' | 'Video' | 'JSON' | string
  mimeType: string
  dataUrl: string
  size?: number
  uploadUrl?: string
}

/** Default prompt used when interpolation is activated from the frame slots. */
export const INTERPOLATION_DEFAULT_PROMPT =
  'A smooth cinematic transition from the first frame to the final frame.'

export type ParallelTakeProgress = {
  index: number
  status: 'pending' | 'generating' | 'completed' | 'error'
  url?: string
  interactionId?: string
  stepText?: string
  error?: string
}

export type Message = {
  role: 'user' | 'assistant'
  content: string
  attachment?: MediaAttachment
  attachments?: MediaAttachment[]
  mediaUrl?: string
  mediaUrls?: string[]
  outputCount?: number
  selectedOutputIndex?: number
  mediaKind?: 'Image' | 'Video'
  storageProvider?: 'bunny' | 'local' | string
  bunnyPath?: string
  mediaMimeType?: string
  mediaSize?: number
  storageWarning?: string
  aspectRatio?: string
  resolution?: string
  duration?: string
  stylePreset?: string
  systemPrompt?: string
  systemRulePreset?: string
  model?: string
  timestamp?: number
  isError?: boolean
  errorDetails?: string
  errorActionHint?: string
  errorActionUrl?: string
  errorStatusCode?: number
  textAnswer?: string
  retryPrompt?: string
  interactionId?: string
  previousInteractionId?: string
  /** Per-output entries from the server; each carries its own interactionId so any single
   *  output of a multi-take render can be extended/edited on its own. */
  mediaItems?: {
    id?: string
    url: string
    kind?: string
    interactionId?: string
    storageProvider?: string
    bunnyPath?: string
    index?: number
    takeIndex?: number
    chainable?: boolean
  }[]
  serverStateCached?: boolean
  isAgent?: boolean
  steps?: {
    index?: number
    type: string
    title: string
    content?: string
    detail?: string
    data?: any
    raw?: any
  }[]
  /** @TAGs sent with a user directive. */
  referenceTags?: string[]
  /** @TAGs whose Convex images were actually sent to the model. */
  appliedReferenceTags?: string[]
  missingReferenceTags?: string[]
  skippedReferenceTags?: string[]
  parallelTakes?: ParallelTakeProgress[]
  /** Resolved reference objects with image URLs and tags sent to the model */
  references?: { tag: string; url?: string | null; dataUrl?: string; label?: string; mimeType?: string }[]
}

export type HoveredTagPreview = {
  tag: string
  url: string
  label?: string
  rect: DOMRect
}

export type ModalMediaState = {
  url: string
  kind: 'Image' | 'Video'
  title?: string
  aspectRatio?: string
}

// Editorial Curated Models: Image (Nano Banana), Video (Gemini Omni), Chat & Autonomous Agents (Interactions API)
export const models: Model[] = [
  {
    id: 'gemini-nano-banana-2.1',
    name: 'Gemini Nano Banana 2.1',
    code: 'NB-2.1',
    mode: 'image',
    badge: 'Nano Banana 2.1',
    spec: 'Up to 4K · High-Fidelity 3D & Photorealism',
    description: 'Vertex AI Gemini Nano Banana 2.1 image synthesis, 3D rendering, and reference fusion.',
  },
  {
    id: 'gemini-omni-1.2-flash',
    name: 'Gemini Omni 1.2 Flash',
    code: 'OMNI-1.2',
    mode: 'video',
    badge: 'Omni 1.2 Flash',
    spec: '3s–15s · 360p–4K · 6 Refs · Native Audio',
    description:
      'Fast video generation up to 15s, conversational editing, extension (up to 30s), and 6 reference images.',
  },
  {
    id: 'gemini-omni-1.1-flash-preview',
    name: 'Gemini Omni Flash 1.1',
    code: 'OMNI-1.1',
    mode: 'video',
    badge: 'Omni 1.1 Flash',
    spec: '720p Native · 1080p Upscale · Audio',
    description:
      'Native multimodal motion scenes with camera continuity and synchronized audio (transitioning to 1.2 Dec 3, 2026).',
  },
  {
    id: 'gemini-4-neon',
    name: 'Gemini 4 Neon',
    code: 'NEON-4',
    mode: 'chat',
    badge: 'Gemini 4 Neon',
    spec: '1M Output · High Thinking · Video & Multimodal Chat',
    description: 'Vertex AI Gemini 4 Neon multimodal chat, frame-by-frame video Q&A, and @TAG reference reasoning.',
  },
  {
    id: 'gemini-3.8-flash',
    name: 'Gemini 3.8 Flash',
    code: 'FLASH-3.8',
    mode: 'chat',
    badge: '3.8 Flash',
    spec: '1M Context · Multimodal Reasoning',
    description: 'High-speed multimodal intelligence. Tag reference images (@TAG) or attach files with deep reasoning.',
  },
]

export const STYLE_PRESETS = [
  {
    id: 'photoreal',
    name: 'Photorealistic 35mm',
    promptSuffix: ', photorealistic, 8k resolution, cinematic lighting, shot on 35mm lens',
  },
  {
    id: 'cinematic',
    name: 'Cinematic Anamorphic',
    promptSuffix: ', cinematic film still, anamorphic lens, shallow depth of field, dramatic atmospheric lighting',
  },
  {
    id: 'editorial',
    name: 'Editorial Studio',
    promptSuffix: ', high-fashion editorial photography, crisp neutral backdrop, stark studio key lighting',
  },
  {
    id: 'cyberpunk',
    name: 'Cyberpunk Volumetric',
    promptSuffix: ', cyberpunk aesthetic, volumetric neon glow, rainy reflections, futuristic cityscape',
  },
  {
    id: 'anime',
    name: 'Japanese Anime',
    promptSuffix: ', makoto shinkai aesthetic, vibrant anime art style, ethereal clouds, masterpiece',
  },
  {
    id: '3drender',
    name: 'Octane Raytrace',
    promptSuffix: ', 3d octane render, raytracing, subsurface scattering, elegant metallic and glass materials',
  },
]

export const CAMERA_PRESETS = [
  { id: 'none', label: 'None (Natural / No Directive)', desc: 'Clean prompt — no camera directives injected', value: '' },
  {
    id: 'unbroken',
    label: 'Continuous Unbroken Shot',
    desc: 'Single continuous shot, no scene cuts',
    value: 'In a single continuous shot, continuous smooth movement, no scene cuts',
  },
  {
    id: 'tracking',
    label: 'Smooth Cinematic Tracking',
    desc: 'Tracking shot with shallow depth of field',
    value: 'Smooth cinematic tracking shot with shallow depth of field, 24fps',
  },
  {
    id: 'drone',
    label: '4K Drone Aerial Flyover',
    desc: 'Slow wide-angle drone sweep',
    value: 'Cinematic drone flyover shot with slow wide-angle sweep and golden light',
  },
  {
    id: 'slowmo',
    label: '120fps Extreme Slow Motion',
    desc: 'Extreme slow-motion 120fps fluid capture',
    value: 'Extreme slow-motion 120fps capture with fluid motion dynamics',
  },
  {
    id: 'handheld',
    label: 'Organic Handheld Drift',
    desc: 'Subtle organic drift with gentle shake',
    value: 'Subtle organic handheld camera motion with gentle natural shake',
  },
]

export const AUDIO_PRESETS = [
  { id: 'none', label: 'None (Natural Scene Audio)', desc: 'Clean prompt — native model audio synthesis', value: '' },
  {
    id: 'ambient',
    label: 'Synchronized Foley Soundscape',
    desc: 'Binaural ambient soundscape with synced foley',
    value: 'Rich binaural ambient soundscape with synchronized environmental foley',
  },
  {
    id: 'calm',
    label: 'Calm Acoustic Instrumental',
    desc: 'Gentle acoustic background instrumental',
    value: 'Calm gentle acoustic instrumental music in the background',
  },
  {
    id: 'orchestral',
    label: 'Dramatic Cinematic Score',
    desc: 'Cinematic orchestral score with crescendo',
    value: 'Dramatic cinematic orchestral score with emotional crescendo',
  },
  {
    id: 'electronic',
    label: 'Minimalist Synth Beat',
    desc: 'Modern electronic synthwave beat',
    value: 'High energy modern electronic synthwave beat',
  },
  {
    id: 'nodialogue',
    label: 'Pure Foley (No Speech)',
    desc: 'Pure background sound effects, no dialogue',
    value: 'No dialogue, pure background sound effects and atmosphere',
  },
]

export function tagArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  const tags = value.filter((tag): tag is string => typeof tag === 'string')
  return tags.length > 0 ? tags : undefined
}

/** Applied / missing / skipped @TAGs reported by /api/chat. */
export function responseReferenceTags(data: any) {
  return {
    appliedReferenceTags: tagArray(data?.appliedReferenceTags),
    missingReferenceTags: tagArray(data?.missingReferenceTags),
    skippedReferenceTags: tagArray(data?.skippedReferenceTags),
  }
}

export function getReferenceTag(map: Map<string, ReferenceItem> | undefined, tag: string): ReferenceItem | undefined {
  if (!map || !tag) return undefined
  const clean = tag.replace(/^@/, '')
  return (
    map.get(clean) ||
    map.get(clean.toUpperCase()) ||
    map.get(clean.toLowerCase()) ||
    map.get(clean.replace(/-/g, '_')) ||
    map.get(clean.replace(/-/g, '_').toUpperCase()) ||
    map.get(clean.replace(/_/g, '-')) ||
    map.get(clean.replace(/_/g, '-').toUpperCase()) ||
    map.get(clean.replace(/[_-]/g, '')) ||
    map.get(clean.replace(/[_-]/g, '').toUpperCase())
  )
}

export function hasReferenceTag(map: Map<string, ReferenceItem> | undefined, tag: string): boolean {
  return Boolean(getReferenceTag(map, tag))
}

export function referenceNameFromPrompt(promptText: string | undefined, variationIndex: number): string {
  const base = (promptText || '')
    .replace(/^@\S+\s*/, '')
    .replace(/[#@<>()[\]{}"'`~^!?:;,.\\/|*+=\n\r]+/g, ' ')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 48)
    .replace(/_+$/, '')
  const take = variationIndex > 0 ? `_${variationIndex + 1}` : ''
  return base ? `${base}${take}_ref.png` : 'reference_asset.png'
}

export function probeVideoDuration(videoUrl: string): Promise<number | null> {
  if (!videoUrl) return Promise.resolve(null)
  return new Promise((resolve) => {
    let settled = false
    const finish = (value: number | null) => {
      if (settled) return
      settled = true
      resolve(value)
    }
    try {
      const video = document.createElement('video')
      video.preload = 'metadata'
      video.muted = true
      video.onloadedmetadata = () => finish(Number.isFinite(video.duration) ? video.duration : null)
      video.onerror = () => finish(null)
      setTimeout(() => finish(null), 4000)
      video.src = videoUrl
    } catch {
      finish(null)
    }
  })
}

export async function captureVideoLastFrame(videoUrl: string): Promise<string | null> {
  if (!videoUrl) return null
  let activeSrc = videoUrl
  let revokeNeeded = false

  try {
    if (videoUrl.startsWith('http://') || videoUrl.startsWith('https://')) {
      const resp = await fetch(videoUrl, { mode: 'cors' }).catch(() => null)
      if (resp && resp.ok) {
        const blob = await resp.blob()
        activeSrc = URL.createObjectURL(blob)
        revokeNeeded = true
      }
    }
  } catch {
    // Fallback directly to original URL
  }

  return new Promise((resolve) => {
    let resolved = false
    const done = (val: string | null) => {
      if (!resolved) {
        resolved = true
        if (revokeNeeded && activeSrc.startsWith('blob:')) {
          URL.revokeObjectURL(activeSrc)
        }
        resolve(val)
      }
    }

    try {
      const video = document.createElement('video')
      video.crossOrigin = 'anonymous'
      video.muted = true
      video.playsInline = true
      video.preload = 'auto'
      video.src = activeSrc

      video.onloadedmetadata = () => {
        video.currentTime = Math.max(0, (video.duration || 5) - 0.08)
      }

      video.onseeked = () => {
        try {
          const canvas = document.createElement('canvas')
          canvas.width = video.videoWidth || 1280
          canvas.height = video.videoHeight || 720
          const ctx = canvas.getContext('2d')
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
            const dataUrl = canvas.toDataURL('image/png')
            done(dataUrl)
            return
          }
        } catch (e) {
          console.warn('Canvas frame capture notice:', e)
        }
        done(null)
      }

      video.onerror = () => done(null)
      setTimeout(() => done(null), 4000)
    } catch {
      done(null)
    }
  })
}

export function renderHighlightedPrompt(
  text: string,
  isDark: boolean,
  referencesByTag?: Map<string, ReferenceItem>,
  onHoverTag?: (info: HoveredTagPreview | null) => void,
  onTagClick?: (tag: string) => void
): React.ReactNode {
  if (!text) return null
  const parts = text.split(/(@[A-Za-z0-9][A-Za-z0-9_-]*)/g)
  return React.createElement(
    React.Fragment,
    null,
    ...parts.map((part, index) => {
      if (part.startsWith('@') && part.length > 1) {
        const rawTag = part.slice(1)
        const ref = getReferenceTag(referencesByTag, rawTag)
        const mediaUrl = ref?.url || (ref as any)?.dataUrl
        const label = ref?.label

        return React.createElement(
          'span',
          {
            key: index,
            onMouseEnter: (e: React.MouseEvent<HTMLSpanElement>) => {
              if (mediaUrl && onHoverTag) {
                onHoverTag({
                  tag: part,
                  url: mediaUrl,
                  label,
                  rect: e.currentTarget.getBoundingClientRect(),
                })
              }
            },
            onMouseLeave: () => {
              if (onHoverTag) onHoverTag(null)
            },
            onClick: () => {
              if (onTagClick) onTagClick(rawTag)
            },
            className: cn(
              'pointer-events-auto font-sans font-bold transition-colors inline cursor-pointer select-text',
              isDark ? 'text-yellow-400 bg-yellow-400/25 rounded-xs' : 'text-yellow-600 bg-yellow-500/20 rounded-xs'
            ),
            style: { verticalAlign: 'baseline', lineHeight: 'inherit' },
          },
          part
        )
      }
      return React.createElement('span', { key: index }, part)
    }),
    text.endsWith('\n') ? ' ' : null
  )
}
