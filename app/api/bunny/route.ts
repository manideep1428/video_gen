import { NextResponse } from 'next/server'
import { ConvexHttpClient } from 'convex/browser'
import { api } from '@/convex/_generated/api'
import {
  getBunnyStorageConfig,
  listAllBunnyFiles,
  listBunnyDirectory,
  bunnyPublicUrl,
  deleteFromBunny,
  bunnyPathFromPublicUrl,
  normalizeBunnyPath,
  type BunnyObjectInfo,
} from '@/lib/bunny-storage'
import { normalizeTag } from '@/lib/reference-tags'

export const maxDuration = 60

const REFERENCE_LABELS: Record<string, string> = {
  XERATH_V1: 'Dominion High Warlord Xerath Prime',
  OFFICER_V1: 'Dominion Senior Fleet Officer',
  VEH_DROPSHIP_V1: 'Dominion Heavy Assault Dropship',
  ENV_EARTH_ORBIT_V1: 'Earth Orbit Beam Impact View',
  ENV_MOTHERSHIP_EXT_V1: 'Dominion Mothership Hull & Exterior',
  ENV_THRONE_ROOM_V1: 'Dominion Mothership Command Throne Room',
  ENV_CITY_NORMAL_V1: 'Urban Megacity Pre-Invasion State',
}

const FRAME_PROMPTS: Record<string, string> = {
  H1: 'Earth seen from deep space at the first instant of impact. One colossal beam of pale cold cyan-white light contacts upper landmass.',
  'S1-A': 'Colossal matte near-black armoured hull of the Dominion mothership, concentric pale cyan energy rings glowing on underside.',
  'S1-B': 'Dominion fleet atmospheric descent through stormy cloud layers, trailing ionized wake.',
  'S2-A': 'Street level canyon of glass towers looking straight up at matte black underside of Dominion mothership aperture glowing pale cyan.',
  'S2-B': 'Low angle boulevard perspective beneath towering megastructures as warning sirens echo through empty plaza.',
  'S3-A': 'Shockwave expands outward through lower atmosphere, vaporizing condensation rings above skyline.',
  'S3-B': 'Debris and atmospheric displacement spreading across planetary curve as mothership holds stationary orbit.',
  'S4-A': 'Civilians on lower pedestrian sky-bridges staring in stunned silence at the looming silhouette.',
  'S4-B': 'Shattered reflective glass panels reflecting the pulsating cyan reactor rings overhead.',
  'S5-A': 'Dominion vanguard attack wings deploying in diamond formation against darkened stratosphere.',
  'S6-A': 'Drop pods descending rapidly through burning horizon, decelerating with pulse repulsors.',
  'S6-B': 'Ground defense anti-orbital turrets charging power capacitors across defense perimeter.',
  'S7-A': 'Holographic broadcast of High Warlord Xerath projecting across the burning night sky.',
  'S7-B': 'Final dawn silhouette over ruined metropolis as red smoke drifts into high atmosphere.',
}

function labelForTag(tag: string): string {
  if (REFERENCE_LABELS[tag]) return REFERENCE_LABELS[tag]
  return tag
    .replace(/^ENV_/, 'Environment: ')
    .replace(/^VEH_/, 'Vehicle: ')
    .replace(/^CHAR_/, 'Character: ')
    .replace(/_V\d+$/, '')
    .replace(/_/g, ' ')
}

