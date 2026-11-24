import { describe, expect, test } from 'bun:test'
import { readFileSync, existsSync } from 'fs'
import path from 'path'
import { GET, DELETE } from './route'

if (!process.env.BUNNY_STORAGE_ZONE) {
  const envPath = path.resolve(process.cwd(), '.env.local')
  if (existsSync(envPath)) {
    const raw = readFileSync(envPath, 'utf8')
    for (const line of raw.split('\n')) {
      const trimmed = line.trim()
      if (trimmed && !trimmed.startsWith('#')) {
        const [k, ...rest] = trimmed.split('=')
        if (k && rest.length > 0) process.env[k.trim()] = rest.join('=').trim()
      }
    }
  }
}

describe('/api/bunny route', () => {
  test('returns categorized files and storage connection info from Bunny', async () => {
    const req = new Request('http://localhost:3000/api/bunny')
    const res = await GET(req)
    expect(res.status).toBe(200)

    const data = await res.json()
    expect(data.success).toBe(true)
    expect(data.storageZone).toBe('gemini-ideas')
    expect(data.pullZoneUrl).toBe('https://gemini-ideas.b-cdn.net')
    expect(data.counts).toBeDefined()
    expect(data.counts.references).toBeGreaterThanOrEqual(7)
    expect(data.counts.frames).toBeGreaterThanOrEqual(13)
    expect(data.counts.videos).toBeGreaterThanOrEqual(15)
    expect(data.counts.generated).toBeGreaterThanOrEqual(7)

    expect(data.references.some((r: any) => r.tag === 'XERATH_V1')).toBe(true)
    expect(data.references.some((r: any) => r.tag === 'ENV_EARTH_ORBIT_V1')).toBe(true)
    expect(data.frames.some((f: any) => f.shotId === 'H1')).toBe(true)
    expect(data.videos.some((v: any) => v.shotId === 'H1')).toBe(true)
  }, 45000)

  test('deletes asset via DELETE endpoint with url or path', async () => {
    const req = new Request('http://localhost:3000/api/bunny', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: 'https://gemini-ideas.b-cdn.net/gemini/projects/test/test-nonexistent-file.png',
      }),
    })
    const res = await DELETE(req)
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.success).toBe(true)
    expect(data.bunnyPath).toBe('gemini/projects/test/test-nonexistent-file.png')
  }, 45000)
})
