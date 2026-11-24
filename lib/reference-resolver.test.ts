import { describe, expect, test, beforeAll } from 'bun:test'
import { cacheReferenceToDisk, findLocalCachedRef, projectRefDir, resolveReferences } from './reference-resolver'
import path from 'path'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'

describe('resolveReferences with clientReferences and local project media', () => {
  const diskPath = path.resolve(process.cwd(), 'public', 'uploads', 'ref-1790927431998-h3gicm.jpeg')

  beforeAll(() => {
    const dir = path.dirname(diskPath)
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
    if (!existsSync(diskPath)) {
      writeFileSync(diskPath, Buffer.from('fake-jpeg-data-for-testing-only-1234567890'.repeat(10)))
    }
  })

  test('resolves local disk files provided via clientReferences without Convex', async () => {
    const testLocalFile = '/uploads/ref-1790927431998-h3gicm.jpeg'
    expect(existsSync(diskPath)).toBe(true)

    const result = await resolveReferences(['ENV_EARTH_ORBIT_V1'], {
      limit: 5,
      byteBudget: 20 * 1024 * 1024,
      convexUrl: '',
      clientReferences: [
        {
          tag: 'ENV_EARTH_ORBIT_V1',
          url: testLocalFile,
          label: 'Earth Orbit Beam Impact H1',
          mimeType: 'image/jpeg',
        },
      ],
    })

    expect(result.applied).toEqual(['ENV_EARTH_ORBIT_V1'])
    expect(result.missing).toEqual([])
    expect(result.references.length).toBe(1)
    expect(result.references[0].tag).toBe('ENV_EARTH_ORBIT_V1')
    expect(result.references[0].mimeType).toBe('image/jpeg')
    expect(result.references[0].data.length).toBeGreaterThan(100)
    expect(result.references[0].size).toBeGreaterThan(0)
  })

  test('resolves dataUrl references provided via clientReferences', async () => {
    const sampleBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
    const dataUrl = `data:image/png;base64,${sampleBase64}`

    const result = await resolveReferences(['WARRIOR_V1'], {
      limit: 5,
      byteBudget: 20 * 1024 * 1024,
      convexUrl: undefined,
      clientReferences: [
        {
          tag: 'WARRIOR_V1',
          url: dataUrl,
          label: 'Warrior Concept',
          mimeType: 'image/png',
        },
      ],
    })

    expect(result.applied).toEqual(['WARRIOR_V1'])
    expect(result.references.length).toBe(1)
    expect(result.references[0].tag).toBe('WARRIOR_V1')
    expect(result.references[0].data).toBe(sampleBase64)
  })

  test('marks tags as missing if neither Convex nor clientReferences has them', async () => {
    const result = await resolveReferences(['NONEXISTENT_TAG'], {
      limit: 5,
      byteBudget: 20 * 1024 * 1024,
      convexUrl: undefined,
      clientReferences: [],
    })

    expect(result.applied).toEqual([])
    expect(result.missing).toEqual(['NONEXISTENT_TAG'])
    expect(result.references.length).toBe(0)
  })

  test('resolves @bg-6 tag case-insensitively with clientReferences', async () => {
    const sampleBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
    const dataUrl = `data:image/png;base64,${sampleBase64}`

    // Requested with lowercase and hyphen, stored with uppercase and underscore
    const result1 = await resolveReferences(['bg-6'], {
      limit: 5,
      byteBudget: 20 * 1024 * 1024,
      convexUrl: undefined,
      clientReferences: [
        {
          tag: 'BG_6',
          url: dataUrl,
          label: 'Background 6',
          mimeType: 'image/png',
        },
      ],
    })
    expect(result1.applied.length).toBe(1)
    expect(result1.missing).toEqual([])
    expect(result1.references[0].data).toBe(sampleBase64)

    // Requested with uppercase and underscore, stored with lowercase and hyphen
    const result2 = await resolveReferences(['BG_6'], {
      limit: 5,
      byteBudget: 20 * 1024 * 1024,
      convexUrl: undefined,
      clientReferences: [
        {
          tag: 'bg-6',
          url: dataUrl,
          label: 'Background 6',
          mimeType: 'image/png',
        },
      ],
    })
    // Requested with @bg-6, stored with compact BG6 (no delimiter)
    const result3 = await resolveReferences(['bg-6'], {
      limit: 5,
      byteBudget: 20 * 1024 * 1024,
      convexUrl: undefined,
      clientReferences: [
        {
          tag: 'BG6',
          url: dataUrl,
          label: 'Background 6',
          mimeType: 'image/png',
        },
      ],
    })
    expect(result3.applied.length).toBe(1)
    expect(result3.missing).toEqual([])
  })

  test('resolves local reference directly from public/ref/ as Tier 1', async () => {
    const refDir = path.resolve(process.cwd(), 'public', 'ref')
    if (!existsSync(refDir)) mkdirSync(refDir, { recursive: true })
    const localHeroPath = path.join(refDir, 'LOCAL_HERO.png')
    writeFileSync(localHeroPath, Buffer.from('fake-png-data-for-local-hero-testing-9876543210'.repeat(10)))

    try {
      const result = await resolveReferences(['LOCAL_HERO'], {
        limit: 5,
        byteBudget: 20 * 1024 * 1024,
        convexUrl: undefined,
        clientReferences: [],
      })

      expect(result.applied).toEqual(['LOCAL_HERO'])
      expect(result.missing).toEqual([])
      expect(result.references.length).toBe(1)
      expect(result.references[0].tag).toBe('LOCAL_HERO')
      expect(result.references[0].mimeType).toBe('image/png')
      expect(result.references[0].data.length).toBeGreaterThan(50)
    } finally {
      // Clean up test file
      const { unlinkSync } = require('fs')
      if (existsSync(localHeroPath)) unlinkSync(localHeroPath)
    }
  })

  test('prioritizes public/ref/ over clientReferences (Tier 1 > Tier 2)', async () => {
    const refDir = path.resolve(process.cwd(), 'public', 'ref')
    if (!existsSync(refDir)) mkdirSync(refDir, { recursive: true })
    const tier1Path = path.join(refDir, 'DUAL_TEST.png')
    const tier1Content = 'tier-1-public-ref-content-unique-string-12345'
    writeFileSync(tier1Path, Buffer.from(tier1Content.repeat(5)))

    try {
      const tier2Base64 = Buffer.from('tier-2-client-ref-content').toString('base64')
      const result = await resolveReferences(['DUAL_TEST'], {
        limit: 5,
        byteBudget: 20 * 1024 * 1024,
        convexUrl: undefined,
        clientReferences: [
          {
            tag: 'DUAL_TEST',
            url: `data:image/png;base64,${tier2Base64}`,
            mimeType: 'image/png',
          },
        ],
      })

      expect(result.applied).toEqual(['DUAL_TEST'])
      expect(result.references.length).toBe(1)
      // Must be Tier 1 (from public/ref/) not Tier 2
      const resolvedContent = Buffer.from(result.references[0].data, 'base64').toString()
      expect(resolvedContent).toContain('tier-1-public-ref-content')
    } finally {
      const { unlinkSync } = require('fs')
      if (existsSync(tier1Path)) unlinkSync(tier1Path)
    }
  })

  test('strictly rejects clientReferences belonging to another project', async () => {
    const sampleBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
    const dataUrl = `data:image/png;base64,${sampleBase64}`

    const result = await resolveReferences(['PROJ_B_TAG'], {
      limit: 5,
      byteBudget: 20 * 1024 * 1024,
      convexUrl: undefined,
      projectId: 'proj-alpha',
      clientReferences: [
        {
          tag: 'PROJ_B_TAG',
          url: dataUrl,
          projectId: 'proj-beta', // Belongs to beta, should NOT be resolved in alpha!
          mimeType: 'image/png',
        },
      ],
    })

    expect(result.applied).toEqual([])
    expect(result.missing).toEqual(['PROJ_B_TAG'])
    expect(result.references.length).toBe(0)
  })

  test('ignores video URLs in clientReferences so scene videos never poison @TAG image resolution', async () => {
    const result = await resolveReferences(['SCENE_H1'], {
      limit: 5,
      byteBudget: 20 * 1024 * 1024,
      convexUrl: undefined,
      projectId: 'proj-alpha',
      clientReferences: [
        {
          tag: 'SCENE_H1',
          url: 'https://cdn.example.com/projects/proj-alpha/videos/H1.mp4?token=123',
          projectId: 'proj-alpha',
          mimeType: 'video/mp4',
        },
      ],
    })

    expect(result.applied).toEqual([])
    expect(result.missing).toEqual(['SCENE_H1'])
    expect(result.references.length).toBe(0)
  })

  test('fetches remote Bunny CDN /uploads/ and /generated/ URLs via HTTP when not on local disk', async () => {
    const sampleBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
    const originalFetch = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const urlStr = String(input)
      if (urlStr.includes('gemini-ideas.b-cdn.net/gemini/uploads/')) {
        return new Response(Buffer.from(sampleBase64, 'base64'), {
          status: 200,
          headers: { 'content-type': 'application/octet-stream' },
        })
      }
      return new Response('Not found', { status: 404 })
    }) as typeof fetch

    try {
      const result = await resolveReferences(['ADITYA'], {
        limit: 5,
        byteBudget: 20 * 1024 * 1024,
        convexUrl: undefined,
        clientReferences: [
          {
            tag: 'ADITYA',
            url: 'https://gemini-ideas.b-cdn.net/gemini/uploads/2026/11/05/1793857027726-aditya.png',
            label: 'Aditya Character Sheet',
            mimeType: 'image/png',
          },
        ],
      })

      expect(result.applied).toEqual(['ADITYA'])
      expect(result.missing).toEqual([])
      expect(result.references).toHaveLength(1)
      expect(result.references[0].mimeType).toBe('image/png')
      expect(result.references[0].data).toBe(sampleBase64)
    } finally {
      globalThis.fetch = originalFetch
    }
  })
})

