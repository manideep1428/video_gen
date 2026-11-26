'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { useConvex, useMutation, useQuery } from 'convex/react'
import { api } from '@/convex/_generated/api'
import {
  extractTags,
  inferMediaMimeType,
  isVideoMedia,
  MAX_VIDEOS_PER_REQUEST,
  normalizeTag,
  referenceLimit,
  type PrimaryMediaKind,
} from '@/lib/reference-tags'
import {
  MAX_SOURCE_VIDEO_BYTES,
  getMaxSourceVideoSeconds,
  validateSourceVideoDuration,
} from '@/lib/video-limits'
import { type ReferenceItem } from '@/components/reference-library'
import { ProjectHeader, type ViewTab } from '@/components/project-header'
import {
  type Project,
  type ProjectMediaItem,
  type LocalSavedChat,
  DEFAULT_PROJECTS,
  loadProjectsFromStorage,
  saveProjectsToStorage,
  loadActiveProjectId,
  saveActiveProjectId,
  loadProjectMediaFromStorage,
  addProjectMediaItem,
  addProjectMediaItems,
  updateProjectMediaItem,
  deleteProjectMediaItem,
  loadProjectFolders,
  addProjectFolder,
  deleteProjectFolder,
  loadSavedChatsFromStorage,
  saveLocalChatSummary,
  deleteLocalChatSummary,
  renameLocalChatSummary,
} from '@/components/project-types'
import {
  findSystemPreset,
  loadCustomRulesFromStorage,
  saveCustomRulesToStorage,
  type CustomRule,
} from '@/lib/system-presets'
import {
  type Mode,
  type VideoResolution,
  type VideoTask,
  type ImageSize,
  type ThinkingLevel,
  type AspectRatio,
  type OutputCount,
  type Model,
  type MediaAttachment,
  type ParallelTakeProgress,
  type Message,
  type HoveredTagPreview,
  type ModalMediaState,
  INTERPOLATION_DEFAULT_PROMPT,
  models,
  STYLE_PRESETS,
  getVideoAspectRatioClass,
  responseReferenceTags,
  getReferenceTag,
  hasReferenceTag,
  probeVideoDuration,
  captureVideoLastFrame,
} from '@/components/studio/studio-types'
import { StudioSidebar } from '@/components/studio/studio-sidebar'
import {
  StudioEmptyHero,
  StudioLoadingCard,
  StudioMessageCard,
} from '@/components/studio/studio-message-card'
import { StudioComposer } from '@/components/studio/studio-composer'
import {
  StudioLightbox,
  StudioToast,
  HoveredTagTooltip,
} from '@/components/studio/studio-lightbox'
import {
  copyImageBlobOrUrlToClipboard,
  formatMessagesForPersistence,
  restoreSavedMessages,
  syncBunnyProjectAssets,
} from '@/components/studio/studio-actions'
import { cn } from '@/lib/utils'

// Re-export types and helpers for external consumers and tests
export {
  isVideoMedia,
  getVideoAspectRatioClass,
  models,
  type Mode,
  type VideoResolution,
  type VideoTask,
  type ImageSize,
  type ThinkingLevel,
  type AspectRatio,
  type OutputCount,
  type Model,
  type MediaAttachment,
  type ParallelTakeProgress,
  type Message,
}

// Lazy-load secondary views & dialogs so the initial Studio route loads fast
const ProjectMediaGallery = dynamic(
  () => import('@/components/project-media-gallery').then((m) => m.ProjectMediaGallery),
  { ssr: false }
)
const ProjectAssetsExplorer = dynamic(
  () => import('@/components/project-assets-explorer').then((m) => m.ProjectAssetsExplorer),
  { ssr: false }
)
const ReferenceUploadDialog = dynamic(
  () => import('@/components/reference-library').then((m) => m.ReferenceUploadDialog),
  { ssr: false }
)
const GeneratedImageTagDialog = dynamic(
  () => import('@/components/reference-library').then((m) => m.GeneratedImageTagDialog),
  { ssr: false }
)
const ThemeDialog = dynamic(
  () => import('@/components/theme-dialog').then((m) => m.ThemeDialog),
  { ssr: false }
)
const SystemRulesModal = dynamic(
  () => import('@/components/system-rules-modal').then((m) => m.SystemRulesModal),
  { ssr: false }
)
const StudioInspector = dynamic(
  () => import('@/components/studio/studio-inspector').then((m) => m.StudioInspector),
  { ssr: false }
)

const starterMessages: Message[] = []

