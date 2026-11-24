import { beforeEach, describe, expect, mock, test } from 'bun:test'

// ---- Mocks: capture Gemini payloads and control reference resolution (no network) ----
const constructorCalls: any[] = []
const generateContentCalls: any[] = []
const interactionCreateCalls: any[] = []
const resolverCalls: Array<{ tags: string[]; options: { limit: number; byteBudget: number } }> = []
const bunnyUploadCalls: Array<{ bytes: Uint8Array; contentType: string }> = []
let generatedParts: any[] = [{ text: 'mock render notes' }]
let resolverImpl: (tags: string[]) => Promise<any> = async () => emptyResolution()
let interactionsCreateImpl: (payload: any) => Promise<any> = async () => ({
  id: 'interaction-1',
  status: 'completed',
  output_video: { uri: 'https://example.test/video.mp4' },
})
let interactionsGetImpl: (id: string) => Promise<any> = async () => ({})
let sourceDurationImpl: (videoBase64: string) => Promise<number | null> = async () => null
let hasMp4AudioTrackImpl: (videoBase64: string) => boolean = () => false
let stripAudioImpl: (videoBase64: string) => Promise<string | null> = async () => null
let restoreAudioImpl: (edited: Buffer, src: string) => Promise<Buffer> = async (edited) => edited

function emptyResolution() {
  return { references: [], applied: [], missing: [], skipped: [] }
}

mock.module('@google/genai', () => ({
  GoogleGenAI: class {
    constructor(opts: any) {
      constructorCalls.push(opts)
    }
    models = {
      generateContent: async (request: any) => {
        generateContentCalls.push(request)
        return { candidates: [{ content: { parts: generatedParts } }] }
      },
    }
    interactions = {
      create: async (payload: any) => {
        interactionCreateCalls.push(payload)
        return interactionsCreateImpl(payload)
      },
      get: async (id: string) => {
        return interactionsGetImpl(id)
      },
    }
  },
}))

mock.module('@/lib/video-frames', () => ({
  extractLastFrameFromBase64Video: async () => 'bGFzdF9mcmFtZV9kYXRh',
  extractFirstFrameFromBase64Video: async () => 'Zmlyc3RfZnJhbWVfZGF0YQ==',
  probeVideoDurationFromBase64Video: async (videoBase64: string) => sourceDurationImpl(videoBase64),
  hasMp4AudioTrack: (videoBase64: string) => hasMp4AudioTrackImpl(videoBase64),
  stripAudioFromBase64Video: async (videoBase64: string) => stripAudioImpl(videoBase64),
  restoreAudioFromBase64Video: async (edited: Buffer, src: string) => restoreAudioImpl(edited, src),
}))

mock.module('@/lib/bunny-storage', () => ({
  bunnyPathFromPublicUrl: (url: string) => null,
  downloadFromBunny: async () => Buffer.from('mock'),
  getBunnyStorageConfig: () => ({
    storageZone: 'test-zone',
    accessKey: 'test-key',
    storageHostname: 'storage.bunnycdn.com',
    pullZoneUrl: 'https://cdn.example.test',
  }),
  uploadGeneratedImage: async (bytes: Uint8Array, contentType: string) => {
    bunnyUploadCalls.push({ bytes, contentType })
    return {
      path: 'gemini/generated/2026/10/01/mock.png',
      url: 'https://cdn.example.test/gemini/generated/2026/10/01/mock.png',
      checksum: 'A'.repeat(64),
      size: bytes.byteLength,
    }
  },
  uploadGeneratedVideo: async (bytes: Uint8Array, contentType: string) => {
    bunnyUploadCalls.push({ bytes, contentType })
    return {
      path: 'gemini/generated/2026/10/01/mock.mp4',
      url: 'https://cdn.example.test/gemini/generated/2026/10/01/mock.mp4',
      checksum: 'B'.repeat(64),
      size: bytes.byteLength,
    }
  },
}))

mock.module('@/lib/reference-resolver', () => ({
  resolveReferences: async (tags: string[], options: any) => {
    resolverCalls.push({ tags, options })
    return resolverImpl(tags)
  },
}))

// The production route requires an environment key; tests use a non-secret fixture value.
process.env.GOOGLE_API_KEY ||= 'test-google-api-key'

const { POST } = await import('./route')

const MAX_INLINE = 70 * 1024 * 1024
const XERATH = { tag: 'XERATH_V1', label: 'Emperor', mimeType: 'image/png', data: 'UkVGMQ==', size: 4 }


function post(body: unknown) {
  return POST(new Request('http://localhost/api/chat', { method: 'POST', body: JSON.stringify(body) }))
}

beforeEach(() => {
  generateContentCalls.length = 0
  interactionCreateCalls.length = 0
  resolverCalls.length = 0
  bunnyUploadCalls.length = 0
  generatedParts = [{ text: 'mock render notes' }]
  resolverImpl = async () => emptyResolution()
  interactionsCreateImpl = async () => ({
    id: 'interaction-1',
    status: 'completed',
    output_video: { uri: 'https://example.test/video.mp4' },
  })
  interactionsGetImpl = async () => ({})
  sourceDurationImpl = async () => null
  hasMp4AudioTrackImpl = () => false
  stripAudioImpl = async () => null
  restoreAudioImpl = async (edited) => edited
})

describe('/api/chat reference tags — image models', () => {
  test('sends the primary image, then labeled reference images, then the tagged prompt', async () => {
    resolverImpl = async () => ({ references: [XERATH], applied: ['XERATH_V1'], missing: ['OFFICER_V1'], skipped: [] })

    const res = await post({
      prompt: '@xerath_v1 seated on the throne, @OFFICER_V1 bowing',
      mode: 'image',
      model: 'gemini-nano-banana-2.1',
      aspectRatio: '16:9',
      imageSize: '2K',
      referenceTags: ['xerath_v1', 'OFFICER_V1', 'XERATH_V1', 42, '9bad'],
      attachment: { name: 'frame.png', kind: 'Image', mimeType: 'image/png', dataUrl: 'data:image/png;base64,QUJD' },
    })
    const data = await res.json()

    // Tags are normalized, de-duplicated and invalid entries dropped before lookup
    expect(resolverCalls[0].tags).toEqual(['XERATH_V1', 'OFFICER_V1'])
    // Nano Banana: 14 images max, one slot used by the primary image; budget excludes its bytes
    expect(resolverCalls[0].options).toEqual({ limit: 13, byteBudget: MAX_INLINE - 3 })

    const contents = generateContentCalls[0].contents
    expect(generateContentCalls[0].model).toBe('gemini-nano-banana-2.1')
    expect(contents[0]).toBe('Primary input image:')
    expect(contents[1]).toEqual({ inlineData: { mimeType: 'image/png', data: 'QUJD' } })
    expect(contents[2]).toBe('Reference image 1 for @XERATH_V1 (Emperor):')
    expect(contents[3]).toEqual({ inlineData: { mimeType: 'image/png', data: 'UkVGMQ==' } })
    expect(contents[4]).toContain('@XERATH_V1 = reference image 1')
    expect(contents[4]).toContain('@xerath_v1 seated on the throne, @OFFICER_V1 bowing (Aspect ratio: 16:9, Target resolution: 2K)')
    expect(contents).toHaveLength(5)

    expect(data.appliedReferenceTags).toEqual(['XERATH_V1'])
    expect(data.missingReferenceTags).toEqual(['OFFICER_V1'])
    expect(data.skippedReferenceTags).toEqual([])
  })

  test('keeps the original request shape when no tags are present', async () => {
    await post({ prompt: 'A concrete villa at dusk', mode: 'image', model: 'gemini-nano-banana-2.1', aspectRatio: '1:1' })
    expect(resolverCalls[0].tags).toEqual([])
    expect(generateContentCalls[0].contents).toEqual(['A concrete villa at dusk (Aspect ratio: 1:1, Target resolution: 1K)'])
  })

  test('stores generated image bytes in Bunny and returns Bunny media metadata', async () => {
    const generated = Buffer.from('generated-png-bytes')
    generatedParts = [{ inlineData: { data: generated.toString('base64') } }, { text: 'rendered' }]
    const response = await post({ prompt: 'Generate a reference plate', mode: 'image', model: 'gemini-nano-banana-2.1' })
    const data = await response.json()

    expect(response.status).toBe(200)
    expect(bunnyUploadCalls).toHaveLength(1)
    expect(Buffer.from(bunnyUploadCalls[0].bytes)).toEqual(generated)
    expect(bunnyUploadCalls[0].contentType).toBe('image/png')
    expect(data.mediaUrl).toBe('https://cdn.example.test/gemini/generated/2026/10/01/mock.png')
    expect(data.storageProvider).toBe('bunny')
    expect(data.bunnyPath).toBe('gemini/generated/2026/10/01/mock.png')
    expect(data.mediaMimeType).toBe('image/png')
    expect(data.mediaSize).toBe(generated.byteLength)
  })

  test('refuses attachment paths that escape public/uploads and public/generated', async () => {
    await post({
      prompt: 'edit this',
      mode: 'image',
      model: 'gemini-nano-banana-2.1',
      attachment: { name: 'x.png', kind: 'Image', mimeType: 'image/png', dataUrl: '/uploads/../../client_secrets.json' },
    })
    const contents = generateContentCalls[0].contents
    expect(contents.some((part: any) => typeof part === 'object' && part.inlineData)).toBe(false)
    expect(resolverCalls[0].options.limit).toBe(14)
  })

  test('fails with 502 and generates nothing when the Convex lookup fails', async () => {
    resolverImpl = async () => {
      throw new Error('Convex unreachable')
    }
    const res = await post({ prompt: '@XERATH_V1 portrait', mode: 'image', model: 'gemini-nano-banana-2.1', referenceTags: ['XERATH_V1'] })
    const data = await res.json()
    expect(res.status).toBe(502)
    expect(data.error).toContain('Reference Lookup Error')
    expect(data.error).toContain('Convex unreachable')
    expect(generateContentCalls).toHaveLength(0)
  })
})

