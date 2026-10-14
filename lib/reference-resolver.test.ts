import { describe, expect, test, beforeAll } from 'bun:test'
import { resolveReferences } from './reference-resolver'
import path from 'path'
import { existsSync, mkdirSync, writeFileSync } from 'fs'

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
})
