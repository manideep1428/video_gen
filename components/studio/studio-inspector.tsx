'use client'

import { useState } from 'react'
import { Check, ChevronDown, ChevronRight, Copy, PanelRightClose, Sliders, Sparkles, Workflow, Zap } from 'lucide-react'
import { TactileSwitch } from '@/components/system-rules-modal'
import { SYSTEM_RULE_PRESETS, type CustomRule } from '@/lib/system-presets'
import { isVideoMedia, inferMediaMimeType, MAX_VIDEOS_PER_REQUEST } from '@/lib/reference-tags'
import { VIDEO_DURATION_SECONDS_OPTIONS, normalizeOutputVideoDuration } from '@/lib/video-limits'
import { cn } from '@/lib/utils'
import {
  AUDIO_PRESETS,
  CAMERA_PRESETS,
  STYLE_PRESETS,
  models,
  type AspectRatio,
  type ImageSize,
  type MediaAttachment,
  type Message,
  type Mode,
  type Model,
  type OutputCount,
  type ThinkingLevel,
  type VideoResolution,
  type VideoTask,
} from './studio-types'

export function StudioInspector({
  theme,
  mode,
  model,
  isParamsOpen,
  onCloseParams,
  isSystemRuleEnabled,
  systemRuleId,
  customSystemPrompt,
  customRules,
  activePresetObj,
  onSelectSystemRule,
  onToggleSystemRule,
  onCustomSystemPromptChange,
  onOpenRulesModal,
  onSelectModel,
  videoResolution,
  setVideoResolution,
  videoDuration,
  setVideoDuration,
  videoDelivery,
  setVideoDelivery,
  videoTask,
  setVideoTask,
  firstFrame,
  lastFrame,
  setFirstFrame,
  setLastFrame,
  prompt,
  setPrompt,
  attachments,
  setAttachments,
  messages,
  lastInteractionId,
  setLastInteractionId,
  activeMaxSourceVideoSeconds,
  imageSize,
  setImageSize,
  aspectRatio,
  setAspectRatio,
  outputCount,
  setOutputCount,
  cameraPreset,
  setCameraPreset,
  thinkingLevel,
  setThinkingLevel,
  audioMood,
  setAudioMood,
  selectedStyle,
  setSelectedStyle,
  onNotice,
}: {
  theme: 'dark' | 'light'
  mode: Mode
  model: Model
  isParamsOpen: boolean
  onCloseParams: () => void
  isSystemRuleEnabled: boolean
  systemRuleId: string
  customSystemPrompt: string
  customRules: CustomRule[]
  activePresetObj?: { id: string; name: string; badge: string; prompt: string; description?: string }
  onSelectSystemRule: (id: string, promptOverride?: string) => void
  onToggleSystemRule: (enabled: boolean) => void
  onCustomSystemPromptChange: (text: string) => void
  onOpenRulesModal: () => void
  onSelectModel: (m: Model) => void
  videoResolution: VideoResolution
  setVideoResolution: (r: VideoResolution) => void
  videoDuration: string
  setVideoDuration: (d: string) => void
  videoDelivery: 'inline' | 'uri'
  setVideoDelivery: (d: 'inline' | 'uri') => void
  videoTask: VideoTask
  setVideoTask: React.Dispatch<React.SetStateAction<VideoTask>>
  firstFrame: MediaAttachment | null
  lastFrame: MediaAttachment | null
  setFirstFrame: (f: MediaAttachment | null) => void
  setLastFrame: (f: MediaAttachment | null) => void
  prompt: string
  setPrompt: React.Dispatch<React.SetStateAction<string>>
  attachments: MediaAttachment[]
  setAttachments: React.Dispatch<React.SetStateAction<MediaAttachment[]>>
  messages: Message[]
  lastInteractionId: string | null
  setLastInteractionId: (id: string | null) => void
  activeMaxSourceVideoSeconds: number
  imageSize: ImageSize
  setImageSize: (sz: ImageSize) => void
  aspectRatio: AspectRatio
  setAspectRatio: (ar: AspectRatio) => void
  outputCount: OutputCount
  setOutputCount: (c: OutputCount) => void
  cameraPreset: string
  setCameraPreset: (c: string) => void
  thinkingLevel: ThinkingLevel
  setThinkingLevel: (t: ThinkingLevel) => void
  audioMood: string
  setAudioMood: (a: string) => void
  selectedStyle: string | null
  setSelectedStyle: (s: string | null) => void
  onNotice: (msg: string | null) => void
}) {
  if (!isParamsOpen) return null

  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    engine: false,
    resolution: true,
    aspect: true,
    outputs: true,
    task: false,
    camera: false,
    style: false,
  })
  const toggleSection = (key: string) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }))

  return (
    <>
      <div
        onClick={onCloseParams}
        className="lg:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-xs transition-opacity"
        aria-hidden="true"
      />
      <aside
        className={cn(
          'flex shrink-0 flex-col border-l overflow-y-auto transition-colors duration-200',
          'lg:relative fixed inset-y-0 right-0 z-50 h-full w-full max-w-sm sm:w-84 shadow-2xl lg:shadow-none',
          theme === 'dark' ? 'border-white/10 bg-[#101012]' : 'border-black/10 bg-[#EAE5DC]'
        )}
      >
        {/* Inspector Header */}
        <div
          className={cn(
            'flex h-12 items-center justify-between px-4 border-b shrink-0',
            theme === 'dark' ? 'border-white/10 bg-[#101012]' : 'border-black/10 bg-[#EAE5DC]'
          )}
        >
          <div>
            <div
              className={cn(
                'flex items-center gap-1.5 font-display font-extrabold text-sm',
                theme === 'dark' ? 'text-[#F4F0E9]' : 'text-[#0A0A0A]'
              )}
            >
              <Sliders className="size-3.5 text-[#D97706]" />
              <span>STUDIO INSPECTOR</span>
            </div>
            <p className={cn('text-[9px] font-mono', theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]')}>
              PARAMETERS: {mode.toUpperCase()}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                const anyClosed = Object.values(openSections).some((v) => !v)
                setOpenSections({
                  engine: anyClosed,
                  resolution: true,
                  aspect: anyClosed,
                  outputs: anyClosed,
                  task: anyClosed,
                  camera: anyClosed,
                  style: anyClosed,
                })
              }}
              className={cn(
                'px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border transition-colors cursor-pointer',
                theme === 'dark'
                  ? 'border-white/10 bg-white/5 text-stone-400 hover:text-white'
                  : 'border-black/10 bg-black/5 text-stone-600 hover:text-black'
              )}
              title="Expand or collapse all sections"
            >
              {Object.values(openSections).every(Boolean) ? 'COLLAPSE' : 'EXPAND ALL'}
            </button>
            <button
              onClick={onCloseParams}
              className={cn(
                'p-1 rounded-md transition-colors cursor-pointer',
                theme === 'dark' ? 'hover:bg-white/5 text-stone-300' : 'hover:bg-black/5 text-stone-700'
              )}
              title="Hide inspector"
            >
              <PanelRightClose className="size-4" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-5 font-mono text-xs">
          {/* MASTER SYSTEM DIRECTIVE & PRESET RULES */}
          <div
            className={cn(
              'p-3.5 rounded-xl border transition-all space-y-3',
              isSystemRuleEnabled && systemRuleId !== 'none'
                ? 'border-amber-500/40 bg-amber-500/10'
                : theme === 'dark'
                  ? 'border-white/10 bg-[#141416]'
                  : 'border-black/10 bg-white'
            )}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Zap
                  className={cn(
                    'size-4 transition-colors',
                    isSystemRuleEnabled && systemRuleId !== 'none' ? 'text-amber-400 fill-amber-400' : 'text-stone-400'
                  )}
                />
                <div>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        'font-bold text-[11px] tracking-wide',
                        isSystemRuleEnabled && systemRuleId !== 'none'
                          ? 'text-amber-400'
                          : theme === 'dark'
                            ? 'text-stone-200'
                            : 'text-stone-800'
                      )}
                    >
                      MASTER SYSTEM DIRECTIVE
                    </span>
                  </div>
                  <p className={cn('text-[9px] leading-tight', theme === 'dark' ? 'text-stone-400' : 'text-stone-500')}>
                    Injected on top of prompts for Video & Image models
                  </p>
                </div>
              </div>

              <TactileSwitch
                size="md"
                checked={isSystemRuleEnabled && systemRuleId !== 'none'}
                onChange={(checked) => {
                  if (checked) {
                    if (systemRuleId === 'none') {
                      onSelectSystemRule('cinematic_master')
                    } else {
                      onToggleSystemRule(true)
                    }
                  } else {
                    onToggleSystemRule(false)
                  }
                }}
              />
            </div>

            {isSystemRuleEnabled && systemRuleId !== 'none' ? (
              <div
                className={cn(
                  'p-2.5 rounded-lg border text-[10px] space-y-1.5',
                  theme === 'dark' ? 'border-amber-500/30 bg-black/40' : 'border-amber-500/40 bg-amber-50/70'
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-bold text-amber-500 truncate">{activePresetObj?.name || 'Custom Rule'}</span>
                    <span className="text-[8px] font-mono font-bold px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-400 border border-amber-500/30 shrink-0">
                      {activePresetObj?.badge || 'ACTIVE'}
                    </span>
                  </div>
                  <span className="text-[9px] font-mono text-emerald-400 font-bold flex items-center gap-1 shrink-0">
                    <span className="size-1.5 rounded-full bg-emerald-400" />
                    ACTIVE
                  </span>
                </div>
                {activePresetObj?.description && (
                  <p className="text-[9px] opacity-75 line-clamp-2 font-sans">{activePresetObj.description}</p>
                )}
              </div>
            ) : (
              <div
                className={cn(
                  'p-2.5 rounded-lg border text-[10px] flex items-center justify-between',
                  theme === 'dark'
                    ? 'border-white/5 bg-stone-900/40 text-stone-400'
                    : 'border-black/5 bg-stone-100/70 text-stone-600'
                )}
              >
                <span>Direct Prompt Mode · No rule injected</span>
                <button
                  type="button"
                  onClick={() => onSelectSystemRule('cinematic_master')}
                  className="text-[9px] font-bold text-amber-500 hover:underline cursor-pointer"
                >
                  Turn On
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onOpenRulesModal}
              className={cn(
                'w-full py-2 px-3 rounded-lg border text-[10px] font-mono font-bold transition-all flex items-center justify-between cursor-pointer group',
                isSystemRuleEnabled && systemRuleId !== 'none'
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 shadow-xs'
                  : theme === 'dark'
                    ? 'border-white/10 bg-white/5 text-stone-300 hover:bg-white/10'
                    : 'border-black/10 bg-black/5 text-stone-700 hover:bg-black/10'
              )}
            >
              <span className="flex items-center gap-1.5">
                <Sparkles className="size-3.5 text-amber-400" />
                Browse 16+ Rules & Custom Directives
              </span>
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-black/30 text-amber-400 border border-amber-500/30 group-hover:bg-amber-500/30">
                {customRules.length > 0 ? `+${customRules.length} Custom` : 'Open'}
              </span>
            </button>

            <div className="space-y-1">
              <div className="text-[9px] font-mono font-bold text-stone-400 uppercase tracking-wider">Quick Presets</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onSelectSystemRule('none')}
                  className={cn(
                    'p-2 text-left rounded-md border text-[10px] transition-all flex items-center justify-between cursor-pointer',
                    systemRuleId === 'none' || !isSystemRuleEnabled
                      ? 'border-[#D97706] bg-[#D97706]/15 font-bold text-[#D97706]'
                      : theme === 'dark'
                        ? 'border-white/10 bg-[#161619] text-[#A8A29E] hover:bg-[#1C1C20] hover:text-[#F4F0E9]'
                        : 'border-black/10 bg-stone-50 text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                  )}
                >
                  <span className="truncate">None (Direct)</span>
                  {(systemRuleId === 'none' || !isSystemRuleEnabled) && (
                    <Check className="size-3 text-[#D97706] shrink-0" />
                  )}
                </button>

                {SYSTEM_RULE_PRESETS.slice(0, 5).map((p) => {
                  const isSelected = systemRuleId === p.id && isSystemRuleEnabled
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onSelectSystemRule(p.id)}
                      className={cn(
                        'p-2 text-left rounded-md border text-[10px] transition-all flex flex-col justify-between cursor-pointer',
                        isSelected
                          ? 'border-[#D97706] bg-[#D97706]/15 font-bold text-[#D97706]'
                          : theme === 'dark'
                            ? 'border-white/10 bg-[#161619] text-[#A8A29E] hover:bg-[#1C1C20] hover:text-[#F4F0E9]'
                            : 'border-black/10 bg-stone-50 text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                      )}
                      title={p.description}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate font-semibold">{p.name}</span>
                        <span className="text-[8px] font-mono px-1 rounded bg-black/40 text-[#D97706] shrink-0">
                          {p.badge}
                        </span>
                      </div>
                    </button>
                  )
                })}
              </div>

              {customRules.length > 0 && (
                <div className="pt-1.5 space-y-1">
                  <div className="text-[8px] font-mono font-bold text-amber-500 uppercase tracking-wider">
                    My Custom Rules ({customRules.length})
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {customRules.slice(0, 4).map((c) => {
                      const isSelected = systemRuleId === c.id && isSystemRuleEnabled
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => onSelectSystemRule(c.id)}
                          className={cn(
                            'p-2 text-left rounded-md border text-[10px] transition-all flex items-center justify-between cursor-pointer',
                            isSelected
                              ? 'border-[#D97706] bg-[#D97706]/15 font-bold text-[#D97706]'
                              : theme === 'dark'
                                ? 'border-white/10 bg-[#161619] text-[#A8A29E] hover:bg-[#1C1C20] hover:text-[#F4F0E9]'
                                : 'border-black/10 bg-stone-50 text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                          )}
                          title={c.prompt}
                        >
                          <span className="truncate font-semibold">{c.name}</span>
                          <span className="text-[8px] font-mono px-1 rounded bg-amber-500/20 text-[#D97706] shrink-0">
                            {c.badge}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>

            {isSystemRuleEnabled && systemRuleId !== 'none' && (
              <div className="mt-2 space-y-1 pt-1.5 border-t border-white/10 dark:border-white/10 border-black/10">
                <div className="flex items-center justify-between text-[9px]">
                  <span className="font-bold text-amber-500 uppercase">EDIT ACTIVE DIRECTIVE</span>
                  <div className="flex items-center gap-2">
                    {activePresetObj && customSystemPrompt !== activePresetObj.prompt && (
                      <button
                        type="button"
                        onClick={() => onCustomSystemPromptChange(activePresetObj.prompt)}
                        className="text-[8px] text-amber-500 hover:underline cursor-pointer"
                        title="Reset to preset original prompt"
                      >
                        [Reset]
                      </button>
                    )}
                    <span className="text-stone-400 font-mono">{customSystemPrompt.length} chars</span>
                  </div>
                </div>
                <textarea
                  value={customSystemPrompt}
                  onChange={(e) => onCustomSystemPromptChange(e.target.value)}
                  rows={3}
                  placeholder="Write your custom system prompt directive..."
                  className={cn(
                    'w-full text-[10px] font-sans p-2 rounded-md border resize-none leading-relaxed focus:outline-none focus:border-amber-500',
                    theme === 'dark'
                      ? 'bg-black/60 border-amber-500/30 text-stone-200 placeholder-stone-500'
                      : 'bg-white border-amber-500/30 text-stone-900 placeholder-stone-400'
                  )}
                />
              </div>
            )}
          </div>

          {/* (01) ENGINE SWITCHER */}
          <div>
            <button
              type="button"
              onClick={() => toggleSection('engine')}
              className={cn(
                'w-full flex items-center justify-between text-[10px] font-bold mb-1.5 cursor-pointer select-none',
                theme === 'dark' ? 'text-[#A8A29E] hover:text-white' : 'text-[#57534E] hover:text-black'
              )}
            >
              <span className="flex items-center gap-1">
                {openSections.engine ? <ChevronDown className="size-3 text-[#D97706]" /> : <ChevronRight className="size-3 text-[#D97706]" />}
                <span>(01 / 05) MODEL ENGINE</span>
              </span>
              <span className="text-[#D97706]">[{model.code}]</span>
            </button>
            {openSections.engine && (
              <div className="space-y-1">
                {models.map((m) => {
                  const isSelected = model.id === m.id
                  return (
                    <button
                      key={`${m.id}-${m.mode}`}
                      onClick={() => onSelectModel(m)}
                      className={cn(
                        'w-full text-left p-2.5 rounded-lg border transition-all shadow-xs cursor-pointer',
                        isSelected
                          ? 'border-[#D97706] bg-[#D97706]/15'
                          : theme === 'dark'
                            ? 'border-white/10 bg-[#141416] text-[#A8A29E] hover:bg-[#18181B] hover:text-[#F4F0E9]'
                            : 'border-black/10 bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={cn(
                            'font-display font-bold text-xs',
                            theme === 'dark' ? 'text-[#F4F0E9]' : 'text-[#0A0A0A]'
                          )}
                        >
                          {m.name}
                        </span>
                        <span className="text-[9px] uppercase text-[#D97706] font-bold">{m.mode}</span>
                      </div>
                      <div className="text-[9px] opacity-80 mt-0.5 line-clamp-1">{m.spec}</div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* (02) RESOLUTION / CAPABILITIES */}
          <div>
            <div
              className={cn(
                'flex items-center justify-between text-[10px] font-bold mb-1.5',
                theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]'
              )}
            >
              <span>
                (02 / 05) {mode === 'chat' ? 'CONTEXT & LIMITS' : 'RESOLUTION SPEC'}
              </span>
              <span className="text-[#D97706]">
                [{mode === 'chat' ? '1M TOKENS' : mode === 'video' ? videoResolution : imageSize}]
              </span>
            </div>

            {mode === 'chat' ? (
              <div
                className={cn(
                  'p-3 rounded-lg border text-xs space-y-2',
                  theme === 'dark' ? 'border-white/10 bg-[#141416]' : 'border-black/10 bg-white'
                )}
              >
                <div className="font-bold text-amber-500 text-[11px] flex items-center justify-between">
                  <span>{model.name.toUpperCase()}</span>
                  <span className="text-[10px] font-mono text-emerald-500 font-bold">1M OUTPUT</span>
                </div>
                <div className="text-[10px] space-y-1 opacity-80 font-mono">
                  <div>• Max Output Tokens: 1,048,576 (1M)</div>
                  <div>• Thinking Level: HIGH (Vertex AI JSON Auth)</div>
                  <div>• Safety Thresholds: OFF (Unrestricted Studio)</div>
                  <div>• Multimodal: Video frame Q&A, Images & @TAGs</div>
                </div>
              </div>
            ) : mode === 'video' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-4 gap-1.5">
                  {(['360p', '720p', '1080p', '4k'] as VideoResolution[]).map((r) => (
                    <button
                      key={r}
                      onClick={() => setVideoResolution(r)}
                      className={cn(
                        'p-2 text-center rounded-md border font-bold transition-all shadow-xs',
                        videoResolution === r
                          ? 'border-[#D97706] bg-[#D97706]/20 font-black text-[#D97706]'
                          : theme === 'dark'
                            ? 'border-white/10 bg-[#141416] text-[#A8A29E] hover:bg-[#18181B] hover:text-[#F4F0E9]'
                            : 'border-black/10 bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                      )}
                    >
                      <div>{r}</div>
                      <div className="text-[8px] font-normal opacity-70">
                        {r === '720p' ? 'DEFAULT' : r === '1080p' ? 'HD · UPSCALE' : r === '4k' ? 'UHD · UPSCALE' : 'FAST'}
                      </div>
                    </button>
                  ))}
                </div>
                <p className={cn('text-[9px] leading-normal', theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]')}>
                  720p is generated natively and is the fastest. 1080p and 4K are upscaled from the 720p master — expect
                  a slower render and a larger download.
                </p>

                <div className="pt-2 border-t border-white/10 dark:border-white/10 border-black/10 space-y-2">
                  {(() => {
                    const isClampedMode =
                      videoTask === 'interpolate' || videoTask === 'extend' || Boolean(firstFrame && lastFrame)
                    const minSec = 3
                    const maxSec = 15
                    const maxAllowedSec = isClampedMode ? 10 : 15
                    const effectiveCurrent =
                      normalizeOutputVideoDuration(videoDuration, {
                        isInterpolation: isClampedMode,
                        isExtension: videoTask === 'extend',
                      }) || '10s'
                    const currentSec = Math.max(
                      minSec,
                      Math.min(maxAllowedSec, Number.parseInt(effectiveCurrent.replace(/s$/i, ''), 10) || 10)
                    )
                    const progressPercent = ((currentSec - minSec) / (maxSec - minSec)) * 100

                    const handleSelectSec = (nextSec: number) => {
                      const clamped = Math.max(minSec, Math.min(maxAllowedSec, nextSec))
                      setVideoDuration(`${clamped}s`)
                      if (clamped > 10 && model.id !== 'gemini-omni-1.2-flash') {
                        const omni12 = models.find((m) => m.id === 'gemini-omni-1.2-flash')
                        if (omni12) onSelectModel(omni12)
                      }
                    }

                    return (
                      <>
                        <div className="flex items-center justify-between text-[10px] font-bold">
                          <span className={theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]'}>
                            VIDEO TIME (3–15)
                          </span>
                          <span className="text-[#D97706] font-mono text-xs font-black">[{currentSec}]</span>
                        </div>

                        <div
                          className={cn(
                            'p-2.5 rounded-lg border space-y-2',
                            theme === 'dark' ? 'border-white/10 bg-[#141416]' : 'border-black/10 bg-white'
                          )}
                        >
                          {/* Slider / Progress Bar Track */}
                          <div className="relative flex items-center h-5 select-none">
                            <div
                              className={cn(
                                'w-full h-2 rounded-full overflow-hidden border',
                                theme === 'dark' ? 'bg-black/60 border-white/10' : 'bg-stone-200 border-black/10'
                              )}
                            >
                              <div
                                className="h-full bg-gradient-to-r from-amber-600 via-[#D97706] to-amber-400 transition-all duration-100 rounded-full"
                                style={{ width: `${progressPercent}%` }}
                              />
                            </div>

                            {/* Visual Thumb */}
                            <div
                              className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 size-4 rounded-full bg-[#D97706] border-2 border-white dark:border-[#141416] shadow-md transition-all duration-100"
                              style={{ left: `${progressPercent}%` }}
                            />

                            {/* Native Range Slider Input */}
                            <input
                              type="range"
                              min={minSec}
                              max={maxSec}
                              step={1}
                              value={currentSec}
                              aria-label="Video time 3 to 15"
                              onChange={(e) => handleSelectSec(Number.parseInt(e.target.value, 10))}
                              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                            />
                          </div>

                          {/* Scale Ticks 3 to 15 */}
                          <div className="flex items-center justify-between px-0.5">
                            {VIDEO_DURATION_SECONDS_OPTIONS.map((sec) => {
                              const isDisabled = isClampedMode && sec > 10
                              const isSelected = currentSec === sec
                              const isPassed = sec <= currentSec
                              return (
                                <button
                                  key={sec}
                                  type="button"
                                  disabled={isDisabled}
                                  onClick={() => handleSelectSec(sec)}
                                  className={cn(
                                    'flex flex-col items-center gap-0.5 text-[9px] font-mono transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed',
                                    isSelected
                                      ? 'text-[#D97706] font-black scale-110'
                                      : isPassed
                                        ? theme === 'dark'
                                          ? 'text-stone-300 hover:text-white font-semibold'
                                          : 'text-stone-700 hover:text-black font-semibold'
                                        : theme === 'dark'
                                          ? 'text-stone-500 hover:text-stone-300'
                                          : 'text-stone-400 hover:text-stone-700'
                                  )}
                                  title={
                                    isDisabled
                                      ? 'Interpolation & extension support 3–10'
                                      : `Set time to ${sec}`
                                  }
                                >
                                  <span
                                    className={cn(
                                      'w-0.5 h-1 rounded-full',
                                      isSelected
                                        ? 'bg-[#D97706] h-1.5'
                                        : isPassed
                                          ? 'bg-[#D97706]/60'
                                          : theme === 'dark'
                                            ? 'bg-white/15'
                                            : 'bg-black/15'
                                    )}
                                  />
                                  <span>{sec}</span>
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      </>
                    )
                  })()}
                  <p className={cn('text-[9px] leading-normal font-mono', theme === 'dark' ? 'text-stone-500' : 'text-stone-400')}>
                    {videoTask === 'interpolate' || videoTask === 'extend' || Boolean(firstFrame && lastFrame)
                      ? '⚡ Interpolation & per-turn extension support 3–10 (up to 30 total).'
                      : '⚡ Slide from 3 to 15 (default 10). 12 & 15 auto-route to Omni 1.2 Flash.'}
                  </p>
                </div>

                <div className="pt-2 border-t border-white/10 dark:border-white/10 border-black/10 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className={cn('text-[10px] font-bold', theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]')}>
                      RESPONSE DELIVERY
                    </div>
                    <div className="text-[8.5px] opacity-70">
                      {videoDelivery === 'uri' ? 'URI polling for >4MB / 1080p–4K' : 'Inline Base64 SDK stream'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {(['inline', 'uri'] as const).map((deliv) => (
                      <button
                        key={deliv}
                        type="button"
                        onClick={() => setVideoDelivery(deliv)}
                        className={cn(
                          'px-2 py-1 rounded border text-[9px] font-mono font-bold uppercase cursor-pointer transition-all',
                          videoDelivery === deliv
                            ? 'border-[#D97706] bg-[#D97706]/20 text-[#D97706]'
                            : theme === 'dark'
                              ? 'border-white/10 bg-[#141416] text-stone-400 hover:text-white'
                              : 'border-black/10 bg-white text-stone-600 hover:text-black'
                        )}
                      >
                        {deliv}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['512px', '1K', '2K', '4K'] as ImageSize[]).map((sz) => (
                    <button
                      key={sz}
                      onClick={() => setImageSize(sz)}
                      className={cn(
                        'p-2 text-center rounded-md border font-bold transition-all shadow-xs',
                        imageSize === sz
                          ? 'border-[#D97706] bg-[#D97706]/20 font-black text-[#D97706]'
                          : theme === 'dark'
                            ? 'border-white/10 bg-[#141416] text-[#A8A29E] hover:bg-[#18181B] hover:text-[#F4F0E9]'
                            : 'border-black/10 bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                      )}
                    >
                      <div>{sz}</div>
                      <div className="text-[8px] font-normal opacity-70">
                        {sz === '1K' ? 'NATIVE' : sz === '4K' ? 'PRINT' : sz === '2K' ? 'CRISP' : 'DRAFT'}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* (03) ASPECT RATIO */}
          {mode !== 'chat' && (
            <div>
              <div
                className={cn(
                  'flex items-center justify-between text-[10px] font-bold mb-1.5',
                  theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]'
                )}
              >
                <span>(03 / 05) ASPECT COMPOSITION</span>
                <span className="text-[#D97706]">[{aspectRatio}]</span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    { id: '9:16', label: '9:16', sub: 'PORTRAIT', tag: mode === 'video' ? 'DEFAULT' : undefined },
                    { id: '16:9', label: '16:9', sub: 'LANDSCAPE', tag: mode === 'video' ? 'NATIVE' : undefined },
                    { id: '1:1', label: '1:1', sub: 'SQUARE', tag: mode !== 'video' ? 'DEFAULT' : undefined },
                    { id: '4:3', label: '4:3', sub: 'STANDARD' },
                    { id: '21:9', label: '21:9', sub: 'CINEMA' },
                    { id: '3:2', label: '3:2', sub: 'PHOTO' },
                    { id: '2:3', label: '2:3', sub: 'POSTER' },
                    { id: '4:5', label: '4:5', sub: 'SOCIAL' },
                  ] as { id: AspectRatio; label: string; sub: string; tag?: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setAspectRatio(item.id)}
                    className={cn(
                      'py-1.5 px-1 text-center rounded-md border font-bold transition-all shadow-xs flex flex-col items-center justify-center cursor-pointer',
                      aspectRatio === item.id
                        ? 'border-[#D97706] bg-[#D97706]/20 font-black text-[#D97706]'
                        : theme === 'dark'
                          ? 'border-white/10 bg-[#141416] text-[#A8A29E] hover:bg-[#18181B] hover:text-[#F4F0E9]'
                          : 'border-black/10 bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                    )}
                  >
                    <span className="text-[11px] leading-tight">{item.label}</span>
                    <span className="text-[7.5px] font-mono tracking-tight opacity-70 mt-0.5">
                      {item.tag || item.sub}
                    </span>
                  </button>
                ))}
              </div>
              {mode === 'video' && (
                <p className={cn('mt-1.5 text-[9px] leading-normal font-mono', theme === 'dark' ? 'text-stone-500' : 'text-stone-400')}>
                  ⚡ Omni Flash Video: Natively outputs in 16:9 & 9:16, and formats 1:1, 4:3, 21:9, 3:2, 2:3, and 4:5 with
                  cinematic composition framing.
                </p>
              )}
            </div>
          )}

          {/* NUMBER OF OUTPUTS */}
          {mode !== 'chat' && (
            <div>
              <div
                className={cn(
                  'flex items-center justify-between text-[10px] font-bold mb-1.5',
                  theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]'
                )}
              >
                <span>NUMBER OF OUTPUTS (VARIATIONS)</span>
                <span className="text-[#D97706]">
                  [{outputCount} OUTPUT{outputCount > 1 ? 'S' : ''}]
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {([1, 2, 3, 4] as OutputCount[]).map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => setOutputCount(count)}
                    className={cn(
                      'py-2 px-1 text-center rounded-md border transition-all shadow-xs flex flex-col items-center justify-center cursor-pointer',
                      outputCount === count
                        ? 'border-[#D97706] bg-[#D97706]/20 font-black text-[#D97706]'
                        : theme === 'dark'
                          ? 'border-white/10 bg-[#141416] text-[#A8A29E] hover:bg-[#18181B] hover:text-[#F4F0E9]'
                          : 'border-black/10 bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                    )}
                  >
                    <span className="text-xs font-bold">{count}x</span>
                    <span className="text-[8px] opacity-70 mt-0.5 font-mono">
                      {count === 1 ? 'SINGLE' : count === 4 ? '4-GRID' : `${count} TAKES`}
                    </span>
                  </button>
                ))}
              </div>
              <div className={cn('text-[9px] mt-1 font-mono', theme === 'dark' ? 'text-stone-500' : 'text-stone-400')}>
                {mode === 'video'
                  ? '⚡ Omni Flash Video: Synthesizes up to 4 parallel video takes concurrently via parallel API calls.'
                  : 'Synthesizes up to 4 parallel variations in a single generation directive (Gemini & Omni docs).'}
              </div>
            </div>
          )}

          {/* OMNI MULTIMODAL TASK */}
          {mode === 'video' && (
            <div>
              <div
                className={cn(
                  'flex items-center justify-between text-[10px] font-bold mb-1.5',
                  theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]'
                )}
              >
                <span>OMNI PIPELINE TASK</span>
                <span className="text-[#D97706]">[{videoTask.toUpperCase()}]</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { id: 'text_to_video', label: 'TEXT TO VIDEO', desc: 'Direct prompt synthesis' },
                  { id: 'image_to_video', label: 'IMAGE TO VIDEO', desc: 'Animate opening frame' },
                  { id: 'interpolate', label: 'INTERPOLATION', desc: '1st & last frame transition' },
                  { id: 'reference_to_video', label: 'MULTIMODAL REFS', desc: 'Character/subject likeness' },
                  { id: 'extend', label: 'EXTEND SCENE', desc: `≤${activeMaxSourceVideoSeconds}s source → +3s–10s tail` },
                  { id: 'edit', label: 'EDIT VIDEO', desc: `≤${activeMaxSourceVideoSeconds}s source → prompt edit` },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      const nextTask = t.id as VideoTask
                      setVideoTask(nextTask)
                      if (nextTask !== 'interpolate' && nextTask !== 'image_to_video') {
                        setFirstFrame(null)
                        setLastFrame(null)
                        setPrompt((prev) =>
                          prev.replace(/<FIRST_FRAME>\s*/g, '').replace(/<LAST_FRAME>\s*/g, '').trim()
                        )
                      } else if (nextTask === 'image_to_video') {
                        setLastFrame(null)
                        setPrompt((prev) => prev.replace(/<LAST_FRAME>\s*/g, '').trim())
                      }
                      if (nextTask !== 'extend' && nextTask !== 'edit') {
                        setAttachments((prev) => prev.filter((a) => a.name !== 'source_video.mp4'))
                        setLastInteractionId(null)
                      }
                      if (nextTask === 'interpolate' && !prompt.includes('<LAST_FRAME>')) {
                        setPrompt((prev) =>
                          prev ? `<FIRST_FRAME> <LAST_FRAME> ${prev}`.trim() : '<FIRST_FRAME> <LAST_FRAME> '
                        )
                      } else if (nextTask === 'extend' || nextTask === 'edit') {
                        if (nextTask === 'extend' && !prompt.includes('Extend')) {
                          setPrompt((prev) =>
                            prev ? `Extend this video: ${prev}` : 'Extend this video: continue the scene seamlessly.'
                          )
                        }
                        if (nextTask === 'edit' && !prompt.includes('Keep everything else the same')) {
                          setPrompt((prev) => (prev ? `Keep everything else the same, but ${prev}` : ''))
                        }
                        const hasExistingVideo = attachments.some(
                          (a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)
                        )
                        if (!hasExistingVideo) {
                          const lastVideoMsg = [...messages].reverse().find((m) => m.mediaKind === 'Video' && m.mediaUrl)
                          if (lastVideoMsg && lastVideoMsg.mediaUrl) {
                            const targetUrl = lastVideoMsg.mediaUrl
                            const matchingItem = lastVideoMsg.mediaItems?.find((m) => m.url === targetUrl)
                            setLastInteractionId(
                              lastVideoMsg.interactionId && matchingItem?.chainable !== false
                                ? lastVideoMsg.interactionId
                                : null
                            )
                            const autoAttachment: MediaAttachment = {
                              name: 'source_video.mp4',
                              kind: 'Video',
                              mimeType: inferMediaMimeType(targetUrl, undefined, 'video/mp4'),
                              dataUrl: targetUrl,
                              uploadUrl: targetUrl,
                            }
                            setAttachments((prev) => [
                              autoAttachment,
                              ...prev.filter(
                                (a) => !(a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl))
                              ),
                            ])
                            onNotice(
                              nextTask === 'edit'
                                ? 'Attached latest video as the edit source'
                                : 'Attached latest video for extension (+10s)'
                            )
                          }
                        }
                      }
                    }}
                    className={cn(
                      'p-2 text-left rounded-md border transition-all shadow-xs flex flex-col justify-between',
                      videoTask === t.id
                        ? 'border-[#D97706] bg-[#D97706]/15 font-bold text-[#D97706]'
                        : theme === 'dark'
                          ? 'border-white/10 bg-[#141416] text-[#A8A29E] hover:bg-[#18181B] hover:text-[#F4F0E9]'
                          : 'border-black/10 bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                    )}
                  >
                    <div className="text-[10px] font-bold truncate">{t.label}</div>
                    <div className="text-[8px] opacity-70 mt-0.5 line-clamp-1">{t.desc}</div>
                  </button>
                ))}
              </div>
              <p className={cn('mt-1.5 text-[9px] leading-normal', theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]')}>
                {videoTask === 'reference_to_video'
                  ? `Reference clips: up to ${MAX_VIDEOS_PER_REQUEST} videos. Short clips (≤3s each) work best as extra <VIDEO_REF_n> style subjects; longer clips compete with the main scene.`
                  : videoTask === 'extend' || videoTask === 'edit'
                    ? `Edit/extend works on exactly one source clip (Video1, ≤${activeMaxSourceVideoSeconds}s). Drop/paste it in the source box above — longer clips are rejected, so trim first.`
                    : 'Interpolation takes exactly two frame boxes (first + last). Images 3+ in that mode become references.'}
              </p>
            </div>
          )}

          {/* (04) CAMERA / THINKING */}
          {mode === 'video' ? (
            <div>
              <button
                type="button"
                onClick={() => toggleSection('camera')}
                className={cn(
                  'w-full flex items-center justify-between text-[10px] font-bold mb-1.5 cursor-pointer select-none',
                  theme === 'dark' ? 'text-[#A8A29E] hover:text-white' : 'text-[#57534E] hover:text-black'
                )}
              >
                <span className="flex items-center gap-1">
                  {openSections.camera ? <ChevronDown className="size-3 text-[#D97706]" /> : <ChevronRight className="size-3 text-[#D97706]" />}
                  <span>(04 / 05) CAMERA TRAJECTORY</span>
                </span>
                <span className="text-[#D97706] font-mono">[{cameraPreset ? 'DIRECTIVE ACTIVE' : 'NONE'}]</span>
              </button>
              {openSections.camera && (
                <div className="space-y-1">
                  {CAMERA_PRESETS.map((c) => {
                    const isSelected = cameraPreset === c.value
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setCameraPreset(isSelected ? '' : c.value)}
                        className={cn(
                          'w-full text-left p-2 rounded-md border text-[11px] transition-all flex items-center justify-between shadow-xs cursor-pointer',
                          isSelected
                            ? 'border-[#D97706] bg-[#D97706]/15 font-bold text-[#D97706]'
                            : theme === 'dark'
                              ? 'border-white/10 bg-[#141416] text-[#A8A29E] hover:bg-[#18181B] hover:text-[#F4F0E9]'
                              : 'border-black/10 bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                        )}
                      >
                        <div className="flex flex-col min-w-0 pr-2">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate">{c.label}</span>
                            {c.id === 'none' && (
                              <span className="text-[7.5px] font-mono font-bold px-1 py-0.2 rounded bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                                CLEAN PROMPT
                              </span>
                            )}
                          </div>
                          <span className="text-[8.5px] font-normal opacity-60 truncate mt-0.5">{c.desc}</span>
                        </div>
                        {isSelected && <Check className="size-3 text-[#D97706] shrink-0" />}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          ) : (
            <div>
              <div
                className={cn(
                  'flex items-center justify-between text-[10px] font-bold mb-1.5',
                  theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]'
                )}
              >
                <span>(04 / 05) REASONING LEVEL</span>
                <span className="text-[#D97706]">[{thinkingLevel}]</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => setThinkingLevel('minimal')}
                  className={cn(
                    'p-2.5 text-left rounded-lg border transition-all shadow-xs cursor-pointer',
                    thinkingLevel === 'minimal'
                      ? 'border-[#D97706] bg-[#D97706]/20 font-bold'
                      : theme === 'dark'
                        ? 'border-white/10 bg-[#141416] text-[#A8A29E] hover:bg-[#18181B] hover:text-[#F4F0E9]'
                        : 'border-black/10 bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                  )}
                >
                  <div className="font-bold">MINIMAL</div>
                  <div className="text-[9px] opacity-70">Fast generation</div>
                </button>
                <button
                  onClick={() => setThinkingLevel('high')}
                  className={cn(
                    'p-2.5 text-left rounded-lg border transition-all shadow-xs cursor-pointer',
                    thinkingLevel === 'high'
                      ? 'border-[#D97706] bg-[#D97706]/20 font-bold'
                      : theme === 'dark'
                        ? 'border-white/10 bg-[#141416] text-[#A8A29E] hover:bg-[#18181B] hover:text-[#F4F0E9]'
                        : 'border-black/10 bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                  )}
                >
                  <div className="font-bold">HIGH</div>
                  <div className="text-[9px] opacity-70">Deep composition</div>
                </button>
              </div>
            </div>
          )}

          {/* (05) ACOUSTICS / STYLE */}
          {mode === 'video' ? (
            <div>
              <button
                type="button"
                onClick={() => toggleSection('style')}
                className={cn(
                  'w-full flex items-center justify-between text-[10px] font-bold mb-1.5 cursor-pointer select-none',
                  theme === 'dark' ? 'text-[#A8A29E] hover:text-white' : 'text-[#57534E] hover:text-black'
                )}
              >
                <span className="flex items-center gap-1">
                  {openSections.style ? <ChevronDown className="size-3 text-[#D97706]" /> : <ChevronRight className="size-3 text-[#D97706]" />}
                  <span>(05 / 05) ACOUSTICS & FOLEY</span>
                </span>
                <span className="text-[#D97706] font-mono">[{audioMood ? 'DIRECTIVE ACTIVE' : 'NONE'}]</span>
              </button>
              {openSections.style && (
                <div className="space-y-1">
                  {AUDIO_PRESETS.map((a) => {
                    const isSelected = audioMood === a.value
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => setAudioMood(isSelected ? '' : a.value)}
                        className={cn(
                          'w-full text-left p-2 rounded-md border text-[11px] transition-all flex items-center justify-between shadow-xs cursor-pointer',
                          isSelected
                            ? 'border-[#D97706] bg-[#D97706]/15 font-bold text-[#D97706]'
                            : theme === 'dark'
                              ? 'border-white/10 bg-[#141416] text-[#A8A29E] hover:bg-[#18181B] hover:text-[#F4F0E9]'
                              : 'border-black/10 bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                        )}
                      >
                        <div className="flex flex-col min-w-0 pr-2">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate">{a.label}</span>
                            {a.id === 'none' && (
                              <span className="text-[7.5px] font-mono font-bold px-1 py-0.2 rounded bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                                CLEAN PROMPT
                              </span>
                            )}
                          </div>
                          <span className="text-[8.5px] font-normal opacity-60 truncate mt-0.5">{a.desc}</span>
                        </div>
                        {isSelected && <Check className="size-3 text-[#D97706] shrink-0" />}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          ) : mode === 'image' ? (
            <div>
              <button
                type="button"
                onClick={() => toggleSection('style')}
                className={cn(
                  'w-full flex items-center justify-between text-[10px] font-bold mb-1.5 cursor-pointer select-none',
                  theme === 'dark' ? 'text-[#A8A29E] hover:text-white' : 'text-[#57534E] hover:text-black'
                )}
              >
                <span className="flex items-center gap-1">
                  {openSections.style ? <ChevronDown className="size-3 text-[#D97706]" /> : <ChevronRight className="size-3 text-[#D97706]" />}
                  <span>(05 / 05) STYLE DIRECTIVE</span>
                </span>
                <span className="text-[#D97706] font-mono">[{selectedStyle || 'NONE'}]</span>
              </button>
              {openSections.style && (
                <div className="space-y-1">
                  {STYLE_PRESETS.map((s) => {
                    const isSelected = selectedStyle === s.id
                    return (
                      <button
                        key={s.id}
                        onClick={() => setSelectedStyle(isSelected ? null : s.id)}
                        className={cn(
                          'w-full text-left p-2 rounded-md border text-[11px] transition-all flex items-center justify-between shadow-xs cursor-pointer',
                          isSelected
                            ? 'border-[#D97706] bg-[#D97706]/15 font-bold'
                            : theme === 'dark'
                              ? 'border-white/10 bg-[#141416] text-[#A8A29E] hover:bg-[#18181B] hover:text-[#F4F0E9]'
                              : 'border-black/10 bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                        )}
                      >
                        <span>{s.name}</span>
                        {isSelected && <Check className="size-3 text-[#D97706]" />}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          ) : null}

          {lastInteractionId && (
            <div
              className={cn(
                'p-2.5 rounded-lg border shadow-xs',
                theme === 'dark' ? 'bg-[#18181B] border-amber-500/30' : 'bg-amber-50/50 border-amber-500/30'
              )}
            >
              <div className="flex items-center justify-between font-bold text-[10px]">
                <span className="flex items-center gap-1.5 text-amber-500">
                  <Workflow className="size-3" />
                  <span>ACTIVE MULTI-TURN CHAIN</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setLastInteractionId(null)
                    onNotice('Interaction chain reset to initial turn.')
                  }}
                  className="text-amber-500 hover:underline cursor-pointer font-mono text-[9px] font-bold"
                >
                  [RESET CHAIN]
                </button>
              </div>
              <div
                className={cn(
                  'text-[9px] font-mono truncate mt-1 flex items-center justify-between gap-1',
                  theme === 'dark' ? 'text-stone-300' : 'text-stone-700'
                )}
              >
                <span className="truncate">ID: {lastInteractionId}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(lastInteractionId)
                    onNotice('Copied Interaction ID')
                  }}
                  className="hover:text-amber-500 p-0.5 cursor-pointer shrink-0"
                  title="Copy Interaction ID"
                >
                  <Copy className="size-2.5" />
                </button>
              </div>
              <p className="text-[8.5px] opacity-70 mt-1 font-mono leading-tight">
                Subsequent requests automatically pass previous_interaction_id to maintain server-side conversation
                state & implicit caching.
              </p>
            </div>
          )}
        </div>

        <div
          className={cn(
            'mt-auto p-4 border-t font-mono text-[10px] rounded-lg m-2',
            theme === 'dark' ? 'border-white/10 bg-[#141416] text-[#A8A29E]' : 'border-black/10 bg-white/70 text-[#57534E]'
          )}
        >
          <div
            className={cn(
              'flex items-center justify-between font-bold mb-1',
              theme === 'dark' ? 'text-[#F4F0E9]' : 'text-[#0A0A0A]'
            )}
          >
            <span>INSPECTOR STATUS</span>
            <span className="text-[#D97706]">SYNCHRONIZED</span>
          </div>
          <p className="leading-tight">All parameters automatically bound to request payload in `/api/chat`.</p>
        </div>
      </aside>
    </>
  )
}