export async function GET(request: Request) {
  try {
    const config = getBunnyStorageConfig()
    const { searchParams } = new URL(request.url)
    const category = searchParams.get('category') // 'all' | 'references' | 'frames' | 'videos' | 'generated' | 'uploads'
    const projectId = searchParams.get('projectId')

    let allFiles: BunnyObjectInfo[]
    if (projectId === 'proj-earth-reborn') {
      allFiles = await listAllBunnyFiles('earth-reborn/')
    } else if (projectId === 'proj-default-studio') {
      allFiles = await listAllBunnyFiles('gemini/')
    } else if (projectId && projectId !== 'all') {
      try {
        allFiles = await listAllBunnyFiles(`gemini/projects/${projectId}/`)
      } catch {
        allFiles = []
      }
    } else {
      allFiles = await listAllBunnyFiles('')
    }

    // 1. References in Bunny: earth-reborn/shared/references/
    const referenceFiles = allFiles.filter((f) => f.path.startsWith('earth-reborn/shared/references/'))
    const references = referenceFiles.map((f) => {
      const baseName = f.name.replace(/\.[^/.]+$/, '')
      const tag = normalizeTag(baseName) || baseName.toUpperCase()
      return {
        id: `bunny-ref-${tag}`,
        tag,
        label: labelForTag(tag),
        url: f.url,
        bunnyPath: f.path,
        size: f.size,
        mimeType: f.name.endsWith('.png') ? 'image/png' : 'image/jpeg',
        dateCreated: f.dateCreated,
        source: 'upload' as const,
      }
    })

    // 2. Episode Frames: earth-reborn/episodes/ep-01/frames/
    const frameFiles = allFiles.filter((f) => f.path.startsWith('earth-reborn/episodes/ep-01/frames/'))
    const frames = frameFiles.map((f) => {
      const shotId = f.name.replace(/\.[^/.]+$/, '')
      const cleanTag = shotId.replace(/-/g, '_').toUpperCase()
      return {
        id: `bunny-frame-${shotId}`,
        shotId,
        tag: cleanTag,
        name: `Earth Reborn Episode 1: Shot ${shotId}`,
        prompt: FRAME_PROMPTS[shotId] || `Episode 1 keyframe sequence for shot ${shotId}.`,
        url: f.url,
        bunnyPath: f.path,
        kind: 'image' as const,
        size: f.size,
        dateCreated: f.dateCreated,
        folder: shotId.startsWith('H') || shotId.startsWith('S') ? 'Scene Sequences' : 'Frames',
      }
    })

    // 3. Episode Videos: earth-reborn/episodes/ep-01/videos/
    const videoFiles = allFiles.filter((f) => f.path.startsWith('earth-reborn/episodes/ep-01/videos/'))
    const videos = videoFiles.map((f) => {
      const shotId = f.name.replace(/\.[^/.]+$/, '')
      const cleanTag = shotId.replace(/-/g, '_').toUpperCase()
      return {
        id: `bunny-video-${shotId}`,
        shotId,
        tag: cleanTag,
        name: `Earth Reborn Episode 1: Cinematic ${shotId}`,
        prompt: FRAME_PROMPTS[shotId] || `Full cinematic render sequence for shot ${shotId}.`,
        url: f.url,
        bunnyPath: f.path,
        kind: 'video' as const,
        size: f.size,
        dateCreated: f.dateCreated,
        folder: 'Scene Sequences',
      }
    })

    // 4. Generated media in Bunny: gemini/generated/ plus the project-scoped
    //    gemini/projects/<id>/generated/ namespace.
    const projectUploadsPrefix = projectId && projectId !== 'all' ? `gemini/projects/${projectId}/` : null
    const isGeneratedPath = (path: string) =>
      path.startsWith('gemini/generated/') ||
      (projectUploadsPrefix !== null && path.startsWith(`${projectUploadsPrefix}generated/`))
    const generatedFiles = allFiles.filter((f) => isGeneratedPath(f.path))
    const generated = generatedFiles.map((f, idx) => {
      const isVid = f.name.endsWith('.mp4') || f.name.endsWith('.webm')
      return {
        id: `bunny-gen-${idx}-${f.name}`,
        name: f.name,
        url: f.url,
        bunnyPath: f.path,
        kind: isVid ? ('video' as const) : ('image' as const),
        size: f.size,
        dateCreated: f.dateCreated,
        folder: 'R&D Experiments',
        prompt: `Synthesized with Google Gemini and saved to Bunny Storage.`,
        modelName: isVid ? 'Gemini Omni Flash 1.1' : 'Gemini 3.1 Flash Image',
        modelId: isVid ? 'gemini-omni-1.1-flash' : 'gemini-3.1-flash-image',
      }
    })

    // 5. User uploads in Bunny: gemini/uploads/ plus the project-scoped
    //    gemini/projects/<id>/uploads/ namespace.
    const isUploadPath = (path: string) =>
      path.startsWith('gemini/uploads/') ||
      (projectUploadsPrefix !== null && path.startsWith(`${projectUploadsPrefix}uploads/`))
    const uploadFiles = allFiles.filter((f) => isUploadPath(f.path))
    const uploads = uploadFiles.map((f, idx) => {
      const isVid = f.name.endsWith('.mp4') || f.name.endsWith('.webm') || f.name.endsWith('.mov')
      return {
        id: `bunny-upload-${idx}-${f.name}`,
        name: f.name,
        url: f.url,
        bunnyPath: f.path,
        kind: isVid ? ('video' as const) : ('image' as const),
        size: f.size,
        dateCreated: f.dateCreated,
        folder: 'Uploaded Media',
      }
    })

    return NextResponse.json({
      success: true,
      storageZone: config.storageZone,
      pullZoneUrl: config.pullZoneUrl,
      totalFiles: allFiles.length,
      counts: {
        references: references.length,
        frames: frames.length,
        videos: videos.length,
        generated: generated.length,
        uploads: uploads.length,
      },
      references,
      frames,
      videos,
      generated,
      uploads,
      allFiles: category === 'all' ? allFiles : undefined,
    })
  } catch (err: any) {
    console.error('Failed to list Bunny storage files:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to query Bunny Storage.' },
      { status: 500 }
    )
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}))
    const projectId = typeof body?.projectId === 'string' && body.projectId ? body.projectId : 'proj-earth-reborn'
    const config = getBunnyStorageConfig()
    const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL
    if (!convexUrl) {
      return NextResponse.json({ error: 'NEXT_PUBLIC_CONVEX_URL is not configured.' }, { status: 500 })
    }

    const client = new ConvexHttpClient(convexUrl)
    const refPrefix = projectId === 'proj-earth-reborn' ? 'earth-reborn/shared/references/' : `gemini/projects/${projectId}/references/`
    let allFiles: BunnyObjectInfo[]
    try {
      allFiles = await listAllBunnyFiles(refPrefix)
    } catch {
      allFiles = []
    }
    const validRefFiles = allFiles.filter((f) => !f.isDirectory)
    const syncedResults = await Promise.all(
      validRefFiles.map(async (f) => {
        const baseName = f.name.replace(/\.[^/.]+$/, '')
        const tag = normalizeTag(baseName)
        if (!tag) return null

        const label = labelForTag(tag)
        const res = await client.mutation(api.references.saveBunny, {
          projectId,
          tag,
          label,
          externalUrl: f.url,
          bunnyPath: f.path,
          mimeType: f.name.endsWith('.png') ? 'image/png' : 'image/jpeg',
          size: f.size,
          source: 'upload',
        })

        return {
          tag,
          label,
          url: f.url,
          replaced: res.replaced,
        }
      })
    )
    const synced = syncedResults.filter(
      (item): item is { tag: string; label: string; url: string; replaced: boolean } => item !== null
    )

    return NextResponse.json({
      success: true,
      message: `Successfully synced ${synced.length} reference tags from Bunny Storage to Convex!`,
      syncedCount: synced.length,
      synced,
    })
  } catch (err: any) {
    console.error('Failed to sync Bunny references to Convex:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to sync Bunny references.' },
      { status: 500 }
    )
  }
}

