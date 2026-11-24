/**
 * Pure helpers for @TAG reference handling.
 *
 * Shared by the browser (auto-tagging pasted scripts), the Next.js API route
 * (binding reference images to Gemini requests) and the Convex backend
 * (validating tags on save). Keep this file free of runtime dependencies.
 */

import { MAX_SOURCE_VIDEO_SECONDS } from './video-limits'

/** Canonical stored tag: uppercase, starts with a letter, 2-64 chars of A-Z / 0-9 / _. */
export const TAG_PATTERN = /^[A-Z][A-Z0-9_]{1,63}$/

/** Max size of a single reference image (matches the existing image upload limit). */
export const MAX_REFERENCE_BYTES = 20 * 1024 * 1024

/**
 * Max total raw bytes (primary attachment + references) sent inline to Gemini.
 * Inline requests are capped at 100 MB; base64 adds ~33%, so 70 MB raw ≈ 93 MB encoded.
 */
export const MAX_INLINE_REQUEST_BYTES = 70 * 1024 * 1024

/** Max images per request: Nano Banana mixes up to 14; Omni Flash 1.1 takes up to 10; Gemini 3.8 Flash Chat & Agent take up to 50 reference images. */
export const MAX_IMAGES_PER_REQUEST = { image: 14, video: 10, chat: 50, agent: 50 } as const

/** Max input videos per request for Gemini Omni: up to 3 reference/source videos. */
export const MAX_VIDEOS_PER_REQUEST = 3

