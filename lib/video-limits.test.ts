import { describe, expect, test } from 'bun:test'
import {
  MAX_SOURCE_VIDEO_SECONDS,
  MAX_SOURCE_VIDEO_SECONDS_OMNI_1_2,
  MIN_SOURCE_VIDEO_SECONDS,
  getMaxSourceVideoSeconds,
  normalizeOutputVideoDuration,
  sourceVideoLimitLabel,
  sourceVideoPromptNote,
  validateSourceVideoDuration,
} from './video-limits'

describe('validateSourceVideoDuration', () => {
  test('accepts clips inside the documented window', () => {
    expect(validateSourceVideoDuration(8.2, 'edit').ok).toBe(true)
    expect(validateSourceVideoDuration(MAX_SOURCE_VIDEO_SECONDS, 'extend').ok).toBe(true)
    expect(validateSourceVideoDuration(MAX_SOURCE_VIDEO_SECONDS + 0.2, 'edit').ok).toBe(true) // rounding tolerance
  })

  test('accepts up to 15s clips when Gemini Omni 1.2 Flash ceiling is passed', () => {
    const max12 = getMaxSourceVideoSeconds('gemini-omni-1.2-flash')
    expect(max12).toBe(MAX_SOURCE_VIDEO_SECONDS_OMNI_1_2)
    expect(validateSourceVideoDuration(14.8, 'edit', max12).ok).toBe(true)
    expect(validateSourceVideoDuration(15.0, 'extend', max12).ok).toBe(true)
    expect(validateSourceVideoDuration(16.2, 'edit', max12).ok).toBe(false)
  })

  test('lets the server decide when the length is unknown', () => {
    expect(validateSourceVideoDuration(null, 'edit').ok).toBe(true)
    expect(validateSourceVideoDuration(undefined, 'extend').ok).toBe(true)
    expect(validateSourceVideoDuration(Number.NaN, 'edit').ok).toBe(true)
  })

  test('rejects over-long clips and names the measured length and limit', () => {
    const verdict = validateSourceVideoDuration(12.4, 'edit')
    expect(verdict.ok).toBe(false)
    if (!verdict.ok) {
      expect(verdict.message).toContain('12.4s')
      expect(verdict.message).toContain(`${MAX_SOURCE_VIDEO_SECONDS}s`)
      expect(verdict.message).toContain('Trim')
    }
  })

  test('rejects clips shorter than the minimum', () => {
    const verdict = validateSourceVideoDuration(0.4, 'extend')
    expect(verdict.ok).toBe(false)
    if (!verdict.ok) {
      expect(verdict.message).toContain(`${MIN_SOURCE_VIDEO_SECONDS}s`)
    }
  })
})

describe('normalizeOutputVideoDuration', () => {
  test('normalizes whole-second durations from 3s to 15s for standard video generation', () => {
    expect(normalizeOutputVideoDuration('15s')).toBe('15s')
    expect(normalizeOutputVideoDuration('5s')).toBe('5s')
    expect(normalizeOutputVideoDuration(12)).toBe('12s')
    expect(normalizeOutputVideoDuration('2s')).toBe('3s')
    expect(normalizeOutputVideoDuration('20s')).toBe('15s')
    expect(normalizeOutputVideoDuration(undefined)).toBeUndefined()
  })

  test('clamps interpolation and extension durations to 3s-10s per Gemini Omni 1.2 Flash docs', () => {
    expect(normalizeOutputVideoDuration('15s', { isInterpolation: true })).toBe('10s')
    expect(normalizeOutputVideoDuration('12s', { isExtension: true })).toBe('10s')
    expect(normalizeOutputVideoDuration('8s', { isExtension: true })).toBe('8s')
  })
})

describe('source video prompt helpers', () => {
  test('labels the slot with the documented limit', () => {
    expect(sourceVideoLimitLabel()).toContain(`≤${MAX_SOURCE_VIDEO_SECONDS}s`)
    expect(sourceVideoLimitLabel()).toContain('Video1')
    expect(sourceVideoLimitLabel(15)).toContain('≤15s')
  })

  test('prompt note carries the measured length so the model knows the clip', () => {
    expect(sourceVideoPromptNote(8.24, 'edit')).toContain('8.2s')
    expect(sourceVideoPromptNote(8.24, 'edit')).toContain('edit only that clip')
    expect(sourceVideoPromptNote(null, 'extend')).toContain(`at most ${MAX_SOURCE_VIDEO_SECONDS}s`)
    expect(sourceVideoPromptNote(14.2, 'extend', 15)).toContain('max 15s')
  })
})
