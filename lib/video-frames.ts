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
 * Reads a video's duration in seconds using ffmpeg's metadata banner.
 * ffmpeg-static ships ffmpeg (not ffprobe), so the `Duration: HH:MM:SS.xx` line that
 * ffmpeg prints when given only an input file is parsed instead of spawning ffprobe.
 * Returns null for unreadable/invalid payloads — callers must treat null as "unknown".
 */
export async function probeVideoDurationFromBase64Video(videoBase64: string): Promise<number | null> {
  const binary = getFfmpegBinary()
  if (!binary || !videoBase64) return null

  const tempDir = os.tmpdir()
  const randomSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  const tempVidPath = path.join(tempDir, `probe_${randomSuffix}.mp4`)

  try {
    const videoBuffer = Buffer.from(videoBase64, 'base64')
    if (videoBuffer.length === 0) return null
    fs.writeFileSync(tempVidPath, videoBuffer)

    let stderr = ''
    try {
      // No output file: ffmpeg prints the metadata banner then exits non-zero.
      execFileSync(binary, ['-hide_banner', '-i', tempVidPath], {
        stdio: ['ignore', 'ignore', 'pipe'],
        timeout: 5000,
        encoding: 'utf8',
      })
    } catch (err: any) {
      stderr = typeof err?.stderr === 'string' ? err.stderr : ''
    }

    const match = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
    if (!match) return null

    const hours = Number(match[1])
    const minutes = Number(match[2])
    const seconds = Number(match[3])
    const total = hours * 3600 + minutes * 60 + seconds
    return Number.isFinite(total) && total > 0 ? total : null
  } catch (err) {
    console.warn('Video duration probe notice:', err)
    return null
  } finally {
    try { if (fs.existsSync(tempVidPath)) fs.unlinkSync(tempVidPath) } catch {}
  }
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

function readMp4Atoms(buf: Buffer, start: number, end: number) {
  const atoms: Array<{
    type: string
    off: number
    size: number
    headerSize: number
    dataStart: number
    end: number
  }> = []
  let off = start
  while (off + 8 <= end) {
    let size = buf.readUInt32BE(off)
    const type = buf.toString('ascii', off + 4, off + 8)
    let headerSize = 8
    if (size === 1) {
      if (off + 16 > end) break
      size = Number(buf.readBigUInt64BE(off + 8))
      headerSize = 16
    } else if (size === 0) {
      size = end - off
    }
    if (!Number.isFinite(size) || size < headerSize || off + size > end) break
    atoms.push({ type, off, size, headerSize, dataStart: off + headerSize, end: off + size })
    off += size
  }
  return atoms
}

function isAudioTrakBox(buf: Buffer, start: number, end: number): boolean {
  const trakText = buf.subarray(start, end).toString('latin1')
  return (
    trakText.includes('soun') ||
    trakText.includes('SoundHandler') ||
    trakText.includes('mp4a') ||
    trakText.includes('Opus') ||
    trakText.includes('ac-3')
  )
}

/**
 * Fast in-memory check for whether a base64 MP4 container includes an audio track (`trak` with `soun`/`mp4a`).
 */
export function hasMp4AudioTrack(videoBase64: string): boolean {
  if (!videoBase64 || videoBase64.length < 64) return false
  try {
    const buf = Buffer.from(videoBase64, 'base64')
    if (buf.length < 32) return false
    const topAtoms = readMp4Atoms(buf, 0, buf.length)
    for (const atom of topAtoms) {
      if (atom.type === 'moov') {
        const children = readMp4Atoms(buf, atom.dataStart, atom.end)
        for (const child of children) {
          if (child.type === 'trak' && isAudioTrakBox(buf, child.off, child.end)) {
            return true
          }
        }
      }
    }
  } catch {
    // Ignore parse errors on non-MP4 buffers
  }
  return false
}

/**
 * Strips the audio stream from a base64-encoded MP4 video without re-encoding the video stream.
 * Used when editing videos that contain speech/voice so Vertex AI Gemini Omni processes the full
 * video edit (`task: "edit"`) without rejecting the clip with `UNABLE_TO_PROCESS_SPEECH_EDITS`.
 * The original audio track can then be losslessly restored onto the edited output via `restoreAudioFromBase64Video`.
 */
export async function stripAudioFromBase64Video(videoBase64: string): Promise<string | null> {
  if (!videoBase64 || videoBase64.length < 64) return null

  let videoBuffer: Buffer
  try {
    videoBuffer = Buffer.from(videoBase64, 'base64')
    if (videoBuffer.length < 32) return null
  } catch {
    return null
  }

  const binary = getFfmpegBinary()
  if (binary && hasMp4AudioTrack(videoBase64)) {
    const tempDir = os.tmpdir()
    const randomSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    const tempInPath = path.join(tempDir, `strip_in_${randomSuffix}.mp4`)
    const tempOutPath = path.join(tempDir, `strip_out_${randomSuffix}.mp4`)
    try {
      fs.writeFileSync(tempInPath, videoBuffer)
      execFileSync(
        binary,
        ['-y', '-i', tempInPath, '-c:v', 'copy', '-an', tempOutPath],
        { stdio: 'ignore', timeout: 10000 }
      )
      if (fs.existsSync(tempOutPath)) {
        const silentBuf = fs.readFileSync(tempOutPath)
        if (silentBuf.length > 0) {
          return silentBuf.toString('base64')
        }
      }
    } catch (err) {
      console.warn('ffmpeg audio strip notice, falling back to MP4 atom mute:', err)
    } finally {
      try { if (fs.existsSync(tempInPath)) fs.unlinkSync(tempInPath) } catch {}
      try { if (fs.existsSync(tempOutPath)) fs.unlinkSync(tempOutPath) } catch {}
    }
  }

  // Pure-Buffer fallback: mark audio `trak` atoms as `free` so MP4 demuxers ignore the audio track
  try {
    const copy = Buffer.from(videoBuffer)
    let modified = false
    const topAtoms = readMp4Atoms(copy, 0, copy.length)
    for (const atom of topAtoms) {
      if (atom.type === 'moov') {
        const children = readMp4Atoms(copy, atom.dataStart, atom.end)
        for (const child of children) {
          if (child.type === 'trak' && isAudioTrakBox(copy, child.off, child.end)) {
            copy.write('free', child.off + 4, 'ascii')
            modified = true
          }
        }
      }
    }
    if (modified) {
      return copy.toString('base64')
    }
  } catch {}

  return null
}

/**
 * Muxes the original audio stream from `sourceVideoBase64` back onto `editedVideoBytes`
 * without re-encoding the edited video frames (`-c:v copy`).
 * Ensures that visual-only video edits (`task: "edit"`) preserve the exact original voice and audio.
 */
export async function restoreAudioFromBase64Video(
  editedVideoBytes: Buffer,
  sourceVideoBase64: string
): Promise<Buffer> {
  const binary = getFfmpegBinary()
  if (!binary || !editedVideoBytes || editedVideoBytes.length < 32 || !sourceVideoBase64) {
    return editedVideoBytes
  }
  if (!hasMp4AudioTrack(sourceVideoBase64)) {
    return editedVideoBytes
  }

  const tempDir = os.tmpdir()
  const randomSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  const tempEditedPath = path.join(tempDir, `mux_edited_${randomSuffix}.mp4`)
  const tempSourcePath = path.join(tempDir, `mux_source_${randomSuffix}.mp4`)
  const tempOutPath = path.join(tempDir, `mux_out_${randomSuffix}.mp4`)

  try {
    const sourceBuffer = Buffer.from(sourceVideoBase64, 'base64')
    if (sourceBuffer.length < 32) return editedVideoBytes

    fs.writeFileSync(tempEditedPath, editedVideoBytes)
    fs.writeFileSync(tempSourcePath, sourceBuffer)

    try {
      execFileSync(
        binary,
        [
          '-y',
          '-i', tempEditedPath,
          '-i', tempSourcePath,
          '-map', '0:v:0',
          '-map', '1:a:0',
          '-c:v', 'copy',
          '-c:a', 'copy',
          '-shortest',
          tempOutPath,
        ],
        { stdio: 'ignore', timeout: 10000 }
      )
    } catch {
      execFileSync(
        binary,
        [
          '-y',
          '-i', tempEditedPath,
          '-i', tempSourcePath,
          '-map', '0:v:0',
          '-map', '1:a:0',
          '-c:v', 'copy',
          '-c:a', 'aac',
          '-shortest',
          tempOutPath,
        ],
        { stdio: 'ignore', timeout: 10000 }
      )
    }

    if (fs.existsSync(tempOutPath)) {
      const muxed = fs.readFileSync(tempOutPath)
      if (muxed.length > 0) {
        return muxed
      }
    }
  } catch (err) {
    console.warn('Audio restoration mux notice:', err)
  } finally {
    try { if (fs.existsSync(tempEditedPath)) fs.unlinkSync(tempEditedPath) } catch {}
    try { if (fs.existsSync(tempSourcePath)) fs.unlinkSync(tempSourcePath) } catch {}
    try { if (fs.existsSync(tempOutPath)) fs.unlinkSync(tempOutPath) } catch {}
  }

  return editedVideoBytes
}


