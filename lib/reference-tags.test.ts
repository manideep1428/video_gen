import { describe, expect, test } from 'bun:test'
import {
  MAX_IMAGES_PER_REQUEST,
  bindOmniReferencePrompt,
  extractTags,
  imageReferenceLabel,
  imageReferencePreamble,
  normalizeTag,
  planReferences,
  referenceLimit,
  resolveOmniTask,
  tagFromFilename,
} from './reference-tags'

describe('normalizeTag', () => {
  test('uppercases and strips a leading @', () => {
    expect(normalizeTag('@xerath_v1')).toBe('XERATH_V1')
  })

  test('converts spaces, hyphens and dots to single underscores', () => {
    expect(normalizeTag(' Xerath - v1.final ')).toBe('XERATH_V1_FINAL')
  })

  test('rejects values that cannot become a valid tag', () => {
    expect(normalizeTag('')).toBeNull()
    expect(normalizeTag('@')).toBeNull()
    expect(normalizeTag('9LIVES')).toBeNull()
    expect(normalizeTag('A')).toBeNull()
    expect(normalizeTag('A'.repeat(65))).toBeNull()
  })
})

describe('extractTags', () => {
  test('finds tags in a pasted Seedance script in first-appearance order', () => {
    const script = [
      'ACTIVE REFERENCES',
      "@XERATH_V1: 12-foot emperor. @OFFICER_V1's torso and gaze are locked on @XERATH_V1.",
      '@ENV_THRONE_ROOM_V1: throne chamber. 100% matches the reference.',
    ].join('\n')
    expect(extractTags(script)).toEqual(['XERATH_V1', 'OFFICER_V1', 'ENV_THRONE_ROOM_V1'])
  })

  test('handles markdown, backticks and punctuation around tags', () => {
    expect(extractTags('| `@VEH_DROPSHIP_V1` | **@ENV_CITY_NORMAL_V1**, (@hero2).')).toEqual([
      'VEH_DROPSHIP_V1',
      'ENV_CITY_NORMAL_V1',
      'HERO2',
    ])
  })

  test('ignores e-mail addresses and single-character handles', () => {
    expect(extractTags('mail saima@example.com or @x about it')).toEqual([])
  })

  test('is case-insensitive and de-duplicates', () => {
    expect(extractTags('@Hero1 meets @HERO1 and @hero1')).toEqual(['HERO1'])
  })

  test('returns nothing for scripts without tags, including Telugu dialogue', () => {
    expect(extractTags('Narrator: **"2098వ సంవత్సరం."**')).toEqual([])
  })
})

describe('tagFromFilename', () => {
  test('derives a tag from a descriptive file name', () => {
    expect(tagFromFilename('Xerath v1 (final).png')).toBe('XERATH_V1_FINAL')
    expect(tagFromFilename('@ENV_EARTH_ORBIT_V1.jpg')).toBe('ENV_EARTH_ORBIT_V1')
  })

  test('prefixes names that do not start with a letter or are too short', () => {
    expect(tagFromFilename('2d_ref.png')).toBe('REF_2D_REF')
    expect(tagFromFilename('a.png')).toBe('REF_A')
    expect(tagFromFilename('.png')).toBe('REF_IMAGE')
  })

  test('truncates very long names to a valid 64-character tag', () => {
    const tag = tagFromFilename(`${'long_name_'.repeat(12)}.png`)
    expect(tag.length).toBeLessThanOrEqual(64)
    expect(normalizeTag(tag)).toBe(tag)
    expect(tag.startsWith('LONG_NAME_')).toBe(true)
  })
})

describe('referenceLimit', () => {
  test('reserves one image slot for a primary image', () => {
    expect(referenceLimit('image', null)).toBe(MAX_IMAGES_PER_REQUEST.image)
    expect(referenceLimit('video', null)).toBe(10)
    expect(referenceLimit('video', 'image')).toBe(9)
    expect(referenceLimit('video', 'video')).toBe(10)
    expect(referenceLimit('chat', null)).toBe(50)
    expect(referenceLimit('chat', 'image')).toBe(49)
  })
})

