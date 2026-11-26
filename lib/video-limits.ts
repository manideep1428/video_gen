/**
 * Documented Gemini Omni source-video limits for conversational edit / extend.
 *
 * Omni accepts exactly one input clip per extend/edit request and anchors on its tail.
 * Clips longer than the documented maximum must be trimmed before they are sent, otherwise
 * the request is rejected by the model or the tail is silently truncated.
 */
export const MAX_SOURCE_VIDEO_SECONDS = 10
export const MAX_SOURCE_VIDEO_SECONDS_OMNI_1_2 = 15
export const MIN_SOURCE_VIDEO_SECONDS = 1

/**
 * Gemini Omni 1.2 Flash output video duration limits (`response_format.duration`).
 * - Text-to-video / single-image-to-video / reference-to-video: 3s to 15s (default 10s).
 * - First & last frame interpolation and per-turn video extension: 3s to 10s (up to 30s total).
 */
export const MIN_OUTPUT_VIDEO_DURATION_SECONDS = 3
export const MAX_OUTPUT_VIDEO_DURATION_SECONDS = 15
export const MAX_INTERPOLATE_OR_EXTEND_DURATION_SECONDS = 10
export const DEFAULT_OUTPUT_VIDEO_DURATION_SECONDS = 10
export const MAX_EXTEND_TOTAL_VIDEO_SECONDS = 30

/** All supported whole-second output video durations (3 to 15) for Gemini Omni 1.2 Flash. */
export const VIDEO_DURATION_SECONDS_OPTIONS = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
] as const

/**
 * Returns the maximum source video duration in seconds for the given model.
 * Gemini Omni 1.2 Flash (`gemini-omni-1.2-flash`) supports input videos up to 15s for editing/extension;
 * Gemini Omni 1.1 Flash supports up to 10s.
 */
export function getMaxSourceVideoSeconds(model?: string): number {
  return typeof model === 'string' && model.includes('omni-1.2')
    ? MAX_SOURCE_VIDEO_SECONDS_OMNI_1_2
    : MAX_SOURCE_VIDEO_SECONDS
}

/**
 * Normalizes a requested output video duration into the format required by `response_format.duration`
 * (e.g. `"3s"` to `"15s"`, or clamped to `"3s"`–`"10s"` for interpolation and per-turn extension).
 * Returns `undefined` when no explicit duration was requested so the model uses its 10s default.
 */
export function normalizeOutputVideoDuration(
  rawDuration: unknown,
  options?: { isInterpolation?: boolean; isExtension?: boolean }
): string | undefined {
  if (rawDuration === undefined || rawDuration === null || rawDuration === '' || rawDuration === 'default') {
    return undefined
  }
  const parsed =
    typeof rawDuration === 'number'
      ? Math.round(rawDuration)
      : Number.parseInt(String(rawDuration).replace(/s$/i, '').trim(), 10)
  if (!Number.isFinite(parsed)) {
    return undefined
  }
  const maxAllowed =
    options?.isInterpolation || options?.isExtension
      ? MAX_INTERPOLATE_OR_EXTEND_DURATION_SECONDS
      : MAX_OUTPUT_VIDEO_DURATION_SECONDS
  const clamped = Math.max(MIN_OUTPUT_VIDEO_DURATION_SECONDS, Math.min(maxAllowed, parsed))
  return `${clamped}s`
}

/** Bytes accepted for a source clip before it is rejected client-side. */
export const MAX_SOURCE_VIDEO_BYTES = 50 * 1024 * 1024

export type SourceVideoTask = 'edit' | 'extend'

export type SourceVideoVerdict = { ok: true } | { ok: false; message: string }

function taskLabel(task: SourceVideoTask): string {
  return task === 'edit' ? 'Edit source' : 'Extend source'
}

/**
 * Validates a probed clip length against the documented limit.
 * A non-finite / unknown duration is allowed (the server probe or the model will decide);
 * this validator only rejects lengths we actually measured.
 */
export function validateSourceVideoDuration(
  seconds: number | null | undefined,
  task: SourceVideoTask,
  maxSeconds: number = MAX_SOURCE_VIDEO_SECONDS
): SourceVideoVerdict {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return { ok: true }
  }
  // 0.25s tolerance covers container rounding (e.g. 10.04s reported for a 10s clip).
  if (seconds > maxSeconds + 0.25) {
    return {
      ok: false,
      message: `${taskLabel(task)} is ${seconds.toFixed(1)}s — Gemini Omni accepts source clips up to ${maxSeconds}s for ${task}. Trim the clip and try again.`,
    }
  }
  if (seconds < MIN_SOURCE_VIDEO_SECONDS) {
    return {
      ok: false,
      message: `${taskLabel(task)} is ${seconds.toFixed(2)}s — Gemini Omni needs at least ${MIN_SOURCE_VIDEO_SECONDS}s of video to ${task}.`,
    }
  }
  return { ok: true }
}

/** Short label for the source slot header, e.g. "Video1 · ≤10s" or "Video1 · ≤15s". */
export function sourceVideoLimitLabel(maxSeconds: number = MAX_SOURCE_VIDEO_SECONDS): string {
  return `Video1 · ≤${maxSeconds}s`
}

/**
 * Sentence added to the prompt so the model is explicitly told which clip it may touch
 * and how long that clip is. Kept separate from the binder so both the main request and
 * the speech-edit fallback can carry the exact same constraint.
 */
export function sourceVideoPromptNote(
  seconds: number | null | undefined,
  task: SourceVideoTask,
  maxSeconds: number = MAX_SOURCE_VIDEO_SECONDS
): string {
  const limit = `max ${maxSeconds}s`
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return `Source clip must be at most ${maxSeconds}s; ${task} only that clip.`
  }
  return `Source clip length: ${seconds.toFixed(1)}s (${limit}); ${task} only that clip.`
}
