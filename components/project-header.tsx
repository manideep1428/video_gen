'use client'

import { useState, useRef, useEffect } from 'react'
import {
  Folder,
  FolderPlus,
  ChevronDown,
  Check,
  Trash2,
  Sparkles,
  Video,
  Image as ImageIcon,
  Tag,
  Plus,
  X,
  Search,
  Sliders,
  FolderTree,
  RefreshCw,
  PanelLeftClose,
  PanelLeftOpen,
  MessageSquarePlus,
  BookmarkPlus,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Project } from './project-types'
import type { StudioTheme } from './reference-library'
import { models, type Mode, type Model } from './studio/studio-types'

export type ViewTab = 'studio' | 'assets' | 'images' | 'videos' | 'references'

interface ProjectHeaderProps {
  theme: StudioTheme
  onToggleTheme?: () => void
  projects: Project[]
  activeProject: Project
  onSelectProject: (projectId: string) => void
  onCreateProject: (name: string, description: string, color?: string) => void
  onDeleteProject: (projectId: string) => void
  activeView: ViewTab
  onChangeView: (view: ViewTab) => void
  imageCount: number
  videoCount: number
  referenceCount: number
  assetCount?: number
  mode?: Mode
  model?: Model
  onModeChange?: (newMode: Mode) => void
  onSelectModel?: (targetModel: Model) => void
  onStartNewChat?: () => void
  onExplicitSaveChat?: () => void
  onToggleSidebar?: () => void
  isSidebarOpen?: boolean
  onToggleParams?: () => void
  isParamsOpen?: boolean
  onSyncBunny?: () => void
  isSyncingBunny?: boolean
}

