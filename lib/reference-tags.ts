/**
 * Pure helpers for @TAG reference handling.
 *
 * Shared by the browser (auto-tagging pasted scripts), the Next.js API route
 * (binding reference images to Gemini requests) and the Convex backend
 * (validating tags on save). Keep this file free of runtime dependencies.
 */

/** Canonical stored tag: uppercase, starts with a letter, 2-64 chars of A-Z / 0-9 / _. */
export const TAG_PATTERN = /^[A-Z][A-Z0-9_]{1,63}$/

/** Max size of a single reference image (matches the existing image upload limit). */
export const MAX_REFERENCE_BYTES = 20 * 1024 * 1024

/**
 * Max total raw bytes (primary attachment + references) sent inline to Gemini.
 * Inline requests are capped at 100 MB; base64 adds ~33%, so 70 MB raw ≈ 93 MB encoded.
 */
export const MAX_INLINE_REQUEST_BYTES = 70 * 1024 * 1024

/** Max images per request: Nano Banana mixes up to 14; Omni Flash 1.1 takes up to 10; Gemini 3.8 Flash Chat takes up to 50 reference images. */
export const MAX_IMAGES_PER_REQUEST = { image: 14, video: 10, chat: 50 } as const

/** Max input videos per request for Gemini Omni: up to 3 reference/source videos. */
export const MAX_VIDEOS_PER_REQUEST = 3

