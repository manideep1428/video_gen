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
}))

mock.module('@/lib/bunny-storage', () => ({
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
})

describe('/api/chat reference tags — image models', () => {
  test('sends the primary image, then labeled reference images, then the tagged prompt', async () => {
    resolverImpl = async () => ({ references: [XERATH], applied: ['XERATH_V1'], missing: ['OFFICER_V1'], skipped: [] })

    const res = await post({
      prompt: '@xerath_v1 seated on the throne, @OFFICER_V1 bowing',
      mode: 'image',
      model: 'gemini-3.1-flash-image',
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
    expect(generateContentCalls[0].model).toBe('gemini-3.1-flash-image')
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
    await post({ prompt: 'A concrete villa at dusk', mode: 'image', model: 'gemini-3.1-flash-image', aspectRatio: '1:1' })
    expect(resolverCalls[0].tags).toEqual([])
    expect(generateContentCalls[0].contents).toEqual(['A concrete villa at dusk (Aspect ratio: 1:1, Target resolution: 1K)'])
  })

  test('stores generated image bytes in Bunny and returns Bunny media metadata', async () => {
    const generated = Buffer.from('generated-png-bytes')
    generatedParts = [{ inlineData: { data: generated.toString('base64') } }, { text: 'rendered' }]
    const response = await post({ prompt: 'Generate a reference plate', mode: 'image', model: 'gemini-3.1-flash-image' })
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
      model: 'gemini-3.1-flash-image',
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
    const res = await post({ prompt: '@XERATH_V1 portrait', mode: 'image', model: 'gemini-3.1-flash-image', referenceTags: ['XERATH_V1'] })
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
    expect(payload.input[4].text.startsWith('[# Sources <VIDEO_0>@Video1 <VIDEO_1>@Video2 <VIDEO_2>@Video3] [# References <IMAGE_REF_0>@Image1]')).toBe(true)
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
        '[# Sources <VIDEO_0>@Video1 <VIDEO_1>@Video2 <VIDEO_2>@Video3] [# References <IMAGE_REF_0>@Image1 <IMAGE_REF_1>@Image2]'
      )
    ).toBe(true)
    expect(payload.input[5].text).toContain(
      'Use Image1 through Image2 as visual and character references.'
    )
    expect(payload.generation_config?.video_config?.task).toBe('reference_to_video')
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
    await post({ prompt: 'A watercolor sunset over mountains', mode: 'image', model: 'gemini-3.1-flash-image' })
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
      model: 'gemini-3.1-flash-image',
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
      model: 'gemini-3.1-flash-image',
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

  test('extend task with previousInteractionId sends only text directive without video binary or image references', async () => {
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
    // Must NOT contain video part or image reference parts in input
    if (Array.isArray(payload.input)) {
      expect(payload.input.some((p: any) => p.type === 'video')).toBe(false)
      expect(payload.input.some((p: any) => p.type === 'image')).toBe(false)
      const textPart = payload.input.find((p: any) => p.type === 'text')
      expect(textPart?.text).toContain('Continue the scene seamlessly with @XERATH_V1')
    } else {
      expect(typeof payload.input).toBe('string')
      expect(payload.input).toContain('Continue the scene seamlessly with @XERATH_V1')
    }
  })

  test('extend task without previousInteractionId sends only single video and no reference images', async () => {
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
    expect(payload.generation_config?.video_config?.task).toBe('extend')
    // Vertex AI restriction: aspect_ratio must strictly not be set in response_format for extend task
    expect(payload.response_format?.aspect_ratio).toBeUndefined()
    expect(payload.input.length).toBe(2)
    expect(payload.input[0].type).toBe('video')
    expect(payload.input[1].type).toBe('text')
    // Reference images must not be in input
    expect(payload.input.some((p: any) => p.type === 'image')).toBe(false)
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
})