export function ProjectHeader({
  theme,
  onToggleTheme,
  projects,
  activeProject,
  onSelectProject,
  onCreateProject,
  onDeleteProject,
  activeView,
  onChangeView,
  imageCount,
  videoCount,
  referenceCount,
  assetCount,
  mode = 'image',
  model,
  onModeChange,
  onSelectModel,
  onStartNewChat,
  onExplicitSaveChat,
  onToggleSidebar,
  isSidebarOpen,
  onToggleParams,
  isParamsOpen,
  onSyncBunny,
  isSyncingBunny,
}: ProjectHeaderProps) {
  const isDark = theme === 'dark'
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [searchFilter, setSearchFilter] = useState('')
  const [showNewModal, setShowNewModal] = useState(false)
  const [newProjectName, setNewProjectName] = useState('')
  const [newProjectDesc, setNewProjectDesc] = useState('')

  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false)
      }
    }
    if (dropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [dropdownOpen])

  function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!newProjectName.trim()) return
    onCreateProject(newProjectName.trim(), newProjectDesc.trim())
    setNewProjectName('')
    setNewProjectDesc('')
    setShowNewModal(false)
    setDropdownOpen(false)
  }

  const filteredProjects = projects.filter(
    (p) =>
      p.name.toLowerCase().includes(searchFilter.toLowerCase()) ||
      (p.description && p.description.toLowerCase().includes(searchFilter.toLowerCase()))
  )

  return (
    <>
      <header
        className={cn(
          'flex h-14 w-full shrink-0 items-center justify-between px-3 sm:px-6 border-b transition-colors select-none z-40',
          isDark ? 'border-white/10 bg-[#0E0E12]' : 'border-black/10 bg-white'
        )}
      >
        {/* Left: Sidebar Toggle, Clean Studio Logo & Project Switcher */}
        <div className="flex items-center gap-2 sm:gap-3">
          {onToggleSidebar && (
            <button
              type="button"
              onClick={onToggleSidebar}
              className={cn(
                'flex items-center justify-center size-8 rounded-lg border text-xs transition-colors cursor-pointer shrink-0',
                isSidebarOpen
                  ? isDark
                    ? 'border-white/15 bg-white/10 text-white hover:bg-white/15'
                    : 'border-black/15 bg-black/5 text-stone-900 hover:bg-black/10'
                  : isDark
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-400 hover:bg-amber-500/25'
                    : 'border-amber-600/40 bg-amber-100 text-amber-900 hover:bg-amber-200'
              )}
              title={isSidebarOpen ? 'Close sidebar (Ctrl+B)' : 'Open sidebar (Ctrl+B)'}
              aria-label={isSidebarOpen ? 'Close sidebar' : 'Open sidebar'}
            >
              {isSidebarOpen ? (
                <PanelLeftClose className="size-4" />
              ) : (
                <PanelLeftOpen className="size-4" />
              )}
            </button>
          )}



          {/* Project Switcher */}
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setDropdownOpen((v) => !v)}
              className={cn(
                'flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-all group',
                dropdownOpen
                  ? 'border-amber-500 bg-amber-500/10 text-amber-500'
                  : isDark
                    ? 'border-white/10 bg-[#16161C] text-stone-200 hover:border-white/25 hover:bg-[#1E1E26]'
                    : 'border-black/10 bg-stone-50 text-stone-800 hover:border-black/25 hover:bg-stone-100'
              )}
            >
              <Folder className="size-3.5 text-amber-500 shrink-0" />
              <span className="font-semibold truncate max-w-[120px] sm:max-w-[160px]">
                {activeProject.name}
              </span>
              <ChevronDown
                className={cn(
                  'size-3.5 opacity-50 transition-transform duration-200',
                  dropdownOpen && 'rotate-180 text-amber-500'
                )}
              />
            </button>

            {/* Project Dropdown */}
            {dropdownOpen && (
              <div
                className={cn(
                  'absolute left-0 top-full mt-2 w-72 max-w-[calc(100vw-24px)] rounded-xl border p-2 shadow-2xl z-50 animate-in fade-in duration-150',
                  isDark ? 'border-white/10 bg-[#16161C] text-stone-200' : 'border-black/10 bg-white text-stone-800'
                )}
              >
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-inherit px-1 text-xs">
                  <span className="font-semibold opacity-60">Projects ({projects.length})</span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewModal(true)
                      setDropdownOpen(false)
                    }}
                    className="flex items-center gap-1 text-xs font-bold text-amber-500 hover:underline"
                  >
                    <Plus className="size-3" />
                    <span>New</span>
                  </button>
                </div>

                {projects.length > 4 && (
                  <div className="mb-2 relative">
                    <Search className="size-3 absolute left-2.5 top-1/2 -translate-y-1/2 opacity-40" />
                    <input
                      type="text"
                      placeholder="Search..."
                      value={searchFilter}
                      onChange={(e) => setSearchFilter(e.target.value)}
                      className={cn(
                        'w-full pl-7 pr-2 py-1 text-xs rounded-lg border outline-none',
                        isDark ? 'border-white/10 bg-[#0A0A0A]' : 'border-black/10 bg-stone-50'
                      )}
                    />
                  </div>
                )}

                <div className="max-h-56 overflow-y-auto space-y-1 pr-1">
                  {filteredProjects.map((p) => {
                    const isSelected = p.id === activeProject.id
                    return (
                      <div
                        key={p.id}
                        className={cn(
                          'group flex items-center justify-between rounded-lg p-2 text-xs transition-colors cursor-pointer',
                          isSelected
                            ? 'bg-amber-500/15 text-amber-500 font-semibold'
                            : isDark
                              ? 'hover:bg-white/5 text-stone-300'
                              : 'hover:bg-black/5 text-stone-700'
                        )}
                        onClick={() => {
                          onSelectProject(p.id)
                          setDropdownOpen(false)
                        }}
                      >
                        <div className="truncate min-w-0 pr-2">
                          <div className="truncate flex items-center gap-1.5">
                            <span className="truncate">{p.name}</span>
                            {isSelected && <Check className="size-3 text-amber-500 shrink-0" />}
                          </div>
                          {p.description && (
                            <p className="text-[11px] opacity-60 truncate font-normal">{p.description}</p>
                          )}
                        </div>

                        {projects.length > 1 && !isSelected && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              if (confirm(`Delete project "${p.name}"?`)) onDeleteProject(p.id)
                            }}
                            className="opacity-0 group-hover:opacity-100 p-1 hover:text-red-400 transition-opacity"
                            title="Delete"
                          >
                            <Trash2 className="size-3" />
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>

                <div className="pt-2 mt-2 border-t border-inherit">
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewModal(true)
                      setDropdownOpen(false)
                    }}
                    className={cn(
                      'flex w-full items-center justify-center gap-1.5 py-1.5 rounded-lg border border-dashed text-xs font-medium transition-all',
                      isDark ? 'border-white/20 hover:border-amber-500 hover:text-amber-500' : 'border-black/20 hover:border-amber-500 hover:text-amber-500'
                    )}
                  >
                    <FolderPlus className="size-3.5" />
                    <span>Create New Project</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Mode Toggle + Model Pills (Merged into single Topbar) */}
          {onModeChange && (
            <>
              <div className={cn('h-4 w-px shrink-0 hidden sm:block', isDark ? 'bg-white/10' : 'bg-black/10')} />
              <div
                className={cn(
                  'flex items-center rounded-lg border p-0.5 gap-0.5 shadow-2xs shrink-0',
                  isDark ? 'border-white/10 bg-[#16161C]' : 'border-black/10 bg-stone-100'
                )}
              >
                <button
                  type="button"
                  onClick={() => {
                    onModeChange('image')
                    if (activeView !== 'studio') onChangeView('studio')
                  }}
                  className={cn(
                    'flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer',
                    activeView === 'studio' && mode === 'image'
                      ? 'bg-amber-500 text-black shadow-xs font-bold'
                      : isDark
                        ? 'text-stone-400 hover:text-white'
                        : 'text-stone-600 hover:text-black'
                  )}
                >
                  <Sparkles className="size-3.5" />
                  <span className="hidden md:inline">Image</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onModeChange('video')
                    if (activeView !== 'studio') onChangeView('studio')
                  }}
                  className={cn(
                    'flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer',
                    activeView === 'studio' && mode === 'video'
                      ? 'bg-amber-500 text-black shadow-xs font-bold'
                      : isDark
                        ? 'text-stone-400 hover:text-white'
                        : 'text-stone-600 hover:text-black'
                  )}
                >
                  <Video className="size-3.5" />
                  <span className="hidden md:inline">Video</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onModeChange('chat')
                    if (activeView !== 'studio') onChangeView('studio')
                  }}
                  className={cn(
                    'flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer',
                    activeView === 'studio' && mode === 'chat'
                      ? 'bg-amber-500 text-black shadow-xs font-bold'
                      : isDark
                        ? 'text-stone-400 hover:text-white'
                        : 'text-stone-600 hover:text-black'
                  )}
                >
                  <MessageSquarePlus className="size-3.5" />
                  <span className="hidden md:inline">Chat</span>
                </button>
              </div>

              {activeView === 'studio' && model && onSelectModel && (
                <div className="hidden xl:flex items-center gap-1 shrink-0">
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
                            'px-2 py-1 text-xs rounded-md transition-all font-medium whitespace-nowrap border shrink-0 cursor-pointer',
                            isSelected
                              ? isDark
                                ? 'border-amber-500/50 bg-amber-500/10 text-amber-400 font-semibold'
                                : 'border-amber-500/50 bg-amber-500/15 text-amber-700 font-semibold'
                              : isDark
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
              )}
            </>
          )}
        </div>

        {/* Center: Clean Simple View Tabs */}
        <nav className="flex items-center gap-1 shrink-0 overflow-x-auto no-scrollbar py-0.5">
          <div
            className={cn(
              'flex items-center rounded-xl p-1 gap-0.5 border',
              isDark ? 'border-white/10 bg-[#16161C]' : 'border-black/10 bg-stone-100'
            )}
          >
            <button
              type="button"
              onClick={() => onChangeView('studio')}
              className={cn(
                'flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                activeView === 'studio'
                  ? 'bg-amber-500 text-black shadow-xs font-bold'
                  : isDark
                    ? 'text-stone-400 hover:text-white hover:bg-white/5'
                    : 'text-stone-600 hover:text-black hover:bg-black/5'
              )}
              title="Studio"
            >
              <Sparkles className="size-3.5" />
              <span className="hidden lg:inline">Studio</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeView('assets')}
              className={cn(
                'flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                activeView === 'assets'
                  ? 'bg-amber-500 text-black shadow-xs font-bold'
                  : isDark
                    ? 'text-stone-400 hover:text-white hover:bg-white/5'
                    : 'text-stone-600 hover:text-black hover:bg-black/5'
              )}
              title="Project Assets"
            >
              <FolderTree className="size-3.5" />
              <span className="hidden lg:inline">Assets</span>
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.2 text-[10px] font-bold',
                  activeView === 'assets'
                    ? 'bg-black/20 text-black'
                    : isDark
                      ? 'bg-white/10 text-stone-300'
                      : 'bg-black/10 text-stone-700'
                )}
              >
                {assetCount ?? (imageCount + videoCount)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onChangeView('images')}
              className={cn(
                'flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                activeView === 'images'
                  ? 'bg-amber-500 text-black shadow-xs font-bold'
                  : isDark
                    ? 'text-stone-400 hover:text-white hover:bg-white/5'
                    : 'text-stone-600 hover:text-black hover:bg-black/5'
              )}
              title="Generated Images"
            >
              <ImageIcon className="size-3.5" />
              <span className="hidden lg:inline">Images</span>
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.2 text-[10px] font-bold',
                  activeView === 'images'
                    ? 'bg-black/20 text-black'
                    : isDark
                      ? 'bg-white/10 text-stone-300'
                      : 'bg-black/10 text-stone-700'
                )}
              >
                {imageCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onChangeView('videos')}
              className={cn(
                'flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                activeView === 'videos'
                  ? 'bg-amber-500 text-black shadow-xs font-bold'
                  : isDark
                    ? 'text-stone-400 hover:text-white hover:bg-white/5'
                    : 'text-stone-600 hover:text-black hover:bg-black/5'
              )}
              title="Generated Videos"
            >
              <Video className="size-3.5" />
              <span className="hidden lg:inline">Videos</span>
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.2 text-[10px] font-bold',
                  activeView === 'videos'
                    ? 'bg-black/20 text-black'
                    : isDark
                      ? 'bg-white/10 text-stone-300'
                      : 'bg-black/10 text-stone-700'
                )}
              >
                {videoCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onChangeView('references')}
              className={cn(
                'flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                activeView === 'references'
                  ? 'bg-amber-500 text-black shadow-xs font-bold'
                  : isDark
                    ? 'text-stone-400 hover:text-white hover:bg-white/5'
                    : 'text-stone-600 hover:text-black hover:bg-black/5'
              )}
              title="@TAG Reference Library"
            >
              <Tag className="size-3.5" />
              <span className="hidden lg:inline">@ Tags</span>
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.2 text-[10px] font-bold',
                  activeView === 'references'
                    ? 'bg-black/20 text-black'
                    : isDark
                      ? 'bg-white/10 text-stone-300'
                      : 'bg-black/10 text-stone-700'
                )}
              >
                {referenceCount}
              </span>
            </button>
          </div>
        </nav>

        {/* Right: Quick actions (+ New Chat, Save Chat, Bunny CDN, Settings) */}
        <div className="flex items-center gap-1.5 shrink-0">
          {onStartNewChat && (
            <button
              type="button"
              onClick={() => {
                onStartNewChat()
                if (activeView !== 'studio') onChangeView('studio')
              }}
              className={cn(
                'flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg border font-semibold transition-all shadow-xs cursor-pointer shrink-0',
                isDark
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20'
                  : 'border-amber-500/40 bg-amber-50 text-amber-700 hover:bg-amber-100'
              )}
              title="Start a new chat session"
            >
              <MessageSquarePlus className="size-3.5 shrink-0" />
              <span className="hidden xl:inline">+ New Chat</span>
            </button>
          )}

          {onExplicitSaveChat && (
            <button
              type="button"
              onClick={onExplicitSaveChat}
              className={cn(
                'flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg border font-semibold transition-all shadow-xs cursor-pointer shrink-0',
                isDark
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20'
                  : 'border-emerald-500/40 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
              )}
              title="Save current chat session to sidebar"
            >
              <BookmarkPlus className="size-3.5 shrink-0" />
              <span className="hidden xl:inline">Save Chat</span>
            </button>
          )}

          {onSyncBunny && (
            <button
              type="button"
              onClick={onSyncBunny}
              disabled={isSyncingBunny}
              className={cn(
                'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer shrink-0',
                isDark
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20'
                  : 'border-emerald-600/30 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
              )}
              title="Bunny CDN Storage (gemini-ideas) — Click to sync uploaded and generated assets"
            >
              <span className="size-2 rounded-full bg-emerald-500" />
              <span className="hidden xl:inline">Bunny CDN</span>
              <RefreshCw className={cn('size-3', isSyncingBunny && 'animate-spin')} />
            </button>
          )}

          {onToggleParams && (
            <button
              type="button"
              onClick={onToggleParams}
              className={cn(
                'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer shrink-0',
                isParamsOpen
                  ? 'border-amber-500/50 bg-amber-500/10 text-amber-500 font-semibold'
                  : isDark
                    ? 'border-white/10 bg-[#16161C] text-stone-400 hover:text-white'
                    : 'border-black/10 bg-white text-stone-600 hover:text-black'
              )}
              title="Studio Settings & Parameters"
            >
              <Sliders className="size-3.5 shrink-0" />
              <span className="hidden lg:inline">Settings</span>
            </button>
          )}
        </div>
      </header>

      {/* CREATE NEW PROJECT MODAL */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div
            className={cn(
              'w-full max-w-sm rounded-2xl border p-5 shadow-2xl animate-in zoom-in-95 duration-150',
              isDark ? 'border-white/15 bg-[#141418] text-white' : 'border-black/15 bg-white text-black'
            )}
          >
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-inherit">
              <h3 className="font-bold text-sm">Create New Project</h3>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="opacity-60 hover:opacity-100"
              >
                <X className="size-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1 opacity-80">
                  Project Name *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="e.g. Earth Reborn, Commercial, Anime"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  className={cn(
                    'w-full px-3 py-2 text-sm rounded-lg border outline-none focus:border-amber-500',
                    isDark ? 'border-white/15 bg-[#0A0A0A]' : 'border-black/15 bg-stone-50'
                  )}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1 opacity-80">
                  Description (Optional)
                </label>
                <input
                  type="text"
                  placeholder="Short note about this project..."
                  value={newProjectDesc}
                  onChange={(e) => setNewProjectDesc(e.target.value)}
                  className={cn(
                    'w-full px-3 py-2 text-sm rounded-lg border outline-none focus:border-amber-500',
                    isDark ? 'border-white/15 bg-[#0A0A0A]' : 'border-black/15 bg-stone-50'
                  )}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-inherit">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-3 py-1.5 text-xs rounded-lg opacity-70 hover:opacity-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!newProjectName.trim()}
                  className="px-4 py-1.5 text-xs font-bold rounded-lg bg-amber-500 text-black hover:bg-amber-400 disabled:opacity-50"
                >
                  Create
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}