export default function Page() {
  const [mounted, setMounted] = useState(false)
  const [chatId, setChatId] = useState<string>('session-init')
  const [mode, setMode] = useState<Mode>('image')
  const [model, setModel] = useState<Model>(models[0])
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('1:1')
  const [selectedStyle, setSelectedStyle] = useState<string | null>(null)
  const [prompt, setPrompt] = useState('')
  const [messages, setMessages] = useState<Message[]>(starterMessages)
  const [isLoading, setIsLoading] = useState(false)
  const [loadingStep, setLoadingStep] = useState(0)
  const [attachments, setAttachments] = useState<MediaAttachment[]>([])
  const [firstFrame, setFirstFrame] = useState<MediaAttachment | null>(null)
  const [lastFrame, setLastFrame] = useState<MediaAttachment | null>(null)
  const [frameDragRole, setFrameDragRole] = useState<'first' | 'last' | null>(null)
  const firstFrameInputRef = useRef<HTMLInputElement>(null)
  const lastFrameInputRef = useRef<HTMLInputElement>(null)
  const [sourceVideoSeconds, setSourceVideoSeconds] = useState<number | null>(null)
  const [sourceVideoDragActive, setSourceVideoDragActive] = useState(false)
  const sourceVideoInputRef = useRef<HTMLInputElement>(null)

  const setAttachment = (
    val: MediaAttachment | null | ((prev: MediaAttachment | null) => MediaAttachment | null)
  ) => {
    if (typeof val === 'function') {
      setAttachments((prev) => {
        const next = val(prev[0] ?? null)
        return next ? [next] : []
      })
    } else {
      setAttachments(val ? [val] : [])
    }
  }

  const [isCopied, setIsCopied] = useState<string | null>(null)
  const [copyNotice, setCopyNotice] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [isSidebarOpen, setIsSidebarOpen] = useState(true)
  const [isParamsOpen, setIsParamsOpen] = useState(false)
  const [theme, setTheme] = useState<'dark' | 'light'>('dark')
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false)

  const sourceVideoAttachment =
    attachments.find((a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)) ?? null
  const sourceVideoUrl = sourceVideoAttachment
    ? sourceVideoAttachment.uploadUrl || sourceVideoAttachment.dataUrl || ''
    : ''

  useEffect(() => {
    let cancelled = false
    setSourceVideoSeconds(null)
    if (!sourceVideoUrl) return
    void probeVideoDuration(sourceVideoUrl).then((seconds) => {
      if (!cancelled) setSourceVideoSeconds(seconds)
    })
    return () => {
      cancelled = true
    }
  }, [sourceVideoUrl])

  const activeMaxSourceVideoSeconds = getMaxSourceVideoSeconds(
    model.mode === 'video' ? model.id : 'gemini-omni-1.2-flash'
  )
  const sourceVideoTooLong =
    sourceVideoSeconds !== null && sourceVideoSeconds > activeMaxSourceVideoSeconds + 0.25

  useEffect(() => {
    setMounted(true)
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setIsSidebarOpen(false)
    }
    const urlChat = new URLSearchParams(window.location.search).get('chat')
    if (urlChat) {
      setChatId(urlChat)
    } else {
      const newId = crypto.randomUUID()
      setChatId(newId)
      window.history.replaceState(null, '', `?chat=${newId}`)
    }

    const saved = localStorage.getItem('gemini_studio_theme') as 'dark' | 'light' | null
    if (saved === 'light' || saved === 'dark') {
      setTheme(saved)
      document.documentElement.classList.toggle('dark', saved === 'dark')
    } else {
      document.documentElement.classList.add('dark')
    }

    function handleGlobalKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        const target = e.target as HTMLElement | null
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
          return
        }
        e.preventDefault()
        setIsSidebarOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', handleGlobalKeyDown)

    const storedProjects = loadProjectsFromStorage()
    setProjects(storedProjects)
    const activeId = loadActiveProjectId(storedProjects)
    setActiveProjectId(activeId)

    const savedRuleId = localStorage.getItem('gemini_studio_system_rule_id')
    const savedCustomPrompt = localStorage.getItem('gemini_studio_custom_system_prompt')
    const savedRuleEnabled = localStorage.getItem('gemini_studio_system_rule_enabled')
    const loadedCustomRules = loadCustomRulesFromStorage()
    if (loadedCustomRules.length > 0) {
      setCustomRules(loadedCustomRules)
    }

    if (savedRuleId) {
      setSystemRuleId(savedRuleId)
      if (savedRuleId !== 'none') {
        const preset = findSystemPreset(savedRuleId, loadedCustomRules)
        if (savedCustomPrompt) {
          setCustomSystemPrompt(savedCustomPrompt)
        } else if (preset) {
          setCustomSystemPrompt(preset.prompt)
        }
      }
    }
    if (savedCustomPrompt && !savedRuleId) {
      setCustomSystemPrompt(savedCustomPrompt)
    }
    if (savedRuleEnabled === 'true') {
      setIsSystemRuleEnabled(true)
    } else if (savedRuleEnabled === 'false') {
      setIsSystemRuleEnabled(false)
    }

    return () => window.removeEventListener('keydown', handleGlobalKeyDown)
  }, [])

  const setThemeMode = (nextTheme: 'dark' | 'light') => {
    setTheme(nextTheme)
    if (typeof window !== 'undefined') {
      localStorage.setItem('gemini_studio_theme', nextTheme)
      document.documentElement.classList.toggle('dark', nextTheme === 'dark')
    }
  }

  // ------------------------------------------------------------------
  // Project Management & Media Library Scoping
  // ------------------------------------------------------------------
  const [projects, setProjects] = useState<Project[]>(DEFAULT_PROJECTS)
  const [activeProjectId, setActiveProjectId] = useState<string>(DEFAULT_PROJECTS[0].id)

  const remoteProjects = useQuery(api.projects.list)
  const saveProjectRemote = useMutation(api.projects.save)
  const removeProjectRemote = useMutation(api.projects.remove)
  const projectsSyncedRef = useRef(false)

  useEffect(() => {
    if (projectsSyncedRef.current || remoteProjects === undefined) return
    projectsSyncedRef.current = true

    const stored = loadProjectsFromStorage()
    const byId = new Map<string, Project>()
    for (const p of stored) byId.set(p.id, p)

    for (const r of remoteProjects) {
      byId.set(r.projectId, {
        id: r.projectId,
        name: r.name,
        description: r.description,
        color: r.color,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        activeChatId: r.activeChatId,
      })
    }

    const merged = Array.from(byId.values()).sort((a, b) => b.updatedAt - a.updatedAt)
    if (merged.length > 0) {
      setProjects(merged)
      saveProjectsToStorage(merged)
      for (const p of merged) {
        if (!remoteProjects.some((r) => r.projectId === p.id)) {
          void saveProjectRemote({
            projectId: p.id,
            name: p.name,
            description: p.description,
            color: p.color,
            activeChatId: p.activeChatId,
            createdAt: p.createdAt,
          }).catch((err) => console.warn('Project sync notice:', err))
        }
      }
    }
  }, [remoteProjects, saveProjectRemote])

  const activeProject = useMemo(() => {
    return projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? DEFAULT_PROJECTS[0]
  }, [projects, activeProjectId])

  const [projectMedia, setProjectMedia] = useState<ProjectMediaItem[]>([])
  const [activeView, setActiveView] = useState<ViewTab>('studio')
  const [autocompleteQuery, setAutocompleteQuery] = useState<string | null>(null)

  const [projectFolders, setProjectFolders] = useState<string[]>(() => {
    return loadProjectFolders(activeProjectId || DEFAULT_PROJECTS[0].id)
  })

  useEffect(() => {
    if (activeProjectId) {
      setProjectMedia(loadProjectMediaFromStorage(activeProjectId))
      setProjectFolders(loadProjectFolders(activeProjectId))
    }
  }, [activeProjectId])

  const projectImages = useMemo(
    () => projectMedia.filter((m) => m.kind === 'image' && m.projectId === activeProjectId),
    [projectMedia, activeProjectId]
  )
  const projectVideos = useMemo(
    () => projectMedia.filter((m) => m.kind === 'video' && m.projectId === activeProjectId),
    [projectMedia, activeProjectId]
  )

  function handleSelectProject(projectId: string) {
    setActiveProjectId(projectId)
    saveActiveProjectId(projectId)
    setProjectMedia(loadProjectMediaFromStorage(projectId))
    setProjectFolders(loadProjectFolders(projectId))
    setAttachments([])
    setAttachment(null)
    setFirstFrame(null)
    setLastFrame(null)
    setLastInteractionId(null)
    setPrompt('')
    setDismissedTags(new Set())
    setEditingMessageIndex(null)
    setEditingMessageText('')
    setExpandedTextIndices({})
    setSelectedOutputTabs({})

    const found = projects.find((p) => p.id === projectId)
    const projectLocalChats = loadSavedChatsFromStorage(projectId)

    let targetChatId = found?.activeChatId
    if (!targetChatId || !projectLocalChats.some((c) => c.chatId === targetChatId)) {
      targetChatId = projectLocalChats[0]?.chatId
    }

    if (targetChatId) {
      setChatId(targetChatId)
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', `?chat=${targetChatId}`)
      }
    } else {
      const newId = crypto.randomUUID()
      setChatId(newId)
      setMessages(starterMessages)
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', `?chat=${newId}`)
      }
      setProjects((prev) => {
        const updated = prev.map((p) => (p.id === projectId ? { ...p, activeChatId: newId } : p))
        saveProjectsToStorage(updated)
        return updated
      })
    }
    setCopyNotice(`Switched to project "${found?.name ?? projectId}"`)
  }

  function handleCreateProject(name: string, description: string, color?: string) {
    const newId = `proj-${Date.now()}`
    const newProj: Project = {
      id: newId,
      name,
      description: description || undefined,
      color: color || '#D97706',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      activeChatId: crypto.randomUUID(),
    }
    const updated = [newProj, ...projects]
    setProjects(updated)
    saveProjectsToStorage(updated)
    void saveProjectRemote({
      projectId: newId,
      name: newProj.name,
      description: newProj.description,
      color: newProj.color,
      activeChatId: newProj.activeChatId,
      createdAt: newProj.createdAt,
    }).catch((err) => console.warn('Project create sync notice:', err))
    setActiveProjectId(newId)
    saveActiveProjectId(newId)
    setProjectMedia([])
    setProjectFolders([])
    setAttachments([])
    setFirstFrame(null)
    setLastFrame(null)
    setLastInteractionId(null)
    setChatId(newProj.activeChatId!)
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `?chat=${newProj.activeChatId}`)
    }
    setCopyNotice(`Created project "${name}"`)
  }

  function handleDeleteProject(projectId: string) {
    const remaining = projects.filter((p) => p.id !== projectId)
    if (remaining.length === 0) return
    setProjects(remaining)
    saveProjectsToStorage(remaining)
    void removeProjectRemote({ projectId }).catch((err) => console.warn('Project delete sync notice:', err))
    if (activeProjectId === projectId) {
      setActiveProjectId(remaining[0].id)
      saveActiveProjectId(remaining[0].id)
    }
    setCopyNotice('Project removed')
  }

  function handleAttachToOtherVideo(item: ProjectMediaItem) {
    setMode('video')
    setAspectRatio((prev) => (prev === '1:1' ? '9:16' : prev))
    setModel((prev) =>
      prev.mode === 'video'
        ? prev
        : models.find((m) => m.id === 'gemini-omni-1.2-flash') ?? models.find((m) => m.id.includes('omni')) ?? models[3]
    )
    setFirstFrame(null)
    setLastFrame(null)
    setVideoTask('reference_to_video')
    const newVideoAtt: MediaAttachment = {
      name: item.name || 'reference_video.mp4',
      kind: 'Video',
      mimeType: inferMediaMimeType(item.url, undefined, 'video/mp4'),
      dataUrl: item.url,
      uploadUrl: item.url,
    }
    setAttachments((prev) => {
      const existingVideos = prev.filter((a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl))
      if (existingVideos.some((v) => (v.uploadUrl || v.dataUrl) === item.url)) return prev
      if (existingVideos.length >= MAX_VIDEOS_PER_REQUEST) {
        return [...prev.filter((a) => !(a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl))), ...existingVideos.slice(1), newVideoAtt]
      }
      return [...prev, newVideoAtt]
    })
    if (!prompt.trim()) {
      setPrompt('Use the attached reference video for camera motion and scene style: ')
    }
    setActiveView('studio')
    setCopyNotice('Attached video to Gemini Omni input')
    requestAnimationFrame(() => textareaRef.current?.focus())
  }

  function handleSelectAutocompleteTag(tag: string) {
    const el = textareaRef.current
    const val = prompt
    const cursor = el?.selectionStart ?? val.length
    const textBeforeCursor = val.slice(0, cursor)
    const textAfterCursor = val.slice(cursor)

    let replaced: string
    if (/@([A-Za-z0-9_-]*)$/.test(textBeforeCursor)) {
      const replacedBefore = textBeforeCursor.replace(/@([A-Za-z0-9_-]*)$/, `@${tag} `)
      replaced = replacedBefore + textAfterCursor
    } else {
      replaced = val.replace(/@([A-Za-z0-9_-]*)$/, `@${tag} `)
      if (replaced === val) {
        replaced = val ? `${val.trimEnd()} @${tag} ` : `@${tag} `
      }
    }

    setPrompt(replaced)
    setAutocompleteQuery(null)
    if (mode === 'video') {
      setVideoTask((prev) => (prev === 'edit' || prev === 'extend' || prev === 'interpolate' ? prev : 'reference_to_video'))
    }
    requestAnimationFrame(() => {
      el?.focus()
      const newPos = replaced.indexOf(`@${tag} `) + `@${tag} `.length
      el?.setSelectionRange(newPos, newPos)
    })
    setCopyNotice(`Inserted @${tag}`)
  }

  // Auto-index assistant media into active project media gallery
  useEffect(() => {
    if (!activeProject?.id || !messages.length) return
    const currentStored = loadProjectMediaFromStorage(activeProject.id)
    const storedUrls = new Set(currentStored.map((pm) => pm.url).filter(Boolean))
    const newItemsToAdd: ProjectMediaItem[] = []

    for (let i = 0; i < messages.length; i++) {
      const m = messages[i]
      if (m.role === 'assistant' && !m.isError) {
        const urlsToProcess = (
          Array.isArray(m.mediaUrls) && m.mediaUrls.length > 0
            ? m.mediaUrls
            : m.mediaUrl
              ? [m.mediaUrl]
              : []
        ).filter((u): u is string => typeof u === 'string' && Boolean(u.trim()))

        for (let uIdx = 0; uIdx < urlsToProcess.length; uIdx++) {
          const curUrl = urlsToProcess[uIdx]
          if (storedUrls.has(curUrl)) continue

          const isVideo = isVideoMedia(m.mediaKind, curUrl)
          const prevUserMsg = i > 0 && messages[i - 1].role === 'user' ? messages[i - 1] : null
          const rawPrompt = m.retryPrompt || prevUserMsg?.content || ''
          const extracted = extractTags(rawPrompt)
          const tags = m.appliedReferenceTags && m.appliedReferenceTags.length > 0 ? m.appliedReferenceTags : extracted

          let mediaName = ''
          const varSuffix = urlsToProcess.length > 1 ? ` (#${uIdx + 1})` : ''
          if (tags.length > 0) {
            mediaName = `${tags.map((t) => `@${t}`).join(' · ')}${varSuffix}`
          } else if (rawPrompt.trim()) {
            mediaName = `${rawPrompt.slice(0, 44).trim()}${varSuffix}`
          } else {
            mediaName = isVideo ? `Generated Video${varSuffix}` : `Generated Image${varSuffix}`
          }

          const newItem: ProjectMediaItem = {
            id: `media-${m.timestamp || Date.now()}-${uIdx}-${Math.random().toString(36).slice(2, 6)}`,
            projectId: activeProject.id,
            kind: isVideo ? 'video' : 'image',
            url: curUrl,
            name: mediaName,
            tag: !isVideo ? (tags[0] || undefined) : undefined,
            prompt: rawPrompt || m.content || '',
            modelId: m.model || (isVideo ? 'gemini-omni-1.2-flash' : 'gemini-nano-banana-2.1'),
            modelName: m.model || 'Generated Media',
            aspectRatio: m.aspectRatio || '16:9',
            resolution: m.resolution,
            duration: isVideo ? m.duration : undefined,
            storageProvider: m.storageProvider,
            createdAt: (m.timestamp || Date.now()) + uIdx,
          }
          newItemsToAdd.push(newItem)
          storedUrls.add(curUrl)
        }
      }
    }
    if (newItemsToAdd.length > 0) {
      const updated = addProjectMediaItems(activeProject.id, newItemsToAdd)
      setProjectMedia(updated)
    }
  }, [messages, activeProject?.id])

  // Video-specific studio controls
  const [videoResolution, setVideoResolution] = useState<VideoResolution>('720p')
  const [videoDuration, setVideoDuration] = useState<string>('10s')
  const [videoDelivery, setVideoDelivery] = useState<'inline' | 'uri'>('inline')
  const [videoTask, setVideoTask] = useState<VideoTask>('text_to_video')
  const [cameraPreset, setCameraPreset] = useState<string>('')
  const [audioMood, setAudioMood] = useState<string>('')
  const [lastInteractionId, setLastInteractionId] = useState<string | null>(null)

  // Master system rules / prompts
  const [systemRuleId, setSystemRuleId] = useState<string>('none')
  const [customSystemPrompt, setCustomSystemPrompt] = useState<string>('')
  const [isSystemRuleEnabled, setIsSystemRuleEnabled] = useState<boolean>(false)
  const [customRules, setCustomRules] = useState<CustomRule[]>([])
  const [isRulesModalOpen, setIsRulesModalOpen] = useState<boolean>(false)

  const activeSystemPrompt = useMemo(() => {
    if (!isSystemRuleEnabled || systemRuleId === 'none') return ''
    if (systemRuleId === 'custom') return customSystemPrompt.trim()
    return (customSystemPrompt || findSystemPreset(systemRuleId, customRules)?.prompt || '').trim()
  }, [isSystemRuleEnabled, systemRuleId, customSystemPrompt, customRules])

  const activePresetObj = useMemo(() => {
    return findSystemPreset(systemRuleId, customRules)
  }, [systemRuleId, customRules])

  function handleSelectSystemRule(presetId: string, customPromptOverride?: string) {
    setSystemRuleId(presetId)
    if (presetId === 'none') {
      setIsSystemRuleEnabled(false)
      if (typeof window !== 'undefined') {
        localStorage.setItem('gemini_studio_system_rule_id', 'none')
        localStorage.setItem('gemini_studio_system_rule_enabled', 'false')
      }
      return
    }
    setIsSystemRuleEnabled(true)
    const preset = findSystemPreset(presetId, customRules)
    const textToSet =
      customPromptOverride !== undefined
        ? customPromptOverride
        : preset
          ? preset.prompt
          : customSystemPrompt
    setCustomSystemPrompt(textToSet)
    if (typeof window !== 'undefined') {
      localStorage.setItem('gemini_studio_system_rule_id', presetId)
      localStorage.setItem('gemini_studio_system_rule_enabled', 'true')
      localStorage.setItem('gemini_studio_custom_system_prompt', textToSet)
    }
  }

  function handleToggleSystemRule(enabled: boolean) {
    setIsSystemRuleEnabled(enabled)
    if (typeof window !== 'undefined') {
      localStorage.setItem('gemini_studio_system_rule_enabled', String(enabled))
    }
  }

  function handleCustomSystemPromptChange(text: string) {
    setCustomSystemPrompt(text)
    if (systemRuleId === 'none') {
      setSystemRuleId('custom')
    }
    if (typeof window !== 'undefined') {
      localStorage.setItem('gemini_studio_custom_system_prompt', text)
      if (systemRuleId === 'none') {
        localStorage.setItem('gemini_studio_system_rule_id', 'custom')
      }
    }
  }

  function handleSaveCustomRule(ruleData: Omit<CustomRule, 'createdAt'>) {
    setCustomRules((prev) => {
      const idx = prev.findIndex((r) => r.id === ruleData.id)
      let updated: CustomRule[]
      if (idx >= 0) {
        updated = [...prev]
        updated[idx] = { ...ruleData, createdAt: prev[idx].createdAt }
      } else {
        updated = [{ ...ruleData, createdAt: Date.now() }, ...prev]
      }
      saveCustomRulesToStorage(updated)
      return updated
    })
  }

  function handleDeleteCustomRule(id: string) {
    setCustomRules((prev) => {
      const updated = prev.filter((r) => r.id !== id)
      saveCustomRulesToStorage(updated)
      return updated
    })
    if (systemRuleId === id) {
      handleSelectSystemRule('none')
    }
  }

  // Image-specific studio controls
  const [imageSize, setImageSize] = useState<ImageSize>('1K')
  const [thinkingLevel, setThinkingLevel] = useState<ThinkingLevel>('minimal')

  // Output configuration (1 to 4 variations)
  const [outputCount, setOutputCount] = useState<OutputCount>(1)
  const [selectedOutputTabs, setSelectedOutputTabs] = useState<Record<number, number>>({})
  const [expandedTextIndices, setExpandedTextIndices] = useState<Record<number, boolean>>({})
  const [parallelTakesProgress, setParallelTakesProgress] = useState<ParallelTakeProgress[] | null>(null)
  const [uploadingAttachmentNames, setUploadingAttachmentNames] = useState<Set<string>>(new Set())

  const [modalMedia, setModalMedia] = useState<ModalMediaState | null>(null)
  const [hoveredTagPreview, setHoveredTagPreview] = useState<HoveredTagPreview | null>(null)

  const fileRef = useRef<HTMLInputElement>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const backdropRef = useRef<HTMLDivElement>(null)
  const lastPasteTimeRef = useRef<number>(0)
  const [editingMessageIndex, setEditingMessageIndex] = useState<number | null>(null)
  const [editingMessageText, setEditingMessageText] = useState<string>('')

  const savedChat = useQuery(
    api.chats.get,
    mounted && chatId && chatId !== 'session-init' ? { chatId } : 'skip'
  )
  const saveChat = useMutation(api.chats.save)
  const deleteChat = useMutation(api.chats.remove)
  const renameChat = useMutation(api.chats.rename)
  const recentChats = useQuery(api.chats.list, { projectId: activeProjectId })

  const [localSavedChats, setLocalSavedChats] = useState<LocalSavedChat[]>([])
  const [chatSearchQuery, setChatSearchQuery] = useState('')
  const [isSearchOpen, setIsSearchOpen] = useState(false)
  const [renamingChatId, setRenamingChatId] = useState<string | null>(null)
  const [renamingChatTitle, setRenamingChatTitle] = useState('')
  const [confirmDeleteChatId, setConfirmDeleteChatId] = useState<string | null>(null)

  useEffect(() => {
    setLocalSavedChats(loadSavedChatsFromStorage())
  }, [])

  const allSavedChats = useMemo(() => {
    const map = new Map<
      string,
      {
        chatId: string
        title: string
        model?: string
        updatedAt: number
        createdAt?: number
        messageCount?: number
      }
    >()

    for (const c of localSavedChats) {
      const projId = c.projectId || DEFAULT_PROJECTS[0].id
      if (projId !== activeProjectId) continue
      map.set(c.chatId, {
        chatId: c.chatId,
        title: c.title,
        model: c.modelName || c.modelId,
        updatedAt: c.updatedAt,
        createdAt: c.createdAt,
        messageCount: c.messageCount,
      })
    }

    for (const c of recentChats ?? []) {
      const projId = c.projectId || DEFAULT_PROJECTS[0].id
      if (projId !== activeProjectId) continue
      const existing = map.get(c.chatId)
      map.set(c.chatId, {
        chatId: c.chatId,
        title: c.title || existing?.title || `Chat #${c.chatId.slice(0, 6)}`,
        model: c.model || existing?.model,
        updatedAt: c.updatedAt || existing?.updatedAt || Date.now(),
        createdAt: c.createdAt || existing?.createdAt,
        messageCount: existing?.messageCount,
      })
    }

    const list = Array.from(map.values()).sort((a, b) => b.updatedAt - a.updatedAt)
    if (!chatSearchQuery.trim()) return list
    const q = chatSearchQuery.toLowerCase()
    return list.filter(
      (c) => c.title.toLowerCase().includes(q) || c.chatId.toLowerCase().includes(q)
    )
  }, [localSavedChats, recentChats, chatSearchQuery, activeProjectId])

  // ------------------------------------------------------------------
  // @TAG reference library (Convex): detect tags in the prompt and match them
  // ------------------------------------------------------------------
  const convex = useConvex()
  const [sidebarTab, setSidebarTab] = useState<'sessions' | 'references'>('sessions')
  const [uploadDialog, setUploadDialog] = useState<{ open: boolean; presetTag?: string }>({ open: false })
  const [generatedTagTarget, setGeneratedTagTarget] = useState<{ url: string; label?: string } | null>(null)
  const [dismissedTags, setDismissedTags] = useState<Set<string>>(() => new Set())
  const [localRefItems, setLocalRefItems] = useState<ReferenceItem[]>([])

  useEffect(() => {
    fetch('/api/references')
      .then((res) => res.json())
      .then((data) => {
        if (data?.success && Array.isArray(data.localReferences)) {
          const items: ReferenceItem[] = data.localReferences.map((lr: any) => ({
            _id: `local-ref-${lr.tag}` as any,
            tag: lr.tag,
            url: lr.url,
            label: lr.label || lr.tag,
            category: 'local-disk',
            mimeType: lr.mimeType,
            size: lr.size,
          }))
          setLocalRefItems(items)
        }
      })
      .catch((err) => console.warn('Could not load local public/ref items:', err))
  }, [])

  const referenceLibrary = useQuery(api.references.list, { projectId: activeProjectId })

  const knownLocalAndLibraryTagSet = useMemo(() => {
    const set = new Set<string>()
    for (const lr of localRefItems) {
      if (lr.tag) set.add(lr.tag.toUpperCase())
    }
    for (const r of referenceLibrary ?? []) {
      if (r.tag && r.projectId === activeProjectId) {
        set.add(r.tag.toUpperCase())
      }
    }
    return set
  }, [localRefItems, referenceLibrary, activeProjectId])

  const promptTags = useMemo(() => extractTags(prompt), [prompt])
  const promptTagKey = promptTags.join(',')
  const [lookupTagKey, setLookupTagKey] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setLookupTagKey(promptTagKey), 250)
    return () => clearTimeout(timer)
  }, [promptTagKey])

  // Only query Convex getByTags for tags not already loaded in referenceLibrary or localRefItems
  const lookupTags = useMemo(() => {
    if (!lookupTagKey) return []
    return lookupTagKey
      .split(',')
      .filter((t) => t && !knownLocalAndLibraryTagSet.has(t.toUpperCase()))
  }, [lookupTagKey, knownLocalAndLibraryTagSet])

  const tagLookup = useQuery(
    api.references.getByTags,
    lookupTags.length > 0 ? { tags: lookupTags, projectId: activeProjectId } : 'skip'
  )

  const referencesByTag = useMemo(() => {
    const map = new Map<string, ReferenceItem>()
    const register = (key?: string | null, ref?: ReferenceItem) => {
      if (!key || !ref) return
      map.set(key, ref)
      map.set(key.toUpperCase(), ref)
      map.set(key.toLowerCase(), ref)
      map.set(key.replace(/-/g, '_'), ref)
      map.set(key.replace(/_/g, '-'), ref)
      map.set(key.replace(/-/g, '_').toUpperCase(), ref)
      map.set(key.replace(/_/g, '-').toUpperCase(), ref)
      map.set(key.replace(/-/g, '_').toLowerCase(), ref)
      map.set(key.replace(/_/g, '-').toLowerCase(), ref)
      const compact = key.replace(/[_-]/g, '')
      if (compact) {
        map.set(compact, ref)
        map.set(compact.toUpperCase(), ref)
        map.set(compact.toLowerCase(), ref)
      }
      const norm = normalizeTag(key)
      if (norm) {
        map.set(norm, ref)
        map.set(norm.toLowerCase(), ref)
        map.set(norm.replace(/_/g, '-'), ref)
        map.set(norm.replace(/_/g, '-').toLowerCase(), ref)
      }
    }

    for (const lr of localRefItems) {
      register(lr.tag, lr)
    }
    for (const reference of referenceLibrary ?? []) {
      if (reference.projectId === activeProjectId) {
        register(reference.tag, reference)
      }
    }
    for (const reference of tagLookup ?? []) {
      if (reference.projectId === activeProjectId) {
        register(reference.tag, reference)
      }
    }
    for (const m of projectMedia) {
      if (
        m.tag &&
        m.projectId === activeProjectId &&
        m.kind === 'image' &&
        !isVideoMedia(m.kind, m.url) &&
        !map.has(m.tag) &&
        !map.has(m.tag.toUpperCase())
      ) {
        const item: ReferenceItem = {
          _id: m.id as any,
          projectId: m.projectId,
          tag: m.tag,
          url: m.url,
          label: m.name,
          category: 'project',
        } as any
        register(m.tag, item)
      }
    }
    return map
  }, [localRefItems, referenceLibrary, tagLookup, projectMedia, activeProjectId])

  const availableReferenceList = useMemo(() => {
    const list: ReferenceItem[] = []
    const seen = new Set<string>()
    for (const r of referencesByTag.values()) {
      if (!seen.has(r.tag)) {
        seen.add(r.tag)
        list.push(r)
      }
    }
    return list
  }, [referencesByTag])

  const activeTagRefs = useMemo(() => {
    const list: { tag: string; ref: ReferenceItem }[] = []
    const seen = new Set<string>()
    for (const tag of promptTags) {
      if (seen.has(tag)) continue
      seen.add(tag)
      const ref = getReferenceTag(referencesByTag, tag)
      if (ref) {
        list.push({ tag, ref })
      } else {
        list.push({
          tag,
          ref: {
            _id: `tag-${tag}` as any,
            tag,
            label: tag,
            category: 'prompt-tag',
          } as any,
        })
      }
    }
    return list
  }, [promptTags, referencesByTag])

  useEffect(() => {
    if (mode === 'video') {
      const imageCount = attachments.filter((a) => a.kind !== 'Video' && !isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)).length
      const hasVideos = attachments.some((a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl))
      if ((imageCount > 1 || (imageCount > 0 && (promptTags.length > 0 || hasVideos))) && !firstFrame) {
        if (videoTask === 'text_to_video' || videoTask === 'image_to_video') {
          setVideoTask('reference_to_video')
        }
      } else if (imageCount === 1 && videoTask === 'text_to_video') {
        setVideoTask(firstFrame ? 'image_to_video' : 'reference_to_video')
      }
    }
  }, [mode, attachments, videoTask, promptTags.length, firstFrame])

  function handleRemoveTag(tagToRemove: string) {
    setPrompt((prev) => {
      const escaped = tagToRemove.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')
      const alt = tagToRemove.includes('_') ? tagToRemove.replace(/_/g, '-') : tagToRemove.replace(/-/g, '_')
      const escapedAlt = alt.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')
      const regex = new RegExp(`@(?:${escaped}|${escapedAlt})(?=[^A-Za-z0-9_-]|$)`, 'gi')
      return prev
        .replace(regex, '')
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/^[,\s]+/, '')
        .trim()
    })
    setDismissedTags((prev) => {
      const next = new Set(prev)
      next.delete(tagToRemove)
      return next
    })
  }

  const allProjectTags = useMemo(() => {
    const set = new Set<string>()
    for (const r of referenceLibrary ?? []) {
      if (r.tag && r.projectId === activeProjectId) {
        set.add(r.tag)
      }
    }
    for (const m of projectMedia) {
      if (m.tag && m.projectId === activeProjectId) {
        set.add(m.tag)
      }
    }
    return Array.from(set)
  }, [referenceLibrary, projectMedia, activeProjectId])

  function handleRenameMedia(mediaId: string, newName: string, newTag?: string, newFolder?: string) {
    if (!activeProject?.id) return
    const updated = updateProjectMediaItem(activeProject.id, mediaId, {
      name: newName,
      ...(newTag !== undefined ? { tag: newTag } : {}),
      ...(newFolder !== undefined ? { folder: newFolder } : {}),
    })
    setProjectMedia(updated)
    setCopyNotice(`Updated "${newName}"`)
  }

  function handleCreateFolder(folderName: string) {
    if (!activeProject?.id) return
    const updated = addProjectFolder(activeProject.id, folderName)
    setProjectFolders(updated)
    setCopyNotice(`Created folder "${folderName}"`)
  }

  function handleDeleteFolder(folderName: string) {
    if (!activeProject?.id) return
    const updated = deleteProjectFolder(activeProject.id, folderName)
    setProjectFolders(updated)
    setCopyNotice(`Deleted folder "${folderName}"`)
  }

  function handleMoveMediaToFolder(mediaId: string, folderName?: string) {
    if (!activeProject?.id) return
    const updated = updateProjectMediaItem(activeProject.id, mediaId, {
      folder: folderName,
    })
    setProjectMedia(updated)
    if (folderName && !projectFolders.includes(folderName)) {
      setProjectFolders(addProjectFolder(activeProject.id, folderName))
    }
  }

  function handleImportMedia(newItem: ProjectMediaItem) {
    if (!activeProject?.id) return
    const itemWithProject: ProjectMediaItem = {
      ...newItem,
      projectId: activeProject.id,
    }
    const updated = addProjectMediaItem(itemWithProject)
    setProjectMedia(updated)
    setCopyNotice(
      itemWithProject.folder
        ? `Imported "${itemWithProject.name || (itemWithProject.tag ? `@${itemWithProject.tag}` : 'media')}" into folder "${itemWithProject.folder}"`
        : `Imported "${itemWithProject.name || (itemWithProject.tag ? `@${itemWithProject.tag}` : 'media')}" to gallery`
    )
  }

  async function handleDeleteMedia(mediaId: string) {
    if (!activeProject?.id) return
    const targetItem = projectMedia.find((m) => m.id === mediaId)
    const updated = deleteProjectMediaItem(activeProject.id, mediaId)
    setProjectMedia(updated)

    if (targetItem) {
      if (targetItem.url) {
        try {
          await fetch('/api/bunny', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              url: targetItem.url,
              tag: targetItem.tag,
              projectId: activeProject.id,
            }),
          })
        } catch (err) {
          console.warn('Failed to delete asset from Bunny:', err)
        }
      }

      if (targetItem.tag) {
        const matchingRef = referenceLibrary?.find(
          (r) => r.tag.toLowerCase() === targetItem.tag?.toLowerCase() && r.projectId === activeProject.id
        )
        if (matchingRef?._id) {
          try {
            await fetch(`/api/references?id=${encodeURIComponent(matchingRef._id)}`, { method: 'DELETE' })
          } catch (refErr) {
            console.warn('Failed to delete matching reference from Convex:', refErr)
          }
        }
      }

      setCopyNotice(`Deleted "${targetItem.name || 'asset'}" from project and storage`)
    }
  }

  async function handleDeleteReference(refId: string) {
    const targetRef = referenceLibrary?.find((r) => r._id === refId)
    try {
      const res = await fetch(`/api/references?id=${encodeURIComponent(refId)}`, { method: 'DELETE' })
      if (res.ok) {
        setCopyNotice(`Deleted reference @${targetRef?.tag || ''} from Convex and Bunny storage`)
      }
    } catch (err) {
      console.warn('Failed to delete reference:', err)
    }
  }

  const [isSyncingBunny, setIsSyncingBunny] = useState(false)

  async function handleSyncBunny() {
    if (isSyncingBunny) return
    setIsSyncingBunny(true)
    try {
      const { media, notice } = await syncBunnyProjectAssets(activeProjectId, activeProject?.name)
      setProjectMedia(media)
      if (notice) setCopyNotice(notice)
    } catch (err) {
      console.error('Bunny sync error:', err)
      setCopyNotice('Bunny sync notice: check console for details')
    } finally {
      setIsSyncingBunny(false)
    }
  }

  const autoSyncedProjectsRef = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (!activeProjectId || autoSyncedProjectsRef.current.has(activeProjectId)) return
    autoSyncedProjectsRef.current.add(activeProjectId)
    if (typeof window !== 'undefined') {
      try {
        if (sessionStorage.getItem(`gemini_bunny_synced_${activeProjectId}`) === '1') {
          return
        }
      } catch { }
    }
    const timer = setTimeout(() => {
      void handleSyncBunny()
    }, 1500)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProjectId])

  const tagLookupPending =
    promptTags.length > 0 &&
    (referenceLibrary === undefined ||
      lookupTagKey !== promptTagKey ||
      (lookupTags.length > 0 && tagLookup === undefined))
  const attachedVideos = attachments.filter((a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl))
  const attachedImages = attachments.filter((a) => !attachedVideos.includes(a))
  const isPositionalAttachedTag = (tag: string) => {
    const mImg = tag.match(/^IMAGE_?(\d+)$/i)
    if (mImg) {
      const idx = Number.parseInt(mImg[1], 10)
      return idx >= 1 && idx <= attachedImages.length
    }
    const mVid = tag.match(/^VIDEO_?(\d+)$/i)
    if (mVid) {
      const idx = Number.parseInt(mVid[1], 10)
      return idx >= 1 && idx <= attachedVideos.length
    }
    return false
  }
  const missingPromptTags = tagLookupPending
    ? []
    : promptTags.filter((tag) => !hasReferenceTag(referencesByTag, tag) && !isPositionalAttachedTag(tag))
  const primaryMediaKind: PrimaryMediaKind = attachedVideos.length > 0 ? 'video' : attachedImages.length > 0 ? 'image' : null
  const directImageSlots = primaryMediaKind === 'image' ? Math.max(0, attachedImages.length - 1) : attachedImages.length
  const promptReferenceLimit = Math.max(0, referenceLimit(mode, primaryMediaKind) - directImageSlots)
  const eligiblePromptTags = promptTags.filter((tag) => hasReferenceTag(referencesByTag, tag) && !dismissedTags.has(tag))
  const overLimitTags = new Set(eligiblePromptTags.slice(promptReferenceLimit))
  const referenceLimitNote =
    overLimitTags.size > 0
      ? `${mode === 'video' ? 'Gemini Omni' : model.name} takes up to ${promptReferenceLimit} reference image${promptReferenceLimit === 1 ? '' : 's'} here${attachedImages.length > 0 ? ` (${attachedImages.length} attached image slot${attachedImages.length === 1 ? '' : 's'} active)` : ''}. ${overLimitTags.size} over the limit won't be sent — dismiss tags to choose which ones.`
      : null

  useEffect(() => {
    if (!copyNotice) return
    const timer = setTimeout(() => setCopyNotice(null), 4500)
    return () => clearTimeout(timer)
  }, [copyNotice])

  function openReferenceUpload(presetTag?: string) {
    setUploadDialog({ open: true, presetTag })
  }

  function toggleDismissedTag(tag: string) {
    setDismissedTags((prev) => {
      const next = new Set(prev)
      if (next.has(tag)) next.delete(tag)
      else next.add(tag)
      return next
    })
  }

  function insertTagIntoPrompt(tag: string) {
    const el = textareaRef.current
    const start = el?.selectionStart ?? prompt.length
    const end = el?.selectionEnd ?? prompt.length
    const before = prompt.slice(0, start)
    const insertion = `${before.length > 0 && !/\s$/.test(before) ? ' ' : ''}@${tag} `
    setPrompt(before + insertion + prompt.slice(end))
    requestAnimationFrame(() => {
      const caret = before.length + insertion.length
      el?.focus()
      el?.setSelectionRange(caret, caret)
    })
  }

  function handleExtendVideo(msg: Message, specificUrl?: string, specificInteractionId?: string) {
    setMode('video')
    setModel((prev) =>
      prev.mode === 'video'
        ? prev
        : models.find((m) => m.id === 'gemini-omni-1.2-flash') ?? models.find((m) => m.id.includes('omni')) ?? models[3]
    )
    setVideoTask('extend')
    setFirstFrame(null)
    setLastFrame(null)
    const videoUrl = specificUrl || msg.mediaUrl
    const matchingTake = msg.parallelTakes?.find((t) => t.url === specificUrl)
    const matchingItem = msg.mediaItems?.find((m) => m.url === specificUrl)
    const interId =
      specificInteractionId ||
      matchingTake?.interactionId ||
      (matchingItem && matchingItem.chainable !== false ? matchingItem.interactionId : null) ||
      (specificUrl && specificUrl !== msg.mediaUrl ? null : msg.interactionId)

    setLastInteractionId(interId || null)
    if (videoUrl) {
      setAttachments([
        {
          name: 'source_video.mp4',
          kind: 'Video',
          mimeType: inferMediaMimeType(videoUrl, undefined, 'video/mp4'),
          dataUrl: videoUrl,
          uploadUrl: videoUrl,
        },
      ])
    }
    setPrompt('Extend this video: continue the scene seamlessly.')
    setActiveView('studio')
    setCopyNotice('Video extension active (+10s) · Describe the continuation; attach images to bring in new characters')
    requestAnimationFrame(() => textareaRef.current?.focus())
  }

  function handleEditVideo(msg: Message, specificUrl?: string, specificInteractionId?: string) {
    setMode('video')
    setModel((prev) =>
      prev.mode === 'video'
        ? prev
        : models.find((m) => m.id === 'gemini-omni-1.2-flash') ?? models.find((m) => m.id.includes('omni')) ?? models[3]
    )
    setVideoTask('edit')
    setFirstFrame(null)
    setLastFrame(null)
    const videoUrl = specificUrl || msg.mediaUrl
    const matchingTake = msg.parallelTakes?.find((t) => t.url === specificUrl)
    const matchingItem = msg.mediaItems?.find((m) => m.url === specificUrl)
    const interId =
      specificInteractionId ||
      matchingTake?.interactionId ||
      (matchingItem && matchingItem.chainable !== false ? matchingItem.interactionId : null) ||
      (specificUrl && specificUrl !== msg.mediaUrl ? null : msg.interactionId)

    setLastInteractionId(interId || null)
    if (videoUrl) {
      setAttachments([
        {
          name: 'source_video.mp4',
          kind: 'Video',
          mimeType: inferMediaMimeType(videoUrl, undefined, 'video/mp4'),
          dataUrl: videoUrl,
          uploadUrl: videoUrl,
        },
      ])
    }
    setPrompt('Keep everything else the same, but ')
    setActiveView('studio')
    setCopyNotice('Conversational video editing active · Describe the change; attach images to add new characters')
    requestAnimationFrame(() => textareaRef.current?.focus())
  }

  // ---- Interpolation frame slots (first / last) --------------------------------
  function applyFrame(role: 'first' | 'last', att: MediaAttachment) {
    if (att.kind === 'Video' || isVideoMedia(att.kind, att.uploadUrl || att.dataUrl)) {
      setCopyNotice('Frame boxes take images only — drop/paste a PNG, JPG or WebP.')
      return
    }
    const normalized: MediaAttachment = {
      ...att,
      kind: 'Image',
      mimeType: inferMediaMimeType(att.dataUrl || att.uploadUrl || att.name, att.mimeType, 'image/png'),
    }
    setMode('video')
    setModel((prev) =>
      prev.mode === 'video'
        ? prev
        : models.find((m) => m.id === 'gemini-omni-1.2-flash') ?? models.find((m) => m.id.includes('omni')) ?? models[3]
    )
    const nextFirst = role === 'first' ? normalized : firstFrame
    const nextLast = role === 'last' ? normalized : lastFrame
    if (role === 'first') setFirstFrame(normalized)
    else setLastFrame(normalized)
    setAttachments((prev) =>
      prev.filter((a) => {
        const urls = [a.uploadUrl, a.dataUrl, normalized.uploadUrl, normalized.dataUrl].filter(Boolean)
        const overlaps =
          urls.includes(a.uploadUrl) ||
          urls.includes(a.dataUrl) ||
          (a.uploadUrl && a.uploadUrl === normalized.uploadUrl) ||
          (a.dataUrl && a.dataUrl === normalized.dataUrl)
        return !overlaps
      })
    )

    if (nextFirst && nextLast) {
      setVideoTask('interpolate')
      setPrompt((prev) =>
        prev.includes('<LAST_FRAME>')
          ? prev
          : `<FIRST_FRAME> <LAST_FRAME> ${prev || INTERPOLATION_DEFAULT_PROMPT}`.trim()
      )
      setCopyNotice(
        role === 'first'
          ? 'First frame set · interpolation ready (<FIRST_FRAME> → <LAST_FRAME>)'
          : 'Last frame set · interpolation ready (<FIRST_FRAME> → <LAST_FRAME>)'
      )
    } else {
      setVideoTask(role === 'first' ? 'image_to_video' : 'interpolate')
      setCopyNotice(
        role === 'first'
          ? 'First frame set (<FIRST_FRAME>). Add a last frame for interpolation.'
          : 'Last frame set (<LAST_FRAME>). Add a first frame to interpolate.'
      )
    }
  }

  function frameAttachmentFromFile(file: File): MediaAttachment | null {
    if (!file.type.startsWith('image/')) {
      setCopyNotice(`${file.name} is not an image — frame boxes take PNG, JPG or WebP.`)
      return null
    }
    if (file.size > 20 * 1024 * 1024) {
      setCopyNotice(`${file.name} is too large — max 20MB per frame image.`)
      return null
    }
    return {
      name: file.name || 'frame.png',
      kind: 'Image',
      mimeType: file.type || 'image/png',
      dataUrl: URL.createObjectURL(file),
      size: file.size,
    }
  }

  function applyFrameFiles(role: 'first' | 'last', files?: FileList | File[] | null) {
    const list = files ? Array.from(files) : []
    if (list.length === 0) return
    const att = frameAttachmentFromFile(list[0])
    if (att) applyFrame(role, att)
  }

  function applyFrameUrl(role: 'first' | 'last', url: string, name?: string) {
    const clean = url.trim()
    if (!clean) return
    if (isVideoMedia(undefined, clean)) {
      setCopyNotice('That URL points to a video — frame boxes take images only.')
      return
    }
    applyFrame(role, {
      name: name || `${role}_frame.png`,
      kind: 'Image',
      mimeType: inferMediaMimeType(clean || name, undefined, 'image/png'),
      dataUrl: clean,
      uploadUrl: clean,
    })
  }

  function handleFramePaste(
    role: 'first' | 'last',
    e: { clipboardData: DataTransfer | null; preventDefault: () => void }
  ) {
    const files = e.clipboardData?.files
    if (files && files.length > 0) {
      e.preventDefault()
      applyFrameFiles(role, files)
      return
    }
    const text = e.clipboardData?.getData('text')?.trim()
    if (text && (/^https?:\/\//i.test(text) || text.startsWith('data:image/'))) {
      e.preventDefault()
      applyFrameUrl(role, text)
    }
  }

  function clearFrame(role: 'first' | 'last') {
    const nextFirst = role === 'first' ? null : firstFrame
    const nextLast = role === 'last' ? null : lastFrame
    if (role === 'first') setFirstFrame(null)
    else setLastFrame(null)
    if (nextFirst && nextLast) {
      setCopyNotice(role === 'first' ? 'First frame cleared' : 'Last frame cleared')
      return
    }
    if (nextFirst || nextLast) {
      setVideoTask(nextFirst ? 'image_to_video' : 'interpolate')
    } else {
      const remainingImages = attachments.filter(
        (a) => a.kind !== 'Video' && !isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)
      ).length
      setVideoTask(remainingImages > 0 ? 'reference_to_video' : 'text_to_video')
      setPrompt((prev) => prev.replace(/<FIRST_FRAME>\s*/g, '').replace(/<LAST_FRAME>\s*/g, '').trim())
    }
    setCopyNotice(role === 'first' ? 'First frame cleared' : 'Last frame cleared')
  }

  // ---- Edit/extend source video slot (Video1) -------------------
  function sourceVideoAttachmentFromFile(file: File): MediaAttachment | null {
    const looksLikeVideo = file.type.startsWith('video/') || isVideoMedia(undefined, file.name)
    if (!looksLikeVideo) {
      setCopyNotice(`${file.name} is not a video — the source slot takes MP4, WebM or MOV.`)
      return null
    }
    if (file.size > MAX_SOURCE_VIDEO_BYTES) {
      setCopyNotice(
        `${file.name} is too large — the source clip must be ≤${Math.round(MAX_SOURCE_VIDEO_BYTES / (1024 * 1024))}MB.`
      )
      return null
    }
    return {
      name: file.name || 'source_video.mp4',
      kind: 'Video',
      mimeType: file.type || 'video/mp4',
      dataUrl: URL.createObjectURL(file),
      size: file.size,
    }
  }

  function applySourceVideo(att: MediaAttachment) {
    const normalized: MediaAttachment = {
      ...att,
      kind: 'Video',
      mimeType: inferMediaMimeType(att.dataUrl || att.uploadUrl || att.name, att.mimeType, 'video/mp4'),
    }
    setMode('video')
    setModel((prev) =>
      prev.mode === 'video'
        ? prev
        : models.find((m) => m.id === 'gemini-omni-1.2-flash') ?? models.find((m) => m.id.includes('omni')) ?? models[3]
    )
    setFirstFrame(null)
    setLastFrame(null)
    if (videoTask !== 'extend' && videoTask !== 'edit') setVideoTask('edit')
    setLastInteractionId(null)
    setAttachments((prev) => [
      normalized,
      ...prev.filter((a) => !(a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl))),
    ])
    setCopyNotice(`Source video attached · ${videoTask === 'extend' ? 'every extension continues from this clip' : 'the model edits only this clip'}`)
  }

  function applySourceVideoFiles(files?: FileList | File[] | null) {
    const list = files ? Array.from(files) : []
    if (list.length === 0) return
    if (list.length > 1) {
      setCopyNotice('Edit/extend uses one source clip — the first video was attached.')
    }
    const att = sourceVideoAttachmentFromFile(list[0])
    if (att) applySourceVideo(att)
  }

  function applySourceVideoUrl(url: string, name?: string) {
    const clean = url.trim()
    if (!clean) return
    if (!isVideoMedia(undefined, clean) && !clean.startsWith('data:video/')) {
      setCopyNotice('That link is not a video — the source slot takes MP4, WebM or MOV.')
      return
    }
    applySourceVideo({
      name: name || 'source_video.mp4',
      kind: 'Video',
      mimeType: inferMediaMimeType(clean || name, undefined, 'video/mp4'),
      dataUrl: clean,
      uploadUrl: clean,
    })
  }

  function handleSourceVideoPaste(
    e: { clipboardData: DataTransfer | null; preventDefault: () => void }
  ) {
    const files = e.clipboardData?.files
    if (files && files.length > 0) {
      e.preventDefault()
      applySourceVideoFiles(files)
      return
    }
    const text = e.clipboardData?.getData('text')?.trim()
    if (text && (/^https?:\/\//i.test(text) || text.startsWith('data:video/'))) {
      e.preventDefault()
      applySourceVideoUrl(text)
    }
  }

  function clearSourceVideo() {
    setAttachments((prev) =>
      prev.filter((a) => !(a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)))
    )
    setLastInteractionId(null)
    setCopyNotice('Source video cleared')
  }

  function handleUseAsStartFrame(url: string, name = 'first_frame.png') {
    setActiveView('studio')
    applyFrame('first', {
      name,
      kind: 'Image',
      mimeType: inferMediaMimeType(url || name, undefined, 'image/png'),
      dataUrl: url,
      uploadUrl: url,
    })
    requestAnimationFrame(() => textareaRef.current?.focus())
  }

  function handleUseAsLastFrame(url: string, name = 'last_frame.png') {
    setActiveView('studio')
    applyFrame('last', {
      name,
      kind: 'Image',
      mimeType: inferMediaMimeType(url || name, undefined, 'image/png'),
      dataUrl: url,
      uploadUrl: url,
    })
    requestAnimationFrame(() => textareaRef.current?.focus())
  }

  function handleUseAsReference(url: string, name = 'reference_asset.png') {
    const isVideo = isVideoMedia(undefined, url) || isVideoMedia(undefined, name)
    if (isVideo) {
      const videoCount = attachments.filter((a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)).length
      if (videoCount >= MAX_VIDEOS_PER_REQUEST) {
        setCopyNotice(`Gemini Omni supports up to ${MAX_VIDEOS_PER_REQUEST} reference/source videos per task.`)
        return
      }
      if (mode !== 'video') {
        const omniModel =
          models.find((m) => m.id === 'gemini-omni-1.2-flash') ??
          models.find((m) => m.id.includes('omni')) ??
          models.find((m) => m.mode === 'video') ??
          models[3]
        setMode('video')
        if (omniModel) setModel(omniModel)
      }
      setVideoTask((prev) => (prev === 'edit' || prev === 'extend' || prev === 'interpolate' ? prev : 'reference_to_video'))
    } else if (mode === 'video') {
      setVideoTask((prev) => (prev === 'edit' || prev === 'extend' || prev === 'interpolate' ? prev : 'reference_to_video'))
    }
    const newAtt: MediaAttachment = {
      name,
      kind: isVideo ? 'Video' : 'Image',
      mimeType: inferMediaMimeType(url || name, undefined, isVideo ? 'video/mp4' : 'image/png'),
      dataUrl: url,
      uploadUrl: url,
    }
    setAttachments((prev) => [...prev, newAtt])
    setActiveView('studio')
    setCopyNotice(`Attached as visual reference ${isVideo ? 'video' : 'image'}`)
    requestAnimationFrame(() => textareaRef.current?.focus())
  }

  async function announcePastedScript(text: string) {
    const tags = extractTags(text)
    if (tags.length === 0) return
    setDismissedTags(new Set())
    try {
      const found = await convex.query(api.references.getByTags, { tags, projectId: activeProjectId })
      const foundTags = new Set(found.map((reference) => reference.tag))
      const missing = tags.filter((tag) => !foundTags.has(tag))
      setCopyNotice(
        missing.length === 0
          ? `Script pasted · all ${tags.length} @tag${tags.length === 1 ? '' : 's'} auto-attached from Convex`
          : `Script pasted · ${found.length}/${tags.length} @tags attached · missing ${missing
            .slice(0, 3)
            .map((tag) => `@${tag}`)
            .join(', ')}${missing.length > 3 ? ` +${missing.length - 3}` : ''}`
      )
      if (missing.length > 0) setSidebarTab('references')
    } catch (err) {
      console.warn('Reference lookup on paste notice:', err)
      setCopyNotice('Could not reach Convex to match @tags')
    }
  }

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isLoading])

  const handleModeChange = (newMode: Mode) => {
    const prevMode = mode
    setMode(newMode)
    if (newMode !== 'video') {
      setFirstFrame(null)
      setLastFrame(null)
      setPrompt((prev) => prev.replace(/<FIRST_FRAME>\s*/g, '').replace(/<LAST_FRAME>\s*/g, '').trim())
    }
    if (newMode === 'video') {
      if (prevMode !== 'video') {
        setAspectRatio('9:16')
      }
      setModel((prev) =>
        prev.mode === 'video' && prev.id === 'gemini-omni-1.2-flash'
          ? prev
          : models.find((m) => m.id === 'gemini-omni-1.2-flash') ?? models.find((m) => m.id.includes('omni')) ?? models[3]
      )
      const hasVideos = attachments.some((a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl))
      const imageCount = attachments.filter((a) => a.kind !== 'Video' && !isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)).length
      const hasTags = promptTags.length > 0
      setVideoTask((prev) => {
        if (prev === 'edit' || prev === 'extend' || prev === 'interpolate') return prev
        if (imageCount > 0 || hasTags || hasVideos) return 'reference_to_video'
        return 'text_to_video'
      })
    } else if (newMode === 'chat') {
      const chatModel =
        models.find((m) => m.id === 'gemini-4-neon' && m.mode === 'chat') ??
        models.find((m) => m.mode === 'chat') ??
        models[0]
      setModel(chatModel)
      setThinkingLevel('high')
    } else {
      const defaultImg = models.find((m) => m.mode === 'image') ?? models[0]
      setModel(defaultImg)
      if (attachments.some((a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl))) {
        setAttachments((prev) => prev.filter((a) => a.kind !== 'Video' && !isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)))
        setCopyNotice('Video(s) cleared: Image models only support image inputs')
      }
    }
  }

  const handleSelectModel = (targetModel: Model) => {
    const prevMode = mode
    setModel(targetModel)
    setMode(targetModel.mode)
    if (targetModel.mode !== 'video') {
      setFirstFrame(null)
      setLastFrame(null)
      setPrompt((prev) => prev.replace(/<FIRST_FRAME>\s*/g, '').replace(/<LAST_FRAME>\s*/g, '').trim())
    }
    if (targetModel.mode === 'video') {
      if (prevMode !== 'video') {
        setAspectRatio('9:16')
      }
      const hasVideos = attachments.some((a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl))
      const imageCount = attachments.filter((a) => a.kind !== 'Video' && !isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)).length
      const hasTags = promptTags.length > 0
      setVideoTask((prev) => {
        if (prev === 'edit' || prev === 'extend' || prev === 'interpolate') return prev
        if (imageCount > 0 || hasTags || hasVideos) return 'reference_to_video'
        return 'text_to_video'
      })
    } else if (targetModel.mode === 'image') {
      if (attachments.some((a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl))) {
        setAttachments((prev) => prev.filter((a) => a.kind !== 'Video' && !isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)))
        setCopyNotice('Video(s) cleared: Image models only support image inputs')
      }
    }
  }

  useEffect(() => {
    if (!isLoading) {
      setLoadingStep(0)
      return
    }
    const interval = setInterval(() => {
      setLoadingStep((s) => (s + 1) % 4)
    }, 1600)
    return () => clearInterval(interval)
  }, [isLoading])

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModalMedia(null)
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [])

  // Restore chat from convex
  useEffect(() => {
    if (!savedChat) return
    if (savedChat.chat) {
      const rawModelId =
        savedChat.chat?.model === 'gemini-omni-1.1-flash-preview' || savedChat.chat?.model === 'gemini-omni-1.1-flash'
          ? 'gemini-omni-1.2-flash'
          : savedChat.chat?.model
      const foundModel = models.find((m) => m.id === rawModelId)
      if (foundModel) {
        setModel(foundModel)
        setMode(foundModel.mode)
        if (foundModel.mode === 'video') {
          setAspectRatio((prev) => (prev === '1:1' ? '9:16' : prev))
        }
      }
    }
    if (savedChat.messages.length) {
      setMessages((prevMessages) => restoreSavedMessages(savedChat.messages, prevMessages))
    }
  }, [savedChat])

  useEffect(() => {
    if (mounted && chatId && chatId !== 'session-init') {
      window.history.replaceState(null, '', `?chat=${chatId}`)
    }
  }, [chatId, mounted])

  async function persistMessages(nextMessages: Message[]) {
    try {
      const formatted = formatMessagesForPersistence(nextMessages)

      const title =
        nextMessages.find((m) => m.role === 'user')?.content.slice(0, 48) ??
        'Editorial Creation'

      const localEntry: LocalSavedChat = {
        chatId,
        title,
        modelId: model.id,
        modelName: model.name,
        createdAt: nextMessages[0]?.timestamp || Date.now(),
        updatedAt: Date.now(),
        messageCount: nextMessages.length,
        projectId: activeProject.id,
      }
      setLocalSavedChats(saveLocalChatSummary(localEntry))

      try {
        await saveChat({
          chatId,
          projectId: activeProject.id,
          title,
          model: model.id,
          messages: formatted,
        })
      } catch (saveErr: any) {
        if (saveErr?.message?.includes('attachmentsPayload') || saveErr?.message?.includes('extra field')) {
          const stripped = formatted.map(({ attachmentsPayload, ...rest }) => rest)
          await saveChat({
            chatId,
            projectId: activeProject.id,
            title,
            model: model.id,
            messages: stripped as any,
          })
        } else {
          throw saveErr
        }
      }
    } catch (e) {
      console.warn('Convex persistence notice:', e)
    }
  }

  async function handleExplicitSaveChat(customTitle?: string) {
    if (!chatId || chatId === 'session-init') return
    const firstUserMsg = messages.find((m) => m.role === 'user')?.content
    const defaultTitle = customTitle || (firstUserMsg ? firstUserMsg.slice(0, 48) : 'Visual Exploration')

    const localEntry: LocalSavedChat = {
      chatId,
      title: defaultTitle,
      modelId: model.id,
      modelName: model.name,
      createdAt: messages[0]?.timestamp || Date.now(),
      updatedAt: Date.now(),
      messageCount: messages.length,
      projectId: activeProject.id,
    }
    const updatedLocal = saveLocalChatSummary(localEntry)
    setLocalSavedChats(updatedLocal)

    void persistMessages(messages)
    setCopyNotice(`Saved to sidebar: "${defaultTitle}"`)
  }

  async function handleDeleteChat(targetChatId: string, e?: React.MouseEvent) {
    e?.stopPropagation()
    const updatedLocal = deleteLocalChatSummary(targetChatId)
    setLocalSavedChats(updatedLocal)

    try {
      await deleteChat({ chatId: targetChatId })
    } catch (err) {
      console.warn('Convex delete chat notice:', err)
    }

    if (chatId === targetChatId) {
      handleStartNewChat()
    }
    setConfirmDeleteChatId(null)
    setCopyNotice('Chat deleted')
  }

  async function handleSaveChatRename(targetChatId: string, newTitle: string) {
    const trimmed = newTitle.trim()
    if (!trimmed) {
      setRenamingChatId(null)
      return
    }

    const updatedLocal = renameLocalChatSummary(targetChatId, trimmed)
    setLocalSavedChats(updatedLocal)

    try {
      await renameChat({ chatId: targetChatId, title: trimmed })
    } catch (err) {
      console.warn('Convex rename chat notice:', err)
    }

    setRenamingChatId(null)
    setRenamingChatTitle('')
    setCopyNotice(`Renamed to "${trimmed}"`)
  }

  function handleStartNewChat() {
    const newId = crypto.randomUUID()
    setChatId(newId)
    setMessages(starterMessages)
    setAttachments([])
    setAttachment(null)
    setFirstFrame(null)
    setLastFrame(null)
    setLastInteractionId(null)
    setPrompt('')
    setDismissedTags(new Set())
    setEditingMessageIndex(null)
    setEditingMessageText('')
    setExpandedTextIndices({})
    setSelectedOutputTabs({})
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `?chat=${newId}`)
    }
    setProjects((prev) => {
      const updated = prev.map((p) => (p.id === activeProjectId ? { ...p, activeChatId: newId } : p))
      saveProjectsToStorage(updated)
      return updated
    })
    setCopyNotice('New chat started')
    requestAnimationFrame(() => textareaRef.current?.focus())
  }

  function handleStartEditMessage(index: number, content: string) {
    setEditingMessageIndex(index)
    setEditingMessageText(content)
  }

  function handleCancelEditMessage() {
    setEditingMessageIndex(null)
    setEditingMessageText('')
  }

  function handleSaveAndResendMessage(index: number) {
    const trimmed = editingMessageText.trim()
    if (!trimmed || isLoading) return
    const targetMsg = messages[index]
    const rawAttachments = targetMsg?.attachments || (targetMsg?.attachment ? [targetMsg.attachment] : undefined) || []

    setLastInteractionId(null)

    if (targetMsg?.model) {
      const matchedModel = models.find((m) => m.id === targetMsg.model)
      if (matchedModel) {
        setModel(matchedModel)
        setMode(matchedModel.mode)
      }
    }
    if (targetMsg?.aspectRatio) {
      setAspectRatio(targetMsg.aspectRatio as AspectRatio)
    }
    if (targetMsg?.resolution) {
      if (mode === 'video' || targetMsg.model?.includes('omni')) {
        setVideoResolution(targetMsg.resolution as VideoResolution)
      } else {
        setImageSize(targetMsg.resolution as ImageSize)
      }
    }
    if (targetMsg?.stylePreset !== undefined) {
      setSelectedStyle(targetMsg.stylePreset)
    }

    const isExtendPrompt = trimmed.toLowerCase().startsWith('extend this')
    const isEditPrompt =
      trimmed.toLowerCase().startsWith('keep everything else the same') ||
      trimmed.toLowerCase().startsWith('edit this') ||
      /\b(replace\s+(?:the\s+)?(?:man|woman|person|character|face|subject|background|sky|clothes|outfit)\s+in\s+(?:the\s+|this\s+)?video|swap\s+(?:the\s+)?face|only\s+face\s+swap)\b/i.test(trimmed)

    let effectiveTask: VideoTask
    let cleanAttachments = [...rawAttachments]

    if (isExtendPrompt) {
      effectiveTask = 'extend'
    } else if (isEditPrompt) {
      effectiveTask = 'edit'
    } else {
      cleanAttachments = rawAttachments.filter(
        (a) => a.name !== 'source_video.mp4' && a.name !== 'last_frame.png' && a.name !== 'keyframe.png'
      )
      const hasVideos = cleanAttachments.some((a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl))
      const imageCount = cleanAttachments.filter((a) => a.kind !== 'Video' && !isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)).length
      effectiveTask =
        imageCount > 1 || (hasVideos && imageCount > 0)
          ? 'reference_to_video'
          : imageCount === 1
            ? 'image_to_video'
            : 'text_to_video'
    }

    setVideoTask(effectiveTask)
    setCopyNotice(
      isExtendPrompt
        ? 'Re-running video extension...'
        : isEditPrompt
          ? 'Re-running video edit...'
          : 'Re-running updated prompt as a clean generation...'
    )

    void submitPrompt(trimmed, cleanAttachments, index)
  }

  function handleResendUserMessage(index: number) {
    if (isLoading) return
    const targetMsg = messages[index]
    if (!targetMsg) return
    const rawAttachments = targetMsg.attachments || (targetMsg.attachment ? [targetMsg.attachment] : undefined) || []

    setLastInteractionId(null)

    if (targetMsg.model) {
      const matchedModel = models.find((m) => m.id === targetMsg.model)
      if (matchedModel) {
        setModel(matchedModel)
        setMode(matchedModel.mode)
      }
    }
    if (targetMsg.aspectRatio) {
      setAspectRatio(targetMsg.aspectRatio as AspectRatio)
    }
    if (targetMsg.resolution) {
      if (mode === 'video' || targetMsg.model?.includes('omni')) {
        setVideoResolution(targetMsg.resolution as VideoResolution)
      } else {
        setImageSize(targetMsg.resolution as ImageSize)
      }
    }
    if (targetMsg.stylePreset !== undefined) {
      setSelectedStyle(targetMsg.stylePreset)
    }

    const isExtendPrompt = targetMsg.content.toLowerCase().startsWith('extend this')
    const isEditPrompt =
      targetMsg.content.toLowerCase().startsWith('keep everything else the same') ||
      targetMsg.content.toLowerCase().startsWith('edit this') ||
      /\b(replace\s+(?:the\s+)?(?:man|woman|person|character|face|subject|background|sky|clothes|outfit)\s+in\s+(?:the\s+|this\s+)?video|swap\s+(?:the\s+)?face|only\s+face\s+swap)\b/i.test(targetMsg.content)

    let effectiveTask: VideoTask
    let cleanAttachments = [...rawAttachments]

    if (isExtendPrompt) {
      effectiveTask = 'extend'
    } else if (isEditPrompt) {
      effectiveTask = 'edit'
    } else {
      cleanAttachments = rawAttachments.filter(
        (a) => a.name !== 'source_video.mp4' && a.name !== 'last_frame.png' && a.name !== 'keyframe.png'
      )
      const hasVideos = cleanAttachments.some((a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl))
      const imageCount = cleanAttachments.filter((a) => a.kind !== 'Video' && !isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)).length
      effectiveTask =
        imageCount > 1 || (hasVideos && imageCount > 0)
          ? 'reference_to_video'
          : imageCount === 1
            ? 'image_to_video'
            : 'text_to_video'
    }

    setVideoTask(effectiveTask)
    setCopyNotice(
      isExtendPrompt
        ? 'Resending video extension...'
        : isEditPrompt
          ? 'Resending video edit...'
          : 'Resending prompt as a clean generation...'
    )

    void submitPrompt(targetMsg.content, cleanAttachments, index)
  }

  async function submitPrompt(
    overridePrompt?: string,
    overrideAttachments?: MediaAttachment[],
    truncateFromIndex?: number
  ) {
    let finalPrompt = (overridePrompt ?? prompt).trim()
    if (!finalPrompt || isLoading) return

    if (selectedStyle && mode === 'image') {
      const preset = STYLE_PRESETS.find((p) => p.id === selectedStyle)
      if (preset && !finalPrompt.includes(preset.name)) {
        finalPrompt += preset.promptSuffix
      }
    }

    const baseAttachments = overrideAttachments ?? attachments
    const isSourceVideoTask = mode === 'video' && (videoTask === 'edit' || videoTask === 'extend')

    const interpolationActive =
      mode === 'video' &&
      !isSourceVideoTask &&
      overrideAttachments === undefined &&
      (videoTask === 'interpolate' || Boolean(firstFrame || lastFrame))
    const frameAttachments =
      interpolationActive && (firstFrame || lastFrame)
        ? [firstFrame, lastFrame].filter((f): f is MediaAttachment => Boolean(f))
        : []
    if (frameAttachments.length > 0 && !firstFrame) {
      setCopyNotice('Interpolation needs a first frame — drop, paste or click the FIRST FRAME box.')
      return
    }
    const sourceVideoInPayload = baseAttachments.find(
      (a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)
    )
    let measuredSourceSeconds: number | null = null
    if (isSourceVideoTask && sourceVideoInPayload) {
      measuredSourceSeconds = await probeVideoDuration(
        sourceVideoInPayload.uploadUrl || sourceVideoInPayload.dataUrl
      )
      const verdict = validateSourceVideoDuration(
        measuredSourceSeconds,
        videoTask === 'edit' ? 'edit' : 'extend',
        activeMaxSourceVideoSeconds
      )
      if (!verdict.ok) {
        setCopyNotice(verdict.message)
        return
      }
    }

    const attachmentsToProcess =
      frameAttachments.length > 0
        ? [
          ...frameAttachments,
          ...baseAttachments.filter(
            (a) =>
              !frameAttachments.some(
                (f) =>
                  (f.uploadUrl || f.dataUrl) === (a.uploadUrl || a.dataUrl) ||
                  (f.dataUrl && f.dataUrl === a.dataUrl) ||
                  (f.uploadUrl && f.uploadUrl === a.uploadUrl)
              )
          ),
        ]
        : baseAttachments

    let activeAttachments = [...attachmentsToProcess]
    try {
      activeAttachments = await Promise.all(
        attachmentsToProcess.map(async (att) => {
          if (!att.uploadUrl || att.dataUrl.startsWith('blob:') || att.dataUrl.startsWith('data:')) {
            try {
              if (att.dataUrl.startsWith('blob:')) {
                const blobRes = await fetch(att.dataUrl)
                const blob = await blobRes.blob()
                const formData = new FormData()
                formData.append('file', blob, att.name)
                formData.append('mode', mode)
                formData.append('chatId', chatId)
                formData.append('projectId', activeProjectId)

                const upRes = await fetch('/api/upload', {
                  method: 'POST',
                  body: formData,
                })
                if (upRes.ok) {
                  const upData = await upRes.json()
                  if (upData.url) {
                    const isImg = att.kind === 'Image' && !isVideoMedia(att.kind, upData.url)
                    const inlineBase64 = isImg
                      ? await new Promise<string>((resolve) => {
                        const reader = new FileReader()
                        reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '')
                        reader.onerror = () => resolve('')
                        reader.readAsDataURL(blob)
                      })
                      : ''
                    return {
                      ...att,
                      dataUrl: inlineBase64 || upData.url,
                      uploadUrl: upData.url,
                      size: upData.size || att.size,
                    }
                  }
                }

                const base64Data = await new Promise<string>((resolve) => {
                  const reader = new FileReader()
                  reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '')
                  reader.onerror = () => resolve('')
                  reader.readAsDataURL(blob)
                })
                if (base64Data) {
                  return {
                    ...att,
                    dataUrl: base64Data,
                    size: att.size || blob.size,
                  }
                }
              } else if (att.dataUrl.startsWith('data:')) {
                const upRes = await fetch('/api/upload', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    dataUrl: att.dataUrl,
                    name: att.name,
                    mimeType: att.mimeType,
                    mode,
                    chatId,
                    projectId: activeProjectId,
                  }),
                })
                if (upRes.ok) {
                  const upData = await upRes.json()
                  if (upData.url) {
                    const isImg = att.kind === 'Image' && !isVideoMedia(att.kind, upData.url)
                    return {
                      ...att,
                      dataUrl: isImg && att.dataUrl.startsWith('data:') ? att.dataUrl : upData.url,
                      uploadUrl: upData.url,
                      size: upData.size || att.size,
                    }
                  }
                }
              }
            } catch (err) {
              console.warn('Background upload on submit notice:', err)
            }
          }
          return att
        })
      )
    } catch (e) {
      console.warn('Attachment upload batch notice:', e)
    }

    let effectiveAttachments = [...activeAttachments]
    const hasInitialVideos = effectiveAttachments.some((a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl))
    const isPromptExplicitEdit =
      hasInitialVideos &&
      (/^(keep everything else the same\b|edit this video\b|modify this video\b)/i.test(finalPrompt.trim()) ||
        /\b(replace\s+(?:the\s+)?(?:man|woman|person|character|face|subject|background|sky|clothes|outfit)\s+in\s+(?:the\s+|this\s+)?video|swap\s+(?:the\s+)?face|only\s+face\s+swap)\b/i.test(finalPrompt.trim()))
    const isPromptExplicitExtend =
      hasInitialVideos &&
      /^(extend this video\b|extend this scene\b|continue the video\b)/i.test(finalPrompt.trim())
    const effectiveSubmitVideoTask: VideoTask =
      videoTask === 'edit' || videoTask === 'extend' || videoTask === 'interpolate'
        ? videoTask
        : isPromptExplicitEdit
          ? 'edit'
          : isPromptExplicitExtend
            ? 'extend'
            : videoTask

    const isBranchOrResend = truncateFromIndex !== undefined
    const isExplicitChain = !isBranchOrResend && (effectiveSubmitVideoTask === 'extend' || effectiveSubmitVideoTask === 'edit')
    let interactionIdToSend = isExplicitChain
      ? lastInteractionId
      : !isBranchOrResend && mode === 'chat'
        ? lastInteractionId
        : null

    if ((effectiveSubmitVideoTask === 'extend' || effectiveSubmitVideoTask === 'edit') && !hasInitialVideos) {
      const lastVideoMsg = [...messages].reverse().find((m) => m.mediaKind === 'Video' && m.mediaUrl)
      if (lastVideoMsg && lastVideoMsg.mediaUrl) {
        const targetUrl = lastVideoMsg.mediaUrl
        const autoAttachment: MediaAttachment = {
          name: 'source_video.mp4',
          kind: 'Video',
          mimeType: 'video/mp4',
          dataUrl: targetUrl,
          uploadUrl: targetUrl,
        }
        effectiveAttachments.push(autoAttachment)
        if (lastVideoMsg.interactionId && !interactionIdToSend) {
          interactionIdToSend = lastVideoMsg.interactionId
        }
      }
    }

    const requestedReferenceTags =
      overridePrompt === undefined
        ? promptTags.filter((tag) => !dismissedTags.has(tag))
        : extractTags(finalPrompt)

    if (effectiveSubmitVideoTask === 'extend' || effectiveSubmitVideoTask === 'edit') {
      const sourceClip = effectiveAttachments.find(
        (a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)
      )
      const sourceClipUrl = sourceClip?.uploadUrl || sourceClip?.dataUrl

      if (!sourceClipUrl && !lastInteractionId) {
        setCopyNotice(
          `Add the source video to ${effectiveSubmitVideoTask} — drop, paste or click the ${effectiveSubmitVideoTask === 'edit' ? 'EDIT' : 'EXTEND'} SOURCE box.`
        )
        return
      }
      if (sourceClipUrl) {
        if (measuredSourceSeconds === null) {
          measuredSourceSeconds = await probeVideoDuration(sourceClipUrl)
        }
        const durationVerdict = validateSourceVideoDuration(
          measuredSourceSeconds,
          effectiveSubmitVideoTask === 'edit' ? 'edit' : 'extend',
          activeMaxSourceVideoSeconds
        )
        if (!durationVerdict.ok) {
          setCopyNotice(durationVerdict.message)
          return
        }

        const hasAutoKeyframe = effectiveAttachments.some(
          (a) => a.name === 'last_frame.png' || a.name === 'keyframe.png' || a.name === 'fallback_frame.png'
        )
        if (!hasAutoKeyframe && effectiveSubmitVideoTask === 'extend') {
          const vidAttachment = effectiveAttachments.find(
            (a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)
          )
          const vidUrl = vidAttachment?.uploadUrl || vidAttachment?.dataUrl
          if (vidUrl) {
            try {
              const frameData = await captureVideoLastFrame(vidUrl)
              if (frameData) {
                effectiveAttachments.push({
                  name: 'last_frame.png',
                  kind: 'Image',
                  mimeType: 'image/png',
                  dataUrl: frameData,
                  uploadUrl: frameData,
                })
              }
            } catch (e) {
              console.warn('Pre-submit frame capture notice:', e)
            }
          }
        }
      }
    }

    const primaryEffectiveAttachment = effectiveAttachments[0] ?? null

    const clientReferences = requestedReferenceTags
      .map((tag) => getReferenceTag(referencesByTag, tag))
      .filter((r): r is ReferenceItem => Boolean(r && (r.url || (r as any).dataUrl)))
      .map((r) => ({
        tag: r.tag,
        url: r.url,
        dataUrl: (r as any).dataUrl,
        label: r.label,
        mimeType: r.mimeType,
      }))

    const hasVideos = effectiveAttachments.some((a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl))
    const imageCount = effectiveAttachments.filter(
      (a) =>
        a.kind !== 'Video' &&
        !isVideoMedia(a.kind, a.uploadUrl || a.dataUrl) &&
        a.name !== 'last_frame.png' &&
        a.name !== 'keyframe.png' &&
        a.name !== 'fallback_frame.png'
    ).length
    const refCount = requestedReferenceTags.length

    const isExplicitExtendOrEdit = effectiveSubmitVideoTask === 'extend' || effectiveSubmitVideoTask === 'edit'
    const isInterpolationTask =
      !isExplicitExtendOrEdit &&
      mode === 'video' &&
      (effectiveSubmitVideoTask === 'interpolate' || Boolean(firstFrame && lastFrame))
    let taskForRequest = effectiveSubmitVideoTask

    if (isInterpolationTask) {
      taskForRequest = 'interpolate'
      setVideoTask('interpolate')
    } else if (!isExplicitExtendOrEdit) {
      if (videoTask === 'reference_to_video' && (refCount > 0 || imageCount > 0 || hasVideos)) {
        taskForRequest = 'reference_to_video'
      } else if (
        videoTask === 'image_to_video' &&
        imageCount > 0 &&
        !hasVideos &&
        (Boolean(firstFrame) || (imageCount === 1 && refCount === 0))
      ) {
        taskForRequest = 'image_to_video'
      } else if (refCount > 0 || imageCount > 1 || (hasVideos && imageCount > 0)) {
        taskForRequest = 'reference_to_video'
        setVideoTask('reference_to_video')
      } else if (imageCount === 1 && !hasVideos) {
        taskForRequest = 'image_to_video'
        setVideoTask('image_to_video')
      } else if (hasVideos) {
        taskForRequest = 'reference_to_video'
        setVideoTask('reference_to_video')
      } else if (mode === 'video' || model.mode === 'video') {
        taskForRequest = 'text_to_video'
        setVideoTask('text_to_video')
      }
    } else if (!hasVideos && !interactionIdToSend) {
      taskForRequest = 'text_to_video'
      setVideoTask('text_to_video')
    }

    const isExplicitVideoPrompt =
      /\b(generate\s+(a\s+)?(10\s*s\s+|5\s*s\s+)?video|render\s+(a\s+)?video|create\s+(a\s+)?(10\s*s\s+|5\s*s\s+)?video|make\s+(a\s+)?(10\s*s\s+|5\s*s\s+)?video|synthesize\s+(a\s+)?video)\b/i.test(finalPrompt)

    const isVideoRequest =
      mode === 'video' ||
      model.mode === 'video' ||
      (mode !== 'chat' && hasVideos) ||
      (mode !== 'chat' && isExplicitVideoPrompt && (effectiveAttachments.length > 0 || requestedReferenceTags.length > 0))

    if (isVideoRequest && !isExplicitExtendOrEdit && !isInterpolationTask) {
      if (videoTask === 'reference_to_video' && (refCount > 0 || imageCount > 0 || hasVideos)) {
        taskForRequest = 'reference_to_video'
      } else if (
        videoTask === 'image_to_video' &&
        imageCount > 0 &&
        !hasVideos &&
        (Boolean(firstFrame) || (imageCount === 1 && refCount === 0))
      ) {
        taskForRequest = 'image_to_video'
      } else if (refCount > 0 || imageCount > 1 || (hasVideos && imageCount > 0)) {
        taskForRequest = 'reference_to_video'
        setVideoTask('reference_to_video')
      } else if (imageCount === 1 && !hasVideos) {
        taskForRequest = 'image_to_video'
        setVideoTask('image_to_video')
      } else if (hasVideos) {
        taskForRequest = 'reference_to_video'
        setVideoTask('reference_to_video')
      } else {
        taskForRequest = 'text_to_video'
        setVideoTask('text_to_video')
      }
    }

    if (isInterpolationTask && !finalPrompt.includes('<LAST_FRAME>')) {
      finalPrompt = `<FIRST_FRAME> <LAST_FRAME> ${finalPrompt}`.trim()
    }

    const targetMode = isVideoRequest ? 'video' : model.mode
    const parsedVideoDurSec = Number.parseInt(String(videoDuration).replace(/s$/i, ''), 10)
    const needsOmni12Model =
      (Number.isFinite(parsedVideoDurSec) && parsedVideoDurSec > 10) ||
      videoResolution !== '720p'
    const targetModelId = isVideoRequest
      ? needsOmni12Model
        ? 'gemini-omni-1.2-flash'
        : model.mode === 'video'
          ? model.id
          : 'gemini-omni-1.2-flash'
      : model.id

    if (isVideoRequest && mode !== 'video') {
      setMode('video')
      setAspectRatio((prev) => (prev === '1:1' ? '9:16' : prev))
      const omniModel = models.find((m) => m.id === 'gemini-omni-1.2-flash') ?? models.find((m) => m.id.includes('omni')) ?? models[3]
      if (omniModel) setModel(omniModel)
      setCopyNotice('Auto-switched to Gemini Omni 1.2 Flash Video Studio for video generation request')
    } else if (isVideoRequest && needsOmni12Model && model.id !== 'gemini-omni-1.2-flash') {
      const omniModel = models.find((m) => m.id === 'gemini-omni-1.2-flash')
      if (omniModel) setModel(omniModel)
    }

    const userVisibleAttachments = effectiveAttachments.filter(
      (a) => a.name !== 'last_frame.png' && a.name !== 'keyframe.png' && a.name !== 'fallback_frame.png'
    )
    const primaryUserAttachment = userVisibleAttachments[0] ?? primaryEffectiveAttachment ?? null

    const userMessage: Message = {
      role: 'user',
      content: finalPrompt,
      attachments: userVisibleAttachments.length > 0 ? userVisibleAttachments : undefined,
      attachment: primaryUserAttachment ?? undefined,
      mediaUrl: primaryUserAttachment?.uploadUrl || primaryUserAttachment?.dataUrl,
      aspectRatio,
      resolution: isVideoRequest ? videoResolution : imageSize,
      stylePreset: selectedStyle ?? undefined,
      systemPrompt: activeSystemPrompt || undefined,
      systemRulePreset: isSystemRuleEnabled && systemRuleId !== 'none' ? systemRuleId : undefined,
      model: targetModelId,
      timestamp: Date.now(),
      referenceTags: requestedReferenceTags.length > 0 ? requestedReferenceTags : undefined,
      references: clientReferences.length > 0 ? clientReferences : undefined,
    }

    if (isBranchOrResend) {
      setLastInteractionId(null)
    }

    const baseMessages = truncateFromIndex !== undefined ? messages.slice(0, truncateFromIndex) : messages
    const nextMessages = [...baseMessages, userMessage]
    setMessages(nextMessages)
    void persistMessages(nextMessages)
    setPrompt('')
    setAttachments([])
    setFirstFrame(null)
    setLastFrame(null)
    setEditingMessageIndex(null)
    setEditingMessageText('')
    setIsLoading(true)

    if (videoTask === 'extend' || videoTask === 'edit' || videoTask === 'interpolate') {
      setVideoTask('text_to_video')
    }

    // PARALLEL API CALL DISPATCH FOR MULTIPLE VIDEO TAKES
    if (isVideoRequest && outputCount > 1) {
      const initialTakes: ParallelTakeProgress[] = Array.from({ length: outputCount }, (_, idx) => ({
        index: idx + 1,
        status: 'generating',
        stepText: `[Take 0${idx + 1}/0${outputCount}] DISPATCH: Vertex AI Omni interaction initializing in parallel`,
      }))
      setParallelTakesProgress(initialTakes)

      const motionPhrases = [
        'SYNTHESIS: Latent 24fps temporal vector graph',
        'SAMPLING: Keyframe motion continuous flow render',
        'ACOUSTICS: Synchronized binaural foley render',
        'POLLING: Vertex AI Omni generation in progress',
        'ENCODING: High-bitrate MP4 sequence finalization',
      ]

      const stepTimer = setInterval(() => {
        setParallelTakesProgress((prev) => {
          if (!prev) return null
          return prev.map((t) => {
            if (t.status !== 'generating') return t
            const phrase = motionPhrases[Math.floor(Math.random() * motionPhrases.length)]
            return {
              ...t,
              stepText: `[Take 0${t.index}/0${outputCount}] ${phrase}`,
            }
          })
        })
      }, 3000)

      try {
        const takePromises = Array.from({ length: outputCount }, async (_, idx) => {
          const takeNum = idx + 1
          try {
            if (idx > 0) {
              await new Promise((r) => setTimeout(r, idx * 1200))
            }

            const takeInteractionId = idx === 0 ? interactionIdToSend : null

            let res = await fetch('/api/chat', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                prompt: finalPrompt,
                model: targetModelId,
                mode: targetMode,
                aspectRatio,
                resolution: videoResolution,
                duration: isVideoRequest ? videoDuration : undefined,
                delivery: isVideoRequest ? videoDelivery : undefined,
                task: taskForRequest,
                cameraPreset,
                audioMood,
                imageSize,
                thinkingLevel,
                outputCount: 1,
                takeIndex: takeNum,
                previousInteractionId: takeInteractionId || undefined,
                attachments: effectiveAttachments,
                attachment: primaryEffectiveAttachment,
                referenceTags: requestedReferenceTags,
                references: clientReferences,
                projectId: activeProjectId,
                systemPrompt: activeSystemPrompt || undefined,
              }),
            })

            let data = await res.json().catch(() => null)

            const isRetryableError =
              !res.ok &&
              (res.status === 429 ||
                res.status >= 500 ||
                data?.statusCode === 429 ||
                data?.error?.toLowerCase().includes('resource') ||
                data?.error?.toLowerCase().includes('quota') ||
                data?.error?.toLowerCase().includes('429') ||
                data?.error?.toLowerCase().includes('speech edit') ||
                data?.error?.toLowerCase().includes('concurrency'))

            if (isRetryableError) {
              const isSpeechErr = data?.error?.toLowerCase().includes('speech edit')
              setParallelTakesProgress((prev) =>
                prev
                  ? prev.map((t) =>
                    t.index === takeNum
                      ? {
                        ...t,
                        stepText: isSpeechErr
                          ? `[Take 0${takeNum}] Continuing seamlessly via keyframe render...`
                          : `[Take 0${takeNum}] Transient notice — retrying standalone take in 3s...`,
                      }
                      : t
                  )
                  : null
              )
              await new Promise((r) => setTimeout(r, 2000 + idx * 800))
              const keyframeImg = effectiveAttachments.find(
                (a) => a.name === 'last_frame.png' || a.name === 'keyframe.png' || a.name === 'fallback_frame.png'
              )
              const userRefImgs = effectiveAttachments.filter((a) => a.kind === 'Image' && a !== keyframeImg)
              const retryAttachments = isSpeechErr && keyframeImg ? [keyframeImg, ...userRefImgs] : effectiveAttachments
              const retryTask = isSpeechErr && keyframeImg ? 'image_to_video' : taskForRequest

              res = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  prompt: finalPrompt,
                  model: targetModelId,
                  mode: 'video',
                  aspectRatio,
                  resolution: videoResolution,
                  duration: isVideoRequest ? videoDuration : undefined,
                  delivery: isVideoRequest ? videoDelivery : undefined,
                  task: retryTask,
                  cameraPreset,
                  audioMood,
                  imageSize,
                  thinkingLevel,
                  outputCount: 1,
                  takeIndex: takeNum,
                  previousInteractionId: undefined,
                  attachments: retryAttachments,
                  attachment: retryAttachments[0] ?? null,
                  referenceTags: requestedReferenceTags,
                  references: clientReferences,
                  projectId: activeProjectId,
                  systemPrompt: activeSystemPrompt || undefined,
                }),
              })
              data = await res.json().catch(() => null)
            }

            if (!res.ok || data?.isError || data?.error || !data?.mediaUrl) {
              const err = data?.error || data?.message || `HTTP ${res.status}: Take ${takeNum} failed`
              setParallelTakesProgress((prev) =>
                prev ? prev.map((t) => (t.index === takeNum ? { ...t, status: 'error', error: err, stepText: `Failed: ${err}` } : t)) : null
              )
              return { success: false, takeNum, error: err, data }
            }

            setParallelTakesProgress((prev) =>
              prev
                ? prev.map((t) =>
                  t.index === takeNum
                    ? {
                      ...t,
                      status: 'completed',
                      url: data.mediaUrl,
                      interactionId: data.interactionId,
                      stepText: `Take ${takeNum} Rendered Successfully`,
                    }
                    : t
                )
                : null
            )
            return { success: true, takeNum, url: data.mediaUrl as string, data }
          } catch (err: any) {
            const errStr = err?.message || `Network error for Take ${takeNum}`
            setParallelTakesProgress((prev) =>
              prev ? prev.map((t) => (t.index === takeNum ? { ...t, status: 'error', error: errStr, stepText: `Failed: ${errStr}` } : t)) : null
            )
            return { success: false, takeNum, error: errStr }
          }
        })

        const settledResults = await Promise.all(takePromises)
        clearInterval(stepTimer)

        const successfulTakes = settledResults.filter((r) => r.success && r.url)
        if (successfulTakes.length === 0) {
          const firstErr = settledResults.find((r) => !r.success)
          const errorMsg = firstErr?.error || 'All parallel video generation calls failed.'
          const errorAssistantMessage: Message = {
            role: 'assistant',
            content: `Gemini Omni Video Error: ${errorMsg}`,
            isError: true,
            errorDetails: JSON.stringify(settledResults, null, 2),
            model: model.id,
            resolution: videoResolution,
            retryPrompt: finalPrompt,
            timestamp: Date.now(),
          }
          const completedMessages = [...nextMessages, errorAssistantMessage]
          setMessages(completedMessages)
          void persistMessages(completedMessages)
          return
        }

        const validUrls = successfulTakes.map((r) => r.url!)
        const firstSuccessData = successfulTakes[0].data

        const firstTakeChainable = firstSuccessData?.mediaItems?.[0]?.chainable !== false
        if (firstSuccessData?.interactionId && firstTakeChainable) {
          setLastInteractionId(firstSuccessData.interactionId)
        }

        const reportedParallelModel = firstSuccessData?.model || targetModelId
        const reportedParallelDuration = firstSuccessData?.duration || videoDuration

        const assistantMessage: Message = {
          role: 'assistant',
          content:
            firstSuccessData?.text ||
            `🎬 **Gemini Omni Flash Video (${validUrls.length} Take${validUrls.length > 1 ? 's' : ''} Rendered in Parallel)**\n\n• **Prompt:** "${finalPrompt}"\n• **Outputs:** ${validUrls.length} of ${outputCount} parallel takes rendered\n• **Duration:** ${reportedParallelDuration}\n• **Resolution:** ${videoResolution}\n• **Aspect Ratio:** ${aspectRatio}\n• **Model:** ${reportedParallelModel}\n\n*Cinematic motion sequence synthesized directly via Google Gemini Omni Interactions API.*`,
          mediaUrl: validUrls[0],
          mediaUrls: validUrls,
          outputCount: validUrls.length,
          mediaKind: 'Video',
          storageProvider: firstSuccessData?.storageProvider,
          bunnyPath: firstSuccessData?.bunnyPath,
          aspectRatio: firstSuccessData?.aspectRatio || aspectRatio,
          resolution: firstSuccessData?.resolution || videoResolution,
          duration: reportedParallelDuration,
          model: reportedParallelModel,
          retryPrompt: finalPrompt,
          interactionId: firstSuccessData?.interactionId,
          mediaItems: settledResults.flatMap((r) => r.data?.mediaItems ?? []),
          timestamp: Date.now(),
          parallelTakes: settledResults.map((r, i) => ({
            index: i + 1,
            status: r.success ? 'completed' : 'error',
            url: r.url,
            interactionId: r.data?.interactionId,
            error: r.error,
          })),
          ...responseReferenceTags(firstSuccessData),
        }

        const newMediaBatch: ProjectMediaItem[] = successfulTakes.map((takeResult, idx) => {
          const itemUrl = takeResult.url!
          const nameSuffix = validUrls.length > 1 ? ` (Take #${idx + 1}/${validUrls.length})` : ''
          return {
            id: `media-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
            projectId: activeProject.id,
            kind: 'video',
            url: itemUrl,
            name: `${finalPrompt.slice(0, 36)}${nameSuffix}`,
            prompt: finalPrompt,
            modelId: takeResult.data?.model || reportedParallelModel,
            modelName: model.name,
            aspectRatio: takeResult.data?.aspectRatio || aspectRatio,
            resolution: takeResult.data?.resolution || videoResolution,
            duration: takeResult.data?.duration || reportedParallelDuration,
            storageProvider: takeResult.data?.storageProvider,
            createdAt: Date.now() + idx,
          }
        })
        setProjectMedia(addProjectMediaItems(activeProject.id, newMediaBatch))

        const completedMessages = [...nextMessages, assistantMessage]
        const newMsgIndex = completedMessages.length - 1
        setSelectedOutputTabs((prev) => ({ ...prev, [newMsgIndex]: -1 }))
        setMessages(completedMessages)
        void persistMessages(completedMessages)
        return
      } catch (parallelErr: any) {
        clearInterval(stepTimer)
        const errorAssistantMessage: Message = {
          role: 'assistant',
          content: parallelErr?.message || 'Parallel video generation failed',
          isError: true,
          model: model.id,
          resolution: videoResolution,
          timestamp: Date.now(),
        }
        const completedMessages = [...nextMessages, errorAssistantMessage]
        setMessages(completedMessages)
        void persistMessages(completedMessages)
        return
      } finally {
        clearInterval(stepTimer)
        setParallelTakesProgress(null)
        setIsLoading(false)
        setAttachment(null)
        setDismissedTags(new Set())
      }
    }

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: finalPrompt,
          model: targetModelId,
          mode: targetMode,
          aspectRatio,
          resolution: videoResolution,
          duration: isVideoRequest ? videoDuration : undefined,
          delivery: isVideoRequest ? videoDelivery : undefined,
          task: taskForRequest,
          cameraPreset,
          audioMood,
          imageSize,
          thinkingLevel,
          outputCount,
          previousInteractionId: interactionIdToSend || undefined,
          attachments: effectiveAttachments,
          attachment: primaryEffectiveAttachment,
          referenceTags: requestedReferenceTags,
          references: clientReferences,
          projectId: activeProjectId,
          systemPrompt: activeSystemPrompt || undefined,
        }),
      })

      let activeResponse = response
      let activeData = await response.json().catch(() => null)

      if (!activeResponse.ok || activeData?.isError || activeData?.error) {
        const errStr = (activeData?.error || activeData?.message || '').toLowerCase()
        if (errStr.includes('speech edit') || errStr.includes('speech edits')) {
          setCopyNotice('Speech edit restriction detected — continuing seamlessly from keyframe...')
          const keyframeImg = effectiveAttachments.find(
            (a) => a.name === 'last_frame.png' || a.name === 'keyframe.png' || a.name === 'fallback_frame.png'
          )
          const userRefImgs = effectiveAttachments.filter((a) => a.kind === 'Image' && a !== keyframeImg)
          const retryAttachments = keyframeImg ? [keyframeImg, ...userRefImgs] : effectiveAttachments
          try {
            const retryRes = await fetch('/api/chat', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                prompt: finalPrompt,
                model: targetModelId,
                mode: targetMode,
                aspectRatio,
                resolution: videoResolution,
                duration: isVideoRequest ? videoDuration : undefined,
                delivery: isVideoRequest ? videoDelivery : undefined,
                task: keyframeImg ? 'image_to_video' : taskForRequest,
                cameraPreset,
                audioMood,
                imageSize,
                thinkingLevel,
                outputCount,
                previousInteractionId: undefined,
                attachments: retryAttachments,
                attachment: retryAttachments[0] ?? null,
                referenceTags: requestedReferenceTags,
                references: clientReferences,
                projectId: activeProjectId,
                systemPrompt: activeSystemPrompt || undefined,
              }),
            })
            const retryData = await retryRes.json().catch(() => null)
            if (retryRes.ok && !retryData?.isError && !retryData?.error && (retryData?.mediaUrl || retryData?.mediaUrls)) {
              activeResponse = retryRes
              activeData = retryData
            }
          } catch (retryFetchErr) {
            console.warn('Speech edit client retry notice:', retryFetchErr)
          }
        }
      }

      if (!activeResponse.ok || activeData?.isError || activeData?.error) {
        const errorMsg = activeData?.error || activeData?.message || `HTTP ${activeResponse.status}: Pipeline request failed`
        const errorAssistantMessage: Message = {
          role: 'assistant',
          content: errorMsg,
          isError: true,
          errorDetails: activeData?.details,
          errorActionHint: activeData?.actionHint,
          errorActionUrl: activeData?.actionUrl,
          errorStatusCode: activeData?.statusCode || activeResponse.status,
          textAnswer: activeData?.text,
          retryPrompt: finalPrompt,
          model: activeData?.model || model.id,
          resolution: activeData?.resolution || (mode === 'video' ? videoResolution : imageSize),
          timestamp: Date.now(),
          ...responseReferenceTags(activeData),
        }
        const completedMessages = [...nextMessages, errorAssistantMessage]
        setMessages(completedMessages)
        void persistMessages(completedMessages)
        return
      }

      const activeTakeChainable = activeData.mediaItems?.[0]?.chainable !== false
      if (activeData.interactionId && activeTakeChainable) {
        setLastInteractionId(activeData.interactionId)
      }

      const isVideo =
        activeData.mediaKind === 'Video' ||
        (model.mode === 'video' && activeData.mediaKind !== 'Image')

      const assistantMessage: Message = {
        role: 'assistant',
        content: activeData.text || 'Directive synthesized successfully.',
        mediaUrl: activeData.mediaUrl,
        mediaUrls: activeData.mediaUrls || (activeData.mediaUrl ? [activeData.mediaUrl] : undefined),
        outputCount: activeData.outputCount || (activeData.mediaUrls ? activeData.mediaUrls.length : (activeData.mediaUrl ? 1 : undefined)),
        mediaKind: isVideo ? 'Video' : activeData.mediaUrl ? 'Image' : undefined,
        storageProvider: activeData.storageProvider,
        bunnyPath: activeData.bunnyPath,
        mediaMimeType: activeData.mediaMimeType,
        mediaSize: activeData.mediaSize,
        storageWarning: activeData.storageWarning,
        aspectRatio: activeData.aspectRatio || aspectRatio,
        resolution: activeData.resolution || activeData.imageSize,
        duration: activeData.duration || (isVideo ? videoDuration : undefined),
        model: activeData.model || targetModelId,
        retryPrompt: finalPrompt,
        interactionId: activeData.interactionId,
        previousInteractionId: activeData.previousInteractionId,
        mediaItems: activeData.mediaItems,
        serverStateCached: activeData.serverStateCached,
        systemPrompt: activeData.systemPrompt || activeSystemPrompt || undefined,
        timestamp: Date.now(),
        ...responseReferenceTags(activeData),
      }

      if (activeData.storageWarning) setCopyNotice(activeData.storageWarning)

      const allGeneratedUrls: string[] =
        Array.isArray(activeData.mediaUrls) && activeData.mediaUrls.length > 0
          ? activeData.mediaUrls
          : activeData.mediaUrl
            ? [activeData.mediaUrl]
            : []

      if (allGeneratedUrls.length > 0) {
        const newMediaBatch: ProjectMediaItem[] = allGeneratedUrls.map((itemUrl, idx) => {
          const nameSuffix = allGeneratedUrls.length > 1 ? ` (Take #${idx + 1}/${allGeneratedUrls.length})` : ''
          return {
            id: `media-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
            projectId: activeProject.id,
            kind: isVideo ? 'video' : 'image',
            url: itemUrl,
            name: `${finalPrompt.slice(0, 36)}${nameSuffix}`,
            prompt: finalPrompt,
            modelId: activeData.model || targetModelId,
            modelName: model.name,
            aspectRatio: activeData.aspectRatio || aspectRatio,
            resolution: activeData.resolution || (isVideo ? videoResolution : imageSize),
            duration: isVideo ? (activeData.duration || videoDuration) : undefined,
            storageProvider: activeData.storageProvider,
            createdAt: Date.now() + idx,
          }
        })
        setProjectMedia(addProjectMediaItems(activeProject.id, newMediaBatch))
      }

      const completedMessages = [...nextMessages, assistantMessage]
      if (assistantMessage.mediaUrls && assistantMessage.mediaUrls.length > 1) {
        const newMsgIndex = completedMessages.length - 1
        setSelectedOutputTabs((prev) => ({ ...prev, [newMsgIndex]: -1 }))
      }
      setMessages(completedMessages)
      void persistMessages(completedMessages)
    } catch (err: any) {
      const errorMsg = err?.message || 'Network error: Unable to connect to studio pipeline.'
      const errorAssistantMessage: Message = {
        role: 'assistant',
        content: errorMsg,
        isError: true,
        errorDetails: err?.stack || String(err),
        retryPrompt: finalPrompt,
        model: model.id,
        resolution: mode === 'video' ? videoResolution : imageSize,
        timestamp: Date.now(),
      }
      setMessages([...nextMessages, errorAssistantMessage])
      void persistMessages([...nextMessages, errorAssistantMessage])
    } finally {
      setParallelTakesProgress(null)
      setIsLoading(false)
      setAttachment(null)
      setDismissedTags(new Set())
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void submitPrompt()
    }
  }

  async function chooseFiles(fileList?: FileList | File[] | null) {
    if (!fileList || fileList.length === 0) return
    const incomingFiles = Array.from(fileList)
    const hasAnyVideo = incomingFiles.some((f) => f.type.startsWith('video/'))

    let currentMode = mode
    if (hasAnyVideo && mode === 'image') {
      currentMode = 'video'
      setMode('video')
      setAspectRatio((prev) => (prev === '1:1' ? '9:16' : prev))
      const omniModel =
        models.find((m) => m.id === 'gemini-omni-1.2-flash') ??
        models.find((m) => m.mode === 'video') ??
        models[3]
      if (omniModel) setModel(omniModel)
      setCopyNotice('Auto-switched to Gemini Omni Video Studio for video input')
    }

    let existingVideos = attachments.filter((a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)).length
    let existingImages = attachments.filter((a) => a.kind !== 'Video' && !isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)).length

    const isPromptEditInChoose =
      /^(keep everything else the same\b|edit this video\b|modify this video\b)/i.test(prompt.trim()) ||
      /\b(replace\s+(?:the\s+)?(?:man|woman|person|character|face|subject|background|sky|clothes|outfit)\s+in\s+(?:the\s+|this\s+)?video|swap\s+(?:the\s+)?face|only\s+face\s+swap)\b/i.test(prompt.trim())
    const isPromptExtendInChoose = /^(extend this video\b|extend this scene\b|continue the video\b)/i.test(prompt.trim())
    const isSourceTask =
      currentMode === 'video' &&
      (videoTask === 'edit' || videoTask === 'extend' || isPromptEditInChoose || isPromptExtendInChoose)
    if (currentMode === 'video' && isPromptEditInChoose && videoTask !== 'edit') {
      setVideoTask('edit')
    } else if (currentMode === 'video' && isPromptExtendInChoose && videoTask !== 'extend') {
      setVideoTask('extend')
    }
    let sourceVideoSeenInBatch = false

    const validNewAttachments: MediaAttachment[] = []
    const filesToUpload: { file: File; att: MediaAttachment }[] = []

    for (const file of incomingFiles) {
      const isVideo = file.type.startsWith('video/')
      const kind = isVideo ? 'Video' : 'Image'

      const maxMB = isVideo ? 50 : 20
      if (file.size > maxMB * 1024 * 1024) {
        setCopyNotice(`${file.name} too large: Max allowed size is ${maxMB}MB.`)
        continue
      }

      if (isVideo) {
        if (isSourceTask && sourceVideoSeenInBatch) {
          setCopyNotice('Edit/extend uses one source clip — only the first video in this drop was attached.')
          continue
        }
        if (isSourceTask) {
          sourceVideoSeenInBatch = true
        } else if (existingVideos >= MAX_VIDEOS_PER_REQUEST) {
          setCopyNotice(`Gemini Omni supports up to ${MAX_VIDEOS_PER_REQUEST} reference/source videos per task.`)
          continue
        }
      }

      const maxImages = currentMode === 'video' ? 10 : 14
      if (!isVideo && existingImages >= maxImages) {
        setCopyNotice(`Limit reached: maximum ${maxImages} images allowed.`)
        continue
      }

      if (isVideo) existingVideos++
      else existingImages++

      const localDataUrl = URL.createObjectURL(file)
      const mimeType = file.type || (isVideo ? 'video/mp4' : 'image/png')
      const newAtt: MediaAttachment = {
        name: file.name,
        mimeType,
        dataUrl: localDataUrl,
        kind,
        size: file.size,
      }
      validNewAttachments.push(newAtt)
      filesToUpload.push({ file, att: newAtt })
    }

    if (validNewAttachments.length === 0) return

    if (isSourceTask && sourceVideoSeenInBatch) {
      setAttachments((prev) => [
        ...prev.filter((a) => !(a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl))),
        ...validNewAttachments,
      ])
      setLastInteractionId(null)
      setCopyNotice(
        `New source video attached — ${videoTask === 'edit' ? 'the edit' : 'the extension'} uses this clip`
      )
    } else {
      setAttachments((prev) => [...prev, ...validNewAttachments])
    }

    if (!isSourceTask && (currentMode === 'video' || hasAnyVideo || existingVideos > 0)) {
      if (existingImages > 0 || existingVideos > 0) {
        setVideoTask('reference_to_video')
      }
    }

    void Promise.all(
      filesToUpload.map(async ({ file, att: targetAtt }) => {
        const targetBlobUrl = targetAtt.dataUrl
        try {
          setUploadingAttachmentNames((prev) => new Set([...prev, file.name]))
          const isVideoFile = file.type.startsWith('video/')
          const inlineImageDataUrl = !isVideoFile
            ? await new Promise<string>((resolve) => {
              const reader = new FileReader()
              reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '')
              reader.onerror = () => resolve('')
              reader.readAsDataURL(file)
            })
            : ''
          if (inlineImageDataUrl) {
            setAttachments((prev) =>
              prev.map((att) =>
                att === targetAtt || att.dataUrl === targetBlobUrl
                  ? { ...att, dataUrl: inlineImageDataUrl }
                  : att
              )
            )
          }
          const formData = new FormData()
          formData.append('file', file)
          formData.append('mode', currentMode)
          formData.append('chatId', chatId)
          formData.append('projectId', activeProjectId)

          const res = await fetch('/api/upload', {
            method: 'POST',
            body: formData,
          })

          if (res.ok) {
            const data = await res.json()
            if (data.url) {
              setAttachments((prev) =>
                prev.map((att) =>
                  att === targetAtt ||
                    att.dataUrl === targetBlobUrl ||
                    (inlineImageDataUrl && att.dataUrl === inlineImageDataUrl)
                    ? {
                      ...att,
                      uploadUrl: data.url,
                      dataUrl: inlineImageDataUrl || data.url,
                      size: data.size || file.size,
                    }
                    : att
                )
              )
            }
          }
        } catch (e) {
          console.warn('Upload background notice:', e)
        } finally {
          setUploadingAttachmentNames((prev) => {
            const next = new Set(prev)
            next.delete(file.name)
            return next
          })
        }
      })
    )
  }

  function processClipboard(clipboardData: DataTransfer | null): boolean {
    if (!clipboardData) return false

    const now = Date.now()
    if (now - lastPasteTimeRef.current < 300) {
      return true
    }

    const collectedFiles: File[] = []
    const seenSignatures = new Set<string>()

    if (clipboardData.files && clipboardData.files.length > 0) {
      for (let i = 0; i < clipboardData.files.length; i++) {
        const file = clipboardData.files[i]
        if (file.type.startsWith('video/') && mode !== 'video') {
          setMode('video')
          const omniModel =
            models.find((m) => m.id === 'gemini-omni-1.2-flash') ??
            models.find((m) => m.mode === 'video') ??
            models[3]
          if (omniModel) setModel(omniModel)
          setCopyNotice('Auto-switched to Gemini Omni Video Studio for pasted video')
        }
        if (file.type.startsWith('image/') || file.type.startsWith('video/')) {
          const sig = `${file.name}_${file.size}_${file.type}_${i}`
          if (!seenSignatures.has(sig)) {
            seenSignatures.add(sig)
            if (file.name === 'image.png' || !file.name) {
              const ext = file.type.split('/')[1] || 'png'
              const timeStr = `${new Date().toISOString().replace(/[:.]/g, '-').slice(11, 23)}-${i + 1}`
              collectedFiles.push(
                new File([file], `pasted-image-${timeStr}.${ext}`, {
                  type: file.type || 'image/png',
                })
              )
            } else {
              collectedFiles.push(file)
            }
          }
        }
      }
    }

    if (collectedFiles.length === 0 && clipboardData.items && clipboardData.items.length > 0) {
      for (let i = 0; i < clipboardData.items.length; i++) {
        const item = clipboardData.items[i]
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile()
          if (file) {
            const sig = `${file.name}_${file.size}_${file.type}_${i}`
            if (!seenSignatures.has(sig)) {
              seenSignatures.add(sig)
              const ext = item.type.split('/')[1] || 'png'
              const timeStr = `${new Date().toISOString().replace(/[:.]/g, '-').slice(11, 23)}-${i + 1}`
              const customName =
                file.name && file.name !== 'image.png'
                  ? file.name
                  : `pasted-image-${timeStr}.${ext}`
              collectedFiles.push(
                new File([file], customName, {
                  type: file.type || item.type || 'image/png',
                })
              )
            }
          }
        } else if (item.type.startsWith('video/')) {
          if (mode !== 'video') {
            setMode('video')
            const omniModel =
              models.find((m) => m.id === 'gemini-omni-1.2-flash') ??
              models.find((m) => m.mode === 'video') ??
              models[3]
            if (omniModel) setModel(omniModel)
            setCopyNotice('Auto-switched to Gemini Omni Video Studio for pasted video')
          }
          const file = item.getAsFile()
          if (file) {
            const sig = `${file.name}_${file.size}_${file.type}`
            if (!seenSignatures.has(sig)) {
              seenSignatures.add(sig)
              collectedFiles.push(file)
            }
          }
        }
      }
    }

    if (collectedFiles.length > 0) {
      lastPasteTimeRef.current = now
      void chooseFiles(collectedFiles)
      return true
    }

    return false
  }

  useEffect(() => {
    const handleGlobalPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return
      }
      if (processClipboard(e.clipboardData)) {
        e.preventDefault()
      }
    }
    window.addEventListener('paste', handleGlobalPaste)
    return () => window.removeEventListener('paste', handleGlobalPaste)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attachments.length, mode])

  function handlePaste(event: React.ClipboardEvent<HTMLTextAreaElement>) {
    if (processClipboard(event.clipboardData)) {
      event.preventDefault()
      return
    }
    const pasted = event.clipboardData.getData('text')
    if (pasted) void announcePastedScript(pasted)
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const files = event.target.files
    if (files && files.length > 0) {
      void chooseFiles(files)
    }
    event.target.value = ''
  }

  async function copyPrompt(value: string, id: string) {
    try {
      await navigator.clipboard.writeText(value)
      setIsCopied(id)
      setCopyNotice('Copied directive to clipboard')
      setTimeout(() => setIsCopied(null), 1600)
    } catch {
      // Clipboard may be blocked in embedded previews
    }
  }

  async function copyImageToClipboard(imageUrl: string, copyId = 'image-copy') {
    const res = await copyImageBlobOrUrlToClipboard(imageUrl)
    if (res === 'blob') {
      setIsCopied(copyId)
      setCopyNotice('Image copied to clipboard — press Ctrl+V to paste!')
      setTimeout(() => setIsCopied(null), 1800)
    } else if (res === 'url') {
      setIsCopied(copyId)
      setCopyNotice('Image URL copied to clipboard')
      setTimeout(() => setIsCopied(null), 1800)
    } else {
      setCopyNotice('Could not copy image to clipboard')
    }
  }

  function handleRenderVideoPromptInStudio(promptToUse: string) {
    const clean = promptToUse
      .replace(/^```[a-zA-Z]*\n?/i, '')
      .replace(/\n?```$/i, '')
      .trim()
    setMode('video')
    const omniModel =
      models.find((m) => m.id === 'gemini-omni-1.2-flash') ??
      models.find((m) => m.id.includes('omni')) ??
      models[3]
    if (omniModel) setModel(omniModel)
    const extracted = extractTags(clean)
    const hasAttachedImgs = attachments.some(
      (a) => a.kind !== 'Video' && !isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)
    )
    const hasAttachedVids = attachments.some(
      (a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)
    )
    setVideoTask(
      extracted.length > 0 || hasAttachedImgs || hasAttachedVids ? 'reference_to_video' : 'text_to_video'
    )
    setPrompt(clean)
    setCopyNotice('Loaded prompt into Gemini Omni Video Studio — press Enter or click Generate!')
    requestAnimationFrame(() => textareaRef.current?.focus())
  }

  const creationSteps: Record<Mode, string[]> = {
    image: [
      `[01/04] INIT: ${model.code} tensor pipeline`,
      `[02/04] PARSE: Framing ${aspectRatio} composition geometry`,
      `[03/04] RENDER: High-dynamic range surface pass`,
      `[04/04] MASTER: Color grade & output quantization`,
    ],
    video: [
      `[01/04] INIT: ${model.code} interactions session (${videoTask})`,
      `[02/04] MOTION: Synthesizing 24fps temporal keyframes (${videoResolution})`,
      `[03/04] AUDIO: Rendering synchronized scene audio & camera pass`,
      `[04/04] ENCODE: Finalizing MP4 stream from Vertex AI`,
    ],
    chat: [
      `[01/04] INIT: ${model.code} 1M context reasoning engine`,
      `[02/04] REFS: Binding @TAG reference assets & multimodal context`,
      `[03/04] THINK: Synthesizing structured response`,
      `[04/04] STREAM: Finalizing output`,
    ],
  }

  const libraryTagSet = useMemo(
    () => new Set((referenceLibrary ?? []).map((reference) => reference.tag)),
    [referenceLibrary]
  )

  const isDark = theme === 'dark'

  return (
    <main
      className={cn(
        'relative flex h-dvh flex-col overflow-hidden transition-colors duration-300 font-sans',
        isDark
          ? 'bg-[#09090b] text-[#F4F2ED] selection:bg-amber-500/20 selection:text-amber-300'
          : 'bg-[#FAF9F5] text-[#141413] selection:bg-amber-600/15 selection:text-amber-900'
      )}
      onDragOver={(e) => {
        e.preventDefault()
        if (!isDragging) setIsDragging(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return
        setIsDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setIsDragging(false)
        void chooseFiles(e.dataTransfer.files)
      }}
    >
      {/* Top Project Switcher & Images / Videos / Assets Navigation Bar */}
      <ProjectHeader
        theme={theme}
        onToggleTheme={() => setIsThemeModalOpen(true)}
        projects={projects}
        activeProject={activeProject}
        activeView={activeView}
        imageCount={projectImages.length}
        videoCount={projectVideos.length}
        referenceCount={(referenceLibrary ?? []).filter((r) => r.projectId === activeProjectId).length}
        assetCount={projectMedia.length}
        mode={mode}
        model={model}
        onModeChange={handleModeChange}
        onSelectModel={handleSelectModel}
        onStartNewChat={handleStartNewChat}
        onExplicitSaveChat={() => void handleExplicitSaveChat()}
        isSidebarOpen={isSidebarOpen}
        onToggleSidebar={() => setIsSidebarOpen((v) => !v)}
        isParamsOpen={isParamsOpen}
        onToggleParams={() => setIsParamsOpen((v) => !v)}
        onSelectProject={handleSelectProject}
        onCreateProject={handleCreateProject}
        onDeleteProject={handleDeleteProject}
        onChangeView={setActiveView}
        isSyncingBunny={isSyncingBunny}
        onSyncBunny={handleSyncBunny}
      />

      {/* Lightbox Modal */}
      <StudioLightbox
        theme={theme}
        modalMedia={modalMedia}
        isCopied={isCopied}
        onClose={() => setModalMedia(null)}
        onCopyImage={(url, id) => void copyImageToClipboard(url, id)}
      />

      {/* Transient Toast Notice */}
      <StudioToast notice={copyNotice} />

      {/* Main Content Area: Images Tab, Videos Tab, Assets Tab, or Studio Workspace */}
      {activeView === 'images' ? (
        <div className="relative z-10 flex flex-1 overflow-hidden">
          <ProjectMediaGallery
            theme={theme}
            kind="image"
            projectName={activeProject.name}
            projectId={activeProject.id}
            items={projectImages}
            availableTags={allProjectTags}
            folders={projectFolders}
            onDeleteMedia={handleDeleteMedia}
            onRenameMedia={handleRenameMedia}
            onMoveMediaToFolder={handleMoveMediaToFolder}
            onCreateFolder={handleCreateFolder}
            onDeleteFolder={handleDeleteFolder}
            onImportMedia={handleImportMedia}
            onUseAsStartFrame={handleUseAsStartFrame}
            onUseAsReference={handleUseAsReference}
            onRequestTagDialog={(mediaUrl, itemPrompt) =>
              setGeneratedTagTarget({ url: mediaUrl, label: itemPrompt })
            }
            onSwitchToStudio={() => setActiveView('studio')}
            onNotice={setCopyNotice}
          />
        </div>
      ) : activeView === 'videos' ? (
        <div className="relative z-10 flex flex-1 overflow-hidden">
          <ProjectMediaGallery
            theme={theme}
            kind="video"
            projectName={activeProject.name}
            projectId={activeProject.id}
            items={projectVideos}
            availableTags={allProjectTags}
            folders={projectFolders}
            onDeleteMedia={handleDeleteMedia}
            onRenameMedia={handleRenameMedia}
            onMoveMediaToFolder={handleMoveMediaToFolder}
            onCreateFolder={handleCreateFolder}
            onDeleteFolder={handleDeleteFolder}
            onImportMedia={handleImportMedia}
            onUseAsReference={handleUseAsReference}
            onAttachToOtherVideo={handleAttachToOtherVideo}
            onExtendVideo={(media) =>
              handleExtendVideo(
                {
                  role: 'assistant',
                  content: media.prompt,
                  mediaUrl: media.url,
                  mediaKind: 'Video',
                },
                media.url
              )
            }
            onEditVideo={(media) =>
              handleEditVideo(
                {
                  role: 'assistant',
                  content: media.prompt,
                  mediaUrl: media.url,
                  mediaKind: 'Video',
                },
                media.url
              )
            }
            onSwitchToStudio={() => setActiveView('studio')}
            onNotice={setCopyNotice}
          />
        </div>
      ) : activeView === 'assets' ? (
        <div className="relative z-10 flex flex-1 overflow-hidden">
          <ProjectAssetsExplorer
            theme={theme}
            projectName={activeProject.name}
            projectId={activeProject.id}
            items={projectMedia}
            availableTags={allProjectTags}
            folders={projectFolders}
            referenceLibrary={(referenceLibrary ?? []).filter((r) => r.projectId === activeProjectId)}
            isSidebarOpen={isSidebarOpen}
            onToggleSidebar={() => setIsSidebarOpen((v) => !v)}
            onDeleteMedia={handleDeleteMedia}
            onDeleteReference={handleDeleteReference}
            onRenameMedia={handleRenameMedia}
            onMoveMediaToFolder={handleMoveMediaToFolder}
            onCreateFolder={handleCreateFolder}
            onDeleteFolder={handleDeleteFolder}
            onImportMedia={handleImportMedia}
            onInsertTagIntoPrompt={(tag) => {
              insertTagIntoPrompt(tag)
              setActiveView('studio')
              setCopyNotice(`Inserted @${tag} into prompt`)
            }}
            onSwitchToStudio={() => setActiveView('studio')}
            onPreviewMedia={(media) => setModalMedia(media)}
            onNotice={setCopyNotice}
          />
        </div>
      ) : (
        <div className="relative z-10 flex flex-1 overflow-hidden">
          <StudioSidebar
            theme={theme}
            isSidebarOpen={isSidebarOpen}
            sidebarTab={sidebarTab}
            setSidebarTab={setSidebarTab}
            allSavedChats={allSavedChats}
            referenceLibrary={(referenceLibrary ?? []).filter((r) => r.projectId === activeProjectId)}
            missingPromptTags={missingPromptTags}
            promptTags={promptTags}
            isSearchOpen={isSearchOpen}
            setIsSearchOpen={setIsSearchOpen}
            chatSearchQuery={chatSearchQuery}
            setChatSearchQuery={setChatSearchQuery}
            activeProject={activeProject}
            chatId={chatId}
            renamingChatId={renamingChatId}
            setRenamingChatId={setRenamingChatId}
            renamingChatTitle={renamingChatTitle}
            setRenamingChatTitle={setRenamingChatTitle}
            confirmDeleteChatId={confirmDeleteChatId}
            setConfirmDeleteChatId={setConfirmDeleteChatId}
            onCloseSidebar={() => setIsSidebarOpen(false)}
            onStartNewChat={handleStartNewChat}
            onSelectChat={(targetChatId) => {
              setChatId(targetChatId)
              if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                setIsSidebarOpen(false)
              }
            }}
            onSaveChatRename={(id, title) => void handleSaveChatRename(id, title)}
            onDeleteChat={(id, e) => void handleDeleteChat(id, e)}
            onRequestUpload={openReferenceUpload}
            onInsertTag={insertTagIntoPrompt}
            onNotice={setCopyNotice}
            onOpenThemeModal={() => setIsThemeModalOpen(true)}
          />

          {/* Main Workspace Stage */}
          <div className="flex flex-1 flex-col overflow-hidden">
            {/* Main Canvas Feed + Inspector Split */}
            <div className="relative flex flex-1 overflow-hidden">
              <div className="relative flex flex-1 flex-col overflow-hidden min-w-0">
                <div className="flex-1 overflow-y-auto px-4 pt-6 pb-40 sm:px-8">
                  <div className="mx-auto max-w-4xl space-y-6">
                    {messages.length === 0 && (
                      <StudioEmptyHero
                        theme={theme}
                        projectName={activeProject.name}
                        mode={mode}
                        model={model}
                      />
                    )}

                    {messages.map((message, index) => (
                      <StudioMessageCard
                        key={`${message.role}-${index}`}
                        theme={theme}
                        message={message}
                        index={index}
                        messages={messages}
                        model={model}
                        videoResolution={videoResolution}
                        imageSize={imageSize}
                        isLoading={isLoading}
                        isCopied={isCopied}
                        editingMessageIndex={editingMessageIndex}
                        editingMessageText={editingMessageText}
                        setEditingMessageText={setEditingMessageText}
                        selectedOutputTabs={selectedOutputTabs}
                        setSelectedOutputTabs={setSelectedOutputTabs}
                        expandedTextIndices={expandedTextIndices}
                        setExpandedTextIndices={setExpandedTextIndices}
                        customRules={customRules}
                        referencesByTag={referencesByTag}
                        referenceLibrary={referenceLibrary}
                        onStartEditMessage={handleStartEditMessage}
                        onCancelEditMessage={handleCancelEditMessage}
                        onSaveAndResendMessage={handleSaveAndResendMessage}
                        onResendUserMessage={handleResendUserMessage}
                        onCopyText={(val, id) => void copyPrompt(val, id)}
                        onCopyImageToClipboard={(url, id) => void copyImageToClipboard(url, id)}
                        onSetModalMedia={setModalMedia}
                        onSetGeneratedTagTarget={setGeneratedTagTarget}
                        onSubmitPrompt={(retryText) => void submitPrompt(retryText)}
                        onUseAsStartFrame={handleUseAsStartFrame}
                        onUseAsLastFrame={handleUseAsLastFrame}
                        onUseAsReference={handleUseAsReference}
                        onExtendVideo={handleExtendVideo}
                        onEditVideo={handleEditVideo}
                        onRenderVideoPromptInStudio={handleRenderVideoPromptInStudio}
                        onNotice={setCopyNotice}
                      />
                    ))}

                    {isLoading && (
                      <StudioLoadingCard
                        theme={theme}
                        mode={mode}
                        model={model}
                        aspectRatio={aspectRatio}
                        videoResolution={videoResolution}
                        imageSize={imageSize}
                        loadingStep={loadingStep}
                        parallelTakesProgress={parallelTakesProgress}
                        creationSteps={creationSteps}
                      />
                    )}
                    <div ref={messagesEndRef} />
                  </div>
                </div>

                {/* Bottom Studio Composer */}
                <StudioComposer
                  theme={theme}
                  mode={mode}
                  videoTask={videoTask}
                  videoResolution={videoResolution}
                  videoDuration={videoDuration}
                  imageSize={imageSize}
                  aspectRatio={aspectRatio}
                  outputCount={outputCount}
                  prompt={prompt}
                  setPrompt={setPrompt}
                  isLoading={isLoading}
                  mounted={mounted}
                  chatId={chatId}
                  isDragging={isDragging}
                  setIsDragging={setIsDragging}
                  attachments={attachments}
                  setAttachments={setAttachments}
                  uploadingAttachmentNames={uploadingAttachmentNames}
                  activeTagRefs={activeTagRefs}
                  promptTags={promptTags}
                  referencesByTag={referencesByTag}
                  availableReferenceList={availableReferenceList}
                  autocompleteQuery={autocompleteQuery}
                  setAutocompleteQuery={setAutocompleteQuery}
                  firstFrame={firstFrame}
                  lastFrame={lastFrame}
                  frameDragRole={frameDragRole}
                  setFrameDragRole={setFrameDragRole}
                  firstFrameInputRef={firstFrameInputRef}
                  lastFrameInputRef={lastFrameInputRef}
                  sourceVideoAttachment={sourceVideoAttachment}
                  sourceVideoUrl={sourceVideoUrl}
                  sourceVideoSeconds={sourceVideoSeconds}
                  sourceVideoTooLong={sourceVideoTooLong}
                  sourceVideoDragActive={sourceVideoDragActive}
                  setSourceVideoDragActive={setSourceVideoDragActive}
                  sourceVideoInputRef={sourceVideoInputRef}
                  activeMaxSourceVideoSeconds={activeMaxSourceVideoSeconds}
                  fileRef={fileRef}
                  textareaRef={textareaRef}
                  backdropRef={backdropRef}
                  isSystemRuleEnabled={isSystemRuleEnabled}
                  systemRuleId={systemRuleId}
                  activePresetBadge={activePresetObj?.badge}
                  onChooseFiles={(files) => void chooseFiles(files)}
                  onSelectAutocompleteTag={handleSelectAutocompleteTag}
                  onRemoveTag={handleRemoveTag}
                  onSetModalMedia={setModalMedia}
                  onSetHoveredTagPreview={setHoveredTagPreview}
                  onKeyDown={handleKeyDown}
                  onProcessClipboard={processClipboard}
                  onAnnouncePastedScript={(txt) => void announcePastedScript(txt)}
                  onSubmitPrompt={() => void submitPrompt()}
                  onOpenRulesModal={() => setIsRulesModalOpen(true)}
                  onSelectSystemRule={handleSelectSystemRule}
                  onToggleSystemRule={handleToggleSystemRule}
                  onNotice={setCopyNotice}
                  onApplyFrameFiles={applyFrameFiles}
                  onFramePaste={handleFramePaste}
                  onClearFrame={clearFrame}
                  onApplySourceVideoFiles={applySourceVideoFiles}
                  onSourceVideoPaste={handleSourceVideoPaste}
                  onClearSourceVideo={clearSourceVideo}
                  onSetVideoTask={setVideoTask}
                  onSetVideoResolution={(res) => {
                    setVideoResolution(res)
                    if (res !== '720p' && model.id !== 'gemini-omni-1.2-flash') {
                      const omni12 = models.find((m) => m.id === 'gemini-omni-1.2-flash')
                      if (omni12) setModel(omni12)
                    }
                  }}
                  onSetVideoDuration={(dur) => {
                    setVideoDuration(dur)
                    if (Number.parseInt(dur, 10) > 10 && model.id !== 'gemini-omni-1.2-flash') {
                      const omni12 = models.find((m) => m.id === 'gemini-omni-1.2-flash')
                      if (omni12) setModel(omni12)
                    }
                  }}
                  onSetImageSize={setImageSize}
                  onSetAspectRatio={setAspectRatio}
                  onSetOutputCount={setOutputCount}
                />
              </div>

              {/* Right Configuration Inspector Drawer */}
              {isParamsOpen && (
                <StudioInspector
                  theme={theme}
                  mode={mode}
                  model={model}
                  isParamsOpen={isParamsOpen}
                  onCloseParams={() => setIsParamsOpen(false)}
                  isSystemRuleEnabled={isSystemRuleEnabled}
                  systemRuleId={systemRuleId}
                  customSystemPrompt={customSystemPrompt}
                  customRules={customRules}
                  activePresetObj={activePresetObj}
                  onSelectSystemRule={handleSelectSystemRule}
                  onToggleSystemRule={handleToggleSystemRule}
                  onCustomSystemPromptChange={handleCustomSystemPromptChange}
                  onOpenRulesModal={() => setIsRulesModalOpen(true)}
                  onSelectModel={handleSelectModel}
                  videoResolution={videoResolution}
                  setVideoResolution={setVideoResolution}
                  videoDuration={videoDuration}
                  setVideoDuration={setVideoDuration}
                  videoDelivery={videoDelivery}
                  setVideoDelivery={setVideoDelivery}
                  videoTask={videoTask}
                  setVideoTask={setVideoTask}
                  firstFrame={firstFrame}
                  lastFrame={lastFrame}
                  setFirstFrame={setFirstFrame}
                  setLastFrame={setLastFrame}
                  prompt={prompt}
                  setPrompt={setPrompt}
                  attachments={attachments}
                  setAttachments={setAttachments}
                  messages={messages}
                  lastInteractionId={lastInteractionId}
                  setLastInteractionId={setLastInteractionId}
                  activeMaxSourceVideoSeconds={activeMaxSourceVideoSeconds}
                  imageSize={imageSize}
                  setImageSize={setImageSize}
                  aspectRatio={aspectRatio}
                  setAspectRatio={setAspectRatio}
                  outputCount={outputCount}
                  setOutputCount={setOutputCount}
                  cameraPreset={cameraPreset}
                  setCameraPreset={setCameraPreset}
                  thinkingLevel={thinkingLevel}
                  setThinkingLevel={setThinkingLevel}
                  audioMood={audioMood}
                  setAudioMood={setAudioMood}
                  selectedStyle={selectedStyle}
                  setSelectedStyle={setSelectedStyle}
                  onNotice={setCopyNotice}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Upload / replace @TAG reference modal */}
      {uploadDialog.open && (
        <ReferenceUploadDialog
          theme={theme}
          open={uploadDialog.open}
          projectId={activeProjectId}
          presetTag={uploadDialog.presetTag}
          existingTags={libraryTagSet}
          onClose={() => setUploadDialog({ open: false })}
          onUploaded={(tags) => {
            setDismissedTags((prev) => {
              const next = new Set(prev)
              tags.forEach((t) => next.delete(t))
              return next
            })
            setCopyNotice(
              `Saved ${tags.map((t) => `@${t}`).join(', ')} to Convex — ready for auto-attach`
            )
          }}
        />
      )}

      {/* Save generated image as @TAG modal */}
      {generatedTagTarget && (
        <GeneratedImageTagDialog
          theme={theme}
          open={Boolean(generatedTagTarget)}
          projectId={activeProjectId}
          imageUrl={generatedTagTarget?.url}
          initialLabel={generatedTagTarget?.label}
          existingTags={libraryTagSet}
          onClose={() => setGeneratedTagTarget(null)}
          onSaved={({ tag, replaced }) => {
            setDismissedTags((prev) => {
              const next = new Set(prev)
              next.delete(tag)
              return next
            })
            setCopyNotice(
              replaced
                ? `Updated @${tag} in Convex with this Bunny image`
                : `Saved as @${tag} — mention @${tag} in any video prompt to attach it`
            )
          }}
        />
      )}

      {/* Theme Appearance Dialog */}
      {isThemeModalOpen && (
        <ThemeDialog
          isOpen={isThemeModalOpen}
          onClose={() => setIsThemeModalOpen(false)}
          currentTheme={theme}
          onSelectTheme={setThemeMode}
        />
      )}

      {/* System Rules & Master Prompt Modal */}
      {isRulesModalOpen && (
        <SystemRulesModal
          isOpen={isRulesModalOpen}
          onClose={() => setIsRulesModalOpen(false)}
          theme={theme}
          activeRuleId={systemRuleId}
          isEnabled={isSystemRuleEnabled}
          customRules={customRules}
          activePromptText={customSystemPrompt}
          onSelectRule={(ruleId, promptText) => {
            handleSelectSystemRule(ruleId, promptText)
            if (ruleId === 'none') {
              setCopyNotice('System rules disabled — prompts will run untouched')
            } else {
              const preset = findSystemPreset(ruleId, customRules)
              setCopyNotice(`Applied Master Rule: ${preset?.name || 'Custom Rule'}`)
            }
          }}
          onToggleEnabled={(enabled) => {
            handleToggleSystemRule(enabled)
            setCopyNotice(enabled ? 'Master System Rule enabled' : 'Master System Rule paused')
          }}
          onSaveCustomRule={(ruleData) => {
            handleSaveCustomRule(ruleData)
            setCopyNotice(`Saved custom rule "${ruleData.name}"`)
          }}
          onDeleteCustomRule={(id) => {
            handleDeleteCustomRule(id)
            setCopyNotice('Deleted custom rule')
          }}
          onUpdateActivePromptText={handleCustomSystemPromptChange}
        />
      )}

      {/* Floating Hover Preview Card for @TAGs */}
      <HoveredTagTooltip preview={hoveredTagPreview} />
    </main>
  )
}
