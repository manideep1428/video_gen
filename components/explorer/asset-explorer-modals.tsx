'use client'

import { Check, Folder, Loader2, RotateCcw, Tag, Trash2, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { StudioTheme } from '@/components/reference-library'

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

export function AssetImportModal({
  theme,
  open,
  importQueue,
  folders,
  availableTags,
  batchFolder,
  isUploading,
  uploadProgress,
  onClose,
  onApplyBatchFolder,
  onResetAllTagsToFilenames,
  onClearAllTags,
  onUpdateQueueItem,
  onRemoveQueueItem,
  onExecuteImport,
}: {
  theme: StudioTheme
  open: boolean
  importQueue: AssetImportQueueItem[]
  folders: string[]
  availableTags: string[]
  batchFolder: string
  isUploading: boolean
  uploadProgress: { current: number; total: number } | null
  onClose: () => void
  onApplyBatchFolder: (folderName: string) => void
  onResetAllTagsToFilenames: () => void
  onClearAllTags: () => void
  onUpdateQueueItem: (id: string, updates: Partial<AssetImportQueueItem>) => void
  onRemoveQueueItem: (id: string) => void
  onExecuteImport: () => void
}) {
  if (!open || importQueue.length === 0) return null
  const isDark = theme === 'dark'

  return (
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
            onClick={onClose}
            className={cn(
              'p-1.5 rounded-lg border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
              isDark
                ? 'border-white/10 text-stone-400 hover:text-white hover:bg-white/5'
                : 'border-black/10 text-stone-600 hover:text-black hover:bg-black/5'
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
              onChange={(e) => onApplyBatchFolder(e.target.value)}
              className={cn(
                'px-2.5 py-1 rounded-lg border text-xs font-mono outline-none cursor-pointer focus:border-amber-500',
                isDark ? 'border-white/15 bg-black/60 text-white' : 'border-black/15 bg-white text-stone-900'
              )}
            >
              <option value="">📁 (No Folder / Root)</option>
              {folders.map((f) => (
                <option key={f} value={f}>
                  📁 {f}
                </option>
              ))}
            </select>
            {importQueue.length > 1 && <span className="text-[10px] opacity-60 hidden sm:inline">(applied to all)</span>}
          </div>

          {importQueue.length > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onResetAllTagsToFilenames}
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
                onClick={onClearAllTags}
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
                <div className="relative size-16 sm:size-18 rounded-lg overflow-hidden border border-white/10 bg-black/60 shrink-0 flex items-center justify-center">
                  {isVid ? (
                    <video src={item.previewUrl} preload="metadata" className="size-full object-cover" />
                  ) : (
                    <img src={item.previewUrl} alt="" decoding="async" className="size-full object-cover" />
                  )}
                  <span className="absolute bottom-1 right-1 px-1 py-0.2 rounded bg-black/80 font-mono text-[8px] font-bold text-stone-300">
                    {isVid ? 'VID' : 'IMG'}
                  </span>
                </div>

                <div className="flex-1 min-w-0 space-y-2 w-full">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold truncate max-w-[280px]" title={item.file.name}>
                      {item.file.name}
                    </span>
                    <span className="text-[10px] font-mono opacity-50 shrink-0">
                      {(item.file.size / (1024 * 1024)).toFixed(2)} MB
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-amber-500 flex items-center justify-between">
                        <span>Reference Tag (@TAG)</span>
                        {item.tag && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateQueueItem(item.id, { tag: '', name: item.file.name.replace(/\.[^/.]+$/, '') })
                            }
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
                            onUpdateQueueItem(item.id, {
                              tag: clean,
                              name:
                                !item.name || item.name.startsWith('@')
                                  ? clean
                                    ? `@${clean}`
                                    : item.file.name.replace(/\.[^/.]+$/, '')
                                  : item.name,
                            })
                          }}
                          placeholder="TAG_NAME (e.g. XERATH_V1)"
                          className={cn(
                            'w-full pl-7 pr-2.5 py-1.5 text-xs font-mono font-bold uppercase rounded-lg border outline-none focus:border-amber-500',
                            isDark
                              ? 'border-white/15 bg-black/50 text-white placeholder:text-stone-600'
                              : 'border-black/15 bg-stone-50 text-stone-900 placeholder:text-stone-400'
                          )}
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase tracking-wider opacity-60">Folder</label>
                      <select
                        value={item.folder}
                        onChange={(e) => onUpdateQueueItem(item.id, { folder: e.target.value })}
                        className={cn(
                          'w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border outline-none cursor-pointer focus:border-amber-500',
                          isDark ? 'border-white/15 bg-black/50 text-white' : 'border-black/15 bg-stone-50 text-stone-900'
                        )}
                      >
                        <option value="">📁 (No Folder / Root)</option>
                        {folders.map((f) => (
                          <option key={f} value={f}>
                            📁 {f}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {availableTags && availableTags.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto pt-0.5">
                      <span className="text-[9px] font-mono opacity-50 shrink-0">Tags:</span>
                      {availableTags.slice(0, 6).map((tg) => (
                        <button
                          key={tg}
                          type="button"
                          onClick={() => onUpdateQueueItem(item.id, { tag: tg, name: `@${tg}` })}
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

                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => onRemoveQueueItem(item.id)}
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
                <span>
                  Uploading {uploadProgress.current} of {uploadProgress.total}...
                </span>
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
              onClick={onClose}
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
              onClick={onExecuteImport}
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
                    {importQueue.length === 1 ? 'Import Asset' : `Import All (${importQueue.length}) Assets`}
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

export function AssetDeleteModal({
  theme,
  deleteTarget,
  onClose,
  onConfirm,
}: {
  theme: StudioTheme
  deleteTarget: DeleteTarget | null
  onClose: () => void
  onConfirm: () => void
}) {
  if (!deleteTarget) return null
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
                  : 'Are you sure you want to permanently delete this asset? It will be removed from your project media library and Bunny CDN.'}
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
                  <video src={deleteTarget.url} preload="metadata" className="size-full object-cover" muted />
                ) : (
                  <img src={deleteTarget.url} alt="" decoding="async" className="size-full object-cover" />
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
                {deleteTarget.folder && <span className="text-[10px] font-mono text-stone-400">📁 {deleteTarget.folder}</span>}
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