export async function DELETE(request: Request) {
  try {
    const body = await request.json().catch(() => ({}))
    const { url, path: rawPath, tag, projectId } = body
    if (!url && !rawPath && !tag) {
      return NextResponse.json({ error: 'url, path, or tag is required to delete.' }, { status: 400 })
    }

    const config = getBunnyStorageConfig()
    let bunnyPath: string | null = null

    if (rawPath && typeof rawPath === 'string') {
      try {
        bunnyPath = normalizeBunnyPath(rawPath)
      } catch {
        bunnyPath = null
      }
    }

    if (!bunnyPath && url && typeof url === 'string') {
      bunnyPath = bunnyPathFromPublicUrl(url, config)
      if (!bunnyPath) {
        try {
          const parsed = new URL(url)
          if (parsed.hostname.includes('b-cdn.net') || parsed.hostname.includes('bunnycdn.com')) {
            const clean = parsed.pathname.replace(/^\/+/, '')
            bunnyPath = normalizeBunnyPath(decodeURIComponent(clean))
          }
        } catch {}
      }
    }

    let deletedBunny = false
    let bunnyError: string | null = null
    if (bunnyPath) {
      try {
        await deleteFromBunny(bunnyPath, { config })
        deletedBunny = true
      } catch (err: any) {
        console.warn(`Bunny delete notice for path "${bunnyPath}":`, err?.message || err)
        bunnyError = err instanceof Error ? err.message : String(err)
      }
    }

    // Also remove Convex reference if tag or projectId is provided
    let deletedConvex = false
    const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL
    if (convexUrl && tag && typeof tag === 'string') {
      try {
        const cleanTag = normalizeTag(tag)
        if (cleanTag) {
          const client = new ConvexHttpClient(convexUrl)
          const refs = await client.query(api.references.getByTags, {
            tags: [cleanTag],
            projectId: projectId || undefined,
          })
          if (Array.isArray(refs)) {
            for (const r of refs) {
              if (r?._id) {
                await client.mutation(api.references.remove, { id: r._id as never })
                deletedConvex = true
              }
            }
          }
        }
      } catch (convexErr) {
        console.warn('Convex reference cleanup notice on Bunny delete:', convexErr)
      }
    }

    return NextResponse.json({
      success: true,
      deletedBunny,
      bunnyPath,
      deletedConvex,
      bunnyError,
    })
  } catch (err: any) {
    console.error('Failed to process Bunny asset delete:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete asset from Bunny storage.' },
      { status: 500 }
    )
  }
}
