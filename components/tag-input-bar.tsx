'use client'

import { useState, useRef, useEffect, useMemo } from 'react'
import {
  Tag,
  AtSign,
  Plus,
  Check,
  AlertCircle,
  Image as ImageIcon,
  Sparkles,
  ExternalLink,
  X,
  Upload,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { ReferenceItem, StudioTheme } from './reference-library'

interface TagInputBarProps {
  theme: StudioTheme
  references: ReferenceItem[] | undefined
  currentPrompt: string
  onInsertTag: (tag: string) => void
  onRequestUpload: (presetTag?: string) => void
  onNotice: (message: string) => void
  activeTags: string[]
  missingTags: string[]
}

export function TagInputBar({
  theme,
  references = [],
  currentPrompt,
  onInsertTag,
  onRequestUpload,
  onNotice,
  activeTags,
  missingTags,
}: TagInputBarProps) {
  const isDark = theme === 'dark'
  const [copiedTag, setCopiedTag] = useState<string | null>(null)
  const [filterQuery, setFilterQuery] = useState('')

  const allAvailableTags = useMemo(() => {
    return references || []
  }, [references])

  function handleChipClick(tag: string) {
    onInsertTag(tag)
    setCopiedTag(tag)
    onNotice(`Inserted @${tag} into prompt input`)
    setTimeout(() => setCopiedTag(null), 1200)
  }

  return (
    <div className="flex flex-col gap-1.5 w-full font-mono">
      {/* 1. QUICK-TAG CHIPS TRAY */}
      <div className="flex items-center justify-between gap-2 overflow-hidden">
        <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider uppercase opacity-75 shrink-0">
          <AtSign className="size-3 text-[#D97706]" />
          <span>PROJECT @TAGS:</span>
        </div>

        {/* Scrollable Chips Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 min-w-0 flex-1">
          {allAvailableTags.length > 0 ? (
            allAvailableTags.map((ref) => {
              const isInPrompt = activeTags.some(
                (t) =>
                  t.toUpperCase() === ref.tag.toUpperCase() ||
                  t.replace(/-/g, '_').toUpperCase() === ref.tag.replace(/-/g, '_').toUpperCase()
              )
              const isJustInserted = copiedTag?.toUpperCase() === ref.tag.toUpperCase()

              return (
                <button
                  key={ref._id}
                  type="button"
                  onClick={() => handleChipClick(ref.tag)}
                  className={cn(
                    'group/chip flex items-center gap-1.5 px-2 py-1 rounded-md text-[10px] font-bold border transition-all duration-150 shrink-0 select-none shadow-2xs',
                    isJustInserted
                      ? 'border-emerald-500 bg-emerald-500/20 text-emerald-400 scale-105'
                      : isInPrompt
                        ? 'border-[#D97706] bg-[#D97706]/15 text-[#D97706]'
                        : isDark
                          ? 'border-white/10 bg-[#16161A] text-stone-300 hover:border-[#D97706]/50 hover:bg-[#D97706]/10 hover:text-[#D97706]'
                          : 'border-black/10 bg-white text-stone-700 hover:border-[#D97706]/50 hover:bg-[#D97706]/10 hover:text-[#D97706]'
                  )}
                  title={`Click to insert @${ref.tag} into prompt at cursor`}
                >
                  {/* Thumbnail */}
                  {ref.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={ref.url}
                      alt={ref.tag}
                      className="size-3.5 rounded object-cover border border-white/20 shrink-0"
                    />
                  ) : (
                    <span className="size-1.5 rounded-full bg-[#D97706]" />
                  )}

                  <span>@{ref.tag}</span>

                  {isJustInserted ? (
                    <Check className="size-2.5 text-emerald-400" />
                  ) : isInPrompt ? (
                    <span className="text-[8px] opacity-75 font-normal px-1 rounded bg-[#D97706]/20">
                      ACTIVE
                    </span>
                  ) : null}
                </button>
              )
            })
          ) : (
            <span className="text-[10px] opacity-50 italic">
              No @TAG references uploaded yet
            </span>
          )}

          {/* Quick upload reference button */}
          <button
            type="button"
            onClick={() => onRequestUpload()}
            className={cn(
              'flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-bold border border-dashed transition-all shrink-0',
              isDark
                ? 'border-white/20 text-stone-400 hover:border-[#D97706] hover:text-[#D97706] hover:bg-[#D97706]/5'
                : 'border-black/20 text-stone-600 hover:border-[#D97706] hover:text-[#D97706] hover:bg-[#D97706]/5'
            )}
            title="Upload an image to create an @TAG reference"
          >
            <Plus className="size-2.5" />
            <span>NEW @TAG</span>
          </button>
        </div>
      </div>

      {/* 2. ACTIVE PROMPT TAG VALIDATION STATUS (if prompt contains tags) */}
      {(activeTags.length > 0 || missingTags.length > 0) && (
        <div
          className={cn(
            'flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[10px] transition-colors',
            isDark ? 'border-white/10 bg-[#101014]' : 'border-black/10 bg-[#FAF7F2]'
          )}
        >
          <span className="opacity-60 text-[9px] uppercase font-bold mr-0.5">
            PROMPT REFS ({activeTags.length}):
          </span>

          {activeTags.map((tag) => {
            const isMissing = missingTags.some(
              (t) =>
                t.toUpperCase() === tag.toUpperCase() ||
                t.replace(/-/g, '_').toUpperCase() === tag.replace(/-/g, '_').toUpperCase()
            )
            return (
              <span
                key={tag}
                className={cn(
                  'inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold font-mono',
                  isMissing
                    ? 'bg-red-500/15 text-red-400 border border-red-500/30'
                    : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                )}
              >
                {isMissing ? (
                  <AlertCircle className="size-2.5 text-red-400" />
                ) : (
                  <Check className="size-2.5 text-emerald-400" />
                )}
                <span>@{tag}</span>
                {isMissing && (
                  <button
                    type="button"
                    onClick={() => onRequestUpload(tag)}
                    className="underline text-[8px] ml-0.5 hover:text-white"
                    title="Upload reference plate for this tag"
                  >
                    [UPLOAD]
                  </button>
                )}
              </span>
            )
          })}
        </div>
      )}
    </div>
  )
}