describe('planReferences', () => {
  const found = [
    { tag: 'A1', size: 10 },
    { tag: 'B2', size: 10 },
    { tag: 'C3', size: 10 },
  ]

  test('marks unknown tags as missing and keeps script order', () => {
    const plan = planReferences(['C3', 'ZZ', 'A1'], found, 10, 1000)
    expect(plan.applied.map((r) => r.tag)).toEqual(['C3', 'A1'])
    expect(plan.missing).toEqual(['ZZ'])
    expect(plan.skipped).toEqual([])
  })

  test('skips references beyond the image limit', () => {
    const plan = planReferences(['A1', 'B2', 'C3'], found, 2, 1000)
    expect(plan.applied.map((r) => r.tag)).toEqual(['A1', 'B2'])
    expect(plan.skipped).toEqual(['C3'])
  })

  test('skips references that exceed the byte budget', () => {
    const plan = planReferences(['A1', 'B2', 'C3'], found, 10, 25)
    expect(plan.applied.map((r) => r.tag)).toEqual(['A1', 'B2'])
    expect(plan.skipped).toEqual(['C3'])
  })
})

describe('bindOmniReferencePrompt', () => {
  const refs = [{ tag: 'XERATH_V1', label: 'Emperor' }, { tag: 'OFFICER_V1' }]

  test('returns the prompt unchanged when no references are applied', () => {
    expect(bindOmniReferencePrompt('@XERATH_V1 walks.', [], null, '. Camera: x')).toBe('@XERATH_V1 walks.. Camera: x')
  })

  test('declares references and binds every applied mention', () => {
    const out = bindOmniReferencePrompt("@XERATH_V1 faces @OFFICER_V1. @OFFICER_V1's fist stays up. @UNKNOWN_V1 waits.", refs, null)
    expect(out.startsWith('[# References <IMAGE_REF_0>@Image1 <IMAGE_REF_1>@Image2]')).toBe(true)
    expect(out).toContain('Reference bindings: <IMAGE_REF_0> = XERATH_V1 (Emperor); <IMAGE_REF_1> = OFFICER_V1.')
    expect(out).toContain("XERATH_V1 <IMAGE_REF_0> faces OFFICER_V1 <IMAGE_REF_1>. OFFICER_V1 <IMAGE_REF_1>'s fist stays up.")
    expect(out).toContain('identical to its reference')
  })

  test('numbers references after a primary start-frame image', () => {
    const out = bindOmniReferencePrompt('@XERATH_V1 rises.', refs, 'image', '. Camera: slow push')
    expect(out.startsWith('[# Sources <FIRST_FRAME>@Image1] [# References <IMAGE_REF_0>@Image2 <IMAGE_REF_1>@Image3]')).toBe(true)
    expect(out).toContain('XERATH_V1 <IMAGE_REF_0> rises.. Camera: slow push')
    expect(out).toContain('Use Image1 as the starting frame.')
  })

  test('declares a primary video as the source video', () => {
    const out = bindOmniReferencePrompt('@XERATH_V1 enters.', refs, 'video')
    expect(out.startsWith('[# Sources <VIDEO_0>@Video1] [# References <IMAGE_REF_0>@Image1 <IMAGE_REF_1>@Image2]')).toBe(true)
    expect(out).toContain('Use Video1 as the source video.')
  })

  test('declares up to 3 reference videos as source videos', () => {
    const out = bindOmniReferencePrompt('@XERATH_V1 merges scenes.', refs, 'video', '', 3)
    expect(out.startsWith('[# Sources <VIDEO_0>@Video1 <VIDEO_1>@Video2 <VIDEO_2>@Video3] [# References <IMAGE_REF_0>@Image1 <IMAGE_REF_1>@Image2]')).toBe(true)
    expect(out).toContain('Use Video1 through Video3 as the reference/source videos.')
  })

  test('declares 3 videos + 2 direct images without convex tags correctly', () => {
    const out = bindOmniReferencePrompt('Merge these cinematic scenes.', [], 'video', '', 3, 2)
    expect(out.startsWith('[# Sources <VIDEO_0>@Video1 <VIDEO_1>@Video2 <VIDEO_2>@Video3] [# References <IMAGE_REF_0>@Image1 <IMAGE_REF_1>@Image2]')).toBe(true)
    expect(out).toContain('Use Video1 through Video3 as the reference/source videos.')
    expect(out).toContain('Use Image1 through Image2 as visual and character references.')
  })

  test('declares 2 direct images without videos as reference images in reference_to_video', () => {
    const out = bindOmniReferencePrompt('Morph the first into the second style.', [], 'image', '', 0, 2)
    expect(out.startsWith('[# References <IMAGE_REF_0>@Image1 <IMAGE_REF_1>@Image2]')).toBe(true)
    expect(out).toContain('Use Image1 through Image2 as visual and character references.')
  })

  test('correctly offsets token indices in prompt when direct images and tagged references are combined', () => {
    const out = bindOmniReferencePrompt('@XERATH_V1 faces @OFFICER_V1.', refs, 'image', '', 0, 2)
    expect(out.startsWith('[# References <IMAGE_REF_0>@Image1 <IMAGE_REF_1>@Image2 <IMAGE_REF_2>@Image3 <IMAGE_REF_3>@Image4]')).toBe(true)
    expect(out).toContain('Reference bindings: <IMAGE_REF_2> = XERATH_V1 (Emperor); <IMAGE_REF_3> = OFFICER_V1.')
    expect(out).toContain('XERATH_V1 <IMAGE_REF_2> faces OFFICER_V1 <IMAGE_REF_3>.')
  })

  test('declares first and last frame interpolation when task is interpolate or <LAST_FRAME> tag is used', () => {
    const out = bindOmniReferencePrompt('A smooth cinematic transition.', [], 'image', '', 0, 2, 'interpolate')
    expect(out.startsWith('[# Sources <FIRST_FRAME>@Image1 <LAST_FRAME>@Image2] ')).toBe(true)
    expect(out).toContain('Use Image1 as the starting frame and Image2 as the final frame.')
  })

  test('declares looping transition when single image has <LAST_FRAME>', () => {
    const out = bindOmniReferencePrompt('<FIRST_FRAME> <LAST_FRAME> A looping waterfall.', [], 'image', '', 0, 1)
    expect(out.startsWith('[# Sources <FIRST_FRAME>@Image1 <LAST_FRAME>@Image1] ')).toBe(true)
    expect(out).toContain('Use this image as the first frame and the last frame.')
  })
})

