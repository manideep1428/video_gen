'use client'

import { Check, Moon, PanelLeftClose, Pencil, Search, Sliders, Sun, Trash2, X } from 'lucide-react'
import { ReferenceLibraryPanel, type ReferenceItem } from '@/components/reference-library'
import type { Project } from '@/components/project-types'
import { cn } from '@/lib/utils'

export type SavedChatSummary = {
  chatId: string
  title: string
  model?: string
  updatedAt: number
  createdAt?: number
  messageCount?: number
}

export function StudioSidebar({
  theme,
  isSidebarOpen,
  sidebarTab,
  setSidebarTab,
  allSavedChats,
  referenceLibrary,
  missingPromptTags,
  promptTags,
  isSearchOpen,
  setIsSearchOpen,
  chatSearchQuery,
  setChatSearchQuery,
  activeProject,
  chatId,
  renamingChatId,
  setRenamingChatId,
  renamingChatTitle,
  setRenamingChatTitle,
  confirmDeleteChatId,
  setConfirmDeleteChatId,
  onCloseSidebar,
  onStartNewChat,
  onSelectChat,
  onSaveChatRename,
  onDeleteChat,
  onRequestUpload,
  onInsertTag,
  onNotice,
  onOpenThemeModal,
}: {
  theme: 'dark' | 'light'
  isSidebarOpen: boolean
  sidebarTab: 'sessions' | 'references'
  setSidebarTab: (tab: 'sessions' | 'references') => void
  allSavedChats: SavedChatSummary[]
  referenceLibrary: ReferenceItem[] | undefined
  missingPromptTags: string[]
  promptTags: string[]
  isSearchOpen: boolean
  setIsSearchOpen: (fn: (prev: boolean) => boolean) => void
  chatSearchQuery: string
  setChatSearchQuery: (q: string) => void
  activeProject: Project
  chatId: string
  renamingChatId: string | null
  setRenamingChatId: (id: string | null) => void
  renamingChatTitle: string
  setRenamingChatTitle: (title: string) => void
  confirmDeleteChatId: string | null
  setConfirmDeleteChatId: (id: string | null) => void
  onCloseSidebar: () => void
  onStartNewChat: () => void
  onSelectChat: (targetChatId: string) => void
  onSaveChatRename: (targetChatId: string, newTitle: string) => void
  onDeleteChat: (targetChatId: string, e?: React.MouseEvent) => void
  onRequestUpload: (presetTag?: string) => void
  onInsertTag: (tag: string) => void
  onNotice: (msg: string | null) => void
  onOpenThemeModal: () => void
}) {
  return (
    <aside
      className={cn(
        'flex shrink-0 flex-col border-r transition-all duration-200 select-none overflow-hidden',
        theme === 'dark' ? 'border-white/5 bg-[#09090b]' : 'border-black/5 bg-[#F9F9FB]',
        'md:relative fixed inset-y-0 left-0 z-50 h-full shadow-2xl md:shadow-none',
        isSidebarOpen ? 'w-72 sm:w-80' : 'w-0 -translate-x-full border-r-0 opacity-0 pointer-events-none'
      )}
    >
      {/* Header */}
      <div className="flex h-12 items-center justify-between px-3 shrink-0">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSidebarTab('sessions')}
            className={cn(
              'px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer',
              sidebarTab === 'sessions'
                ? theme === 'dark'
                  ? 'text-white bg-white/10'
                  : 'text-stone-900 bg-black/5'
                : 'text-stone-400 hover:text-white'
            )}
          >
            Chats
            {allSavedChats.length > 0 && <span className="ml-1 text-[10px] opacity-70">({allSavedChats.length})</span>}
          </button>
          <button
            type="button"
            onClick={() => setSidebarTab('references')}
            className={cn(
              'px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer relative',
              sidebarTab === 'references'
                ? theme === 'dark'
                  ? 'text-white bg-white/10'
                  : 'text-stone-900 bg-black/5'
                : 'text-stone-400 hover:text-white'
            )}
          >
            References
            {referenceLibrary && referenceLibrary.length > 0 && (
              <span className="ml-1 text-[10px] opacity-70">({referenceLibrary.length})</span>
            )}
            {missingPromptTags.length > 0 && <span className="size-1.5 rounded-full bg-red-500 inline-block ml-1" />}
          </button>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setIsSearchOpen((v) => !v)}
            className={cn(
              'p-1.5 rounded-lg text-xs transition-colors cursor-pointer',
              isSearchOpen
                ? 'text-amber-500 bg-amber-500/10'
                : theme === 'dark'
                  ? 'text-stone-400 hover:text-white hover:bg-white/5'
                  : 'text-stone-500 hover:text-black hover:bg-black/5'
            )}
            title="Search chats"
          >
            <Search className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={onCloseSidebar}
            className={cn(
              'flex items-center justify-center p-1.5 rounded-lg text-xs transition-colors cursor-pointer border',
              theme === 'dark'
                ? 'border-white/10 text-stone-300 hover:text-white hover:bg-white/10'
                : 'border-black/10 text-stone-600 hover:text-black hover:bg-black/5'
            )}
            title="Close sidebar (Ctrl+B)"
            aria-label="Close sidebar"
          >
            <PanelLeftClose className="size-4" />
          </button>
        </div>
      </div>

      {/* New Chat Button */}
      {sidebarTab === 'sessions' && (
        <div className="px-3 pb-2 shrink-0 flex items-center gap-1.5">
          <button
            type="button"
            onClick={onStartNewChat}
            className={cn(
              'flex-1 flex items-center gap-2 px-3 py-2 rounded-lg border transition-all text-[13px] font-medium cursor-pointer shadow-xs group',
              theme === 'dark'
                ? 'border-white/10 bg-[#17171a] hover:bg-[#202024] text-[#ECECF1] hover:text-white'
                : 'border-black/10 bg-white hover:bg-stone-50 text-stone-800'
            )}
            title="Start a new chat"
          >
            <Pencil className="size-3.5 text-stone-400 group-hover:text-amber-500 transition-colors shrink-0" />
            <span className="flex-1 text-left font-sans truncate">New chat</span>
          </button>
        </div>
      )}

      {/* Collapsible Search Input */}
      {sidebarTab === 'sessions' && isSearchOpen && (
        <div className="px-3 pb-2 shrink-0 animate-in fade-in duration-150">
          <div className="relative">
            <Search className="size-3 absolute left-2.5 top-1/2 -translate-y-1/2 opacity-40 pointer-events-none" />
            <input
              type="text"
              autoFocus
              value={chatSearchQuery}
              onChange={(e) => setChatSearchQuery(e.target.value)}
              placeholder="Search chats..."
              className={cn(
                'w-full pl-7 pr-6 py-1.5 text-xs rounded-lg border outline-none font-sans',
                theme === 'dark'
                  ? 'bg-black/60 border-white/10 text-white placeholder-stone-500'
                  : 'bg-white border-black/10 text-black placeholder-stone-400'
              )}
            />
            {chatSearchQuery && (
              <button
                type="button"
                onClick={() => setChatSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 opacity-50 hover:opacity-100 cursor-pointer"
              >
                <X className="size-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Active Project Scope Header */}
      {sidebarTab === 'sessions' && (
        <div className="px-3 py-1 mb-1 flex items-center justify-between text-[11px] font-mono text-stone-500">
          <span className="truncate max-w-[170px]">
            Project: <span className="font-semibold text-amber-500">{activeProject.name}</span>
          </span>
          <span className="text-[10px] opacity-75">
            {allSavedChats.length} {allSavedChats.length === 1 ? 'chat' : 'chats'}
          </span>
        </div>
      )}

      {/* Sidebar Chat List / References Content */}
      <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5">
        {sidebarTab === 'references' ? (
          <ReferenceLibraryPanel
            theme={theme}
            references={referenceLibrary}
            activeTags={new Set(promptTags)}
            missingTags={missingPromptTags}
            onRequestUpload={onRequestUpload}
            onInsertTag={onInsertTag}
            onNotice={(msg) => onNotice(msg)}
          />
        ) : allSavedChats.length > 0 ? (
          <div className="space-y-0.5">
            {allSavedChats.map((c) => {
              const isActive = chatId === c.chatId
              const isRenaming = renamingChatId === c.chatId

              return (
                <div
                  key={c.chatId}
                  onClick={() => {
                    if (!isRenaming) onSelectChat(c.chatId)
                  }}
                  className={cn(
                    'group relative w-full flex items-center justify-between px-2.5 py-2 rounded-lg transition-all cursor-pointer text-[13px]',
                    isActive
                      ? theme === 'dark'
                        ? 'bg-[#202123] text-white font-medium border-l-2 border-amber-500 pl-2'
                        : 'bg-black/10 text-stone-950 font-medium border-l-2 border-amber-500 pl-2'
                      : theme === 'dark'
                        ? 'text-[#ECECF1] hover:bg-[#1a1a1e] hover:text-white'
                        : 'text-stone-700 hover:bg-black/5 hover:text-black'
                  )}
                >
                  {isRenaming ? (
                    <div className="flex items-center gap-1.5 w-full" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="text"
                        autoFocus
                        value={renamingChatTitle}
                        onChange={(e) => setRenamingChatTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            void onSaveChatRename(c.chatId, renamingChatTitle)
                          } else if (e.key === 'Escape') {
                            setRenamingChatId(null)
                          }
                        }}
                        className={cn(
                          'flex-1 text-[13px] px-2 py-0.5 rounded border outline-none font-sans',
                          theme === 'dark'
                            ? 'bg-black border-amber-500 text-white'
                            : 'bg-white border-amber-500 text-black'
                        )}
                      />
                      <button
                        type="button"
                        onClick={() => onSaveChatRename(c.chatId, renamingChatTitle)}
                        className="p-1 rounded hover:bg-emerald-500/20 text-emerald-400 cursor-pointer"
                        title="Save title"
                      >
                        <Check className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingChatId(null)}
                        className="p-1 rounded hover:bg-red-500/20 text-red-400 cursor-pointer"
                        title="Cancel"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <span className="truncate flex-1 font-sans pr-1 select-none">{c.title}</span>

                      <div
                        className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0 ml-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingChatId(c.chatId)
                            setRenamingChatTitle(c.title)
                          }}
                          className={cn(
                            'p-1 rounded text-stone-400 hover:text-white transition-colors cursor-pointer',
                            theme === 'dark' ? 'hover:bg-white/10' : 'hover:bg-black/5'
                          )}
                          title="Rename chat"
                        >
                          <Pencil className="size-3" />
                        </button>

                        {confirmDeleteChatId === c.chatId ? (
                          <div className="flex items-center gap-1 bg-red-600 text-white rounded px-1.5 py-0.5 text-[10px] font-bold">
                            <span>Del?</span>
                            <button
                              type="button"
                              onClick={(e) => onDeleteChat(c.chatId, e)}
                              className="hover:underline cursor-pointer"
                            >
                              Yes
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                setConfirmDeleteChatId(null)
                              }}
                              className="opacity-75 hover:opacity-100 cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              setConfirmDeleteChatId(c.chatId)
                            }}
                            className={cn(
                              'p-1 rounded text-stone-400 hover:text-red-400 transition-colors cursor-pointer',
                              theme === 'dark' ? 'hover:bg-white/10' : 'hover:bg-black/5'
                            )}
                            title="Delete chat"
                          >
                            <Trash2 className="size-3" />
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          <div className="py-12 px-4 text-center space-y-2 text-stone-500 font-sans text-xs">
            <p className="font-semibold text-stone-300">No chats in {activeProject.name}</p>
            <p className="text-[11px] opacity-70">Start typing a prompt or click &ldquo;New chat&rdquo; to begin.</p>
          </div>
        )}
      </div>

      {/* Theme / Appearance Dialog Trigger in Sidebar Footer */}
      <div
        className={cn(
          'mt-auto p-2.5 border-t text-xs shrink-0',
          theme === 'dark' ? 'border-white/5 bg-[#09090b]' : 'border-black/5 bg-[#F9F9FB]'
        )}
      >
        <button
          type="button"
          onClick={onOpenThemeModal}
          className={cn(
            'w-full flex items-center justify-between px-3 py-2 rounded-lg border transition-all cursor-pointer group shadow-2xs',
            theme === 'dark'
              ? 'border-white/10 bg-[#141418] hover:bg-[#1c1c22] text-stone-300 hover:text-white'
              : 'border-black/10 bg-white hover:bg-stone-50 text-stone-700 hover:text-stone-900'
          )}
          title="Open Theme & Appearance Settings"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={cn(
                'size-6 rounded-md flex items-center justify-center transition-colors shrink-0',
                theme === 'dark' ? 'bg-amber-500/10 text-amber-400' : 'bg-amber-500/15 text-amber-600'
              )}
            >
              {theme === 'dark' ? <Moon className="size-3.5" /> : <Sun className="size-3.5" />}
            </div>
            <div className="flex flex-col text-left min-w-0">
              <span className="text-[12px] font-semibold leading-tight font-sans truncate">Appearance</span>
              <span className="text-[10px] text-stone-400 font-mono capitalize truncate">
                {theme === 'dark' ? 'Dark Studio' : 'Light Studio'}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={cn(
                'px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider',
                theme === 'dark'
                  ? 'bg-white/10 text-stone-300 border border-white/10'
                  : 'bg-black/5 text-stone-700 border border-black/10'
              )}
            >
              {theme}
            </span>
            <Sliders className="size-3 text-stone-400 group-hover:text-amber-500 transition-colors" />
          </div>
        </button>
      </div>
    </aside>
  )
}