describe('/api/chat reference tags — Gemini Omni video', () => {
  test('reference-only generation sends images, binds <IMAGE_REF_N> and uses reference_to_video', async () => {
    resolverImpl = async () => ({ references: [XERATH], applied: ['XERATH_V1'], missing: [], skipped: [] })

    const res = await post({
      prompt: '@XERATH_V1 walks to the window.',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'text_to_video',
      cameraPreset: 'Slow push',
      referenceTags: ['XERATH_V1'],
    })
    const data = await res.json()

    expect(resolverCalls[0].options.limit).toBe(10)
    const payload = interactionCreateCalls[0]
    expect(payload.input[0]).toEqual({ type: 'image', data: 'UkVGMQ==', mime_type: 'image/png' })
    expect(payload.input[1].type).toBe('text')
    expect(payload.input[1].text.startsWith('[# References <IMAGE_REF_0>@Image1]')).toBe(true)
    expect(payload.input[1].text).toContain('XERATH_V1 <IMAGE_REF_0> walks to the window.. Camera: Slow push')
    expect(payload.generation_config.video_config.task).toBe('reference_to_video')

    expect(res.status).toBe(200)
    expect(data.mediaUrl).toBe('https://example.test/video.mp4')
    expect(data.appliedReferenceTags).toEqual(['XERATH_V1'])
  })

  test('start frame plus references declares both and lets the prompt steer (no task)', async () => {
    resolverImpl = async () => ({ references: [XERATH], applied: ['XERATH_V1'], missing: [], skipped: [] })

    await post({
      prompt: '@XERATH_V1 rises from the throne.',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'image_to_video',
      referenceTags: ['XERATH_V1'],
      attachment: { name: 'start.png', kind: 'Image', mimeType: 'image/png', dataUrl: 'data:image/png;base64,QUJD' },
    })

    expect(resolverCalls[0].options.limit).toBe(9)
    const payload = interactionCreateCalls[0]
    expect(payload.input.map((part: any) => part.type)).toEqual(['image', 'image', 'text'])
    expect(payload.input[0].data).toBe('QUJD')
    expect(payload.input[2].text.startsWith('[# Sources <FIRST_FRAME>@Image1] [# References <IMAGE_REF_0>@Image2]')).toBe(true)
    expect(payload.generation_config.video_config.task).toBe('reference_to_video')
  })

  test('multi-video request supports up to 3 video inputs', async () => {
    resolverImpl = async () => ({ references: [XERATH], applied: ['XERATH_V1'], missing: [], skipped: [] })

    await post({
      prompt: '@XERATH_V1 continuous shot.',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      referenceTags: ['XERATH_V1'],
      attachments: [
        { name: 'clip1.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEx' },
        { name: 'clip2.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEy' },
        { name: 'clip3.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEz' },
      ],
    })

    const payload = interactionCreateCalls[0]
    const types = payload.input.map((part: any) => part.type)
    expect(types).toEqual(['video', 'video', 'video', 'image', 'text'])
    expect(payload.input[4].text.startsWith('[# References <IMAGE_REF_0>@Image1 <VIDEO_REF_0>@Video1 <VIDEO_REF_1>@Video2 <VIDEO_REF_2>@Video3]')).toBe(true)
  })

  test('a 4th video attachment is dropped instead of being sent as an image part, keeping tagged bindings intact', async () => {
    resolverImpl = async () => ({ references: [XERATH], applied: ['XERATH_V1'], missing: [], skipped: [] })

    await post({
      prompt: '@XERATH_V1 continuous shot.',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      referenceTags: ['XERATH_V1'],
      attachments: [
        { name: 'clip1.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEx' },
        { name: 'clip2.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEy' },
        { name: 'clip3.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEz' },
        { name: 'clip4.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkE0' },
      ],
    })

    const payload = interactionCreateCalls[0]
    const types = payload.input.map((part: any) => part.type)
    expect(types).toEqual(['video', 'video', 'video', 'image', 'text'])
    // Every image part must really be an image — the dropped 4th clip must not leak in as one
    expect(
      payload.input.filter((part: any) => part.type === 'image').every((part: any) => part.mime_type.startsWith('image/'))
    ).toBe(true)
    expect(payload.input[4].text.startsWith('[# References <IMAGE_REF_0>@Image1 <VIDEO_REF_0>@Video1 <VIDEO_REF_1>@Video2 <VIDEO_REF_2>@Video3]')).toBe(true)
    expect(payload.input[4].text).toContain('XERATH_V1 <IMAGE_REF_0>')
    expect(payload.generation_config.video_config.task).toBe('reference_to_video')
  })

  test('interpolation maps first frame to Image1 and last frame to Image2', async () => {
    const res = await post({
      prompt: '<FIRST_FRAME> <LAST_FRAME> A slow dolly from the portrait to the empty throne.',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'interpolate',
      attachments: [
        { name: 'first_frame.png', kind: 'Image', mimeType: 'image/png', dataUrl: 'data:image/png;base64,RklSU1Q=' },
        { name: 'last_frame.png', kind: 'Image', mimeType: 'image/png', dataUrl: 'data:image/png;base64,TEFTVA==' },
      ],
    })

    expect(res.status).toBe(200)
    const payload = interactionCreateCalls[0]
    expect(payload.input.map((part: any) => part.type)).toEqual(['image', 'image', 'text'])
    expect(payload.input[0].data).toBe('RklSU1Q=')
    expect(payload.input[1].data).toBe('TEFTVA==')
    expect(payload.input[2].text.startsWith('[# Sources <FIRST_FRAME>@Image1 <LAST_FRAME>@Image2] ')).toBe(true)
    expect(payload.input[2].text).toContain('Use Image1 as the starting frame and Image2 as the final frame.')
    expect(payload.generation_config.video_config.task).toBe('image_to_video')
  })

  test('interpolation without any frame image fails with a clear 400', async () => {
    const res = await post({
      prompt: 'Interpolate between the two frames.',
      mode: 'chat',
      model: 'gemini-3.8-flash',
      task: 'interpolate',
    })

    expect(res.status).toBe(400)
    const data = await res.json()
    expect(data.error).toContain('Interpolation needs a first frame')
    expect(interactionCreateCalls).toHaveLength(0)
    // Interpolation is always routed to the Omni video pipeline, never to chat/image models
    expect(generateContentCalls).toHaveLength(0)
  })

  test('without references the requested task and plain prompt are unchanged', async () => {
    await post({ prompt: 'A drone shot over fjords', mode: 'video', model: 'gemini-omni-1.1-flash-preview', task: 'text_to_video' })
    const payload = interactionCreateCalls[0]
    expect(payload.input).toBe('A drone shot over fjords')
    expect(payload.generation_config.video_config.task).toBe('text_to_video')
  })

  test('multi-video request with 3 videos and 2 direct images sends all 5 media parts and declares them in prompt', async () => {
    await post({
      prompt: 'Combine these 3 videos using both character portraits as visual references.',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      attachments: [
        { name: 'clip1.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEx' },
        { name: 'clip2.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEy' },
        { name: 'clip3.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEz' },
        { name: 'char1.png', kind: 'Image', mimeType: 'image/png', dataUrl: 'data:image/png;base64,SUEx' },
        { name: 'char2.png', kind: 'Image', mimeType: 'image/png', dataUrl: 'data:image/png;base64,SUEy' },
      ],
    })

    const payload = interactionCreateCalls[0]
    const types = payload.input.map((part: any) => part.type)
    expect(types).toEqual(['video', 'video', 'video', 'image', 'image', 'text'])
    expect(
      payload.input[5].text.startsWith(
        '[# References <IMAGE_REF_0>@Image1 <IMAGE_REF_1>@Image2 <VIDEO_REF_0>@Video1 <VIDEO_REF_1>@Video2 <VIDEO_REF_2>@Video3]'
      )
    ).toBe(true)
    expect(payload.input[5].text).toContain(
      'Use Image1 through Image2 as visual and character references.'
    )
    expect(payload.generation_config?.video_config?.task).toBe('reference_to_video')
  })

  test('automatically routes to Gemini Omni video model when video attachment is present, even if chat mode or 3.8-flash was requested', async () => {
    interactionCreateCalls.length = 0
    generateContentCalls.length = 0
    const res = await post({
      prompt: 'Swap the driver face and clothes with the person in the photo',
      mode: 'chat',
      model: 'gemini-3.8-flash',
      attachments: [
        { name: 'drive.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEx' },
        { name: 'face.png', kind: 'Image', mimeType: 'image/png', dataUrl: 'data:image/png;base64,SUEx' },
      ],
    })
    expect(res.status).toBe(200)
    // Must NOT call chat generateContent
    expect(generateContentCalls).toHaveLength(0)
    // Must call Vertex AI Omni Interactions API
    expect(interactionCreateCalls).toHaveLength(1)
    const payload = interactionCreateCalls[0]
    expect(payload.model).toBe('gemini-omni-1.1-flash-preview')
    expect(payload.generation_config?.video_config?.task).toBe('reference_to_video')
    const types = payload.input.map((p: any) => p.type)
    expect(types).toEqual(['video', 'image', 'text'])
    expect(payload.input[2].text).toContain('[# References <IMAGE_REF_0>@Image1 <VIDEO_REF_0>@Video1]')
    expect(payload.input[2].text).toContain('Use the given video (Video1) as a reference.')
    expect(payload.input[2].text).toContain('Use Image1 as visual reference <IMAGE_REF_0> for character appearance, face identity, clothing, and styling.')
  })

  test('automatically routes to Gemini Omni video model when video attachment is present in agent mode', async () => {
    interactionCreateCalls.length = 0
    generateContentCalls.length = 0
    const res = await post({
      prompt: 'Modify this video scene',
      mode: 'agent',
      model: 'gemini-3.8-flash-agent',
      attachments: [
        { name: 'scene.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEx' },
      ],
    })
    expect(res.status).toBe(200)
    expect(interactionCreateCalls).toHaveLength(1)
    const payload = interactionCreateCalls[0]
    expect(payload.model).toBe('gemini-omni-1.1-flash-preview')
    expect(payload.response_format?.type).toBe('video')
  })
})

