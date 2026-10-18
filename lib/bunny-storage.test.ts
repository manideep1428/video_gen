import { describe, expect, test } from 'bun:test'
import {
  bunnyPathFromPublicUrl,
  bunnyPublicUrl,
  deleteFromBunny,
  getBunnyStorageConfig,
  generatedImagePath,
  generatedPrefix,
  generatedVideoPath,
  normalizeBunnyPath,
  uploadedFilePath,
  uploadsPrefix,
  uploadToBunny,
  uploadUploadedFile,
  type BunnyStorageConfig,
} from './bunny-storage'

const config: BunnyStorageConfig = {
  storageZone: 'studio-zone',
  accessKey: 'test-secret',
  storageHostname: 'ny.storage.bunnycdn.com',
  pullZoneUrl: 'https://studio-cdn.example.test/media',
}

describe('Bunny configuration and paths', () => {
  test('reads and normalizes configuration', () => {
    expect(
      getBunnyStorageConfig({
        BUNNY_STORAGE_ZONE: ' zone ',
        BUNNY_STORAGE_ACCESS_KEY: ' key ',
        BUNNY_PULL_ZONE_URL: 'https://cdn.example.test/',
        BUNNY_STORAGE_HOSTNAME: 'https://uk.storage.bunnycdn.com/',
      } as NodeJS.ProcessEnv)
    ).toEqual({
      storageZone: 'zone',
      accessKey: 'key',
      pullZoneUrl: 'https://cdn.example.test',
      storageHostname: 'uk.storage.bunnycdn.com',
    })
  })

  test('requires credentials and official HTTPS hostnames', () => {
    expect(() => getBunnyStorageConfig({})).toThrow('not configured')
    expect(() =>
      getBunnyStorageConfig({
        BUNNY_STORAGE_ZONE: 'z',
        BUNNY_STORAGE_ACCESS_KEY: 'k',
        BUNNY_PULL_ZONE_URL: 'http://cdn.example.test',
      } as NodeJS.ProcessEnv)
    ).toThrow('must use HTTPS')
    expect(() =>
      getBunnyStorageConfig({
        BUNNY_STORAGE_ZONE: 'z',
        BUNNY_STORAGE_ACCESS_KEY: 'k',
        BUNNY_PULL_ZONE_URL: 'https://cdn.example.test',
        BUNNY_STORAGE_HOSTNAME: 'attacker.example.test',
      } as NodeJS.ProcessEnv)
    ).toThrow('official Bunny')
  })

  test('normalizes safe paths and rejects traversal', () => {
    expect(normalizeBunnyPath('/gemini/generated/a.png/')).toBe('gemini/generated/a.png')
    for (const bad of ['', '../secret', 'x/../secret', 'x\\secret', 'x?a=1', 'x//y']) {
      expect(() => normalizeBunnyPath(bad)).toThrow('Invalid Bunny object path')
    }
  })

  test('builds and parses pull-zone URLs including a base path', () => {
    const url = bunnyPublicUrl('gemini/generated/my image.png', config)
    expect(url).toBe('https://studio-cdn.example.test/media/gemini/generated/my%20image.png')
    expect(bunnyPathFromPublicUrl(url, config)).toBe('gemini/generated/my image.png')
    expect(bunnyPathFromPublicUrl('https://evil.example.test/media/gemini/a.png', config)).toBeNull()
    expect(bunnyPathFromPublicUrl('https://studio-cdn.example.test/other/a.png', config)).toBeNull()
  })
})