describe('image model reference text', () => {
  test('builds a preamble and per-image labels', () => {
    const refs = [{ tag: 'XERATH_V1', label: 'Emperor' }, { tag: 'OFFICER_V1' }]
    expect(imageReferencePreamble([], false)).toBe('')
    expect(imageReferencePreamble(refs, true)).toContain('@XERATH_V1 = reference image 1; @OFFICER_V1 = reference image 2')
    expect(imageReferencePreamble(refs, true)).toContain('primary input image')
    expect(imageReferenceLabel(refs[0], 0)).toBe('Reference image 1 for @XERATH_V1 (Emperor):')
    expect(imageReferenceLabel(refs[1], 1)).toBe('Reference image 2 for @OFFICER_V1:')
  })
})

describe('resolveOmniTask', () => {
  test('keeps the requested task when no references are attached', () => {
    expect(resolveOmniTask('image_to_video', { referenceCount: 0, primary: 'image', hasPreviousInteraction: false })).toBe(
      'image_to_video'
    )
  })

  test('uses reference_to_video for a fresh reference-only generation', () => {
    expect(resolveOmniTask('text_to_video', { referenceCount: 2, primary: null, hasPreviousInteraction: false })).toBe(
      'reference_to_video'
    )
  })

  test('uses reference_to_video when references are attached, but omits on multi-turn chain', () => {
    expect(resolveOmniTask('image_to_video', { referenceCount: 2, primary: 'image', hasPreviousInteraction: false })).toBe(
      'reference_to_video'
    )
    expect(resolveOmniTask('text_to_video', { referenceCount: 1, primary: null, hasPreviousInteraction: true })).toBeUndefined()
    expect(resolveOmniTask('edit', { referenceCount: 0, primary: null, hasPreviousInteraction: true })).toBeUndefined()
    expect(resolveOmniTask('extend', { referenceCount: 0, primary: null, hasPreviousInteraction: true })).toBeUndefined()
  })

  test('uses reference_to_video when 3 videos and 2 direct images are attached', () => {
    expect(resolveOmniTask('image_to_video', { referenceCount: 0, directImageCount: 2, videoCount: 3, primary: 'video', hasPreviousInteraction: false })).toBe(
      'reference_to_video'
    )
  })

  test('uses reference_to_video when 2 direct images are attached', () => {
    expect(resolveOmniTask('image_to_video', { referenceCount: 0, directImageCount: 2, videoCount: 0, primary: 'image', hasPreviousInteraction: false })).toBe(
      'reference_to_video'
    )
  })

  test('strictly falls back to text_to_video when zero media is attached even if image_to_video was requested', () => {
    expect(resolveOmniTask('image_to_video', { referenceCount: 0, directImageCount: 0, videoCount: 0, primary: null, hasPreviousInteraction: false })).toBe(
      'text_to_video'
    )
  })

  test('uses reference_to_video when references are attached with zero direct images', () => {
    expect(resolveOmniTask('image_to_video', { referenceCount: 1, directImageCount: 0, videoCount: 0, primary: null, hasPreviousInteraction: false })).toBe(
      'reference_to_video'
    )
  })

  test('removes tag from prompt and cleanly preserves other prompt text', () => {
    const removeTag = (prompt: string, tag: string) => {
      const regex = new RegExp(`@${tag}\\b`, 'gi')
      return prompt
        .replace(regex, '')
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/^[,\s]+/, '')
        .trim()
    }

    expect(removeTag('Scene with @WARRIOR standing near @EARTH_DAYLIGHT', 'WARRIOR')).toBe(
      'Scene with standing near @EARTH_DAYLIGHT'
    )
    expect(removeTag('@WARRIOR in space', 'WARRIOR')).toBe('in space')
    expect(removeTag('Looking at @WARRIOR', 'WARRIOR')).toBe('Looking at')
    expect(removeTag('@WARRIOR', 'WARRIOR')).toBe('')
  })
})

