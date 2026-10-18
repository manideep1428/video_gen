'use client'

import { useState, useMemo, useRef, useEffect } from 'react'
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
  Layers,
  RotateCcw,
  PanelLeftClose,
  PanelLeftOpen,
  AlertTriangle,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { ProjectMediaItem } from './project-types'
import type { ReferenceItem, StudioTheme } from './reference-library'
import { isVideoMedia, normalizeTag, tagFromFilename } from '@/lib/reference-tags'

export interface AssetImportQueueItem {
  id: string
  file: File
  previewUrl: string
  name: string
  tag: string
  folder: string
  prompt: string
  kind: 'image' | 'video'
}

export interface DeleteTarget {
  type: 'media' | 'reference' | 'folder'
  id: string
  name: string
  tag?: string
  url?: string | null
  folder?: string
  kind?: 'image' | 'video'
}

export interface ProjectAssetsExplorerProps {
  theme: StudioTheme
  projectName: string
  projectId: string
  items: ProjectMediaItem[]
  availableTags: string[]
  folders: string[]
  referenceLibrary?: ReferenceItem[]
  isSidebarOpen?: boolean
  onToggleSidebar?: () => void
  onDeleteMedia: (mediaId: string) => void
  onDeleteReference?: (refId: string) => void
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
  isSidebarOpen,
  onToggleSidebar,
  onDeleteMedia,
  onDeleteReference,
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
  const [editingTagId, setEditingTagId] = useState<string | null>(null)
  const [tagEditText, setTagEditText] = useState('')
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
  // Asset import modal & editable queue state (with suggested tags from filenames)
  const [isImportModalOpen, setIsImportModalOpen] = useState(false)
  const [importQueue, setImportQueue] = useState<AssetImportQueueItem[]>([])
  const [batchFolder, setBatchFolder] = useState<string>('')

