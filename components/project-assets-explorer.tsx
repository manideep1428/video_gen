'use client'

import { useState, useMemo, useRef } from 'react'
import {
  Folder,
  FolderOpen,
  FolderPlus,
  FolderGit2,
  Image as ImageIcon,
  Film,
  Sparkles,
  Tag,
  AtSign,
  Search,
  X,
  Plus,
  Trash2,
  Pencil,
  Check,
  Eye,
  LayoutGrid,
  List as ListIcon,
  Maximize2,
  MoveRight,
  ArrowRight,
  Upload,
  Loader2,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { ProjectMediaItem } from './project-types'
import type { ReferenceItem, StudioTheme } from './reference-library'
import { isVideoMedia } from '@/lib/reference-tags'

export interface ProjectAssetsExplorerProps {
  theme: StudioTheme
  projectName: string
  projectId: string
  items: ProjectMediaItem[]
  availableTags: string[]
  folders: string[]
  referenceLibrary?: ReferenceItem[]
  onDeleteMedia: (mediaId: string) => void
  onRenameMedia: (mediaId: string, newName: string, newTag?: string, newFolder?: string) => void
  onMoveMediaToFolder: (mediaId: string, folderName?: string) => void
  onCreateFolder: (folderName: string) => void
  onDeleteFolder: (folderName: string) => void
  onImportMedia: (item: ProjectMediaItem) => void
  onInsertTagIntoPrompt: (tag: string) => void
  onSwitchToStudio: () => void
  onPreviewMedia: (media: { url: string; kind: 'Image' | 'Video'; title?: string }) => void
  onNotice: (msg: string) => void
}

export function ProjectAssetsExplorer({
  theme,
  projectName,
  projectId,
  items,
  availableTags,
  folders,
  referenceLibrary = [],
  onDeleteMedia,
  onRenameMedia,
  onMoveMediaToFolder,
  onCreateFolder,
  onDeleteFolder,
  onImportMedia,
  onInsertTagIntoPrompt,
  onSwitchToStudio,
  onPreviewMedia,
  onNotice,
}: ProjectAssetsExplorerProps) {
  const isDark = theme === 'dark'

  // Selected folder in Explorer: 'all' | 'references' | 'unassigned' | folderName
  const [selectedFolder, setSelectedFolder] = useState<string>('all')
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')
  const [filterQuery, setFilterQuery] = useState('')
  const [mediaKindFilter, setMediaKindFilter] = useState<'all' | 'images' | 'videos' | 'tagged'>('all')

  // Folder creation
  const [isCreatingFolder, setIsCreatingFolder] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')

  // Inline rename
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameText, setRenameText] = useState('')

  // Move menu popover
  const [moveMenuId, setMoveMenuId] = useState<string | null>(null)

  // Drag-and-drop & Upload state
  const [isDragging, setIsDragging] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number } | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Strictly project-scoped collections
  const projectScopedItems = useMemo(() => {
    return items.filter((item) => (projectId ? item.projectId === projectId : true))
  }, [items, projectId])

  const projectScopedReferences = useMemo(() => {
    return referenceLibrary.filter((ref) => (projectId ? ref.projectId === projectId : true))
  }, [referenceLibrary, projectId])

  // Group items by folder (strictly scoped to this project)
  const folderCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const f of folders) counts[f] = 0
    let unassigned = 0
    for (const item of projectScopedItems) {
      if (item.folder && counts[item.folder] !== undefined) {
        counts[item.folder]++
      } else if (item.folder) {
        counts[item.folder] = (counts[item.folder] || 0) + 1
      } else {
        unassigned++
      }
    }
    return { counts, unassigned }
  }, [folders, projectScopedItems])

  // Filter items based on selected folder, search query, and media kind filter
  const displayedItems = useMemo(() => {
    return projectScopedItems.filter((item) => {
      // 1. Folder filter
      if (selectedFolder !== 'all') {
        if (selectedFolder === 'unassigned') {
          if (item.folder) return false
        } else if (selectedFolder === 'references') {
          return false
        } else if (item.folder !== selectedFolder) {
          return false
        }
      }

      // 2. Kind filter
      const isVid = item.kind === 'video' || isVideoMedia(item.kind, item.url)
      if (mediaKindFilter === 'images' && isVid) return false
      if (mediaKindFilter === 'videos' && !isVid) return false
      if (mediaKindFilter === 'tagged' && !item.tag) return false

      // 3. Search query
      if (filterQuery.trim()) {
        const q = filterQuery.toLowerCase()
        const matchesName = (item.name || '').toLowerCase().includes(q)
        const matchesTag = item.tag ? item.tag.toLowerCase().includes(q) : false
        const matchesPrompt = item.prompt ? item.prompt.toLowerCase().includes(q) : false
        if (!matchesName && !matchesTag && !matchesPrompt) return false
      }

      return true
    })
  }, [projectScopedItems, selectedFolder, mediaKindFilter, filterQuery])

  // References list (when selectedFolder is 'references' or 'all', strictly scoped to this project)
  const displayedReferences = useMemo(() => {
    if (selectedFolder !== 'all' && selectedFolder !== 'references') return []
    if (mediaKindFilter === 'videos') return []
    return projectScopedReferences.filter((ref) => {
      if (!filterQuery.trim()) return true
      const q = filterQuery.toLowerCase()
      return ref.tag.toLowerCase().includes(q) || (ref.label && ref.label.toLowerCase().includes(q))
    })
  }, [projectScopedReferences, selectedFolder, mediaKindFilter, filterQuery])

  function handleCreateFolderSubmit() {
    const clean = newFolderName.trim()
    if (!clean) return
    onCreateFolder(clean)
    setSelectedFolder(clean)
    setNewFolderName('')
    setIsCreatingFolder(false)
    onNotice(`Created folder "${clean}"`)
  }

  async function handleFilesSelected(files: FileList | null) {
    if (!files || files.length === 0 || isUploading) return
    const allFiles = Array.from(files)
    const validFiles = allFiles.filter(
      (f) => f.type.startsWith('image/') || f.type.startsWith('video/')
    )

    if (validFiles.length === 0) {
      onNotice('Please select image or video files to import.')
      return
    }

    const targetFolder =
      selectedFolder !== 'all' && selectedFolder !== 'references' && selectedFolder !== 'unassigned'
        ? selectedFolder
        : folders[0] || 'Characters'

    setIsUploading(true)
    let importedCount = 0

    try {
      for (let i = 0; i < validFiles.length; i++) {
        const file = validFiles[i]
        setUploadProgress({ current: i + 1, total: validFiles.length })
        const isVid = file.type.startsWith('video/')
        let mediaUrl = ''

        // 1. Upload to persistent server/Bunny storage via /api/upload
        try {
          const formData = new FormData()
          formData.append('file', file)
          formData.append('mode', isVid ? 'video' : 'image')
          formData.append('chatId', projectId || 'default')

          const res = await fetch('/api/upload', {
            method: 'POST',
            body: formData,
          })
          const data = await res.json()
          if (res.ok && data.url) {
            mediaUrl = data.url
          }
        } catch (uploadErr) {
          console.warn(`Upload endpoint error for ${file.name}, attempting fallback:`, uploadErr)
        }

        // 2. Fallback to Data URL only if offline or network error
        if (!mediaUrl) {
          try {
            mediaUrl = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader()
              reader.onload = () => resolve(reader.result as string)
              reader.onerror = reject
              reader.readAsDataURL(file)
            })
          } catch (readErr) {
            console.error(`Local reader error for ${file.name}:`, readErr)
          }
        }

        if (!mediaUrl) continue

        const cleanName = file.name.replace(/\.[^/.]+$/, '')
        const newItem: ProjectMediaItem = {
          id: `media-upload-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
          projectId,
          kind: isVid ? 'video' : 'image',
          url: mediaUrl,
          name: cleanName,
          prompt: `Imported file ${cleanName}`,
          modelId: 'upload',
          modelName: 'User Upload',
          folder: targetFolder,
          createdAt: Date.now() + i,
        }

        onImportMedia(newItem)
        importedCount++
      }

      onNotice(
        importedCount === 1
          ? `Imported "${validFiles[0].name.replace(/\.[^/.]+$/, '')}" into folder "${targetFolder}"`
          : `Imported ${importedCount} files into folder "${targetFolder}"`
      )
    } finally {
      setIsUploading(false)
      setUploadProgress(null)
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    }
  }

  return (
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
        if (e.dataTransfer.files) {
          handleFilesSelected(e.dataTransfer.files)
        }
      }}
      className={cn(
        'relative flex h-full flex-1 min-h-0 overflow-hidden font-sans',
        isDark ? 'bg-[#0E0E12] text-[#F4F0E9]' : 'bg-[#FAF8F5] text-[#0A0A0A]'
      )}
    >
      {/* Drag and Drop Fullscreen Overlay */}
      {isDragging && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black/80 backdrop-blur-sm border-2 border-dashed border-amber-500 text-amber-400 gap-2">
          <Upload className="size-10 animate-bounce" />
          <span className="font-mono text-sm font-bold">
            Drop files to import into "{selectedFolder === 'all' ? 'Characters' : selectedFolder}"
          </span>
        </div>
      )}

      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,video/*"
        className="hidden"
        onChange={(e) => handleFilesSelected(e.target.files)}
      />

      {/* ======================================================== */}
      {/* 1. LEFT PANE: EXPLORER DIRECTORY TREE (File Explorer Style) */}
      {/* ======================================================== */}
      <aside
        className={cn(
          'w-48 sm:w-64 md:w-72 shrink-0 border-r flex flex-col overflow-hidden select-none',
          isDark ? 'border-white/10 bg-[#121216]' : 'border-black/10 bg-[#EDE8E0]'
        )}
      >
        {/* Project Explorer Header */}
        <div className={cn('h-13 px-4 border-b flex items-center justify-between shrink-0', isDark ? 'border-white/10' : 'border-black/10')}>
          <div className="flex items-center gap-2 min-w-0">
            <FolderGit2 className="size-4 text-amber-500 shrink-0" />
            <div className="min-w-0">
              <span className="font-display font-extrabold tracking-tight text-xs uppercase block truncate">
                {projectName}
              </span>
              <span className="text-[9px] font-mono opacity-50 block">PROJECT ASSETS</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsCreatingFolder(true)}
            className={cn(
              'p-1.5 rounded-lg border text-xs font-mono font-semibold flex items-center gap-1 transition-colors cursor-pointer',
              isDark
                ? 'border-white/10 bg-white/5 hover:bg-white/10 text-stone-300'
                : 'border-black/10 bg-black/5 hover:bg-black/10 text-stone-700'
            )}
            title="Create new folder"
          >
            <FolderPlus className="size-3.5 text-amber-500" />
          </button>
        </div>

        {/* Inline Folder Creation Input */}
        {isCreatingFolder && (
          <div className={cn('p-2 border-b flex items-center gap-1.5 animate-in fade-in duration-100 shrink-0', isDark ? 'border-amber-500/30 bg-amber-500/10' : 'border-amber-500/40 bg-amber-500/15')}>
            <Folder className="size-3.5 text-amber-500 shrink-0" />
            <input
              type="text"
              autoFocus
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCreateFolderSubmit()
                else if (e.key === 'Escape') {
                  setIsCreatingFolder(false)
                  setNewFolderName('')
                }
              }}
              placeholder="Folder name..."
              className={cn('flex-1 text-xs bg-transparent border-0 outline-none font-sans', isDark ? 'text-white' : 'text-stone-900')}
            />
            <button
              type="button"
              onClick={handleCreateFolderSubmit}
              className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500 text-black hover:bg-amber-400 cursor-pointer"
            >
              Add
            </button>
            <button
              type="button"
              onClick={() => {
                setIsCreatingFolder(false)
                setNewFolderName('')
              }}
              className="p-1 text-stone-400 hover:text-white cursor-pointer"
            >
              <X className="size-3" />
            </button>
          </div>
        )}

        {/* Folder Tree Navigation */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1 font-mono text-xs">
          {/* 1. All Assets Root */}
          <button
            type="button"
            onClick={() => setSelectedFolder('all')}
            className={cn(
              'w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-left transition-all cursor-pointer group',
              selectedFolder === 'all'
                ? 'bg-amber-500 text-black font-bold shadow-xs'
                : isDark
                  ? 'hover:bg-white/5 text-stone-300'
                  : 'hover:bg-black/5 text-stone-800'
            )}
          >
            <div className="flex items-center gap-2 min-w-0">
              <FolderGit2 className={cn('size-3.5 shrink-0', selectedFolder === 'all' ? 'text-black' : 'text-amber-500')} />
              <span className="truncate">All Assets</span>
            </div>
            <span
              className={cn(
                'rounded-full px-1.5 py-0.2 text-[10px] font-bold',
                selectedFolder === 'all' ? 'bg-black/20 text-black' : 'opacity-60'
              )}
            >
              {projectScopedItems.length + projectScopedReferences.length}
            </span>
          </button>

          {/* Section Divider */}
          <div className="pt-2 px-2 pb-1 text-[9px] font-bold uppercase tracking-wider opacity-40">
            Folders
          </div>

          {/* Folders List */}
          {folders.map((f) => {
            const count = folderCounts.counts[f] || 0
            const isSelected = selectedFolder === f

            return (
              <div
                key={f}
                className={cn(
                  'flex items-center justify-between px-2.5 py-1.5 rounded-xl transition-all cursor-pointer group',
                  isSelected
                    ? 'bg-amber-500 text-black font-bold shadow-xs'
                    : isDark
                      ? 'hover:bg-white/5 text-stone-300'
                      : 'hover:bg-black/5 text-stone-800'
                )}
                onClick={() => setSelectedFolder(f)}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {isSelected ? (
                    <FolderOpen className={cn('size-3.5 shrink-0', isSelected ? 'text-black' : 'text-amber-400')} />
                  ) : (
                    <Folder className={cn('size-3.5 shrink-0', isSelected ? 'text-black' : 'text-amber-500/80')} />
                  )}
                  <span className="truncate text-xs">{f}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.2 text-[10px] font-bold',
                      isSelected ? 'bg-black/20 text-black' : 'opacity-60'
                    )}
                  >
                    {count}
                  </span>
                  {count === 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        if (confirm(`Delete empty folder "${f}"?`)) {
                          onDeleteFolder(f)
                          if (selectedFolder === f) setSelectedFolder('all')
                          onNotice(`Deleted folder "${f}"`)
                        }
                      }}
                      className={cn(
                        'opacity-0 group-hover:opacity-100 hover:text-red-500 p-0.5 transition-opacity cursor-pointer',
                        isSelected ? 'text-black/60' : 'text-stone-400'
                      )}
                      title={`Delete empty folder "${f}"`}
                    >
                      <Trash2 className="size-3" />
                    </button>
                  )}
                </div>
              </div>
            )
          })}

          {/* Section Divider */}
          <div className="pt-2 px-2 pb-1 text-[9px] font-bold uppercase tracking-wider opacity-40">
            References & Other
          </div>

          {/* Convex Reference Library Category */}
          <button
            type="button"
            onClick={() => setSelectedFolder('references')}
            className={cn(
              'w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-left transition-all cursor-pointer group',
              selectedFolder === 'references'
                ? 'bg-amber-500 text-black font-bold shadow-xs'
                : isDark
                  ? 'hover:bg-white/5 text-stone-300'
                  : 'hover:bg-black/5 text-stone-800'
            )}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Tag className={cn('size-3.5 shrink-0', selectedFolder === 'references' ? 'text-black' : 'text-[#D97706]')} />
              <span className="truncate">Script References (@tags)</span>
            </div>
            <span
              className={cn(
                'rounded-full px-1.5 py-0.2 text-[10px] font-bold',
                selectedFolder === 'references' ? 'bg-black/20 text-black' : 'opacity-60'
              )}
            >
              {projectScopedReferences.length}
            </span>
          </button>

          {/* Unassigned Files Category */}
          {folderCounts.unassigned > 0 && (
            <button
              type="button"
              onClick={() => setSelectedFolder('unassigned')}
              className={cn(
                'w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-left transition-all cursor-pointer group opacity-80',
                selectedFolder === 'unassigned'
                  ? 'bg-amber-500 text-black font-bold shadow-xs'
                  : isDark
                    ? 'hover:bg-white/5 text-stone-300'
                    : 'hover:bg-black/5 text-stone-800'
              )}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Folder className="size-3.5 shrink-0 opacity-60" />
                <span className="truncate">Unassigned Media</span>
              </div>
              <span className="opacity-60 text-[10px] font-bold">{folderCounts.unassigned}</span>
            </button>
          )}
        </div>

        {/* Quick Footer Action */}
        <div className={cn('p-3 border-t shrink-0 flex items-center justify-between gap-2', isDark ? 'border-white/10' : 'border-black/10')}>
          <button
            type="button"
            onClick={onSwitchToStudio}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-amber-500 text-black font-bold text-xs hover:bg-amber-400 transition-colors shadow-xs cursor-pointer"
          >
            <Sparkles className="size-3.5" />
            <span>Open Studio</span>
          </button>
        </div>
      </aside>

      {/* ======================================================== */}
      {/* 2. RIGHT PANE: FOLDER CONTENTS & ASSET CANVAS */}
      {/* ======================================================== */}
      <section className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Control Bar: Breadcrumb, Filters & Actions */}
        <div className={cn('h-13 px-4 sm:px-6 border-b flex items-center justify-between gap-4 shrink-0', isDark ? 'border-white/10 bg-[#121216]/50' : 'border-black/10 bg-[#F4F0E9]/80')}>
          {/* Breadcrumb */}
          <div className="flex items-center gap-1.5 text-xs font-mono min-w-0 truncate">
            <span className="opacity-50">{projectName}</span>
            <span className="opacity-30">/</span>
            <span className="font-bold text-amber-500 flex items-center gap-1 truncate">
              {selectedFolder === 'all' ? (
                <>
                  <FolderGit2 className="size-3.5" /> All Assets
                </>
              ) : selectedFolder === 'references' ? (
                <>
                  <Tag className="size-3.5" /> Script References
                </>
              ) : selectedFolder === 'unassigned' ? (
                <>
                  <Folder className="size-3.5" /> Unassigned
                </>
              ) : (
                <>
                  <FolderOpen className="size-3.5" /> {selectedFolder}
                </>
              )}
            </span>
            <span className="opacity-40 text-[10px]">({displayedItems.length + displayedReferences.length})</span>
          </div>

          {/* Right Toolbar: Search, Kind filter, Grid/List & Import */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Search Filter input */}
            <div className="relative">
              <Search className="size-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 opacity-40 pointer-events-none" />
              <input
                type="text"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder="Search in folder..."
                className={cn(
                  'w-36 sm:w-48 pl-7 pr-6 py-1.5 text-xs rounded-xl border outline-none font-sans transition-all',
                  isDark
                    ? 'bg-[#18181D] border-white/10 text-white placeholder-stone-500 focus:border-amber-500/50'
                    : 'bg-white border-black/10 text-black placeholder-stone-400 focus:border-amber-500/50'
                )}
              />
              {filterQuery && (
                <button
                  type="button"
                  onClick={() => setFilterQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 opacity-50 hover:opacity-100 cursor-pointer"
                >
                  <X className="size-3" />
                </button>
              )}
            </div>

            {/* Media Kind Filter Pills */}
            <div className={cn('hidden md:flex items-center p-0.5 rounded-lg border text-[11px] font-mono', isDark ? 'border-white/10 bg-[#16161C]' : 'border-black/10 bg-white')}>
              {(['all', 'images', 'videos', 'tagged'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setMediaKindFilter(k)}
                  className={cn(
                    'px-2 py-1 rounded-md capitalize transition-colors cursor-pointer',
                    mediaKindFilter === k
                      ? 'bg-amber-500 text-black font-bold'
                      : isDark
                        ? 'text-stone-400 hover:text-white'
                        : 'text-stone-600 hover:text-black'
                  )}
                >
                  {k === 'tagged' ? '@ Tagged' : k}
                </button>
              ))}
            </div>

            {/* Grid / List View Toggle */}
            <div className={cn('flex items-center p-0.5 rounded-lg border', isDark ? 'border-white/10 bg-[#16161C]' : 'border-black/10 bg-white')}>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={cn('p-1 rounded-md cursor-pointer transition-colors', viewMode === 'grid' ? 'bg-amber-500 text-black' : 'opacity-50 hover:opacity-100')}
                title="Grid view"
              >
                <LayoutGrid className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={cn('p-1 rounded-md cursor-pointer transition-colors', viewMode === 'list' ? 'bg-amber-500 text-black' : 'opacity-50 hover:opacity-100')}
                title="List view"
              >
                <ListIcon className="size-3.5" />
              </button>
            </div>

            {/* Import / Upload Button */}
            <button
              type="button"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-500 font-semibold text-xs transition-colors cursor-pointer shadow-xs',
                isUploading && 'opacity-60 cursor-not-allowed'
              )}
              title="Import media into this folder"
            >
              {isUploading ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  <span className="hidden sm:inline">
                    {uploadProgress ? `Importing ${uploadProgress.current}/${uploadProgress.total}...` : 'Importing...'}
                  </span>
                </>
              ) : (
                <>
                  <Upload className="size-3.5" />
                  <span className="hidden sm:inline">Import</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Main Content Area: Grid or List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {/* Uploading progress notification banner */}
          {isUploading && (
            <div className="mb-4 flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-400 animate-in fade-in">
              <div className="flex items-center gap-2 font-mono font-medium">
                <Loader2 className="size-4 animate-spin text-amber-500" />
                <span>
                  Uploading and indexing asset {uploadProgress?.current ?? 1} of {uploadProgress?.total ?? 1} into project storage...
                </span>
              </div>
            </div>
          )}
          {displayedItems.length === 0 && displayedReferences.length === 0 ? (
            /* Empty State */
            <div className="flex flex-col items-center justify-center py-20 text-center animate-in fade-in duration-200">
              <div className="size-16 rounded-3xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500 mb-4">
                <FolderOpen className="size-8" />
              </div>
              <h3 className="font-display font-extrabold text-base mb-1">
                {selectedFolder === 'all'
                  ? 'No Assets in Project'
                  : `Folder "${selectedFolder}" is Empty`}
              </h3>
              <p className={cn('text-xs max-w-sm mb-5', isDark ? 'text-stone-400' : 'text-stone-600')}>
                Drag and drop files here, import images & videos, or generate scenes in Studio into this folder.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 text-black font-bold text-xs hover:bg-amber-400 transition-colors shadow-sm cursor-pointer disabled:opacity-60"
                >
                  {isUploading ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
                  <span>{isUploading ? 'Importing Media...' : 'Import Media'}</span>
                </button>
                <button
                  type="button"
                  onClick={onSwitchToStudio}
                  className={cn(
                    'flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer',
                    isDark ? 'border-white/10 hover:bg-white/5' : 'border-black/10 hover:bg-black/5'
                  )}
                >
                  <Sparkles className="size-3.5 text-amber-500" />
                  <span>Generate in Studio</span>
                </button>
              </div>
            </div>
          ) : viewMode === 'grid' ? (
            /* GRID VIEW */
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5">
              {/* 1. Regular Project Media Items */}
              {displayedItems.map((item) => {
                const isVid = item.kind === 'video' || isVideoMedia(item.kind, item.url)
                const isRenaming = renamingId === item.id

                return (
                  <div
                    key={item.id}
                    className={cn(
                      'group relative flex flex-col rounded-2xl border overflow-hidden transition-all duration-150 shadow-sm hover:shadow-md',
                      isDark
                        ? 'border-white/10 bg-[#16161C] hover:border-amber-500/40'
                        : 'border-black/10 bg-white hover:border-amber-500/40'
                    )}
                  >
                    {/* Media Thumbnail */}
                    <div
                      onClick={() => onPreviewMedia({ url: item.url, kind: isVid ? 'Video' : 'Image', title: item.name })}
                      className="relative aspect-video w-full bg-black/50 overflow-hidden cursor-pointer shrink-0"
                    >
                      {item.url ? (
                        isVid ? (
                          <video
                            src={item.url}
                            preload="metadata"
                            muted
                            playsInline
                            className="size-full object-cover group-hover:scale-105 transition-transform"
                          />
                        ) : (
                          <img
                            src={item.url}
                            alt={item.name}
                            className="size-full object-cover group-hover:scale-105 transition-transform"
                          />
                        )
                      ) : (
                        <div className="size-full flex items-center justify-center opacity-40">
                          {isVid ? <Film className="size-6" /> : <ImageIcon className="size-6" />}
                        </div>
                      )}

                      {/* Kind Pill (Top-Left) */}
                      <div className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md bg-black/80 backdrop-blur-xs flex items-center gap-1 text-[9px] font-mono text-white font-medium pointer-events-none">
                        {isVid ? (
                          <>
                            <Film className="size-2.5 text-purple-400" />
                            <span>VIDEO</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="size-2.5 text-amber-400" />
                            <span>IMAGE</span>
                          </>
                        )}
                      </div>

                      {/* Hover Expand Overlay */}
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                        <Maximize2 className="size-5 text-white drop-shadow" />
                      </div>
                    </div>

                    {/* Info Card Content */}
                    <div className="p-2.5 flex-1 flex flex-col justify-between gap-1.5">
                      <div>
                        {/* Title or Inline Rename */}
                        {isRenaming ? (
                          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="text"
                              autoFocus
                              value={renameText}
                              onChange={(e) => setRenameText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  onRenameMedia(item.id, renameText)
                                  setRenamingId(null)
                                } else if (e.key === 'Escape') {
                                  setRenamingId(null)
                                }
                              }}
                              className={cn('flex-1 text-xs px-1.5 py-0.5 rounded border outline-none font-sans', isDark ? 'bg-black border-amber-500 text-white' : 'bg-white border-amber-500 text-black')}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                onRenameMedia(item.id, renameText)
                                setRenamingId(null)
                              }}
                              className="p-1 rounded text-emerald-500 hover:bg-emerald-500/20"
                            >
                              <Check className="size-3" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-1">
                            <h4
                              onDoubleClick={() => {
                                setRenamingId(item.id)
                                setRenameText(item.name || '')
                              }}
                              className="font-bold text-xs truncate leading-tight flex-1"
                              title={item.name}
                            >
                              {item.name || 'Untitled'}
                            </h4>
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingId(item.id)
                                setRenameText(item.name || '')
                              }}
                              className="opacity-0 group-hover:opacity-80 hover:opacity-100 p-0.5 text-stone-400 hover:text-white"
                              title="Rename"
                            >
                              <Pencil className="size-2.5" />
                            </button>
                          </div>
                        )}

                        {/* Folder Pill */}
                        {item.folder && (
                          <div className="flex items-center gap-1 text-[10px] opacity-60 font-mono mt-0.5 truncate">
                            <Folder className="size-2.5 text-amber-500 shrink-0" />
                            <span className="truncate">{item.folder}</span>
                          </div>
                        )}
                      </div>

                      {/* Tag Badge and Quick Action Buttons */}
                      <div className="flex items-center justify-between gap-1 pt-1 border-t border-inherit">
                        {item.tag ? (
                          <button
                            type="button"
                            onClick={() => {
                              onInsertTagIntoPrompt(item.tag!)
                              onNotice(`Inserted @${item.tag} into prompt`)
                            }}
                            className="px-1.5 py-0.5 rounded-md text-[9px] font-mono font-bold text-amber-400 bg-amber-500/15 border border-amber-500/30 hover:bg-amber-500/25 transition-colors flex items-center gap-1 cursor-pointer"
                            title={`Click to insert @${item.tag} into Studio prompt`}
                          >
                            <AtSign className="size-2.5" />
                            <span>@{item.tag}</span>
                          </button>
                        ) : (
                          <span className="text-[9px] font-mono opacity-40">No tag</span>
                        )}

                        {/* Card Hover Actions Menu */}
                        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          {/* Move to folder dropdown */}
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => setMoveMenuId(moveMenuId === item.id ? null : item.id)}
                              className="p-1 rounded hover:bg-white/10 text-stone-400 hover:text-white cursor-pointer"
                              title="Move to folder"
                            >
                              <MoveRight className="size-3" />
                            </button>
                            {moveMenuId === item.id && (
                              <div
                                className={cn(
                                  'absolute bottom-full right-0 mb-1 w-40 rounded-xl border p-1 shadow-2xl z-30 font-mono text-[10px] space-y-0.5 backdrop-blur-xl',
                                  isDark ? 'border-white/15 bg-[#18181E] text-white' : 'border-black/15 bg-white text-black'
                                )}
                              >
                                <div className="px-2 py-1 font-bold text-[9px] opacity-50 uppercase">
                                  Move to folder
                                </div>
                                {folders.map((f) => (
                                  <button
                                    key={f}
                                    type="button"
                                    onClick={() => {
                                      onMoveMediaToFolder(item.id, f)
                                      setMoveMenuId(null)
                                      onNotice(`Moved to "${f}"`)
                                    }}
                                    className="w-full text-left px-2 py-1 rounded hover:bg-amber-500/20 hover:text-amber-400 flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <Folder className="size-2.5 text-amber-500" />
                                    <span className="truncate">{f}</span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Delete Item */}
                          <button
                            type="button"
                            onClick={() => {
                              if (confirm(`Delete "${item.name}"?`)) {
                                onDeleteMedia(item.id)
                                onNotice(`Deleted "${item.name}"`)
                              }
                            }}
                            className="p-1 rounded hover:bg-red-500/20 text-stone-400 hover:text-red-400 cursor-pointer"
                            title="Delete media"
                          >
                            <Trash2 className="size-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })}

              {/* 2. Convex Reference Library Items */}
              {displayedReferences.map((ref) => (
                <div
                  key={ref._id}
                  className={cn(
                    'group relative flex flex-col rounded-2xl border overflow-hidden transition-all duration-150 shadow-sm hover:shadow-md',
                    isDark
                      ? 'border-amber-500/30 bg-[#16161C] hover:border-amber-400'
                      : 'border-amber-500/30 bg-white hover:border-amber-500'
                  )}
                >
                  {/* Media Thumbnail */}
                  <div
                    onClick={() => {
                      if (ref.url) onPreviewMedia({ url: ref.url, kind: 'Image', title: `@${ref.tag} Reference` })
                    }}
                    className="relative aspect-video w-full bg-black/50 overflow-hidden cursor-pointer shrink-0"
                  >
                    {ref.url ? (
                      <img
                        src={ref.url}
                        alt={`@${ref.tag}`}
                        className="size-full object-cover group-hover:scale-105 transition-transform"
                      />
                    ) : (
                      <div className="size-full flex flex-col items-center justify-center text-amber-500/70 p-2 text-center">
                        <AtSign className="size-6 mb-1 animate-pulse" />
                        <span className="text-[10px] font-mono">@{ref.tag}</span>
                      </div>
                    )}

                    {/* Tag badge top-left */}
                    <div className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md bg-black/85 backdrop-blur-xs flex items-center gap-1 text-[9px] font-mono font-bold text-amber-400 border border-amber-500/40 pointer-events-none">
                      <AtSign className="size-2.5" />
                      <span>@{ref.tag}</span>
                    </div>

                    {/* Hover expand hint */}
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                      <Maximize2 className="size-5 text-white drop-shadow" />
                    </div>
                  </div>

                  {/* Info Card Content */}
                  <div className="p-2.5 flex-1 flex flex-col justify-between gap-1.5">
                    <div>
                      <h4 className="font-bold text-xs truncate leading-tight" title={ref.label || `@${ref.tag}`}>
                        {ref.label || `@${ref.tag}`}
                      </h4>
                      <div className="flex items-center gap-1 text-[10px] opacity-60 font-mono mt-0.5 truncate">
                        <Tag className="size-2.5 text-[#D97706] shrink-0" />
                        <span>Convex Script Reference</span>
                      </div>
                    </div>

                    {/* Insert Tag Button */}
                    <button
                      type="button"
                      onClick={() => {
                        onInsertTagIntoPrompt(ref.tag)
                        onNotice(`Inserted @${ref.tag} into prompt`)
                      }}
                      className="w-full py-1 px-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 text-amber-400 border border-amber-500/30 font-mono text-[10px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                    >
                      <Plus className="size-3" />
                      <span>Insert @{ref.tag}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            /* LIST VIEW (Table style) */
            <div className={cn('rounded-2xl border overflow-hidden font-mono text-xs', isDark ? 'border-white/10 bg-[#16161C]' : 'border-black/10 bg-white')}>
              <div className={cn('grid grid-cols-12 px-4 py-2.5 border-b font-bold text-[10px] uppercase opacity-50 tracking-wider', isDark ? 'border-white/10 bg-white/5' : 'border-black/10 bg-black/5')}>
                <div className="col-span-5">Name & Preview</div>
                <div className="col-span-2">Folder</div>
                <div className="col-span-2">Tag Reference</div>
                <div className="col-span-1">Kind</div>
                <div className="col-span-2 text-right">Actions</div>
              </div>

              <div className="divide-y divide-inherit">
                {displayedItems.map((item) => {
                  const isVid = item.kind === 'video' || isVideoMedia(item.kind, item.url)
                  return (
                    <div
                      key={item.id}
                      className={cn('grid grid-cols-12 items-center px-4 py-2 transition-colors group', isDark ? 'hover:bg-white/5' : 'hover:bg-black/5')}
                    >
                      <div
                        onClick={() => onPreviewMedia({ url: item.url, kind: isVid ? 'Video' : 'Image', title: item.name })}
                        className="col-span-5 flex items-center gap-2.5 min-w-0 cursor-pointer"
                      >
                        {item.url ? (
                          <img src={item.url} alt="" className="size-8 rounded-lg object-cover shrink-0 border border-inherit" />
                        ) : (
                          <div className="size-8 rounded-lg bg-black/30 flex items-center justify-center shrink-0">
                            {isVid ? <Film className="size-4" /> : <ImageIcon className="size-4" />}
                          </div>
                        )}
                        <span className="font-bold text-xs truncate group-hover:text-amber-500 transition-colors">
                          {item.name || 'Untitled'}
                        </span>
                      </div>
                      <div className="col-span-2 text-xs opacity-70 truncate">
                        {item.folder || 'Unassigned'}
                      </div>
                      <div className="col-span-2">
                        {item.tag ? (
                          <button
                            type="button"
                            onClick={() => {
                              onInsertTagIntoPrompt(item.tag!)
                              onNotice(`Inserted @${item.tag} into prompt`)
                            }}
                            className="px-1.5 py-0.5 rounded text-[10px] font-bold text-amber-400 bg-amber-500/15 border border-amber-500/30 hover:bg-amber-500/25 transition-colors cursor-pointer"
                          >
                            @{item.tag}
                          </button>
                        ) : (
                          <span className="opacity-30">—</span>
                        )}
                      </div>
                      <div className="col-span-1 text-[10px] uppercase opacity-60">
                        {isVid ? 'Video' : 'Image'}
                      </div>
                      <div className="col-span-2 flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onPreviewMedia({ url: item.url, kind: isVid ? 'Video' : 'Image', title: item.name })}
                          className="p-1 rounded hover:bg-white/10 text-stone-400 hover:text-white cursor-pointer"
                          title="Preview"
                        >
                          <Eye className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (confirm(`Delete "${item.name}"?`)) {
                              onDeleteMedia(item.id)
                              onNotice(`Deleted "${item.name}"`)
                            }
                          }}
                          className="p-1 rounded hover:bg-red-500/20 text-stone-400 hover:text-red-400 cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