describe('hyphenated and case-insensitive tags (e.g. bg-6)', () => {
  test('extracts @bg-6 and treats small and capital letters identically', () => {
    expect(extractTags('Shot of @bg-6 in sunset')).toEqual(['BG_6'])
    expect(extractTags('Shot of @BG-6 in sunset')).toEqual(['BG_6'])
    expect(extractTags('Shot of @Bg-6 in sunset')).toEqual(['BG_6'])
    expect(extractTags('Shot of @bg_6 in sunset')).toEqual(['BG_6'])
    expect(extractTags('@bg-6 meets @BG-6 and @Bg-6 and @bg_6')).toEqual(['BG_6'])
  })

  test('extracts multiple hyphenated and mixed-case tags', () => {
    expect(extractTags('Cut from @bg-6 to @bg-7 with @leo_v1')).toEqual(['BG_6', 'BG_7', 'LEO_V1'])
  })

  test('binds @bg-6 and @BG-6 identically in Omni prompts', () => {
    const refs = [{ tag: 'BG_6', label: 'Background 6' }]
    const outLower = bindOmniReferencePrompt('@bg-6 camera pan left', refs, 'video')
    expect(outLower).toContain('bg-6 <IMAGE_REF_0> camera pan left')
    expect(outLower).toContain('<IMAGE_REF_0> = BG_6 (Background 6)')

    const outUpper = bindOmniReferencePrompt('@BG-6 camera pan left', refs, 'video')
    expect(outUpper).toContain('BG-6 <IMAGE_REF_0> camera pan left')

    const outHyphenStored = bindOmniReferencePrompt('@bg-6 camera pan left', [{ tag: 'bg-6' }], 'video')
    expect(outHyphenStored).toContain('bg-6 <IMAGE_REF_0> camera pan left')
  })

  test('plans references case-insensitively with hyphens or underscores', () => {
    const candidate = { tag: 'bg-6', size: 1000 }
    const plan = planReferences(['BG_6'], [candidate], 5, 10_000_000)
    expect(plan.applied.length).toBe(1)
    expect(plan.applied[0].tag).toBe('bg-6')
    expect(plan.missing).toEqual([])

    const candidateUpper = { tag: 'BG_6', size: 1000 }
    const planLower = planReferences(['bg-6'], [candidateUpper], 5, 10_000_000)
    expect(planLower.applied.length).toBe(1)
    expect(planLower.missing).toEqual([])

    // Candidate stored without delimiter (e.g. BG6) matches requested @bg-6 and @BG_6
    const candidateCompact = { tag: 'BG6', size: 1000 }
    const planFromHyphen = planReferences(['bg-6'], [candidateCompact], 5, 10_000_000)
    expect(planFromHyphen.applied.length).toBe(1)
    expect(planFromHyphen.applied[0].tag).toBe('BG6')
    expect(planFromHyphen.missing).toEqual([])

    const planFromUnderscore = planReferences(['BG_6'], [candidateCompact], 5, 10_000_000)
    expect(planFromUnderscore.applied.length).toBe(1)
    expect(planFromUnderscore.applied[0].tag).toBe('BG6')
    expect(planFromUnderscore.missing).toEqual([])
  })
})
