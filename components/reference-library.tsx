'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useMutation } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { ConvexError } from 'convex/values'
import { AtSign, ImageUp, LoaderCircle, Search, Tag, Trash2, TriangleAlert, Undo2, Upload, X } from 'lucide-react'
import { api } from '@/convex/_generated/api'
import { MAX_REFERENCE_BYTES, normalizeTag, tagFromFilename } from '@/lib/reference-tags'
import { cn } from '@/lib/utils'

export type ReferenceItem = FunctionReturnType<typeof api.references.list>[number]
export type StudioTheme = 'dark' | 'light'

function palette(theme: StudioTheme) {
  const dark = theme === 'dark'
  return {
    dark,
    panel: dark ? 'border-white/10 bg-[#141416]' : 'border-black/10 bg-white',
    muted: dark ? 'text-[#A8A29E]' : 'text-[#57534E]',
    text: dark ? 'text-[#F4F0E9]' : 'text-[#0A0A0A]',
    input: dark
      ? 'border-white/15 bg-[#0A0A0A] text-[#F4F0E9] placeholder:text-stone-500'
      : 'border-black/15 bg-white text-[#0A0A0A] placeholder:text-stone-400',
    iconButton: dark
      ? 'text-stone-400 hover:bg-white/10 hover:text-[#F4F0E9]'
      : 'text-stone-600 hover:bg-black/5 hover:text-[#0A0A0A]',
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function errorMessage(err: unknown): string {
  if (err instanceof ConvexError) return typeof err.data === 'string' ? err.data : JSON.stringify(err.data)
  return err instanceof Error ? err.message : String(err)
}

function IconButton({
  label,
  onClick,
  disabled,
  danger,
  className,
  children,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  danger?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={cn(
        'rounded-md p-1 transition-colors disabled:opacity-40',
        danger && 'hover:!bg-red-500/15 hover:!text-red-500',
        className
      )}
    >
      {children}
    </button>
  )
}

/* ------------------------------------------------------------------ */
/* Sidebar: Convex reference library                                   */
/* ------------------------------------------------------------------ */

export function ReferenceLibraryPanel({
  theme,
  references,
  activeTags,
  missingTags,
  onRequestUpload,
  onInsertTag,
  onNotice,
}: {
  theme: StudioTheme
  references: ReferenceItem[] | undefined
  activeTags: Set<string>
  missingTags: string[]
  onRequestUpload: (presetTag?: string) => void
  onInsertTag: (tag: string) => void
  onNotice: (message: string) => void
}) {
  const p = palette(theme)
  const [filter, setFilter] = useState('')
  const [removingId, setRemovingId] = useState<string | null>(null)

  const visible = useMemo(() => {
    if (!references) return []
    const query = filter.trim().replace(/^@+/, '').toUpperCase()
    if (!query) return references
    return references.filter(
      (reference) => reference.tag.includes(query) || (reference.label ?? '').toUpperCase().includes(query)
    )
  }, [references, filter])

  async function handleRemove(reference: ReferenceItem) {
    if (!window.confirm(`Delete the @${reference.tag} tag mapping?${reference.source === 'generated' ? ' The generated Bunny image will remain in chat history.' : ''}`)) return
    setRemovingId(reference._id)
    try {
      const response = await fetch(`/api/references?id=${encodeURIComponent(reference._id)}`, { method: 'DELETE' })
      const data = await response.json().catch(() => null)
      if (!response.ok) throw new Error(data?.error || `Delete failed (HTTP ${response.status})`)
      onNotice(`Deleted @${reference.tag}${data?.mediaRetained ? ' · generated image retained' : ''}`)
    } catch (err) {
      onNotice(`Delete failed: ${errorMessage(err)}`)
    } finally {
      setRemovingId(null)
    }
  }

  return (
    <div className="space-y-3 font-mono">
      <button
        type="button"
        onClick={() => onRequestUpload()}
        className={cn(
          'flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-bold shadow-xs transition-all',
          p.dark
            ? 'border-white/15 bg-[#141416] text-[#F4F0E9] hover:border-[#D97706] hover:bg-[#D97706]/10 hover:text-[#D97706]'
            : 'border-black/15 bg-white text-[#0A0A0A] hover:border-[#D97706] hover:bg-[#D97706]/10 hover:text-[#D97706]'
        )}
      >
        <span className="flex items-center gap-1.5">
          <ImageUp className="size-3.5" aria-hidden="true" />+ ADD REFERENCES
        </span>
        <span className="text-[9px] opacity-70">IMAGES</span>
      </button>

      {missingTags.length > 0 && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-2">
          <div className="flex items-center gap-1 text-[9px] font-bold uppercase text-red-500">
            <TriangleAlert className="size-3" aria-hidden="true" />
            Missing in current script [{missingTags.length}]
          </div>
          <ul className="mt-1.5 flex flex-wrap gap-1">
            {missingTags.map((tag) => (
              <li key={tag}>
                <button
                  type="button"
                  onClick={() => onRequestUpload(tag)}
                  aria-label={`Upload a reference image for @${tag}`}
                  title={`Upload a reference image for @${tag}`}
                  className="flex items-center gap-1 rounded border border-dashed border-red-500/50 px-1.5 py-0.5 text-[10px] font-bold text-red-500 hover:bg-red-500/15"
                >
                  @{tag}
                  <Upload className="size-2.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <label className="relative block">
        <span className="sr-only">Filter references by tag or label</span>
        <Search className={cn('absolute left-2 top-1/2 size-3 -translate-y-1/2', p.muted)} aria-hidden="true" />
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter @tags"
          className={cn('w-full rounded-lg border py-1.5 pl-7 pr-2 text-[11px] outline-none focus:border-[#D97706]', p.input)}
        />
      </label>

      <div className={cn('flex items-center justify-between text-[10px] font-bold uppercase tracking-wider', p.muted)}>
        <span>REFERENCE LIBRARY</span>
        <span className="text-[#D97706]">[{references?.length ?? 0}]</span>
      </div>

      {references === undefined ? (
        <div className={cn('flex items-center gap-2 px-1 py-4 text-[10px]', p.muted)}>
          <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
          Loading references from Convex…
        </div>
      ) : references.length === 0 ? (
        <p className={cn('px-1 py-3 text-[10px] leading-relaxed', p.muted)}>
          No references yet. Upload images and name each one with the @TAG your scripts use (for example
          <span className="font-bold text-[#D97706]"> @XERATH_V1</span>). Pasted scripts then attach them automatically.
        </p>
      ) : visible.length === 0 ? (
        <p className={cn('px-1 py-3 text-[10px] italic', p.muted)}>No references match “{filter}”.</p>
      ) : (
        <ul className="space-y-1">
          {visible.map((reference) => {
            const active = activeTags.has(reference.tag)
            return (
              <li
                key={reference._id}
                className={cn(
                  'flex items-center gap-2 rounded-lg border p-1.5 shadow-xs',
                  active ? 'border-[#D97706] bg-[#D97706]/10' : p.panel
                )}
              >
                <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-black/40">
                  {reference.url ? (
                    <img
                      src={reference.url}
                      alt={`Reference image for @${reference.tag}`}
                      loading="lazy"
                      className="size-full object-cover"
                    />
                  ) : (
                    <ImageUp className="size-4 opacity-50" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div
                    className={cn('truncate text-[11px] font-bold', active ? 'text-[#D97706]' : p.text)}
                    title={`@${reference.tag}`}
                  >
                    @{reference.tag}
                  </div>
                  <div className={cn('truncate text-[9px]', p.muted)}>
                    {reference.label ? <span className="text-amber-500/90 font-medium">{reference.label} · </span> : ''}
                    {reference.provider.toUpperCase()} · {formatBytes(reference.size)}
                    {active ? ' · IN SCRIPT' : ''}
                  </div>
                </div>
                <div className="flex shrink-0 items-center">
                  <IconButton label={`Insert @${reference.tag} into prompt`} onClick={() => onInsertTag(reference.tag)} className={p.iconButton}>
                    <AtSign className="size-3" aria-hidden="true" />
                  </IconButton>
                  <IconButton label={`Replace image for @${reference.tag}`} onClick={() => onRequestUpload(reference.tag)} className={p.iconButton}>
                    <Upload className="size-3" aria-hidden="true" />
                  </IconButton>
                  <IconButton
                    label={`Delete @${reference.tag}`}
                    onClick={() => void handleRemove(reference)}
                    disabled={removingId === reference._id}
                    danger
                    className={p.iconButton}
                  >
                    {removingId === reference._id ? (
                      <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <Trash2 className="size-3" aria-hidden="true" />
                    )}
                  </IconButton>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Composer: @TAGs detected in the prompt, matched against Convex      */
/* ------------------------------------------------------------------ */

export function ScriptReferenceStrip({
  theme,
  tags,
  referencesByTag,
  loading,
  dismissedTags,
  overLimitTags,
  limitNote,
  onToggleDismiss,
  onRequestUpload,
}: {
  theme: StudioTheme
  tags: string[]
  referencesByTag: Map<string, ReferenceItem>
  loading: boolean
  dismissedTags: Set<string>
  overLimitTags: Set<string>
  limitNote: string | null
  onToggleDismiss: (tag: string) => void
  onRequestUpload: (tag: string) => void
}) {
  const p = palette(theme)
  const attached = tags.filter((tag) => referencesByTag.has(tag) && !dismissedTags.has(tag) && !overLimitTags.has(tag)).length
  const missing = tags.filter((tag) => !referencesByTag.has(tag)).length

  return (
    <div className={cn('border-b px-3 py-2 font-mono', p.dark ? 'border-white/10 bg-[#101012]/80' : 'border-black/10 bg-[#F4F0E9]/80')}>
      <div className="flex items-center justify-between gap-2 text-[9px] font-bold uppercase tracking-wide">
        <span className="flex items-center gap-1.5 text-[#D97706]">
          <AtSign className="size-3" aria-hidden="true" />
          Script references · Convex
        </span>
        <span className={p.muted} aria-live="polite">
          {loading ? 'Checking…' : `${attached} attached · ${missing} missing`}
        </span>
      </div>
      <ul className="mt-1.5 flex max-h-20 flex-wrap gap-1.5 overflow-y-auto" aria-label="Reference tags detected in the prompt">
        {loading ? (
          <li className={cn('flex items-center gap-1.5 text-[10px]', p.muted)}>
            <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
            Looking up {tags.length} @tag{tags.length === 1 ? '' : 's'} in Convex…
          </li>
        ) : (
          tags.map((tag) => {
            const reference = referencesByTag.get(tag)
            if (!reference) {
              return (
                <li key={tag}>
                  <button
                    type="button"
                    onClick={() => onRequestUpload(tag)}
                    aria-label={`No reference for @${tag}. Upload one`}
                    title={`No reference for @${tag} in Convex. Click to upload one.`}
                    className="flex items-center gap-1 rounded-md border border-dashed border-red-500/50 bg-red-500/10 px-1.5 py-0.5 text-[10px] font-bold text-red-500 hover:bg-red-500/20"
                  >
                    <TriangleAlert className="size-3" aria-hidden="true" />@{tag}
                    <Upload className="size-2.5 opacity-80" aria-hidden="true" />
                  </button>
                </li>
              )
            }
            const dismissed = dismissedTags.has(tag)
            const overLimit = !dismissed && overLimitTags.has(tag)
            return (
              <li
                key={tag}
                title={
                  dismissed
                    ? `@${tag} will not be sent`
                    : overLimit
                      ? `@${tag} is over the reference limit and will not be sent`
                      : `@${tag} will be sent as a reference image`
                }
                className={cn(
                  'flex items-center gap-1 rounded-md border py-0.5 pl-0.5 pr-1 text-[10px] font-bold',
                  dismissed
                    ? cn('border-transparent opacity-60', p.muted)
                    : overLimit
                      ? 'border-dashed border-amber-500/60 text-amber-500 opacity-80'
                      : 'border-[#D97706]/50 bg-[#D97706]/10 text-[#D97706]'
                )}
              >
                {reference.url ? (
                  <img src={reference.url} alt="" className="size-5 rounded object-cover" />
                ) : (
                  <span className="size-5 rounded bg-black/30" aria-hidden="true" />
                )}
                <span className={cn(dismissed && 'line-through')}>@{tag}</span>
                {overLimit && <span className="text-[8px] uppercase">over limit</span>}
                <button
                  type="button"
                  onClick={() => onToggleDismiss(tag)}
                  aria-label={dismissed ? `Send @${tag} again` : `Don't send @${tag}`}
                  title={dismissed ? `Send @${tag} again` : `Don't send @${tag}`}
                  className={cn('rounded p-0.5', p.iconButton)}
                >
                  {dismissed ? <Undo2 className="size-2.5" aria-hidden="true" /> : <X className="size-2.5" aria-hidden="true" />}
                </button>
              </li>
            )
          })
        )}
      </ul>
      {limitNote && <p className="mt-1 text-[9px] font-semibold text-amber-500">{limitNote}</p>}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Message cards: which @TAGs were sent / applied / missing            */
/* ------------------------------------------------------------------ */

export function ReferenceTagList({
  theme,
  label,
  tags,
  tone = 'default',
  referencesByTag,
  onPreviewImage,
}: {
  theme: StudioTheme
  label: string
  tags?: string[]
  tone?: 'default' | 'warning'
  referencesByTag?: Map<string, ReferenceItem>
  onPreviewImage?: (url: string, tag: string) => void
}) {
  if (!tags || tags.length === 0) return null
  const p = palette(theme)
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[9px]">
      <span className={cn('font-bold uppercase tracking-wider', tone === 'warning' ? 'text-amber-500' : p.muted)}>{label}</span>
      {tags.map((tag) => {
        const clean = tag.replace(/^@/, '')
        const ref = referencesByTag
          ? referencesByTag.get(clean) ||
            referencesByTag.get(clean.toUpperCase()) ||
            referencesByTag.get(clean.toLowerCase()) ||
            referencesByTag.get(clean.replace(/-/g, '_')) ||
            referencesByTag.get(clean.replace(/-/g, '_').toUpperCase()) ||
            referencesByTag.get(clean.replace(/_/g, '-')) ||
            referencesByTag.get(clean.replace(/_/g, '-').toUpperCase())
          : undefined
        const mediaUrl = ref?.url || (ref as any)?.dataUrl

        return (
          <span
            key={tag}
            onClick={() => {
              if (mediaUrl && onPreviewImage) {
                onPreviewImage(mediaUrl, tag)
              }
            }}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-bold transition-all select-none',
              mediaUrl && onPreviewImage ? 'cursor-pointer hover:scale-105 shadow-2xs' : '',
              tone === 'warning'
                ? 'border-amber-500/40 text-amber-500 bg-amber-500/10'
                : 'border-[#D97706]/40 text-[#D97706] bg-[#D97706]/10'
            )}
            title={mediaUrl ? `Click to preview @${tag} full size` : `@${tag}`}
          >
            {mediaUrl ? (
              <img
                src={mediaUrl}
                alt={tag}
                className="size-3.5 rounded object-cover border border-amber-400/50 shrink-0"
              />
            ) : null}
            <span>@{tag}</span>
          </span>
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Upload dialog: add or replace tagged reference images in Convex     */
/* ------------------------------------------------------------------ */

type UploadRow = {
  id: string
  file: File
  previewUrl: string
  tag: string
  label: string
  status: 'ready' | 'uploading' | 'done' | 'error'
  error?: string
}

function rowProblem(row: UploadRow, rows: UploadRow[]): string | null {
  const tag = normalizeTag(row.tag)
  if (!tag) return 'Tag must start with a letter and use 2–64 letters, digits, hyphens or _'
  if (!row.file.type.startsWith('image/')) return 'Only image files can be references'
  if (row.file.size > MAX_REFERENCE_BYTES) return 'Image must be 20 MB or smaller'
  if (rows.some((other) => other.id !== row.id && other.status !== 'done' && normalizeTag(other.tag) === tag)) {
    return 'Duplicate tag in this batch'
  }
  return null
}

export function ReferenceUploadDialog({
  theme,
  open,
  projectId,
  presetTag,
  existingTags,
  onClose,
  onUploaded,
}: {
  theme: StudioTheme
  open: boolean
  projectId?: string
  presetTag?: string
  existingTags: Set<string>
  onClose: () => void
  onUploaded: (tags: string[]) => void
}) {
  const p = palette(theme)
  const generateUploadUrl = useMutation(api.references.generateUploadUrl)
  const saveReference = useMutation(api.references.save)
  const saveBunnyReference = useMutation(api.references.saveBunny)
  const [rows, setRows] = useState<UploadRow[]>([])
  const [isUploading, setIsUploading] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [rejectedCount, setRejectedCount] = useState(0)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const rowsRef = useRef<UploadRow[]>(rows)
  rowsRef.current = rows

  // Focus on open; clear rows and release previews on close.
  useEffect(() => {
    if (open) {
      dialogRef.current?.focus()
      return
    }
    rowsRef.current.forEach((row) => URL.revokeObjectURL(row.previewUrl))
    setRows([])
    setRejectedCount(0)
    setIsUploading(false)
  }, [open])

  useEffect(() => () => rowsRef.current.forEach((row) => URL.revokeObjectURL(row.previewUrl)), [])

  if (!open) return null

  function addFiles(fileList: FileList | File[]) {
    const all = Array.from(fileList)
    const images = all.filter((file) => file.type.startsWith('image/'))
    setRejectedCount(all.length - images.length)
    if (images.length === 0) return
    let presetAvailable = Boolean(presetTag) && !rowsRef.current.some((row) => normalizeTag(row.tag) === presetTag)
    const added = images.map((file): UploadRow => {
      const tag = presetAvailable && presetTag ? presetTag : tagFromFilename(file.name)
      presetAvailable = false
      return { id: crypto.randomUUID(), file, previewUrl: URL.createObjectURL(file), tag, label: '', status: 'ready' }
    })
    setRows((prev) => [...prev, ...added])
  }

  function updateRow(id: string, patch: Partial<UploadRow>) {
    setRows((prev) => prev.map((row) => (row.id === id ? { ...row, ...patch } : row)))
  }

  function removeRow(id: string) {
    const row = rowsRef.current.find((item) => item.id === id)
    if (row) URL.revokeObjectURL(row.previewUrl)
    setRows((prev) => prev.filter((item) => item.id !== id))
  }

  const pending = rows.filter((row) => row.status === 'ready' || row.status === 'error')
  const hasProblems = pending.some((row) => rowProblem(row, rows) !== null)

  async function uploadAll() {
    if (pending.length === 0 || hasProblems) return
    setIsUploading(true)
    const saved: string[] = []
    let failed = 0
    for (const row of pending) {
      updateRow(row.id, { status: 'uploading', error: undefined })
      try {
        let savedTag = ''
        let bunnySuccess = false

        // 1. Primary path: Upload to Bunny CDN via /api/upload
        try {
          const formData = new FormData()
          formData.append('file', row.file)
          formData.append('mode', 'image')
          formData.append('chatId', 'references')
          // This dialog owns the Convex write below (it knows the real projectId), so
          // /api/upload must not also insert a reference row for the same file.
          formData.append('skipReferenceSync', 'true')

          const upRes = await fetch('/api/upload', {
            method: 'POST',
            body: formData,
          })
          const upData = await upRes.json()
          if (upRes.ok && upData.url && upData.bunnyPath) {
            const result = await saveBunnyReference({
              projectId,
              tag: row.tag,
              label: row.label.trim() || undefined,
              externalUrl: upData.url,
              bunnyPath: upData.bunnyPath,
              mimeType: row.file.type || 'image/png',
              size: row.file.size,
              source: 'upload',
            })
            savedTag = result.tag
            bunnySuccess = true
          }
        } catch (bunnyErr) {
          console.warn('Bunny reference upload attempt fallback notice:', bunnyErr)
        }

        // 2. Fallback path: Legacy Convex direct storage
        if (!bunnySuccess) {
          const uploadUrl = await generateUploadUrl()
          const response = await fetch(uploadUrl, {
            method: 'POST',
            headers: { 'Content-Type': row.file.type },
            body: row.file,
          })
          if (!response.ok) throw new Error(`Upload failed (HTTP ${response.status})`)
          const { storageId } = await response.json()
          const result = await saveReference({ projectId, tag: row.tag, label: row.label.trim() || undefined, storageId })
          savedTag = result.tag
        }

        saved.push(savedTag)
        updateRow(row.id, { status: 'done', tag: savedTag })
      } catch (err) {
        failed++
        updateRow(row.id, { status: 'error', error: errorMessage(err) })
      }
    }
    setIsUploading(false)
    if (saved.length > 0) onUploaded(saved)
    if (failed === 0) onClose()
  }

  const requestClose = () => {
    if (!isUploading) onClose()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={requestClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="reference-upload-title"
        aria-describedby="reference-upload-description"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            requestClose()
          }
        }}
        onPaste={(e) => {
          const files = Array.from(e.clipboardData.files).filter((file) => file.type.startsWith('image/'))
          if (files.length > 0) {
            e.preventDefault()
            e.stopPropagation()
            addFiles(files)
          }
        }}
        className={cn(
          'flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border-2 font-mono shadow-2xl outline-none',
          p.dark ? 'border-white/20 bg-[#121214] text-[#F4F0E9]' : 'border-black/20 bg-white text-[#0A0A0A]'
        )}
      >
        <div className={cn('flex items-start justify-between gap-3 border-b px-4 py-3', p.dark ? 'border-white/10' : 'border-black/10')}>
          <div>
            <h2 id="reference-upload-title" className="text-xs font-black tracking-wide text-[#D97706]">
              {presetTag ? `ADD REFERENCE FOR @${presetTag}` : 'ADD REFERENCE IMAGES'}
            </h2>
            <p id="reference-upload-description" className={cn('mt-0.5 text-[10px] leading-relaxed', p.muted)}>
              Name each image with the @TAG your scripts use. Any pasted script that mentions the tag attaches the image
              automatically. Re-using a tag replaces its image.
            </p>
          </div>
          <IconButton label="Close" onClick={requestClose} disabled={isUploading} className={p.iconButton}>
            <X className="size-4" aria-hidden="true" />
          </IconButton>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setIsDragging(true)
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setIsDragging(false)
              addFiles(e.dataTransfer.files)
            }}
            className={cn(
              'flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-5 text-center text-[11px] transition-colors',
              isDragging ? 'border-[#D97706] bg-[#D97706]/10 text-[#D97706]' : p.dark ? 'border-white/15' : 'border-black/15'
            )}
          >
            <ImageUp className="size-6 text-[#D97706]" aria-hidden="true" />
            <span className="font-bold">Drop images here, paste with Ctrl+V, or</span>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rounded-md bg-[#D97706] px-3 py-1 text-[11px] font-black text-[#0A0A0A] hover:bg-[#F59E0B]"
            >
              CHOOSE FILES
            </button>
            <span className={cn('text-[9px]', p.muted)}>Images only · max 20 MB each</span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) addFiles(e.target.files)
                e.target.value = ''
              }}
            />
          </div>

          {rejectedCount > 0 && (
            <p className="text-[10px] font-semibold text-amber-500" role="status">
              Skipped {rejectedCount} non-image file{rejectedCount === 1 ? '' : 's'}.
            </p>
          )}

          {rows.length > 0 && (
            <ul className="space-y-2">
              {rows.map((row) => {
                const problem = row.status === 'done' ? null : rowProblem(row, rows)
                const canonical = normalizeTag(row.tag)
                const replaces = canonical !== null && existingTags.has(canonical) && row.status !== 'done'
                const locked = row.status === 'uploading' || row.status === 'done' || isUploading
                const tagInputId = `ref-tag-${row.id}`
                const labelInputId = `ref-label-${row.id}`
                return (
                  <li key={row.id} className={cn('flex gap-3 rounded-xl border p-2.5', p.panel)}>
                    <img src={row.previewUrl} alt={`Preview of ${row.file.name}`} className="size-16 shrink-0 rounded-lg bg-black/40 object-cover" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className={cn('truncate text-[10px]', p.muted)} title={row.file.name}>
                        {row.file.name} · {formatBytes(row.file.size)}
                      </div>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        <div>
                          <label htmlFor={tagInputId} className={cn('mb-0.5 block text-[9px] font-bold uppercase', p.muted)}>
                            @Tag
                          </label>
                          <input
                            id={tagInputId}
                            value={row.tag}
                            disabled={locked}
                            onChange={(e) => updateRow(row.id, { tag: e.target.value, status: row.status === 'error' ? 'ready' : row.status })}
                            onBlur={() => updateRow(row.id, { tag: normalizeTag(row.tag) ?? row.tag })}
                            aria-invalid={problem !== null}
                            className={cn(
                              'w-full rounded-md border px-2 py-1 text-[11px] font-bold uppercase outline-none focus:border-[#D97706] disabled:opacity-60',
                              p.input,
                              problem && 'border-red-500/70'
                            )}
                          />
                        </div>
                        <div>
                          <label htmlFor={labelInputId} className={cn('mb-0.5 flex items-center justify-between text-[9px] font-bold uppercase', p.muted)}>
                            <span>Description</span>
                            <span className={cn(p.muted, 'font-normal')}>(optional)</span>
                          </label>
                          <input
                            id={labelInputId}
                            value={row.label}
                            disabled={locked}
                            maxLength={500}
                            placeholder="e.g. Young warrior in gold armor (optional)"
                            onChange={(e) => updateRow(row.id, { label: e.target.value })}
                            className={cn(
                              'w-full rounded-md border px-2 py-1 text-[11px] outline-none focus:border-[#D97706] disabled:opacity-60',
                              p.input
                            )}
                          />
                        </div>
                      </div>
                      <div className="flex min-h-4 items-center gap-1.5 text-[9px] font-semibold">
                        {row.status === 'uploading' && (
                          <span className="flex items-center gap-1 text-[#D97706]">
                            <LoaderCircle className="size-3 animate-spin" aria-hidden="true" /> Uploading to Convex…
                          </span>
                        )}
                        {row.status === 'done' && <span className="text-emerald-500">✓ Saved as @{row.tag}</span>}
                        {row.status === 'error' && <span className="text-red-500">{row.error}</span>}
                        {row.status === 'ready' && problem && <span className="text-red-500">{problem}</span>}
                        {row.status === 'ready' && !problem && replaces && (
                          <span className="text-amber-500">Replaces the existing @{canonical} image</span>
                        )}
                      </div>
                    </div>
                    {!locked && (
                      <IconButton label={`Remove ${row.file.name}`} onClick={() => removeRow(row.id)} className={cn('self-start', p.iconButton)}>
                        <X className="size-3.5" aria-hidden="true" />
                      </IconButton>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <div className={cn('flex items-center justify-between gap-3 border-t px-4 py-3', p.dark ? 'border-white/10 bg-[#101012]' : 'border-black/10 bg-[#F4F0E9]')}>
          <span className={cn('text-[10px]', p.muted)}>
            {rows.length === 0 ? 'No images selected' : `${pending.length} ready · ${rows.length - pending.length} saved`}
          </span>
          <button
            type="button"
            onClick={() => void uploadAll()}
            disabled={pending.length === 0 || hasProblems || isUploading}
            className="flex items-center gap-1.5 rounded-lg bg-[#D97706] px-4 py-1.5 text-xs font-black text-[#0A0A0A] shadow-xs transition-all hover:bg-[#F59E0B] disabled:opacity-30"
          >
            {isUploading ? (
              <>
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> SAVING…
              </>
            ) : (
              <>
                <Upload className="size-3.5" aria-hidden="true" /> SAVE {pending.length || ''} TO CONVEX
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}



/* ------------------------------------------------------------------ */
/* Generated image card: save its Bunny object as a reusable @TAG      */
/* ------------------------------------------------------------------ */

export function GeneratedImageTagDialog({
  theme,
  open,
  projectId,
  imageUrl,
  initialLabel,
  existingTags,
  onClose,
  onSaved,
}: {
  theme: StudioTheme
  open: boolean
  projectId?: string
  imageUrl?: string
  initialLabel?: string
  existingTags: Set<string>
  onClose: () => void
  onSaved: (result: { tag: string; url: string; replaced: boolean }) => void
}) {
  const p = palette(theme)
  const [tag, setTag] = useState('')
  const [label, setLabel] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    setTag('')
    setLabel(initialLabel?.slice(0, 500) ?? '')
    setError(null)
    setSaving(false)
    requestAnimationFrame(() => dialogRef.current?.focus())
  }, [open, initialLabel, imageUrl])

  if (!open || !imageUrl) return null
  const canonicalTag = normalizeTag(tag)
  const replaces = canonicalTag ? existingTags.has(canonicalTag) : false

  async function save() {
    if (!canonicalTag || saving || !imageUrl) return
    setSaving(true)
    setError(null)
    try {
      const response = await fetch('/api/references', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, tag: canonicalTag, label: label.trim() || undefined, sourceUrl: imageUrl }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) throw new Error(data?.error || `Save failed (HTTP ${response.status})`)
      onSaved({ tag: data.tag, url: data.url, replaced: Boolean(data.replaced) })
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs" onClick={() => !saving && onClose()}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="generated-tag-title"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !saving) onClose()
          if (event.key === 'Enter' && canonicalTag && !saving) void save()
        }}
        className={cn(
          'w-full max-w-lg overflow-hidden rounded-2xl border-2 font-mono shadow-2xl outline-none',
          p.dark ? 'border-white/20 bg-[#121214] text-[#F4F0E9]' : 'border-black/20 bg-white text-[#0A0A0A]'
        )}
      >
        <div className={cn('flex items-start justify-between border-b px-4 py-3', p.dark ? 'border-white/10' : 'border-black/10')}>
          <div>
            <h2 id="generated-tag-title" className="flex items-center gap-1.5 text-xs font-black text-[#D97706]">
              <Tag className="size-3.5" aria-hidden="true" /> SAVE GENERATED IMAGE AS @TAG
            </h2>
            <p className={cn('mt-1 text-[10px]', p.muted)}>
              The Bunny image stays archived. Convex stores this tag and supplies the image whenever a video prompt mentions it.
            </p>
          </div>
          <IconButton label="Close" onClick={onClose} disabled={saving} className={p.iconButton}>
            <X className="size-4" aria-hidden="true" />
          </IconButton>
        </div>

        <div className="space-y-4 p-4">
          <div className="flex justify-center overflow-hidden rounded-xl border border-white/10 bg-black">
            <img src={imageUrl} alt="Generated image to tag" className="max-h-56 w-auto max-w-full object-contain" />
          </div>

          <div>
            <label htmlFor="generated-reference-tag" className={cn('mb-1 block text-[10px] font-bold uppercase', p.muted)}>
              Reference @TAG
            </label>
            <div className="relative">
              <AtSign className={cn('absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2', p.muted)} aria-hidden="true" />
              <input
                id="generated-reference-tag"
                autoFocus
                value={tag}
                onChange={(event) => setTag(event.target.value)}
                onBlur={() => canonicalTag && setTag(canonicalTag)}
                disabled={saving}
                placeholder="XERATH_V1"
                aria-invalid={tag.length > 0 && !canonicalTag}
                className={cn(
                  'w-full rounded-lg border py-2 pl-8 pr-3 text-sm font-black uppercase outline-none focus:border-[#D97706] disabled:opacity-60',
                  p.input,
                  tag.length > 0 && !canonicalTag && 'border-red-500'
                )}
              />
            </div>
            {tag && !canonicalTag && <p className="mt-1 text-[9px] text-red-500">Start with a letter; use 2–64 letters, numbers or underscores.</p>}
            {replaces && <p className="mt-1 text-[9px] font-semibold text-amber-500">This replaces the image currently assigned to @{canonicalTag}.</p>}
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label htmlFor="generated-reference-label" className={cn('block text-[10px] font-bold uppercase', p.muted)}>
                Description <span className={cn(p.muted, 'font-normal')}>(optional)</span>
              </label>
              <span className={cn('text-[9px]', p.muted, label.length >= 500 && 'text-amber-500 font-bold')}>{label.length}/500</span>
            </div>
            <textarea
              id="generated-reference-label"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              disabled={saving}
              rows={2}
              maxLength={500}
              placeholder="e.g. A futuristic robot with cyan glowing visor, battle-worn steel armor (optional)"
              className={cn('w-full rounded-lg border px-3 py-2 text-xs outline-none focus:border-[#D97706] disabled:opacity-60 resize-none', p.input)}
            />
            <p className={cn('mt-1 text-[9px] leading-tight', p.muted)}>
              Optional visual feature description to help Gemini Omni anchor character appearance and style details.
            </p>
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-2.5 text-[10px] leading-relaxed text-red-500">
              {error}
            </div>
          )}
        </div>

        <div className={cn('flex items-center justify-between border-t px-4 py-3', p.dark ? 'border-white/10 bg-[#101012]' : 'border-black/10 bg-[#F4F0E9]')}>
          <span className={cn('text-[9px]', p.muted)}>BUNNY IMAGE → CONVEX TAG → OMNI INPUT</span>
          <button
            type="button"
            onClick={() => void save()}
            disabled={!canonicalTag || saving}
            className="flex items-center gap-1.5 rounded-lg bg-[#D97706] px-4 py-1.5 text-xs font-black text-[#0A0A0A] hover:bg-[#F59E0B] disabled:opacity-30"
          >
            {saving ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : <Tag className="size-3.5" aria-hidden="true" />}
            {saving ? 'SAVING…' : replaces ? 'REPLACE @TAG' : 'SAVE @TAG'}
          </button>
        </div>
      </div>
    </div>
  )
}
