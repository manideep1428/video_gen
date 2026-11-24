import { describe, expect, test } from 'bun:test'
import {
  MAX_IMAGES_PER_REQUEST,
  bindOmniExtendReferences,
  bindOmniReferencePrompt,
  extractTags,
  imageReferenceLabel,
  imageReferencePreamble,
  inferMediaMimeType,
  isVideoMedia,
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

  test('declares a primary video as a reference video, not an edit source', () => {
    const out = bindOmniReferencePrompt('@XERATH_V1 enters.', refs, 'video')
    expect(out.startsWith('[# References <IMAGE_REF_0>@Image1 <IMAGE_REF_1>@Image2 <VIDEO_REF_0>@Video1]')).toBe(true)
    expect(out).toContain('Use the given video (Video1) as a reference.')
    expect(out).not.toContain('Use Video1 as the source video.')
  })

  test('declares up to 3 reference videos with VIDEO_REF tags', () => {
    const out = bindOmniReferencePrompt('@XERATH_V1 merges scenes.', refs, 'video', '', 3)
    expect(out.startsWith('[# References <IMAGE_REF_0>@Image1 <IMAGE_REF_1>@Image2 <VIDEO_REF_0>@Video1 <VIDEO_REF_1>@Video2 <VIDEO_REF_2>@Video3]')).toBe(true)
    expect(out).toContain('Use the given videos (Video1 through Video3) as references.')
    expect(out).toContain('Do not use them as a source for video editing.')
  })

  test('declares 3 videos + 2 direct images without convex tags correctly', () => {
    const out = bindOmniReferencePrompt('Merge these cinematic scenes.', [], 'video', '', 3, 2)
    expect(out.startsWith('[# References <IMAGE_REF_0>@Image1 <IMAGE_REF_1>@Image2 <VIDEO_REF_0>@Video1 <VIDEO_REF_1>@Video2 <VIDEO_REF_2>@Video3]')).toBe(true)
    expect(out).toContain('Use the given videos (Video1 through Video3) as references.')
    expect(out).toContain('Use Image1 through Image2 as visual and character references.')
  })

  test('keeps the Sources declaration for an explicit edit task', () => {
    const out = bindOmniReferencePrompt('Make the sky blue.', [], 'video', '', 1, 0, 'edit')
    expect(out.startsWith('[# Sources <VIDEO_0>@Video1]')).toBe(true)
    expect(out).toContain('Use Video1 as the source video to edit.')
  })

  test('declares 2 direct images without videos as reference images in reference_to_video', () => {
    const out = bindOmniReferencePrompt('Morph the first into the second style.', [], 'image', '', 0, 2)
    expect(out.startsWith('[# References <IMAGE_REF_0>@Image1 <IMAGE_REF_1>@Image2]')).toBe(true)
    expect(out).toContain('Use Image1 through Image2 as visual and character references.')
  })

  test('declares a single direct image as a reference (not a start frame) in reference_to_video', () => {
    const out = bindOmniReferencePrompt('Use this character look.', [], 'image', '', 0, 1, 'reference_to_video')
    expect(out.startsWith('[# References <IMAGE_REF_0>@Image1]')).toBe(true)
    expect(out).not.toContain('<FIRST_FRAME>')
    expect(out).toContain('Use Image1 as visual reference <IMAGE_REF_0>')
  })

  test('keeps FIRST_FRAME for an explicit image_to_video start image', () => {
    const out = bindOmniReferencePrompt('Animate this still.', [], 'image', '', 0, 1, 'image_to_video')
    expect(out.startsWith('[# Sources <FIRST_FRAME>@Image1]')).toBe(true)
    expect(out).toContain('Use Image1 as the starting frame.')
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

  test('reuses one <IMAGE_REF> slot when two tags resolve to the same image', () => {
    const out = bindOmniReferencePrompt(
      '@XERATH_V1 meets @XERATH_V2.',
      [
        { tag: 'XERATH_V1', label: 'Emperor' },
        { tag: 'XERATH_V2', duplicateOf: 'XERATH_V1' },
      ],
      'video',
      '',
      0,
      0
    )
    // Only one image part is declared…
    expect(out).toContain('[# References <IMAGE_REF_0>@Image1]')
    expect(out).not.toContain('<IMAGE_REF_1>')
    // …and both tags point at it.
    expect(out).toContain('XERATH_V1 <IMAGE_REF_0>')
    expect(out).toContain('XERATH_V2 <IMAGE_REF_0>')
    expect(out).toContain('<IMAGE_REF_0> = XERATH_V2')
  })

  test('keeps interpolation frame slots separate from reference tokens when a 3rd image is present', () => {
    const out = bindOmniReferencePrompt(
      '@XERATH_V1 appears between the frames.',
      [{ tag: 'XERATH_V1', label: 'Emperor' }],
      'image',
      '',
      0,
      3, // first + last frame + one extra direct image
      'interpolate'
    )
    expect(out.startsWith('[# Sources <FIRST_FRAME>@Image1 <LAST_FRAME>@Image2] ')).toBe(true)
    // The extra direct image takes <IMAGE_REF_0>@Image3; the tagged ref follows at <IMAGE_REF_1>@Image4.
    expect(out).toContain('[# References <IMAGE_REF_0>@Image3 <IMAGE_REF_1>@Image4]')
    expect(out).toContain('XERATH_V1 <IMAGE_REF_1>')
  })
})

describe('bindOmniExtendReferences', () => {
  const refs = [{ tag: 'XERATH_V1', label: 'Emperor' }, { tag: 'OFFICER_V1' }]

  test('keeps a plain extend prompt and appends the source-clip directive', () => {
    const out = bindOmniExtendReferences('Extend this video.', [], {
      hasSourceVideo: true,
      usesPreviousInteraction: false,
    })
    expect(out.startsWith('Extend this video.')).toBe(true)
    expect(out).toContain('Use Video1 as the source video to extend.')
    expect(out).toContain('Extend only that clip, continuing from its final frame')
  })

  test('still reports the measured clip length when there are no reference images', () => {
    const out = bindOmniExtendReferences('Add drifting embers.', [], {
      hasSourceVideo: true,
      usesPreviousInteraction: false,
      task: 'edit',
      sourceSeconds: 8.24,
    })
    expect(out).toContain('Use Video1 as the source video to edit (8.2s, documented limit 10s).')
    expect(out).toContain('Edit only that clip;')
  })

  test('binds a single reference at @Image1 even when the source video is present', () => {
    const out = bindOmniExtendReferences('@XERATH_V1 walks into frame.', [refs[0]], {
      hasSourceVideo: true,
      usesPreviousInteraction: false,
      task: 'extend',
    })
    expect(out.startsWith('[# Sources <VIDEO_0>@Video1] [# References <IMAGE_REF_0>@Image1]\n')).toBe(true)
    expect(out).toContain('Reference bindings: <IMAGE_REF_0> = XERATH_V1 (Emperor).')
    expect(out).toContain('XERATH_V1 <IMAGE_REF_0> walks into frame.')
    expect(out).toContain('Use Video1 as the source video to extend.')
    expect(out).toContain('Keep everything else the same.')
  })

  test('numbers multiple references consecutively from @Image1', () => {
    const out = bindOmniExtendReferences('@XERATH_V1 meets @OFFICER_V1.', refs, {
      hasSourceVideo: true,
      usesPreviousInteraction: false,
    })
    expect(out).toContain('[# References <IMAGE_REF_0>@Image1 <IMAGE_REF_1>@Image2]')
    expect(out).toContain('XERATH_V1 <IMAGE_REF_0> meets OFFICER_V1 <IMAGE_REF_1>.')
    expect(out).toContain('<IMAGE_REF_0> = XERATH_V1 (Emperor); <IMAGE_REF_1> = OFFICER_V1')
  })

  test('offsets tagged references past any directly attached user images', () => {
    const out = bindOmniExtendReferences('@XERATH_V1 enters.', [refs[0]], {
      hasSourceVideo: true,
      usesPreviousInteraction: false,
      directImageCount: 1,
    })
    // Direct user image takes Image1; the tagged reference follows at Image2.
    expect(out).toContain('[# References <IMAGE_REF_0>@Image1 <IMAGE_REF_1>@Image2]')
    expect(out).toContain('Reference bindings: <IMAGE_REF_1> = XERATH_V1 (Emperor).')
    expect(out).toContain('XERATH_V1 <IMAGE_REF_1> enters.')
  })

  test('declares the previous-turn video and starts references at Image1 when no video part is sent', () => {
    const out = bindOmniExtendReferences('@XERATH_V1 enters.', [refs[0]], {
      hasSourceVideo: false,
      usesPreviousInteraction: true,
      task: 'edit',
    })
    expect(out.startsWith('[# Sources <PREVIOUS_VIDEO>@Video1] [# References <IMAGE_REF_0>@Image1]\n')).toBe(true)
    expect(out).toContain("Use Video1 (the previous turn's video) as the source video to edit.")
  })

  test('uses the supplied suffix (camera/audio directives) after the bound prompt', () => {
    const out = bindOmniExtendReferences('Extend this video.', [], {
      hasSourceVideo: true,
      usesPreviousInteraction: false,
      suffix: '. Camera: slow push',
    })
    expect(out).toContain('Extend this video.. Camera: slow push')
  })

  test('states the measured source length and documented limit in the prompt', () => {
    const out = bindOmniExtendReferences('@XERATH_V1 enters.', [refs[0]], {
      hasSourceVideo: true,
      usesPreviousInteraction: false,
      task: 'edit',
      sourceSeconds: 8.24,
    })
    expect(out).toContain('Use Video1 as the source video to edit (8.2s, documented limit 10s).')
    expect(out).toContain('Edit only that clip;')
  })

  test('shares one slot for duplicate images and keeps later numbering intact', () => {
    const out = bindOmniExtendReferences(
      '@XERATH_V1 meets @XERATH_V2 and @OFFICER_V1.',
      [
        { tag: 'XERATH_V1', label: 'Emperor' },
        { tag: 'XERATH_V2', duplicateOf: 'XERATH_V1' },
        { tag: 'OFFICER_V1' },
      ],
      { hasSourceVideo: true, usesPreviousInteraction: false, directImageCount: 1 }
    )
    // direct image = Image1, first unique ref = Image2, duplicate reuses it, next ref = Image3.
    expect(out).toContain('[# References <IMAGE_REF_0>@Image1 <IMAGE_REF_1>@Image2 <IMAGE_REF_2>@Image3]')
    expect(out).toContain('XERATH_V2 <IMAGE_REF_1>')
    expect(out).toContain('OFFICER_V1 <IMAGE_REF_2>')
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

describe('multiple attached image role mapping', () => {
  test('the multi-image guidance keeps its sentence and adds the role-mapping note', () => {
    const out = bindOmniReferencePrompt('A man in the bedroom.', [], 'image', '', 0, 2)
    expect(out).toContain('Use Image1 through Image2 as visual and character references.')
    expect(out).toContain('Match every person, object and location named in the prompt')
    expect(out).toContain('Never invent or substitute a different person, place or environment')
  })

  test('attachment names surface in the mapping note; generic names do not', () => {
    const out = bindOmniReferencePrompt('A man in the bedroom.', [], 'image', '', 0, 2, undefined, ['man.png', 'bedroom.png'])
    expect(out).toContain('Image1 = "man"')
    expect(out).toContain('Image2 = "bedroom"')

    const generic = bindOmniReferencePrompt('A man in the bedroom.', [], 'image', '', 0, 2, undefined, [
      'reference_asset.png',
      'reference_asset2.png',
    ])
    expect(generic).toContain('Match every person, object and location named in the prompt')
    expect(generic).not.toContain('Image1 = "')
  })

  test('the single direct image guidance is unchanged', () => {
    const out = bindOmniReferencePrompt('Use this character look.', [], 'image', '', 0, 1, 'reference_to_video')
    expect(out).toContain('Use Image1 as visual reference <IMAGE_REF_0> for character appearance')
    expect(out).not.toContain('Match every person')
  })

  test('extend/edit binders include the role-mapping note for attached user images', () => {
    const out = bindOmniExtendReferences('@XERATH_V1 enters.', [{ tag: 'XERATH_V1' }], {
      hasSourceVideo: true,
      usesPreviousInteraction: false,
      directImageCount: 1,
      directImageNames: ['bedroom.png'],
    })
    expect(out).toContain('Image1 = "bedroom"')
    expect(out).toContain('Never invent or substitute a different person, place or environment')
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

describe('isVideoMedia and inferMediaMimeType', () => {
  test('detects video URLs even when query strings or hash fragments are present', () => {
    expect(isVideoMedia(undefined, 'https://cdn.example.com/clip.mp4?token=abc&expires=123')).toBe(true)
    expect(isVideoMedia(undefined, 'https://cdn.example.com/clip.webm#t=0.5')).toBe(true)
    expect(isVideoMedia(undefined, 'https://cdn.example.com/clip.mov?v=1')).toBe(true)
    expect(isVideoMedia(undefined, 'https://cdn.example.com/photo.jpg?format=mp4')).toBe(false)
    expect(isVideoMedia('Image', 'https://cdn.example.com/clip.mp4')).toBe(false)
    expect(isVideoMedia('Video', 'https://cdn.example.com/file')).toBe(true)
  })

  test('infers accurate MIME types from data URLs, explicit types, and file extensions', () => {
    expect(inferMediaMimeType('data:image/jpeg;base64,/9j/4AAQ', 'image/png', 'image/png')).toBe('image/jpeg')
    expect(inferMediaMimeType('https://cdn.example.com/hero.webp?token=1', undefined, 'image/png')).toBe('image/webp')
    expect(inferMediaMimeType('https://cdn.example.com/clip.webm?token=1', undefined, 'video/mp4')).toBe('video/webm')
    expect(inferMediaMimeType('https://cdn.example.com/clip.mov', 'application/octet-stream', 'video/mp4')).toBe('video/quicktime')
    expect(inferMediaMimeType('https://cdn.example.com/unknown', undefined, 'image/png')).toBe('image/png')
  })

  test('binds multiple direct reference images with explicit <IMAGE_REF_n> tokens, positional @ImageN mentions, and strips duplicate [# References] headers', () => {
    const pastedPrompt =
      '[# References <IMAGE_REF_0>@Image1 <IMAGE_REF_1>@Image2]\n@Image1 and @Image2 [attach: Portrait] walk into the scene.'
    expect(extractTags(pastedPrompt)).toEqual(['IMAGE1', 'IMAGE2'])

    const out = bindOmniReferencePrompt(
      pastedPrompt,
      [],
      'image',
      '',
      0,
      2,
      'reference_to_video',
      ['cat.png', 'man.png']
    )
    // Never emits a duplicate [# References ...] header
    expect(out.match(/\[#\s*References/g)?.length).toBe(1)
    expect(out).not.toContain('[attach:')
    // Positional @Image1 and @Image2 bind directly to <IMAGE_REF_0> and <IMAGE_REF_1>
    expect(out).toContain('Image1 <IMAGE_REF_0> and Image2 <IMAGE_REF_1> walk into the scene.')
    expect(out).toContain('Image1 = "cat" (<IMAGE_REF_0>)')
    expect(out).toContain('Image2 = "man" (<IMAGE_REF_1>)')
  })

  test('binds plain-text character name when @TAG reference is passed without a leading @ in the scene body', () => {
    const out = bindOmniReferencePrompt(
      'Somasharma walks through the ancient temple courtyard.',
      [
        { tag: 'SOMASHARMA', label: 'Lead Character' },
        { tag: 'ANCIENT_RUDRAGIRI', label: 'Temple' },
      ],
      null,
      '',
      0,
      0,
      'reference_to_video'
    )
    expect(out).toContain('[# References <IMAGE_REF_0>@Image1 <IMAGE_REF_1>@Image2]')
    expect(out).toContain('Somasharma <IMAGE_REF_0> walks through the ancient temple courtyard.')
    expect(out).toContain('Reference bindings: <IMAGE_REF_0> = SOMASHARMA (Lead Character); <IMAGE_REF_1> = ANCIENT_RUDRAGIRI (Temple).')
  })
})


