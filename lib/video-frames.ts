import { execFileSync } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'

/**
 * Resolves the ffmpeg executable directly from the local filesystem
 * across Turbopack, Next.js bundler, Bun runtime, Windows, Linux, and macOS
 * without triggering bundler external module resolution errors.
 */
export function getFfmpegBinary(): string | null {
  const isWin = process.platform === 'win32'
  const exeName = isWin ? 'ffmpeg.exe' : 'ffmpeg'

  const candidates = [
    path.join(process.cwd(), 'node_modules', 'ffmpeg-static', exeName),
    path.join(process.cwd(), '..', 'node_modules', 'ffmpeg-static', exeName),
  ]

  for (const candidate of candidates) {
    try {
      if (candidate && fs.existsSync(candidate)) {
        return candidate
      }
    } catch {
      // Ignore filesystem access check errors
    }
  }

  // Safe fallback to require if available in environment
  try {
    const dynamicRequire = (globalThis as any).__non_webpack_require__ ?? (typeof require !== 'undefined' ? require : undefined)
    if (dynamicRequire) {
      const p = dynamicRequire('ffmpeg-static')
      if (typeof p === 'string' && fs.existsSync(p)) return p
    }
  } catch {}

  return null
}

/**
 * Extracts the last frame of an MP4 video as a base64 PNG string using ffmpeg.
 * Used as a seamless fallback when extending videos that contain speech/audio,
 * overcoming Google Gemini Omni's "unable to process speech edits" limitation.
 */
export async function extractLastFrameFromBase64Video(videoBase64: string): Promise<string | null> {
  const binary = getFfmpegBinary()
  if (!binary || !videoBase64) return null

  const tempDir = os.tmpdir()
  const randomSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  const tempVidPath = path.join(tempDir, `vid_${randomSuffix}.mp4`)
  const tempImgPath = path.join(tempDir, `frame_${randomSuffix}.png`)

  try {
    const videoBuffer = Buffer.from(videoBase64, 'base64')
    if (videoBuffer.length === 0) return null
    fs.writeFileSync(tempVidPath, videoBuffer)

    // 1. Seek close to EOF (-sseof -0.2s) and extract a single frame
    try {
      execFileSync(
        binary,
        [
          '-y',
          '-sseof', '-0.2',
          '-i', tempVidPath,
          '-vframes', '1',
          '-q:v', '2',
          tempImgPath,
        ],
        { stdio: 'ignore', timeout: 5000 }
      )
    } catch {
      // 2. Fallback: seek to beginning if video is extremely short or -sseof is unsupported
      try {
        execFileSync(
          binary,
          [
            '-y',
            '-i', tempVidPath,
            '-vframes', '1',
            '-q:v', '2',
            tempImgPath,
          ],
          { stdio: 'ignore', timeout: 5000 }
        )
      } catch {
        // Not a valid video stream
      }
    }

    if (fs.existsSync(tempImgPath)) {
      const imgBuf = fs.readFileSync(tempImgPath)
      if (imgBuf.length > 0) {
        return imgBuf.toString('base64')
      }
    }
  } catch (err) {
    console.warn('Frame extraction notice:', err)
  } finally {
    try { if (fs.existsSync(tempVidPath)) fs.unlinkSync(tempVidPath) } catch {}
    try { if (fs.existsSync(tempImgPath)) fs.unlinkSync(tempImgPath) } catch {}
  }

  return null
}

/**
 * Extracts the first/opening frame (at 0.1s) of an MP4 video as a base64 PNG string using ffmpeg.
 * Used as a seamless fallback when editing videos that contain speech/audio,
 * overcoming Google Gemini Omni's "unable to process speech edits" limitation.
 */
export async function extractFirstFrameFromBase64Video(videoBase64: string): Promise<string | null> {
  const binary = getFfmpegBinary()
  if (!binary || !videoBase64) return null

  const tempDir = os.tmpdir()
  const randomSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  const tempVidPath = path.join(tempDir, `vid_first_${randomSuffix}.mp4`)
  const tempImgPath = path.join(tempDir, `frame_first_${randomSuffix}.png`)

  try {
    const videoBuffer = Buffer.from(videoBase64, 'base64')
    if (videoBuffer.length === 0) return null
    fs.writeFileSync(tempVidPath, videoBuffer)

    execFileSync(
      binary,
      [
        '-y',
        '-ss', '0.1',
        '-i', tempVidPath,
        '-vframes', '1',
        '-q:v', '2',
        tempImgPath,
      ],
      { stdio: 'ignore', timeout: 5000 }
    )

    if (fs.existsSync(tempImgPath)) {
      const imgBuf = fs.readFileSync(tempImgPath)
      if (imgBuf.length > 0) {
        return imgBuf.toString('base64')
      }
    }
  } catch (err) {
    console.warn('First frame extraction notice:', err)
  } finally {
    try { if (fs.existsSync(tempVidPath)) fs.unlinkSync(tempVidPath) } catch {}
    try { if (fs.existsSync(tempImgPath)) fs.unlinkSync(tempImgPath) } catch {}
  }

  return null
}