/**
 * Autocomplete Popup:
 * Appears when the user types "@" in the prompt textarea.
 */
export function TagAutocompletePopup({
  theme,
  query,
  references,
  onSelectTag,
  onClose,
}: {
  theme: StudioTheme
  query: string
  references: ReferenceItem[]
  onSelectTag: (tag: string) => void
  onClose: () => void
}) {
  const isDark = theme === 'dark'
  const cleaned = query.replace(/^@/, '').toUpperCase()
  const cleanedUnder = cleaned.replace(/-/g, '_')
  const cleanedHyphen = cleaned.replace(/_/g, '-')

  const matches = useMemo(() => {
    return references
      .filter((r) => {
        const itemTag = r.tag.toUpperCase()
        const itemTagUnder = itemTag.replace(/-/g, '_')
        const itemTagHyphen = itemTag.replace(/_/g, '-')
        const itemLabel = (r.label || '').toUpperCase()
        return (
          itemTag.includes(cleaned) ||
          itemTagUnder.includes(cleanedUnder) ||
          itemTagHyphen.includes(cleanedHyphen) ||
          itemLabel.includes(cleaned)
        )
      })
      .slice(0, 8)
  }, [references, cleaned, cleanedUnder, cleanedHyphen])

  if (matches.length === 0) return null

  return (
    <div
      className={cn(
        'absolute bottom-full mb-2 left-2 sm:left-4 w-72 max-w-[calc(100vw-32px)] sm:w-80 rounded-xl border p-1.5 shadow-2xl z-50 animate-in fade-in zoom-in-95 duration-100 font-mono backdrop-blur-xl',
        isDark ? 'border-white/15 bg-[#121216]/95 text-[#F4F0E9]' : 'border-black/15 bg-white/95 text-[#0A0A0A]'
      )}
    >
      <div className="flex items-center justify-between px-2 py-1 border-b border-inherit mb-1">
        <span className="text-[9px] font-bold opacity-60 uppercase">
          Select @TAG Reference ({matches.length})
        </span>
        <button
          type="button"
          onClick={onClose}
          className="text-stone-400 hover:text-white"
        >
          <X className="size-3" />
        </button>
      </div>

      <div className="space-y-0.5 max-h-48 overflow-y-auto">
        {matches.map((item) => (
          <button
            key={item._id}
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onSelectTag(item.tag)}
            className={cn(
              'flex items-center gap-2 w-full text-left p-1.5 rounded-lg text-xs transition-colors group',
              isDark ? 'hover:bg-white/10 hover:text-[#D97706]' : 'hover:bg-black/5 hover:text-[#D97706]'
            )}
          >
            {item.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={item.url}
                alt={item.tag}
                className="size-6 rounded object-cover border border-inherit shrink-0"
              />
            ) : (
              <div className="size-6 rounded bg-[#D97706]/20 flex items-center justify-center shrink-0">
                <Tag className="size-3 text-[#D97706]" />
              </div>
            )}
            <div className="min-w-0 flex-1 truncate">
              <div className="font-bold text-[11px] truncate flex items-center gap-1">
                <span className="text-[#D97706]">@{item.tag}</span>
              </div>
              {item.label && (
                <div className="text-[9px] opacity-60 truncate font-sans">
                  {item.label}
                </div>
              )}
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}
