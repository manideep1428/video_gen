'use client'

import { BookmarkPlus, MessageSquarePlus, Sliders, Sparkles, Video } from 'lucide-react'
import { cn } from '@/lib/utils'
import { models, type Mode, type Model } from './studio-types'

export function StudioControlsBar({
  theme,
  mode,
  model,
  isParamsOpen,
  onModeChange,
  onSelectModel,
  onStartNewChat,
  onExplicitSaveChat,
  onToggleParams,
}: {
  theme: 'dark' | 'light'
  mode: Mode
  model: Model
  isParamsOpen: boolean
  onModeChange: (newMode: Mode) => void
  onSelectModel: (targetModel: Model) => void
  onStartNewChat: () => void
  onExplicitSaveChat: () => void
  onToggleParams: () => void
}) {
  return (
    <div
      className={cn(
        'w-full max-w-full flex h-12 shrink-0 items-center justify-between border-b px-3 sm:px-4 md:px-6 transition-colors duration-150 gap-2 min-w-0',
        theme === 'dark' ? 'border-white/10 bg-[#121216]' : 'border-black/10 bg-[#F9F8F6]'
      )}
    >
      {/* Left: Mode Switcher + Model Pills */}
      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 overflow-x-auto no-scrollbar py-1">
        {/* Mode Toggle */}
        <div
          className={cn(
            'flex items-center rounded-lg border p-0.5 gap-0.5 shadow-2xs shrink-0',
            theme === 'dark' ? 'border-white/10 bg-[#18181F]' : 'border-black/10 bg-white'
          )}
        >
          <button
            type="button"
            onClick={() => onModeChange('image')}
            className={cn(
              'flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-all',
              mode === 'image'
                ? 'bg-amber-500 text-black shadow-xs font-bold'
                : theme === 'dark'
                  ? 'text-stone-400 hover:text-white'
                  : 'text-stone-600 hover:text-black'
            )}
          >
            <Sparkles className="size-3.5" />
            <span>Image</span>
          </button>
          <button
            type="button"
            onClick={() => onModeChange('video')}
            className={cn(
              'flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-all',
              mode === 'video'
                ? 'bg-amber-500 text-black shadow-xs font-bold'
                : theme === 'dark'
                  ? 'text-stone-400 hover:text-white'
                  : 'text-stone-600 hover:text-black'
            )}
          >
            <Video className="size-3.5" />
            <span>Video</span>
          </button>
          <button
            type="button"
            onClick={() => onModeChange('chat')}
            className={cn(
              'flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-all',
              mode === 'chat'
                ? 'bg-amber-500 text-black shadow-xs font-bold'
                : theme === 'dark'
                  ? 'text-stone-400 hover:text-white'
                  : 'text-stone-600 hover:text-black'
            )}
          >
            <MessageSquarePlus className="size-3.5" />
            <span>Chat</span>
          </button>
        </div>

        <div className={cn('h-4 w-px shrink-0', theme === 'dark' ? 'bg-white/10' : 'bg-black/10')} />

        {/* Model Selection Pills */}
        <div className="flex items-center gap-1 shrink-0">
          {models
            .filter((m) => m.mode === mode)
            .map((m) => {
              const isSelected = model.id === m.id
              return (
                <button
                  key={`${m.id}-${m.mode}`}
                  type="button"
                  onClick={() => onSelectModel(m)}
                  className={cn(
                    'px-2.5 py-1 text-xs rounded-md transition-all font-medium whitespace-nowrap border shrink-0',
                    isSelected
                      ? theme === 'dark'
                        ? 'border-amber-500/50 bg-amber-500/10 text-amber-400 font-semibold'
                        : 'border-amber-500/50 bg-amber-500/15 text-amber-700 font-semibold'
                      : theme === 'dark'
                        ? 'border-transparent text-stone-400 hover:text-stone-200 hover:bg-white/5'
                        : 'border-transparent text-stone-600 hover:text-stone-900 hover:bg-black/5'
                  )}
                  title={`${m.name} — ${m.spec}`}
                >
                  {m.badge}
                </button>
              )
            })}
        </div>
      </div>

      {/* Right: New Chat, Save Chat & Settings */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 ml-auto">
        <button
          type="button"
          onClick={onStartNewChat}
          className={cn(
            'flex items-center gap-1.5 px-2.5 sm:px-3 py-1 text-xs rounded-lg border font-semibold transition-all shadow-xs cursor-pointer shrink-0',
            theme === 'dark'
              ? 'border-amber-500/40 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20'
              : 'border-amber-500/40 bg-amber-50 text-amber-700 hover:bg-amber-100'
          )}
          title="Start a new chat session"
        >
          <MessageSquarePlus className="size-3.5 shrink-0" />
          <span className="hidden md:inline">+ New Chat</span>
          <span className="md:hidden">New</span>
        </button>

        <button
          type="button"
          onClick={onExplicitSaveChat}
          className={cn(
            'flex items-center gap-1.5 px-2.5 sm:px-3 py-1 text-xs rounded-lg border font-semibold transition-all shadow-xs cursor-pointer shrink-0',
            theme === 'dark'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20'
              : 'border-emerald-500/40 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
          )}
          title="Save current chat session to sidebar"
        >
          <BookmarkPlus className="size-3.5 shrink-0" />
          <span className="hidden md:inline">Save Chat</span>
          <span className="md:hidden">Save</span>
        </button>

        <button
          type="button"
          onClick={onToggleParams}
          className={cn(
            'flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border font-medium transition-all cursor-pointer shrink-0',
            isParamsOpen
              ? 'border-amber-500/50 bg-amber-500/10 text-amber-500 font-semibold'
              : theme === 'dark'
                ? 'border-white/10 text-stone-400 hover:text-white hover:bg-white/5'
                : 'border-black/10 text-stone-600 hover:text-black hover:bg-black/5'
          )}
          title="Studio Settings & Parameters"
        >
          <Sliders className="size-3.5 shrink-0" />
          <span className="hidden md:inline">Settings</span>
        </button>
      </div>
    </div>
  )
}
