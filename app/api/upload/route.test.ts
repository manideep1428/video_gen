import { describe, expect, mock, test, beforeEach } from 'bun:test'

// ---- Mocks: capture Convex reference writes and Bunny uploads (no network) ----
const bunnyUploadCalls: Array<{ fileName: string; projectId?: string }> = []
const convexSaveBunnyCalls: Array<Record<string, unknown>> = []
const convexSaveCalls: Array<Record<string, unknown>> = []

// A 1x1 transparent PNG.
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg=='

mock.module('@/lib/bunny-storage', () => ({
  uploadUploadedFile: async (bytes: Uint8Array, fileName: string, contentType: string, options?: { projectId?: string }) => {
    bunnyUploadCalls.push({ fileName, projectId: options?.projectId })
    return {
      path: `gemini/projects/${options?.projectId ?? 'shared'}/uploads/2026/10/15/${fileName}`,
      url: `https://cdn.example.test/gemini/projects/${options?.projectId ?? 'shared'}/uploads/2026/10/15/${fileName}`,
      checksum: 'C'.repeat(64),
      size: bytes.byteLength,
    }
  },
}))

const mutations: Record<string, (args: any) => Promise<any>> = {
  'references:saveBunny': async (args) => {
    convexSaveBunnyCalls.push(args)
    return { tag: args.tag, replaced: false }
  },
  'references:save': async (args) => {
    convexSaveCalls.push(args)
    return { tag: args.tag, replaced: false }
  },
  'references:generateUploadUrl': async () => 'https://convex.example.test/upload',
}

// The generated `api` is a Proxy with no enumerable keys, so references cannot be
// identified at runtime. Mock it with tagged objects the client below can match.
mock.module('@/convex/_generated/api', () => ({
  api: {
    references: {
      saveBunny: { __name: 'references:saveBunny' },
      save: { __name: 'references:save' },
      generateUploadUrl: { __name: 'references:generateUploadUrl' },
    },
  },
}))

mock.module('convex/browser', () => ({
  ConvexHttpClient: class {
    mutation(reference: any, args: any) {
      const handler = mutations[reference?.__name]
      if (!handler) throw new Error(`Unexpected mutation: ${String(reference?.__name)}`)
      return handler(args)
    }
  },
}))

process.env.NEXT_PUBLIC_CONVEX_URL ||= 'https://convex.example.test'

const { POST } = await import('./route')

function uploadRequest(fields: Record<string, string>) {
  const form = new FormData()
  for (const [key, value] of Object.entries(fields)) form.append(key, value)
  // A real Blob so `file.arrayBuffer()` works.
  const bytes = Uint8Array.from(atob(PNG_BASE64), (c) => c.charCodeAt(0))
  form.set('file', new Blob([bytes], { type: 'image/png' }), '@XERATH_V1.png')
  return new Request('http://localhost/api/upload', { method: 'POST', body: form })
}

describe('/api/upload reference sync guard', () => {
  beforeEach(() => {
    bunnyUploadCalls.length = 0
    convexSaveBunnyCalls.length = 0
    convexSaveCalls.length = 0
  })

  test('writes the Convex reference exactly once when the route owns the write', async () => {
    const res = await POST(
      uploadRequest({ mode: 'image', chatId: 'proj-alpha', projectId: 'proj-alpha' })
    )
    expect(res.status).toBe(200)

    const data = await res.json()
    expect(data.provider).toBe('bunny')
    expect(data.tag).toBe('XERATH_V1')

    // The filename carries @TAG, so the server must save the reference itself.
    expect(convexSaveBunnyCalls).toHaveLength(1)
    expect(convexSaveBunnyCalls[0].projectId).toBe('proj-alpha')
    expect(convexSaveBunnyCalls[0].tag).toBe('XERATH_V1')
  })

  test('does NOT write the Convex reference when the caller already owns it', async () => {
    const res = await POST(
      uploadRequest({
        mode: 'image',
        chatId: 'references',
        projectId: 'proj-alpha',
        skipReferenceSync: 'true',
      })
    )
    expect(res.status).toBe(200)

    const data = await res.json()
    // The upload still happens and the URL is returned for the caller to record.
    expect(data.provider).toBe('bunny')
    expect(data.url).toContain('proj-alpha')
    expect(bunnyUploadCalls).toHaveLength(1)
    expect(bunnyUploadCalls[0].projectId).toBe('proj-alpha')

    // The reference row is NOT written twice by this route.
    expect(convexSaveBunnyCalls).toHaveLength(0)
    expect(convexSaveCalls).toHaveLength(0)
  })

  test('namespaces the Bunny object under the sending project', async () => {
    await POST(uploadRequest({ mode: 'image', chatId: 'proj-beta', projectId: 'proj-beta' }))
    await POST(uploadRequest({ mode: 'image', chatId: 'proj-gamma', projectId: 'proj-gamma' }))

    expect(bunnyUploadCalls.map((c) => c.projectId)).toEqual(['proj-beta', 'proj-gamma'])
    // Different projects must land in different Bunny folders.
    expect(bunnyUploadCalls[0].projectId).not.toBe(bunnyUploadCalls[1].projectId)
  })
})
