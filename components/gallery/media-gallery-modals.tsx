'use client'

import { Check, ChevronLeft, ChevronRight, Folder, Layers, Loader2, Tag, Trash2, Upload, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { ProjectMediaItem } from '@/components/project-types'
import type { StudioTheme } from '@/components/reference-library'

export interface ImportItemState {
  id: string
  file: File
  previewUrl: string
  tag: string
  name: string
  prompt: string
  folder: string
}

export function GalleryImportModal({
  theme,
  kind,
  projectName,
  open,
  importQueue,
  currentImportIndex,
  setCurrentImportIndex,
  projectFolders,
  availableTags,
  batchCustomFolder,
  setBatchCustomFolder,
  isUploading,
  uploadProgress,
  onClose,
  onUpdateCurrentItem,
  onApplyFolderToAll,
  onRemoveItemFromQueue,
  onSubmit,
}: {
  theme: StudioTheme
  kind: 'image' | 'video'
  projectName: string
  open: boolean
  importQueue: ImportItemState[]
  currentImportIndex: number
  setCurrentImportIndex: React.Dispatch<React.SetStateAction<number>>
  projectFolders: string[]
  availableTags?: string[]
  batchCustomFolder: string
  setBatchCustomFolder: (val: string) => void
  isUploading: boolean
  uploadProgress: { current: number; total: number } | null
  onClose: () => void
  onUpdateCurrentItem: (updates: Partial<ImportItemState>) => void
  onApplyFolderToAll: (folderName: string) => void
  onRemoveItemFromQueue: (index: number) => void
  onSubmit: () => void
}) {
  if (!open) return null
  const isDark = theme === 'dark'
  const currentImportItem = importQueue[currentImportIndex] as ImportItemState | undefined

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200"
      onClick={() => {
        if (!isUploading) onClose()
      }}
    >
      <div
        className={cn(
          'relative w-full max-w-xl rounded-2xl border shadow-2xl overflow-hidden font-mono text-xs animate-in zoom-in-95 duration-150',
          isDark ? 'bg-[#121215] border-white/15 text-stone-200' : 'bg-white border-black/15 text-stone-800'
        )}
        onClick={(e) => e.stopPropagation()}
      >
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
            onClick={onClose}
            className={cn(
              'p-1.5 rounded-lg border transition-colors cursor-pointer shrink-0',
              isDark ? 'border-white/10 hover:bg-white/10 text-stone-400' : 'border-black/10 hover:bg-black/10 text-stone-600'
            )}
          >
            <X className="size-4" />
          </button>
        </div>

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
                <span className="text-stone-400 truncate max-w-[220px]">{currentImportItem?.file.name}</span>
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
                      <video src={item.previewUrl} preload="metadata" className="size-full object-cover pointer-events-none" />
                    ) : (
                      <img src={item.previewUrl} alt={item.name} decoding="async" className="size-full object-cover pointer-events-none" />
                    )}
                    <span className="absolute bottom-0 inset-x-0 bg-black/75 text-[9px] text-center text-white truncate px-0.5 font-bold">
                      {item.tag ? `@${item.tag}` : `${idx + 1}`}
                    </span>
                    {!isUploading && importQueue.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onRemoveItemFromQueue(idx)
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

        {currentImportItem && (
          <div className="p-5 space-y-4 max-h-[60vh] overflow-y-auto">
            <div className="relative rounded-xl overflow-hidden border border-white/10 bg-black/80 flex items-center justify-center max-h-52">
              {currentImportItem.file.type.startsWith('video/') || kind === 'video' ? (
                <video src={currentImportItem.previewUrl} controls preload="metadata" className="max-h-48 w-full object-contain" />
              ) : (
                <img src={currentImportItem.previewUrl} alt="Preview" decoding="async" className="max-h-48 w-full object-contain" />
              )}
              <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/80 text-[10px] text-stone-300 font-mono backdrop-blur-xs border border-white/10 flex items-center gap-1.5">
                <span className="truncate max-w-[260px]">{currentImportItem.file.name}</span>
                <span className="text-stone-500">•</span>
                <span>{(currentImportItem.file.size / (1024 * 1024)).toFixed(2)} MB</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold uppercase tracking-wider text-amber-500 flex items-center gap-1.5">
                  <Folder className="size-3" />
                  Folder Destination
                </label>
                {importQueue.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onApplyFolderToAll(currentImportItem.folder)}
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
                    onUpdateCurrentItem({ folder: e.target.value })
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
                    <option key={f} value={f}>
                      📁 {f}
                    </option>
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
                      isDark
                        ? 'border-white/15 bg-black/60 text-white placeholder:text-stone-600'
                        : 'border-black/15 bg-stone-50 text-stone-900 placeholder:text-stone-400'
                    )}
                  />
                )}
              </div>
            </div>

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
                    onUpdateCurrentItem({
                      tag: clean,
                      name:
                        !currentImportItem.name || currentImportItem.name.startsWith('@')
                          ? clean
                            ? `@${clean}`
                            : ''
                          : currentImportItem.name,
                    })
                  }}
                  placeholder="XERATH_V1, OFFICER_V1, KAEL_V1..."
                  className={cn(
                    'w-full pl-8 pr-3 py-2 text-xs rounded-lg border font-mono outline-none uppercase font-bold focus:border-[#D97706]',
                    isDark
                      ? 'border-white/15 bg-black/60 text-white placeholder:text-stone-600'
                      : 'border-black/15 bg-stone-50 text-stone-900 placeholder:text-stone-400'
                  )}
                />
              </div>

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
                            onUpdateCurrentItem({
                              tag,
                              name:
                                !currentImportItem.name || currentImportItem.name.startsWith('@')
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

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                Asset Name / Label
              </label>
              <input
                type="text"
                value={currentImportItem.name}
                onChange={(e) => onUpdateCurrentItem({ name: e.target.value })}
                placeholder="e.g. @XERATH_V1 Close-up Shot or Officer Portplate"
                className={cn(
                  'w-full px-3 py-2 text-xs rounded-lg border font-mono outline-none focus:border-[#D97706]',
                  isDark
                    ? 'border-white/15 bg-black/60 text-white placeholder:text-stone-600'
                    : 'border-black/15 bg-stone-50 text-stone-900 placeholder:text-stone-400'
                )}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                Notes / Prompt Context (Optional)
              </label>
              <textarea
                rows={2}
                value={currentImportItem.prompt}
                onChange={(e) => onUpdateCurrentItem({ prompt: e.target.value })}
                placeholder="Describe lighting, character traits, costume, or scene context..."
                className={cn(
                  'w-full px-3 py-2 text-xs rounded-lg border font-mono outline-none resize-none focus:border-[#D97706]',
                  isDark
                    ? 'border-white/15 bg-black/60 text-white placeholder:text-stone-600'
                    : 'border-black/15 bg-stone-50 text-stone-900 placeholder:text-stone-400'
                )}
              />
            </div>
          </div>
        )}

        <div
          className={cn(
            'flex items-center justify-between gap-2.5 px-5 py-3 border-t',
            isDark ? 'border-white/10 bg-[#16161A]' : 'border-black/10 bg-stone-50'
          )}
        >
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
              onClick={onClose}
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
              onClick={onSubmit}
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
  )
}