export function isVideoMedia(kind?: string, url?: string): boolean {
  if (kind === 'Video' || kind === 'video') return true
  if (kind === 'Image' || kind === 'image') return false
  if (!url) return false
  const clean = url.toLowerCase()
  return (
    clean.endsWith('.mp4') ||
    clean.endsWith('.webm') ||
    clean.endsWith('.mov') ||
    clean.startsWith('data:video') ||
    clean.includes('commondatastorage.googleapis.com/gtv-videos') ||
    clean.includes('/generated/omni') ||
    clean.includes('/omni-')
  )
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

/** All distinct @TAG mentions in a script, normalized, in first-appearance order. */
export function extractTags(text: string): string[] {
  const seen = new Set<string>()
  const tags: string[] = []
  for (const match of text.matchAll(new RegExp(MENTION_SOURCE, 'g'))) {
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

export type BoundReference = { tag: string; label?: string }

/**
 * Bind reference images into a Gemini Omni prompt using the documented
 * source/reference declarations and <IMAGE_REF_N> role tags. Each applied
 * "@TAG" mention becomes "TAG <IMAGE_REF_N>"; unresolved mentions stay as-is.
 * Image numbering (@ImageN) counts images only: a primary start-frame image is
 * Image1, so references start at Image2.
 */
export function bindOmniReferencePrompt(
  prompt: string,
  references: BoundReference[],
  primary: PrimaryMediaKind,
  suffix = '',
  videoCount = primary === 'video' ? 1 : 0,
  directImageCount = primary === 'image' ? 1 : 0,
  task?: string
): string {
  if (
    references.length === 0 &&
    videoCount <= 1 &&
    directImageCount <= 1 &&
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

  const baseOffset =
    videoCount > 0 || (directImageCount > 1 && !isInterpolate)
      ? directImageCount
      : 0

  const indexByTag = new Map<string, number>()
  references.forEach((ref, index) => {
    const tokenIndex = baseOffset + index
    const registerIndex = (k?: string | null) => {
      if (!k) return
      indexByTag.set(k, tokenIndex)
      indexByTag.set(k.toUpperCase(), tokenIndex)
      indexByTag.set(k.toLowerCase(), tokenIndex)
      indexByTag.set(k.replace(/-/g, '_'), tokenIndex)
      indexByTag.set(k.replace(/_/g, '-'), tokenIndex)
      indexByTag.set(k.replace(/-/g, '_').toUpperCase(), tokenIndex)
      indexByTag.set(k.replace(/_/g, '-').toUpperCase(), tokenIndex)
    }
    registerIndex(ref.tag)
    registerIndex(normalizeTag(ref.tag))
  })

  const bound = prompt.replace(new RegExp(MENTION_SOURCE, 'g'), (whole, before: string, body: string) => {
    const norm = normalizeTag(body)
    const index =
      (norm ? indexByTag.get(norm) : undefined) ??
      indexByTag.get(body) ??
      indexByTag.get(body.toUpperCase()) ??
      indexByTag.get(body.toLowerCase()) ??
      indexByTag.get(body.replace(/-/g, '_').toUpperCase())
    return index === undefined ? whole : `${before}${body} <IMAGE_REF_${index}>`
  })

  // 1. Sources Declaration
  let sourceDecl = ''
  if (videoCount > 1) {
    const videoSources = Array.from({ length: videoCount }, (_, i) => `<VIDEO_${i}>@Video${i + 1}`).join(' ')
    sourceDecl = `[# Sources ${videoSources}] `
  } else if (primary === 'video' || videoCount === 1) {
    sourceDecl = '[# Sources <VIDEO_0>@Video1] '
  } else if (isInterpolate && directImageCount >= 2 && videoCount === 0) {
    sourceDecl = '[# Sources <FIRST_FRAME>@Image1 <LAST_FRAME>@Image2] '
  } else if (isInterpolate && directImageCount === 1 && videoCount === 0) {
    sourceDecl = '[# Sources <FIRST_FRAME>@Image1 <LAST_FRAME>@Image1] '
  } else if (directImageCount === 1 && videoCount === 0) {
    sourceDecl = '[# Sources <FIRST_FRAME>@Image1] '
  }

  // 2. References Declaration
  const refTokens: string[] = []
  let imageCounter = 1

  if (isInterpolate && directImageCount >= 2 && videoCount === 0) {
    // Image 1 is FIRST_FRAME, Image 2 is LAST_FRAME
    imageCounter = 3
    for (let i = 2; i < directImageCount; i++) {
      refTokens.push(`<IMAGE_REF_${refTokens.length}>@Image${imageCounter}`)
      imageCounter++
    }
  } else if (videoCount > 0 || directImageCount > 1) {
    // When videos are present OR multiple direct images are provided,
    // all direct images act as visual references (@Image1, @Image2, ...)
    for (let i = 0; i < directImageCount; i++) {
      refTokens.push(`<IMAGE_REF_${refTokens.length}>@Image${imageCounter}`)
      imageCounter++
    }
  } else if (directImageCount === 1 && videoCount === 0) {
    // Image 1 was FIRST_FRAME, so subsequent references start at @Image2
    imageCounter = 2
  }

  // Convex @TAG references follow directly after
  for (let i = 0; i < references.length; i++) {
    refTokens.push(`<IMAGE_REF_${refTokens.length}>@Image${imageCounter}`)
    imageCounter++
  }

  const referenceDecl = refTokens.length > 0 ? `[# References ${refTokens.join(' ')}]\n` : ''

  const legend =
    references.length > 0
      ? `Reference bindings: ${references
          .map((ref, index) => {
            const tokenIndex =
              videoCount > 0 || (directImageCount > 1 && !isInterpolate)
                ? directImageCount + index
                : index
            return `<IMAGE_REF_${tokenIndex}> = ${ref.tag}${ref.label ? ` (${ref.label})` : ''}`
          })
          .join('; ')}.\n\n`
      : ''

  const guidanceParts: string[] = []
  if (videoCount > 1) {
    guidanceParts.push(`Use Video1 through Video${videoCount} as the reference/source videos.`)
  } else if (videoCount === 1 || primary === 'video') {
    guidanceParts.push('Use Video1 as the source video.')
  }

  if (isInterpolate && directImageCount >= 2 && videoCount === 0) {
    guidanceParts.push('Use Image1 as the starting frame and Image2 as the final frame.')
  } else if (isInterpolate && directImageCount === 1 && videoCount === 0) {
    guidanceParts.push('Use this image as the first frame and the last frame.')
  } else if (directImageCount === 1 && videoCount === 0) {
    guidanceParts.push('Use Image1 as the starting frame.')
  }

  if (refTokens.length > 0) {
    if (!isInterpolate && (directImageCount > 1 || (videoCount > 0 && directImageCount > 0))) {
      guidanceParts.push(
        `Use Image1 through Image${directImageCount} as visual and character references.`
      )
    }
    if (references.length > 0) {
      guidanceParts.push(
        'Use the given image(s) as references for video generation. The images should not be used as literal initial frames. Keep each tagged subject identical to its reference.'
      )
    }
  }

  const guidance = guidanceParts.filter(Boolean).join(' ')
  const guidanceText = guidance ? `\n\n${guidance}` : ''
  return `${sourceDecl}${referenceDecl}${legend}${bound}${suffix}${guidanceText}`
}

/** Text placed before the image-model prompt so each labeled image maps to its tag. */
export function imageReferencePreamble(references: BoundReference[], hasPrimaryImage: boolean): string {
  if (references.length === 0) return ''
  const mapping = references.map((ref, index) => `@${ref.tag} = reference image ${index + 1}`).join('; ')
  const primaryNote = hasPrimaryImage ? ' The primary input image is the base to edit or compose from.' : ''
  return `Reference images are attached for tagged subjects (${mapping}). Keep each tagged subject's identity, design and details consistent with its reference image.${primaryNote}\n\n`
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

  // Conversational edits / extensions: Google Gemini Omni strictly rejects video task when previous_interaction_id is set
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

  // If text_to_video was requested but media/images are present, omni model strictly uses reference_to_video
  if (requestedTask === 'text_to_video' && (options.referenceCount > 0 || directImages > 0)) {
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