describe('/api/chat credentials segregation (video JSON vs image API key)', () => {
  test('video generation strictly authenticates via Vertex AI service account JSON and not API key', async () => {
    constructorCalls.length = 0
    await post({ prompt: 'Cinematic rain on a neon window', mode: 'video', model: 'gemini-omni-1.1-flash-preview' })
    expect(constructorCalls.length).toBeGreaterThan(0)
    const videoClientCall = constructorCalls[constructorCalls.length - 1]
    expect(videoClientCall.vertexai).toBe(true)
    expect(videoClientCall.project).toBeDefined()
    expect(videoClientCall.apiKey).toBeUndefined()
  })

  test('image generation strictly authenticates via apiKey with no vertexai or project parameters', async () => {
    constructorCalls.length = 0
    generatedParts = [{ inlineData: { data: 'aW1hZ2VkYXRh', mimeType: 'image/png' } }]
    await post({ prompt: 'A watercolor sunset over mountains', mode: 'image', model: 'gemini-nano-banana-2.1' })
    expect(constructorCalls.length).toBeGreaterThan(0)
    const imageClientCall = constructorCalls[constructorCalls.length - 1]
    expect(imageClientCall.apiKey).toBeDefined()
    expect(imageClientCall.vertexai).toBeUndefined()
    expect(imageClientCall.project).toBeUndefined()
  })

  test('ignores previousInteractionId on text_to_video to prevent unintended video extensions on resend/branch', async () => {
    interactionCreateCalls.length = 0
    await post({
      prompt: 'A fresh standalone scene',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'text_to_video',
      previousInteractionId: 'old-interaction-id-123',
    })
    const payload = interactionCreateCalls[0]
    expect(payload.previous_interaction_id).toBeUndefined()
    expect(payload.generation_config?.video_config?.task).toBe('text_to_video')
  })

  test('passes previous_interaction_id when videoTask is explicitly extend or edit', async () => {
    interactionCreateCalls.length = 0
    await post({
      prompt: 'Extend this scene by 10 seconds seamlessly',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'extend',
      previousInteractionId: 'valid-extend-interaction-id-456',
    })
    const payload = interactionCreateCalls[0]
    expect(payload.previous_interaction_id).toBe('valid-extend-interaction-id-456')
    expect(payload.generation_config?.video_config?.task).toBeUndefined()
  })

  test('standalone extend task strictly requires exactly one input video and passes task: extend', async () => {
    interactionCreateCalls.length = 0
    await post({
      prompt: 'Extend this scene by 10 seconds seamlessly',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'extend',
      attachments: [
        { name: 'source.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VklERU8=' },
      ],
    })
    const payload = interactionCreateCalls[0]
    expect(payload.previous_interaction_id).toBeUndefined()
    expect(payload.generation_config?.video_config?.task).toBe('extend')
    expect(payload.input.length).toBe(2)
    expect(payload.input[0].type).toBe('video')
    expect(payload.input[1].type).toBe('text')
  })

  test('standalone extend task returns 400 error when zero videos are attached', async () => {
    interactionCreateCalls.length = 0
    const res = await post({
      prompt: 'Extend this scene by 10 seconds seamlessly',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'extend',
      attachments: [],
    })
    expect(res.status).toBe(400)
    const data = await res.json()
    expect(data.error).toContain('Exactly one input video is required for extend task')
  })

  test('supports generating 4 image outputs when outputCount is 4 as in documentation', async () => {
    generateContentCalls.length = 0
    generatedParts = [{ inlineData: { data: 'aW1hZ2VkYXRh', mimeType: 'image/png' } }]
    const res = await post({
      prompt: 'A cinematic landscape',
      mode: 'image',
      model: 'gemini-nano-banana-2.1',
      outputCount: 4,
    })
    const data = await res.json()
    expect(data.outputCount).toBe(4)
    expect(data.mediaUrls).toBeDefined()
    expect(data.mediaUrls.length).toBe(4)
    expect(data.mediaItems.length).toBe(4)
    expect(generateContentCalls.length).toBe(4)
  })

  test('supports generating 4 video takes when outputCount is 4 as in documentation', async () => {
    interactionCreateCalls.length = 0
    const res = await post({
      prompt: 'Drone flyover of mountains',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      outputCount: 4,
    })
    const data = await res.json()
    expect(data.outputCount).toBe(4)
    expect(data.mediaUrls).toBeDefined()
    expect(data.mediaUrls.length).toBe(4)
    expect(data.mediaItems.length).toBe(4)
    expect(interactionCreateCalls.length).toBe(4)
  })

  test('supports parallel video take request with outputCount 1 and takeIndex', async () => {
    interactionCreateCalls.length = 0
    const res = await post({
      prompt: 'Cinematic sunset over ocean',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      outputCount: 1,
      takeIndex: 3,
    })
    const data = await res.json()
    expect(res.status).toBe(200)
    expect(data.outputCount).toBe(1)
    expect(data.mediaUrl).toBeDefined()
    expect(data.takeIndex).toBe(3)
    expect(interactionCreateCalls.length).toBe(1)
  })

  test('supports Gemini 3.8 Flash Chat with auto-resolved @TAG reference images', async () => {
    generateContentCalls.length = 0
    generatedParts = [{ text: 'Analysis of Emperor Xerath from reference.' }]
    resolverImpl = async () => ({ references: [XERATH], applied: ['XERATH_V1'], missing: [], skipped: [] })

    const res = await post({
      prompt: 'Describe the design of @XERATH_V1 in detail.',
      mode: 'chat',
      model: 'gemini-3.8-flash',
      referenceTags: ['XERATH_V1'],
    })

    const data = await res.json()
    expect(res.status).toBe(200)
    expect(data.mode).toBe('chat')
    expect(data.model).toBe('gemini-3.8-flash')
    expect(data.text).toBe('Analysis of Emperor Xerath from reference.')
    expect(data.appliedReferenceTags).toEqual(['XERATH_V1'])
    expect(generateContentCalls.length).toBe(1)
    expect(generateContentCalls[0].model).toBe('gemini-3.8-flash')
    const contents = generateContentCalls[0].contents
    expect(contents).toContain('Reference image 1 for @XERATH_V1 (Emperor):')
    expect(contents.some((c: any) => c.inlineData?.data === 'UkVGMQ==')).toBe(true)
  })

  test('prepends systemPrompt on top of user prompt for video generation', async () => {
    interactionCreateCalls.length = 0
    const res = await post({
      prompt: 'A cyberpunk car speeding down highway',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      systemPrompt: 'Master Cinematic Directive: 35mm anamorphic, 24fps film grain.',
    })
    const data = await res.json()
    expect(res.status).toBe(200)
    expect(data.systemPrompt).toBe('Master Cinematic Directive: 35mm anamorphic, 24fps film grain.')
    expect(interactionCreateCalls.length).toBe(1)
    const callInput = interactionCreateCalls[0].input
    const textPrompt = typeof callInput === 'string' ? callInput : callInput.find((p: any) => p.type === 'text')?.text
    expect(textPrompt).toContain('[SYSTEM RULE / MASTER DIRECTIVE: Master Cinematic Directive: 35mm anamorphic, 24fps film grain.]')
    expect(textPrompt).toContain('A cyberpunk car speeding down highway')
    expect(textPrompt.indexOf('[SYSTEM RULE / MASTER DIRECTIVE:')).toBeLessThan(textPrompt.indexOf('A cyberpunk car speeding down highway'))
  })

  test('prepends systemPrompt on top of user prompt for image generation', async () => {
    generateContentCalls.length = 0
    generatedParts = [{ inlineData: { mimeType: 'image/png', data: 'AQID' } }]
    const res = await post({
      prompt: 'A portrait of an astronaut',
      mode: 'image',
      model: 'gemini-nano-banana-2.1',
      systemPrompt: 'Master Realism Directive: Ultra photorealistic Hasselblad capture.',
    })
    const data = await res.json()
    expect(res.status).toBe(200)
    expect(data.systemPrompt).toBe('Master Realism Directive: Ultra photorealistic Hasselblad capture.')
    expect(generateContentCalls.length).toBe(1)
    const contents = generateContentCalls[0].contents
    const promptString = contents.find((c: any) => typeof c === 'string')
    expect(promptString).toContain('[SYSTEM RULE / MASTER DIRECTIVE: Master Realism Directive: Ultra photorealistic Hasselblad capture.]')
    expect(promptString).toContain('A portrait of an astronaut')
    expect(promptString.indexOf('[SYSTEM RULE / MASTER DIRECTIVE:')).toBeLessThan(promptString.indexOf('A portrait of an astronaut'))
  })

  test('extend task with previousInteractionId sends text plus reference images and no video binary', async () => {
    interactionCreateCalls.length = 0
    resolverImpl = async () => ({ references: [XERATH], applied: ['XERATH_V1'], missing: [], skipped: [] })

    const res = await post({
      prompt: 'Continue the scene seamlessly with @XERATH_V1',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'extend',
      previousInteractionId: 'prior-interaction-id-999',
      referenceTags: ['XERATH_V1'],
      attachments: [
        { name: 'prev.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VklERU8=' },
      ],
    })

    expect(res.status).toBe(200)
    expect(interactionCreateCalls.length).toBe(1)
    const payload = interactionCreateCalls[0]
    expect(payload.previous_interaction_id).toBe('prior-interaction-id-999')
    // Vertex AI restriction: aspect_ratio must strictly not be sent for extend task
    expect(payload.response_format?.aspect_ratio).toBeUndefined()
    // Video binary must never be sent next to previous_interaction_id (speech-edit trigger)…
    expect(payload.input.some((p: any) => p.type === 'video')).toBe(false)
    // …but reference images ARE allowed (docs: "Extending with reference media").
    expect(payload.input.filter((p: any) => p.type === 'image').length).toBe(1)
    const textPart = payload.input.find((p: any) => p.type === 'text')
    expect(textPart?.text).toContain('XERATH_V1 <IMAGE_REF_0>')
    expect(textPart?.text).toContain('[# Sources <PREVIOUS_VIDEO>@Video1]')
    expect(textPart?.text).toContain('[# References <IMAGE_REF_0>@Image1]')
    expect(textPart?.text).toContain('Reference bindings: <IMAGE_REF_0> = XERATH_V1')
  })

  test('standalone extend task sends the source video first, then reference images bound from @Image1', async () => {
    interactionCreateCalls.length = 0
    resolverImpl = async () => ({ references: [XERATH], applied: ['XERATH_V1'], missing: [], skipped: [] })

    const res = await post({
      prompt: 'Extend this clip by 10s seamlessly with @XERATH_V1',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'extend',
      referenceTags: ['XERATH_V1'],
      attachments: [
        { name: 'prev.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VklERU8=' },
      ],
    })

    expect(res.status).toBe(200)
    expect(interactionCreateCalls.length).toBe(1)
    const payload = interactionCreateCalls[0]
    // Standalone extend with a reference image MUST pass task: 'extend' so Vertex AI
    // executes video extension rather than defaulting to reference_to_video generation.
    expect(payload.generation_config?.video_config?.task).toBe('extend')
    // Vertex AI restriction: aspect_ratio must strictly not be set in response_format for extend task
    expect(payload.response_format?.aspect_ratio).toBeUndefined()

    // Input = [video, image, text] — exactly the documented extend-with-reference layout.
    expect(payload.input.map((p: any) => p.type)).toEqual(['video', 'image', 'text'])
    expect(payload.input[0].name).toBe('Video1')

    const text = payload.input[2].text
    // Image numbering is image-only, so the first reference is <IMAGE_REF_0>@Image1.
    expect(text).toContain('[# Sources <VIDEO_0>@Video1]')
    expect(text).toContain('[# References <IMAGE_REF_0>@Image1]')
    expect(text).toContain('XERATH_V1 <IMAGE_REF_0>')
    expect(text).toContain('Reference bindings: <IMAGE_REF_0> = XERATH_V1')
  })

  test('edit task binds multiple @TAG references consecutively after the source video slot', async () => {
    interactionCreateCalls.length = 0
    const SECOND = { tag: 'OFFICER_V1', data: 'AAAA', mimeType: 'image/png', size: 4 }
    resolverImpl = async () => ({
      references: [XERATH, SECOND],
      applied: ['XERATH_V1', 'OFFICER_V1'],
      missing: [],
      skipped: [],
    })

    const res = await post({
      prompt: 'Make the sky dramatic. @XERATH_V1 joins @OFFICER_V1. Keep everything else the same.',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'edit',
      previousInteractionId: 'prev-edit-interaction-789',
      referenceTags: ['XERATH_V1', 'OFFICER_V1'],
      attachments: [
        { name: 'clip.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VklERU8=' },
      ],
    })

    expect(res.status).toBe(200)
    const payload = interactionCreateCalls[0]
    const text = payload.input.find((p: any) => p.type === 'text').text
    expect(text).toContain('XERATH_V1 <IMAGE_REF_0>')
    expect(text).toContain('OFFICER_V1 <IMAGE_REF_1>')
    expect(text).toContain('[# Sources <PREVIOUS_VIDEO>@Video1]')
    expect(text).toContain('[# References <IMAGE_REF_0>@Image1 <IMAGE_REF_1>@Image2]')
  })

  test('edit task with an attached user image sends video then user image, with no auto keyframe injected', async () => {
    interactionCreateCalls.length = 0
    resolverImpl = async () => ({ references: [], applied: [], missing: [], skipped: [] })

    const res = await post({
      prompt: 'Make this video anime',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'edit',
      attachments: [
        { name: 'clip.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VklERU8=' },
        { name: 'character.png', kind: 'Image', mimeType: 'image/png', dataUrl: 'data:image/png;base64,SU1H' },
      ],
    })

    expect(res.status).toBe(200)
    const payload = interactionCreateCalls[0]
    // Standalone edit with a user reference image MUST pass task: 'edit' and omit duration
    // so Vertex AI edits Video1 using Image1 (<IMAGE_REF_0>) instead of generating from scratch.
    expect(payload.generation_config?.video_config?.task).toBe('edit')
    expect(payload.response_format?.duration).toBeUndefined()
    // The user's own image — not an extracted keyframe — is the auxiliary part.
    expect(payload.input.map((p: any) => p.type)).toEqual(['video', 'image', 'text'])
    const text = payload.input[2].text
    expect(text).toContain('[# Sources <VIDEO_0>@Video1]')
    expect(text).toContain('[# References <IMAGE_REF_0>@Image1]')
    expect(text).toContain('Use Image1 (<IMAGE_REF_0>) as the exact visual reference')
  })

  test('extend task ignores extra clips beyond the single source video but keeps references', async () => {
    interactionCreateCalls.length = 0
    resolverImpl = async () => ({ references: [XERATH], applied: ['XERATH_V1'], missing: [], skipped: [] })

    const res = await post({
      prompt: 'Extend this video with @XERATH_V1 walking in',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'extend',
      referenceTags: ['XERATH_V1'],
      attachments: [
        { name: 'a.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VklERU8=' },
        { name: 'b.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VklERU8=' },
        { name: 'c.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VklERU8=' },
      ],
    })

    expect(res.status).toBe(200)
    const payload = interactionCreateCalls[0]
    // Exactly one video part — cross-video referencing is unsupported.
    expect(payload.input.filter((p: any) => p.type === 'video').length).toBe(1)
    expect(payload.input.filter((p: any) => p.type === 'image').length).toBe(1)
  })

  test('video generation with 9:16 portrait aspect ratio sets native 9:16 in response_format and returns 9:16', async () => {
    interactionCreateCalls.length = 0
    const res = await post({
      prompt: 'A futuristic city vertical shot',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      aspectRatio: '9:16',
      resolution: '1080p',
    })

    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.aspectRatio).toBe('9:16')
    expect(json.nativeAspectRatio).toBe('9:16')
    expect(json.resolution).toBe('1080p')

    const payload = interactionCreateCalls[0]
    expect(payload.response_format?.aspect_ratio).toBe('9:16')
    expect(payload.response_format?.resolution).toBe('1080p')
  })

  test('video generation with 1:1 square aspect ratio sets native 16:9 container, injects framing directive, and returns 1:1', async () => {
    interactionCreateCalls.length = 0
    const res = await post({
      prompt: 'A spinning marble on a chain reaction track',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      aspectRatio: '1:1',
      resolution: '720p',
    })

    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.aspectRatio).toBe('1:1')
    expect(json.nativeAspectRatio).toBe('16:9')

    const payload = interactionCreateCalls[0]
    expect(payload.response_format?.aspect_ratio).toBe('16:9')
    const inputText = typeof payload.input === 'string' ? payload.input : payload.input[0].text
    expect(inputText).toContain('Composition: 1:1 aspect ratio framing')
  })

  test('video generation with 4:5 portrait aspect ratio sets native 9:16 container, injects framing directive, and returns 4:5', async () => {
    interactionCreateCalls.length = 0
    const res = await post({
      prompt: 'A fashion model walking in rain',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      aspectRatio: '4:5',
      resolution: '1080p',
    })

    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.aspectRatio).toBe('4:5')
    expect(json.nativeAspectRatio).toBe('9:16')

    const payload = interactionCreateCalls[0]
    expect(payload.response_format?.aspect_ratio).toBe('9:16')
    const inputText = typeof payload.input === 'string' ? payload.input : payload.input[0].text
    expect(inputText).toContain('Composition: 4:5 aspect ratio framing')
  })

  test('speech edit recovery: recovers synchronously from speech edit restriction on extend via keyframe image_to_video', async () => {
    let callCount = 0
    interactionsCreateImpl = async (payload: any) => {
      callCount++
      if (callCount === 1) {
        // First call fails with native Google speech edit restriction
        throw new Error('The model is currently unable to process speech edits.')
      }
      // Fallback call succeeds with image_to_video
      return { id: 'fallback-interaction-1', status: 'completed', output_video: { uri: 'https://example.test/extended.mp4' } }
    }

    const res = await post({
      prompt: 'Extend this video: continue the scene seamlessly.',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'extend',
      previousInteractionId: 'prev-interaction-with-speech-123',
      attachments: [
        { name: 'source_video.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEx' },
      ],
    })

    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.mediaUrl).toBeDefined()
    expect(callCount).toBe(2)
    // The second call must have switched to image_to_video with keyframe and sanitized continuation prompt
    const fallbackPayload = interactionCreateCalls[1]
    expect(fallbackPayload.generation_config?.video_config?.task).toBe('image_to_video')
    expect(fallbackPayload.input[0].type).toBe('image')
    expect(fallbackPayload.input[1].text).toContain('Continuing seamlessly from this final keyframe: continue the scene seamlessly.')
    expect(fallbackPayload.input[1].text).not.toContain('Extend this video:')
  })

  test('speech edit recovery: recovers asynchronously during polling from speech edit failure via keyframe image_to_video', async () => {
    let callCount = 0
    interactionsCreateImpl = async (payload: any) => {
      callCount++
      if (callCount === 1) {
        // Initial creation succeeds, but will fail during polling
        return { id: 'initial-pending-interaction', status: 'pending' }
      }
      return { id: 'fallback-interaction-polling', status: 'completed', output_video: { uri: 'https://example.test/poll-recovered.mp4' } }
    }

    interactionsGetImpl = async (id: string) => {
      if (id === 'initial-pending-interaction') {
        return {
          id,
          status: 'failed',
          error: { code: 400, message: 'The model is currently unable to process speech edits.' },
        }
      }
      return { id, status: 'completed', output_video: { uri: 'https://example.test/poll-recovered.mp4' } }
    }

    const res = await post({
      prompt: 'Extend this scene: camera zooms in.',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'extend',
      previousInteractionId: 'prev-interaction-456',
      attachments: [
        { name: 'source_video.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEx' },
      ],
    })

    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.mediaUrl).toBeDefined()
    expect(callCount).toBe(2)
    const fallbackPayload = interactionCreateCalls[1]
    expect(fallbackPayload.generation_config?.video_config?.task).toBe('image_to_video')
    expect(fallbackPayload.input[0].type).toBe('image')
    expect(fallbackPayload.input[1].text).toContain('Continuing seamlessly from this final keyframe: camera zooms in.')
  })

  test('speech edit recovery: recovers from speech edit on video edit task via first keyframe image_to_video', async () => {
    let callCount = 0
    interactionsCreateImpl = async (payload: any) => {
      callCount++
      if (callCount === 1) {
        throw new Error('UNABLE_TO_PROCESS_SPEECH_EDITS: Voice editing is not supported.')
      }
      return { id: 'edit-fallback-interaction', status: 'completed', output_video: { uri: 'https://example.test/edited.mp4' } }
    }

    const res = await post({
      prompt: 'Keep everything else the same, but add fireworks in the night sky.',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'edit',
      previousInteractionId: 'prev-edit-interaction-789',
      attachments: [
        { name: 'source_video.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEx' },
      ],
    })

    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.mediaUrl).toBeDefined()
    expect(callCount).toBe(2)
    const fallbackPayload = interactionCreateCalls[1]
    expect(fallbackPayload.generation_config?.video_config?.task).toBe('image_to_video')
    expect(fallbackPayload.input[0].type).toBe('image')
    expect(fallbackPayload.input[1].text).toContain('Synthesize video starting from this keyframe with the following visual modification: add fireworks in the night sky.')
  })

  test('Agent Interactions API: executes agent interaction with observable steps & server-side chaining', async () => {
    interactionsCreateImpl = async (payload: any) => {
      return {
        id: 'interaction-agent-turn-2',
        status: 'completed',
        output_text: 'Deep research synthesis complete with findings.',
        previous_interaction_id: payload.previous_interaction_id,
        steps: [
          { type: 'thought', thought: 'Analyzing research queries and synthesis requirements.' },
          { type: 'google_search_call', query: 'Gemini Interactions API documentation 2026' },
          { type: 'google_search_result', results: [{ title: 'Interactions API Docs', url: 'https://ai.google.dev' }] },
          { type: 'model_output', content: [{ parts: [{ text: 'Deep research synthesis complete with findings.' }] }] },
        ],
        usage: { total_tokens: 1420 },
      }
    }

    const res = await post({
      prompt: 'Synthesize the latest findings on autonomous agents',
      mode: 'agent',
      model: 'deep-research-preview-04-2026',
      previousInteractionId: 'interaction-agent-turn-1',
    })

    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.mode).toBe('agent')
    expect(json.isAgent).toBe(true)
    expect(json.text).toContain('Deep research synthesis complete')
    expect(json.interactionId).toBe('interaction-agent-turn-2')
    expect(json.previousInteractionId).toBe('interaction-agent-turn-1')
    expect(json.serverStateCached).toBe(true)
    expect(json.steps.length).toBe(4)
    expect(json.steps[0].title).toBe('Model Reasoning / Thought')
    expect(json.steps[1].title).toBe('Google Search Query')

    // Verify client initialization used Vertex AI Service Account JSON (client_secrets.json)
    const agentClientOptions = constructorCalls[constructorCalls.length - 1]
    expect(agentClientOptions.vertexai).toBe(true)
    expect(agentClientOptions.project).toBeDefined()
    expect(agentClientOptions.apiKey).toBeUndefined()

    // Verify payload sent to interactions.create
    const lastCall = interactionCreateCalls[interactionCreateCalls.length - 1]
    expect(lastCall.agent).toBe('deep-research-preview-04-2026')
    expect(lastCall.previous_interaction_id).toBe('interaction-agent-turn-1')
    expect(lastCall.store).toBe(true)
  })

  test('Agent Interactions API: auto-falls back to gemini-3.8-flash if preview agent returns 404', async () => {
    let attempts = 0
    interactionsCreateImpl = async (payload: any) => {
      attempts++
      if (attempts === 1 && payload.agent) {
        throw new Error('404 NOT_FOUND: Agent deep-research-preview-04-2026 is not provisioned for this project tier')
      }
      return {
        id: 'interaction-fallback-turn',
        status: 'completed',
        output_text: 'Standard model response via Interactions API.',
        steps: [{ type: 'thought', thought: 'Fallback reasoning.' }],
      }
    }

    const res = await post({
      prompt: 'Execute coding task',
      mode: 'agent',
      model: 'deep-research-preview-04-2026',
    })

    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.mode).toBe('agent')
    expect(json.text).toContain('Standard model response via Interactions API.')
    expect(attempts).toBe(2)
    const fallbackCall = interactionCreateCalls[interactionCreateCalls.length - 1]
    expect(fallbackCall.model).toBe('gemini-3.8-flash')
    expect(fallbackCall.agent).toBeUndefined()
  })

  test('Agent Interactions API: multimodal inputs are correctly formatted as typed parts array and not role/parts', async () => {
    interactionsCreateImpl = async () => ({
      id: 'interaction-multimodal-agent',
      status: 'completed',
      output_text: 'Analyzed multimodal document and prompt.',
      steps: [{ type: 'thought', thought: 'Multi-part examination.' }],
    })

    const res = await post({
      prompt: 'Analyze this design reference',
      mode: 'agent',
      model: 'gemini-3.8-flash-agent',
      attachments: [{
        name: 'test_image.png',
        mimeType: 'image/png',
        dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      }],
    })

    expect(res.status).toBe(200)
    const lastCall = interactionCreateCalls[interactionCreateCalls.length - 1]
    expect(Array.isArray(lastCall.input)).toBe(true)
    expect(lastCall.input[0].type).toBe('image')
    expect(lastCall.input[0].data).toBeDefined()
    expect(lastCall.input[0].parts).toBeUndefined()
    expect(lastCall.input[1].type).toBe('text')
    expect(lastCall.input[1].text).toContain('Analyze this design reference')
    expect(lastCall.model).toBe('gemini-3.8-flash')
  })
})