export function GalleryDeleteItemModal({
  theme,
  kind,
  deleteItemTarget,
  onClose,
  onConfirm,
}: {
  theme: StudioTheme
  kind: 'image' | 'video'
  deleteItemTarget: ProjectMediaItem | null
  onClose: () => void
  onConfirm: () => void
}) {
  if (!deleteItemTarget) return null
  const isDark = theme === 'dark'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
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
              Are you sure you want to permanently delete this {kind}? It will be removed from your project storage and
              Bunny CDN.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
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
                <video src={deleteItemTarget.url} preload="metadata" className="size-full object-cover" muted />
              ) : (
                <img src={deleteItemTarget.url} alt="" decoding="async" className="size-full object-cover" />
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
                  <span className="text-[10px] font-mono text-stone-400">📁 {deleteItemTarget.folder}</span>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-inherit">
          <button
            type="button"
            onClick={onClose}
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
            onClick={onConfirm}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-500 text-white transition-all flex items-center gap-1.5 shadow-md shadow-red-950/40 cursor-pointer"
          >
            <Trash2 className="size-3.5" />
            <span>Delete Permanently</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export function GalleryDeleteFolderModal({
  theme,
  deleteFolderTarget,
  onClose,
  onConfirm,
}: {
  theme: StudioTheme
  deleteFolderTarget: string | null
  onClose: () => void
  onConfirm: () => void
}) {
  if (!deleteFolderTarget) return null
  const isDark = theme === 'dark'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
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
            <h3 className="font-bold text-base tracking-tight leading-snug">Delete Folder</h3>
            <p className="text-xs text-stone-400 mt-1 leading-relaxed">
              Are you sure you want to delete the folder "{deleteFolderTarget}"?
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-stone-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-inherit">
          <button
            type="button"
            onClick={onClose}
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
            onClick={onConfirm}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-500 text-white transition-all flex items-center gap-1.5 shadow-md shadow-red-950/40 cursor-pointer"
          >
            <Trash2 className="size-3.5" />
            <span>Delete Folder</span>
          </button>
        </div>
      </div>
    </div>
  )
}