  // Custom Delete Confirmation Dialog state
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null)

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && deleteTarget) {
        setDeleteTarget(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [deleteTarget])

  function handleConfirmDelete() {
    if (!deleteTarget) return
    if (deleteTarget.type === 'media') {
      onDeleteMedia(deleteTarget.id)
      onNotice(`Deleted "${deleteTarget.name}"`)
    } else if (deleteTarget.type === 'reference') {
      if (onDeleteReference) onDeleteReference(deleteTarget.id)
      onNotice(`Deleted reference @${deleteTarget.tag}`)
    } else if (deleteTarget.type === 'folder') {
      onDeleteFolder(deleteTarget.id)
      if (selectedFolder === deleteTarget.id) setSelectedFolder('all')
      onNotice(`Deleted folder "${deleteTarget.name}"`)
    }
    setDeleteTarget(null)
  }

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

  function handleFilesSelected(files: FileList | null) {
    if (!files || files.length === 0 || isUploading) return
    const allFiles = Array.from(files)
    const validFiles = allFiles.filter(
      (f) => f.type.startsWith('image/') || f.type.startsWith('video/')
    )

    if (validFiles.length === 0) {
      onNotice('Please select image or video files to import.')
      return
    }

    const defaultFolder =
      selectedFolder !== 'all' && selectedFolder !== 'references' && selectedFolder !== 'unassigned'
        ? selectedFolder
        : folders[0] || 'Characters'

    const queueItems: AssetImportQueueItem[] = validFiles.map((file, idx) => {
      const preview = URL.createObjectURL(file)
      const cleanBaseName = file.name.replace(/\.[^/.]+$/, '')
      const suggestedTag = tagFromFilename(file.name)
      const isVid = file.type.startsWith('video/')
      return {
        id: `import-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        file,
        previewUrl: preview,
        tag: isVid ? '' : suggestedTag,
        name: suggestedTag ? `@${suggestedTag}` : cleanBaseName,
        folder: defaultFolder,
        prompt: suggestedTag ? `@${suggestedTag} asset imported for ${projectName}` : cleanBaseName,
        kind: isVid ? 'video' : 'image',
      }
    })

    setImportQueue(queueItems)
    setBatchFolder(defaultFolder)
    setIsImportModalOpen(true)
  }

  function updateQueueItem(id: string, updates: Partial<AssetImportQueueItem>) {
    setImportQueue((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...updates } : item))
    )
  }

  function removeQueueItem(id: string) {
    setImportQueue((prev) => {
      const item = prev.find((x) => x.id === id)
      if (item?.previewUrl) URL.revokeObjectURL(item.previewUrl)
      const next = prev.filter((x) => x.id !== id)
      if (next.length === 0) {
        setIsImportModalOpen(false)
        if (fileInputRef.current) fileInputRef.current.value = ''
      }
      return next
    })
  }

  function handleApplyBatchFolder(folderName: string) {
    setBatchFolder(folderName)
    setImportQueue((prev) => prev.map((item) => ({ ...item, folder: folderName })))
    onNotice(`Assigned folder "${folderName || 'Root'}" to all ${importQueue.length} assets`)
  }

  function handleResetAllTagsToFilenames() {
    setImportQueue((prev) =>
      prev.map((item) => {
        const suggested = tagFromFilename(item.file.name)
        return {
          ...item,
          tag: suggested,
          name: suggested ? `@${suggested}` : item.file.name.replace(/\.[^/.]+$/, ''),
        }
      })
    )
    onNotice('Reset all tags to default filenames')
  }

  function handleClearAllTags() {
    setImportQueue((prev) =>
      prev.map((item) => ({
        ...item,
        tag: '',
        name: item.file.name.replace(/\.[^/.]+$/, ''),
      }))
    )
    onNotice('Cleared reference tags (gallery import only)')
  }

  function handleCloseImportModal() {
    if (isUploading) return
    for (const item of importQueue) {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
    }
    setImportQueue([])
    setIsImportModalOpen(false)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  async function handleExecuteImport() {
    if (importQueue.length === 0 || isUploading) return
    setIsUploading(true)
    let importedCount = 0

    try {
      for (let i = 0; i < importQueue.length; i++) {
        const item = importQueue[i]
        setUploadProgress({ current: i + 1, total: importQueue.length })
        const isVid = item.kind === 'video'
        let mediaUrl = ''

        const cleanTag = item.tag
          ? (normalizeTag(item.tag) ?? item.tag.trim().replace(/^@+/, '').toUpperCase())
          : undefined

        // 1. Upload to persistent server/Bunny storage via /api/upload
        try {
          const formData = new FormData()
          formData.append('file', item.file)
          formData.append('mode', isVid ? 'video' : 'image')
          formData.append('chatId', projectId || 'default')
          formData.append('projectId', projectId || 'default')
          if (cleanTag && !isVid) {
            formData.append('tag', cleanTag)
          }
          if (item.name?.trim()) {
            formData.append('label', item.name.trim())
          }

          const res = await fetch('/api/upload', {
            method: 'POST',
            body: formData,
          })
          const data = await res.json()
          if (res.ok && data.url) {
            mediaUrl = data.url
          }
        } catch (uploadErr) {
          console.warn(`Upload endpoint error for ${item.file.name}, attempting fallback:`, uploadErr)
        }

        // 2. Fallback to Data URL only if offline or network error
        if (!mediaUrl) {
          try {
            mediaUrl = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader()
              reader.onload = () => resolve(reader.result as string)
              reader.onerror = reject
              reader.readAsDataURL(item.file)
            })
          } catch (readErr) {
            console.error(`Local reader error for ${item.file.name}:`, readErr)
          }
        }

        if (!mediaUrl) continue

        const finalName = item.name.trim() || (cleanTag ? `@${cleanTag}` : item.file.name.replace(/\.[^/.]+$/, ''))
        const newItem: ProjectMediaItem = {
          id: `media-upload-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
          projectId,
          kind: isVid ? 'video' : 'image',
          url: mediaUrl,
          name: finalName,
          tag: cleanTag,
          folder: item.folder || undefined,
          prompt: item.prompt.trim() || (cleanTag ? `@${cleanTag} asset imported for ${projectName}` : finalName),
          modelId: 'upload',
          modelName: 'User Upload',
          createdAt: Date.now() + i,
        }

        onImportMedia(newItem)
        importedCount++
      }

      onNotice(
        importedCount === 1
          ? `Imported "${importQueue[0]?.name || 'asset'}" into project`
          : `Successfully imported ${importedCount} assets into project`
      )
      handleCloseImportModal()
    } catch (err) {
      console.error('Failed to import assets:', err)
      onNotice(`Error importing assets: ${importedCount} of ${importQueue.length} imported`)
    } finally {
      setIsUploading(false)
      setUploadProgress(null)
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
          'shrink-0 border-r flex flex-col overflow-hidden select-none transition-all duration-200',
          isDark ? 'border-white/10 bg-[#121216]' : 'border-black/10 bg-[#EDE8E0]',
          isSidebarOpen !== false ? 'w-56 sm:w-64 md:w-72' : 'w-0 border-r-0 opacity-0 pointer-events-none'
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
          <div className="flex items-center gap-1 shrink-0">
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
            {onToggleSidebar && (
              <button
                type="button"
                onClick={onToggleSidebar}
                className={cn(
                  'p-1.5 rounded-lg border text-xs font-mono transition-colors cursor-pointer',
                  isDark
                    ? 'border-white/10 bg-white/5 hover:bg-white/10 text-stone-300'
                    : 'border-black/10 bg-black/5 hover:bg-black/10 text-stone-700'
                )}
                title="Collapse folders sidebar"
              >
                <PanelLeftClose className="size-3.5" />
              </button>
            )}
          </div>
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
                        setDeleteTarget({
                          type: 'folder',
                          id: f,
                          name: f,
                        })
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
          <div className="flex items-center gap-2 text-xs font-mono min-w-0">
            {isSidebarOpen === false && onToggleSidebar && (
              <button
                type="button"
                onClick={onToggleSidebar}
                className={cn(
                  'p-1.5 rounded-lg border text-xs font-mono transition-colors cursor-pointer shrink-0 mr-1',
                  isDark
                    ? 'border-white/10 bg-white/5 hover:bg-white/10 text-stone-300'
                    : 'border-black/10 bg-black/5 hover:bg-black/10 text-stone-700'
                )}
                title="Show folders sidebar"
              >
                <PanelLeftOpen className="size-3.5 text-amber-500" />
              </button>
            )}
            <span className="opacity-50 truncate max-w-[140px] hidden sm:inline">{projectName}</span>
            <span className="opacity-30 hidden sm:inline shrink-0">/</span>
            <span className="font-bold text-amber-500 flex items-center gap-1.5 shrink-0 whitespace-nowrap">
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
            <span className="opacity-40 text-[10px] font-mono shrink-0">({displayedItems.length + displayedReferences.length})</span>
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
            <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-4 sm:gap-5">
              {/* 1. Regular Project Media Items */}
              {displayedItems.map((item) => {
                const isVid = item.kind === 'video' || isVideoMedia(item.kind, item.url)
                const isRenaming = renamingId === item.id
                const isEditingTag = editingTagId === item.id

                return (
                  <div
                    key={item.id}
                    className={cn(
                      'group relative flex flex-col rounded-2xl border overflow-hidden transition-all duration-200 shadow-sm hover:shadow-xl',
                      isDark
                        ? 'border-white/10 bg-[#15151B] hover:border-amber-500/50 hover:bg-[#181822]'
                        : 'border-black/10 bg-white hover:border-amber-500/50 hover:shadow-md'
                    )}
                  >
                    {/* Media Thumbnail Container */}
                    <div
                      onClick={() => onPreviewMedia({ url: item.url, kind: isVid ? 'Video' : 'Image', title: item.name })}
                      className="relative aspect-[4/3] w-full bg-[#0d0d11] overflow-hidden cursor-pointer shrink-0 group/thumb"
                    >
                      {item.url ? (
                        isVid ? (
                          <video
                            src={item.url}
                            preload="metadata"
                            muted
                            playsInline
                            className="size-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <img
                            src={item.url}
                            alt={item.name}
                            className="size-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        )
                      ) : (
                        <div className="size-full flex items-center justify-center opacity-40">
                          {isVid ? <Film className="size-8" /> : <ImageIcon className="size-8" />}
                        </div>
                      )}

                      {/* Top Badges Bar */}
                      <div className="absolute top-2.5 inset-x-2.5 flex items-center justify-between pointer-events-none z-10">
                        {/* Tag Pill (Top-Left) */}
                        {item.tag ? (
                          <div className="px-2 py-0.5 rounded-full bg-amber-500 text-black font-mono font-bold text-[10px] flex items-center gap-1 shadow-md">
                            <AtSign className="size-2.5" />
                            <span>{item.tag}</span>
                          </div>
                        ) : (
                          <div />
                        )}

                        {/* Kind Pill (Top-Right) */}
                        <div className="px-2 py-0.5 rounded-full bg-black/75 backdrop-blur-md border border-white/15 flex items-center gap-1 text-[10px] font-mono text-stone-200 font-medium shadow-sm">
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
                      </div>

                      {/* Hover Overlay with Quick Preview & Use */}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent opacity-0 group-hover:opacity-100 flex flex-col justify-end p-3 transition-opacity duration-200">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              onPreviewMedia({ url: item.url, kind: isVid ? 'Video' : 'Image', title: item.name })
                            }}
                            className="px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-white backdrop-blur-md text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Eye className="size-3" />
                            <span>Preview</span>
                          </button>
                          {item.tag && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                onInsertTagIntoPrompt(item.tag!)
                                onNotice(`Inserted @${item.tag} into prompt`)
                              }}
                              className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-mono font-bold text-[10px] flex items-center gap-1 transition-colors cursor-pointer shadow-sm"
                            >
                              <span>Use @{item.tag}</span>
                              <ArrowRight className="size-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Info Card Content */}
                    <div className="p-3 flex-1 flex flex-col justify-between gap-2">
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
                              className={cn('flex-1 text-xs px-2 py-1 rounded-lg border outline-none font-sans', isDark ? 'bg-black border-amber-500 text-white' : 'bg-white border-amber-500 text-black')}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                onRenameMedia(item.id, renameText)
                                setRenamingId(null)
                              }}
                              className="p-1 rounded text-emerald-500 hover:bg-emerald-500/20"
                            >
                              <Check className="size-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-1.5">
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
                              <Pencil className="size-3" />
                            </button>
                          </div>
                        )}

                        {/* Folder Info */}
                        {item.folder ? (
                          <div className="flex items-center gap-1 text-[11px] opacity-60 font-mono mt-1 truncate">
                            <Folder className="size-3 text-amber-500 shrink-0" />
                            <span className="truncate">{item.folder}</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1 text-[11px] opacity-40 font-mono mt-1 truncate">
                            <Folder className="size-3 opacity-40 shrink-0" />
                            <span>Root</span>
                          </div>
                        )}
                      </div>

                      {/* Tag Editor / Tag Badge & Actions */}
                      <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-inherit">
                        {isEditingTag ? (
                          <div className="flex items-center gap-1 flex-1 min-w-0" onClick={(e) => e.stopPropagation()}>
                            <span className="text-[10px] font-mono font-bold text-amber-500">@</span>
                            <input
                              type="text"
                              autoFocus
                              value={tagEditText}
                              onChange={(e) => {
                                const clean = e.target.value
                                  .replace(/^@+/, '')
                                  .replace(/[^A-Za-z0-9_]/g, '_')
                                  .toUpperCase()
                                setTagEditText(clean)
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  onRenameMedia(item.id, item.name || 'Untitled', tagEditText || undefined, item.folder)
                                  setEditingTagId(null)
                                  onNotice(tagEditText ? `Tagged @${tagEditText}` : 'Removed tag')
                                } else if (e.key === 'Escape') {
                                  setEditingTagId(null)
                                }
                              }}
                              placeholder="TAG"
                              className={cn(
                                'w-full text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border outline-none',
                                isDark ? 'bg-black border-amber-500 text-white' : 'bg-white border-amber-500 text-black'
                              )}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                onRenameMedia(item.id, item.name || 'Untitled', tagEditText || undefined, item.folder)
                                setEditingTagId(null)
                                onNotice(tagEditText ? `Tagged @${tagEditText}` : 'Removed tag')
                              }}
                              className="p-1 rounded text-emerald-500 hover:bg-emerald-500/20"
                            >
                              <Check className="size-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingTagId(null)}
                              className="p-1 rounded text-stone-400 hover:text-white"
                            >
                              <X className="size-3" />
                            </button>
                          </div>
                        ) : item.tag ? (
                          <div className="flex items-center gap-1 min-w-0">
                            <button
                              type="button"
                              onClick={() => {
                                onInsertTagIntoPrompt(item.tag!)
                                onNotice(`Inserted @${item.tag} into prompt`)
                              }}
                              className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold text-amber-400 bg-amber-500/15 border border-amber-500/30 hover:bg-amber-500/25 transition-colors flex items-center gap-1 cursor-pointer truncate"
                              title={`Click to insert @${item.tag} into Studio prompt`}
                            >
                              <AtSign className="size-2.5 shrink-0" />
                              <span className="truncate">@{item.tag}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTagId(item.id)
                                setTagEditText(item.tag || '')
                              }}
                              className="opacity-0 group-hover:opacity-80 hover:opacity-100 p-0.5 text-stone-400 hover:text-white"
                              title="Edit tag"
                            >
                              <Pencil className="size-2.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTagId(item.id)
                              setTagEditText('')
                            }}
                            className="px-2 py-0.5 rounded-md text-[10px] font-mono text-stone-400 hover:text-amber-400 border border-dashed border-stone-700 hover:border-amber-500/50 flex items-center gap-1 transition-colors cursor-pointer"
                            title="Add reference @TAG to this media"
                          >
                            <Plus className="size-2.5" />
                            <span>Add @tag</span>
                          </button>
                        )}

                        {/* Card Actions Menu */}
                        <div className="flex items-center gap-0.5 shrink-0">
                          {/* Move to folder dropdown */}
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => setMoveMenuId(moveMenuId === item.id ? null : item.id)}
                              className="p-1 rounded hover:bg-white/10 text-stone-400 hover:text-white cursor-pointer"
                              title="Move to folder"
                            >
                              <MoveRight className="size-3.5" />
                            </button>
                            {moveMenuId === item.id && (
                              <div
                                className={cn(
                                  'absolute bottom-full right-0 mb-1 w-44 rounded-xl border p-1 shadow-2xl z-30 font-mono text-[10px] space-y-0.5 backdrop-blur-xl',
                                  isDark ? 'border-white/15 bg-[#18181E] text-white' : 'border-black/15 bg-white text-black'
                                )}
                              >
                                <div className="px-2 py-1 font-bold text-[9px] opacity-50 uppercase">
                                  Move to folder
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onMoveMediaToFolder(item.id, undefined)
                                    setMoveMenuId(null)
                                    onNotice('Moved to Root')
                                  }}
                                  className="w-full text-left px-2 py-1 rounded hover:bg-amber-500/20 hover:text-amber-400 flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Folder className="size-2.5 opacity-50" />
                                  <span>📁 (Root / Unassigned)</span>
                                </button>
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
                              setDeleteTarget({
                                type: 'media',
                                id: item.id,
                                name: item.name || 'Untitled',
                                tag: item.tag,
                                url: item.url,
                                kind: isVid ? 'video' : 'image',
                                folder: item.folder,
                              })
                            }}
                            className="p-1 rounded hover:bg-red-500/20 text-stone-400 hover:text-red-400 cursor-pointer"
                            title="Delete media"
                          >
                            <Trash2 className="size-3.5" />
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
                    'group relative flex flex-col rounded-2xl border overflow-hidden transition-all duration-200 shadow-sm hover:shadow-xl',
                    isDark
                      ? 'border-amber-500/30 bg-[#16161E] hover:border-amber-400 hover:bg-[#1A1A24]'
                      : 'border-amber-500/30 bg-white hover:border-amber-500 hover:shadow-md'
                  )}
                >
                  {/* Media Thumbnail Container */}
                  <div
                    onClick={() => {
                      if (ref.url) onPreviewMedia({ url: ref.url, kind: 'Image', title: `@${ref.tag} Reference` })
                    }}
                    className="relative aspect-[4/3] w-full bg-[#0d0d11] overflow-hidden cursor-pointer shrink-0"
                  >
                    {ref.url ? (
                      <img
                        src={ref.url}
                        alt={`@${ref.tag}`}
                        className="size-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="size-full flex flex-col items-center justify-center text-amber-500/70 p-2 text-center">
                        <AtSign className="size-8 mb-1" />
                        <span className="text-xs font-mono font-bold">@{ref.tag}</span>
                      </div>
                    )}

                    {/* Top Badges */}
                    <div className="absolute top-2.5 inset-x-2.5 flex items-center justify-between pointer-events-none z-10">
                      <div className="px-2 py-0.5 rounded-full bg-amber-500 text-black font-mono font-bold text-[10px] flex items-center gap-1 shadow-md">
                        <AtSign className="size-2.5" />
                        <span>{ref.tag}</span>
                      </div>
                      <div className="px-2 py-0.5 rounded-full bg-black/70 backdrop-blur-md border border-amber-500/30 text-amber-400 font-mono text-[9px] font-bold shadow-sm">
                        SCRIPT REF
                      </div>
                    </div>

                    {/* Hover Overlay */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent opacity-0 group-hover:opacity-100 flex flex-col justify-end p-3 transition-opacity duration-200">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            if (ref.url) onPreviewMedia({ url: ref.url, kind: 'Image', title: `@${ref.tag} Reference` })
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-white backdrop-blur-md text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Eye className="size-3" />
                          <span>Preview</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            onInsertTagIntoPrompt(ref.tag)
                            onNotice(`Inserted @${ref.tag} into prompt`)
                          }}
                          className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-mono font-bold text-[10px] flex items-center gap-1 transition-colors cursor-pointer shadow-sm"
                        >
                          <span>Insert @{ref.tag}</span>
                          <ArrowRight className="size-3" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Info Card Content */}
                  <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                    <div>
                      <h4 className="font-bold text-xs truncate leading-tight" title={ref.label || `@${ref.tag}`}>
                        {ref.label || `@${ref.tag}`}
                      </h4>
                      <div className="flex items-center gap-1 text-[11px] opacity-60 font-mono mt-1 truncate">
                        <Tag className="size-3 text-[#D97706] shrink-0" />
                        <span>Convex Reference</span>
                      </div>
                    </div>

                    {/* Quick Insert & Delete */}
                    <div className="flex items-center gap-1.5 pt-2 border-t border-inherit">
                      <button
                        type="button"
                        onClick={() => {
                          onInsertTagIntoPrompt(ref.tag)
                          onNotice(`Inserted @${ref.tag} into prompt`)
                        }}
                        className="flex-1 py-1 px-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 text-amber-400 border border-amber-500/30 font-mono text-[10px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                      >
                        <Plus className="size-3" />
                        <span>Insert @{ref.tag}</span>
                      </button>
                      {onDeleteReference && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteTarget({
                              type: 'reference',
                              id: ref._id,
                              name: ref.label || `@${ref.tag}`,
                              tag: ref.tag,
                              url: ref.url,
                              kind: 'image',
                            })
                          }}
                          className="p-1.5 rounded-lg border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-colors cursor-pointer shrink-0"
                          title={`Delete @${ref.tag}`}
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </div>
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
                            setDeleteTarget({
                              type: 'media',
                              id: item.id,
                              name: item.name || 'Untitled',
                              tag: item.tag,
                              url: item.url,
                              kind: isVid ? 'video' : 'image',
                              folder: item.folder,
                            })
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

                {/* Convex Reference Library Items in List View */}
                {displayedReferences.map((ref) => (
                  <div
                    key={ref._id}
                    className="grid grid-cols-12 px-4 py-3 items-center hover:bg-white/5 transition-colors group"
                  >
                    <div
                      onClick={() => {
                        if (ref.url) onPreviewMedia({ url: ref.url, kind: 'Image', title: `@${ref.tag} Reference` })
                      }}
                      className="col-span-5 flex items-center gap-2.5 min-w-0 cursor-pointer"
                    >
                      {ref.url ? (
                        <img src={ref.url} alt="" className="size-8 rounded-lg object-cover shrink-0 border border-inherit" />
                      ) : (
                        <div className="size-8 rounded-lg bg-black/30 flex items-center justify-center shrink-0">
                          <ImageIcon className="size-4" />
                        </div>
                      )}
                      <span className="font-bold text-xs truncate group-hover:text-amber-500 transition-colors">
                        {ref.label || `@${ref.tag}`}
                      </span>
                    </div>
                    <div className="col-span-2 text-xs opacity-70 truncate">
                      Script References
                    </div>
                    <div className="col-span-2">
                      <button
                        type="button"
                        onClick={() => {
                          onInsertTagIntoPrompt(ref.tag)
                          onNotice(`Inserted @${ref.tag} into prompt`)
                        }}
                        className="px-1.5 py-0.5 rounded text-[10px] font-bold text-amber-400 bg-amber-500/15 border border-amber-500/30 hover:bg-amber-500/25 transition-colors cursor-pointer"
                      >
                        @{ref.tag}
                      </button>
                    </div>
                    <div className="col-span-1 text-[10px] uppercase opacity-60">
                      Reference
                    </div>
                    <div className="col-span-2 flex items-center justify-end gap-1">
                      {ref.url && (
                        <button
                          type="button"
                          onClick={() => onPreviewMedia({ url: ref.url!, kind: 'Image', title: `@${ref.tag}` })}
                          className="p-1 rounded hover:bg-white/10 text-stone-400 hover:text-white cursor-pointer"
                          title="Preview"
                        >
                          <Eye className="size-3.5" />
                        </button>
                      )}
                      {onDeleteReference && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteTarget({
                              type: 'reference',
                              id: ref._id,
                              name: ref.label || `@${ref.tag}`,
                              tag: ref.tag,
                              url: ref.url,
                              kind: 'image',
                            })
                          }}
                          className="p-1 rounded hover:bg-red-500/20 text-stone-400 hover:text-red-400 cursor-pointer"
                          title="Delete reference"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
      {/* ======================================================== */}
      {/* 3. IMPORT ASSETS & ASSIGN TAGS MODAL                      */}
      {/* ======================================================== */}
      {isImportModalOpen && importQueue.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md animate-in fade-in duration-150">
          <div
            className={cn(
              'relative w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden font-sans',
              isDark ? 'bg-[#121217] border-white/10 text-[#F4F0E9]' : 'bg-[#FAF8F5] border-black/10 text-[#0A0A0A]'
            )}
          >
            {/* Modal Header */}
            <div
              className={cn(
                'px-5 py-4 border-b flex items-center justify-between shrink-0',
                isDark ? 'border-white/10 bg-[#16161D]' : 'border-black/10 bg-stone-100'
              )}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="size-8 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500 shrink-0">
                  <Tag className="size-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-display font-extrabold text-sm sm:text-base tracking-tight truncate">
                      Import Assets & Assign Reference Tags
                    </h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/20 text-amber-500 border border-amber-500/30 shrink-0">
                      {importQueue.length} {importQueue.length === 1 ? 'file' : 'files'}
                    </span>
                  </div>
                  <p className="text-[11px] opacity-60 truncate">
                    By default, tags take the filename. Change tags below to reference them in prompts with @TAG.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isUploading}
                onClick={handleCloseImportModal}
                className={cn(
                  'p-1.5 rounded-lg border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
                  isDark ? 'border-white/10 text-stone-400 hover:text-white hover:bg-white/5' : 'border-black/10 text-stone-600 hover:text-black hover:bg-black/5'
                )}
                title="Close"
              >
                <X className="size-4" />
              </button>
            </div>

            {/* Batch Toolbar */}
            <div
              className={cn(
                'px-5 py-2.5 border-b flex flex-wrap items-center justify-between gap-3 text-xs shrink-0',
                isDark ? 'border-white/10 bg-[#0E0E12]' : 'border-black/10 bg-stone-50'
              )}
            >
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] font-bold text-amber-500 flex items-center gap-1">
                  <Folder className="size-3.5" />
                  Target Folder:
                </span>
                <select
                  value={batchFolder}
                  onChange={(e) => handleApplyBatchFolder(e.target.value)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg border text-xs font-mono outline-none cursor-pointer focus:border-amber-500',
                    isDark ? 'border-white/15 bg-black/60 text-white' : 'border-black/15 bg-white text-stone-900'
                  )}
                >
                  <option value="">📁 (No Folder / Root)</option>
                  {folders.map((f) => (
                    <option key={f} value={f}>📁 {f}</option>
                  ))}
                </select>
                {importQueue.length > 1 && (
                  <span className="text-[10px] opacity-60 hidden sm:inline">(applied to all)</span>
                )}
              </div>

              {importQueue.length > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleResetAllTagsToFilenames}
                    className={cn(
                      'px-2.5 py-1 rounded-md border text-[10px] font-mono font-medium flex items-center gap-1 transition-colors cursor-pointer',
                      isDark ? 'border-white/10 hover:bg-white/5 text-stone-300' : 'border-black/10 hover:bg-black/5 text-stone-700'
                    )}
                    title="Reset all tags from filenames"
                  >
                    <RotateCcw className="size-2.5 text-amber-500" />
                    <span>Reset Tags</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClearAllTags}
                    className={cn(
                      'px-2.5 py-1 rounded-md border text-[10px] font-mono font-medium transition-colors cursor-pointer opacity-70 hover:opacity-100',
                      isDark ? 'border-white/10 hover:bg-white/5 text-stone-300' : 'border-black/10 hover:bg-black/5 text-stone-700'
                    )}
                    title="Remove all tags for gallery-only upload"
                  >
                    Clear All Tags
                  </button>
                </div>
              )}
            </div>

            {/* Queue Items List */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
              {importQueue.map((item) => {
                const isVid = item.kind === 'video'
                return (
                  <div
                    key={item.id}
                    className={cn(
                      'p-3.5 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center gap-3.5 transition-all',
                      isDark ? 'border-white/10 bg-[#16161D]' : 'border-black/10 bg-white shadow-xs'
                    )}
                  >
                    {/* Thumbnail Preview */}
                    <div className="relative size-16 sm:size-18 rounded-lg overflow-hidden border border-white/10 bg-black/60 shrink-0 flex items-center justify-center">
                      {isVid ? (
                        <video src={item.previewUrl} className="size-full object-cover" />
                      ) : (
                        <img src={item.previewUrl} alt="" className="size-full object-cover" />
                      )}
                      <span className="absolute bottom-1 right-1 px-1 py-0.2 rounded bg-black/80 font-mono text-[8px] font-bold text-stone-300">
                        {isVid ? 'VID' : 'IMG'}
                      </span>
                    </div>

                    {/* Fields Column */}
                    <div className="flex-1 min-w-0 space-y-2 w-full">
                      {/* Filename & Size header */}
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold truncate max-w-[280px]" title={item.file.name}>
                          {item.file.name}
                        </span>
                        <span className="text-[10px] font-mono opacity-50 shrink-0">
                          {(item.file.size / (1024 * 1024)).toFixed(2)} MB
                        </span>
                      </div>

                      {/* Tag Input & Folder */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {/* Changeable Tag Input */}
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold uppercase tracking-wider text-amber-500 flex items-center justify-between">
                            <span>Reference Tag (@TAG)</span>
                            {item.tag && (
                              <button
                                type="button"
                                onClick={() => updateQueueItem(item.id, { tag: '', name: item.file.name.replace(/\.[^/.]+$/, '') })}
                                className="text-[9px] text-stone-400 hover:text-white cursor-pointer lowercase"
                              >
                                clear tag
                              </button>
                            )}
                          </label>
                          <div className="relative flex items-center">
                            <span className="absolute left-2.5 font-mono font-bold text-amber-500 text-xs">@</span>
                            <input
                              type="text"
                              value={item.tag}
                              onChange={(e) => {
                                const clean = e.target.value
                                  .replace(/^@+/, '')
                                  .replace(/[^A-Za-z0-9_]/g, '_')
                                  .toUpperCase()
                                updateQueueItem(item.id, {
                                  tag: clean,
                                  name: (!item.name || item.name.startsWith('@'))
                                    ? (clean ? `@${clean}` : item.file.name.replace(/\.[^/.]+$/, ''))
                                    : item.name,
                                })
                              }}
                              placeholder="TAG_NAME (e.g. XERATH_V1)"
                              className={cn(
                                'w-full pl-7 pr-2.5 py-1.5 text-xs font-mono font-bold uppercase rounded-lg border outline-none focus:border-amber-500',
                                isDark ? 'border-white/15 bg-black/50 text-white placeholder:text-stone-600' : 'border-black/15 bg-stone-50 text-stone-900 placeholder:text-stone-400'
                              )}
                            />
                          </div>
                        </div>

                        {/* Folder Selector */}
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold uppercase tracking-wider opacity-60">
                            Folder
                          </label>
                          <select
                            value={item.folder}
                            onChange={(e) => updateQueueItem(item.id, { folder: e.target.value })}
                            className={cn(
                              'w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border outline-none cursor-pointer focus:border-amber-500',
                              isDark ? 'border-white/15 bg-black/50 text-white' : 'border-black/15 bg-stone-50 text-stone-900'
                            )}
                          >
                            <option value="">📁 (No Folder / Root)</option>
                            {folders.map((f) => (
                              <option key={f} value={f}>📁 {f}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Quick Tags Suggestions (if available) */}
                      {availableTags && availableTags.length > 0 && (
                        <div className="flex items-center gap-1.5 overflow-x-auto pt-0.5">
                          <span className="text-[9px] font-mono opacity-50 shrink-0">Tags:</span>
                          {availableTags.slice(0, 6).map((tg) => (
                            <button
                              key={tg}
                              type="button"
                              onClick={() => updateQueueItem(item.id, { tag: tg, name: `@${tg}` })}
                              className={cn(
                                'px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border transition-colors cursor-pointer shrink-0',
                                item.tag === tg
                                  ? 'bg-amber-500 text-black border-amber-500'
                                  : isDark
                                    ? 'border-white/10 bg-white/5 text-stone-300 hover:text-white'
                                    : 'border-black/10 bg-black/5 text-stone-700 hover:text-black'
                              )}
                            >
                              @{tg}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Remove Action Button */}
                    <button
                      type="button"
                      disabled={isUploading}
                      onClick={() => removeQueueItem(item.id)}
                      className="p-1.5 text-stone-400 hover:text-red-400 rounded-lg hover:bg-red-500/10 transition-colors cursor-pointer shrink-0 self-start sm:self-center"
                      title="Remove from import"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                )
              })}
            </div>

            {/* Modal Footer */}
            <div
              className={cn(
                'px-5 py-3 border-t flex items-center justify-between gap-3 shrink-0',
                isDark ? 'border-white/10 bg-[#16161D]' : 'border-black/10 bg-stone-100'
              )}
            >
              <div className="text-xs font-mono opacity-70">
                {isUploading && uploadProgress ? (
                  <div className="flex items-center gap-2 text-amber-500 font-bold">
                    <Loader2 className="size-3.5 animate-spin" />
                    <span>Uploading {uploadProgress.current} of {uploadProgress.total}...</span>
                  </div>
                ) : (
                  <span>
                    {importQueue.filter((x) => Boolean(x.tag)).length} of {importQueue.length} will be tagged
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={handleCloseImportModal}
                  className={cn(
                    'px-3.5 py-1.5 text-xs font-mono font-bold rounded-xl border transition-colors cursor-pointer disabled:opacity-40',
                    isDark ? 'border-white/10 text-stone-300 hover:bg-white/5' : 'border-black/10 text-stone-700 hover:bg-black/5'
                  )}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isUploading || importQueue.length === 0}
                  onClick={handleExecuteImport}
                  className="flex items-center gap-2 px-4 py-1.5 text-xs font-mono font-bold rounded-xl bg-amber-500 text-black hover:bg-amber-400 transition-all shadow-md cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isUploading ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      <span>Importing...</span>
                    </>
                  ) : (
                    <>
                      <Check className="size-3.5" />
                      <span>
                        {importQueue.length === 1
                          ? 'Import Asset'
                          : `Import All (${importQueue.length}) Assets`}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Custom Delete Confirmation Modal Dialog */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'w-full max-w-md rounded-2xl border p-5 sm:p-6 shadow-2xl animate-in zoom-in-95 duration-150 flex flex-col gap-4 font-sans',
              isDark ? 'border-white/10 bg-[#16161D] text-white' : 'border-black/10 bg-white text-stone-900'
            )}
          >
            {/* Header with Danger Icon */}
            <div className="flex items-start gap-3.5">
              <div className="size-11 rounded-xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-500 shrink-0">
                <Trash2 className="size-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-bold text-base tracking-tight leading-snug">
                  {deleteTarget.type === 'folder'
                    ? 'Delete Folder'
                    : deleteTarget.type === 'reference'
                      ? 'Delete Script Reference'
                      : 'Delete Asset'}
                </h3>
                <p className="text-xs text-stone-400 mt-1 leading-relaxed">
                  {deleteTarget.type === 'folder'
                    ? `Are you sure you want to delete the empty folder "${deleteTarget.name}"?`
                    : deleteTarget.type === 'reference'
                      ? `Are you sure you want to delete @${deleteTarget.tag}? This reference will no longer be auto-attached when @${deleteTarget.tag} is mentioned in prompts.`
                      : `Are you sure you want to permanently delete this asset? It will be removed from your project media library and Bunny CDN.`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="p-1 text-stone-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            {/* Target Item Preview Box */}
            {(deleteTarget.url || deleteTarget.type === 'folder') && (
              <div
                className={cn(
                  'flex items-center gap-3 p-3 rounded-xl border',
                  isDark ? 'border-white/10 bg-black/40' : 'border-black/10 bg-stone-50'
                )}
              >
                {deleteTarget.type === 'folder' ? (
                  <div className="size-12 rounded-lg bg-amber-500/15 flex items-center justify-center text-amber-500 shrink-0">
                    <Folder className="size-6" />
                  </div>
                ) : deleteTarget.url ? (
                  <div className="size-12 rounded-lg overflow-hidden bg-black shrink-0 border border-inherit">
                    {deleteTarget.kind === 'video' ? (
                      <video src={deleteTarget.url} className="size-full object-cover" muted />
                    ) : (
                      <img src={deleteTarget.url} alt="" className="size-full object-cover" />
                    )}
                  </div>
                ) : null}

                <div className="flex-1 min-w-0">
                  <div className="font-bold text-xs truncate">{deleteTarget.name}</div>
                  <div className="flex items-center gap-2 mt-1">
                    {deleteTarget.tag && (
                      <span className="font-mono text-[10px] font-bold text-amber-400 bg-amber-500/15 px-1.5 py-0.5 rounded border border-amber-500/30">
                        @{deleteTarget.tag}
                      </span>
                    )}
                    {deleteTarget.folder && (
                      <span className="text-[10px] font-mono text-stone-400">
                        📁 {deleteTarget.folder}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Dialog Action Buttons */}
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-inherit">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className={cn(
                  'px-4 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer',
                  isDark ? 'border-white/10 hover:bg-white/5 text-stone-300' : 'border-black/10 hover:bg-black/5 text-stone-700'
                )}
              >
                Cancel
              </button>
              <button
                type="button"
                autoFocus
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-500 text-white transition-all flex items-center gap-1.5 shadow-md shadow-red-950/40 cursor-pointer"
              >
                <Trash2 className="size-3.5" />
                <span>Delete Permanently</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
