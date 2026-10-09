import ffmpegPath from 'ffmpeg-static'
import { execFileSync } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'

/**
 * Extracts the last frame of an MP4 video as a base64 PNG string using ffmpeg.
 * Used as a seamless fallback when extending videos that contain speech/audio,
 * overcoming Google Gemini Omni's "unable to process speech edits" limitation.
 */
export async function extractLastFrameFromBase64Video(videoBase64: string): Promise<string | null> {
  if (!ffmpegPath || !videoBase64) return null

  const tempDir = os.tmpdir()
  const randomSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  const tempVidPath = path.join(tempDir, `vid_${randomSuffix}.mp4`)
  const tempImgPath = path.join(tempDir, `frame_${randomSuffix}.png`)

  try {
    const videoBuffer = Buffer.from(videoBase64, 'base64')
    if (videoBuffer.length === 0) return null
    fs.writeFileSync(tempVidPath, videoBuffer)

    // Seek close to the end (-sseof -0.1s) and extract a single frame
    try {
      execFileSync(
        ffmpegPath,
        [
          '-y',
          '-sseof', '-0.1',
          '-i', tempVidPath,
          '-vframes', '1',
          '-q:v', '2',
          tempImgPath,
        ],
        { stdio: 'ignore', timeout: 5000 }
      )
    } catch {
      // Fallback: Seek to 0s if the video is very short
      try {
        execFileSync(
          ffmpegPath,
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
        // Not a valid video stream (e.g. test mock)
      }
    }

    if (fs.existsSync(tempImgPath)) {
      const imgBuf = fs.readFileSync(tempImgPath)
      if (imgBuf.length > 0) {
        return imgBuf.toString('base64')
      }
    }
  } catch {
    // Non-fatal
  } finally {
    try { if (fs.existsSync(tempVidPath)) fs.unlinkSync(tempVidPath) } catch {}
    try { if (fs.existsSync(tempImgPath)) fs.unlinkSync(tempImgPath) } catch {}
  }

  return null
}
