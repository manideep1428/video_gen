'use client'

import { useEffect, type RefObject } from 'react'
import {
  ArrowRight,
  ArrowUp,
  AtSign,
  Film,
  ImagePlus,
  Maximize2,
  Mic,
  Play,
  Plus,
  Sparkles,
  Square,
  X,
  Zap,
} from 'lucide-react'
import { TagAutocompletePopup } from '@/components/tag-input-bar'
import { TactileSwitch } from '@/components/system-rules-modal'
import type { ReferenceItem } from '@/components/reference-library'
import { isVideoMedia } from '@/lib/reference-tags'
import { MAX_SOURCE_VIDEO_BYTES, sourceVideoLimitLabel } from '@/lib/video-limits'
import { cn } from '@/lib/utils'
import {
  getReferenceTag,
  renderHighlightedPrompt,
  type AspectRatio,
  type HoveredTagPreview,
  type ImageSize,
  type MediaAttachment,
  type ModalMediaState,
  type Mode,
  type OutputCount,
  type VideoResolution,
  type VideoTask,
} from './studio-types'

export function StudioComposer({
  theme,
  mode,
  videoTask,
  videoResolution,
  videoDuration,
  imageSize,
  aspectRatio,
  outputCount,
  prompt,
  setPrompt,
  isLoading,
  mounted,
  chatId,
  isDragging,
  setIsDragging,
  attachments,
  setAttachments,
  uploadingAttachmentNames,
  activeTagRefs,
  promptTags,
  referencesByTag,
  availableReferenceList,
  autocompleteQuery,
  setAutocompleteQuery,
  firstFrame,
  lastFrame,
  frameDragRole,
  setFrameDragRole,
  firstFrameInputRef,
  lastFrameInputRef,
  sourceVideoAttachment,
  sourceVideoUrl,
  sourceVideoSeconds,
  sourceVideoTooLong,
  sourceVideoDragActive,
  setSourceVideoDragActive,
  sourceVideoInputRef,
  activeMaxSourceVideoSeconds,
  fileRef,
  textareaRef,
  backdropRef,
  isSystemRuleEnabled,
  systemRuleId,
  activePresetBadge,
  onChooseFiles,
  onSelectAutocompleteTag,
  onRemoveTag,
  onSetModalMedia,
  onSetHoveredTagPreview,
  onKeyDown,
  onProcessClipboard,
  onAnnouncePastedScript,
  onSubmitPrompt,
  onOpenRulesModal,
  onSelectSystemRule,
  onToggleSystemRule,
  onNotice,
  onApplyFrameFiles,
  onFramePaste,
  onClearFrame,
  onApplySourceVideoFiles,
  onSourceVideoPaste,
  onClearSourceVideo,
  onSetVideoTask,
  onSetVideoResolution,
  onSetVideoDuration,
  onSetImageSize,
  onSetAspectRatio,
  onSetOutputCount,
}: {
  theme: 'dark' | 'light'
  mode: Mode
  videoTask: VideoTask
  videoResolution: VideoResolution
  videoDuration: string
  imageSize: ImageSize
  aspectRatio: AspectRatio
  outputCount: OutputCount
  prompt: string
  setPrompt: (val: string) => void
  isLoading: boolean
  mounted: boolean
  chatId: string
  isDragging: boolean
  setIsDragging: (val: boolean) => void
  attachments: MediaAttachment[]
  setAttachments: React.Dispatch<React.SetStateAction<MediaAttachment[]>>
  uploadingAttachmentNames: Set<string>
  activeTagRefs: { tag: string; ref: ReferenceItem }[]
  promptTags: string[]
  referencesByTag: Map<string, ReferenceItem>
  availableReferenceList: ReferenceItem[]
  autocompleteQuery: string | null
  setAutocompleteQuery: (val: string | null) => void
  firstFrame: MediaAttachment | null
  lastFrame: MediaAttachment | null
  frameDragRole: 'first' | 'last' | null
  setFrameDragRole: React.Dispatch<React.SetStateAction<'first' | 'last' | null>>
  firstFrameInputRef: RefObject<HTMLInputElement | null>
  lastFrameInputRef: RefObject<HTMLInputElement | null>
  sourceVideoAttachment: MediaAttachment | null
  sourceVideoUrl: string
  sourceVideoSeconds: number | null
  sourceVideoTooLong: boolean
  sourceVideoDragActive: boolean
  setSourceVideoDragActive: (val: boolean) => void
  sourceVideoInputRef: RefObject<HTMLInputElement | null>
  activeMaxSourceVideoSeconds: number
  fileRef: RefObject<HTMLInputElement | null>
  textareaRef: RefObject<HTMLTextAreaElement | null>
  backdropRef: RefObject<HTMLDivElement | null>
  isSystemRuleEnabled: boolean
  systemRuleId: string
  activePresetBadge?: string
  onChooseFiles: (files?: FileList | File[] | null) => void
  onSelectAutocompleteTag: (tag: string) => void
  onRemoveTag: (tag: string) => void
  onSetModalMedia: (media: ModalMediaState | null) => void
  onSetHoveredTagPreview: (preview: HoveredTagPreview | null) => void
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void
  onProcessClipboard: (clipboardData: DataTransfer | null) => boolean
  onAnnouncePastedScript: (text: string) => void
  onSubmitPrompt: () => void
  onOpenRulesModal: () => void
  onSelectSystemRule: (id: string) => void
  onToggleSystemRule: (enabled: boolean) => void
  onNotice: (msg: string) => void
  onApplyFrameFiles: (role: 'first' | 'last', files?: FileList | File[] | null) => void
  onFramePaste: (role: 'first' | 'last', e: { clipboardData: DataTransfer | null; preventDefault: () => void }) => void
  onClearFrame: (role: 'first' | 'last') => void
  onApplySourceVideoFiles: (files?: FileList | File[] | null) => void
  onSourceVideoPaste: (e: { clipboardData: DataTransfer | null; preventDefault: () => void }) => void
  onClearSourceVideo: () => void
  onSetVideoTask: React.Dispatch<React.SetStateAction<VideoTask>>
  onSetVideoResolution: (res: VideoResolution) => void
  onSetVideoDuration: (dur: string) => void
  onSetImageSize: (sz: ImageSize) => void
  onSetAspectRatio: (ar: AspectRatio) => void
  onSetOutputCount: (cnt: OutputCount) => void
}) {
  // Auto-resize textarea: compact 1-liner when empty, smoothly expands up to 220px on multi-line / large text
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    if (!prompt) {
      el.style.height = '34px'
      if (backdropRef.current) {
        backdropRef.current.scrollTop = 0
      }
      return
    }
    el.style.height = 'auto'
    const nextHeight = Math.min(Math.max(el.scrollHeight, 34), 220)
    el.style.height = `${nextHeight}px`
    if (backdropRef.current) {
      backdropRef.current.scrollTop = el.scrollTop
    }
  }, [prompt, textareaRef, backdropRef])

  return (
    <div className="absolute bottom-2.5 sm:bottom-3.5 inset-x-0 z-20 px-3 sm:px-6 md:px-8 pointer-events-none">
      <div className="mx-auto w-full max-w-3xl pointer-events-auto">
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setIsDragging(true)
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              setIsDragging(false)
            }
          }}
          onDrop={(e) => {
            e.preventDefault()
            setIsDragging(false)
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
              void onChooseFiles(e.dataTransfer.files)
            }
          }}
          className={cn(
            'relative rounded-[22px] px-2.5 py-2 border transition-all duration-150',
            isDragging
              ? 'border-blue-500 bg-blue-500/10'
              : theme === 'dark'
                ? 'border-white/10 bg-[#212124] text-white'
                : 'border-black/10 bg-[#F4F4F6] text-stone-900'
          )}
        >
          {/* Drag and Drop Active Overlay */}
          {isDragging && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/85 backdrop-blur-xs text-blue-400 font-mono text-xs font-bold gap-1 rounded-[26px] border-2 border-dashed border-blue-500">
              <ImagePlus className="size-6 animate-bounce" />
              <span>Drop files to attach</span>
            </div>
          )}

          {/* 0a. Edit/extend source slot */}
          {mode === 'video' && (videoTask === 'edit' || videoTask === 'extend') && (
            <div className="px-1 pb-2">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-amber-500 flex items-center gap-1">
                  <Film className="size-2.5" />
                  {videoTask === 'edit' ? 'Edit source' : 'Extend source'}
                </span>
                <span className={cn('text-[9px] font-mono', theme === 'dark' ? 'text-stone-400' : 'text-stone-600')}>
                  {sourceVideoLimitLabel(activeMaxSourceVideoSeconds)}
                </span>
              </div>
              <div className="flex items-stretch gap-2">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => sourceVideoInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      sourceVideoInputRef.current?.click()
                    }
                  }}
                  onPaste={onSourceVideoPaste}
                  onDragOver={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    setSourceVideoDragActive(true)
                  }}
                  onDragLeave={() => setSourceVideoDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    setSourceVideoDragActive(false)
                    onApplySourceVideoFiles(e.dataTransfer.files)
                  }}
                  title={`Source video (Video1) — drop, paste (Ctrl+V) or click. Max ${activeMaxSourceVideoSeconds}s.`}
                  className={cn(
                    'group relative h-20 min-w-0 flex-1 rounded-lg overflow-hidden border-2 border-dashed cursor-pointer transition-colors outline-none',
                    sourceVideoAttachment
                      ? sourceVideoTooLong
                        ? 'border-red-500 hover:border-red-400'
                        : 'border-amber-500/70 hover:border-amber-400'
                      : sourceVideoDragActive
                        ? 'border-amber-400 bg-amber-500/10'
                        : theme === 'dark'
                          ? 'border-white/20 bg-black/20 hover:border-white/40'
                          : 'border-black/20 bg-black/5 hover:border-black/40'
                  )}
                >
                  {sourceVideoAttachment ? (
                    <>
                      <video
                        src={sourceVideoUrl}
                        muted
                        playsInline
                        preload="metadata"
                        className="size-full object-cover"
                      />
                      <span className="absolute top-1 left-1 px-1 py-0.5 rounded bg-black/75 text-[8px] font-mono font-bold text-amber-300 pointer-events-none">
                        SOURCE · Video1
                      </span>
                      <span
                        className={cn(
                          'absolute bottom-1 left-1 px-1 py-0.5 rounded bg-black/75 text-[8px] font-mono pointer-events-none',
                          sourceVideoTooLong ? 'text-red-300' : 'text-white/85'
                        )}
                      >
                        {sourceVideoSeconds !== null
                          ? `${sourceVideoSeconds.toFixed(1)}s / ${activeMaxSourceVideoSeconds}s`
                          : 'checking length…'}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onClearSourceVideo()
                        }}
                        className="absolute top-1 right-1 size-4 rounded-full bg-black/75 hover:bg-black text-white/80 hover:text-white flex items-center justify-center"
                        title="Remove source video"
                      >
                        <X className="size-2.5" />
                      </button>
                    </>
                  ) : (
                    <div className="size-full flex flex-col items-center justify-center gap-0.5 text-center px-2">
                      <Film className="size-3.5 text-amber-500" />
                      <span className="text-[9px] font-mono font-bold">SOURCE VIDEO</span>
                      <span className={cn('text-[8px]', theme === 'dark' ? 'text-stone-400' : 'text-stone-600')}>
                        drop · paste · click
                      </span>
                      <span className={cn('text-[8px] font-mono', theme === 'dark' ? 'text-amber-400/80' : 'text-amber-600')}>
                        ≤{activeMaxSourceVideoSeconds}s · ≤{Math.round(MAX_SOURCE_VIDEO_BYTES / (1024 * 1024))}MB
                      </span>
                    </div>
                  )}
                </div>
                <input
                  ref={sourceVideoInputRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => {
                    onApplySourceVideoFiles(e.target.files)
                    e.target.value = ''
                  }}
                />
              </div>
              <p
                className={cn(
                  'mt-1 text-[9px] font-mono',
                  sourceVideoTooLong ? 'text-red-500' : theme === 'dark' ? 'text-stone-400' : 'text-stone-600'
                )}
              >
                {sourceVideoTooLong
                  ? `This clip is ${sourceVideoSeconds?.toFixed(1)}s — the documented limit is ${activeMaxSourceVideoSeconds}s. Trim the clip before ${videoTask === 'edit' ? 'editing' : 'extending'}.`
                  : sourceVideoAttachment
                    ? `${sourceVideoAttachment.name} · sent as Video1. The model ${videoTask === 'edit' ? 'edits only this clip' : 'extends only this clip'} — describe the change below.`
                    : `${videoTask === 'edit' ? 'Edit' : 'Extend'} needs one source clip (≤${activeMaxSourceVideoSeconds}s). Drop/paste a file or click the box.`}
              </p>
            </div>
          )}

          {/* 0. Interpolation frames: fixed first/last slots */}
          {mode === 'video' && (videoTask === 'interpolate' || firstFrame || lastFrame) && (
            <div className="px-1 pb-2">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-amber-500 flex items-center gap-1">
                  <Film className="size-2.5" />
                  Interpolation frames
                </span>
                <span className={cn('text-[9px] font-mono', theme === 'dark' ? 'text-stone-400' : 'text-stone-600')}>
                  Image1 = first · Image2 = last
                </span>
              </div>
              <div className="flex items-stretch gap-2">
                {(['first', 'last'] as const).map((role) => {
                  const frame = role === 'first' ? firstFrame : lastFrame
                  const inputRef = role === 'first' ? firstFrameInputRef : lastFrameInputRef
                  const isFrameDragging = frameDragRole === role
                  const frameUrl = frame ? frame.uploadUrl || frame.dataUrl : ''
                  return (
                    <div key={role} className="flex items-center gap-2 flex-1 min-w-0">
                      {role === 'last' && <ArrowRight className="size-3 shrink-0 text-amber-500/70" />}
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => inputRef.current?.click()}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            inputRef.current?.click()
                          }
                        }}
                        onPaste={(e) => onFramePaste(role, e)}
                        onDragOver={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          setFrameDragRole(role)
                        }}
                        onDragLeave={() => setFrameDragRole((prev) => (prev === role ? null : prev))}
                        onDrop={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          setFrameDragRole(null)
                          onApplyFrameFiles(role, e.dataTransfer.files)
                        }}
                        title={
                          role === 'first'
                            ? 'First frame (Image1) — drop, paste (Ctrl+V) or click'
                            : 'Last frame (Image2) — drop, paste (Ctrl+V) or click'
                        }
                        className={cn(
                          'group relative h-16 min-w-0 flex-1 rounded-lg overflow-hidden border-2 border-dashed cursor-pointer transition-colors outline-none',
                          frame
                            ? 'border-amber-500/70 hover:border-amber-400'
                            : isFrameDragging
                              ? 'border-amber-400 bg-amber-500/10'
                              : theme === 'dark'
                                ? 'border-white/20 bg-black/20 hover:border-white/40'
                                : 'border-black/20 bg-black/5 hover:border-black/40'
                        )}
                      >
                        {frame ? (
                          <>
                            <img src={frameUrl} alt={`${role} frame`} decoding="async" className="size-full object-cover" />
                            <span className="absolute top-1 left-1 px-1 py-0.5 rounded bg-black/75 text-[8px] font-mono font-bold text-amber-300 pointer-events-none">
                              {role === 'first' ? 'FIRST · Image1' : 'LAST · Image2'}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                onClearFrame(role)
                              }}
                              className="absolute top-1 right-1 size-4 rounded-full bg-black/75 hover:bg-black text-white/80 hover:text-white flex items-center justify-center"
                              title={`Remove ${role} frame`}
                            >
                              <X className="size-2.5" />
                            </button>
                          </>
                        ) : (
                          <div className="size-full flex flex-col items-center justify-center gap-0.5 text-center px-2">
                            <ImagePlus className="size-3.5 text-amber-500" />
                            <span className="text-[9px] font-mono font-bold">
                              {role === 'first' ? 'FIRST FRAME' : 'LAST FRAME'}
                            </span>
                            <span className={cn('text-[8px]', theme === 'dark' ? 'text-stone-400' : 'text-stone-600')}>
                              drop · paste · click
                            </span>
                          </div>
                        )}
                      </div>
                      <input
                        ref={inputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          onApplyFrameFiles(role, e.target.files)
                          e.target.value = ''
                        }}
                      />
                    </div>
                  )
                })}
              </div>
              {(!firstFrame || !lastFrame) && (
                <p className={cn('mt-1 text-[9px] font-mono', theme === 'dark' ? 'text-amber-400/80' : 'text-amber-600')}>
                  {firstFrame
                    ? 'Add the LAST FRAME to interpolate. Without it the first frame loops as both.'
                    : lastFrame
                      ? 'Add the FIRST FRAME — interpolation needs a starting image.'
                      : 'Add a first frame and a last frame to interpolate.'}
                </p>
              )}
            </div>
          )}

          {/* 1. Attached Media Cards & Tagged AI References */}
          {(attachments.length > 0 || activeTagRefs.length > 0) && (
            <div className="flex items-center gap-2 overflow-x-auto pb-2 pt-0.5 px-1 no-scrollbar">
              {attachments.map((att, attIdx) => {
                const isAttVideo = att.kind === 'Video' || isVideoMedia(att.kind, att.uploadUrl || att.dataUrl)
                const mediaUrl = att.uploadUrl || att.dataUrl
                if (!mediaUrl) return null
                if (isAttVideo && (videoTask === 'edit' || videoTask === 'extend')) return null

                return (
                  <div
                    key={`att-${attIdx}`}
                    onClick={() => {
                      onSetModalMedia({
                        url: mediaUrl,
                        kind: isAttVideo ? 'Video' : 'Image',
                        title: att.name || (isAttVideo ? 'Attached Video' : 'Attached Image'),
                      })
                    }}
                    className={cn(
                      'group relative size-16 sm:size-18 rounded-xl overflow-hidden shrink-0 cursor-pointer shadow-xs transition-all border',
                      theme === 'dark'
                        ? 'bg-black/80 border-white/15 hover:border-white/40'
                        : 'bg-black/90 border-black/10 hover:border-black/40'
                    )}
                    title="Click to view full mode"
                  >
                    {isAttVideo ? (
                      <>
                        <video src={mediaUrl} preload="metadata" muted playsInline className="size-full object-cover opacity-85" />
                        <div className="absolute inset-0 flex items-center justify-center bg-black/30 group-hover:bg-black/10 transition-colors pointer-events-none">
                          {uploadingAttachmentNames.has(att.name) ? (
                            <div className="size-5 rounded-full border-2 border-amber-400 border-t-transparent animate-spin" />
                          ) : (
                            <div className="size-6 rounded-full bg-black/60 border border-white/25 flex items-center justify-center text-white/90 shadow-sm group-hover:scale-110 transition-transform">
                              <Play className="size-3 fill-current ml-0.5" />
                            </div>
                          )}
                        </div>
                      </>
                    ) : (
                      <img
                        src={mediaUrl}
                        alt={att.name}
                        decoding="async"
                        className="size-full object-cover group-hover:scale-105 transition-transform"
                      />
                    )}

                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                      <Maximize2 className="size-3.5 text-white" />
                    </div>

                    <div className="absolute inset-x-1 bottom-1 px-1 py-0.5 rounded-md bg-black/80 backdrop-blur-xs flex items-center gap-1 text-[9px] text-white font-medium truncate pointer-events-none">
                      {isAttVideo ? (
                        <Film className="size-2 text-purple-400 shrink-0" />
                      ) : (
                        <Sparkles className="size-2 text-amber-400 shrink-0" />
                      )}
                      <span className="truncate">{att.name || (isAttVideo ? 'video.mp4' : 'image.png')}</span>
                    </div>

                    {isAttVideo && (videoTask === 'extend' || videoTask === 'edit') && attIdx === 0 && (
                      <div className="absolute top-1 left-1 px-1 py-0.2 rounded bg-black/80 backdrop-blur-xs border border-purple-400/50 flex items-center gap-0.5 text-[8px] text-purple-200 font-mono font-bold pointer-events-none">
                        <Film className="size-2 text-purple-300" />
                        <span>SOURCE</span>
                        <span className="text-purple-300/80">Video1</span>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setAttachments((prev) => {
                          const next = prev.filter((_, i) => i !== attIdx)
                          const nextImgs = next.filter(
                            (a) => a.kind !== 'Video' && !isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)
                          ).length
                          const nextVids = next.filter(
                            (a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)
                          ).length
                          if (nextImgs === 0 && nextVids === 0 && promptTags.length === 0) {
                            onSetVideoTask('text_to_video')
                          } else {
                            onSetVideoTask((prevTask) =>
                              prevTask === 'edit' || prevTask === 'extend' || prevTask === 'interpolate'
                                ? prevTask
                                : 'reference_to_video'
                            )
                          }
                          return next
                        })
                      }}
                      className="absolute top-0.5 right-0.5 size-4 rounded-full bg-black/75 hover:bg-black text-white/80 hover:text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-xs"
                      title="Remove attachment"
                    >
                      <X className="size-2.5" />
                    </button>
                  </div>
                )
              })}

              {attachments.length > 0 && activeTagRefs.length > 0 && (
                <div className="h-10 w-px bg-white/20 dark:bg-white/15 mx-0.5 shrink-0" />
              )}

              {activeTagRefs.map(({ tag, ref }) => {
                const mediaUrl = ref?.url || (ref as any)?.dataUrl
                return (
                  <div
                    key={`input-ref-${tag}`}
                    onClick={() => {
                      if (mediaUrl) {
                        onSetModalMedia({
                          url: mediaUrl,
                          kind: 'Image',
                          title: `@${tag} Reference Image`,
                        })
                      }
                    }}
                    className={cn(
                      'group relative size-16 sm:size-18 rounded-xl overflow-hidden shrink-0 cursor-pointer shadow-xs transition-all border',
                      'border-amber-500/50 hover:border-amber-400 bg-black/85 ring-1 ring-amber-500/20'
                    )}
                    title={`Tagged AI Reference: @${tag} (click to expand)`}
                  >
                    {mediaUrl ? (
                      <img
                        src={mediaUrl}
                        alt={tag}
                        loading="lazy"
                        decoding="async"
                        className="size-full object-cover group-hover:scale-105 transition-transform"
                      />
                    ) : (
                      <div className="size-full flex flex-col items-center justify-center p-1 bg-stone-900/90 text-amber-400">
                        <AtSign className="size-4 animate-pulse" />
                        <span className="text-[8px] font-mono mt-0.5 truncate max-w-full font-bold">@{tag}</span>
                      </div>
                    )}

                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                      <Maximize2 className="size-3.5 text-white" />
                    </div>

                    <div className="absolute top-1 left-1 px-1 py-0.2 rounded bg-black/80 backdrop-blur-xs border border-amber-400/50 flex items-center gap-0.5 text-[8px] text-amber-300 font-mono font-bold pointer-events-none">
                      <AtSign className="size-2 text-amber-400" />
                      <span>REF</span>
                    </div>

                    <div className="absolute inset-x-1 bottom-1 px-1 py-0.5 rounded-md bg-black/85 backdrop-blur-xs flex items-center gap-0.5 text-[9px] text-amber-300 font-mono font-bold truncate pointer-events-none">
                      <span className="truncate">@{tag}</span>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onRemoveTag(tag)
                      }}
                      className="absolute top-0.5 right-0.5 size-4 rounded-full bg-black/80 hover:bg-red-600 text-white/90 hover:text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-xs cursor-pointer z-10"
                      title={`Remove @${tag} reference`}
                    >
                      <X className="size-2.5" />
                    </button>
                  </div>
                )
              })}
            </div>
          )}

          {(videoTask === 'extend' || videoTask === 'edit') && mode === 'video' && (
            <p className={cn('px-1 pt-0.5 text-[9px] font-mono leading-relaxed', theme === 'dark' ? 'text-stone-400' : 'text-stone-500')}>
              {videoTask === 'extend' ? 'EXTEND' : 'EDIT'}: the clip is the source (Video1). Attached images{' '}
              <span className="text-amber-500 font-bold">(@TAG or dropped)</span> are references for newly added
              characters/objects — they appear only in the new portion. One source clip only.
            </p>
          )}

          {autocompleteQuery !== null && (
            <TagAutocompletePopup
              theme={theme}
              query={autocompleteQuery}
              references={availableReferenceList}
              onSelectTag={onSelectAutocompleteTag}
              onClose={() => setAutocompleteQuery(null)}
            />
          )}

          {/* Textarea with Colored @TAG Highlights */}
          <div className="relative w-full">
            {prompt && (
              <div
                ref={backdropRef}
                aria-hidden="true"
                className={cn(
                  'pointer-events-none absolute inset-0 select-none overflow-hidden whitespace-pre-wrap break-words px-2.5 py-1.5 font-sans text-sm leading-relaxed m-0 block z-10',
                  theme === 'dark' ? 'text-stone-100' : 'text-stone-900'
                )}
                style={{
                  wordBreak: 'break-word',
                  lineHeight: '1.5',
                  fontFamily: 'inherit',
                }}
              >
                {renderHighlightedPrompt(
                  prompt,
                  theme === 'dark',
                  referencesByTag,
                  onSetHoveredTagPreview,
                  () => textareaRef.current?.focus()
                )}
              </div>
            )}
            <textarea
              ref={textareaRef}
              rows={1}
              value={prompt}
              onScroll={(e) => {
                if (backdropRef.current) {
                  backdropRef.current.scrollTop = e.currentTarget.scrollTop
                  backdropRef.current.scrollLeft = e.currentTarget.scrollLeft
                }
                onSetHoveredTagPreview(null)
              }}
              onChange={(e) => {
                const val = e.target.value
                setPrompt(val)
                const el = e.target
                el.style.height = 'auto'
                el.style.height = `${Math.min(Math.max(el.scrollHeight, 34), 220)}px`
                if (backdropRef.current) {
                  backdropRef.current.scrollTop = el.scrollTop
                }
                const cursor = el.selectionStart ?? val.length
                const textBeforeCursor = val.slice(0, cursor)
                const match = textBeforeCursor.match(/@([A-Za-z0-9_-]*)$/)
                if (match) {
                  setAutocompleteQuery(match[1])
                } else {
                  setAutocompleteQuery(null)
                }
              }}
              onKeyDown={onKeyDown}
              onPaste={(e) => {
                const handled = onProcessClipboard(e.clipboardData)
                if (handled) {
                  e.preventDefault()
                  e.stopPropagation()
                  e.nativeEvent.stopImmediatePropagation()
                  return
                }
                void onAnnouncePastedScript(e.clipboardData.getData('text/plain'))
              }}
              placeholder={
                mode === 'chat'
                  ? 'Ask Gemini 4 Neon anything, analyze video frames or @TAG references... (type @ for tags)'
                  : mode === 'image'
                    ? 'Ask Gemini or describe an image directive... (type @ for tags)'
                    : `Ask Gemini or describe a motion scene... (${videoResolution})`
              }
              className={cn(
                'relative min-h-[34px] max-h-[220px] w-full resize-none border-0 bg-transparent px-2.5 py-1.5 font-sans text-sm leading-relaxed shadow-none outline-none focus:outline-none focus:ring-0 m-0 block z-0 overflow-y-auto',
                prompt ? 'text-transparent' : '',
                theme === 'dark' ? 'placeholder:text-stone-400' : 'placeholder:text-stone-500'
              )}
              style={{
                height: '34px',
                WebkitTextFillColor: prompt ? 'transparent' : undefined,
                caretColor: '#EAB308',
                wordBreak: 'break-word',
                lineHeight: '1.5',
              }}
            />
          </div>

          {/* Interactive @TAG Badges Bar */}
          {promptTags.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap px-2.5 py-1.5 border-t border-white/5 dark:border-white/5 border-black/5 bg-black/10 dark:bg-black/30">
              <span className="text-[9px] font-mono font-bold text-yellow-500 dark:text-yellow-400 flex items-center gap-1 shrink-0">
                <AtSign className="size-2.5 text-yellow-400" />
                TAGGED REFS ({promptTags.length}):
              </span>
              {promptTags.map((tag) => {
                const ref = getReferenceTag(referencesByTag, tag)
                const mediaUrl = ref?.url || (ref as any)?.dataUrl
                return (
                  <span
                    key={`prompt-tag-${tag}`}
                    onMouseEnter={(e) => {
                      if (mediaUrl) {
                        onSetHoveredTagPreview({
                          tag: `@${tag}`,
                          url: mediaUrl,
                          label: ref?.label,
                          rect: e.currentTarget.getBoundingClientRect(),
                        })
                      }
                    }}
                    onMouseLeave={() => onSetHoveredTagPreview(null)}
                    onClick={() => {
                      if (mediaUrl) {
                        onSetModalMedia({
                          url: mediaUrl,
                          kind: 'Image',
                          title: `@${tag} Reference Image`,
                        })
                      }
                    }}
                    className={cn(
                      'inline-flex items-center gap-1.5 text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border transition-all cursor-pointer select-none',
                      mediaUrl
                        ? 'border-yellow-500/40 bg-yellow-500/15 text-yellow-300 dark:text-yellow-400 hover:border-yellow-400 hover:bg-yellow-500/25 shadow-2xs'
                        : 'border-white/10 bg-stone-800 text-stone-300'
                    )}
                    title={`Click to view full image of @${tag}`}
                  >
                    {mediaUrl ? (
                      <img
                        src={mediaUrl}
                        alt={tag}
                        loading="lazy"
                        decoding="async"
                        className="size-3.5 rounded object-cover border border-yellow-400/50 shrink-0"
                      />
                    ) : (
                      <span className="size-1.5 rounded-full bg-yellow-400 shrink-0" />
                    )}
                    <span>@{tag}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onRemoveTag(tag)
                      }}
                      className="text-stone-400 hover:text-white cursor-pointer ml-0.5"
                      title={`Remove @${tag}`}
                    >
                      <X className="size-2.5" />
                    </button>
                  </span>
                )
              })}
            </div>
          )}

          {/* Bottom Action Bar */}
          <div className="flex items-center justify-between pt-1 px-1">
            <div className="flex items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                multiple
                accept="image/*,video/*"
                className="hidden"
                onClick={(e) => {
                  ; (e.target as HTMLInputElement).value = ''
                }}
                onChange={(e) => onChooseFiles(e.target.files)}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className={cn(
                  'size-8 rounded-full flex items-center justify-center transition-colors cursor-pointer border',
                  theme === 'dark'
                    ? 'border-white/10 hover:border-white/30 bg-white/5 hover:bg-white/10 text-stone-300'
                    : 'border-black/10 hover:border-black/30 bg-black/5 hover:bg-black/10 text-stone-700'
                )}
                title="Attach videos or images"
              >
                <Plus className="size-4" />
              </button>

              <div
                className={cn(
                  'hidden sm:flex items-center gap-1.5 text-[11px] pl-2 pr-1.5 py-0.5 rounded-full font-mono border transition-all',
                  isSystemRuleEnabled && systemRuleId !== 'none'
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-400'
                    : theme === 'dark'
                      ? 'border-white/10 bg-white/5 text-stone-400 hover:border-amber-500/30'
                      : 'border-black/10 bg-black/5 text-stone-600 hover:border-amber-500/30'
                )}
              >
                <button
                  type="button"
                  onClick={onOpenRulesModal}
                  className="flex items-center gap-1.5 hover:text-amber-400 cursor-pointer"
                  title="Open Master Rules Manager & Custom Rules"
                >
                  <Zap
                    className={cn(
                      'size-3 shrink-0',
                      isSystemRuleEnabled && systemRuleId !== 'none' ? 'fill-amber-400 text-amber-400' : 'text-stone-400'
                    )}
                  />
                  <span className="font-semibold">
                    {isSystemRuleEnabled && systemRuleId !== 'none' ? activePresetBadge || 'ACTIVE' : 'Rule: Off'}
                  </span>
                </button>
                <TactileSwitch
                  size="sm"
                  checked={isSystemRuleEnabled && systemRuleId !== 'none'}
                  onChange={(val) => {
                    if (val) {
                      if (systemRuleId === 'none') onSelectSystemRule('cinematic_master')
                      else onToggleSystemRule(true)
                    } else {
                      onToggleSystemRule(false)
                    }
                  }}
                />
              </div>

              {/* Compact 1-Click Parameter Status Pills */}
              {mode === 'video' && (
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                  {videoTask !== 'edit' && videoTask !== 'extend' && (
                    <button
                      type="button"
                      onClick={() => onSetAspectRatio(aspectRatio === '9:16' ? '16:9' : '9:16')}
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border transition-all cursor-pointer shrink-0',
                        theme === 'dark'
                          ? 'border-amber-500/30 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20'
                          : 'border-amber-500/40 bg-amber-50 text-amber-700 hover:bg-amber-100'
                      )}
                      title="Click to toggle 9:16 / 16:9 video format"
                    >
                      {aspectRatio}
                    </button>
                  )}
                  {videoTask !== 'edit' && (
                    <button
                      type="button"
                      onClick={() => {
                        const cycle =
                          videoTask === 'interpolate' || videoTask === 'extend'
                            ? ['5s', '8s', '10s', '3s']
                            : ['5s', '8s', '10s', '12s', '15s', '3s']
                        const idx = cycle.indexOf(videoDuration)
                        const next = cycle[(idx + 1) % cycle.length]
                        onSetVideoDuration(next)
                      }}
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border transition-all cursor-pointer shrink-0',
                        theme === 'dark'
                          ? 'border-white/10 bg-white/5 text-stone-300 hover:border-amber-500/40 hover:text-amber-400'
                          : 'border-black/10 bg-black/5 text-stone-700 hover:border-amber-500/40 hover:text-amber-700'
                      )}
                      title="Click to cycle video time (or use slider in Settings)"
                    >
                      ⏱ {videoDuration.replace(/s$/i, '')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const cycle: VideoResolution[] = ['720p', '1080p', '4k', '360p']
                      const next = cycle[(cycle.indexOf(videoResolution) + 1) % cycle.length]
                      onSetVideoResolution(next)
                    }}
                    className={cn(
                      'px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border transition-all cursor-pointer shrink-0',
                      theme === 'dark'
                        ? 'border-white/10 bg-white/5 text-stone-300 hover:border-amber-500/40 hover:text-amber-400'
                        : 'border-black/10 bg-black/5 text-stone-700 hover:border-amber-500/40 hover:text-amber-700'
                    )}
                    title="Click to cycle video resolution"
                  >
                    {videoResolution}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = ((outputCount % 4) + 1) as OutputCount
                      onSetOutputCount(next)
                    }}
                    className={cn(
                      'px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border transition-all cursor-pointer shrink-0',
                      outputCount > 1
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-400'
                        : theme === 'dark'
                          ? 'border-white/10 bg-white/5 text-stone-400 hover:text-stone-200'
                          : 'border-black/10 bg-black/5 text-stone-600 hover:text-stone-900'
                    )}
                    title="Click to cycle parallel video takes (1x–4x)"
                  >
                    {outputCount}x
                  </button>
                </div>
              )}

              {mode === 'image' && (
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                  <button
                    type="button"
                    onClick={() => {
                      const cycle: AspectRatio[] = ['1:1', '9:16', '16:9', '4:5', '4:3', '21:9']
                      const next = cycle[(cycle.indexOf(aspectRatio) + 1) % cycle.length]
                      onSetAspectRatio(next)
                    }}
                    className={cn(
                      'px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border transition-all cursor-pointer shrink-0',
                      theme === 'dark'
                        ? 'border-white/10 bg-white/5 text-stone-300 hover:border-amber-500/40 hover:text-amber-400'
                        : 'border-black/10 bg-black/5 text-stone-700 hover:border-amber-500/40 hover:text-amber-700'
                    )}
                    title="Click to cycle image aspect ratio"
                  >
                    {aspectRatio}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const cycle: ImageSize[] = ['1K', '2K', '4K', '512px']
                      const next = cycle[(cycle.indexOf(imageSize) + 1) % cycle.length]
                      onSetImageSize(next)
                    }}
                    className={cn(
                      'px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border transition-all cursor-pointer shrink-0',
                      theme === 'dark'
                        ? 'border-white/10 bg-white/5 text-stone-300 hover:border-amber-500/40 hover:text-amber-400'
                        : 'border-black/10 bg-black/5 text-stone-700 hover:border-amber-500/40 hover:text-amber-700'
                    )}
                    title="Click to cycle image resolution"
                  >
                    {imageSize}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = ((outputCount % 4) + 1) as OutputCount
                      onSetOutputCount(next)
                    }}
                    className={cn(
                      'px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border transition-all cursor-pointer shrink-0',
                      outputCount > 1
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-400'
                        : theme === 'dark'
                          ? 'border-white/10 bg-white/5 text-stone-400 hover:text-stone-200'
                          : 'border-black/10 bg-black/5 text-stone-600 hover:text-stone-900'
                    )}
                    title="Click to cycle image variations (1x–4x)"
                  >
                    {outputCount}x
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNotice('Type or paste prompt directive')}
                className={cn(
                  'size-8 rounded-full flex items-center justify-center transition-colors',
                  theme === 'dark'
                    ? 'text-stone-400 hover:text-white hover:bg-white/5'
                    : 'text-stone-500 hover:text-black hover:bg-black/5'
                )}
                title="Voice input"
              >
                <Mic className="size-4" />
              </button>

              <button
                type="button"
                onClick={onSubmitPrompt}
                disabled={!prompt.trim() || isLoading}
                className={cn(
                  'size-8 sm:size-9 rounded-full flex items-center justify-center transition-all shadow-md active:scale-95 shrink-0',
                  prompt.trim() && !isLoading
                    ? 'bg-blue-600 hover:bg-blue-500 text-white cursor-pointer'
                    : isLoading
                      ? 'bg-blue-600 text-white cursor-pointer'
                      : theme === 'dark'
                        ? 'bg-white/10 text-stone-500 cursor-not-allowed'
                        : 'bg-black/10 text-stone-400 cursor-not-allowed'
                )}
                title={isLoading ? 'Rendering...' : 'Send directive'}
              >
                {isLoading ? <Square className="size-3.5 fill-white" /> : <ArrowUp className="size-4 stroke-[2.5]" />}
              </button>
            </div>
          </div>
        </div>

        <div
          className={cn(
            'mt-1.5 flex items-center justify-between text-[11px] px-2 py-0.5 select-none',
            theme === 'dark' ? 'text-stone-400' : 'text-stone-500'
          )}
        >

        </div>
      </div>
    </div>
  )
}