describe('project-scoped reference disk cache', () => {
  const projAlphaFile = path.join(projectRefDir('proj-alpha'), 'CACHE_HERO.png')
  const projAlphaSidecar = path.join(projectRefDir('proj-alpha'), 'CACHE_HERO.json')
  const projBeta = 'proj-beta'

  test('caching a reference writes the image plus a sidecar recording the source object', () => {
    const writtenPath = cacheReferenceToDisk(
      'CACHE_HERO',
      'proj-alpha',
      new Uint8Array([137, 80, 78, 71]),
      'image/png',
      'gemini/projects/proj-alpha/references/CACHE_HERO.png',
      'https://cdn.example.test/gemini/projects/proj-alpha/references/CACHE_HERO.png'
    )

    expect(writtenPath).toBe(projAlphaFile)
    expect(existsSync(projAlphaFile)).toBe(true)

    const sidecar = JSON.parse(readFileSync(projAlphaFile.replace(/\.png$/, '.json'), 'utf8'))
    expect(sidecar.bunnyPath).toBe('gemini/projects/proj-alpha/references/CACHE_HERO.png')
    expect(sidecar.externalUrl).toContain('proj-alpha')
  })

  test('lookup is scoped: one project cannot satisfy another project, but falls back to flat', () => {
    // Alpha has the file.
    const hitAlpha = findLocalCachedRef('CACHE_HERO', 'proj-alpha')
    expect(hitAlpha?.filePath).toBe(projAlphaFile)
    expect(hitAlpha?.isProjectScoped).toBe(true)
    expect(hitAlpha?.bunnyPath).toBe('gemini/projects/proj-alpha/references/CACHE_HERO.png')

    // Beta has nothing cached: falls back to flat public/ref (empty here) instead of
    // wrongly borrowing alpha's file.
    const hitBeta = findLocalCachedRef('CACHE_HERO', projBeta)
    expect(hitBeta).toBeNull()
  })

  test('resolveReferences prefers the project cache as Tier 1 for its own project', async () => {
    const result = await resolveReferences(['CACHE_HERO'], {
      limit: 5,
      byteBudget: 20 * 1024 * 1024,
      convexUrl: undefined,
      projectId: 'proj-alpha',
      clientReferences: [],
    })

    expect(result.applied).toEqual(['CACHE_HERO'])
    expect(result.missing).toEqual([])
    expect(result.references.length).toBe(1)
    expect(result.references[0].mimeType).toBe('image/png')
  })

  test('resolveReferences treats it as missing for a different project', async () => {
    const result = await resolveReferences(['CACHE_HERO'], {
      limit: 5,
      byteBudget: 20 * 1024 * 1024,
      convexUrl: undefined,
      projectId: 'proj-beta',
      clientReferences: [],
    })

    expect(result.applied).toEqual([])
    expect(result.missing).toEqual(['CACHE_HERO'])
  })

  test('cleanup removes the test cache files', () => {
    const { unlinkSync, rmdirSync, readdirSync } = require('fs')
    if (existsSync(projAlphaFile)) unlinkSync(projAlphaFile)
    if (existsSync(projAlphaSidecar)) unlinkSync(projAlphaSidecar)
    const dir = projectRefDir('proj-alpha')
    if (existsSync(dir) && readdirSync(dir).length === 0) rmdirSync(dir)
    expect(existsSync(projAlphaFile)).toBe(false)
  })
})