describe('Gemini Omni video hardening: reference dedupe, parallel takes, fallbacks', () => {
  test('two @TAGs that resolve to the same image are uploaded once and share one slot', async () => {
    // Same bytes under two different tags (e.g. the same asset saved twice).
    const DUPLICATE = { tag: 'XERATH_V2', data: XERATH.data, mimeType: 'image/png', size: 4 }
    resolverImpl = async () => ({
      references: [XERATH, DUPLICATE],
      applied: ['XERATH_V1', 'XERATH_V2'],
      missing: [],
      skipped: [],
    })

    const res = await post({
      prompt: '@XERATH_V1 stands with @XERATH_V2.',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      referenceTags: ['XERATH_V1', 'XERATH_V2'],
    })

    expect(res.status).toBe(200)
    const payload = interactionCreateCalls[0]
    // One physical image part, not two.
    expect(payload.input.filter((p: any) => p.type === 'image')).toHaveLength(1)
    const text = payload.input.find((p: any) => p.type === 'text').text
    expect(text).toContain('[# References <IMAGE_REF_0>@Image1]')
    // Both tags bind to the same (only) image slot instead of shifting later numbering.
    expect(text).toContain('XERATH_V1 <IMAGE_REF_0>')
    expect(text).toContain('XERATH_V2 <IMAGE_REF_0>')
  })

  test('extend/edit reserves the image budget from the images actually sent', async () => {
    resolverImpl = async () => ({ references: [XERATH], applied: ['XERATH_V1'], missing: [], skipped: [] })

    await post({
      prompt: 'Extend this video: @XERATH_V1 walks in.',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'extend',
      referenceTags: ['XERATH_V1'],
      attachments: [
        { name: 'clip.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEx' },
        { name: 'character.png', kind: 'Image', mimeType: 'image/png', dataUrl: 'data:image/png;base64,SU1H' },
      ],
    })

    // Omni cap (10) minus the single attached user image.
    expect(resolverCalls[0].options.limit).toBe(9)
  })

  test('parallel take 2 with clip bytes uses VIDEO_0 source declaration, not PREVIOUS_VIDEO', async () => {
    await post({
      prompt: 'Make the sky blue.',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'edit',
      previousInteractionId: 'prev-interaction-456',
      outputCount: 2,
      attachments: [
        { name: 'source.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VklERU8=' },
      ],
    })

    expect(interactionCreateCalls.length).toBe(2)
    const payload = interactionCreateCalls[1]
    expect(payload.previous_interaction_id).toBeUndefined()
    expect(payload.input.map((p: any) => p.type)).toEqual(['video', 'text'])
    expect(payload.input[0].name).toBe('Video1')
    const text = payload.input[1].text
    expect(text).toContain('Use Video1 as the source video to edit.')
    expect(text).not.toContain('<PREVIOUS_VIDEO>')
    expect(text).not.toContain("previous turn's video")
    expect(payload.generation_config.video_config.task).toBe('edit')
  })

  test('parallel take 2 keeps @TAG bindings in the keyframe image fallback', async () => {
    resolverImpl = async () => ({ references: [XERATH], applied: ['XERATH_V1'], missing: [], skipped: [] })

    await post({
      prompt: 'Extend this video: @XERATH_V1 enters.',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'extend',
      previousInteractionId: 'prev-interaction-123',
      outputCount: 2,
      referenceTags: ['XERATH_V1'],
      attachments: [
        { name: 'keyframe.png', kind: 'Image', mimeType: 'image/png', dataUrl: 'data:image/png;base64,S0VZ' },
      ],
    })

    expect(interactionCreateCalls.length).toBe(2)
    const payload = interactionCreateCalls[1]
    expect(payload.previous_interaction_id).toBeUndefined()
    expect(payload.input.map((p: any) => p.type)).toEqual(['image', 'image', 'text'])
    const text = payload.input[2].text
    // Take 2 must carry a bound prompt for the image-only payload, not the
    // previous-interaction prompt (no previous_interaction_id is sent here).
    expect(text).toContain('XERATH_V1 <IMAGE_REF_')
    expect(text).toContain('[# References <IMAGE_REF_0>')
    expect(text).not.toContain('@XERATH_V1')
    expect(text).not.toContain('<PREVIOUS_VIDEO>')
    expect(text).not.toContain("previous turn's video")
  })

  test('async polling speech-edit fallback keeps reference images and bindings', async () => {
    let callCount = 0
    interactionsCreateImpl = async () => {
      callCount++
      if (callCount === 1) return { id: 'initial-pending-interaction', status: 'pending' }
      return { id: 'polling-ref-fallback', status: 'completed', output_video: { uri: 'https://example.test/poll-refs.mp4' } }
    }
    interactionsGetImpl = async (id: string) =>
      id === 'initial-pending-interaction'
        ? { id, status: 'failed', error: { code: 400, message: 'The model is currently unable to process speech edits.' } }
        : { id, status: 'completed', output_video: { uri: 'https://example.test/poll-refs.mp4' } }
    resolverImpl = async () => ({ references: [XERATH], applied: ['XERATH_V1'], missing: [], skipped: [] })

    const res = await post({
      prompt: 'Extend this scene: @XERATH_V1 arrives.',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'extend',
      previousInteractionId: 'prev-interaction-456',
      referenceTags: ['XERATH_V1'],
      attachments: [
        { name: 'source_video.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEx' },
        { name: 'extra.png', kind: 'Image', mimeType: 'image/png', dataUrl: 'data:image/png;base64,SU1H' },
      ],
    })

    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.mediaUrl).toBeDefined()
    expect(callCount).toBe(2)
    const fallbackPayload = interactionCreateCalls[1]
    expect(fallbackPayload.generation_config?.video_config?.task).toBe('image_to_video')
    // The extracted keyframe is Image1; the user image and tagged reference survive after it.
    expect(fallbackPayload.input.filter((p: any) => p.type === 'image')).toHaveLength(3)
    const text = fallbackPayload.input.find((p: any) => p.type === 'text').text
    expect(text).toContain('[# Sources <FIRST_FRAME>@Image1]')
    expect(text).toContain('[# References <IMAGE_REF_0>@Image2 <IMAGE_REF_1>@Image3]')
    expect(text).toContain('XERATH_V1 <IMAGE_REF_1>')
  })

  test('interpolation declares FIRST/LAST when the prompt does not already name them', async () => {
    const res = await post({
      prompt: 'A slow dolly past the empty throne.',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'interpolate',
      attachments: [
        { name: 'first_frame.png', kind: 'Image', mimeType: 'image/png', dataUrl: 'data:image/png;base64,RklSU1Q=' },
        { name: 'last_frame.png', kind: 'Image', mimeType: 'image/png', dataUrl: 'data:image/png;base64,TEFTVA==' },
      ],
    })

    expect(res.status).toBe(200)
    const text = interactionCreateCalls[0].input[2].text
    expect(text.startsWith('[# Sources <FIRST_FRAME>@Image1 <LAST_FRAME>@Image2] ')).toBe(true)
    expect(text).toContain('<FIRST_FRAME> <LAST_FRAME> A slow dolly past the empty throne.')
    expect(interactionCreateCalls[0].generation_config.video_config.task).toBe('image_to_video')
  })

  test('reports the model that actually rendered the video', async () => {
    interactionsCreateImpl = async () => ({
      id: 'alias-interaction',
      status: 'completed',
      model: 'gemini-omni-flash-preview',
      output_video: { uri: 'https://example.test/alias.mp4' },
    })

    const res = await post({
      prompt: 'A quiet sunrise over the harbor.',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
    })

    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.model).toBe('gemini-omni-flash-preview')
    expect(data.text).toContain('**Model:** gemini-omni-flash-preview')
  })

  test('media items carry a per-output interaction id and chainability flag', async () => {
    interactionsCreateImpl = async () => ({
      id: 'chain-me',
      status: 'completed',
      output_video: { uri: 'https://example.test/chain.mp4' },
    })

    const stored = await (await post({ prompt: 'Two suns rise.', mode: 'video', model: 'gemini-omni-1.1-flash-preview' })).json()
    expect(stored.mediaItems[0].interactionId).toBe('chain-me')
    expect(stored.mediaItems[0].takeIndex).toBe(0)
    expect(stored.mediaItems[0].chainable).toBe(true)
  })

  test('edit rejects a source clip longer than the documented limit before calling the model', async () => {
    sourceDurationImpl = async () => 12.4

    const res = await post({
      prompt: 'Keep everything else the same, but add fireworks in the sky.',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'edit',
      attachments: [
        { name: 'source.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEx' },
      ],
    })

    expect(res.status).toBe(400)
    const data = await res.json()
    expect(data.error).toContain('12.4s')
    expect(data.error).toContain('10s')
    expect(data.error).toContain('Trim')
    expect(data.sourceVideoSeconds).toBe(12.4)
    expect(data.maxSourceVideoSeconds).toBe(10)
    expect(interactionCreateCalls).toHaveLength(0)
  })

  test('edit rejects a source clip shorter than the documented minimum', async () => {
    sourceDurationImpl = async () => 0.4

    const res = await post({
      prompt: 'Keep everything else the same, but add a title card.',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'edit',
      attachments: [
        { name: 'source.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEx' },
      ],
    })

    expect(res.status).toBe(400)
    const data = await res.json()
    expect(data.error).toContain('at least 1s')
    expect(interactionCreateCalls).toHaveLength(0)
  })

  test('edit sends the measured clip length and documented limit to the model', async () => {
    sourceDurationImpl = async () => 8.24

    const res = await post({
      prompt: 'Keep everything else the same, but add drifting embers.',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'edit',
      attachments: [
        { name: 'source.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEx' },
      ],
    })

    expect(res.status).toBe(200)
    const text = interactionCreateCalls[0].input.find((part: any) => part.type === 'text').text
    expect(text).toContain('Use Video1 as the source video to edit (8.2s, documented limit 10s).')
    expect(text).toContain('Edit only that clip;')
  })

  test('extend rejects an over-long source clip and states the limit', async () => {
    sourceDurationImpl = async () => 15

    const res = await post({
      prompt: 'Continue the scene as the camera pulls back.',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'extend',
      attachments: [
        { name: 'source.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEx' },
      ],
    })

    expect(res.status).toBe(400)
    const data = await res.json()
    expect(data.error).toContain('15.0s')
    expect(data.error).toContain('extend')
    expect(interactionCreateCalls).toHaveLength(0)
  })

  test('gemini-omni-1.2-flash supports 15s duration, delivery=uri, and 15s source video ceiling for edit/extend', async () => {
    sourceDurationImpl = async () => 14.5

    const res = await post({
      prompt: 'Extend this video: continue the mountain flight at dusk.',
      mode: 'video',
      model: 'gemini-omni-1.2-flash',
      task: 'extend',
      duration: '15s',
      delivery: 'uri',
      resolution: '1080p',
      attachments: [
        { name: 'source.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEx' },
      ],
    })

    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.model).toBe('gemini-omni-1.2-flash')
    expect(data.duration).toBe('10s') // clamped to 10s because task === 'extend'
    expect(data.delivery).toBe('uri')

    const payload = interactionCreateCalls[0]
    expect(payload.model).toBe('gemini-omni-1.2-flash')
    expect(payload.response_format?.duration).toBe('10s')
    expect(payload.response_format?.delivery).toBe('uri')
    const text = payload.input.find((part: any) => part.type === 'text').text
    expect(text).toContain('documented limit 15s')
  })

  test('gemini-omni-1.2-flash allows 15s duration for text_to_video and caps video references to 1 when duration is 11s-15s', async () => {
    const res = await post({
      prompt: 'A cinematic tracking shot following a marble on a chain reaction track.',
      mode: 'video',
      model: 'gemini-omni-1.2-flash',
      task: 'reference_to_video',
      duration: '15s',
      attachments: [
        { name: 'ref1.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEx' },
        { name: 'ref2.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEy' },
      ],
    })

    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.duration).toBe('15s')
    const payload = interactionCreateCalls[0]
    expect(payload.model).toBe('gemini-omni-1.2-flash')
    expect(payload.response_format?.duration).toBe('15s')
    // Videos from 11s to 15s support at most 1 reference video
    expect(payload.input.filter((p: any) => p.type === 'video')).toHaveLength(1)
  })

  test('preserves accurate MIME types (image/jpeg, image/webp, video/webm) and inline dataUrl when uploadUrl is a remote Bunny /uploads/ URL', async () => {
    const res = await post({
      prompt: 'Combine the character and environment with the reference motion.',
      mode: 'video',
      model: 'gemini-omni-1.2-flash',
      task: 'reference_to_video',
      duration: '8s',
      resolution: '1080p',
      aspectRatio: '16:9',
      attachments: [
        {
          name: 'motion.webm',
          kind: 'Video',
          mimeType: 'application/octet-stream',
          uploadUrl: 'https://gemini-ideas.b-cdn.net/gemini/projects/proj-1/uploads/motion.webm?token=1',
          dataUrl: 'data:video/webm;base64,V0VCTQ==',
        },
        {
          name: 'hero.jpg',
          kind: 'Image',
          mimeType: '',
          uploadUrl: 'https://gemini-ideas.b-cdn.net/gemini/projects/proj-1/uploads/hero.jpg',
          dataUrl: 'data:image/jpeg;base64,SlBFRw==',
        },
        {
          name: 'scene.webp',
          kind: 'Image',
          mimeType: 'image/webp',
          uploadUrl: 'https://gemini-ideas.b-cdn.net/gemini/projects/proj-1/uploads/scene.webp',
          dataUrl: 'data:image/webp;base64,V0VCUA==',
        },
      ],
    })

    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.mode).toBe('video')
    expect(data.task).toBe('reference_to_video')
    expect(data.duration).toBe('8s')
    expect(data.resolution).toBe('1080p')
    expect(data.aspectRatio).toBe('16:9')
    expect(data.model).toBe('gemini-omni-1.2-flash')

    const payload = interactionCreateCalls[0]
    const videoParts = payload.input.filter((p: any) => p.type === 'video')
    const imageParts = payload.input.filter((p: any) => p.type === 'image')
    expect(videoParts).toHaveLength(1)
    expect(videoParts[0]).toEqual({ type: 'video', data: 'V0VCTQ==', mime_type: 'video/webm', name: 'Video1' })
    expect(imageParts).toHaveLength(2)
    expect(imageParts[0]).toEqual({ type: 'image', data: 'SlBFRw==', mime_type: 'image/jpeg' })
    expect(imageParts[1]).toEqual({ type: 'image', data: 'V0VCUA==', mime_type: 'image/webp' })
  })

  test('speech-edit fallback binds direct user reference photos at Image2+ with keyframe at Image1 even without @TAG mentions', async () => {
    let call = 0
    interactionsCreateImpl = async (payload: any) => {
      call++
      if (call === 1) {
        const err: any = new Error('The model is currently unable to process speech edits.')
        err.status = 400
        throw err
      }
      return {
        id: `inter-fallback-${call}`,
        model: payload.model,
        status: 'completed',
        output_video: { data: Buffer.from('fake-mp4').toString('base64') },
      }
    }

    const res = await post({
      prompt: 'Extend this video: the hero walks into the room.',
      mode: 'video',
      model: 'gemini-omni-1.2-flash',
      task: 'extend',
      attachments: [
        { name: 'source.mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VkEx' },
        { name: 'hero.jpg', kind: 'Image', mimeType: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,SEVSTw==' },
        { name: 'last_frame.png', kind: 'Image', mimeType: 'image/png', dataUrl: 'data:image/png;base64,TEFTVA==' },
      ],
    })

    expect(res.status).toBe(200)
    expect(interactionCreateCalls).toHaveLength(2)
    const fallbackPayload = interactionCreateCalls[1]
    const imageParts = fallbackPayload.input.filter((p: any) => p.type === 'image')
    // Keyframe is guaranteed at Image1, user reference image follows at Image2
    expect(imageParts).toHaveLength(2)
    expect(imageParts[0].data).toBe('TEFTVA==')
    expect(imageParts[1].data).toBe('SEVSTw==')
    expect(imageParts[1].mime_type).toBe('image/jpeg')

    const text = fallbackPayload.input.find((p: any) => p.type === 'text').text
    expect(text).toContain('[# Sources <FIRST_FRAME>@Image1]')
    expect(text).toContain('[# References <IMAGE_REF_0>@Image2]')
    expect(text).toContain('Use Image1 as the starting frame.')
    expect(text).toContain('Use Image2 as a visual and character reference.')
  })

  test('auto-detects edit task when video + image are attached with "Keep everything else the same" even if client sent reference_to_video', async () => {
    const res = await post({
      prompt: 'Keep everything else the same, but replace the man in video as in image',
      mode: 'video',
      model: 'gemini-omni-1.2-flash',
      task: 'reference_to_video',
      duration: '10s',
      attachments: [
        { name: 'download (6).mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,VklERU8=' },
        { name: 'Warm Studio Portrait.png', kind: 'Image', mimeType: 'image/png', dataUrl: 'data:image/png;base64,SU1BR0U=' },
      ],
    })

    expect(res.status).toBe(200)
    const payload = interactionCreateCalls[0]
    expect(payload.generation_config?.video_config?.task).toBe('edit')
    expect(payload.response_format?.duration).toBeUndefined()
    expect(payload.response_format?.aspect_ratio).toBeUndefined()
    expect(payload.input.map((p: any) => p.type)).toEqual(['video', 'image', 'text'])
    const text = payload.input[2].text
    expect(text).toContain('[# Sources <VIDEO_0>@Video1]')
    expect(text).toContain('[# References <IMAGE_REF_0>@Image1]')
    expect(text).toContain('Use Video1 as the source video to edit')
    expect(text).not.toContain('Do not use it as a source for video editing')
    expect(text).toContain('Use Image1 (<IMAGE_REF_0>) as the exact visual reference')
  })

  test('edits a speech MP4 video by stripping audio for Vertex AI edit and losslessly restoring the original audio track', async () => {
    hasMp4AudioTrackImpl = () => true
    stripAudioImpl = async () => 'U0lMRU5UX1ZJREVfQllURVM='
    let restoredFromSource = ''
    restoreAudioImpl = async (_edited, src) => {
      restoredFromSource = src
      return Buffer.from('MUXED_WITH_ORIGINAL_VOICE')
    }
    interactionsCreateImpl = async () => ({
      id: 'interaction-speech-edit-1',
      status: 'completed',
      output_video: { data: Buffer.from('EDITED_SILENT_VIDEO').toString('base64') },
    })

    const res = await post({
      prompt:
        'Keep everything else the same, but can replace the man in video as in ref video given , just swap the face nothing else\nnothing more that same env , nothing chnage no audio chnages only face swap , no depth mask\nstrict rules no voice chnage keep same voice not changes',
      mode: 'video',
      model: 'gemini-omni-1.1-flash-preview',
      task: 'edit',
      attachments: [
        { name: '1114 (2).mp4', kind: 'Video', mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,T1JJR19WSURfV0lUSF9WT0lDRQ==' },
        { name: 'Warm Studio Portrait.png', kind: 'Image', mimeType: 'image/png', dataUrl: 'data:image/png;base64,SU1BR0U=' },
      ],
    })

    expect(res.status).toBe(200)
    expect(interactionCreateCalls).toHaveLength(1)
    const payload = interactionCreateCalls[0]
    expect(payload.generation_config?.video_config?.task).toBe('edit')
    expect(payload.input[0].type).toBe('video')
    expect(payload.input[0].data).toBe('U0lMRU5UX1ZJREVfQllURVM=')
    expect(payload.input[1].type).toBe('image')
    const text = payload.input[2].text
    expect(text).toContain('as in reference image <IMAGE_REF_0>')
    expect(text).not.toContain('no voice chnage')
    expect(text).not.toContain('no audio chnages')
    expect(restoredFromSource).toBe('T1JJR19WSURfV0lUSF9WT0lDRQ==')
    expect(Buffer.from(bunnyUploadCalls[0].bytes).toString()).toBe('MUXED_WITH_ORIGINAL_VOICE')
  })

  test('multiple direct user reference images bind all <IMAGE_REF_n> slots as references (never <FIRST_FRAME>) even if task=image_to_video was sent', async () => {
    interactionCreateCalls.length = 0
    resolverCalls.length = 0

    const res = await post({
      prompt: 'The man holds the cat in a warm living room with @Image1 and @Image2.',
      mode: 'video',
      model: 'gemini-omni-1.2-flash',
      task: 'image_to_video',
      referenceTags: ['IMAGE1', 'IMAGE2'],
      attachments: [
        { name: 'cat_portrait.png', kind: 'Image', mimeType: 'image/png', dataUrl: 'data:image/png;base64,Q0FU' },
        { name: 'Warm Studio Portrait.png', kind: 'Image', mimeType: 'image/png', dataUrl: 'data:image/png;base64,TUFOTg==' },
      ],
    })

    expect(res.status).toBe(200)
    // Positional @Image1 / @Image2 are bound to the 2 attached direct images, not looked up in Convex
    expect(resolverCalls).toHaveLength(0)

    const payload = interactionCreateCalls[0]
    expect(payload.generation_config?.video_config?.task).toBe('reference_to_video')
    expect(payload.input.map((p: any) => p.type)).toEqual(['image', 'image', 'text'])
    expect(payload.input[0].data).toBe('Q0FU')
    expect(payload.input[1].data).toBe('TUFOTg==')
    const text = payload.input[2].text
    expect(text.startsWith('[# References <IMAGE_REF_0>@Image1 <IMAGE_REF_1>@Image2]')).toBe(true)
    expect(text).not.toContain('<FIRST_FRAME>')
    expect(text).toContain('Image1 <IMAGE_REF_0> and Image2 <IMAGE_REF_1>')
    expect(text).toContain('Image1 = "cat portrait" (<IMAGE_REF_0>)')
    expect(text).toContain('Image2 = "Warm Studio Portrait" (<IMAGE_REF_1>)')
  })

  test('image mode sends multiple direct reference images and multiple @TAG references with accurate MIME types and role mapping', async () => {
    generateContentCalls.length = 0
    resolverCalls.length = 0
    generatedParts = [{ inlineData: { mimeType: 'image/png', data: 'AQID' } }]
    const SECOND_REF = { tag: 'ENV_TEMPLE', label: 'Ancient Temple', mimeType: 'image/webp', data: 'VEVNUExF', size: 6 }
    resolverImpl = async () => ({
      references: [XERATH, SECOND_REF],
      applied: ['XERATH_V1', 'ENV_TEMPLE'],
      missing: [],
      skipped: [],
    })

    const res = await post({
      prompt: '@XERATH_V1 stands inside @ENV_TEMPLE holding the sword and shield from @Image1 and @Image2',
      mode: 'image',
      model: 'gemini-nano-banana-2.1',
      aspectRatio: '16:9',
      imageSize: '2K',
      referenceTags: ['IMAGE1', 'IMAGE2', 'XERATH_V1', 'ENV_TEMPLE'],
      attachments: [
        { name: 'sword.jpg', kind: 'Image', mimeType: '', dataUrl: 'data:image/jpeg;base64,U1dPUkQ=' },
        { name: 'shield.webp', kind: 'Image', mimeType: 'application/octet-stream', dataUrl: 'data:image/webp;base64,U0hJRUxE' },
      ],
    })

    expect(res.status).toBe(200)
    // Positional IMAGE1/IMAGE2 filtered out; only XERATH_V1 and ENV_TEMPLE queried in Convex
    expect(resolverCalls[0].tags).toEqual(['XERATH_V1', 'ENV_TEMPLE'])
    expect(resolverCalls[0].options.limit).toBe(12)

    const contents = generateContentCalls[0].contents
    expect(contents[0]).toBe('Input reference image 1 (sword.jpg):')
    expect(contents[1]).toEqual({ inlineData: { mimeType: 'image/jpeg', data: 'U1dPUkQ=' } })
    expect(contents[2]).toBe('Input reference image 2 (shield.webp):')
    expect(contents[3]).toEqual({ inlineData: { mimeType: 'image/webp', data: 'U0hJRUxE' } })
    expect(contents[4]).toBe('Reference image 1 for @XERATH_V1 (Emperor):')
    expect(contents[5]).toEqual({ inlineData: { mimeType: 'image/png', data: 'UkVGMQ==' } })
    expect(contents[6]).toBe('Reference image 2 for @ENV_TEMPLE (Ancient Temple):')
    expect(contents[7]).toEqual({ inlineData: { mimeType: 'image/webp', data: 'VEVNUExF' } })
    expect(contents[8]).toContain('All 2 attached input images are visual references.')
    expect(contents[8]).toContain('Image1 = "sword"')
    expect(contents[8]).toContain('Image2 = "shield"')
    expect(contents[8]).toContain('@XERATH_V1 = reference image 1; @ENV_TEMPLE = reference image 2')
    expect(contents[8]).not.toContain('primary input image')
  })
})



