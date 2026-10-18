'use client'

import { useState, useMemo, useRef } from 'react'
import {
  Image as ImageIcon,
  Video,
  Play,
  Pause,
  Download,
  Copy,
  Check,
  Tag,
  Trash2,
  Sparkles,
  Maximize2,
  ArrowRight,
  Filter,
  Search,
  ExternalLink,
  Film,
  Pencil,
  Plus,
  RefreshCw,
  Upload,
  Loader2,
  X,
  Clapperboard,
  Folder,
  FolderPlus,
  ChevronLeft,
  ChevronRight,
  Layers,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { normalizeTag, tagFromFilename } from '@/lib/reference-tags'
import type { ProjectMediaItem } from './project-types'
import type { StudioTheme } from './reference-library'

export interface ImportItemState {
  id: string
  file: File
  previewUrl: string
  tag: string
  name: string
  prompt: string
  folder: string
}

interface ProjectMediaGalleryProps {
  theme: StudioTheme
  kind: 'image' | 'video'
  projectName: string
  projectId?: string
  items: ProjectMediaItem[]
  availableTags?: string[]
  folders?: string[]
  onDeleteMedia: (mediaId: string) => void
  onRenameMedia?: (mediaId: string, newName: string, newTag?: string, newFolder?: string) => void
  onMoveMediaToFolder?: (mediaId: string, folderName?: string) => void
  onCreateFolder?: (folderName: string) => void
  onDeleteFolder?: (folderName: string) => void
  onImportMedia?: (item: ProjectMediaItem) => void
  onUseAsStartFrame?: (url: string, name?: string) => void
  onUseAsReference?: (url: string, name?: string) => void
  onAttachToOtherVideo?: (media: ProjectMediaItem) => void
  onExtendVideo?: (media: ProjectMediaItem) => void
  onEditVideo?: (media: ProjectMediaItem) => void
  onRequestTagDialog?: (mediaUrl: string, prompt?: string) => void
  onSwitchToStudio?: () => void
  onNotice: (message: string) => void
}

export function ProjectMediaGallery({
  theme,
  kind,
  projectName,
  projectId,
  items,
  availableTags,
  folders,
  onDeleteMedia,
  onRenameMedia,
  onMoveMediaToFolder,
  onCreateFolder,
  onDeleteFolder,
  onImportMedia,
  onUseAsStartFrame,
  onUseAsReference,
  onAttachToOtherVideo,
  onExtendVideo,
  onEditVideo,
  onRequestTagDialog,
  onSwitchToStudio,
  onNotice,
}: ProjectMediaGalleryProps) {
  const isDark = theme === 'dark'
  const [searchQuery, setSearchQuery] = useState('')
  const [modelFilter, setModelFilter] = useState<string>('all')
  const [selectedFolder, setSelectedFolder] = useState<string>('all')
  const [isCreatingFolder, setIsCreatingFolder] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [editingFolder, setEditingFolder] = useState<string>('')

  const fileInputRef = useRef<HTMLInputElement>(null)
  const [importDialogOpen, setImportDialogOpen] = useState(false)
  const [importQueue, setImportQueue] = useState<ImportItemState[]>([])

  // Custom Delete Dialog state
  const [deleteItemTarget, setDeleteItemTarget] = useState<ProjectMediaItem | null>(null)
  const [deleteFolderTarget, setDeleteFolderTarget] = useState<string | null>(null)
  const [currentImportIndex, setCurrentImportIndex] = useState(0)
  const [batchCustomFolder, setBatchCustomFolder] = useState('')
  const [isUploading, setIsUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number } | null>(null)
  const [isDraggingOver, setIsDraggingOver] = useState(false)

  const currentImportItem = importQueue[currentImportIndex] as ImportItemState | undefined

  // Compute all folders available in this project
  const projectFolders = useMemo(() => {
    const set = new Set<string>()
    for (const f of folders || []) {
      if (f.trim()) set.add(f.trim())
    }
    for (const item of items) {
      if (item.folder && item.folder.trim()) set.add(item.folder.trim())
    }
    if (set.size === 0) {
      set.add('Characters')
      set.add('Environments')
      set.add('Scene Sequences')
    }
    return Array.from(set)
  }, [folders, items])

  function handleSaveRename(mediaId: string) {
    const trimmed = editingName.trim()
    if (!trimmed) {
      setEditingId(null)
      return
    }
    const tagMatch = trimmed.match(/^@?([A-Za-z0-9_-]+)/)
    const derivedTag = tagMatch ? (normalizeTag(tagMatch[1]) ?? tagMatch[1].toUpperCase()) : undefined
    onRenameMedia?.(mediaId, trimmed, derivedTag, editingFolder || undefined)
    setEditingId(null)
    onNotice(`Updated "${trimmed}"`)
  }

  function handleSelectFilesForImport(files: FileList | File[]) {
    const fileArray = Array.from(files).filter((file) => {
      if (kind === 'image') return file.type.startsWith('image/')
      return file.type.startsWith('video/')
    })
    const validFiles = fileArray.length > 0 ? fileArray : Array.from(files)
    if (validFiles.length === 0) return

    const defaultFolder = selectedFolder !== 'all' ? selectedFolder : (projectFolders[0] || 'Characters')

    const newItems: ImportItemState[] = validFiles.map((file, idx) => {
      const preview = URL.createObjectURL(file)
      const baseName = file.name.replace(/\.[^/.]+$/, '')
      const suggestedTag = tagFromFilename(file.name)
      return {
        id: `import-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        file,
        previewUrl: preview,
        tag: suggestedTag,
        name: suggestedTag ? `@${suggestedTag}` : baseName,
        prompt: '',
        folder: defaultFolder,
      }
    })

    setImportQueue(newItems)
    setCurrentImportIndex(0)
    setBatchCustomFolder('')
    setUploadProgress(null)
    setImportDialogOpen(true)
  }

  function updateCurrentImportItem(updates: Partial<ImportItemState>) {
    setImportQueue((prev) =>
      prev.map((item, idx) => (idx === currentImportIndex ? { ...item, ...updates } : item))
    )
  }

  function applyFolderToAll(folderName: string) {
    setImportQueue((prev) => prev.map((item) => ({ ...item, folder: folderName })))
    onNotice(`Applied folder "${folderName || 'Root'}" to all ${importQueue.length} files`)
  }

  function removeItemFromQueue(indexToRemove: number) {
    const itemToRemove = importQueue[indexToRemove]
    if (itemToRemove?.previewUrl) {
      URL.revokeObjectURL(itemToRemove.previewUrl)
    }
    const updated = importQueue.filter((_, idx) => idx !== indexToRemove)
    if (updated.length === 0) {
      setImportDialogOpen(false)
      setImportQueue([])
      setCurrentImportIndex(0)
      return
    }
    setImportQueue(updated)
    if (currentImportIndex >= updated.length) {
      setCurrentImportIndex(updated.length - 1)
    }
  }

  function handleCloseImportDialog() {
    if (isUploading) return
    for (const item of importQueue) {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
    }
    setImportQueue([])
    setCurrentImportIndex(0)
    setBatchCustomFolder('')
    setUploadProgress(null)
    setImportDialogOpen(false)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  async function handleImportSubmit() {
    if (importQueue.length === 0 || isUploading) return
    setIsUploading(true)
    let importedCount = 0

    try {
      for (let i = 0; i < importQueue.length; i++) {
        const item = importQueue[i]
        setUploadProgress({ current: i + 1, total: importQueue.length })

        let mediaUrl = ''
        const isVideoUpload = item.file.type.startsWith('video/') || kind === 'video'

        try {
          const formData = new FormData()
          formData.append('file', item.file)
          formData.append('mode', isVideoUpload ? 'video' : 'image')
          formData.append('chatId', projectId || 'default')
          formData.append('projectId', projectId || 'default')
          // A tag on import registers the Convex reference once, server-side.
          // Without a tag the upload stays gallery-only.
          if (item.tag?.trim()) formData.append('tag', item.tag.trim())

          const res = await fetch('/api/upload', {
            method: 'POST',
            body: formData,
          })
          const data = await res.json()
          if (res.ok && data.url) {
            mediaUrl = data.url
          }
        } catch (err) {
          console.warn(`API upload error for ${item.file.name}, using local fallback:`, err)
        }

        if (!mediaUrl) {
          mediaUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(reader.result as string)
            reader.onerror = reject
            reader.readAsDataURL(item.file)
          })
        }

        const cleanTag = item.tag
          ? (normalizeTag(item.tag) ?? item.tag.trim().replace(/^@+/, '').toUpperCase())
          : undefined

        const cleanFolder = item.folder === '__custom__'
          ? batchCustomFolder.trim()
          : item.folder.trim()

        if (cleanFolder && !projectFolders.includes(cleanFolder)) {
          onCreateFolder?.(cleanFolder)
        }

        const finalName = item.name.trim() || (cleanTag ? `@${cleanTag}` : item.file.name)
        const isVideoFile = item.file.type.startsWith('video/') || kind === 'video'

        const newItem: ProjectMediaItem = {
          id: `media-import-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          projectId: projectId || 'proj-default',
          kind: isVideoFile ? 'video' : 'image',
          url: mediaUrl,
          name: finalName,
          tag: cleanTag,
          folder: cleanFolder || undefined,
          prompt: item.prompt.trim() || (cleanTag ? `@${cleanTag} asset imported for ${projectName}` : finalName),
          modelId: 'imported',
          modelName: 'Imported Asset',
          createdAt: Date.now() + i,
        }

        onImportMedia?.(newItem)
        importedCount++
      }

      onNotice(
        importedCount === 1
          ? `Imported "${importQueue[0]?.name || 'media'}" into gallery`
          : `Successfully imported ${importedCount} assets into project gallery`
      )

      handleCloseImportDialog()
    } catch (e) {
      console.error('Failed to import assets:', e)
      onNotice(`Error importing assets: ${importedCount} of ${importQueue.length} imported`)
    } finally {
      setIsUploading(false)
      setUploadProgress(null)
    }
  }

  const mediaItems = useMemo(() => {
    return items.filter((item) => {
      if (item.kind !== kind) return false
      if (projectId && item.projectId !== projectId) return false
      return true
    })
  }, [items, kind, projectId])

  const folderCounts = useMemo(() => {
    const counts: Record<string, number> = { all: mediaItems.length }
    for (const item of mediaItems) {
      const f = item.folder || 'Unsorted'
      counts[f] = (counts[f] || 0) + 1
    }
    return counts
  }, [mediaItems])

  const filteredItems = useMemo(() => {
    return mediaItems.filter((item) => {
      const matchesSearch =
        searchQuery === '' ||
        item.prompt.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (item.tag && item.tag.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (item.name && item.name.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (item.folder && item.folder.toLowerCase().includes(searchQuery.toLowerCase()))

      const matchesModel = modelFilter === 'all' || item.modelId === modelFilter
      const matchesFolder =
        selectedFolder === 'all' ||
        (selectedFolder === 'Unsorted' ? !item.folder : item.folder === selectedFolder)

      return matchesSearch && matchesModel && matchesFolder
    })
  }, [mediaItems, searchQuery, modelFilter, selectedFolder])

  const availableModels = useMemo(() => {
    const set = new Set<string>()
    for (const item of mediaItems) {
      if (item.modelId) set.add(item.modelId)
    }
    return Array.from(set)
  }, [mediaItems])

  function handleCopyPrompt(id: string, prompt: string) {
    navigator.clipboard.writeText(prompt)
    setCopiedId(id)
    onNotice('Prompt copied to clipboard')
    setTimeout(() => setCopiedId(null), 2000)
  }

  function handleDownload(url: string, filename: string) {
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.target = '_blank'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    onNotice(`Starting download: ${filename}`)
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setIsDraggingOver(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDraggingOver(false)
        }
      }}
      onDrop={(e) => {
        e.preventDefault()
        setIsDraggingOver(false)
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          handleSelectFilesForImport(e.dataTransfer.files)
        }
      }}
      className="relative flex flex-col h-full w-full overflow-hidden"
    >
      {/* Drag & Drop Overlay */}
      {isDraggingOver && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black/85 backdrop-blur-xs border-2 border-dashed border-amber-500 text-amber-400 font-mono gap-2 animate-in fade-in duration-100 pointer-events-none">
          <Upload className="size-10 animate-bounce" />
          <span className="text-sm font-bold uppercase tracking-wider">
            Drop {kind} to import & tag in {projectName}
          </span>
        </div>
      )}

      {/* Hidden File Input for Direct Import */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={kind === 'image' ? 'image/*' : 'video/*'}
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleSelectFilesForImport(e.target.files)
          }
          e.target.value = ''
        }}
      />

      {/* Gallery Subheader / Filter Bar */}
      <div
        className={cn(
          'flex flex-wrap items-center justify-between border-b px-4 py-3 gap-3 font-mono shrink-0',
          isDark ? 'border-white/10 bg-[#121215]' : 'border-black/10 bg-[#EAE5DC]'
        )}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5 font-bold text-xs">
            {kind === 'image' ? (
              <ImageIcon className="size-4 text-[#D97706]" />
            ) : (
              <Video className="size-4 text-[#D97706]" />
            )}
            <span className={cn('uppercase tracking-wider', isDark ? 'text-white' : 'text-stone-900')}>
              {projectName} // {kind === 'image' ? 'Images Gallery' : 'Videos Gallery'}
            </span>
            <span
              className={cn(
                'rounded-full px-2 py-0.5 text-[10px] font-black',
                isDark ? 'bg-white/10 text-stone-300' : 'bg-black/10 text-stone-700'
              )}
            >
              {filteredItems.length} {filteredItems.length === 1 ? 'item' : 'items'}
            </span>
          </div>
        </div>

        {/* Search & Filter Controls */}
        <div className="flex items-center gap-2">
          {/* Search bar */}
          <div className="relative">
            <Search className="size-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 opacity-50" />
            <input
              type="text"
              placeholder={`Search ${kind} prompts or tags...`}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={cn(
                'pl-8 pr-3 py-1 text-xs rounded-lg border font-mono outline-none w-44 sm:w-60 focus:border-[#D97706]',
                isDark ? 'border-white/15 bg-[#0A0A0A] text-white placeholder:text-stone-500' : 'border-black/15 bg-white text-stone-900 placeholder:text-stone-400'
              )}
            />
          </div>

          {/* Model Filter */}
          {availableModels.length > 1 && (
            <select
              value={modelFilter}
              onChange={(e) => setModelFilter(e.target.value)}
              className={cn(
                'px-2.5 py-1 text-xs rounded-lg border font-mono outline-none cursor-pointer',
                isDark ? 'border-white/15 bg-[#0A0A0A] text-white' : 'border-black/15 bg-white text-stone-900'
              )}
            >
              <option value="all">ALL ENGINES</option>
              {availableModels.map((m) => (
                <option key={m} value={m}>
                  {m.replace('gemini-', '').toUpperCase()}
                </option>
              ))}
            </select>
          )}

          {/* Import Media Button */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-1 text-xs font-mono font-bold rounded-lg border border-amber-500/40 bg-amber-500/15 text-amber-400 hover:bg-amber-500/25 transition-all shadow-xs cursor-pointer"
            title={`Import and tag ${kind} asset into ${projectName}`}
          >
            <Upload className="size-3.5" />
            <span>+ IMPORT {kind.toUpperCase()}</span>
          </button>

          {/* Switch to Studio CTA */}
          {onSwitchToStudio && (
            <button
              type="button"
              onClick={onSwitchToStudio}
              className="flex items-center gap-1.5 px-3 py-1 text-xs font-mono font-bold rounded-lg bg-[#D97706] text-black hover:bg-[#D97706]/90 transition-all shadow-xs cursor-pointer"
            >
              <Sparkles className="size-3" />
              <span>+ STUDIO</span>
            </button>
          )}
        </div>
      </div>

      {/* Folder Navigation Bar */}
      <div
        className={cn(
          'flex items-center gap-2 px-4 py-2 border-b overflow-x-auto font-mono text-xs shrink-0 scrollbar-none',
          isDark ? 'border-white/10 bg-[#16161A]' : 'border-black/10 bg-[#E8E3DA]'
        )}
      >
        <div className="flex items-center gap-1.5 text-stone-400 shrink-0 mr-1 text-[11px] font-bold uppercase tracking-wider">
          <Folder className="size-3.5 text-[#D97706]" />
          <span>Folders:</span>
        </div>

        {/* ALL Tab */}
        <button
          type="button"
          onClick={() => setSelectedFolder('all')}
          className={cn(
            'px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition-all shrink-0 cursor-pointer flex items-center gap-1.5',
            selectedFolder === 'all'
              ? 'bg-[#D97706] text-black shadow-xs'
              : isDark
                ? 'bg-white/5 text-stone-300 hover:bg-white/10'
                : 'bg-black/5 text-stone-700 hover:bg-black/10'
          )}
        >
          <span>ALL</span>
          <span className="text-[10px] opacity-75 font-normal">({mediaItems.length})</span>
        </button>

        {/* Folder Pills */}
        {projectFolders.map((folder) => {
          const count = folderCounts[folder] || 0
          const isSelected = selectedFolder === folder
          return (
            <div
              key={folder}
              className={cn(
                'flex items-center rounded-lg text-xs font-mono font-bold transition-all shrink-0 border group/fld',
                isSelected
                  ? 'bg-[#D97706] text-black border-[#D97706] shadow-xs'
                  : isDark
                    ? 'bg-white/5 border-white/10 text-stone-300 hover:bg-white/10 hover:border-amber-500/40'
                    : 'bg-black/5 border-black/10 text-stone-700 hover:bg-black/10 hover:border-amber-500/40'
              )}
            >
              <button
                type="button"
                onClick={() => setSelectedFolder(folder)}
                className="px-2.5 py-1 flex items-center gap-1.5 cursor-pointer"
              >
                <Folder className="size-3 opacity-70" />
                <span>{folder}</span>
                <span className="text-[10px] opacity-75 font-normal">({count})</span>
              </button>
              {count === 0 && onDeleteFolder && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setDeleteFolderTarget(folder)
                  }}
                  className="pr-1.5 pl-0.5 opacity-40 hover:opacity-100 hover:text-red-400 transition-opacity cursor-pointer"
                  title={`Delete empty folder "${folder}"`}
                >
                  <X className="size-3" />
                </button>
              )}
            </div>
          )
        })}

        {/* Inline Add Folder Button / Form */}
        {isCreatingFolder ? (
          <div className="flex items-center gap-1.5 shrink-0 animate-in fade-in duration-150">
            <input
              type="text"
              autoFocus
              placeholder="New folder name..."
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const clean = newFolderName.trim()
                  if (clean) {
                    onCreateFolder?.(clean)
                    setSelectedFolder(clean)
                    setNewFolderName('')
                    setIsCreatingFolder(false)
                    onNotice(`Created folder "${clean}"`)
                  }
                } else if (e.key === 'Escape') {
                  setIsCreatingFolder(false)
                  setNewFolderName('')
                }
              }}
              className={cn(
                'px-2 py-0.5 text-xs rounded border font-mono outline-none w-36 focus:border-[#D97706]',
                isDark ? 'bg-black border-white/20 text-white' : 'bg-white border-black/20 text-black'
              )}
            />
            <button
              type="button"
              onClick={() => {
                const clean = newFolderName.trim()
                if (clean) {
                  onCreateFolder?.(clean)
                  setSelectedFolder(clean)
                  setNewFolderName('')
                  setIsCreatingFolder(false)
                  onNotice(`Created folder "${clean}"`)
                }
              }}
              className="px-2 py-0.5 text-[10px] font-bold rounded bg-[#D97706] text-black hover:bg-[#D97706]/90 cursor-pointer"
            >
              CREATE
            </button>
            <button
              type="button"
              onClick={() => {
                setIsCreatingFolder(false)
                setNewFolderName('')
              }}
              className="p-1 rounded text-stone-400 hover:text-white cursor-pointer"
            >
              <X className="size-3" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setIsCreatingFolder(true)}
            className={cn(
              'flex items-center gap-1 px-2.5 py-1 text-xs font-mono font-bold rounded-lg border border-dashed transition-colors shrink-0 cursor-pointer',
              isDark
                ? 'border-white/20 text-stone-400 hover:text-amber-400 hover:border-amber-500/50 hover:bg-white/5'
                : 'border-black/20 text-stone-600 hover:text-amber-600 hover:border-amber-500/50 hover:bg-black/5'
            )}
            title="Create a new folder in this project"
          >
            <Plus className="size-3" />
            <span>NEW FOLDER</span>
          </button>
        )}
      </div>

      {/* Main Gallery Area */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        {filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full min-h-[350px] text-center p-6 border-2 border-dashed rounded-2xl border-inherit">
            <div
              className={cn(
                'size-14 rounded-2xl flex items-center justify-center mb-3',
                isDark ? 'bg-white/5 text-stone-400' : 'bg-black/5 text-stone-600'
              )}
            >
              <Folder className="size-7 text-[#D97706]" />
            </div>
            <h4 className="text-sm font-mono font-bold mb-1">
              {selectedFolder !== 'all'
                ? `No ${kind}s inside folder "${selectedFolder}" yet`
                : searchQuery || modelFilter !== 'all'
                  ? `No ${kind}s match your filter criteria`
                  : `No ${kind}s in this project yet`}
            </h4>
            <p className={cn('text-xs max-w-md mb-4', isDark ? 'text-stone-400' : 'text-stone-600')}>
              {selectedFolder !== 'all'
                ? `Import or move ${kind}s into "${selectedFolder}" to organize them with tags.`
                : kind === 'image'
                  ? 'All images generated with Nano Banana models or imported into this project will automatically appear here.'
                  : 'All motion sequences synthesized with Gemini Omni or imported into this project will automatically appear here.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-2 px-4 py-2 text-xs font-mono font-bold rounded-lg border border-amber-500/50 bg-amber-500/15 text-amber-400 hover:bg-amber-500/25 transition-all shadow-md cursor-pointer"
              >
                <Upload className="size-3.5" />
                <span>
                  {selectedFolder !== 'all'
                    ? `IMPORT TO "${selectedFolder.toUpperCase()}"`
                    : `IMPORT & TAG ${kind.toUpperCase()}`}
                </span>
              </button>
              {selectedFolder !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedFolder('all')}
                  className={cn(
                    'flex items-center gap-2 px-4 py-2 text-xs font-mono font-bold rounded-lg border transition-all cursor-pointer',
                    isDark ? 'border-white/15 bg-white/5 text-stone-300 hover:bg-white/10' : 'border-black/15 bg-black/5 text-stone-700 hover:bg-black/10'
                  )}
                >
                  <Folder className="size-3.5" />
                  <span>VIEW ALL FOLDERS</span>
                </button>
              )}
              {onSwitchToStudio && (
                <button
                  type="button"
                  onClick={onSwitchToStudio}
                  className="flex items-center gap-2 px-4 py-2 text-xs font-mono font-bold rounded-lg bg-[#D97706] text-black hover:bg-[#D97706]/90 transition-all shadow-md cursor-pointer"
                >
                  <Sparkles className="size-3.5" />
                  <span>GO TO STUDIO & GENERATE</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4 sm:gap-5">
            {filteredItems.map((item) => (
              <div
                key={item.id}
                className={cn(
                  'group flex flex-col rounded-xl border overflow-hidden transition-all duration-200 shadow-sm hover:shadow-lg',
                  isDark
                    ? 'border-white/10 bg-[#121216] hover:border-[#D97706]/50'
                    : 'border-black/10 bg-white hover:border-[#D97706]/50'
                )}
              >
                {/* Media Container */}
                <div className="relative aspect-video w-full bg-black/60 overflow-hidden flex items-center justify-center group/media">
                  {item.kind === 'image' ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.url}
                      alt={item.prompt}
                      className="h-full w-full object-contain transition-transform duration-300 group-hover/media:scale-102 cursor-pointer"
                      onClick={() => setLightboxUrl(item.url)}
                    />
                  ) : (
                    <video
                      src={item.url}
                      controls
                      playsInline
                      className="h-full w-full object-contain"
                    />
                  )}

                  {/* Top Badges */}
                  <div className="absolute top-2 left-2 flex items-center gap-1.5 z-10 flex-wrap max-w-[85%]">
                    <span className="rounded-md bg-black/80 px-2 py-0.5 text-[9px] font-mono font-bold text-white backdrop-blur-md border border-white/15">
                      {item.modelName || item.modelId || (item.kind === 'video' ? 'OMNI' : 'BANANA')}
                    </span>
                    {item.folder && (
                      <span className="rounded-md bg-stone-900/90 text-amber-300 px-2 py-0.5 text-[9px] font-mono font-bold backdrop-blur-md border border-amber-500/40 flex items-center gap-1 shadow-sm">
                        <Folder className="size-2.5" />
                        {item.folder}
                      </span>
                    )}
                    {item.aspectRatio && (
                      <span className="rounded-md bg-black/70 px-1.5 py-0.5 text-[9px] font-mono text-stone-300 backdrop-blur-md">
                        {item.aspectRatio}
                      </span>
                    )}
                    {item.resolution && (
                      <span className="rounded-md bg-black/70 px-1.5 py-0.5 text-[9px] font-mono text-stone-300 backdrop-blur-md">
                        {item.resolution}
                      </span>
                    )}
                  </div>

                  {/* Tag badge if tagged */}
                  {item.tag && (
                    <div className="absolute top-2 right-2 z-10">
                      <span className="rounded-md bg-[#D97706] text-black px-2 py-0.5 text-[10px] font-mono font-black shadow-md flex items-center gap-1">
                        <Tag className="size-2.5" />
                        @{item.tag}
                      </span>
                    </div>
                  )}

                  {/* Hover Quick Actions Overlay for Images */}
                  {item.kind === 'image' && (
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/media:opacity-100 transition-opacity flex items-center justify-center gap-2 pointer-events-none">
                      <button
                        type="button"
                        onClick={() => setLightboxUrl(item.url)}
                        className="pointer-events-auto p-2 rounded-lg bg-black/70 text-white hover:bg-black transition-colors"
                        title="View Full Size"
                      >
                        <Maximize2 className="size-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownload(item.url, `${item.tag || 'image'}.png`)}
                        className="pointer-events-auto p-2 rounded-lg bg-black/70 text-white hover:bg-black transition-colors"
                        title="Download Image"
                      >
                        <Download className="size-4" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Card Body & Prompt Snippet */}
                <div className="flex flex-col flex-1 p-3.5 space-y-3">
                  <div className="flex-1">
                    {/* Item Name / Tag Header & Rename Button */}
                    <div className="mb-2">
                      {editingId === item.id ? (
                        <div className="space-y-2 animate-in fade-in duration-150">
                          <div className="flex items-center gap-1.5 w-full">
                            <input
                              type="text"
                              value={editingName}
                              onChange={(e) => setEditingName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveRename(item.id)
                                if (e.key === 'Escape') setEditingId(null)
                              }}
                              autoFocus
                              placeholder="e.g. @XERATH_V1"
                              className={cn(
                                'flex-1 text-xs font-mono font-bold px-2 py-1 rounded border outline-hidden',
                                isDark
                                  ? 'bg-black/80 border-amber-500 text-white placeholder:text-stone-500'
                                  : 'bg-white border-amber-500 text-stone-900 placeholder:text-stone-400'
                              )}
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveRename(item.id)}
                              className="p-1 rounded bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 transition-colors cursor-pointer"
                              title="Save changes"
                            >
                              <Check className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="p-1 rounded bg-stone-500/20 text-stone-400 hover:bg-stone-500/30 transition-colors cursor-pointer"
                              title="Cancel"
                            >
                              <X className="size-3.5" />
                            </button>
                          </div>

                          {/* Folder Selector in Rename */}
                          <div className="flex items-center gap-1.5 text-[10px] font-mono">
                            <span className="text-stone-500 flex items-center gap-1">
                              <Folder className="size-2.5 text-amber-500" />
                              Folder:
                            </span>
                            <select
                              value={editingFolder}
                              onChange={(e) => setEditingFolder(e.target.value)}
                              className={cn(
                                'flex-1 px-1.5 py-0.5 rounded border text-[10px] font-mono outline-none',
                                isDark ? 'bg-black border-white/15 text-stone-300' : 'bg-white border-black/15 text-stone-800'
                              )}
                            >
                              <option value="">📁 (No Folder / Root)</option>
                              {projectFolders.map((f) => (
                                <option key={f} value={f}>📁 {f}</option>
                              ))}
                            </select>
                          </div>

                          {/* Quick Tag Selector Chips */}
                          {availableTags && availableTags.length > 0 && (
                            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
                              <span className="text-[9px] font-mono opacity-50 shrink-0">QUICK TAG:</span>
                              {availableTags.map((tag) => (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={() => setEditingName(`@${tag}`)}
                                  className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 hover:bg-amber-500/30 transition-colors shrink-0 cursor-pointer"
                                >
                                  @{tag}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-1.5 group/title">
                          <div
                            className="flex items-center gap-1.5 min-w-0 cursor-pointer"
                            onClick={() => {
                              setEditingId(item.id)
                              setEditingName(item.name || (item.tag ? `@${item.tag}` : ''))
                              setEditingFolder(item.folder || '')
                            }}
                            title="Click to rename or change folder"
                          >
                            <span
                              className={cn(
                                'text-xs font-mono font-bold truncate transition-colors group-hover/title:text-amber-500',
                                isDark ? 'text-stone-100' : 'text-stone-900'
                              )}
                            >
                              {item.name || (item.tag ? `@${item.tag}` : (item.kind === 'video' ? 'Generated Video' : 'Generated Image'))}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(item.id)
                              setEditingName(item.name || (item.tag ? `@${item.tag}` : ''))
                              setEditingFolder(item.folder || '')
                            }}
                            className={cn(
                              'p-1 rounded opacity-0 group-hover/title:opacity-100 group-hover:opacity-100 transition-opacity text-stone-400 hover:text-white shrink-0 cursor-pointer',
                              isDark ? 'hover:bg-white/10' : 'hover:bg-black/10'
                            )}
                            title="Rename media or change folder"
                          >
                            <Pencil className="size-3" />
                          </button>
                        </div>
                      )}

                      {/* Folder Reassignment & Filter Link */}
                      <div className="flex items-center justify-between gap-1.5 py-1 mt-1 border-t border-inherit/30 text-[10px] font-mono text-stone-400">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Folder className="size-3 text-amber-500 shrink-0" />
                          <span className="text-[10px] text-stone-500 shrink-0">Folder:</span>
                          <select
                            value={item.folder || ''}
                            onChange={(e) => {
                              const newF = e.target.value || undefined
                              onMoveMediaToFolder?.(item.id, newF)
                              onNotice(newF ? `Moved to folder "${newF}"` : 'Removed from folder')
                            }}
                            className={cn(
                              'px-1.5 py-0.5 rounded border text-[10px] font-mono outline-none cursor-pointer truncate max-w-[120px]',
                              isDark ? 'bg-black/60 border-white/10 text-stone-300' : 'bg-stone-50 border-black/10 text-stone-700'
                            )}
                            title="Move to another folder"
                          >
                            <option value="">📁 (No Folder)</option>
                            {projectFolders.map((f) => (
                              <option key={f} value={f}>📁 {f}</option>
                            ))}
                          </select>
                        </div>
                        {item.folder && (
                          <button
                            type="button"
                            onClick={() => setSelectedFolder(item.folder!)}
                            className="text-[9px] text-amber-500 hover:text-amber-400 hover:underline shrink-0 cursor-pointer"
                            title={`Filter gallery by "${item.folder}"`}
                          >
                            view folder
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-mono opacity-60 mb-1">
                      <span>{new Date(item.createdAt).toLocaleDateString()}</span>
                      <button
                        type="button"
                        onClick={() => handleCopyPrompt(item.id, item.prompt)}
                        className="flex items-center gap-1 hover:text-[#D97706] transition-colors"
                        title="Copy Prompt"
                      >
                        {copiedId === item.id ? (
                          <>
                            <Check className="size-3 text-emerald-400" />
                            <span className="text-emerald-400">COPIED</span>
                          </>
                        ) : (
                          <>
                            <Copy className="size-3" />
                            <span>COPY</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className={cn('text-xs line-clamp-3 leading-relaxed font-sans', isDark ? 'text-stone-300' : 'text-stone-800')}>
                      {item.prompt}
                    </p>
                  </div>

                  {/* Action Buttons Bar */}
                  <div
                    className={cn(
                      'pt-2.5 border-t border-inherit flex flex-wrap items-center justify-between gap-1.5 font-mono text-[10px]',
                      isDark ? 'border-white/10' : 'border-black/10'
                    )}
                  >
                    {item.kind === 'image' ? (
                      <>
                        {/* 1. Rename Media */}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(item.id)
                            setEditingName(item.name || (item.tag ? `@${item.tag}` : ''))
                          }}
                          className={cn(
                            'flex items-center gap-1 px-2 py-1 rounded-md border transition-colors cursor-pointer',
                            isDark ? 'border-white/10 hover:bg-white/5 text-stone-300' : 'border-black/10 hover:bg-black/5 text-stone-700'
                          )}
                          title="Rename image"
                        >
                          <Pencil className="size-3 text-amber-500" />
                          <span>RENAME</span>
                        </button>

                        {/* 2. Use as Start Frame for Video */}
                        {onUseAsStartFrame && (
                          <button
                            type="button"
                            onClick={() => onUseAsStartFrame(item.url, item.name || 'keyframe.png')}
                            className="flex items-center gap-1 px-2 py-1 rounded-md bg-[#D97706]/15 text-[#D97706] hover:bg-[#D97706]/25 font-bold transition-colors"
                            title="Set this image as opening keyframe for Gemini Omni video"
                          >
                            <Video className="size-3" />
                            <span>USE AS VIDEO START</span>
                          </button>
                        )}

                        {/* 3. Tag Asset */}
                        {onRequestTagDialog && (
                          <button
                            type="button"
                            onClick={() => onRequestTagDialog(item.url, item.prompt)}
                            className={cn(
                              'flex items-center gap-1 px-2 py-1 rounded-md border transition-colors',
                              item.tag
                                ? 'border-[#D97706]/40 text-[#D97706]'
                                : isDark
                                  ? 'border-white/10 hover:bg-white/5 text-stone-300'
                                  : 'border-black/10 hover:bg-black/5 text-stone-700'
                            )}
                            title="Tag this image with an @TAG reference"
                          >
                            <Tag className="size-3" />
                            <span>{item.tag ? `@${item.tag}` : 'TAG @'}</span>
                          </button>
                        )}

                        {/* 4. Use as Reference */}
                        {onUseAsReference && (
                          <button
                            type="button"
                            onClick={() => onUseAsReference(item.url, item.name || 'reference.png')}
                            className={cn(
                              'flex items-center gap-1 px-2 py-1 rounded-md border transition-colors',
                              isDark ? 'border-white/10 hover:bg-white/5 text-stone-300' : 'border-black/10 hover:bg-black/5 text-stone-700'
                            )}
                            title="Use as reference image for model"
                          >
                            <Sparkles className="size-3" />
                            <span>REFERENCE</span>
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        {/* 1. Rename Video */}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(item.id)
                            setEditingName(item.name || (item.tag ? `@${item.tag}` : ''))
                          }}
                          className={cn(
                            'flex items-center gap-1 px-2 py-1 rounded-md border transition-colors cursor-pointer',
                            isDark ? 'border-white/10 hover:bg-white/5 text-stone-300' : 'border-black/10 hover:bg-black/5 text-stone-700'
                          )}
                          title="Rename video"
                        >
                          <Pencil className="size-3 text-amber-500" />
                          <span>RENAME</span>
                        </button>

                        {/* 2. Attach to Other Video */}
                        {onAttachToOtherVideo && (
                          <button
                            type="button"
                            onClick={() => onAttachToOtherVideo(item)}
                            className="flex items-center gap-1 px-2 py-1 rounded-md bg-[#D97706]/15 text-[#D97706] hover:bg-[#D97706]/25 font-bold transition-colors"
                            title="Attach this video as source reference for a new video generation"
                          >
                            <Video className="size-3" />
                            <span>ATTACH TO VIDEO</span>
                          </button>
                        )}

                        {/* 3. Extend Scene */}
                        {onExtendVideo && (
                          <button
                            type="button"
                            onClick={() => onExtendVideo(item)}
                            className={cn(
                              'flex items-center gap-1 px-2 py-1 rounded-md border transition-colors',
                              isDark ? 'border-white/10 hover:bg-white/5 text-stone-300' : 'border-black/10 hover:bg-black/5 text-stone-700'
                            )}
                            title="Extend this video by +10 seconds"
                          >
                            <ArrowRight className="size-3" />
                            <span>EXTEND (+10s)</span>
                          </button>
                        )}

                        {/* 4. Edit Scene */}
                        {onEditVideo && (
                          <button
                            type="button"
                            onClick={() => onEditVideo(item)}
                            className={cn(
                              'flex items-center gap-1 px-2 py-1 rounded-md border transition-colors',
                              isDark ? 'border-white/10 hover:bg-white/5 text-stone-300' : 'border-black/10 hover:bg-black/5 text-stone-700'
                            )}
                            title="Conversational video editing"
                          >
                            <Sparkles className="size-3" />
                            <span>EDIT</span>
                          </button>
                        )}

                        {/* 5. Download Video */}
                        <button
                          type="button"
                          onClick={() => handleDownload(item.url, `scene-${item.id.slice(0, 6)}.mp4`)}
                          className={cn(
                            'p-1 rounded-md border transition-colors',
                            isDark ? 'border-white/10 hover:bg-white/5 text-stone-400 hover:text-white' : 'border-black/10 hover:bg-black/5 text-stone-600 hover:text-black'
                          )}
                          title="Download MP4"
                        >
                          <Download className="size-3" />
                        </button>
                      </>
                    )}

                    {/* Delete Item */}
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteItemTarget(item)
                      }}
                      className="p-1 rounded-md text-stone-400 hover:text-red-400 hover:bg-red-500/10 transition-colors ml-auto"
                      title="Delete from gallery"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* LIGHTBOX MODAL */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-md animate-in fade-in duration-200"
          onClick={() => setLightboxUrl(null)}
        >
          <div className="relative max-h-[90vh] max-w-[90vw] overflow-hidden rounded-xl border border-white/20">
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              className="absolute top-3 right-3 p-2 rounded-full bg-black/70 text-white hover:bg-black transition-colors z-10"
              title="Close"
            >
              <X className="size-5" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxUrl}
              alt="Enlarged preview"
              className="max-h-[85vh] max-w-[85vw] object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        </div>
      )}

      {/* IMPORT & TAG MEDIA MODAL */}
      {importDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200"
          onClick={() => {
            if (!isUploading) {
              handleCloseImportDialog()
            }
          }}
        >
          <div
            className={cn(
              'relative w-full max-w-xl rounded-2xl border shadow-2xl overflow-hidden font-mono text-xs animate-in zoom-in-95 duration-150',
              isDark ? 'bg-[#121215] border-white/15 text-stone-200' : 'bg-white border-black/15 text-stone-800'
            )}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              className={cn(
                'flex items-center justify-between px-5 py-3.5 border-b',
                isDark ? 'border-white/10 bg-[#16161A]' : 'border-black/10 bg-stone-50'
              )}
            >
              <div className="flex items-center gap-2 font-bold min-w-0">
                <div className="size-6 rounded-md bg-[#D97706]/20 text-[#D97706] flex items-center justify-center shrink-0">
                  {importQueue.length > 1 ? <Layers className="size-3.5" /> : <Upload className="size-3.5" />}
                </div>
                <span className="uppercase tracking-wider truncate">
                  {importQueue.length > 1
                    ? `BATCH IMPORT ${kind.toUpperCase()}S (${importQueue.length})`
                    : `IMPORT & TAG ${kind.toUpperCase()}`}
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#D97706]/15 text-[#D97706] font-semibold shrink-0">
                  {projectName}
                </span>
              </div>
              <button
                type="button"
                disabled={isUploading}
                onClick={handleCloseImportDialog}
                className={cn(
                  'p-1.5 rounded-lg border transition-colors cursor-pointer shrink-0',
                  isDark ? 'border-white/10 hover:bg-white/10 text-stone-400' : 'border-black/10 hover:bg-black/10 text-stone-600'
                )}
              >
                <X className="size-4" />
              </button>
            </div>

            {/* Multi-item Filmstrip / Carousel Navigation */}
            {importQueue.length > 1 && (
              <div
                className={cn(
                  'px-5 py-2.5 border-b flex flex-col gap-2',
                  isDark ? 'border-white/10 bg-black/40' : 'border-black/10 bg-stone-100/60'
                )}
              >
                <div className="flex items-center justify-between text-[11px]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-bold uppercase tracking-wider text-amber-500 shrink-0">
                      File {currentImportIndex + 1} of {importQueue.length}
                    </span>
                    <span className="text-stone-400 truncate max-w-[220px]">
                      {currentImportItem?.file.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={currentImportIndex === 0 || isUploading}
                      onClick={() => setCurrentImportIndex((prev) => Math.max(0, prev - 1))}
                      className={cn(
                        'p-1 rounded border transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed',
                        isDark ? 'border-white/10 hover:bg-white/10 text-stone-300' : 'border-black/10 hover:bg-black/10 text-stone-700'
                      )}
                      title="Previous asset"
                    >
                      <ChevronLeft className="size-3.5" />
                    </button>
                    <span className="px-1 text-[10px] text-stone-400 font-bold">
                      {currentImportIndex + 1} / {importQueue.length}
                    </span>
                    <button
                      type="button"
                      disabled={currentImportIndex === importQueue.length - 1 || isUploading}
                      onClick={() => setCurrentImportIndex((prev) => Math.min(importQueue.length - 1, prev + 1))}
                      className={cn(
                        'p-1 rounded border transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed',
                        isDark ? 'border-white/10 hover:bg-white/10 text-stone-300' : 'border-black/10 hover:bg-black/10 text-stone-700'
                      )}
                      title="Next asset"
                    >
                      <ChevronRight className="size-3.5" />
                    </button>
                  </div>
                </div>

                {/* Filmstrip thumbnails */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
                  {importQueue.map((item, idx) => {
                    const isCurrent = idx === currentImportIndex
                    return (
                      <div
                        key={item.id}
                        onClick={() => !isUploading && setCurrentImportIndex(idx)}
                        className={cn(
                          'relative group shrink-0 size-14 rounded-lg overflow-hidden border-2 cursor-pointer transition-all',
                          isCurrent
                            ? 'border-amber-500 bg-amber-500/10'
                            : isDark
                              ? 'border-white/15 opacity-70 hover:opacity-100 hover:border-white/30'
                              : 'border-black/15 opacity-70 hover:opacity-100 hover:border-black/30'
                        )}
                      >
                        {item.file.type.startsWith('video/') || kind === 'video' ? (
                          <video
                            src={item.previewUrl}
                            className="size-full object-cover pointer-events-none"
                          />
                        ) : (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.previewUrl}
                            alt={item.name}
                            className="size-full object-cover pointer-events-none"
                          />
                        )}
                        <span className="absolute bottom-0 inset-x-0 bg-black/75 text-[9px] text-center text-white truncate px-0.5 font-bold">
                          {item.tag ? `@${item.tag}` : `${idx + 1}`}
                        </span>
                        {!isUploading && importQueue.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              removeItemFromQueue(idx)
                            }}
                            className="absolute top-0.5 right-0.5 p-0.5 rounded-full bg-black/80 text-white/80 hover:text-red-400 hover:bg-black transition-colors opacity-0 group-hover:opacity-100"
                            title="Remove file from queue"
                          >
                            <X className="size-2.5" />
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Modal Body */}
            {currentImportItem && (
              <div className="p-5 space-y-4 max-h-[60vh] overflow-y-auto">
                {/* Media Preview */}
                <div className="relative rounded-xl overflow-hidden border border-white/10 bg-black/80 flex items-center justify-center max-h-52">
                  {currentImportItem.file.type.startsWith('video/') || kind === 'video' ? (
                    <video
                      src={currentImportItem.previewUrl}
                      controls
                      className="max-h-48 w-full object-contain"
                    />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={currentImportItem.previewUrl}
                      alt="Preview"
                      className="max-h-48 w-full object-contain"
                    />
                  )}
                  <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/80 text-[10px] text-stone-300 font-mono backdrop-blur-xs border border-white/10 flex items-center gap-1.5">
                    <span className="truncate max-w-[260px]">{currentImportItem.file.name}</span>
                    <span className="text-stone-500">•</span>
                    <span>{(currentImportItem.file.size / (1024 * 1024)).toFixed(2)} MB</span>
                  </div>
                </div>

                {/* Folder Destination with "Apply to all" option */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-amber-500 flex items-center gap-1.5">
                      <Folder className="size-3" />
                      Folder Destination
                    </label>
                    {importQueue.length > 1 && (
                      <button
                        type="button"
                        onClick={() => applyFolderToAll(currentImportItem.folder)}
                        className="text-[10px] text-amber-500 hover:underline flex items-center gap-1 cursor-pointer font-bold"
                        title="Apply this folder destination to all files in queue"
                      >
                        <Layers className="size-2.5" />
                        Apply to all {importQueue.length} files
                      </button>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <select
                      value={currentImportItem.folder}
                      onChange={(e) => {
                        updateCurrentImportItem({ folder: e.target.value })
                        if (e.target.value !== '__custom__') {
                          setBatchCustomFolder('')
                        }
                      }}
                      className={cn(
                        'flex-1 px-3 py-2 text-xs rounded-lg border font-mono outline-none cursor-pointer focus:border-[#D97706]',
                        isDark ? 'border-white/15 bg-black/60 text-white' : 'border-black/15 bg-stone-50 text-stone-900'
                      )}
                    >
                      <option value="">📁 (No Folder / Root)</option>
                      {projectFolders.map((f) => (
                        <option key={f} value={f}>📁 {f}</option>
                      ))}
                      <option value="__custom__">+ Create New Folder...</option>
                    </select>
                    {currentImportItem.folder === '__custom__' && (
                      <input
                        type="text"
                        autoFocus
                        placeholder="Folder name..."
                        value={batchCustomFolder}
                        onChange={(e) => setBatchCustomFolder(e.target.value)}
                        className={cn(
                          'flex-1 px-3 py-2 text-xs rounded-lg border font-mono outline-none focus:border-[#D97706]',
                          isDark ? 'border-white/15 bg-black/60 text-white placeholder:text-stone-600' : 'border-black/15 bg-stone-50 text-stone-900 placeholder:text-stone-400'
                        )}
                      />
                    )}
                  </div>
                </div>

                {/* Tag Input */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-amber-500 flex items-center gap-1.5">
                      <Tag className="size-3" />
                      Asset Tag / Character Code
                    </label>
                    <span className="text-[10px] text-stone-500">Tag to reference as @TAG</span>
                  </div>
                  <div className="relative flex items-center">
                    <span className="absolute left-3 font-mono font-bold text-amber-500 text-sm">@</span>
                    <input
                      type="text"
                      value={currentImportItem.tag}
                      onChange={(e) => {
                        const clean = e.target.value
                          .replace(/^@+/, '')
                          .replace(/[^A-Za-z0-9_]/g, '_')
                          .toUpperCase()
                        updateCurrentImportItem({
                          tag: clean,
                          name: (!currentImportItem.name || currentImportItem.name.startsWith('@'))
                            ? (clean ? `@${clean}` : '')
                            : currentImportItem.name,
                        })
                      }}
                      placeholder="XERATH_V1, OFFICER_V1, KAEL_V1..."
                      className={cn(
                        'w-full pl-8 pr-3 py-2 text-xs rounded-lg border font-mono outline-none uppercase font-bold focus:border-[#D97706]',
                        isDark ? 'border-white/15 bg-black/60 text-white placeholder:text-stone-600' : 'border-black/15 bg-stone-50 text-stone-900 placeholder:text-stone-400'
                      )}
                    />
                  </div>

                  {/* Quick Tag Chips */}
                  {availableTags && availableTags.length > 0 && (
                    <div className="pt-1">
                      <span className="text-[10px] text-stone-500 block mb-1">Quick Project Tags:</span>
                      <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto pr-1">
                        {availableTags.map((tag) => {
                          const isSelected = currentImportItem.tag === tag
                          return (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => {
                                updateCurrentImportItem({
                                  tag,
                                  name: (!currentImportItem.name || currentImportItem.name.startsWith('@'))
                                    ? `@${tag}`
                                    : currentImportItem.name,
                                })
                              }}
                              className={cn(
                                'px-2 py-0.5 rounded text-[10px] font-mono font-bold border transition-colors cursor-pointer',
                                isSelected
                                  ? 'bg-[#D97706] text-black border-[#D97706]'
                                  : isDark
                                    ? 'bg-white/5 border-white/10 text-stone-300 hover:border-amber-500/50 hover:text-white'
                                    : 'bg-black/5 border-black/10 text-stone-700 hover:border-amber-500/50 hover:text-black'
                              )}
                            >
                              @{tag}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Asset Name / Title */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                    Asset Name / Label
                  </label>
                  <input
                    type="text"
                    value={currentImportItem.name}
                    onChange={(e) => updateCurrentImportItem({ name: e.target.value })}
                    placeholder="e.g. @XERATH_V1 Close-up Shot or Officer Portplate"
                    className={cn(
                      'w-full px-3 py-2 text-xs rounded-lg border font-mono outline-none focus:border-[#D97706]',
                      isDark ? 'border-white/15 bg-black/60 text-white placeholder:text-stone-600' : 'border-black/15 bg-stone-50 text-stone-900 placeholder:text-stone-400'
                    )}
                  />
                </div>

                {/* Notes / Prompt Context */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                    Notes / Prompt Context (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={currentImportItem.prompt}
                    onChange={(e) => updateCurrentImportItem({ prompt: e.target.value })}
                    placeholder="Describe lighting, character traits, costume, or scene context..."
                    className={cn(
                      'w-full px-3 py-2 text-xs rounded-lg border font-mono outline-none resize-none focus:border-[#D97706]',
                      isDark ? 'border-white/15 bg-black/60 text-white placeholder:text-stone-600' : 'border-black/15 bg-stone-50 text-stone-900 placeholder:text-stone-400'
                    )}
                  />
                </div>
              </div>
            )}

            {/* Modal Footer */}
            <div
              className={cn(
                'flex items-center justify-between gap-2.5 px-5 py-3 border-t',
                isDark ? 'border-white/10 bg-[#16161A]' : 'border-black/10 bg-stone-50'
              )}
            >
              {/* Stepper buttons if multiple files */}
              {importQueue.length > 1 ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={currentImportIndex === 0 || isUploading}
                    onClick={() => setCurrentImportIndex((prev) => Math.max(0, prev - 1))}
                    className={cn(
                      'px-2.5 py-1 text-xs font-mono rounded border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
                      isDark ? 'border-white/15 text-stone-300 hover:bg-white/5' : 'border-black/15 text-stone-700 hover:bg-black/5'
                    )}
                  >
                    PREV
                  </button>
                  <button
                    type="button"
                    disabled={currentImportIndex === importQueue.length - 1 || isUploading}
                    onClick={() => setCurrentImportIndex((prev) => Math.min(importQueue.length - 1, prev + 1))}
                    className={cn(
                      'px-2.5 py-1 text-xs font-mono rounded border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
                      isDark ? 'border-white/15 text-stone-300 hover:bg-white/5' : 'border-black/15 text-stone-700 hover:bg-black/5'
                    )}
                  >
                    NEXT
                  </button>
                </div>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={handleCloseImportDialog}
                  className={cn(
                    'px-3.5 py-1.5 text-xs font-mono font-bold rounded-lg border transition-colors cursor-pointer',
                    isDark ? 'border-white/15 hover:bg-white/5 text-stone-300' : 'border-black/15 hover:bg-black/5 text-stone-700'
                  )}
                >
                  CANCEL
                </button>
                <button
                  type="button"
                  disabled={isUploading || importQueue.length === 0}
                  onClick={handleImportSubmit}
                  className="flex items-center gap-2 px-4 py-1.5 text-xs font-mono font-bold rounded-lg bg-[#D97706] text-black hover:bg-[#D97706]/90 transition-all shadow-md disabled:opacity-50 cursor-pointer"
                >
                  {isUploading ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      <span>
                        {uploadProgress
                          ? `UPLOADING (${uploadProgress.current}/${uploadProgress.total})...`
                          : 'IMPORTING...'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Check className="size-3.5" />
                      <span>
                        {importQueue.length > 1
                          ? `IMPORT ALL (${importQueue.length}) ASSETS`
                          : 'SAVE & TAG TO GALLERY'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Delete Item Confirmation Dialog */}
      {deleteItemTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setDeleteItemTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'w-full max-w-md rounded-2xl border p-5 sm:p-6 shadow-2xl animate-in zoom-in-95 duration-150 flex flex-col gap-4 font-sans',
              isDark ? 'border-white/10 bg-[#16161D] text-white' : 'border-black/10 bg-white text-stone-900'
            )}
          >
            <div className="flex items-start gap-3.5">
              <div className="size-11 rounded-xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-500 shrink-0">
                <Trash2 className="size-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-bold text-base tracking-tight leading-snug">
                  Delete {kind === 'image' ? 'Image' : 'Video'}
                </h3>
                <p className="text-xs text-stone-400 mt-1 leading-relaxed">
                  Are you sure you want to permanently delete this {kind}? It will be removed from your project storage and Bunny CDN.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteItemTarget(null)}
                className="p-1 text-stone-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            {deleteItemTarget.url && (
              <div
                className={cn(
                  'flex items-center gap-3 p-3 rounded-xl border',
                  isDark ? 'border-white/10 bg-black/40' : 'border-black/10 bg-stone-50'
                )}
              >
                <div className="size-12 rounded-lg overflow-hidden bg-black shrink-0 border border-inherit">
                  {kind === 'video' ? (
                    <video src={deleteItemTarget.url} className="size-full object-cover" muted />
                  ) : (
                    <img src={deleteItemTarget.url} alt="" className="size-full object-cover" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-xs truncate">{deleteItemTarget.name || 'Untitled'}</div>
                  <div className="flex items-center gap-2 mt-1">
                    {deleteItemTarget.tag && (
                      <span className="font-mono text-[10px] font-bold text-amber-400 bg-amber-500/15 px-1.5 py-0.5 rounded border border-amber-500/30">
                        @{deleteItemTarget.tag}
                      </span>
                    )}
                    {deleteItemTarget.folder && (
                      <span className="text-[10px] font-mono text-stone-400">
                        📁 {deleteItemTarget.folder}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-inherit">
              <button
                type="button"
                onClick={() => setDeleteItemTarget(null)}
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
                onClick={() => {
                  onDeleteMedia(deleteItemTarget.id)
                  onNotice(`Deleted ${kind}`)
                  setDeleteItemTarget(null)
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-500 text-white transition-all flex items-center gap-1.5 shadow-md shadow-red-950/40 cursor-pointer"
              >
                <Trash2 className="size-3.5" />
                <span>Delete Permanently</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Folder Confirmation Dialog */}
      {deleteFolderTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setDeleteFolderTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'w-full max-w-md rounded-2xl border p-5 sm:p-6 shadow-2xl animate-in zoom-in-95 duration-150 flex flex-col gap-4 font-sans',
              isDark ? 'border-white/10 bg-[#16161D] text-white' : 'border-black/10 bg-white text-stone-900'
            )}
          >
            <div className="flex items-start gap-3.5">
              <div className="size-11 rounded-xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-500 shrink-0">
                <Trash2 className="size-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-bold text-base tracking-tight leading-snug">
                  Delete Folder
                </h3>
                <p className="text-xs text-stone-400 mt-1 leading-relaxed">
                  Are you sure you want to delete the folder "{deleteFolderTarget}"?
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteFolderTarget(null)}
                className="p-1 text-stone-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-inherit">
              <button
                type="button"
                onClick={() => setDeleteFolderTarget(null)}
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
                onClick={() => {
                  if (onDeleteFolder) {
                    onDeleteFolder(deleteFolderTarget)
                    if (selectedFolder === deleteFolderTarget) setSelectedFolder('all')
                    onNotice(`Deleted folder "${deleteFolderTarget}"`)
                  }
                  setDeleteFolderTarget(null)
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-500 text-white transition-all flex items-center gap-1.5 shadow-md shadow-red-950/40 cursor-pointer"
              >
                <Trash2 className="size-3.5" />
                <span>Delete Folder</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