describe('Bunny HTTP requests', () => {
  test('uploads raw bytes with access key and uppercase SHA256 checksum', async () => {
    const calls: Array<{ input: string; init: RequestInit }> = []
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ input: String(input), init: init ?? {} })
      return new Response('', { status: 201 })
    }) as typeof fetch
    const bytes = new TextEncoder().encode('hello')
    const result = await uploadToBunny(bytes, 'gemini/generated/test.png', 'image/png', { config, fetchImpl })

    expect(calls).toHaveLength(1)
    expect(calls[0].input).toBe('https://ny.storage.bunnycdn.com/studio-zone/gemini/generated/test.png')
    expect(calls[0].init.method).toBe('PUT')
    expect(calls[0].init.headers).toEqual({
      AccessKey: 'test-secret',
      'Content-Type': 'image/png',
      Checksum: '2CF24DBA5FB0A30E26E83B2AC5B9E29E1B161E5C1FA7425E73043362938B9824',
    })
    expect(new Uint8Array(calls[0].init.body as ArrayBufferLike)).toEqual(bytes)
    expect(result).toEqual({
      path: 'gemini/generated/test.png',
      url: 'https://studio-cdn.example.test/media/gemini/generated/test.png',
      checksum: '2CF24DBA5FB0A30E26E83B2AC5B9E29E1B161E5C1FA7425E73043362938B9824',
      size: 5,
    })
  })

  test('deletes by canonical path and treats 404 as already deleted', async () => {
    const calls: string[] = []
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push(`${init?.method} ${String(input)}`)
      return new Response('', { status: 404 })
    }) as typeof fetch
    await deleteFromBunny('gemini/generated/test.png', { config, fetchImpl })
    expect(calls).toEqual(['DELETE https://ny.storage.bunnycdn.com/studio-zone/gemini/generated/test.png'])
  })

  test('surfaces upload and delete failures without leaking the access key', async () => {
    const uploadFetch = (async () => new Response('bad region', { status: 401 })) as typeof fetch
    await expect(uploadToBunny(new Uint8Array([1]), 'x/a.png', 'image/png', { config, fetchImpl: uploadFetch })).rejects.toThrow(
      'Bunny upload failed (HTTP 401): bad region'
    )
    const deleteFetch = (async () => new Response('blocked', { status: 500 })) as typeof fetch
    await expect(deleteFromBunny('x/a.png', { config, fetchImpl: deleteFetch })).rejects.toThrow('Bunny delete failed (HTTP 500): blocked')
  })

  test('uploads generated video and uploaded file with proper paths', async () => {
    const fetchImpl = (async () => new Response('', { status: 201 })) as typeof fetch
    const { uploadGeneratedVideo, uploadUploadedFile } = await import('./bunny-storage')

    const videoRes = await uploadGeneratedVideo(new Uint8Array([1, 2, 3]), 'video/mp4', { config, fetchImpl })
    expect(videoRes.path).toMatch(/^gemini\/generated\/\d{4}\/\d{2}\/\d{2}\/.+\.mp4$/)
    expect(videoRes.url).toContain('.mp4')

    const fileRes = await uploadUploadedFile(new Uint8Array([4, 5, 6]), 'my test image.jpeg', 'image/jpeg', { config, fetchImpl })
    expect(fileRes.path).toMatch(/^gemini\/uploads\/\d{4}\/\d{2}\/\d{2}\/.+my_test_image\.jpeg$/)
    expect(fileRes.url).toContain('gemini/uploads')
  })

  test('namespaces upload and generated paths per project so projects never share media', () => {
    const fixedNow = new Date('2026-10-15T12:00:00Z')

    // Each project gets its own Bunny folder: a sync for one project cannot
    // attribute another project's media to itself.
    expect(uploadedFilePath('hero.png', fixedNow, 'proj-alpha')).toMatch(
      /^gemini\/projects\/proj-alpha\/uploads\/2026\/10\/15\/\d+-hero\.png$/
    )
    expect(uploadedFilePath('hero.png', fixedNow, 'proj-beta')).toMatch(
      /^gemini\/projects\/proj-beta\/uploads\/2026\/10\/15\/\d+-hero\.png$/
    )

    expect(generatedImagePath('png', fixedNow, 'proj-alpha')).toMatch(
      /^gemini\/projects\/proj-alpha\/generated\/2026\/10\/15\/.+\.png$/
    )
    expect(generatedVideoPath('mp4', fixedNow, 'proj-beta')).toMatch(
      /^gemini\/projects\/proj-beta\/generated\/2026\/10\/15\/.+\.mp4$/
    )

    // The two projects must never resolve to the same object path.
    expect(uploadedFilePath('hero.png', fixedNow, 'proj-alpha')).not.toBe(
      uploadedFilePath('hero.png', fixedNow, 'proj-beta')
    )
  })

  test('falls back to the legacy shared prefix for missing or unsafe project ids', () => {
    const fixedNow = new Date('2026-10-15T12:00:00Z')

    for (const bad of [undefined, '', '   ', '../escape', 'a/b', 'bad id']) {
      expect(uploadedFilePath('a.png', fixedNow, bad)).toMatch(/^gemini\/uploads\/2026\/10\/15\/\d+-a\.png$/)
      expect(generatedImagePath('png', fixedNow, bad)).toMatch(/^gemini\/generated\/2026\/10\/15\/.+\.png$/)
    }

    expect(uploadsPrefix(undefined)).toBe('gemini/uploads')
    expect(generatedPrefix(undefined)).toBe('gemini/generated')
  })

  test('uploads an uploaded file into its project namespace', async () => {
    const calls: Array<{ input: string; init: RequestInit }> = []
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ input: String(input), init: init ?? {} })
      return new Response('', { status: 201 })
    }) as typeof fetch

    const result = await uploadUploadedFile(new Uint8Array([1]), 'hero.png', 'image/png', {
      config,
      fetchImpl,
      projectId: 'proj-alpha',
    })

    expect(calls[0].input).toMatch(/\/studio-zone\/gemini\/projects\/proj-alpha\/uploads\/2026\/\d{2}\/\d{2}\/\d+-hero\.png$/)
    expect(result.path).toMatch(/^gemini\/projects\/proj-alpha\/uploads\//)
    expect(result.url).toContain('gemini/projects/proj-alpha/uploads/')
  })

  test('lists bunny directory objects correctly', async () => {
    const fakeItems = [
      { ObjectName: 'frames', IsDirectory: true, Length: 0, DateCreated: '2026-10-02' },
      { ObjectName: 'H1.png', IsDirectory: false, Length: 1234, DateCreated: '2026-10-02' },
    ]
    const fetchImpl = (async () => new Response(JSON.stringify(fakeItems), { status: 200 })) as typeof fetch
    const { listBunnyDirectory } = await import('./bunny-storage')

    const items = await listBunnyDirectory('earth-reborn', { config, fetchImpl })
    expect(items).toHaveLength(2)
    expect(items[0]).toEqual({
      name: 'frames',
      path: 'earth-reborn/frames',
      url: '',
      isDirectory: true,
      size: 0,
      dateCreated: '2026-10-02',
    })
    expect(items[1]).toEqual({
      name: 'H1.png',
      path: 'earth-reborn/H1.png',
      url: 'https://studio-cdn.example.test/media/earth-reborn/H1.png',
      isDirectory: false,
      size: 1234,
      dateCreated: '2026-10-02',
    })
  })
})