export function isVideoMedia(kind?: string, url?: string): boolean {
  if (kind === 'Video' || kind === 'video') return true
  if (kind === 'Image' || kind === 'image') return false
  if (!url) return false
  const clean = url.toLowerCase()
  const pathOnly = clean.split(/[?#]/)[0]
  return (
    pathOnly.endsWith('.mp4') ||
    pathOnly.endsWith('.webm') ||
    pathOnly.endsWith('.mov') ||
    pathOnly.endsWith('.m4v') ||
    clean.startsWith('data:video') ||
    clean.includes('commondatastorage.googleapis.com/gtv-videos') ||
    clean.includes('/generated/omni') ||
    clean.includes('/omni-') ||
    clean.includes('/video/') ||
    clean.includes('generated-video') ||
    clean.includes('vid-')
  )
}

export function inferMediaMimeType(
  urlOrName?: string | null,
  explicitMime?: string | null,
  fallback: string = 'image/png'
): string {
  if (urlOrName && urlOrName.startsWith('data:')) {
    const match = urlOrName.match(/^data:([^;,]+)/i)
    if (match?.[1] && match[1].toLowerCase() !== 'application/octet-stream') {
      return match[1].toLowerCase()
    }
  }
  if (explicitMime && explicitMime.trim() && explicitMime.toLowerCase() !== 'application/octet-stream') {
    return explicitMime.trim()
  }
  if (urlOrName) {
    const pathOnly = urlOrName.toLowerCase().split(/[?#]/)[0]
    if (pathOnly.endsWith('.jpg') || pathOnly.endsWith('.jpeg')) return 'image/jpeg'
    if (pathOnly.endsWith('.png')) return 'image/png'
    if (pathOnly.endsWith('.webp')) return 'image/webp'
    if (pathOnly.endsWith('.gif')) return 'image/gif'
    if (pathOnly.endsWith('.svg')) return 'image/svg+xml'
    if (pathOnly.endsWith('.mp4') || pathOnly.endsWith('.m4v')) return 'video/mp4'
    if (pathOnly.endsWith('.webm')) return 'video/webm'
    if (pathOnly.endsWith('.mov')) return 'video/quicktime'
  }
  return fallback
}

export type ReferenceMode = keyof typeof MAX_IMAGES_PER_REQUEST
export type PrimaryMediaKind = 'image' | 'video' | null

// A mention is "@" + letter + [A-Za-z0-9_-]*, not glued to a preceding word
// character (so "user@example.com" is ignored). Group 1 = preceding char,
// group 2 = raw tag body.
export const MENTION_SOURCE = String.raw`(^|[^A-Za-z0-9._%+\-])@([A-Za-z][A-Za-z0-9_-]*)`

/** Normalize user input ("@xerath v1", "Xerath-V1") to a canonical tag, or null if invalid. */
export function normalizeTag(input: string): string | null {
  const cleaned = input
    .trim()
    .replace(/^@+/, '')
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase()
  return TAG_PATTERN.test(cleaned) ? cleaned : null
}

/** Strip any pre-existing Omni `[# Sources ...]` / `[# References ...]` declarations from a prompt. */
export function stripOmniDeclarations(text: string): string {
  if (!text) return text
  return text
    .replace(/^\s*(?:\[#\s*(?:Sources|References)\b[^\]]*\]\s*)+/gi, '')
    .replace(/\[#\s*(?:Sources|References)\s+(?:<[A-Z0-9_]+>@(?:Image|Video)\d+\s*)+\]\s*/gi, '')
}

/** All distinct @TAG mentions in a script, normalized, in first-appearance order. */
export function extractTags(text: string): string[] {
  const cleanedText = stripOmniDeclarations(text).replace(
    /<(?:IMAGE_REF_\d+|VIDEO_REF_\d+|VIDEO_\d+|PREVIOUS_VIDEO|FIRST_FRAME|LAST_FRAME)>@(?:Image|Video)\d+\b/gi,
    ' '
  )
  const seen = new Set<string>()
  const tags: string[] = []
  for (const match of cleanedText.matchAll(new RegExp(MENTION_SOURCE, 'g'))) {
    const tag = normalizeTag(match[2])
    if (tag && !seen.has(tag)) {
      seen.add(tag)
      tags.push(tag)
    }
  }
  return tags
}

/** Suggest a tag from an uploaded file name: "Xerath v1 (final).png" -> "XERATH_V1_FINAL". */
export function tagFromFilename(fileName: string): string {
  let cleaned = fileName
    .replace(/\.[A-Za-z0-9]+$/, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase()
  if (!/^[A-Z]/.test(cleaned) || cleaned.length < 2) cleaned = cleaned ? `REF_${cleaned}` : 'REF_IMAGE'
  cleaned = cleaned.slice(0, 64).replace(/_+$/, '')
  return normalizeTag(cleaned) ?? 'REF_IMAGE'
}

/** How many reference images fit alongside an optional primary image for this mode. */
export function referenceLimit(mode: ReferenceMode, primary: PrimaryMediaKind): number {
  return Math.max(0, MAX_IMAGES_PER_REQUEST[mode] - (primary === 'image' ? 1 : 0))
}

export type ReferenceCandidate = { tag: string; size: number }

export type ReferencePlan<T extends ReferenceCandidate> = {
  applied: T[]
  missing: string[]
  skipped: string[]
}

/**
 * Decide which requested tags are sent to the model. Tags without a stored
 * reference are "missing"; tags beyond the image-count limit or byte budget
 * are "skipped". Order follows the requested (script) order.
 */
export function planReferences<T extends ReferenceCandidate>(
  requestedTags: string[],
  found: T[],
  limit: number,
  byteBudget: number
): ReferencePlan<T> {
  const byTag = new Map<string, T>()
  for (const record of found) {
    const registerCandidate = (k?: string | null) => {
      if (!k) return
      byTag.set(k, record)
      byTag.set(k.toUpperCase(), record)
      byTag.set(k.toLowerCase(), record)
      byTag.set(k.replace(/-/g, '_'), record)
      byTag.set(k.replace(/_/g, '-'), record)
      byTag.set(k.replace(/-/g, '_').toUpperCase(), record)
      byTag.set(k.replace(/_/g, '-').toUpperCase(), record)
      const compact = k.replace(/[_-]/g, '')
      if (compact) {
        byTag.set(compact, record)
        byTag.set(compact.toUpperCase(), record)
        byTag.set(compact.toLowerCase(), record)
      }
    }
    registerCandidate(record.tag)
    registerCandidate(normalizeTag(record.tag))
  }

  const plan: ReferencePlan<T> = { applied: [], missing: [], skipped: [] }
  let usedBytes = 0
  for (const tag of requestedTags) {
    const norm = normalizeTag(tag)
    const record =
      (norm ? byTag.get(norm) : undefined) ??
      byTag.get(tag) ??
      byTag.get(tag.toUpperCase()) ??
      byTag.get(tag.toLowerCase()) ??
      byTag.get(tag.replace(/-/g, '_').toUpperCase()) ??
      byTag.get(tag.replace(/[_-]/g, '').toUpperCase())

    if (!record) {
      plan.missing.push(tag)
    } else if (plan.applied.length >= limit || usedBytes + record.size > byteBudget) {
      plan.skipped.push(tag)
    } else {
      plan.applied.push(record)
      usedBytes += record.size
    }
  }
  return plan
}

export type BoundReference = {
  tag: string
  label?: string
  /**
   * Set when this @TAG resolves to an image that is already being sent under another tag.
   * The binder then reuses that image's existing `<IMAGE_REF_n>` slot instead of emitting a
   * duplicate image part, so input order and numbering stay aligned.
   */
  duplicateOf?: string
}

/**
 * Bind reference images/videos into a Gemini Omni prompt using the documented
 * source/reference declarations and role tags. Each applied "@TAG" mention
 * becomes "TAG <IMAGE_REF_N>"; unresolved mentions stay as-is.
 *
 * Documented rules:
 *  - `[# Sources <VIDEO_0>@Video1]` means "the primary source video to edit or modify".
 *  - `[# References <VIDEO_REF_0>@Video1]` means "a video used as a character/object reference".
 *  - `@ImageN` numbers image parts only (Image1 is the first image, even when a video is present).
 *  - `@VideoN` numbers video parts only.
 *  - Image references start at `<IMAGE_REF_0>`; video references start at `<VIDEO_REF_0>`.
 */
export function bindOmniReferencePrompt(
  prompt: string,
  references: BoundReference[],
  primary: PrimaryMediaKind,
  suffix = '',
  videoCount = primary === 'video' ? 1 : 0,
  directImageCount = primary === 'image' ? 1 : 0,
  task?: string,
  directImageNames?: (string | undefined)[]
): string {
  if (
    references.length === 0 &&
    videoCount === 0 &&
    directImageCount === 0 &&
    primary !== 'video' &&
    primary !== 'image' &&
    !prompt.includes('<LAST_FRAME>') &&
    task !== 'interpolate'
  ) {
    return prompt + suffix
  }

  const isInterpolate =
    task === 'interpolate' ||
    prompt.includes('<LAST_FRAME>')

  // 1. Source declaration. Only edit/extend treat a video as the clip to modify; every
  // other task uses video parts as character/object references (`<VIDEO_REF_N>`), which
  // Google documents separately from `[# Sources <VIDEO_0>@Video1]`.
  const isSourceVideoTask = task === 'edit' || task === 'extend'

  // A direct image is a start frame only for image_to_video (or the legacy default of one
  // image with no task). In reference_to_video every direct image is a reference, even
  // when there is only one; otherwise it would be declared FIRST_FRAME by mistake.
  const imageIsStartFrame =
    !isInterpolate &&
    videoCount === 0 &&
    directImageCount > 0 &&
    (task === 'image_to_video' || (task === undefined && directImageCount === 1))

  let sourceDecl = ''
  if (isSourceVideoTask && videoCount > 0) {
    const videoSources = Array.from({ length: videoCount }, (_, i) => `<VIDEO_${i}>@Video${i + 1}`).join(' ')
    sourceDecl = `[# Sources ${videoSources}] `
  } else if (isInterpolate && directImageCount >= 2 && videoCount === 0) {
    sourceDecl = '[# Sources <FIRST_FRAME>@Image1 <LAST_FRAME>@Image2] '
  } else if (isInterpolate && directImageCount === 1 && videoCount === 0) {
    sourceDecl = '[# Sources <FIRST_FRAME>@Image1 <LAST_FRAME>@Image1] '
  } else if (imageIsStartFrame) {
    sourceDecl = '[# Sources <FIRST_FRAME>@Image1] '
  }

  // 2. References Declaration — one <IMAGE_REF_n> per physical image part.
  const refTokens: string[] = []
  const directImageSlots: Array<{ imageNum: number; slot: number }> = []
  let imageCounter = 1

  if (isInterpolate && directImageCount >= 2 && videoCount === 0) {
    // Image 1 is FIRST_FRAME, Image 2 is LAST_FRAME
    imageCounter = 3
    for (let i = 2; i < directImageCount; i++) {
      const slot = refTokens.length
      directImageSlots.push({ imageNum: imageCounter, slot })
      refTokens.push(`<IMAGE_REF_${slot}>@Image${imageCounter}`)
      imageCounter++
    }
  } else if (imageIsStartFrame) {
    // Image 1 is FIRST_FRAME; any additional direct images are references at Image2+.
    imageCounter = 2
    for (let i = 1; i < directImageCount; i++) {
      const slot = refTokens.length
      directImageSlots.push({ imageNum: imageCounter, slot })
      refTokens.push(`<IMAGE_REF_${slot}>@Image${imageCounter}`)
      imageCounter++
    }
  } else if (videoCount > 0 || directImageCount > 0) {
    // Videos present or reference_to_video: every direct image is a visual reference
    // (@Image1, @Image2, ...). Video numbering is independent (@Video1...).
    for (let i = 0; i < directImageCount; i++) {
      const slot = refTokens.length
      directImageSlots.push({ imageNum: imageCounter, slot })
      refTokens.push(`<IMAGE_REF_${slot}>@Image${imageCounter}`)
      imageCounter++
    }
  }

  // A reference that reuses an already-sent image (same file under a second @TAG) adopts
  // that image's existing slot instead of adding a duplicate part.
  const slotByTag = new Map<string, number>()
  const refSlots: number[] = []
  for (const ref of references) {
    const dupKey = ref.duplicateOf ? normalizeTag(ref.duplicateOf) ?? ref.duplicateOf : null
    const existing = dupKey ? slotByTag.get(dupKey) : undefined
    if (existing !== undefined) {
      refSlots.push(existing)
      continue
    }
    const slot = refTokens.length
    refSlots.push(slot)
    refTokens.push(`<IMAGE_REF_${slot}>@Image${imageCounter}`)
    imageCounter++
    for (const key of [ref.tag, normalizeTag(ref.tag)]) {
      if (key) slotByTag.set(key, slot)
    }
  }

  // Video parts are numbered independently of images (@Video1 is the first video part).
  // Reference videos use <VIDEO_REF_n>; only edit/extend sources use <VIDEO_n>.
  const videoRefTokens: string[] = []
  if (!isSourceVideoTask && videoCount > 0) {
    for (let i = 0; i < videoCount; i++) {
      videoRefTokens.push(`<VIDEO_REF_${i}>@Video${i + 1}`)
    }
  }

  const indexByTag = new Map<string, number>()
  const registerTagSlot = (k: string | null | undefined, tokenIndex: number) => {
    if (!k) return
    indexByTag.set(k, tokenIndex)
    indexByTag.set(k.toUpperCase(), tokenIndex)
    indexByTag.set(k.toLowerCase(), tokenIndex)
    indexByTag.set(k.replace(/-/g, '_'), tokenIndex)
    indexByTag.set(k.replace(/_/g, '-'), tokenIndex)
    indexByTag.set(k.replace(/-/g, '_').toUpperCase(), tokenIndex)
    indexByTag.set(k.replace(/_/g, '-').toUpperCase(), tokenIndex)
  }

  references.forEach((ref, index) => {
    const tokenIndex = refSlots[index]
    registerTagSlot(ref.tag, tokenIndex)
    registerTagSlot(normalizeTag(ref.tag), tokenIndex)
  })

  // Allow positional @Image1, @Image2, ... mentions in the prompt to bind directly to
  // attached reference images when those tag names aren't claimed by Convex @TAGs.
  for (const { imageNum, slot } of directImageSlots) {
    const posKey = `IMAGE${imageNum}`
    if (!indexByTag.has(posKey)) {
      registerTagSlot(`Image${imageNum}`, slot)
      registerTagSlot(`IMAGE_${imageNum}`, slot)
    }
  }

  const sanitizedPrompt = stripOmniDeclarations(prompt)
    .replace(/\s*\[attach:\s*[^\]]+\]/gi, '')
    .replace(/<IMAGE_REF_(\d+)>@Image(\d+)\b/gi, 'Image$2 <IMAGE_REF_$1>')

  let bound = sanitizedPrompt.replace(new RegExp(MENTION_SOURCE, 'g'), (whole, before: string, body: string) => {
    const norm = normalizeTag(body)
    const index =
      (norm ? indexByTag.get(norm) : undefined) ??
      indexByTag.get(body) ??
      indexByTag.get(body.toUpperCase()) ??
      indexByTag.get(body.toLowerCase()) ??
      indexByTag.get(body.replace(/-/g, '_').toUpperCase())
    return index === undefined ? whole : `${before}${body} <IMAGE_REF_${index}>`
  })

  // If any resolved @TAG reference was not mentioned with a leading '@' in the prompt body
  // (e.g. written as plain text "Somasharma" in the scene description), bind its first plain-text mention.
  references.forEach((ref, index) => {
    const slot = refSlots[index]
    const token = `<IMAGE_REF_${slot}>`
    if (bound.includes(token)) return
    const candidates = [ref.tag, ref.tag.replace(/[_-]+/g, ' ')].filter((c) => c && c.length >= 3)
    for (const candidate of candidates) {
      const escaped = candidate.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')
      const re = new RegExp(`\\b(${escaped})\\b`, 'i')
      if (re.test(bound)) {
        bound = bound.replace(re, `$1 ${token}`)
        break
      }
    }
  })

  if (task === 'edit' && directImageCount > 0 && references.length === 0) {
    if (directImageCount === 1 && !bound.includes('<IMAGE_REF_0>')) {
      const inlineRefPattern =
        /\b(as\s+in\s+(?:the\s+)?(?:ref(?:erence)?(?:\s+(?:video|image|photo|pic(?:ture)?))?|given\s+(?:ref(?:erence)?|image|photo))(?:\s+given)?)/gi
      if (inlineRefPattern.test(bound)) {
        bound = bound.replace(inlineRefPattern, 'as in reference image <IMAGE_REF_0>')
      } else {
        bound = `${bound.trimEnd()} (using <IMAGE_REF_0> as the reference image)`
      }
    } else if (directImageCount > 1) {
      const missingDirectTokens = directImageSlots
        .map((d) => `<IMAGE_REF_${d.slot}>`)
        .filter((tok) => !bound.includes(tok))
      if (missingDirectTokens.length > 0) {
        bound = `${bound.trimEnd()} (using ${missingDirectTokens.join(', ')} as the reference images)`
      }
    }
  }

  const allRefTokens = [...refTokens, ...videoRefTokens]
  const referenceDecl = allRefTokens.length > 0 ? `[# References ${allRefTokens.join(' ')}]\n` : ''

  const legend =
    references.length > 0
      ? `Reference bindings: ${references
          .map((ref, index) => `<IMAGE_REF_${refSlots[index]}> = ${ref.tag}${ref.label ? ` (${ref.label})` : ''}`)
          .join('; ')}.\n\n`
      : ''

  const guidanceParts: string[] = []
  if (isSourceVideoTask && videoCount > 0) {
    guidanceParts.push(
      `Use Video1${videoCount > 1 ? ` through Video${videoCount}` : ''} as the source video to ${task}.`
    )
  } else if (videoCount > 1) {
    guidanceParts.push(
      `Use the given videos (Video1 through Video${videoCount}) as references. Do not use them as a source for video editing.`
    )
  } else if (videoCount === 1) {
    guidanceParts.push(
      'Use the given video (Video1) as a reference. Do not use it as a source for video editing.'
    )
  }

  if (isInterpolate && directImageCount >= 2 && videoCount === 0) {
    guidanceParts.push('Use Image1 as the starting frame and Image2 as the final frame.')
  } else if (isInterpolate && directImageCount === 1 && videoCount === 0) {
    guidanceParts.push('Use this image as the first frame and the last frame.')
  } else if (imageIsStartFrame) {
    guidanceParts.push('Use Image1 as the starting frame.')
  }

  if (refTokens.length > 0) {
    if (!isInterpolate && imageIsStartFrame && directImageCount > 1) {
      guidanceParts.push(
        directImageCount === 2
          ? 'Use Image2 as a visual and character reference.'
          : `Use Image2 through Image${directImageCount} as visual and character references.`
      )
      guidanceParts.push(directImageMappingNote(directImageCount - 1, directImageNames?.slice(1), 2, 0))
    } else if (!isInterpolate && !imageIsStartFrame && directImageCount > 0) {
      guidanceParts.push(
        directImageCount === 1
          ? 'Use Image1 as visual reference <IMAGE_REF_0> for character appearance, face identity, clothing, and styling.'
          : `Use Image1 through Image${directImageCount} as visual and character references.`
      )
      if (directImageCount > 1) {
        guidanceParts.push(directImageMappingNote(directImageCount, directImageNames, 1, 0))
      }
    }
    if (references.length > 0) {
      guidanceParts.push(
        imageIsStartFrame || isInterpolate
          ? 'Use the given reference image(s) for video generation while keeping the declared frame source(s) intact. Keep each tagged subject identical to its reference.'
          : 'Use the given image(s) as references for video generation. The images should not be used as literal initial frames. Keep each tagged subject identical to its reference.'
      )
    }
  }

  const guidance = guidanceParts.filter(Boolean).join(' ')
  const guidanceText = guidance ? `\n\n${guidance}` : ''
  return `${sourceDecl}${referenceDecl}${legend}${bound}${suffix}${guidanceText}`
}

/**
 * Bind reference images into a Gemini Omni **extend / edit** prompt.
 *
 * Extend/edit always carries exactly one source video. Media numbering is per kind:
 *   Video1  -> the clip being extended/edited
 *   Image1.. -> user reference images (direct attachments first, then @TAG refs)
 *
 * `@ImageN` counts image parts only, so the first reference image is @Image1 even
 * when a source video is present. This matches the documented reference declaration:
 *   `[# References <IMAGE_REF_0>@Image1 <VIDEO_REF_0>@Video1]`
 * and the "extending with reference media" example, which sends `[video, image, text]`
 * and refers to the image as `<IMAGE_REF_0>`.
 *
 * `directImageCount` is how many user images are attached as raw parts BEFORE the
 * @TAG references, so numbering stays in sync with the actual `input` array order.
 */
export function bindOmniExtendReferences(
  prompt: string,
  references: BoundReference[],
  options: {
    /** True when the source clip travels as a binary part (standalone extend). */
    hasSourceVideo: boolean
    /** True when the clip comes from previous_interaction_id (no video bytes sent). */
    usesPreviousInteraction: boolean
    /** User images attached directly (auto keyframes are filtered out), before @TAG refs. */
    directImageCount?: number
    /** Attachment names for the directly attached user images, used for the role-mapping note. */
    directImageNames?: (string | undefined)[]
    /** 'extend' | 'edit' — used only for wording. */
    task?: string
    suffix?: string
    /** Measured length of the source clip, surfaced in the prompt for clarity. */
    sourceSeconds?: number | null
    /** Documented source-clip ceiling (15s for Omni 1.2 Flash, 10s for Omni 1.1 Flash). */
    maxSourceSeconds?: number
  }
): string {
  const task = options.task === 'edit' ? 'edit' : 'extend'
  const directImageCount = Math.max(0, options.directImageCount ?? 0)
  const totalRefs = references.length + directImageCount
  const maxSourceSec = options.maxSourceSeconds ?? MAX_SOURCE_VIDEO_SECONDS

  // Name the exact clip and its measured length so the model always knows which media it may
  // touch and that the documented limit was respected — including when no reference images
  // are attached (in that case the plain prompt is preserved and only this guidance is added).
  const measuredSource =
    typeof options.sourceSeconds === 'number' && Number.isFinite(options.sourceSeconds)
      ? `${options.sourceSeconds.toFixed(1)}s`
      : null
  const sourceNote = measuredSource
    ? ` (${measuredSource}, documented limit ${maxSourceSec}s)`
    : ''
  // When the length could not be probed, still state the documented ceiling for a
  // standalone clip (the chained previous-turn path is exempt from the upload limit).
  const sourceLimitReminder =
    !measuredSource && options.hasSourceVideo
      ? `The documented source-clip limit is ${maxSourceSec}s.`
      : ''
  const sourceGuidance = [
    options.usesPreviousInteraction
      ? `Use Video1 (the previous turn's video) as the source video to ${task}${sourceNote}.`
      : `Use Video1 as the source video to ${task}${sourceNote}.`,
    sourceLimitReminder,
    task === 'edit'
      ? 'Edit only that clip; everything you were not asked to change must stay identical to the source.'
      : 'Extend only that clip, continuing from its final frame; do not restage existing footage.',
  ]
    .filter(Boolean)
    .join(' ')

  // Nothing to bind: keep the plain prompt untouched and append only the source guidance.
  if (totalRefs === 0 && !options.usesPreviousInteraction) {
    return `${prompt}${options.suffix ?? ''}\n\n${sourceGuidance}`
  }

  // Image numbering is image-only: the first image part is always @Image1, even when
  // the request also carries the source video (@Video1 is numbered separately).
  const refTokens: string[] = []

  for (let i = 0; i < directImageCount; i++) {
    refTokens.push(`<IMAGE_REF_${refTokens.length}>@Image${i + 1}`)
  }

  const indexByTag = new Map<string, number>()
  const slotByTag = new Map<string, number>()
  const refSlots: number[] = []
  const registerTagSlot = (k: string | null | undefined, tokenIndex: number) => {
    if (!k) return
    indexByTag.set(k, tokenIndex)
    indexByTag.set(k.toUpperCase(), tokenIndex)
    indexByTag.set(k.toLowerCase(), tokenIndex)
    indexByTag.set(k.replace(/-/g, '_'), tokenIndex)
    indexByTag.set(k.replace(/_/g, '-'), tokenIndex)
    indexByTag.set(k.replace(/-/g, '_').toUpperCase(), tokenIndex)
    indexByTag.set(k.replace(/_/g, '-').toUpperCase(), tokenIndex)
  }

  references.forEach((ref) => {
    const dupKey = ref.duplicateOf ? normalizeTag(ref.duplicateOf) ?? ref.duplicateOf : null
    const existing = dupKey ? slotByTag.get(dupKey) : undefined
    if (existing !== undefined) {
      refSlots.push(existing)
      return
    }
    const tokenIndex = refTokens.length
    refSlots.push(tokenIndex)
    // `tokenIndex` already counts every image part emitted so far (direct images included),
    // and image parts are numbered independently of the source video.
    refTokens.push(`<IMAGE_REF_${tokenIndex}>@Image${tokenIndex + 1}`)
    for (const key of [ref.tag, normalizeTag(ref.tag)]) {
      if (key) slotByTag.set(key, tokenIndex)
    }
  })
  references.forEach((ref, index) => {
    const tokenIndex = refSlots[index]
    registerTagSlot(ref.tag, tokenIndex)
    registerTagSlot(normalizeTag(ref.tag), tokenIndex)
  })

  for (let i = 0; i < directImageCount; i++) {
    const posKey = `IMAGE${i + 1}`
    if (!indexByTag.has(posKey)) {
      registerTagSlot(`Image${i + 1}`, i)
      registerTagSlot(`IMAGE_${i + 1}`, i)
    }
  }

  const sanitizedPrompt = stripOmniDeclarations(prompt)
    .replace(/\s*\[attach:\s*[^\]]+\]/gi, '')
    .replace(/<IMAGE_REF_(\d+)>@Image(\d+)\b/gi, 'Image$2 <IMAGE_REF_$1>')

  let bound = sanitizedPrompt.replace(new RegExp(MENTION_SOURCE, 'g'), (whole, before: string, body: string) => {
    const norm = normalizeTag(body)
    const index =
      (norm ? indexByTag.get(norm) : undefined) ??
      indexByTag.get(body) ??
      indexByTag.get(body.toUpperCase()) ??
      indexByTag.get(body.toLowerCase()) ??
      indexByTag.get(body.replace(/-/g, '_').toUpperCase())
    return index === undefined ? whole : `${before}${body} <IMAGE_REF_${index}>`
  })

  references.forEach((ref, index) => {
    const slot = refSlots[index]
    const token = `<IMAGE_REF_${slot}>`
    if (bound.includes(token)) return
    const candidates = [ref.tag, ref.tag.replace(/[_-]+/g, ' ')].filter((c) => c && c.length >= 3)
    for (const candidate of candidates) {
      const escaped = candidate.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')
      const re = new RegExp(`\\b(${escaped})\\b`, 'i')
      if (re.test(bound)) {
        bound = bound.replace(re, `$1 ${token}`)
        break
      }
    }
  })

  if (task === 'edit' && directImageCount > 0 && references.length === 0) {
    if (directImageCount === 1 && !bound.includes('<IMAGE_REF_0>')) {
      const inlineRefPattern =
        /\b(as\s+in\s+(?:the\s+)?(?:ref(?:erence)?(?:\s+(?:video|image|photo|pic(?:ture)?))?|given\s+(?:ref(?:erence)?|image|photo))(?:\s+given)?)/gi
      if (inlineRefPattern.test(bound)) {
        bound = bound.replace(inlineRefPattern, 'as in reference image <IMAGE_REF_0>')
      } else {
        bound = `${bound.trimEnd()} (using <IMAGE_REF_0> as the reference image)`
      }
    } else if (directImageCount > 1) {
      const missingDirectTokens = Array.from({ length: directImageCount }, (_, i) => `<IMAGE_REF_${i}>`).filter(
        (tok) => !bound.includes(tok)
      )
      if (missingDirectTokens.length > 0) {
        bound = `${bound.trimEnd()} (using ${missingDirectTokens.join(', ')} as the reference images)`
      }
    }
  }

  // 1. Source declaration — the video is the thing being extended/edited.
  const sourceDecl = options.hasSourceVideo
    ? '[# Sources <VIDEO_0>@Video1] '
    : options.usesPreviousInteraction
      ? '[# Sources <PREVIOUS_VIDEO>@Video1] '
      : ''

  // 2. References declaration — only the user images, never the source clip.
  const referenceDecl = refTokens.length > 0 ? `[# References ${refTokens.join(' ')}]\n` : ''

  // 3. Legend maps every reference token back to its @TAG.
  const legend =
    references.length > 0
      ? `Reference bindings: ${references
          .map((ref, index) => `<IMAGE_REF_${refSlots[index]}> = ${ref.tag}${ref.label ? ` (${ref.label})` : ''}`)
          .join('; ')}.\n\n`
      : ''

  // 4. Guiding instructions, starting with the exact source-clip constraint.
  const guidanceParts: string[] = [sourceGuidance]
  if (refTokens.length > 0) {
    if (task === 'edit') {
      const refList = refTokens.map((t) => t.replace('@', ' (') + ')').join(', ')
      guidanceParts.push(
        `Use the given image(s) ${refList} as the exact visual reference for the subject, person, face identity, clothing, object, or style modification requested in the edit — they are reference images, not the source video, and must never replace Video1 as a literal initial frame.`
      )
      guidanceParts.push(
        'Apply only the requested modification from the reference image(s) onto Video1. Keep everything else the same.'
      )
    } else {
      guidanceParts.push(
        'Use the given image(s) as references for newly added subjects only — they are not the source video and must never be used as literal initial frames.'
      )
      guidanceParts.push(
        'The referenced subject appears only in the extended/edited portion. Keep everything else the same.'
      )
    }
    if (directImageCount > 0) {
      if (directImageCount === 1 && references.length === 0) {
        guidanceParts.push(
          'Use Image1 (<IMAGE_REF_0>) as the exact visual reference for the person, face, object, clothing, or style described in the prompt.'
        )
      } else if (directImageCount > 1) {
        const directRefList = Array.from(
          { length: directImageCount },
          (_, i) => `Image${i + 1} (<IMAGE_REF_${i}>)`
        ).join(', ')
        guidanceParts.push(
          `Use ${directRefList} as the exact visual references for each person, face, object, clothing, or environment described in the prompt.`
        )
      }
      guidanceParts.push(directImageMappingNote(directImageCount, options.directImageNames))
    }
  }
  const guidance = guidanceParts.filter(Boolean).join(' ')

  return `${sourceDecl}${referenceDecl}${legend}${bound}${options.suffix ?? ''}\n\n${guidance}`
}

/** Text placed before the image-model prompt so each labeled image maps to its tag. */
export function imageReferencePreamble(references: BoundReference[], hasPrimaryImage: boolean): string {
  if (references.length === 0) return ''
  const mapping = references.map((ref, index) => `@${ref.tag} = reference image ${index + 1}`).join('; ')
  const primaryNote = hasPrimaryImage ? ' The primary input image is the base to edit or compose from.' : ''
  return `Reference images are attached for tagged subjects (${mapping}). Keep each tagged subject's identity, design and details consistent with its reference image (for a scene/location reference, place the scene in that exact environment).${primaryNote}\n\n`
}

/** Attachment names that carry no useful role information for the model. */
const GENERIC_IMAGE_NAME = /^(reference(_asset)?|ref|asset|image|img|photo|photo_ref|attachment|upload|frame|input|screenshot|key(_)?frame|first_?frame|last_?frame|fallback_?frame)([-_ ]?\d+)?$/i

/** Human-readable role hint for an attached image ("man.png" -> "man"), or null for generic names. */
function descriptiveImageName(name?: string): string | null {
  if (!name) return null
  const base = name.replace(/\.[A-Za-z0-9]+$/, '').trim()
  if (!base) return null
  if (GENERIC_IMAGE_NAME.test(base)) return null
  const cleaned = base.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()
  return cleaned || null
}

/**
 * Role-mapping note for multiple attached images. Without it the model sees N raw images
 * and guesses which one is the character and which one is the environment — which is how
 * "a man in the bedroom" prompts end up with a completely different bedroom. The note
 * tells the model to match every subject/location named in the prompt to the image that
 * actually shows it and reproduce BOTH faithfully (person identity AND environment).
 */
export function directImageMappingNote(
  directImageCount: number,
  names?: (string | undefined)[],
  startImageNumber = 1,
  startRefSlot = 0
): string {
  const labeled: string[] = []
  for (let i = 0; i < directImageCount; i++) {
    const clean = descriptiveImageName(names?.[i])
    if (clean) labeled.push(`Image${startImageNumber + i} = "${clean}" (<IMAGE_REF_${startRefSlot + i}>)`)
  }
  const refBindings = Array.from(
    { length: directImageCount },
    (_, i) => `<IMAGE_REF_${startRefSlot + i}> = Image${startImageNumber + i}`
  ).join(', ')
  const legend = labeled.length > 0 ? ` (${labeled.join('; ')})` : directImageCount > 0 ? ` (${refBindings})` : ''
  return `Match every person, object and location named in the prompt to the attached image that actually shows it${legend}: reproduce each named person's face, hair, body and clothing exactly as their matching reference shows, and stage the scene in the exact room, building or environment that its matching reference shows. Never invent or substitute a different person, place or environment for a subject that has a matching attached image.`
}

/** Label placed before each reference image part in an image-model request. */
export function imageReferenceLabel(reference: BoundReference, index: number): string {
  return `Reference image ${index + 1} for @${reference.tag}${reference.label ? ` (${reference.label})` : ''}:`
}

/**
 * Omni video_config.task resolution:
 *  - When multiple images or combined media (e.g. 3 videos + 2 images) are attached,
 *    we explicitly pass 'reference_to_video' so Gemini Omni treats them as references
 *    instead of inferring single-image 'image_to_video'.
 *  - Single image start-frame -> image_to_video
 *  - Single or multiple videos without images -> reference_to_video (or extend/edit)
 *  - Text prompt only -> text_to_video
 */
export function resolveOmniTask(
  requestedTask: string | undefined,
  options: {
    referenceCount: number
    directImageCount?: number
    videoCount?: number
    primary: PrimaryMediaKind
    hasPreviousInteraction: boolean
  }
): string | undefined {
  const directImages = options.directImageCount ?? (options.primary === 'image' ? 1 : 0)
  const videoCount = options.videoCount ?? (options.primary === 'video' ? 1 : 0)

  // Conversational edits / extensions: explicit task modes force a standalone generation
  // workflow (Google's Omni 1.1 cookbook), so omit the task whenever previous_interaction_id
  // is used and let the source/reference prompt drive edit/extend inference.
  if (options.hasPreviousInteraction) {
    return undefined
  }

  if (requestedTask === 'extend' || requestedTask === 'edit') {
    return requestedTask
  }

  if (requestedTask === 'interpolate') {
    return 'image_to_video'
  }

  // If no media at all, strictly text_to_video (Vertex AI rejects image_to_video if no image is attached)
  if (options.referenceCount === 0 && directImages === 0 && videoCount === 0) {
    return 'text_to_video'
  }

  // If text_to_video was requested but media/images/videos are present, omni model strictly uses reference_to_video
  if (requestedTask === 'text_to_video' && (options.referenceCount > 0 || directImages > 0 || videoCount > 0)) {
    return 'reference_to_video'
  }

  // Single image start-frame animation only when explicitly asked for image_to_video
  if (
    directImages === 1 &&
    options.referenceCount === 0 &&
    videoCount === 0 &&
    requestedTask === 'image_to_video'
  ) {
    return 'image_to_video'
  }

  // When multiple images, combined videos + images, reference tags, or default when images are attached:
  // Must explicitly pass 'reference_to_video'!
  return 'reference_to_video'
}

/**
 * Strips audio/voice-preservation meta-clauses (e.g. "no audio changes", "no voice change",
 * "keep same voice") from a visual edit prompt so Vertex AI's speech-edit safety classifier
 * does not false-trigger on the words "voice" or "audio" while the original audio stream is
 * preserved losslessly via ffmpeg remuxing.
 */
export function sanitizeVisualEditPrompt(prompt: string): string {
  if (!prompt) return prompt
  const cleaned = prompt
    .replace(/\bstrict\s+rules?\s*:?\s*/gi, '')
    .replace(/\b(?:no|without|zero)\s+(?:audio|voice|sound|speech)\s+ch(?:an|na)g(?:e|es|ed|ing)?\b/gi, '')
    .replace(/\bkeep\s+(?:the\s+)?same\s+(?:voice|audio|sound|speech)(?:\s+not\s+ch(?:an|na)g(?:e|es|ed|ing)?)?\b/gi, '')
    .replace(/\bsame\s+(?:voice|audio|sound)\s+not\s+ch(?:an|na)g(?:e|es|ed|ing)?\b/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return cleaned || prompt
}


