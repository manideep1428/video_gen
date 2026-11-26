'use client'

import { Check, Copy, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { HoveredTagPreview, ModalMediaState } from './studio-types'

export function StudioLightbox({
  theme,
  modalMedia,
  isCopied,
  onClose,
  onCopyImage,
}: {
  theme: 'dark' | 'light'
  modalMedia: ModalMediaState | null
  isCopied: string | null
  onClose: () => void
  onCopyImage: (url: string, id: string) => void
}) {
  if (!modalMedia) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className={cn(
          'relative flex flex-col max-w-5xl w-full max-h-[92vh] border-2 rounded-2xl shadow-2xl overflow-hidden',
          theme === 'dark' ? 'border-white/20 bg-[#121214]' : 'border-black/20 bg-white'
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Lightbox Header */}
        <div
          className={cn(
            'flex items-center justify-between border-b px-4 py-2.5 font-mono text-xs',
            theme === 'dark' ? 'border-white/10 bg-[#161618]' : 'border-black/10 bg-[#ECE7DE]'
          )}
        >
          <div className="flex items-center gap-2">
            <span className="font-bold text-[#D97706]">[{modalMedia.kind.toUpperCase()} ARCHIVE]</span>
            <span className={cn('truncate max-w-md font-bold', theme === 'dark' ? 'text-[#F4F0E9]' : 'text-[#0A0A0A]')}>
              {modalMedia.title || 'Master preview'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {modalMedia.kind === 'Image' && (
              <button
                onClick={() => onCopyImage(modalMedia.url, 'modal-copy')}
                className="bg-black/60 hover:bg-[#D97706] hover:text-[#0A0A0A] text-white border border-white/20 px-3 py-1 rounded-md font-mono font-bold text-[11px] tracking-wide transition-colors flex items-center gap-1.5"
                title="Copy image to clipboard (Ctrl+V ready)"
              >
                <Copy className="size-3" />
                <span>{isCopied === 'modal-copy' ? 'COPIED' : 'COPY'}</span>
              </button>
            )}
            <a
              href={modalMedia.url}
              download={`gemini-${Date.now()}.${modalMedia.kind === 'Video' ? 'mp4' : 'png'}`}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-[#D97706] text-[#0A0A0A] hover:bg-[#F59E0B] px-3.5 py-1 rounded-md font-black text-[11px] tracking-wide transition-colors shadow-xs"
            >
              SAVE MASTER
            </a>
            <button onClick={onClose} className="p-1 hover:opacity-75 rounded-md">
              <X className="size-4" />
            </button>
          </div>
        </div>

        {/* Media Area */}
        <div className="flex flex-1 items-center justify-center p-4 bg-black overflow-hidden">
          {modalMedia.kind === 'Video' ? (
            <video
              src={modalMedia.url}
              controls
              autoPlay
              playsInline
              className="max-h-[75vh] w-auto max-w-full rounded-xl border border-white/10 object-contain shadow-sm bg-black"
            />
          ) : (
            <img
              src={modalMedia.url}
              alt="Expanded view"
              decoding="async"
              className="max-h-[75vh] w-auto max-w-full rounded-xl border border-white/10 object-contain shadow-sm"
            />
          )}
        </div>
      </div>
    </div>
  )
}

export function StudioToast({ notice }: { notice: string | null }) {
  if (!notice) return null
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-6 right-6 z-50 bg-[#D97706] text-[#0A0A0A] font-mono text-xs font-black px-4 py-2.5 rounded-xl shadow-2xl animate-in fade-in slide-in-from-bottom-3 duration-150 flex items-center gap-2 border border-black/20 max-w-md"
    >
      <Check className="size-3.5 stroke-[3] shrink-0" />
      <span>{notice}</span>
    </div>
  )
}

export function HoveredTagTooltip({ preview }: { preview: HoveredTagPreview | null }) {
  if (!preview) return null
  return (
    <div
      style={{
        position: 'fixed',
        left: preview.rect.left + preview.rect.width / 2,
        top: preview.rect.top - 8,
        transform: 'translate(-50%, -100%)',
        zIndex: 9999,
      }}
      className="pointer-events-none flex flex-col items-center animate-in fade-in zoom-in-95 duration-150"
    >
      <div className="p-2 rounded-xl bg-stone-950 border border-white/20 flex flex-col items-center gap-1.5 w-44">
        <img
          src={preview.url}
          alt={preview.tag}
          decoding="async"
          className="w-full h-28 object-cover rounded-lg border border-white/10 shadow-inner"
        />
        <div className="w-full flex items-center justify-between px-0.5">
          <span className="text-[11px] font-mono font-bold text-yellow-400 truncate">{preview.tag}</span>
          <span className="text-[8px] font-mono font-semibold px-1 py-0.5 rounded bg-yellow-500/20 text-yellow-300 border border-yellow-500/30">
            REF IMAGE
          </span>
        </div>
        {preview.label && (
          <span className="text-[9px] font-sans text-stone-300 truncate max-w-full px-0.5 opacity-80 self-start">
            {preview.label}
          </span>
        )}
      </div>
      <div className="w-2.5 h-2.5 bg-stone-950 border-r border-b border-yellow-500/50 rotate-45 -mt-1.5" />
    </div>
  )
}
