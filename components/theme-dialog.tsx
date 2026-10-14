'use client'

import { useEffect } from 'react'
import { Sun, Moon, Check, X, Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'

interface ThemeDialogProps {
  isOpen: boolean
  onClose: () => void
  currentTheme: 'dark' | 'light'
  onSelectTheme: (theme: 'dark' | 'light') => void
}

export function ThemeDialog({
  isOpen,
  onClose,
  currentTheme,
  onSelectTheme,
}: ThemeDialogProps) {
  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const isDark = currentTheme === 'dark'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="theme-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className={cn(
          'w-full max-w-lg rounded-2xl border p-6 shadow-2xl animate-in zoom-in-95 duration-150',
          isDark
            ? 'border-white/15 bg-[#141418] text-white shadow-black/80'
            : 'border-black/15 bg-white text-stone-900 shadow-xl'
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-inherit">
          <div className="flex items-center gap-2.5">
            <div
              className={cn(
                'size-8 rounded-lg flex items-center justify-center',
                isDark ? 'bg-amber-500/15 text-amber-400' : 'bg-amber-500/20 text-amber-600'
              )}
            >
              <Sparkles className="size-4" />
            </div>
            <div>
              <h2 id="theme-dialog-title" className="font-bold text-base tracking-tight font-sans">
                Interface Appearance
              </h2>
              <p className={cn('text-xs mt-0.5', isDark ? 'text-stone-400' : 'text-stone-500')}>
                Choose your preferred visual theme for Gemini Studio
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={cn(
              'p-1.5 rounded-lg transition-colors cursor-pointer',
              isDark
                ? 'text-stone-400 hover:text-white hover:bg-white/10'
                : 'text-stone-500 hover:text-black hover:bg-black/5'
            )}
            title="Close"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Theme Options Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 my-6">
          {/* Dark Option */}
          <button
            type="button"
            onClick={() => onSelectTheme('dark')}
            className={cn(
              'group relative flex flex-col text-left p-4 rounded-xl border transition-all cursor-pointer text-xs',
              isDark
                ? 'border-amber-500 bg-amber-500/10 ring-2 ring-amber-500/30'
                : 'border-black/10 bg-stone-50 hover:border-black/25'
            )}
          >
            {/* Visual Mockup Preview */}
            <div className="w-full h-24 rounded-lg bg-[#0A0A0A] border border-white/10 p-2 flex flex-col gap-1.5 shadow-inner mb-3 overflow-hidden">
              {/* Mockup Header */}
              <div className="flex items-center justify-between px-1.5 py-1 rounded bg-[#16161C] border border-white/10">
                <div className="size-2 rounded-full bg-amber-500" />
                <div className="h-1.5 w-12 rounded-full bg-white/20" />
                <div className="h-2 w-4 rounded bg-amber-500/40" />
              </div>
              {/* Mockup Body */}
              <div className="flex-1 flex gap-1.5">
                <div className="w-7 rounded bg-[#121216] border border-white/5 flex flex-col gap-1 p-1">
                  <div className="h-1 w-full rounded bg-white/20" />
                  <div className="h-1 w-3/4 rounded bg-white/10" />
                </div>
                <div className="flex-1 rounded bg-[#0e0e11] border border-white/5 p-1 flex flex-col items-center justify-center">
                  <div className="h-2 w-16 rounded bg-amber-500/30 mb-1" />
                  <div className="h-1 w-20 rounded bg-white/10" />
                </div>
              </div>
            </div>

            {/* Label & Description */}
            <div className="flex items-center justify-between w-full mb-1">
              <div className="flex items-center gap-1.5">
                <Moon className={cn('size-4', isDark ? 'text-amber-400' : 'text-stone-500')} />
                <span className="font-bold text-sm font-sans">Dark Studio</span>
              </div>
              {isDark && (
                <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-500 text-stone-950 text-[10px] font-bold font-mono">
                  <Check className="size-3 stroke-[3]" />
                  <span>Active</span>
                </div>
              )}
            </div>
            <p className={cn('text-[11px] leading-relaxed', isDark ? 'text-stone-300' : 'text-stone-600')}>
              Deep obsidian interface with golden amber accents. Designed for dark environments and long creative workflows.
            </p>
          </button>

          {/* Light Option */}
          <button
            type="button"
            onClick={() => onSelectTheme('light')}
            className={cn(
              'group relative flex flex-col text-left p-4 rounded-xl border transition-all cursor-pointer text-xs',
              !isDark
                ? 'border-amber-500 bg-amber-500/10 ring-2 ring-amber-500/30'
                : 'border-white/10 bg-[#16161C] hover:border-white/25'
            )}
          >
            {/* Visual Mockup Preview */}
            <div className="w-full h-24 rounded-lg bg-[#F4F0E9] border border-black/10 p-2 flex flex-col gap-1.5 shadow-inner mb-3 overflow-hidden">
              {/* Mockup Header */}
              <div className="flex items-center justify-between px-1.5 py-1 rounded bg-white border border-black/10">
                <div className="size-2 rounded-full bg-amber-500" />
                <div className="h-1.5 w-12 rounded-full bg-black/20" />
                <div className="h-2 w-4 rounded bg-amber-500/40" />
              </div>
              {/* Mockup Body */}
              <div className="flex-1 flex gap-1.5">
                <div className="w-7 rounded bg-[#ECE7DE] border border-black/5 flex flex-col gap-1 p-1">
                  <div className="h-1 w-full rounded bg-black/20" />
                  <div className="h-1 w-3/4 rounded bg-black/10" />
                </div>
                <div className="flex-1 rounded bg-white border border-black/5 p-1 flex flex-col items-center justify-center">
                  <div className="h-2 w-16 rounded bg-amber-500/30 mb-1" />
                  <div className="h-1 w-20 rounded bg-black/10" />
                </div>
              </div>
            </div>

            {/* Label & Description */}
            <div className="flex items-center justify-between w-full mb-1">
              <div className="flex items-center gap-1.5">
                <Sun className={cn('size-4', !isDark ? 'text-amber-600' : 'text-stone-400')} />
                <span className="font-bold text-sm font-sans">Light Studio</span>
              </div>
              {!isDark && (
                <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-500 text-stone-950 text-[10px] font-bold font-mono">
                  <Check className="size-3 stroke-[3]" />
                  <span>Active</span>
                </div>
              )}
            </div>
            <p className={cn('text-[11px] leading-relaxed', isDark ? 'text-stone-400' : 'text-stone-600')}>
              Crisp editorial canvas with paper aesthetics and high-contrast typography. Best for daylight reading.
            </p>
          </button>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between pt-4 border-t border-inherit">
          <span className={cn('text-[11px] font-mono', isDark ? 'text-stone-400' : 'text-stone-500')}>
            Theme persists across browser sessions
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs transition-colors cursor-pointer shadow-xs"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
