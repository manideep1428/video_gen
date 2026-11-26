'use client'

import {
  Activity,
  AlertTriangle,
  AtSign,
  BookmarkPlus,
  Bot,
  BrainCircuit,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Film,
  Folder,
  Globe,
  Layers,
  LayoutGrid,
  Maximize2,
  MessageSquarePlus,
  Pencil,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Tag,
  Terminal,
  Video,
  Wand2,
  Workflow,
  Zap,
} from 'lucide-react'
import { ReferenceTagList, type ReferenceItem } from '@/components/reference-library'
import { formatPipelineError } from '@/lib/genai-error'
import { isVideoMedia, normalizeTag } from '@/lib/reference-tags'
import { findSystemPreset, type CustomRule } from '@/lib/system-presets'
import { cn } from '@/lib/utils'
import {
  getReferenceTag,
  getVideoAspectRatioClass,
  referenceNameFromPrompt,
  type AspectRatio,
  type ImageSize,
  type Message,
  type ModalMediaState,
  type Mode,
  type Model,
  type ParallelTakeProgress,
  type VideoResolution,
} from './studio-types'

function renderInlineFormattedText(text: string, isDark: boolean) {
  const tokens = text.split(/(\*\*[^*]+\*\*|@[A-Za-z][A-Za-z0-9_-]*|`[^`]+`)/g)
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={i} className={cn('font-bold', isDark ? 'text-white' : 'text-stone-950')}>
          {tok.slice(2, -2)}
        </strong>
      )
    }
    if (tok.startsWith('@') && tok.length > 1) {
      return (
        <span
          key={i}
          className="inline-flex items-center px-1.5 py-0.2 mx-0.5 rounded text-[11px] font-mono font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30"
        >
          {tok}
        </span>
      )
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={i}
          className={cn(
            'px-1.5 py-0.2 rounded font-mono text-xs',
            isDark ? 'bg-white/10 text-amber-300' : 'bg-black/5 text-amber-700'
          )}
        >
          {tok.slice(1, -1)}
        </code>
      )
    }
    return <span key={i}>{tok}</span>
  })
}

function renderFormattedTextBlock(text: string, isDark: boolean) {
  const lines = text.split('\n')
  return (
    <div className="space-y-1.5">
      {lines.map((line, lIdx) => {
        const trimmed = line.trim()
        if (!trimmed) return <div key={lIdx} className="h-1.5" />
        if (trimmed.startsWith('### ')) {
          return (
            <h4
              key={lIdx}
              className={cn(
                'font-display font-bold text-xs uppercase tracking-wider pt-2 pb-0.5 flex items-center gap-1.5',
                isDark ? 'text-amber-400' : 'text-amber-700'
              )}
            >
              <span className="size-1.5 rounded-full bg-amber-500 shrink-0" />
              <span>{renderInlineFormattedText(trimmed.slice(4), isDark)}</span>
            </h4>
          )
        }
        if (trimmed.startsWith('## ')) {
          return (
            <h3
              key={lIdx}
              className={cn(
                'font-display font-extrabold text-sm pt-2.5 pb-0.5 border-b',
                isDark ? 'text-white border-white/10' : 'text-stone-950 border-black/10'
              )}
            >
              {renderInlineFormattedText(trimmed.slice(3), isDark)}
            </h3>
          )
        }
        if (trimmed.startsWith('# ')) {
          return (
            <h2
              key={lIdx}
              className={cn(
                'font-display font-black text-base pt-2 pb-1 text-amber-500'
              )}
            >
              {renderInlineFormattedText(trimmed.slice(2), isDark)}
            </h2>
          )
        }
        if (trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
          return (
            <div key={lIdx} className="flex items-start gap-2 pl-1 text-sm leading-relaxed">
              <span className="text-amber-500 font-bold select-none mt-0.5">•</span>
              <span className="flex-1">{renderInlineFormattedText(trimmed.slice(2), isDark)}</span>
            </div>
          )
        }
        return (
          <p key={lIdx} className="text-sm leading-relaxed">
            {renderInlineFormattedText(line, isDark)}
          </p>
        )
      })}
    </div>
  )
}

export function StudioEmptyHero({
  theme,
  projectName,
  mode,
  model,
}: {
  theme: 'dark' | 'light'
  projectName: string
  mode: Mode
  model: Model
}) {
  return (
    <div className="flex flex-col items-center justify-center py-20 sm:py-28 text-center animate-in fade-in duration-300">
      <div className="flex items-center gap-2 mb-3">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-amber-500/10 text-amber-500 border border-amber-500/20">
          <Folder className="size-3.5" />
          {projectName}
        </span>
        <span className={cn('text-xs opacity-50 font-medium', theme === 'dark' ? 'text-stone-400' : 'text-stone-600')}>
          · {mode === 'image' ? model.name : mode === 'chat' ? model.name : 'Gemini Omni Video'}
        </span>
      </div>

      <h1
        className={cn(
          'font-display font-black text-2xl sm:text-3xl tracking-tight',
          theme === 'dark' ? 'text-[#F4F0E9]' : 'text-[#0A0A0A]'
        )}
      >
        {mode === 'chat'
          ? `Chat & Multimodal Reasoning with ${model.name}`
          : mode === 'image'
            ? 'Create images with Nano Banana'
            : 'Generate motion scenes with Gemini Omni'}
      </h1>

      <p className={cn('mt-2 text-sm leading-relaxed max-w-md', theme === 'dark' ? 'text-stone-400' : 'text-stone-600')}>
        {mode === 'chat'
          ? 'Type a message or question below. Type @ to auto-send tagged reference images from your project.'
          : 'Type a prompt directive below to begin. Type @ to insert tagged project references.'}
      </p>
    </div>
  )
}

export function StudioLoadingCard({
  theme,
  mode,
  model,
  aspectRatio,
  videoResolution,
  imageSize,
  loadingStep,
  parallelTakesProgress,
  creationSteps,
}: {
  theme: 'dark' | 'light'
  mode: Mode
  model: Model
  aspectRatio: AspectRatio
  videoResolution: VideoResolution
  imageSize: ImageSize
  loadingStep: number
  parallelTakesProgress: ParallelTakeProgress[] | null
  creationSteps: Record<Mode, string[]>
}) {
  if (parallelTakesProgress && parallelTakesProgress.length > 1) {
    return (
      <div
        className={cn(
          'w-full border p-4 sm:p-5 rounded-2xl shadow-lg animate-in fade-in duration-200 overflow-hidden space-y-4',
          theme === 'dark' ? 'border-amber-500/20 bg-[#121215]' : 'border-amber-500/30 bg-amber-50/20'
        )}
      >
        <div
          className={cn(
            'flex flex-wrap items-center justify-between pb-3 border-b gap-2',
            theme === 'dark' ? 'border-white/10' : 'border-black/10'
          )}
        >
          <div className="flex items-center gap-2.5">
            <div className="size-4 rounded-full border-2 border-amber-500 border-t-transparent animate-spin shrink-0" />
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  'text-xs font-bold uppercase tracking-wider',
                  theme === 'dark' ? 'text-amber-400' : 'text-amber-700'
                )}
              >
                ⚡ Parallel Omni Flash Synthesis
              </span>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-full border border-amber-500/30 bg-amber-500/10 text-amber-500 font-bold">
                {parallelTakesProgress.filter((t) => t.status === 'completed').length} of {parallelTakesProgress.length}{' '}
                Takes Ready
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'text-[10px] font-mono px-2 py-0.5 rounded-md border',
                theme === 'dark' ? 'border-white/10 bg-white/5 text-stone-300' : 'border-black/10 bg-black/5 text-stone-700'
              )}
            >
              {aspectRatio} · {videoResolution}
            </span>
            <span className="text-[10px] font-mono text-stone-500 hidden sm:inline">Concurrent API Calls</span>
          </div>
        </div>

        <div
          className={cn(
            'grid gap-3.5',
            parallelTakesProgress.length === 2
              ? 'grid-cols-1 sm:grid-cols-2'
              : parallelTakesProgress.length === 3
                ? 'grid-cols-1 sm:grid-cols-3'
                : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
          )}
        >
          {parallelTakesProgress.map((take) => (
            <div
              key={`take-progress-${take.index}`}
              className={cn(
                'border rounded-xl p-3 flex flex-col justify-between transition-all overflow-hidden relative',
                take.status === 'completed'
                  ? 'border-emerald-500/40 bg-emerald-500/5 ring-1 ring-emerald-500/20'
                  : take.status === 'error'
                    ? 'border-red-500/40 bg-red-500/5'
                    : theme === 'dark'
                      ? 'border-amber-500/30 bg-[#16161A]'
                      : 'border-amber-500/30 bg-white'
              )}
            >
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-black/5 dark:border-white/5 text-[10px] font-mono">
                <span className="font-bold text-amber-500">TAKE #0{take.index}</span>
                <span
                  className={cn(
                    'px-1.5 py-0.5 rounded text-[9px] font-bold uppercase flex items-center gap-1',
                    take.status === 'completed'
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : take.status === 'error'
                        ? 'bg-red-500/20 text-red-400'
                        : 'bg-amber-500/20 text-amber-400'
                  )}
                >
                  {take.status === 'completed' ? (
                    <>
                      <Check className="size-2.5" /> READY
                    </>
                  ) : take.status === 'error' ? (
                    'FAILED'
                  ) : (
                    <>
                      <div className="size-1.5 rounded-full bg-amber-400" /> CALLING API
                    </>
                  )}
                </span>
              </div>

              <div
                className={cn(
                  'relative rounded-lg overflow-hidden bg-black flex items-center justify-center',
                  getVideoAspectRatioClass(aspectRatio)
                )}
              >
                {take.status === 'completed' && take.url ? (
                  <video src={take.url} controls autoPlay playsInline muted loop className="w-full h-full object-contain" />
                ) : take.status === 'error' ? (
                  <div className="p-3 text-center space-y-1">
                    <AlertTriangle className="size-5 text-red-400 mx-auto" />
                    <p className="text-[10px] text-red-300 font-mono line-clamp-2">{take.error || 'Take failed'}</p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center p-4 text-center gap-2">
                    <div className="size-8 rounded-full border-2 border-amber-500 border-t-transparent animate-spin" />
                    <span className="text-[10px] font-mono text-stone-400">Rendering take...</span>
                  </div>
                )}
              </div>

              <p className="mt-2 text-[10px] font-mono truncate text-stone-400">
                {take.stepText || 'Executing Omni request...'}
              </p>
            </div>
          ))}
        </div>

        <div className="text-[9px] font-mono opacity-50 text-center">
          All video takes run as independent concurrent calls to Gemini Omni Flash Interactions API
        </div>
      </div>
    )
  }

  if (mode === 'chat') {
    return (
      <div
        className={cn(
          'w-full border p-4 sm:p-5 rounded-2xl shadow-sm animate-in fade-in duration-200 overflow-hidden',
          theme === 'dark' ? 'border-white/10 bg-[#141416]' : 'border-black/10 bg-white'
        )}
      >
        <div
          className={cn(
            'flex items-center justify-between pb-3 mb-3.5 border-b',
            theme === 'dark' ? 'border-white/10' : 'border-black/10'
          )}
        >
          <div className="flex items-center gap-2.5">
            <div className="size-3.5 rounded-full border-2 border-amber-500 border-t-transparent animate-spin shrink-0" />
            <span className={cn('text-xs font-semibold', theme === 'dark' ? 'text-white' : 'text-stone-900')}>
              Thinking & generating response...
            </span>
            <span className={cn('text-[11px] font-mono opacity-60', theme === 'dark' ? 'text-stone-400' : 'text-stone-500')}>
              · {model.name}
            </span>
          </div>
          <span
            className={cn(
              'text-[10px] font-mono px-2 py-0.5 rounded-md border',
              theme === 'dark'
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-400'
                : 'border-amber-500/30 bg-amber-50 text-amber-700'
            )}
          >
            HIGH THINKING
          </span>
        </div>

        {/* Text Response Skeleton Lines */}
        <div className="space-y-2.5 py-1 animate-pulse">
          <div className={cn('h-3.5 rounded-md w-3/4', theme === 'dark' ? 'bg-white/10' : 'bg-black/10')} />
          <div className={cn('h-3.5 rounded-md w-full', theme === 'dark' ? 'bg-white/10' : 'bg-black/10')} />
          <div className={cn('h-3.5 rounded-md w-5/6', theme === 'dark' ? 'bg-white/10' : 'bg-black/10')} />
          <div className={cn('h-3.5 rounded-md w-2/3', theme === 'dark' ? 'bg-white/5' : 'bg-black/5')} />
        </div>

        <div className="mt-3 pt-2 border-t border-black/5 dark:border-white/5 flex items-center justify-between text-[10px] font-mono opacity-60">
          <span>{creationSteps[mode][loadingStep]?.replace(/^\[\d+\/\d+\]\s*/, '') || 'Synthesizing response...'}</span>
          <span>Step {loadingStep + 1} of 4</span>
        </div>
      </div>
    )
  }

  return (
    <div
      className={cn(
        'w-full border p-4 sm:p-5 rounded-2xl shadow-sm animate-in fade-in duration-200 overflow-hidden',
        theme === 'dark' ? 'border-white/10 bg-[#141416]' : 'border-black/10 bg-white'
      )}
    >
      <div
        className={cn(
          'flex items-center justify-between pb-3 mb-3 border-b',
          theme === 'dark' ? 'border-white/10' : 'border-black/10'
        )}
      >
        <div className="flex items-center gap-2.5">
          <div className="size-4 rounded-full border-2 border-amber-500 border-t-transparent animate-spin shrink-0" />
          <div className="flex items-center gap-2">
            <span className={cn('text-xs font-semibold', theme === 'dark' ? 'text-white' : 'text-stone-900')}>
              {mode === 'video' ? 'Generating motion sequence...' : 'Generating image...'}
            </span>
            <span className={cn('text-[11px] font-mono opacity-60', theme === 'dark' ? 'text-stone-400' : 'text-stone-500')}>
              · {model.name}
            </span>
          </div>
        </div>
        <span
          className={cn(
            'text-[10px] font-mono px-2 py-0.5 rounded-md border',
            theme === 'dark' ? 'border-white/10 bg-white/5 text-stone-400' : 'border-black/10 bg-black/5 text-stone-600'
          )}
        >
          {aspectRatio} · {mode === 'video' ? videoResolution : imageSize}
        </span>
      </div>

      <div
        className={cn(
          'w-full relative flex flex-col items-center justify-center p-8 rounded-xl overflow-hidden border',
          theme === 'dark' ? 'bg-[#18181D] border-white/5' : 'bg-[#FAF8F5] border-black/5',
          aspectRatio === '1:1'
            ? 'aspect-square max-h-56'
            : aspectRatio === '9:16'
              ? 'aspect-[9/16] max-h-64'
              : 'aspect-video max-h-56'
        )}
      >
        <div className="relative z-10 flex flex-col items-center text-center gap-2.5">
          <div className="size-11 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500 shadow-inner">
            {mode === 'video' ? <Film className="size-5" /> : <Sparkles className="size-5" />}
          </div>
          <div className="space-y-0.5">
            <p className={cn('text-xs font-medium', theme === 'dark' ? 'text-stone-200' : 'text-stone-800')}>
              {creationSteps[mode][loadingStep]?.replace(/^\[\d+\/\d+\]\s*/, '') || 'Processing prompt...'}
            </p>
            <p className={cn('text-[10px] font-mono opacity-50', theme === 'dark' ? 'text-stone-400' : 'text-stone-500')}>
              Step {loadingStep + 1} of 4
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

export function StudioMessageCard({
  theme,
  message,
  index,
  messages,
  model,
  videoResolution,
  imageSize,
  isLoading,
  isCopied,
  editingMessageIndex,
  editingMessageText,
  setEditingMessageText,
  selectedOutputTabs,
  setSelectedOutputTabs,
  expandedTextIndices,
  setExpandedTextIndices,
  customRules,
  referencesByTag,
  referenceLibrary,
  onStartEditMessage,
  onCancelEditMessage,
  onSaveAndResendMessage,
  onResendUserMessage,
  onCopyText,
  onCopyImageToClipboard,
  onSetModalMedia,
  onSetGeneratedTagTarget,
  onSubmitPrompt,
  onUseAsStartFrame,
  onUseAsLastFrame,
  onUseAsReference,
  onExtendVideo,
  onEditVideo,
  onRenderVideoPromptInStudio,
  onNotice,
}: {
  theme: 'dark' | 'light'
  message: Message
  index: number
  messages: Message[]
  model: Model
  videoResolution: VideoResolution
  imageSize: ImageSize
  isLoading: boolean
  isCopied: string | null
  editingMessageIndex: number | null
  editingMessageText: string
  setEditingMessageText: (text: string) => void
  selectedOutputTabs: Record<number, number>
  setSelectedOutputTabs: React.Dispatch<React.SetStateAction<Record<number, number>>>
  expandedTextIndices: Record<number, boolean>
  setExpandedTextIndices: React.Dispatch<React.SetStateAction<Record<number, boolean>>>
  customRules: CustomRule[]
  referencesByTag: Map<string, ReferenceItem>
  referenceLibrary: ReferenceItem[] | undefined
  onStartEditMessage: (index: number, content: string) => void
  onCancelEditMessage: () => void
  onSaveAndResendMessage: (index: number) => void
  onResendUserMessage: (index: number) => void
  onCopyText: (text: string, id: string) => void
  onCopyImageToClipboard: (url: string, id: string) => void
  onSetModalMedia: (media: ModalMediaState | null) => void
  onSetGeneratedTagTarget: (target: { url: string; label?: string } | null) => void
  onSubmitPrompt: (overridePrompt?: string) => void
  onUseAsStartFrame: (url: string, name?: string) => void
  onUseAsLastFrame: (url: string, name?: string) => void
  onUseAsReference: (url: string, name?: string) => void
  onExtendVideo: (msg: Message, specificUrl?: string) => void
  onEditVideo: (msg: Message, specificUrl?: string) => void
  onRenderVideoPromptInStudio: (promptToUse: string) => void
  onNotice: (msg: string | null) => void
}) {
  if (message.role === 'user') {
    return (
      <div
        className={cn(
          'group ml-auto w-full max-w-full sm:max-w-2xl border p-4 sm:p-5 rounded-2xl shadow-sm transition-all',
          theme === 'dark' ? 'border-white/15 bg-[#18181D] text-[#F4F0E9]' : 'border-black/15 bg-white text-[#0A0A0A]'
        )}
      >
        <div
          className={cn(
            'flex items-center justify-between pb-2 mb-2.5 border-b',
            theme === 'dark' ? 'border-white/10' : 'border-black/10'
          )}
        >
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-xs text-amber-500">You</span>
            {message.systemRulePreset && (
              <span
                className="px-1.5 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-400 font-mono text-[9px] font-bold flex items-center gap-1"
                title={message.systemPrompt ? `Master Rule: ${message.systemPrompt}` : 'Master System Rule applied on top'}
              >
                <Zap className="size-2.5 fill-amber-400 text-amber-400" />
                <span>{findSystemPreset(message.systemRulePreset, customRules)?.name || 'MASTER RULE'}</span>
              </span>
            )}
            <span className={cn('text-[11px] font-mono opacity-50', theme === 'dark' ? 'text-stone-400' : 'text-stone-600')}>
              {new Date(message.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>

          {editingMessageIndex !== index && (
            <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
              <button
                type="button"
                onClick={() => onStartEditMessage(index, message.content)}
                className={cn(
                  'px-2 py-1 rounded-md text-[11px] font-medium transition-colors flex items-center gap-1 cursor-pointer',
                  theme === 'dark'
                    ? 'text-stone-400 hover:text-white hover:bg-white/10'
                    : 'text-stone-600 hover:text-black hover:bg-black/5'
                )}
                title="Edit prompt and re-run (fresh generation)"
              >
                <Pencil className="size-3 text-amber-500" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={() => onResendUserMessage(index)}
                disabled={isLoading}
                className={cn(
                  'px-2 py-1 rounded-md text-[11px] font-medium transition-colors flex items-center gap-1 disabled:opacity-40 cursor-pointer',
                  theme === 'dark'
                    ? 'text-stone-400 hover:text-white hover:bg-white/10'
                    : 'text-stone-600 hover:text-black hover:bg-black/5'
                )}
                title="Resend prompt as a fresh generation (new branch)"
              >
                <RotateCcw className="size-3 text-amber-500" />
                <span>Resend</span>
              </button>
              <button
                type="button"
                onClick={() => onCopyText(message.content, `user-msg-${index}`)}
                className={cn(
                  'p-1 rounded-md text-[11px] transition-colors flex items-center justify-center cursor-pointer',
                  theme === 'dark'
                    ? 'text-stone-400 hover:text-white hover:bg-white/10'
                    : 'text-stone-600 hover:text-black hover:bg-black/5'
                )}
                title="Copy text"
              >
                {isCopied === `user-msg-${index}` ? (
                  <Check className="size-3 text-emerald-500" />
                ) : (
                  <Copy className="size-3" />
                )}
              </button>
            </div>
          )}
        </div>

        {/* Attachment preview(s) */}
        {((message.attachments && message.attachments.length > 0) || message.attachment) &&
          (() => {
            const items =
              message.attachments && message.attachments.length > 0 ? message.attachments : [message.attachment!]
            return (
              <div className="mb-3">
                <div
                  className={cn(
                    'grid gap-2',
                    items.length === 1 ? 'grid-cols-1' : items.length === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'
                  )}
                >
                  {items.map((att, attIdx) => {
                    const isAttVideo = att.kind === 'Video' || isVideoMedia(att.kind, att.uploadUrl || att.dataUrl)
                    const attMediaUrl = att.uploadUrl || att.dataUrl || (attIdx === 0 ? message.mediaUrl : '')

                    return (
                      <div
                        key={attIdx}
                        className={cn(
                          'relative group/item rounded-xl overflow-hidden border transition-all cursor-pointer bg-black/80 flex items-center justify-center',
                          theme === 'dark'
                            ? 'border-white/10 hover:border-amber-500/50'
                            : 'border-black/10 hover:border-amber-500/50',
                          items.length === 1 ? 'max-h-56' : 'max-h-36'
                        )}
                        onClick={() => {
                          if (attMediaUrl) {
                            onSetModalMedia({
                              url: attMediaUrl,
                              kind: isAttVideo ? 'Video' : 'Image',
                              title: att.name || 'Attached Media',
                            })
                          }
                        }}
                        title="Click to preview full size"
                      >
                        {isAttVideo ? (
                          <>
                            <video
                              src={attMediaUrl}
                              preload="metadata"
                              muted
                              playsInline
                              className={cn('w-full object-contain bg-black', items.length === 1 ? 'max-h-56' : 'max-h-36')}
                            />
                            <div className="absolute inset-0 bg-black/30 group-hover/item:bg-black/10 flex items-center justify-center transition-colors">
                              <div className="size-8 rounded-full bg-black/70 border border-white/20 flex items-center justify-center text-white shadow-md">
                                <Play className="size-3.5 fill-white ml-0.5" />
                              </div>
                            </div>
                          </>
                        ) : (
                          <img
                            src={attMediaUrl}
                            alt={att.name || 'Attachment'}
                            loading="lazy"
                            decoding="async"
                            className={cn(
                              'w-full object-contain transition-transform duration-200 group-hover/item:scale-105',
                              items.length === 1 ? 'max-h-56' : 'max-h-36'
                            )}
                          />
                        )}
                        <div className="absolute inset-0 bg-black/50 opacity-0 group-hover/item:opacity-100 transition-opacity flex items-center justify-center gap-1.5 text-white font-mono text-[10px] font-bold">
                          <Maximize2 className="size-3 text-amber-500" />
                          <span>EXPAND</span>
                        </div>
                        <div className="absolute bottom-1.5 left-1.5 right-1.5 px-2 py-0.5 rounded bg-black/75 backdrop-blur-xs flex items-center justify-between text-[10px] text-white pointer-events-none truncate">
                          <span className="truncate font-medium">
                            {att.name || (isAttVideo ? 'video.mp4' : 'image.png')}
                          </span>
                          <span className="text-[9px] opacity-70 ml-1 font-mono uppercase">
                            {isAttVideo ? 'Video' : 'Image'}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })()}

        {/* Tagged AI Reference Images */}
        {(() => {
          const tags = message.referenceTags || (message.references || []).map((r) => r.tag)
          if (!tags || tags.length === 0) return null
          const uniqueTags = Array.from(new Set(tags))
          const resolvedList = uniqueTags.map((tag) => {
            const savedRef = message.references?.find(
              (r) => r.tag.toLowerCase() === tag.toLowerCase() || normalizeTag(r.tag) === normalizeTag(tag)
            )
            if (savedRef && (savedRef.url || savedRef.dataUrl)) {
              return { tag, url: savedRef.url || savedRef.dataUrl!, label: savedRef.label }
            }
            const liveRef = getReferenceTag(referencesByTag, tag)
            const mediaUrl = liveRef?.url || (liveRef as any)?.dataUrl
            return { tag, url: mediaUrl || '', label: liveRef?.label }
          })

          if (resolvedList.length === 0) return null

          return (
            <div className="mb-3 p-2.5 rounded-xl border border-amber-500/30 bg-amber-500/5 dark:bg-amber-500/5">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold text-amber-500 dark:text-amber-400">
                  <AtSign className="size-3 text-amber-400" />
                  <span>TAGGED AI REFERENCES ({resolvedList.length})</span>
                </div>
                <span className="text-[9px] font-mono text-emerald-500 dark:text-emerald-400 font-semibold flex items-center gap-1">
                  <Check className="size-2.5" />
                  SENT TO AI
                </span>
              </div>

              <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                {resolvedList.map((refItem, rIdx) => (
                  <div
                    key={`msg-ref-${rIdx}`}
                    onClick={() => {
                      if (refItem.url) {
                        onSetModalMedia({
                          url: refItem.url,
                          kind: 'Image',
                          title: `@${refItem.tag} Reference Image`,
                        })
                      }
                    }}
                    className={cn(
                      'group relative size-18 sm:size-20 rounded-xl overflow-hidden border border-amber-500/40 bg-black/85 hover:border-amber-400 cursor-pointer shadow-xs transition-all shrink-0',
                      !refItem.url && 'border-amber-500/20 bg-stone-900/60'
                    )}
                    title={
                      refItem.url
                        ? `Click to inspect @${refItem.tag} reference image`
                        : `@${refItem.tag} (image not found)`
                    }
                  >
                    {refItem.url ? (
                      <img
                        src={refItem.url}
                        alt={refItem.tag}
                        loading="lazy"
                        decoding="async"
                        className="size-full object-cover group-hover:scale-105 transition-transform"
                      />
                    ) : (
                      <div className="size-full flex flex-col items-center justify-center p-1 text-center bg-stone-900 text-stone-400">
                        <AtSign className="size-3.5 text-amber-400 mb-0.5" />
                        <span className="text-[8px] font-mono font-bold truncate max-w-full">@{refItem.tag}</span>
                      </div>
                    )}
                    {refItem.url && (
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                        <Maximize2 className="size-3 text-white" />
                      </div>
                    )}
                    <div className="absolute top-1 left-1 px-1 py-0.2 rounded bg-black/80 backdrop-blur-xs border border-amber-400/50 flex items-center gap-0.5 text-[8px] text-amber-300 font-mono font-bold pointer-events-none">
                      <AtSign className="size-2 text-amber-400" />
                      <span>REF</span>
                    </div>
                    <div className="absolute inset-x-1 bottom-1 px-1.5 py-0.5 rounded-md bg-black/85 backdrop-blur-xs flex items-center justify-between text-[9px] text-amber-300 font-mono font-bold truncate pointer-events-none">
                      <span className="truncate">@{refItem.tag}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )
        })()}

        {editingMessageIndex === index ? (
          <div className="space-y-2.5 mt-1">
            <textarea
              value={editingMessageText}
              onChange={(e) => setEditingMessageText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault()
                  onSaveAndResendMessage(index)
                } else if (e.key === 'Escape') {
                  onCancelEditMessage()
                }
              }}
              rows={Math.min(8, Math.max(3, editingMessageText.split('\n').length + 1))}
              autoFocus
              className={cn(
                'w-full p-3 text-sm rounded-xl border font-sans resize-y focus:outline-none focus:border-amber-500 leading-relaxed',
                theme === 'dark'
                  ? 'bg-[#101014] border-white/20 text-[#F4F0E9] placeholder-stone-500'
                  : 'bg-[#FAF8F5] border-black/20 text-[#0A0A0A] placeholder-stone-400'
              )}
              placeholder="Edit your prompt..."
            />
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className={cn('text-[11px] font-mono', theme === 'dark' ? 'text-stone-400' : 'text-stone-500')}>
                Esc to cancel · Ctrl+Enter to save & resend
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onCancelEditMessage}
                  className={cn(
                    'px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer',
                    theme === 'dark'
                      ? 'border-white/10 text-stone-300 hover:bg-white/5'
                      : 'border-black/10 text-stone-600 hover:bg-black/5'
                  )}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => onSaveAndResendMessage(index)}
                  disabled={!editingMessageText.trim() || isLoading}
                  className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold transition-all shadow-xs disabled:opacity-50 flex items-center gap-1.5 cursor-pointer active:scale-95"
                >
                  <RotateCcw className="size-3" />
                  <span>Save & Resend</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="font-sans text-sm font-medium leading-relaxed whitespace-pre-wrap">{message.content}</div>
        )}
      </div>
    )
  }

  if (message.isError) {
    const { content: displayContent, actionHint, actionUrl } = formatPipelineError(
      message.content,
      message.errorDetails,
      message.errorActionHint,
      message.errorActionUrl
    )

    return (
      <div
        className={cn(
          'w-full border-2 p-4 sm:p-5 rounded-2xl shadow-xs overflow-hidden',
          theme === 'dark'
            ? 'border-red-500/40 bg-red-950/20 text-[#F4F0E9]'
            : 'border-red-500/30 bg-red-50/80 text-[#0A0A0A]'
        )}
      >
        <div className="flex items-center justify-between font-mono text-[10px] border-b border-red-500/20 pb-2 mb-3">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-red-500" />
            <span className="font-bold text-red-500 uppercase tracking-wider">
              PIPELINE EXCEPTION // {message.model || model.code}
            </span>
          </div>
          <span className="text-red-500/80 font-mono text-[9px]">
            FAILED AT {new Date(message.timestamp || Date.now()).toLocaleTimeString()}
          </span>
        </div>

        <div className="font-mono text-xs font-bold text-red-600 dark:text-red-400 mb-2 leading-relaxed">
          {displayContent}
        </div>

        <ReferenceTagList
          theme={theme}
          label="REFERENCES SENT:"
          tags={message.appliedReferenceTags}
          referencesByTag={referencesByTag}
          onPreviewImage={(url, tag) =>
            onSetModalMedia({ url, kind: 'Image', title: `@${tag} Reference Image` })
          }
        />
        <ReferenceTagList
          theme={theme}
          label="NOT IN CONVEX:"
          tags={message.missingReferenceTags}
          tone="warning"
          referencesByTag={referencesByTag}
          onPreviewImage={(url, tag) =>
            onSetModalMedia({ url, kind: 'Image', title: `@${tag} Reference Image` })
          }
        />
        <ReferenceTagList
          theme={theme}
          label="SKIPPED (LIMIT):"
          tags={message.skippedReferenceTags}
          tone="warning"
          referencesByTag={referencesByTag}
          onPreviewImage={(url, tag) =>
            onSetModalMedia({ url, kind: 'Image', title: `@${tag} Reference Image` })
          }
        />

        {(actionHint || actionUrl) && (
          <div
            className={cn(
              'p-3.5 rounded-xl border mb-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3',
              theme === 'dark'
                ? 'bg-amber-950/30 border-amber-500/40 text-amber-200'
                : 'bg-amber-50 border-amber-500/30 text-amber-900'
            )}
          >
            <div className="space-y-1 text-xs">
              <div className="font-mono font-bold text-[10px] uppercase tracking-wider text-amber-500 flex items-center gap-1.5">
                <span className="size-1.5 rounded-full bg-amber-500" />
                <span>HOW TO FIX / RESOLUTION:</span>
              </div>
              <p className="leading-relaxed font-sans font-medium">{actionHint}</p>
            </div>
            {actionUrl && (
              <a
                href={actionUrl}
                target="_blank"
                rel="noreferrer"
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold font-mono text-xs rounded-lg transition-all shadow-xs hover:shadow active:scale-95"
              >
                <span>
                  {actionUrl.includes('credentials') || actionUrl.includes('apikey')
                    ? 'Manage API Key'
                    : actionUrl.includes('projects') || actionUrl.includes('billing')
                      ? 'Manage Projects & Billing'
                      : actionUrl.includes('omni') || actionUrl.includes('limitations')
                        ? 'View AI Limitations'
                        : 'View Documentation'}
                </span>
                <ExternalLink className="size-3.5" />
              </a>
            )}
          </div>
        )}

        {message.textAnswer && (
          <div
            className={cn(
              'p-3.5 rounded-xl border mb-3',
              theme === 'dark'
                ? 'bg-amber-950/20 border-amber-500/30 text-amber-200/90'
                : 'bg-amber-50/80 border-amber-500/30 text-amber-900'
            )}
          >
            <div className="font-mono text-[10px] font-bold uppercase tracking-wider mb-1.5 flex items-center gap-1.5 text-amber-500">
              <span>MODEL RESPONSE / PARTIAL ANSWER:</span>
            </div>
            <div className="font-sans text-xs leading-relaxed whitespace-pre-wrap">{message.textAnswer}</div>
          </div>
        )}

        {message.errorDetails && (
          <div className="mb-3">
            <div className="font-mono text-[9px] font-bold text-stone-400 uppercase tracking-wider mb-1 flex items-center justify-between">
              <span>DIAGNOSTIC DETAILS & GOOGLE CLOUD RESPONSE:</span>
              <button
                type="button"
                onClick={() => {
                  if (message.errorDetails) {
                    void navigator.clipboard.writeText(message.errorDetails)
                  }
                }}
                className="inline-flex items-center gap-1 text-[9px] hover:text-stone-200 transition-colors cursor-pointer"
                title="Copy details to clipboard"
              >
                <Copy className="size-2.5" />
                <span>COPY</span>
              </button>
            </div>
            <div
              className={cn(
                'p-3 rounded-lg border text-[11px] font-mono whitespace-pre-wrap break-all max-h-56 overflow-y-auto leading-relaxed shadow-inner',
                theme === 'dark' ? 'bg-black/60 border-red-500/20 text-stone-300' : 'bg-white border-red-500/20 text-stone-700'
              )}
            >
              {message.errorDetails}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-red-500/20 font-mono text-[10px]">
          <span className="text-stone-500 dark:text-stone-400 text-[10px]">
            Model: {message.model || model.id} · {message.resolution || videoResolution}
          </span>
          {message.retryPrompt && (
            <button
              type="button"
              onClick={() => onSubmitPrompt(message.retryPrompt)}
              disabled={isLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#D97706] text-[#0A0A0A] hover:bg-[#F59E0B] font-bold rounded-lg transition-all shadow-xs active:scale-95 disabled:opacity-50"
            >
              <RefreshCw className={cn('size-3', isLoading && 'animate-spin')} />
              <span>TRY AGAIN</span>
            </button>
          )}
        </div>
      </div>
    )
  }

  // ASSISTANT OUTPUT CARD
  return (
    <div
      className={cn(
        'w-full border p-4 sm:p-5 rounded-2xl shadow-xs overflow-hidden',
        theme === 'dark' ? 'border-white/10 bg-[#121214] text-[#F4F0E9]' : 'border-black/10 bg-white text-[#0A0A0A]'
      )}
    >
      {/* Header */}
      <div
        className={cn(
          'flex flex-wrap items-center justify-between gap-2.5 text-xs border-b pb-2.5 mb-3',
          theme === 'dark' ? 'border-white/10' : 'border-black/10'
        )}
      >
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className={cn('font-semibold flex items-center gap-1.5', theme === 'dark' ? 'text-[#F4F0E9]' : 'text-[#0A0A0A]')}>
            {message.mediaKind === 'Video' ? (
              <Video className="size-3.5 text-amber-500 shrink-0" />
            ) : message.mediaUrl ? (
              <Sparkles className="size-3.5 text-amber-500 shrink-0" />
            ) : (
              <MessageSquarePlus className="size-3.5 text-amber-500 shrink-0" />
            )}
            <span>
              {message.mediaKind === 'Video'
                ? 'Gemini Omni Video'
                : message.mediaUrl
                  ? 'Generated Image'
                  : message.model === 'gemini-4-neon'
                    ? 'Gemini 4 Neon'
                    : 'Gemini Response'}
            </span>
          </span>
          {(message.mediaUrl || (message.mediaUrls && message.mediaUrls.length > 0)) ? (
            <>
              <span
                className={cn(
                  'px-1.5 py-0.5 rounded-md border font-mono text-[10px] font-medium',
                  theme === 'dark'
                    ? 'bg-white/5 text-stone-300 border-white/10'
                    : 'bg-black/5 text-stone-700 border-black/10'
                )}
              >
                {message.resolution || (message.mediaKind === 'Video' ? videoResolution : imageSize)}
              </span>
              {message.aspectRatio && (
                <span
                  className={cn(
                    'border rounded-md px-1.5 py-0.5 font-mono text-[10px]',
                    theme === 'dark' ? 'border-white/10 text-stone-400' : 'border-black/10 text-stone-600'
                  )}
                >
                  {message.aspectRatio}
                </span>
              )}
            </>
          ) : (
            <span
              className={cn(
                'px-1.5 py-0.5 rounded-md border font-mono text-[10px] font-medium',
                theme === 'dark'
                  ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                  : 'bg-amber-50 text-amber-700 border-amber-500/30'
              )}
            >
              {message.model || model.id}
            </span>
          )}
          {message.mediaUrls && message.mediaUrls.length > 1 && (
            <span className="px-1.5 py-0.5 rounded-md border font-mono text-[10px] font-bold border-amber-500/40 bg-amber-500/10 text-amber-500">
              {message.mediaUrls.length} OUTPUTS
            </span>
          )}
          {message.mediaKind === 'Image' && message.storageProvider && (
            <span
              className={cn(
                'border rounded-md px-1.5 py-0.5 font-bold font-mono text-[9px]',
                message.storageProvider === 'bunny'
                  ? 'border-emerald-500/40 text-emerald-500'
                  : 'border-amber-500/40 text-amber-500'
              )}
            >
              {message.storageProvider === 'bunny' ? 'BUNNY CDN' : 'LOCAL'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className={cn('text-[11px] font-mono opacity-50', theme === 'dark' ? 'text-stone-400' : 'text-stone-600')}>
            {new Date(message.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
          {!message.mediaUrl && (!message.mediaUrls || message.mediaUrls.length === 0) && message.content && (
            <button
              type="button"
              onClick={() => onCopyText(message.content, `assistant-text-${index}`)}
              className={cn(
                'flex items-center gap-1 px-2 py-0.5 rounded-md border font-mono text-[10px] font-semibold transition-colors cursor-pointer',
                isCopied === `assistant-text-${index}`
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                  : theme === 'dark'
                    ? 'border-white/10 bg-white/5 text-stone-300 hover:text-amber-400 hover:border-amber-500/40'
                    : 'border-black/10 bg-black/5 text-stone-700 hover:text-amber-700 hover:border-amber-500/40'
              )}
              title="Copy full response text"
            >
              {isCopied === `assistant-text-${index}` ? <Check className="size-3" /> : <Copy className="size-3" />}
              <span>{isCopied === `assistant-text-${index}` ? 'COPIED' : 'COPY'}</span>
            </button>
          )}
          {message.mediaUrl && !isVideoMedia(message.mediaKind, message.mediaUrl) && (
            <>
              <button
                onClick={() =>
                  onSetGeneratedTagTarget({
                    url: message.mediaUrl!,
                    label: message.retryPrompt?.slice(0, 120),
                  })
                }
                className="flex items-center gap-1 font-mono text-[10px] font-bold text-[#D97706] hover:text-[#F59E0B] transition-colors"
                title="Save this generated image in the @TAG reference library"
              >
                <Tag className="size-3" />
                <span>
                  {referenceLibrary?.find((reference) => reference.url === message.mediaUrl)
                    ? `[TAGGED @${referenceLibrary.find((reference) => reference.url === message.mediaUrl)?.tag}]`
                    : '[SAVE AS @TAG]'}
                </span>
              </button>
              <button
                onClick={() => onCopyImageToClipboard(message.mediaUrl!, `img-${index}`)}
                className={cn(
                  'flex items-center gap-1 font-mono text-[10px] hover:text-[#D97706] transition-colors',
                  theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]'
                )}
                title="Copy image to clipboard"
              >
                <Copy className="size-3" />
                <span>{isCopied === `img-${index}` ? '[COPIED]' : '[COPY IMAGE]'}</span>
              </button>
            </>
          )}
          <button
            onClick={() => {
              const promptToRetry = message.retryPrompt || messages[index - 1]?.content
              if (promptToRetry) onSubmitPrompt(promptToRetry)
            }}
            className={cn(
              'flex items-center gap-1 font-mono text-[10px] hover:text-[#D97706] transition-colors',
              theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]'
            )}
            title="Regenerate this directive"
          >
            <RefreshCw className="size-3" />
            <span>[TRY AGAIN]</span>
          </button>
          <button
            onClick={() => onCopyText(message.content, `msg-${index}`)}
            className={cn(
              'hover:text-[#D97706] transition-colors font-mono text-[10px]',
              theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]'
            )}
          >
            {isCopied === `msg-${index}` ? '[COPIED]' : '[COPY SPEC]'}
          </button>
        </div>
      </div>

      {/* MULTI-OUTPUT OR SINGLE OUTPUT MEDIA DISPLAY */}
      {(() => {
        const outputsList: string[] =
          Array.isArray(message.mediaUrls) && message.mediaUrls.length > 0
            ? message.mediaUrls
            : message.mediaUrl
              ? [message.mediaUrl]
              : []

        if (outputsList.length === 0) return null

        const hasMultiple = outputsList.length > 1
        const activeTab = selectedOutputTabs[index] ?? (hasMultiple ? -1 : 0)
        const displayedSingleUrl =
          activeTab >= 0 && activeTab < outputsList.length ? outputsList[activeTab] : outputsList[0]
        const isSingleVideo = isVideoMedia(message.mediaKind, displayedSingleUrl)

        return (
          <div className="mb-4 space-y-2.5">
            {hasMultiple && (
              <div
                className={cn(
                  'flex items-center justify-between p-2 rounded-xl border text-xs',
                  theme === 'dark' ? 'bg-[#151518] border-white/10' : 'bg-[#FAF8F5] border-black/10'
                )}
              >
                <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold text-amber-500">
                  {message.mediaKind === 'Video' ? <Film className="size-3.5" /> : <LayoutGrid className="size-3.5" />}
                  <span>
                    {outputsList.length} {message.mediaKind === 'Video' ? 'PARALLEL VIDEO TAKES' : 'OUTPUTS GENERATED'}:
                  </span>
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setSelectedOutputTabs((prev) => ({ ...prev, [index]: -1 }))}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1',
                      activeTab === -1
                        ? 'bg-amber-500 text-stone-950 shadow-xs'
                        : theme === 'dark'
                          ? 'text-stone-400 hover:text-white hover:bg-white/10'
                          : 'text-stone-600 hover:text-black hover:bg-black/5'
                    )}
                    title="View all takes simultaneously in grid"
                  >
                    <LayoutGrid className="size-3" />
                    <span>ALL TAKES ({outputsList.length})</span>
                  </button>
                  {outputsList.map((_, outIdx) => (
                    <button
                      key={outIdx}
                      type="button"
                      onClick={() => setSelectedOutputTabs((prev) => ({ ...prev, [index]: outIdx }))}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer',
                        activeTab === outIdx
                          ? 'bg-amber-500 text-stone-950 shadow-xs'
                          : theme === 'dark'
                            ? 'text-stone-400 hover:text-white hover:bg-white/10'
                            : 'text-stone-600 hover:text-black hover:bg-black/5'
                      )}
                      title={`View take #${outIdx + 1} full-size`}
                    >
                      {message.mediaKind === 'Video' ? `TAKE #${outIdx + 1}` : `#${outIdx + 1}`}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {hasMultiple && activeTab === -1 ? (
              <div
                className={cn(
                  'grid gap-3.5',
                  outputsList.length === 2
                    ? 'grid-cols-1 md:grid-cols-2'
                    : outputsList.length === 3
                      ? 'grid-cols-1 md:grid-cols-3'
                      : 'grid-cols-1 md:grid-cols-2'
                )}
              >
                {outputsList.map((url, outIdx) => {
                  const isOutVideo = isVideoMedia(message.mediaKind, url)
                  return (
                    <div
                      key={outIdx}
                      className={cn(
                        'group/out relative border rounded-xl overflow-hidden transition-all bg-black flex flex-col justify-between shadow-sm',
                        theme === 'dark'
                          ? 'border-white/15 hover:border-amber-500/60'
                          : 'border-black/15 hover:border-amber-500/60'
                      )}
                    >
                      <div className="absolute top-2 left-2 z-20 flex items-center gap-1 bg-black/85 border border-white/20 px-2 py-0.5 rounded-md text-[10px] font-mono font-bold text-white shadow-md pointer-events-none">
                        <span className="text-amber-500">#{outIdx + 1}</span>
                        <span className="opacity-60">/ {outputsList.length}</span>
                        {isOutVideo && (
                          <span className="text-[9px] text-amber-400/90 uppercase ml-0.5 font-sans font-bold">Take</span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onSetModalMedia({
                            url,
                            kind: isOutVideo ? 'Video' : 'Image',
                            title: `${message.content.slice(0, 48)} (Take #${outIdx + 1})`,
                            aspectRatio: message.aspectRatio,
                          })
                        }}
                        className="absolute top-2 right-2 z-20 p-1.5 rounded-md bg-black/85 hover:bg-black text-white hover:text-amber-400 border border-white/20 transition-colors cursor-pointer shadow-md"
                        title="Expand to Fullscreen Lightbox"
                      >
                        <Maximize2 className="size-3.5" />
                      </button>

                      <div
                        className={cn(
                          'relative flex items-center justify-center bg-black/95 overflow-hidden',
                          isOutVideo ? getVideoAspectRatioClass(message.aspectRatio) : 'aspect-video sm:aspect-square'
                        )}
                        onClick={() => {
                          if (!isOutVideo) {
                            onSetModalMedia({
                              url,
                              kind: 'Image',
                              title: `${message.content.slice(0, 48)} (Variation #${outIdx + 1})`,
                              aspectRatio: message.aspectRatio,
                            })
                          }
                        }}
                      >
                        {isOutVideo ? (
                          <video
                            src={url}
                            controls
                            playsInline
                            preload="metadata"
                            onClick={(e) => e.stopPropagation()}
                            className="w-full h-full object-contain z-10 bg-black"
                          />
                        ) : (
                          <img
                            src={url}
                            alt={`Output variation ${outIdx + 1}`}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-contain transition-transform duration-300 group-hover/out:scale-102 cursor-pointer"
                          />
                        )}

                        {!isOutVideo && (
                          <div className="absolute bottom-2 right-2 opacity-0 group-hover/out:opacity-100 transition-opacity bg-black/80 text-white font-mono text-[9px] px-2 py-0.5 rounded border border-white/20 pointer-events-none flex items-center gap-1">
                            <Maximize2 className="size-2.5 text-amber-500" />
                            <span>EXPAND</span>
                          </div>
                        )}
                      </div>

                      <div
                        className={cn(
                          'p-2.5 border-t flex items-center justify-between gap-1 text-[10px] font-mono',
                          theme === 'dark' ? 'border-white/10 bg-[#16161A]' : 'border-black/10 bg-[#FBF9F5]'
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedOutputTabs((prev) => ({ ...prev, [index]: outIdx }))}
                          className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold transition-all flex items-center gap-1 cursor-pointer"
                          title="Open theater view with full studio tools"
                        >
                          <Eye className="size-3" />
                          <span>{isOutVideo ? 'THEATER VIEW' : 'SELECT'}</span>
                        </button>

                        <div className="flex items-center gap-1">
                          {!isOutVideo ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  onSetGeneratedTagTarget({
                                    url,
                                    label: `${message.retryPrompt?.slice(0, 100) || 'Output'} (#${outIdx + 1})`,
                                  })
                                }
                                className="p-1 rounded hover:bg-amber-500/20 text-amber-500 transition-colors cursor-pointer"
                                title="Save this variation as @TAG"
                              >
                                <Tag className="size-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onUseAsReference(
                                    url,
                                    referenceNameFromPrompt(message.retryPrompt || message.content, outIdx)
                                  )
                                }
                                className={cn(
                                  'p-1 rounded transition-colors cursor-pointer',
                                  theme === 'dark'
                                    ? 'hover:bg-white/10 text-stone-300'
                                    : 'hover:bg-black/5 text-stone-700'
                                )}
                                title="Use as reference image"
                              >
                                <Camera className="size-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onUseAsStartFrame(url)}
                                className={cn(
                                  'p-1 rounded transition-colors cursor-pointer',
                                  theme === 'dark'
                                    ? 'hover:bg-white/10 text-stone-300'
                                    : 'hover:bg-black/5 text-stone-700'
                                )}
                                title="Animate to video (First Frame)"
                              >
                                <Play className="size-3" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  onSetGeneratedTagTarget({
                                    url,
                                    label: `${message.retryPrompt?.slice(0, 100) || 'Video'} (Take #${outIdx + 1})`,
                                  })
                                }
                                className="p-1 rounded hover:bg-amber-500/20 text-amber-500 transition-colors cursor-pointer"
                                title="Save this video in reference library as @TAG"
                              >
                                <Tag className="size-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onExtendVideo(message, url)}
                                className="px-1.5 py-0.5 rounded bg-black/70 hover:bg-amber-500 text-white hover:text-black border border-white/20 transition-colors flex items-center gap-1 font-bold cursor-pointer"
                                title="Extend this take (+10s)"
                              >
                                <Sparkles className="size-2.5 text-amber-500" />
                                <span>EXTEND</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onEditVideo(message, url)}
                                className="px-1.5 py-0.5 rounded bg-black/70 hover:bg-amber-500 text-white hover:text-black border border-white/20 transition-colors flex items-center gap-1 font-bold cursor-pointer"
                                title="Edit scene directive"
                              >
                                <Wand2 className="size-2.5 text-amber-500" />
                                <span>EDIT</span>
                              </button>
                            </>
                          )}

                          <a
                            href={url}
                            download={`gemini-${Date.now()}-out${outIdx + 1}.${isOutVideo ? 'mp4' : 'png'}`}
                            className={cn(
                              'p-1 rounded transition-colors cursor-pointer',
                              theme === 'dark' ? 'hover:bg-white/10 text-stone-300' : 'hover:bg-black/5 text-stone-700'
                            )}
                            title="Download this file"
                          >
                            <Download className="size-3" />
                          </a>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              /* Single Selected Output */
              <div
                className={cn(
                  'border rounded-xl overflow-hidden',
                  theme === 'dark' ? 'border-white/20 bg-black' : 'border-black/15 bg-black'
                )}
              >
                {hasMultiple && (
                  <div
                    className={cn(
                      'px-3 py-1.5 border-b flex items-center justify-between text-[11px] font-mono font-bold',
                      theme === 'dark' ? 'border-white/10 bg-[#16161A] text-stone-300' : 'border-black/10 bg-[#FBF9F5] text-stone-700'
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-amber-500">
                      <Check className="size-3" />
                      <span>
                        {isSingleVideo
                          ? `TAKE #${activeTab + 1} OF ${outputsList.length} (THEATER FOCUS)`
                          : `VARIATION #${activeTab + 1} OF ${outputsList.length}`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedOutputTabs((prev) => ({ ...prev, [index]: -1 }))}
                      className="hover:text-amber-500 transition-colors flex items-center gap-1 cursor-pointer"
                    >
                      <LayoutGrid className="size-2.5" />
                      <span>VIEW ALL TAKES IN GRID</span>
                    </button>
                  </div>
                )}

                {isSingleVideo ? (
                  <div className="relative">
                    <video
                      src={displayedSingleUrl}
                      controls
                      playsInline
                      preload="metadata"
                      className="w-full max-h-[58vh] object-contain bg-black"
                    />
                    <div className="absolute top-2 right-2 flex flex-wrap gap-1.5 font-mono text-[10px]">
                      <button
                        type="button"
                        onClick={() => onExtendVideo(message, displayedSingleUrl)}
                        className="bg-black/85 hover:bg-[#D97706] text-white hover:text-black border border-white/25 px-2.5 py-1 rounded-md shadow-xs flex items-center gap-1 font-bold transition-colors cursor-pointer"
                        title="Extend video by 10s continuing the scene"
                      >
                        <Sparkles className="size-3 text-[#D97706]" />
                        <span>EXTEND (+10s)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditVideo(message, displayedSingleUrl)}
                        className="bg-black/85 hover:bg-[#D97706] text-white hover:text-black border border-white/25 px-2.5 py-1 rounded-md shadow-xs flex items-center gap-1 font-bold transition-colors cursor-pointer"
                        title="Conversational video editing"
                      >
                        <Wand2 className="size-3 text-[#D97706]" />
                        <span>EDIT SCENE</span>
                      </button>
                      <a
                        href={displayedSingleUrl}
                        download={`gemini-${Date.now()}.mp4`}
                        className="bg-[#D97706] text-[#0A0A0A] hover:bg-[#F59E0B] px-2.5 py-1 rounded-md shadow-xs flex items-center gap-1 font-black transition-colors cursor-pointer"
                      >
                        <Download className="size-3" />
                        <span>DOWNLOAD MP4</span>
                      </a>
                    </div>
                  </div>
                ) : (
                  <div className="relative group">
                    <div
                      className="cursor-pointer flex justify-center bg-black"
                      onClick={() =>
                        onSetModalMedia({
                          url: displayedSingleUrl,
                          kind: 'Image',
                          title: message.content.slice(0, 48),
                          aspectRatio: message.aspectRatio,
                        })
                      }
                    >
                      <img
                        src={displayedSingleUrl}
                        alt="Rendered result"
                        loading="lazy"
                        decoding="async"
                        className="w-full max-h-[58vh] object-contain"
                      />
                    </div>
                    <div className="absolute top-2 right-2 flex flex-wrap gap-1 font-mono text-[10px] opacity-90 group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => onUseAsStartFrame(displayedSingleUrl)}
                        className="bg-black/85 hover:bg-[#D97706] text-white hover:text-black border border-white/25 px-2 py-1 rounded-md flex items-center gap-1 font-bold shadow-xs transition-colors cursor-pointer"
                        title="Use as opening video start frame (<FIRST_FRAME>)"
                      >
                        <Play className="size-3 text-[#D97706]" />
                        <span>ANIMATE TO VIDEO</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onUseAsLastFrame(displayedSingleUrl)}
                        className="bg-black/85 hover:bg-[#D97706] text-white hover:text-black border border-white/25 px-2 py-1 rounded-md flex items-center gap-1 font-bold shadow-xs transition-colors cursor-pointer"
                        title="Use as ending transition frame (<LAST_FRAME>)"
                      >
                        <Sparkles className="size-3 text-[#D97706]" />
                        <span>SET LAST FRAME</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUseAsReference(
                            displayedSingleUrl,
                            referenceNameFromPrompt(message.retryPrompt || message.content, 0)
                          )
                        }
                        className="bg-black/85 hover:bg-white/25 text-white border border-white/25 px-2 py-1 rounded-md flex items-center gap-1 font-bold shadow-xs transition-colors cursor-pointer"
                        title="Add as reference image for style and character guidance"
                      >
                        <Tag className="size-3" />
                        <span>ADD AS REF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSetGeneratedTagTarget({
                            url: displayedSingleUrl,
                            label: message.retryPrompt?.slice(0, 120),
                          })
                        }
                        className="bg-[#D97706] text-stone-950 px-2 py-1 rounded-md flex items-center gap-1 font-bold shadow-xs transition-colors cursor-pointer hover:bg-[#F59E0B]"
                        title="Save this generated image in the @TAG reference library"
                      >
                        <BookmarkPlus className="size-3" />
                        <span>SAVE AS @TAG</span>
                      </button>
                    </div>
                    <div className="absolute bottom-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity bg-black/80 text-white font-mono text-[10px] px-2.5 py-1 rounded-md flex items-center gap-1 border border-white/20 pointer-events-none">
                      <Maximize2 className="size-3" />
                      <span>EXPAND (LIGHTBOX)</span>
                    </div>
                  </div>
                )}

                {hasMultiple && (
                  <div
                    className={cn(
                      'p-3 border-t space-y-2',
                      theme === 'dark' ? 'border-white/10 bg-[#121215]' : 'border-black/10 bg-[#FAF8F5]'
                    )}
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <div className="flex items-center gap-1.5 font-bold text-amber-500">
                        <Layers className="size-3.5" />
                        <span>ALL {outputsList.length} PARALLEL TAKES (CLICK TO SWITCH):</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedOutputTabs((prev) => ({ ...prev, [index]: -1 }))}
                        className="text-amber-500 hover:text-amber-400 font-bold flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <LayoutGrid className="size-3" />
                        <span>VIEW ALL IN 2x2 GRID</span>
                      </button>
                    </div>

                    <div
                      className={cn(
                        'grid gap-2',
                        outputsList.length === 2
                          ? 'grid-cols-2'
                          : outputsList.length === 3
                            ? 'grid-cols-3'
                            : 'grid-cols-2 sm:grid-cols-4'
                      )}
                    >
                      {outputsList.map((takeUrl, takeIdx) => {
                        const isSelected = activeTab === takeIdx
                        const isTakeVid = isVideoMedia(message.mediaKind, takeUrl)
                        return (
                          <div
                            key={takeIdx}
                            onClick={() => setSelectedOutputTabs((prev) => ({ ...prev, [index]: takeIdx }))}
                            className={cn(
                              'group/reel relative rounded-lg border overflow-hidden cursor-pointer transition-all flex flex-col justify-between',
                              isSelected
                                ? 'border-2 border-amber-500 bg-amber-500/10'
                                : theme === 'dark'
                                  ? 'border-white/15 hover:border-amber-500/60 bg-black/50'
                                  : 'border-black/15 hover:border-amber-500/60 bg-white'
                            )}
                          >
                            <div
                              className={cn(
                                'relative bg-black flex items-center justify-center overflow-hidden',
                                isTakeVid ? getVideoAspectRatioClass(message.aspectRatio) : 'aspect-video'
                              )}
                            >
                              {isTakeVid ? (
                                <video
                                  src={takeUrl}
                                  muted
                                  playsInline
                                  preload="metadata"
                                  className="w-full h-full object-cover group-hover/reel:scale-105 transition-transform"
                                />
                              ) : (
                                <img
                                  src={takeUrl}
                                  alt={`Variation #${takeIdx + 1}`}
                                  loading="lazy"
                                  decoding="async"
                                  className="w-full h-full object-cover group-hover/reel:scale-105 transition-transform"
                                />
                              )}
                              {isSelected && (
                                <div className="absolute inset-0 bg-amber-500/20 pointer-events-none border border-amber-500 flex items-center justify-center">
                                  <span className="bg-amber-500 text-stone-950 font-mono font-bold text-[9px] px-1.5 py-0.5 rounded shadow">
                                    ACTIVE
                                  </span>
                                </div>
                              )}
                            </div>
                            <div
                              className={cn(
                                'px-2 py-1 flex items-center justify-between text-[10px] font-mono',
                                isSelected
                                  ? 'bg-amber-500 text-stone-950 font-bold'
                                  : theme === 'dark'
                                    ? 'bg-[#18181C] text-stone-300'
                                    : 'bg-stone-100 text-stone-700'
                              )}
                            >
                              <span>{isTakeVid ? `TAKE #0${takeIdx + 1}` : `VAR #${takeIdx + 1}`}</span>
                              {isSelected ? <Check className="size-2.5" /> : <Eye className="size-2.5 opacity-60" />}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )
      })()}

      {/* Content text */}
      {message.content &&
        (() => {
          const hasMedia = Boolean(message.mediaUrl || (message.mediaUrls && message.mediaUrls.length > 0))
          const isExpanded = Boolean(expandedTextIndices[index])

          if (!hasMedia) {
            const isVideoPromptOutput =
              message.content.includes('SHOT SPECIFICATION') ||
              message.content.includes('video generation prompt') ||
              message.content.includes('<FIRST_FRAME>') ||
              /\b(#+\s*CLIP\s+\d+|OMNI FLASH MASTER PROMPT)\b/i.test(message.content)

            // Split out fenced code blocks so each code/prompt block gets 1-click Copy + Render actions
            const segments = message.content.split(/(```[\s\S]*?```)/g).filter(Boolean)

            return (
              <div className="space-y-3">
                <div className={cn('font-sans space-y-3', theme === 'dark' ? 'text-[#F4F0E9]' : 'text-[#0A0A0A]')}>
                  {segments.map((seg, segIdx) => {
                    if (seg.startsWith('```') && seg.endsWith('```')) {
                      const cleanBlock = seg
                        .replace(/^```[a-zA-Z0-9_-]*\n?/, '')
                        .replace(/\n?```$/, '')
                        .trim()
                      const copyKey = `block-${index}-${segIdx}`
                      return (
                        <div
                          key={segIdx}
                          className={cn(
                            'rounded-xl border overflow-hidden shadow-xs',
                            theme === 'dark' ? 'border-white/15 bg-black/50' : 'border-black/15 bg-stone-50'
                          )}
                        >
                          <div
                            className={cn(
                              'flex items-center justify-between px-3 py-1.5 border-b text-[10px] font-mono',
                              theme === 'dark' ? 'border-white/10 bg-white/5 text-stone-300' : 'border-black/10 bg-black/5 text-stone-700'
                            )}
                          >
                            <span className="font-bold text-amber-500">SCENE / PROMPT BLOCK</span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onCopyText(cleanBlock, copyKey)}
                                className="flex items-center gap-1 px-2 py-0.5 rounded border border-white/10 hover:border-amber-500/40 hover:text-amber-400 transition-colors cursor-pointer"
                              >
                                {isCopied === copyKey ? <Check className="size-2.5 text-emerald-400" /> : <Copy className="size-2.5" />}
                                <span>{isCopied === copyKey ? 'COPIED' : 'COPY PROMPT'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onRenderVideoPromptInStudio(cleanBlock)}
                                className="flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold transition-colors cursor-pointer"
                              >
                                <Video className="size-2.5" />
                                <span>RENDER VIDEO</span>
                              </button>
                            </div>
                          </div>
                          <div className="p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap overflow-x-auto">
                            {cleanBlock}
                          </div>
                        </div>
                      )
                    }
                    return <div key={segIdx}>{renderFormattedTextBlock(seg, theme === 'dark')}</div>
                  })}
                </div>

                {isVideoPromptOutput && (
                  <div
                    className={cn(
                      'p-3 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs transition-all',
                      theme === 'dark' ? 'border-amber-500/40 bg-amber-500/10' : 'border-amber-500/40 bg-amber-50'
                    )}
                  >
                    <div className="flex items-start sm:items-center gap-3">
                      <div className="size-8 rounded-lg bg-amber-500 text-stone-950 flex items-center justify-center shrink-0 font-bold shadow-xs">
                        <Video className="size-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-amber-500 flex items-center gap-1.5">
                          <span>Send Prompt to Gemini Omni Video Studio</span>
                          <span className="text-[9px] px-1.5 py-0.2 rounded font-mono bg-amber-500/20 text-amber-400 font-bold border border-amber-500/30">
                            OMNI-1.2
                          </span>
                        </div>
                        <div className={cn('text-[11px] mt-0.5', theme === 'dark' ? 'text-stone-300' : 'text-stone-600')}>
                          Load this scene specification directly into the Video composer.
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const match = message.content.match(/```(?:markdown)?\s*([\s\S]*?)```/)
                        const promptToUse = match ? match[1].trim() : message.content.trim()
                        onRenderVideoPromptInStudio(promptToUse)
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs flex items-center gap-1.5 shrink-0 shadow-xs transition-all cursor-pointer active:scale-95"
                    >
                      <Sparkles className="size-3.5" />
                      <span>Render in Video Studio</span>
                    </button>
                  </div>
                )}
              </div>
            )
          }

          return (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setExpandedTextIndices((prev) => ({ ...prev, [index]: !prev[index] }))}
                className={cn(
                  'group/toggle flex items-center justify-between w-full py-1.5 px-3 rounded-lg border text-xs font-mono transition-all cursor-pointer shadow-2xs',
                  theme === 'dark'
                    ? 'border-white/10 bg-white/5 hover:bg-white/10 text-stone-300'
                    : 'border-black/10 bg-black/5 hover:bg-black/10 text-stone-700'
                )}
                title={isExpanded ? 'Collapse model output text' : 'Expand to see full model output text'}
              >
                <div className="flex items-center gap-2">
                  {isExpanded ? (
                    <ChevronDown className="size-3.5 text-amber-500" />
                  ) : (
                    <ChevronRight className="size-3.5 text-amber-500 transition-transform group-hover/toggle:translate-x-0.5" />
                  )}
                  <span className="font-semibold text-[11px]">Model Output Text / Spec</span>
                  <span className="text-[10px] opacity-60">({message.content.length} chars)</span>
                </div>
                <span className="text-[10px] font-bold text-amber-500 group-hover/toggle:underline">
                  {isExpanded ? 'HIDE TEXT' : 'SHOW TEXT'}
                </span>
              </button>

              {isExpanded && (
                <div
                  className={cn(
                    'p-3 rounded-xl border text-sm leading-relaxed whitespace-pre-wrap animate-in fade-in duration-150',
                    theme === 'dark'
                      ? 'bg-black/40 border-white/10 text-[#F4F0E9]'
                      : 'bg-stone-50 border-black/10 text-[#0A0A0A]'
                  )}
                >
                  {message.content}
                </div>
              )}
            </div>
          )
        })()}

      <ReferenceTagList
        theme={theme}
        label="REFERENCES APPLIED:"
        tags={message.appliedReferenceTags}
        referencesByTag={referencesByTag}
        onPreviewImage={(url, tag) =>
          onSetModalMedia({ url, kind: 'Image', title: `@${tag} Applied Reference Image` })
        }
      />
      <ReferenceTagList
        theme={theme}
        label="NOT IN CONVEX:"
        tags={message.missingReferenceTags}
        tone="warning"
        referencesByTag={referencesByTag}
        onPreviewImage={(url, tag) =>
          onSetModalMedia({ url, kind: 'Image', title: `@${tag} Reference Image` })
        }
      />
      <ReferenceTagList
        theme={theme}
        label="SKIPPED (LIMIT):"
        tags={message.skippedReferenceTags}
        tone="warning"
        referencesByTag={referencesByTag}
        onPreviewImage={(url, tag) =>
          onSetModalMedia({ url, kind: 'Image', title: `@${tag} Reference Image` })
        }
      />

      {(!message.steps || message.steps.length === 0) && message.interactionId && (
        <div
          className={cn(
            'mt-2.5 pt-2 border-t flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono',
            theme === 'dark' ? 'border-white/10 text-stone-400' : 'border-black/10 text-stone-600'
          )}
        >
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1">
              <span>INTERACTION:</span>
              <code
                className={cn(
                  'px-1.5 py-0.5 rounded font-bold select-all',
                  theme === 'dark' ? 'bg-white/10 text-amber-400' : 'bg-black/5 text-amber-600'
                )}
              >
                {message.interactionId}
              </code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(message.interactionId!)
                  onNotice('Copied Interaction ID to clipboard')
                }}
                className="hover:text-amber-500 p-0.5 cursor-pointer"
                title="Copy Interaction ID"
              >
                <Copy className="size-3" />
              </button>
            </span>
            {message.serverStateCached && (
              <span className="text-[9px] text-emerald-500 font-bold flex items-center gap-1">
                <Check className="size-2.5" />
                SERVER CACHED
              </span>
            )}
          </div>
          <a
            href="https://aistudio.google.com/logs"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 text-amber-500 hover:underline font-bold"
          >
            <span>AI STUDIO LOGS</span>
            <ExternalLink className="size-3" />
          </a>
        </div>
      )}

      <div
        className={cn(
          'mt-3 pt-2 border-t flex items-center justify-between font-mono text-[10px] opacity-60',
          theme === 'dark' ? 'border-white/10 text-[#A8A29E]' : 'border-black/10 text-[#57534E]'
        )}
      >
        <span>{message.model || model.name}</span>
        <span>
          {new Date(message.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </span>
      </div>
    </div>
  )
}
