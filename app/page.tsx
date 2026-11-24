'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useConvex, useMutation, useQuery } from 'convex/react'
import { api } from '@/convex/_generated/api'
import {
  extractTags,
  normalizeTag,
  referenceLimit,
  MAX_VIDEOS_PER_REQUEST,
  isVideoMedia,
  inferMediaMimeType,
  type PrimaryMediaKind,
} from '@/lib/reference-tags'
export { isVideoMedia }
import {
  MAX_SOURCE_VIDEO_BYTES,
  MAX_SOURCE_VIDEO_SECONDS,
  getMaxSourceVideoSeconds,
  normalizeOutputVideoDuration,
  sourceVideoLimitLabel,
  validateSourceVideoDuration,
} from '@/lib/video-limits'
import { formatPipelineError } from '@/lib/genai-error'
import {
  Project,
  ProjectMediaItem,
  DEFAULT_PROJECTS,
  loadProjectsFromStorage,
  saveProjectsToStorage,
  loadActiveProjectId,
  saveActiveProjectId,
  loadProjectMediaFromStorage,
  addProjectMediaItem,
  addProjectMediaItems,
  deleteProjectMediaItem,
  updateProjectMediaItem,
  loadProjectFolders,
  addProjectFolder,
  deleteProjectFolder,
  loadSavedChatsFromStorage,
  saveLocalChatSummary,
  deleteLocalChatSummary,
  renameLocalChatSummary,
  type LocalSavedChat,
} from '@/components/project-types'
import { ProjectHeader, ViewTab } from '@/components/project-header'
import { ProjectMediaGallery } from '@/components/project-media-gallery'
import { ProjectAssetsExplorer } from '@/components/project-assets-explorer'
import { TagAutocompletePopup } from '@/components/tag-input-bar'
import { ThemeDialog } from '@/components/theme-dialog'
import {
  GeneratedImageTagDialog,
  ReferenceLibraryPanel,
  ReferenceTagList,
  ReferenceUploadDialog,
  type ReferenceItem,
} from '@/components/reference-library'
import {
  SYSTEM_RULE_PRESETS,
  findSystemPreset,
  buildPromptWithSystemRule,
  loadCustomRulesFromStorage,
  saveCustomRulesToStorage,
  type SystemRulePreset,
  type CustomRule,
} from '@/lib/system-presets'
import {
  TactileSwitch,
  SystemRulesModal,
} from '@/components/system-rules-modal'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUp,
  AtSign,
  BookmarkPlus,
  Bot,
  BrainCircuit,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Clock,
  Copy,
  Cpu,
  Database,
  Download,
  ExternalLink,
  Eye,
  Film,
  Flame,
  Folder,
  FolderGit2,
  FolderOpen,
  FolderPlus,
  Globe,
  History,
  ImagePlus,
  Tag,
  Layers,
  LayoutGrid,
  Maximize2,
  Menu,
  Mic,
  Moon,
  MoreHorizontal,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Paperclip,
  Pencil,
  Play,
  Plus,
  MessageSquarePlus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Share2,
  Sliders,
  Sparkles,
  Square,
  Sun,
  Terminal,
  Trash2,
  Video,
  Volume2,
  Wand2,
  WandSparkles,
  Workflow,
  X,
  Zap,
} from 'lucide-react'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

export type Mode = 'image' | 'video' | 'chat' | 'agent'
export type VideoResolution = '360p' | '720p' | '1080p' | '4k'
export type VideoTask = 'text_to_video' | 'image_to_video' | 'reference_to_video' | 'interpolate' | 'extend' | 'edit'
export type ImageSize = '512px' | '1K' | '2K' | '4K'
export type ThinkingLevel = 'minimal' | 'high'
export type AspectRatio = '1:1' | '16:9' | '9:16' | '4:3' | '3:2' | '2:3' | '4:5' | '21:9'
export type OutputCount = 1 | 2 | 3 | 4

export function getVideoAspectRatioClass(ar?: string): string {
  switch (ar) {
    case '9:16':
      return 'aspect-[9/16] max-h-[520px]'
    case '1:1':
      return 'aspect-square'
    case '4:3':
      return 'aspect-[4/3]'
    case '21:9':
      return 'aspect-[21/9]'
    case '3:2':
      return 'aspect-[3/2]'
    case '2:3':
      return 'aspect-[2/3] max-h-[520px]'
    case '4:5':
      return 'aspect-[4/5] max-h-[520px]'
    case '16:9':
    default:
      return 'aspect-video'
  }
}

export type Model = {
  id: string
  name: string
  code: string
  mode: Mode
  badge: string
  spec: string
  description: string
}

export type MediaAttachment = {
  name: string
  kind: 'Image' | 'Video' | 'JSON' | string
  mimeType: string
  dataUrl: string
  size?: number
  uploadUrl?: string
}

/** Default prompt used when interpolation is activated from the frame slots. */
const INTERPOLATION_DEFAULT_PROMPT = 'A smooth cinematic transition from the first frame to the final frame.'

export type ParallelTakeProgress = {
  index: number
  status: 'pending' | 'generating' | 'completed' | 'error'
  url?: string
  interactionId?: string
  stepText?: string
  error?: string
}

export type Message = {
  role: 'user' | 'assistant'
  content: string
  attachment?: MediaAttachment
  attachments?: MediaAttachment[]
  mediaUrl?: string
  mediaUrls?: string[]
  outputCount?: number
  selectedOutputIndex?: number
  mediaKind?: 'Image' | 'Video'
  storageProvider?: 'bunny' | 'local' | string
  bunnyPath?: string
  mediaMimeType?: string
  mediaSize?: number
  storageWarning?: string
  aspectRatio?: string
  resolution?: string
  duration?: string
  stylePreset?: string
  systemPrompt?: string
  systemRulePreset?: string
  model?: string
  timestamp?: number
  isError?: boolean
  errorDetails?: string
  errorActionHint?: string
  errorActionUrl?: string
  errorStatusCode?: number
  textAnswer?: string
  retryPrompt?: string
  interactionId?: string
  previousInteractionId?: string
  /** Per-output entries from the server; each carries its own interactionId so any single
   *  output of a multi-take render can be extended/edited on its own. */
  mediaItems?: {
    id?: string
    url: string
    kind?: string
    interactionId?: string
    storageProvider?: string
    bunnyPath?: string
    index?: number
    takeIndex?: number
    chainable?: boolean
  }[]
  serverStateCached?: boolean
  isAgent?: boolean
  steps?: {
    index?: number
    type: string
    title: string
    content?: string
    detail?: string
    data?: any
    raw?: any
  }[]
  /** @TAGs sent with a user directive. */
  referenceTags?: string[]
  /** @TAGs whose Convex images were actually sent to the model. */
  appliedReferenceTags?: string[]
  missingReferenceTags?: string[]
  skippedReferenceTags?: string[]
  parallelTakes?: ParallelTakeProgress[]
  /** Resolved reference objects with image URLs and tags sent to the model */
  references?: { tag: string; url?: string | null; dataUrl?: string; label?: string; mimeType?: string }[]
}

// Editorial Curated Models: Image (Nano Banana), Video (Gemini Omni), Chat & Autonomous Agents (Interactions API)
export const models: Model[] = [
  {
    id: 'gemini-nano-banana-2.1',
    name: 'Gemini Nano Banana 2.1',
    code: 'NB-2.1',
    mode: 'image',
    badge: 'Nano Banana 2.1',
    spec: 'Up to 4K · High-Fidelity 3D & Photorealism',
    description: 'Vertex AI Gemini Nano Banana 2.1 image synthesis, 3D rendering, and reference fusion.',
  },
  {
    id: 'gemini-omni-1.2-flash',
    name: 'Gemini Omni 1.2 Flash',
    code: 'OMNI-1.2',
    mode: 'video',
    badge: 'Omni 1.2 Flash',
    spec: '3s–15s · 360p–4K · 6 Refs · Native Audio',
    description: 'Fast video generation up to 15s, conversational editing, extension (up to 30s), and 6 reference images.',
  },
  {
    id: 'gemini-omni-1.1-flash-preview',
    name: 'Gemini Omni Flash 1.1',
    code: 'OMNI-1.1',
    mode: 'video',
    badge: 'Omni 1.1 Flash',
    spec: '720p Native · 1080p Upscale · Audio',
    description: 'Native multimodal motion scenes with camera continuity and synchronized audio (transitioning to 1.2 Dec 3, 2026).',
  },
  {
    id: 'gemini-3.8-flash',
    name: 'Gemini 3.8 Flash',
    code: 'FLASH-3.8',
    mode: 'chat',
    badge: '3.8 Flash',
    spec: '1M Context · Multimodal Reasoning',
    description: 'High-speed multimodal intelligence. Tag reference images (@TAG) or attach files with deep reasoning.',
  },
  {
    id: 'deep-research-preview-04-2026',
    name: 'Deep Research Preview',
    code: 'RESEARCH',
    mode: 'agent',
    badge: 'Autonomous Agent',
    spec: 'Multi-Source Grounding · Synthesis',
    description: 'Specialized autonomous research agent that plans, crawls multiple sources, and synthesizes complex findings via Interactions API.',
  },
  {
    id: 'deep-research-max-preview-04-2026',
    name: 'Deep Research Max',
    code: 'RES-MAX',
    mode: 'agent',
    badge: 'Exhaustive Agent',
    spec: 'Deep Multi-Turn · High Breadth',
    description: 'Maximum depth multi-turn autonomous research agent with exhaustive web grounding and iterative reasoning.',
  },
  {
    id: 'antigravity-preview-09-2026',
    name: 'Antigravity Preview',
    code: 'AGY-PREVIEW',
    mode: 'agent',
    badge: 'Coding Orchestrator',
    spec: 'Full-Stack Agentic Workflows',
    description: 'Autonomous coding, tooling, and workflow agent with live observable execution steps.',
  },
  {
    id: 'gemini-3.8-flash-agent',
    name: 'Gemini 3.8 Flash (Agentic)',
    code: 'FLASH-3.8',
    mode: 'agent',
    badge: 'Interactions API',
    spec: 'Server State Caching · 1M Context',
    description: 'Universal Interactions API with server-side conversation state management & execution step tracking.',
  },
  {
    id: 'gemini-4-argon',
    name: 'Gemini 4 Argon',
    code: 'ARGON-4',
    mode: 'agent',
    badge: 'Frontier Flagship',
    spec: 'Next-Gen Frontier Intelligence',
    description: 'Google frontier flagship intelligence running on the unified Interactions API endpoint.',
  },
  {
    id: 'gemini-3.1-pro-preview',
    name: 'Gemini 3.1 Pro Preview',
    code: 'PRO-3.1',
    mode: 'agent',
    badge: 'Deep Reasoning',
    spec: 'Compositional Logic · State Tracking',
    description: 'Advanced compositional thinking and complex problem solving via Interactions API.',
  },
]

const STYLE_PRESETS = [
  { id: 'photoreal', name: 'Photorealistic 35mm', promptSuffix: ', photorealistic, 8k resolution, cinematic lighting, shot on 35mm lens' },
  { id: 'cinematic', name: 'Cinematic Anamorphic', promptSuffix: ', cinematic film still, anamorphic lens, shallow depth of field, dramatic atmospheric lighting' },
  { id: 'editorial', name: 'Editorial Studio', promptSuffix: ', high-fashion editorial photography, crisp neutral backdrop, stark studio key lighting' },
  { id: 'cyberpunk', name: 'Cyberpunk Volumetric', promptSuffix: ', cyberpunk aesthetic, volumetric neon glow, rainy reflections, futuristic cityscape' },
  { id: 'anime', name: 'Japanese Anime', promptSuffix: ', makoto shinkai aesthetic, vibrant anime art style, ethereal clouds, masterpiece' },
  { id: '3drender', name: 'Octane Raytrace', promptSuffix: ', 3d octane render, raytracing, subsurface scattering, elegant metallic and glass materials' },
]

const CAMERA_PRESETS = [
  { id: 'none', label: 'None (Natural / No Directive)', desc: 'Clean prompt — no camera directives injected', value: '' },
  { id: 'unbroken', label: 'Continuous Unbroken Shot', desc: 'Single continuous shot, no scene cuts', value: 'In a single continuous shot, continuous smooth movement, no scene cuts' },
  { id: 'tracking', label: 'Smooth Cinematic Tracking', desc: 'Tracking shot with shallow depth of field', value: 'Smooth cinematic tracking shot with shallow depth of field, 24fps' },
  { id: 'drone', label: '4K Drone Aerial Flyover', desc: 'Slow wide-angle drone sweep', value: 'Cinematic drone flyover shot with slow wide-angle sweep and golden light' },
  { id: 'slowmo', label: '120fps Extreme Slow Motion', desc: 'Extreme slow-motion 120fps fluid capture', value: 'Extreme slow-motion 120fps capture with fluid motion dynamics' },
  { id: 'handheld', label: 'Organic Handheld Drift', desc: 'Subtle organic drift with gentle shake', value: 'Subtle organic handheld camera motion with gentle natural shake' },
]

const AUDIO_PRESETS = [
  { id: 'none', label: 'None (Natural Scene Audio)', desc: 'Clean prompt — native model audio synthesis', value: '' },
  { id: 'ambient', label: 'Synchronized Foley Soundscape', desc: 'Binaural ambient soundscape with synced foley', value: 'Rich binaural ambient soundscape with synchronized environmental foley' },
  { id: 'calm', label: 'Calm Acoustic Instrumental', desc: 'Gentle acoustic background instrumental', value: 'Calm gentle acoustic instrumental music in the background' },
  { id: 'orchestral', label: 'Dramatic Cinematic Score', desc: 'Cinematic orchestral score with crescendo', value: 'Dramatic cinematic orchestral score with emotional crescendo' },
  { id: 'electronic', label: 'Minimalist Synth Beat', desc: 'Modern electronic synthwave beat', value: 'High energy modern electronic synthwave beat' },
  { id: 'nodialogue', label: 'Pure Foley (No Speech)', desc: 'Pure background sound effects, no dialogue', value: 'No dialogue, pure background sound effects and atmosphere' },
]

function tagArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  const tags = value.filter((tag): tag is string => typeof tag === 'string')
  return tags.length > 0 ? tags : undefined
}

/** Applied / missing / skipped @TAGs reported by /api/chat. */
function responseReferenceTags(data: any) {
  return {
    appliedReferenceTags: tagArray(data?.appliedReferenceTags),
    missingReferenceTags: tagArray(data?.missingReferenceTags),
    skippedReferenceTags: tagArray(data?.skippedReferenceTags),
  }
}

function getReferenceTag(map: Map<string, ReferenceItem> | undefined, tag: string): ReferenceItem | undefined {
  if (!map || !tag) return undefined
  const clean = tag.replace(/^@/, '')
  return (
    map.get(clean) ||
    map.get(clean.toUpperCase()) ||
    map.get(clean.toLowerCase()) ||
    map.get(clean.replace(/-/g, '_')) ||
    map.get(clean.replace(/-/g, '_').toUpperCase()) ||
    map.get(clean.replace(/_/g, '-')) ||
    map.get(clean.replace(/_/g, '-').toUpperCase()) ||
    map.get(clean.replace(/[_-]/g, '')) ||
    map.get(clean.replace(/[_-]/g, '').toUpperCase())
  )
}

function hasReferenceTag(map: Map<string, ReferenceItem> | undefined, tag: string): boolean {
  return Boolean(getReferenceTag(map, tag))
}

function renderHighlightedPrompt(
  text: string,
  isDark: boolean,
  referencesByTag?: Map<string, ReferenceItem>,
  onHoverTag?: (info: { tag: string; url: string; label?: string; rect: DOMRect } | null) => void,
  onTagClick?: (tag: string) => void
) {
  if (!text) return null
  const parts = text.split(/(@[A-Za-z0-9][A-Za-z0-9_-]*)/g)
  return (
    <>
      {parts.map((part, index) => {
        if (part.startsWith('@') && part.length > 1) {
          const rawTag = part.slice(1)
          const ref = getReferenceTag(referencesByTag, rawTag)
          const mediaUrl = ref?.url || (ref as any)?.dataUrl
          const label = ref?.label

          return (
            <span
              key={index}
              onMouseEnter={(e) => {
                if (mediaUrl && onHoverTag) {
                  onHoverTag({
                    tag: part,
                    url: mediaUrl,
                    label,
                    rect: e.currentTarget.getBoundingClientRect(),
                  })
                }
              }}
              onMouseLeave={() => {
                if (onHoverTag) onHoverTag(null)
              }}
              onClick={() => {
                if (onTagClick) onTagClick(rawTag)
              }}
              className={cn(
                'pointer-events-auto font-sans font-bold transition-colors inline cursor-pointer select-text',
                isDark
                  ? 'text-yellow-400 bg-yellow-400/25 rounded-xs'
                  : 'text-yellow-600 bg-yellow-500/20 rounded-xs'
              )}
              style={{ verticalAlign: 'baseline', lineHeight: 'inherit' }}
            >
              {part}
            </span>
          )
        }
        return <span key={index}>{part}</span>
      })}
      {text.endsWith('\n') && ' '}
    </>
  )
}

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
  // Explicit interpolation slots: fixed mapping Image1 = first frame, Image2 = last frame.
  // Keeping them out of `attachments` means reordering chips can never swap the frames.
  const [firstFrame, setFirstFrame] = useState<MediaAttachment | null>(null)
  const [lastFrame, setLastFrame] = useState<MediaAttachment | null>(null)
  const [frameDragRole, setFrameDragRole] = useState<'first' | 'last' | null>(null)
  const firstFrameInputRef = useRef<HTMLInputElement>(null)
  const lastFrameInputRef = useRef<HTMLInputElement>(null)
  // Edit/extend source clip: exactly one input video, documented ≤10s limit.
  const [sourceVideoSeconds, setSourceVideoSeconds] = useState<number | null>(null)
  const [sourceVideoDragActive, setSourceVideoDragActive] = useState(false)
  const sourceVideoInputRef = useRef<HTMLInputElement>(null)
  const attachment = attachments[0] ?? null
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
  const [isStoreEnabled, setIsStoreEnabled] = useState(true)
  const [isBackgroundExecution, setIsBackgroundExecution] = useState(false)
  const [expandedSteps, setExpandedSteps] = useState<Record<number, boolean>>({})
  const [theme, setTheme] = useState<'dark' | 'light'>('dark')
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false)

  // The first video attachment is the edit/extend source (Video1). The dedicated slot reads
  // and writes the attachment list directly, so drag/drop, paste, file uploads and
  // "use as source" all converge on the exact payload the server receives.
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

    // Restore saved master system prompt and rules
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
  }, [])

  const setThemeMode = (mode: 'dark' | 'light') => {
    setTheme(mode)
    if (typeof window !== 'undefined') {
      localStorage.setItem('gemini_studio_theme', mode)
      document.documentElement.classList.toggle('dark', mode === 'dark')
    }
  }

  const toggleTheme = () => {
    setThemeMode(theme === 'dark' ? 'light' : 'dark')
  }

  // ------------------------------------------------------------------
  // Project Management & Media Library Scoping
  // ------------------------------------------------------------------
  const [projects, setProjects] = useState<Project[]>(DEFAULT_PROJECTS)
  const [activeProjectId, setActiveProjectId] = useState<string>(DEFAULT_PROJECTS[0].id)

  // Projects are mirrored to Convex so a project created here survives a device
  // change. localStorage stays the offline cache; Convex is the shared source of truth.
  const remoteProjects = useQuery(api.projects.list)
  const saveProjectRemote = useMutation(api.projects.save)
  const removeProjectRemote = useMutation(api.projects.remove)
  const projectsSyncedRef = useRef(false)

  /**
   * Merge Convex projects with the local cache exactly once, then push any
   * local-only projects up. Without this a project created on this device is
   * invisible everywhere else. The ref keeps React StrictMode's double-invoked
   * effect from syncing twice.
   */
  useEffect(() => {
    if (projectsSyncedRef.current || remoteProjects === undefined) return
    projectsSyncedRef.current = true

    const stored = loadProjectsFromStorage()
    const byId = new Map<string, Project>()
    for (const p of stored) byId.set(p.id, p)

    // Convex wins for rows it already knows about, so renames propagate.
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
      // Push local-only projects so the next device sees them too.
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
    // Mirror to Convex so the project is visible on every device, not just this browser.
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
    // Remove from Convex too, otherwise the next sync brings the deleted project back.
    void removeProjectRemote({ projectId }).catch((err) => console.warn('Project delete sync notice:', err))
    if (activeProjectId === projectId) {
      setActiveProjectId(remaining[0].id)
      saveActiveProjectId(remaining[0].id)
    }
    setCopyNotice('Project removed')
  }

  function handleAttachToOtherVideo(item: ProjectMediaItem) {
    setMode('video')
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

  // Auto-index assistant media into active project media gallery with prompt tag names (handles single and multi-output up to 4)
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

  // Master system rules / prompts applied on top of prompts (Video & Image)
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
    const textToSet = customPromptOverride !== undefined
      ? customPromptOverride
      : (preset ? preset.prompt : customSystemPrompt)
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

  // Output configuration (matching docs: 1 to 4 variations across image & video models)
  const [outputCount, setOutputCount] = useState<OutputCount>(1)
  const [selectedOutputTabs, setSelectedOutputTabs] = useState<Record<number, number>>({})
  const [expandedTextIndices, setExpandedTextIndices] = useState<Record<number, boolean>>({})
  const [parallelTakesProgress, setParallelTakesProgress] = useState<ParallelTakeProgress[] | null>(null)
  const [uploadingAttachmentNames, setUploadingAttachmentNames] = useState<Set<string>>(new Set())

  const [modalMedia, setModalMedia] = useState<{
    url: string
    kind: 'Image' | 'Video'
    title?: string
    aspectRatio?: string
  } | null>(null)

  const [hoveredTagPreview, setHoveredTagPreview] = useState<{
    tag: string
    url: string
    label?: string
    rect: DOMRect
  } | null>(null)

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

    // 1. Add local saved chats STRICTLY scoped to the active project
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

    // 2. Convex chats: strictly scoped to active project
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

  const promptTags = useMemo(() => extractTags(prompt), [prompt])
  const promptTagKey = promptTags.join(',')
  const [lookupTagKey, setLookupTagKey] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setLookupTagKey(promptTagKey), 250)
    return () => clearTimeout(timer)
  }, [promptTagKey])
  const lookupTags = useMemo(() => (lookupTagKey ? lookupTagKey.split(',') : []), [lookupTagKey])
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

    // 0. Local public/ref/ tagged files (pointed straight to chat)
    for (const lr of localRefItems) {
      register(lr.tag, lr)
    }

    // 1. Convex stored references (strictly isolated to active project)
    for (const reference of referenceLibrary ?? []) {
      if (reference.projectId === activeProjectId) {
        register(reference.tag, reference)
      }
    }

    // 2. Convex tag lookup (strictly isolated to active project)
    for (const reference of tagLookup ?? []) {
      if (reference.projectId === activeProjectId) {
        register(reference.tag, reference)
      }
    }

    // 3. Project media (strictly isolated to active project; images only so scene videos never overwrite @TAG image refs)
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

  // Auto-switch video task when reference images are attached in video mode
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

  const libraryTagSet = useMemo(() => new Set((referenceLibrary ?? []).map((reference) => reference.tag)), [referenceLibrary])

  // Collect all known project tags for quick renaming and chips (strictly isolated to active project)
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
    // 1. Immediately remove from local state and storage for responsive UI
    const updated = deleteProjectMediaItem(activeProject.id, mediaId)
    setProjectMedia(updated)

    if (targetItem) {
      // 2. Delete asset from Bunny CDN storage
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

      // 3. If item had an associated Convex reference tag, delete that reference record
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
    // Re-entrancy guard: the auto-sync effect and the header button can both
    // fire, which would write every Bunny reference into Convex twice.
    if (isSyncingBunny) return
    setIsSyncingBunny(true)
    try {
      // 1. Sync references from Bunny into Convex strictly scoped to active project
      try {
        await fetch('/api/bunny', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId: activeProjectId }),
        })
      } catch (postErr) {
        console.warn('Bunny reference sync to Convex notice:', postErr)
      }

      // 2. Fetch project-scoped inventory of uploaded & generated items on Bunny
      const listRes = await fetch(`/api/bunny?projectId=${encodeURIComponent(activeProjectId)}`)
      const listData = await listRes.json()

      if (listData?.success) {
        const incoming: ProjectMediaItem[] = []

        if (activeProjectId === 'proj-earth-reborn') {
          // Episode frames
          for (const f of listData.frames || []) {
            incoming.push({
              id: f.id,
              projectId: 'proj-earth-reborn',
              kind: 'image',
              url: f.url,
              name: f.name,
              prompt: f.prompt,
              modelId: 'gemini-nano-banana-2.1',
              modelName: 'Gemini Nano Banana 2.1',
              aspectRatio: '16:9',
              resolution: '2K',
              tag: f.tag,
              folder: f.folder || 'Scene Sequences',
              storageProvider: 'bunny',
              createdAt: f.dateCreated ? new Date(f.dateCreated).getTime() : 1774000000000,
            })
          }

          // Episode videos
          for (const v of listData.videos || []) {
            incoming.push({
              id: v.id,
              projectId: 'proj-earth-reborn',
              kind: 'video',
              url: v.url,
              name: v.name,
              prompt: v.prompt,
              modelId: 'gemini-omni-1.1-flash-preview',
              modelName: 'Gemini Omni Flash 1.1',
              aspectRatio: '16:9',
              resolution: '720p',
              duration: '4s',
              tag: v.tag,
              folder: v.folder || 'Scene Sequences',
              storageProvider: 'bunny',
              createdAt: v.dateCreated ? new Date(v.dateCreated).getTime() : 1774000000000,
            })
          }
        } else if (activeProjectId === 'proj-default-studio') {
          // Generated items on Bunny (belong specifically to default studio showcase)
          for (const g of listData.generated || []) {
            incoming.push({
              id: g.id,
              projectId: 'proj-default-studio',
              kind: g.kind,
              url: g.url,
              name: g.name,
              prompt: g.prompt,
              modelId: g.modelId,
              modelName: g.modelName,
              aspectRatio: '1:1',
              resolution: '1K',
              folder: g.folder || 'R&D Experiments',
              storageProvider: 'bunny',
              createdAt: g.dateCreated ? new Date(g.dateCreated).getTime() : Date.now(),
            })
          }

          // User uploads on Bunny (belong specifically to default studio showcase)
          for (const u of listData.uploads || []) {
            incoming.push({
              id: u.id,
              projectId: 'proj-default-studio',
              kind: u.kind,
              url: u.url,
              name: u.name,
              prompt: 'Uploaded file from Bunny Storage.',
              modelId: 'upload',
              modelName: 'User Upload',
              folder: u.folder || 'Uploaded Media',
              storageProvider: 'bunny',
              createdAt: u.dateCreated ? new Date(u.dateCreated).getTime() : Date.now(),
            })
          }
        } else {
          // Any user-created project: pull only its own namespaced Bunny folder,
          // so media from one project never appears in another.
          for (const g of listData.generated || []) {
            incoming.push({
              id: g.id,
              projectId: activeProjectId,
              kind: g.kind,
              url: g.url,
              name: g.name,
              prompt: g.prompt,
              modelId: g.modelId,
              modelName: g.modelName,
              folder: g.folder || 'R&D Experiments',
              storageProvider: 'bunny',
              createdAt: g.dateCreated ? new Date(g.dateCreated).getTime() : Date.now(),
            })
          }

          for (const u of listData.uploads || []) {
            incoming.push({
              id: u.id,
              projectId: activeProjectId,
              kind: u.kind,
              url: u.url,
              name: u.name,
              prompt: 'Uploaded file from Bunny Storage.',
              modelId: 'upload',
              modelName: 'User Upload',
              folder: u.folder || 'Uploaded Media',
              storageProvider: 'bunny',
              createdAt: u.dateCreated ? new Date(u.dateCreated).getTime() : Date.now(),
            })
          }
        }

        if (incoming.length > 0) {
          const updated = addProjectMediaItems(activeProjectId, incoming)
          setProjectMedia(updated)
        } else {
          setProjectMedia(loadProjectMediaFromStorage(activeProjectId))
        }

        setCopyNotice(
          `Connected Bunny Storage: synced assets strictly for "${activeProject?.name || activeProjectId}" (${listData.counts?.references ?? 0} references)!`
        )
      }
    } catch (err) {
      console.error('Bunny sync error:', err)
      setCopyNotice('Bunny sync notice: check console for details')
    } finally {
      setIsSyncingBunny(false)
    }
  }

  // Auto-sync Bunny references & files once per project on load. The ref makes
  // this idempotent so React StrictMode's double-invoked effect (and fast
  // remounts) cannot sync the same project twice.
  const autoSyncedProjectsRef = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (!activeProjectId || autoSyncedProjectsRef.current.has(activeProjectId)) return
    autoSyncedProjectsRef.current.add(activeProjectId)
    const timer = setTimeout(() => {
      void handleSyncBunny()
    }, 1200)
    return () => clearTimeout(timer)
    // handleSyncBunny is intentionally omitted: it closes over activeProjectId,
    // which is already the dependency, so re-running it here would double-sync.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProjectId])

  const tagLookupPending =
    promptTags.length > 0 && (referenceLibrary === undefined || lookupTagKey !== promptTagKey || tagLookup === undefined)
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

  // Notices are transient toasts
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

  /**
   * Reads a video's duration (seconds) without uploading it. Extend/edit use it to enforce
   * the documented source-clip limit before a request is sent.
   */
  function probeVideoDuration(videoUrl: string): Promise<number | null> {
    if (!videoUrl) return Promise.resolve(null)
    return new Promise((resolve) => {
      let settled = false
      const finish = (value: number | null) => {
        if (settled) return
        settled = true
        resolve(value)
      }
      try {
        const video = document.createElement('video')
        video.preload = 'metadata'
        video.muted = true
        // No crossOrigin here: we only read metadata (duration), never pixels, so a remote
        // clip without CORS headers still resolves instead of erroring out.
        video.onloadedmetadata = () => finish(Number.isFinite(video.duration) ? video.duration : null)
        video.onerror = () => finish(null)
        setTimeout(() => finish(null), 4000)
        video.src = videoUrl
      } catch {
        finish(null)
      }
    })
  }

  async function captureVideoLastFrame(videoUrl: string): Promise<string | null> {
    if (!videoUrl) return null
    let activeSrc = videoUrl
    let revokeNeeded = false

    try {
      if (videoUrl.startsWith('http://') || videoUrl.startsWith('https://')) {
        const resp = await fetch(videoUrl, { mode: 'cors' }).catch(() => null)
        if (resp && resp.ok) {
          const blob = await resp.blob()
          activeSrc = URL.createObjectURL(blob)
          revokeNeeded = true
        }
      }
    } catch {
      // Fallback directly to original URL
    }

    return new Promise((resolve) => {
      let resolved = false
      const done = (val: string | null) => {
        if (!resolved) {
          resolved = true
          if (revokeNeeded && activeSrc.startsWith('blob:')) {
            URL.revokeObjectURL(activeSrc)
          }
          resolve(val)
        }
      }

      try {
        const video = document.createElement('video')
        video.crossOrigin = 'anonymous'
        video.muted = true
        video.playsInline = true
        video.preload = 'auto'
        video.src = activeSrc

        video.onloadedmetadata = () => {
          video.currentTime = Math.max(0, (video.duration || 5) - 0.08)
        }

        video.onseeked = () => {
          try {
            const canvas = document.createElement('canvas')
            canvas.width = video.videoWidth || 1280
            canvas.height = video.videoHeight || 720
            const ctx = canvas.getContext('2d')
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
              const dataUrl = canvas.toDataURL('image/png')
              done(dataUrl)
              return
            }
          } catch (e) {
            console.warn('Canvas frame capture notice:', e)
          }
          done(null)
        }

        video.onerror = () => done(null)
        setTimeout(() => done(null), 4000)
      } catch {
        done(null)
      }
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
  // The server maps Image1 = first frame, Image2 = last frame, so these two are kept
  // as explicit slots instead of relying on attachment order.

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
    // Compute against the *next* frame pair, so rapid consecutive drops can never
    // read a stale sibling slot instead of the one being set.
    const nextFirst = role === 'first' ? normalized : firstFrame
    const nextLast = role === 'last' ? normalized : lastFrame
    if (role === 'first') setFirstFrame(normalized)
    else setLastFrame(normalized)
    // The same image must not also live in the generic attachment strip (match on any known URL).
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
      // Only one frame left: no longer an interpolation, it becomes a start/end frame animation.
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

  // ---- Edit/extend source video slot (Video1, documented ≤10s) -------------------
  // Edit/extend take exactly one input clip. The slot replaces any other video part so the
  // request can never accidentally carry multiple clips (which Omni ignores or rejects).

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
    // Keep the current edit/extend task; a dropped file must not silently become text_to_video.
    if (videoTask !== 'extend' && videoTask !== 'edit') setVideoTask('edit')
    // A freshly chosen clip becomes the standalone source; it must never be silently
    // replaced by the previous interaction's video on submission.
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
    // Without the visible source there is no clip to edit; don't let a stale interaction id
    // silently target an older video.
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

  /**
   * A media name that carries real prompt context ("A_man_in_the_bedroom_ref.png") instead of
   * a generic "reference_asset.png". The server puts attachment names into the per-image role
   * mapping it sends to the model, so a descriptive name is how the model knows which attached
   * image is the character and which is the scene/environment.
   */
  function referenceNameFromPrompt(promptText: string | undefined, variationIndex: number): string {
    const base = (promptText || '')
      .replace(/^@\S+\s*/, '')
      .replace(/[#@<>()[\]{}"'`~^!?:;,.\\/|*+=\n\r]+/g, ' ')
      .trim()
      .replace(/\s+/g, '_')
      .slice(0, 48)
      .replace(/_+$/, '')
    const take = variationIndex > 0 ? `_${variationIndex + 1}` : ''
    return base ? `${base}${take}_ref.png` : 'reference_asset.png'
  }

  function handleUseAsReference(url: string, name = 'reference_asset.png') {
    // Detect the real media kind from the URL/file name — passing a hard-coded 'Video' kind
    // made every "use as reference" attach as a Video, so image refs were sent to Omni as
    // video parts (mime video/mp4) and inflated the 3-video count.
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

  /** A pasted script with @TAGs: look them up in Convex right away and report the match. */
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

  // Auto-scroll on message updates
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isLoading])

  // Sync mode with model & apply model restrictions
  const handleModeChange = (newMode: Mode) => {
    setMode(newMode)
    if (newMode !== 'video') {
      // Frame slots belong to Omni Video Studio only — never carry them into another mode.
      setFirstFrame(null)
      setLastFrame(null)
      setPrompt((prev) => prev.replace(/<FIRST_FRAME>\s*/g, '').replace(/<LAST_FRAME>\s*/g, '').trim())
    }
    if (newMode === 'video') {
      setModel((prev) =>
        prev.mode === 'video'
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
      const chatModel = models.find((m) => m.id === 'gemini-3.8-flash' && m.mode === 'chat') ?? models.find((m) => m.mode === 'chat') ?? models[0]
      setModel(chatModel)
    } else if (newMode === 'agent') {
      const agentModel = models.find((m) => m.mode === 'agent') ?? models[0]
      setModel(agentModel)
    } else {
      const defaultImg = models.find((m) => m.mode === 'image') ?? models[0]
      setModel(defaultImg)
      // MODEL RESTRICTION: Image models strictly reject video attachments
      if (attachments.some((a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl))) {
        setAttachments((prev) => prev.filter((a) => a.kind !== 'Video' && !isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)))
        setCopyNotice('Video(s) cleared: Image models only support image inputs')
      }
    }
  }

  const handleSelectModel = (targetModel: Model) => {
    setModel(targetModel)
    setMode(targetModel.mode)
    if (targetModel.mode !== 'video') {
      // Frame slots belong to Omni Video Studio only.
      setFirstFrame(null)
      setLastFrame(null)
      setPrompt((prev) => prev.replace(/<FIRST_FRAME>\s*/g, '').replace(/<LAST_FRAME>\s*/g, '').trim())
    }
    if (targetModel.mode === 'video') {
      const hasVideos = attachments.some((a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl))
      const imageCount = attachments.filter((a) => a.kind !== 'Video' && !isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)).length
      const hasTags = promptTags.length > 0
      setVideoTask((prev) => {
        if (prev === 'edit' || prev === 'extend' || prev === 'interpolate') return prev
        if (imageCount > 0 || hasTags || hasVideos) return 'reference_to_video'
        return 'text_to_video'
      })
    } else if (targetModel.mode === 'chat') {
      // Chat mode supports text, images, videos, and project references
    } else if (targetModel.mode === 'agent') {
      // Agent mode powered by Interactions API (Deep Research, Antigravity, Flash, Argon)
    } else {
      if (attachments.some((a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl))) {
        setAttachments((prev) => prev.filter((a) => a.kind !== 'Video' && !isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)))
        setCopyNotice('Video(s) cleared: Image models only support image inputs')
      }
    }
  }

  // Ticker for generation steps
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

  // Escape key closes modal & drawer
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
      const foundModel = models.find((m) => m.id === savedChat.chat?.model)
      if (foundModel) {
        setModel(foundModel)
        setMode(foundModel.mode)
      }
    }
    if (savedChat.messages.length) {
      setMessages((prevMessages) =>
        savedChat.messages.map((msg, idx) => {
          const isVideo = isVideoMedia(msg.attachmentKind, msg.mediaUrl)
          const isErrorMsg =
            msg.role === 'assistant' &&
            (msg.content.startsWith('Gemini Omni Video Error:') ||
              msg.content.startsWith('Image Model Error:') ||
              msg.content.startsWith('Pipeline Error:') ||
              msg.content.startsWith('Error:') ||
              msg.content.includes('Pipeline request failed'))

          const retryPrompt =
            isErrorMsg && idx > 0 && savedChat.messages[idx - 1]?.role === 'user'
              ? savedChat.messages[idx - 1].content
              : undefined

          // 1. Check if msg.attachmentsPayload was saved in Convex
          let restoredAttachments: MediaAttachment[] | undefined
          let restoredMediaUrls: string[] | undefined
          let restoredOutputCount: number | undefined
          let restoredParallelTakes: ParallelTakeProgress[] | undefined
          let restoredAspectRatio: AspectRatio | undefined
          let restoredResolution: string | undefined
          let restoredDuration: string | undefined
          let restoredInteractionId: string | undefined
          let restoredMediaItems: Message['mediaItems'] | undefined
          let restoredModel: string | undefined

          if ((msg as any).attachmentsPayload) {
            try {
              const parsed = JSON.parse((msg as any).attachmentsPayload)
              if (Array.isArray(parsed) && parsed.length > 0) {
                // User attachments array
                restoredAttachments = parsed
              } else if (parsed && typeof parsed === 'object') {
                // Assistant multi-output / parallel takes metadata
                if (Array.isArray(parsed.mediaUrls) && parsed.mediaUrls.length > 0) {
                  restoredMediaUrls = parsed.mediaUrls
                  restoredOutputCount = parsed.outputCount || parsed.mediaUrls.length
                  restoredParallelTakes = parsed.parallelTakes
                  restoredAspectRatio = parsed.aspectRatio
                  restoredResolution = parsed.resolution
                  restoredDuration = parsed.duration
                  restoredInteractionId = parsed.interactionId
                  restoredMediaItems = parsed.mediaItems
                  restoredModel = parsed.model
                }
              }
            } catch (err) {
              console.warn('Failed parsing attachmentsPayload:', err)
            }
          }

          // 2. Check if local React state already has attachments / multi-output data for this message (prevent wiping on sync)
          const prevMsg = prevMessages[idx]
          if ((!restoredAttachments || restoredAttachments.length === 0) && prevMsg?.attachments && prevMsg.attachments.length > 0) {
            restoredAttachments = prevMsg.attachments
          }
          if ((!restoredMediaUrls || restoredMediaUrls.length === 0) && prevMsg?.mediaUrls && prevMsg.mediaUrls.length > 0) {
            restoredMediaUrls = prevMsg.mediaUrls
            restoredOutputCount = prevMsg.outputCount || prevMsg.mediaUrls.length
            restoredParallelTakes = prevMsg.parallelTakes
            restoredAspectRatio = prevMsg.aspectRatio as AspectRatio
            restoredResolution = prevMsg.resolution
            restoredDuration = prevMsg.duration
            restoredInteractionId = prevMsg.interactionId
            restoredMediaItems = prevMsg.mediaItems
            restoredModel = prevMsg.model
          }

          const primaryAtt =
            restoredAttachments && restoredAttachments.length > 0
              ? restoredAttachments[0]
              : msg.role === 'user' && (msg.attachmentName || msg.mediaUrl)
                ? {
                  name: msg.attachmentName || (isVideo ? 'Reference Video' : 'Reference Image'),
                  kind: isVideo ? 'Video' : (msg.attachmentKind as any) || 'Image',
                  mimeType: inferMediaMimeType(
                    msg.mediaUrl || msg.attachmentName,
                    msg.mediaMimeType,
                    isVideo ? 'video/mp4' : 'image/png'
                  ),
                  dataUrl: msg.mediaUrl ?? '',
                  uploadUrl: msg.mediaUrl ?? '',
                }
                : undefined

          return {
            role: msg.role,
            content: msg.content,
            attachments: restoredAttachments && restoredAttachments.length > 0 ? restoredAttachments : undefined,
            attachment: primaryAtt,
            mediaUrl: msg.mediaUrl,
            mediaUrls: restoredMediaUrls && restoredMediaUrls.length > 0 ? restoredMediaUrls : (msg.mediaUrl ? [msg.mediaUrl] : undefined),
            outputCount: restoredOutputCount || (restoredMediaUrls ? restoredMediaUrls.length : (msg.mediaUrl ? 1 : undefined)),
            parallelTakes: restoredParallelTakes,
            aspectRatio: restoredAspectRatio || (prevMsg?.aspectRatio as AspectRatio),
            resolution: restoredResolution || prevMsg?.resolution,
            duration: restoredDuration || prevMsg?.duration,
            interactionId: restoredInteractionId || prevMsg?.interactionId,
            mediaItems: restoredMediaItems || prevMsg?.mediaItems,
            model: restoredModel || prevMsg?.model,
            mediaKind: isVideo ? 'Video' : (msg.attachmentKind as any) || 'Image',
            storageProvider: msg.storageProvider,
            bunnyPath: msg.bunnyPath,
            mediaMimeType: msg.mediaMimeType,
            mediaSize: msg.mediaSize,
            timestamp: msg.createdAt,
            isError: isErrorMsg,
            retryPrompt,
            referenceTags: msg.role === 'user' ? msg.referenceTags : undefined,
            appliedReferenceTags: msg.role === 'assistant' ? msg.referenceTags : undefined,
          }
        })
      )
    }
  }, [savedChat])

  // Sync URL query
  useEffect(() => {
    if (mounted && chatId && chatId !== 'session-init') {
      window.history.replaceState(null, '', `?chat=${chatId}`)
    }
  }, [chatId, mounted])

  async function persistMessages(nextMessages: Message[]) {
    try {
      const formatted = nextMessages.map((m) => {
        const isVideo = isVideoMedia(m.mediaKind, m.mediaUrl || m.attachment?.dataUrl)
        let safeUrl = m.mediaUrl || m.attachment?.uploadUrl || m.attachment?.dataUrl
        if (safeUrl && safeUrl.startsWith('data:') && safeUrl.length > 50000) {
          safeUrl = undefined
        }

        let attachmentsPayload: string | undefined
        if (m.role === 'assistant') {
          if (
            (m.mediaUrls && m.mediaUrls.length > 0) ||
            (m.parallelTakes && m.parallelTakes.length > 0) ||
            m.mediaUrl
          ) {
            attachmentsPayload = JSON.stringify({
              mediaUrls: m.mediaUrls || (m.mediaUrl ? [m.mediaUrl] : []),
              outputCount: m.outputCount || (m.mediaUrls ? m.mediaUrls.length : 1),
              parallelTakes: m.parallelTakes,
              aspectRatio: m.aspectRatio,
              resolution: m.resolution,
              duration: m.duration,
              interactionId: m.interactionId,
              mediaItems: m.mediaItems,
              model: m.model,
              mediaKind: m.mediaKind || (isVideo ? 'Video' : 'Image'),
            })
          }
        } else if (m.attachments && m.attachments.length > 0) {
          const cleanAttachments = m.attachments.map((att) => ({
            name: att.name,
            kind: att.kind,
            mimeType: att.mimeType,
            uploadUrl: att.uploadUrl,
            dataUrl: att.uploadUrl || (att.dataUrl && !att.dataUrl.startsWith('data:') ? att.dataUrl : (att.dataUrl && att.dataUrl.length < 50000 ? att.dataUrl : '')),
            size: att.size,
          }))
          attachmentsPayload = JSON.stringify(cleanAttachments)
        }

        const persistedTags = m.role === 'user' ? m.referenceTags : m.appliedReferenceTags
        return {
          role: m.role,
          content: m.content,
          attachmentName: m.attachment?.name,
          attachmentKind: isVideo ? 'Video' : (m.mediaKind || m.attachment?.kind || 'Image'),
          mediaUrl: safeUrl,
          attachmentsPayload,
          storageProvider: m.storageProvider,
          bunnyPath: m.bunnyPath,
          mediaMimeType: m.mediaMimeType,
          mediaSize: m.mediaSize,
          referenceTags: persistedTags && persistedTags.length > 0 ? persistedTags : undefined,
          createdAt: m.timestamp ?? Date.now(),
        }
      })

      const title =
        nextMessages.find((m) => m.role === 'user')?.content.slice(0, 48) ??
        'Editorial Creation'

      // Mirror to local storage for instant offline & zero-latency sidebar access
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
    setExpandedSteps({})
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

  function handleStartNewAgentChat() {
    handleStartNewChat()
    handleModeChange('agent')
    setCopyNotice('New Agent session started (Interactions API)')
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

    // Clear previous interaction ID so the new branch never chains or extends previous outputs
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
      // For clean regeneration, strip auto-attached extend/edit artifacts to avoid speech-tainted video references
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

    // Clear previous interaction ID so the new branch never chains or extends previous outputs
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
      // For clean regeneration, strip auto-attached extend/edit artifacts to avoid speech-tainted video references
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

    // Documented Omni limit: edit/extend take one source clip (≤15s on Omni 1.2 Flash, ≤10s on Omni 1.1).
    // Probe the clip BEFORE uploading so an over-long file never reaches storage or the model.
    const isSourceVideoTask = mode === 'video' && (videoTask === 'edit' || videoTask === 'extend')

    // Interpolation slots take priority: the explicit first/last frames are always
    // sent as the first two image parts (Image1 = first, Image2 = last).
    const interpolationActive =
      mode === 'video' &&
      !isSourceVideoTask &&
      overrideAttachments === undefined &&
      (videoTask === 'interpolate' || Boolean(firstFrame || lastFrame))
    const frameAttachments =
      interpolationActive && (firstFrame || lastFrame)
        ? ([firstFrame, lastFrame].filter((f): f is MediaAttachment => Boolean(f)))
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

    const attachmentsToProcess = frameAttachments.length > 0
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

    // Ensure all attachments are uploaded to Bun server so Convex gets clean permanent URLs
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

                // Resilient fallback: convert blob to base64 so backend can always read it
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

    // Auto-attach source video if user asked to extend/edit but didn't explicitly attach a video chip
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
      : !isBranchOrResend && (mode === 'agent' || mode === 'chat')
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

    // For video extension / edit: guarantee a keyframe (last_frame.png / keyframe.png) is
    // available as the speech-edit fallback for seamless visual continuation.
    // The server filters out keyframe.png / last_frame.png from the main edit/extend payload
    // so it never shifts <IMAGE_REF_N> bindings, and only uses it if speech-edit fallback triggers.
    const isExtendOrEdit = effectiveSubmitVideoTask === 'extend' || effectiveSubmitVideoTask === 'edit'
    // Snapshot the reference set once per submit: every parallel take (and every fallback)
    // sends this exact list, so takes can never disagree about which tags were applied.
    const requestedReferenceTags =
      overridePrompt === undefined
        ? promptTags.filter((tag) => !dismissedTags.has(tag))
        : extractTags(finalPrompt)
    if (effectiveSubmitVideoTask === 'extend' || effectiveSubmitVideoTask === 'edit') {
      const sourceClip = effectiveAttachments.find(
        (a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)
      )
      const sourceClipUrl = sourceClip?.uploadUrl || sourceClip?.dataUrl

      // Required input: edit/extend needs one source clip — unless the previous interaction
      // already carries the clip (previous_interaction_id path sends no video binary).
      if (!sourceClipUrl && !lastInteractionId) {
        setCopyNotice(
          `Add the source video to ${effectiveSubmitVideoTask} — drop, paste or click the ${effectiveSubmitVideoTask === 'edit' ? 'EDIT' : 'EXTEND'} SOURCE box.`
        )
        return
      }
      if (!sourceClipUrl) {
        // Chained edit/extend: the model edits the previous turn's clip, nothing to probe.
      } else {
        // Cover the auto-attached clip (resend / task switch): the early probe above only saw
        // attachments that were already present when submit started.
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

    // Collect client-known reference items (from Project Assets / projectMedia or Convex) for all requested tags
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

    // Determine clean video task for this request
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
    // Explicit first + last frame slots always mean interpolation — keep the task
    // `interpolate` (the server maps it to image_to_video and declares FIRST/LAST).
    const isInterpolationTask =
      !isExplicitExtendOrEdit &&
      mode === 'video' &&
      (effectiveSubmitVideoTask === 'interpolate' || Boolean(firstFrame && lastFrame))
    let taskForRequest = effectiveSubmitVideoTask

    if (isInterpolationTask) {
      taskForRequest = 'interpolate'
      setVideoTask('interpolate')
    } else if (!isExplicitExtendOrEdit) {
      // Preserve an explicit MULTIMODAL REFS choice: one image is still a reference in that
      // mode, not a start frame. (Without this, imageCount === 1 demotes it to image_to_video.)
      if (videoTask === 'reference_to_video' && (refCount > 0 || imageCount > 0 || hasVideos)) {
        taskForRequest = 'reference_to_video'
      } else if (
        videoTask === 'image_to_video' &&
        imageCount > 0 &&
        !hasVideos &&
        (Boolean(firstFrame) || (imageCount === 1 && refCount === 0))
      ) {
        // Keep the explicit start-frame role when an explicit firstFrame slot is set or a single
        // start image is animated; the server promotes the payload task to reference_to_video
        // when extra images are present alongside an explicit firstFrame.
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

    // Video request enforcement: if hasVideos, mode is video, or explicit video generation requested with media -> strictly route to Omni Video model
    const isExplicitVideoPrompt =
      /\b(generate\s+(a\s+)?(10\s*s\s+|5\s*s\s+)?video|render\s+(a\s+)?video|create\s+(a\s+)?(10\s*s\s+|5\s*s\s+)?video|make\s+(a\s+)?(10\s*s\s+|5\s*s\s+)?video|synthesize\s+(a\s+)?video)\b/i.test(finalPrompt)

    const isVideoRequest =
      mode === 'video' ||
      model.mode === 'video' ||
      hasVideos ||
      (isExplicitVideoPrompt && (effectiveAttachments.length > 0 || requestedReferenceTags.length > 0))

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

    // Guarantee the FIRST/LAST markers are present for the interpolation prompt.
    if (isInterpolationTask && !finalPrompt.includes('<LAST_FRAME>')) {
      finalPrompt = `<FIRST_FRAME> <LAST_FRAME> ${finalPrompt}`.trim()
    }

    const targetMode = isVideoRequest ? 'video' : model.mode
    const targetModelId = isVideoRequest
      ? (model.mode === 'video' ? model.id : 'gemini-omni-1.2-flash')
      : model.id

    if (isVideoRequest && mode !== 'video') {
      setMode('video')
      const omniModel = models.find((m) => m.id === 'gemini-omni-1.2-flash') ?? models.find((m) => m.id.includes('omni')) ?? models[3]
      if (omniModel) setModel(omniModel)
      setCopyNotice('Auto-switched to Gemini Omni 1.2 Flash Video Studio for video generation request')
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

    // If an explicit extend/edit/interpolate was submitted, revert videoTask so next prompts don't get stuck
    if (videoTask === 'extend' || videoTask === 'edit' || videoTask === 'interpolate') {
      setVideoTask('text_to_video')
    }

    // PARALLEL API CALL DISPATCH FOR MULTIPLE VIDEO TAKES (Gemini Omni Flash 1.1)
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
            // Stagger parallel requests slightly so Vertex AI does not hit concurrent quota/rate limits
            if (idx > 0) {
              await new Promise((r) => setTimeout(r, idx * 1200))
            }

            // On extension tasks: only Take 1 uses the previous session ID; subsequent takes branch cleanly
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
                outputCount: 1, // Individual take per parallel API call
                takeIndex: takeNum,
                previousInteractionId: takeInteractionId || undefined,
                attachments: effectiveAttachments,
                attachment: primaryEffectiveAttachment,
                referenceTags: requestedReferenceTags,
                references: clientReferences,
                projectId: activeProjectId,
                store: isStoreEnabled,
                background: isBackgroundExecution,
                systemPrompt: activeSystemPrompt || undefined,
              }),
            })

            let data = await res.json().catch(() => null)

            // Auto-retry once on 429 rate limit, concurrency exhaustion, or transient server error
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
                  previousInteractionId: undefined, // Always standalone branch on retry
                  attachments: retryAttachments,
                  attachment: retryAttachments[0] ?? null,
                  referenceTags: requestedReferenceTags,
                  references: clientReferences,
                  projectId: activeProjectId,
                  store: isStoreEnabled,
                  background: isBackgroundExecution,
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

            // Immediately mark this take as completed in live progress board so user can preview it!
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

        // Add all successful takes to project media gallery
        let currentMedia = projectMedia
        for (let idx = 0; idx < successfulTakes.length; idx++) {
          const takeResult = successfulTakes[idx]
          const itemUrl = takeResult.url!
          const nameSuffix = validUrls.length > 1 ? ` (Take #${idx + 1}/${validUrls.length})` : ''
          const newMediaItem: ProjectMediaItem = {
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
          currentMedia = addProjectMediaItem(newMediaItem)
        }
        setProjectMedia(currentMedia)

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
          store: isStoreEnabled,
          background: isBackgroundExecution,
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

      // Double-layer speech edit recovery on single take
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
                previousInteractionId: undefined, // Standalone continuation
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
        isAgent: activeData.isAgent || mode === 'agent',
        steps: activeData.steps,
        systemPrompt: activeData.systemPrompt || activeSystemPrompt || undefined,
        timestamp: Date.now(),
        ...responseReferenceTags(activeData),
      }

      if (activeData.storageWarning) setCopyNotice(activeData.storageWarning)

      // Add all generated outputs to Project Gallery (1 to 4 variations)
      const allGeneratedUrls: string[] =
        Array.isArray(activeData.mediaUrls) && activeData.mediaUrls.length > 0
          ? activeData.mediaUrls
          : activeData.mediaUrl
            ? [activeData.mediaUrl]
            : []

      if (allGeneratedUrls.length > 0) {
        let currentMedia = projectMedia
        for (let idx = 0; idx < allGeneratedUrls.length; idx++) {
          const itemUrl = allGeneratedUrls[idx]
          const nameSuffix = allGeneratedUrls.length > 1 ? ` (Take #${idx + 1}/${allGeneratedUrls.length})` : ''
          const newMediaItem: ProjectMediaItem = {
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
          currentMedia = addProjectMediaItem(newMediaItem)
        }
        setProjectMedia(currentMedia)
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
      submitPrompt()
    }
  }

  async function chooseFiles(fileList?: FileList | File[] | null) {
    if (!fileList || fileList.length === 0) return
    const incomingFiles = Array.from(fileList)
    const hasAnyVideo = incomingFiles.some((f) => f.type.startsWith('video/'))

    // If videos are attached in any mode, automatically switch to Omni Video Studio
    let currentMode = mode
    if (hasAnyVideo) {
      if (mode !== 'video') {
        currentMode = 'video'
        setMode('video')
        const omniModel =
          models.find((m) => m.id === 'gemini-omni-1.2-flash') ??
          models.find((m) => m.mode === 'video') ??
          models[3]
        if (omniModel) setModel(omniModel)
        setCopyNotice('Auto-switched to Gemini Omni Video Studio for video input')
      }
    }

    let existingVideos = attachments.filter((a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)).length
    let existingImages = attachments.filter((a) => a.kind !== 'Video' && !isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)).length

    // Edit/extend take exactly one source clip: a newly dropped video replaces the previous
    // source instead of piling up as an ignored extra clip.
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

      // File size checks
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

    // Immediately show all new attachments in the preview stage. In edit/extend a dropped
    // clip becomes THE source: remove the previous video parts and drop any stale chain id.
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
      const totalVids = existingVideos
      const totalImgs = existingImages
      if (totalImgs > 0 || totalVids > 0) {
        setVideoTask('reference_to_video')
      }
    }

      // Upload files concurrently in background (and read images as base64 dataUrl so /api/chat
      // always receives inline image bytes immediately without waiting for CDN propagation)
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

  function chooseFile(file?: File) {
    if (!file) return
    void chooseFiles([file])
  }

  function handleFileAttachment(file?: File) {
    if (!file) return
    void chooseFiles([file])
    setTimeout(() => {
      textareaRef.current?.focus()
    }, 50)
  }

  function processClipboard(clipboardData: DataTransfer | null): boolean {
    if (!clipboardData) return false

    // Debounce guard: if paste fired within 300ms, ignore duplicate invocation
    const now = Date.now()
    if (now - lastPasteTimeRef.current < 300) {
      return true
    }

    const collectedFiles: File[] = []
    const seenSignatures = new Set<string>()

    // Priority 1: Check clipboardData.files (direct FileList from clipboard)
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

    // Priority 2: Fallback to clipboardData.items ONLY if no files were gathered from clipboardData.files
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

  // Global window paste listener: allows pasting an image anywhere in the app
  useEffect(() => {
    const handleGlobalPaste = (e: ClipboardEvent) => {
      // 1. If already handled or default prevented by an input/modal handler, ignore
      if (e.defaultPrevented) return

      // 2. If the user is typing/focused inside an input or textarea, let the element's own onPaste handle it
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return
      }

      const hasImage =
        Array.from(e.clipboardData?.items || []).some((item) =>
          item.type.startsWith('image/')
        ) ||
        Array.from(e.clipboardData?.files || []).some(
          (f) => f.type.startsWith('image/') || f.type.startsWith('video/')
        )

      if (hasImage) {
        const handled = processClipboard(e.clipboardData)
        if (handled) {
          e.preventDefault()
          e.stopImmediatePropagation()
        }
      }
    }

    window.addEventListener('paste', handleGlobalPaste)
    return () => window.removeEventListener('paste', handleGlobalPaste)
  }, [mode])

  function copyText(text: string, id: string) {
    navigator.clipboard.writeText(text)
    setIsCopied(id)
    setTimeout(() => setIsCopied(null), 2000)
  }

  async function copyImageToClipboard(imageUrl: string, id: string) {
    try {
      setIsCopied(id)

      const img = new window.Image()
      img.crossOrigin = 'anonymous'
      await new Promise((resolve, reject) => {
        img.onload = resolve
        img.onerror = reject
        img.src = imageUrl
      })

      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth || img.width
      canvas.height = img.naturalHeight || img.height
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas context unavailable')
      ctx.drawImage(img, 0, 0)

      canvas.toBlob(async (blob) => {
        if (!blob) throw new Error('Failed to create blob')
        try {
          await navigator.clipboard.write([
            new ClipboardItem({ 'image/png': blob }),
          ])
          setCopyNotice('Image copied to clipboard! Ready to paste')
          setTimeout(() => setCopyNotice(null), 3000)
        } catch (clipErr) {
          console.warn('Direct image clipboard write failed, fallback:', clipErr)
          await navigator.clipboard.writeText(imageUrl)
          setCopyNotice('Image URL copied to clipboard')
          setTimeout(() => setCopyNotice(null), 3000)
        }
      }, 'image/png')
    } catch (err) {
      console.warn('Image copy error:', err)
      await navigator.clipboard.writeText(imageUrl)
      setCopyNotice('Image URL copied to clipboard')
      setTimeout(() => setCopyNotice(null), 3000)
    } finally {
      setTimeout(() => setIsCopied(null), 2000)
    }
  }

  const creationSteps = {
    image: [
      `[01/04] DISPATCH: ${model.code} RENDER ENGINE INITIALIZED`,
      `[02/04] SAMPLING: LATENT VECTOR EXPANSION & COMPOSITION`,
      `[03/04] REFINING: MICRO-DETAIL & VOLUMETRIC TEXTURE PASS`,
      `[04/04] EXPORTING: ${imageSize} MASTER SURFACE BITMAP`,
    ],
    video: [
      `[01/04] DISPATCH: GEMINI OMNI TEMPORAL VECTOR GRAPH`,
      `[02/04] SYNTHESIZING: 24FPS KEYFRAME CONTINUITY SEQUENCE`,
      `[03/04] ACOUSTICS: BINAURAL SYNCHRONIZED FOLEY RENDER`,
      `[04/04] ENCODING: ${videoResolution} HIGH-BITRATE MP4 STREAM`,
    ],
    chat: [
      `[01/04] DISPATCH: GEMINI 3.8 FLASH MULTIMODAL REASONING`,
      `[02/04] RESOLVING: AUTO-BINDING @TAG CONVEX REFERENCES`,
      `[03/04] INFERENCE: 1M CONTEXT MULTIMODAL SYNTHESIS`,
      `[04/04] STREAMING: GENERATING HIGH-SPEED KNOWLEDGE RESPONSE`,
    ],
    agent: [
      `[01/04] DISPATCH: ${model.code} INTERACTIONS API ENDPOINT`,
      `[02/04] CACHING: SERVER-SIDE MULTI-TURN STATE VERIFICATION`,
      `[03/04] ORCHESTRATING: DELIBERATION, TOOLS & SANDBOX EXECUTION`,
      `[04/04] RETRIEVING: OBSERVABLE EXECUTION TRACE & OUTPUT`,
    ],
  }

  return (
    <main
      className={cn(
        'relative flex h-dvh max-h-dvh w-full flex-col overflow-hidden font-sans select-none-text transition-colors duration-200',
        theme === 'dark' ? 'bg-[#0A0A0A] text-[#F4F0E9]' : 'bg-[#F4F0E9] text-[#0A0A0A]'
      )}
    >
      {/* 1. TOP GLOBAL PROJECT HEADER */}
      <ProjectHeader
        theme={theme}
        onToggleTheme={toggleTheme}
        projects={projects}
        activeProject={activeProject}
        onSelectProject={handleSelectProject}
        onCreateProject={handleCreateProject}
        onDeleteProject={handleDeleteProject}
        activeView={activeView}
        onChangeView={setActiveView}
        imageCount={projectImages.length}
        videoCount={projectVideos.length}
        referenceCount={referenceLibrary?.length ?? 0}
        assetCount={projectMedia.length}
        mode={mode}
        isSidebarOpen={isSidebarOpen}
        onToggleSidebar={() => setIsSidebarOpen((v) => !v)}
        onToggleParams={() => setIsParamsOpen((v) => !v)}
        isParamsOpen={isParamsOpen}
        onSyncBunny={handleSyncBunny}
        isSyncingBunny={isSyncingBunny}
      />

      <div className="flex flex-1 min-h-0 w-full overflow-hidden relative">
        {/* Mobile Backdrop for Left Sidebar */}
        {isSidebarOpen && activeView === 'studio' && (
          <div
            onClick={() => setIsSidebarOpen(false)}
            className="md:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-xs transition-opacity"
            aria-hidden="true"
          />
        )}



        {/* 2. LEFT SIDEBAR: STUDIO SESSIONS & REFERENCES */}
        {activeView === 'studio' && (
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
                      ? theme === 'dark' ? 'text-white bg-white/10' : 'text-stone-900 bg-black/5'
                      : 'text-stone-400 hover:text-white'
                  )}
                >
                  Chats
                  {allSavedChats.length > 0 && (
                    <span className="ml-1 text-[10px] opacity-70">({allSavedChats.length})</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab('references')}
                  className={cn(
                    'px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer relative',
                    sidebarTab === 'references'
                      ? theme === 'dark' ? 'text-white bg-white/10' : 'text-stone-900 bg-black/5'
                      : 'text-stone-400 hover:text-white'
                  )}
                >
                  References
                  {referenceLibrary && referenceLibrary.length > 0 && (
                    <span className="ml-1 text-[10px] opacity-70">({referenceLibrary.length})</span>
                  )}
                  {missingPromptTags.length > 0 && (
                    <span className="size-1.5 rounded-full bg-red-500 inline-block ml-1" />
                  )}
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
                      : theme === 'dark' ? 'text-stone-400 hover:text-white hover:bg-white/5' : 'text-stone-500 hover:text-black hover:bg-black/5'
                  )}
                  title="Search chats"
                >
                  <Search className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsSidebarOpen(false)}
                  className={cn(
                    'flex items-center justify-center p-1.5 rounded-lg text-xs transition-colors cursor-pointer border',
                    theme === 'dark' ? 'border-white/10 text-stone-300 hover:text-white hover:bg-white/10' : 'border-black/10 text-stone-600 hover:text-black hover:bg-black/5'
                  )}
                  title="Close sidebar (Ctrl+B)"
                  aria-label="Close sidebar"
                >
                  <PanelLeftClose className="size-4" />
                </button>
              </div>
            </div>

            {/* New Chat & Agent Buttons */}
            {sidebarTab === 'sessions' && (
              <div className="px-3 pb-2 shrink-0 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleStartNewChat}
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
                <button
                  type="button"
                  onClick={handleStartNewAgentChat}
                  className={cn(
                    'flex items-center gap-1.5 px-2.5 py-2 rounded-lg border transition-all text-xs font-semibold cursor-pointer shadow-xs group shrink-0',
                    theme === 'dark'
                      ? 'border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400'
                      : 'border-amber-500/40 bg-amber-50 hover:bg-amber-100 text-amber-800'
                  )}
                  title="Start a new Agent session (Google Interactions API)"
                >
                  <Bot className="size-3.5 text-amber-500 group-hover:scale-110 transition-transform shrink-0" />
                  <span className="font-mono text-[11px] font-bold">+Agent</span>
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
                <span className="text-[10px] opacity-75">{allSavedChats.length} {allSavedChats.length === 1 ? 'chat' : 'chats'}</span>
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
                  onRequestUpload={openReferenceUpload}
                  onInsertTag={insertTagIntoPrompt}
                  onNotice={setCopyNotice}
                />
              ) : (
                <>
                  {allSavedChats.length > 0 ? (
                    <div className="space-y-0.5">
                      {allSavedChats.map((c) => {
                        const isActive = chatId === c.chatId
                        const isRenaming = renamingChatId === c.chatId

                        return (
                          <div
                            key={c.chatId}
                            onClick={() => {
                              if (!isRenaming) {
                                setChatId(c.chatId)
                                setProjects((prev) => {
                                  const updated = prev.map((p) => (p.id === activeProjectId ? { ...p, activeChatId: c.chatId } : p))
                                  saveProjectsToStorage(updated)
                                  return updated
                                })
                                if (typeof window !== 'undefined') {
                                  window.history.replaceState(null, '', `?chat=${c.chatId}`)
                                }
                              }
                            }}
                            className={cn(
                              'group relative w-full flex items-center justify-between px-2.5 py-2 rounded-lg transition-colors cursor-pointer text-[13px]',
                              isActive
                                ? theme === 'dark'
                                  ? 'bg-[#202123] text-white font-medium'
                                  : 'bg-black/10 text-stone-950 font-medium'
                                : theme === 'dark'
                                  ? 'text-[#ECECF1] hover:bg-[#1a1a1e] hover:text-white'
                                  : 'text-stone-700 hover:bg-black/5 hover:text-black'
                            )}
                          >
                            {isRenaming ? (
                              <div
                                className="flex items-center gap-1.5 w-full"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <input
                                  type="text"
                                  autoFocus
                                  value={renamingChatTitle}
                                  onChange={(e) => setRenamingChatTitle(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      void handleSaveChatRename(c.chatId, renamingChatTitle)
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
                                  onClick={() => handleSaveChatRename(c.chatId, renamingChatTitle)}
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
                                <span className="truncate flex-1 font-sans pr-1 select-none">
                                  {c.title}
                                </span>

                                {/* Hover action buttons: rename & delete */}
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
                                        onClick={(e) => handleDeleteChat(c.chatId, e)}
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
                </>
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
                onClick={() => setIsThemeModalOpen(true)}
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
        )}

        {/* 3. CENTER: EDITORIAL MAIN CANVAS & STREAM */}
        <section className={cn('relative z-10 flex h-full flex-1 flex-col min-w-0 overflow-hidden transition-colors duration-200', theme === 'dark' ? 'bg-[#0A0A0A]' : 'bg-[#F4F0E9]')}>
          {activeView === 'assets' ? (
            <ProjectAssetsExplorer
              theme={theme}
              projectName={activeProject.name}
              projectId={activeProject.id}
              items={projectMedia}
              availableTags={allProjectTags}
              folders={projectFolders}
              referenceLibrary={referenceLibrary ?? []}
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
              }}
              onSwitchToStudio={() => setActiveView('studio')}
              onPreviewMedia={(media) =>
                setModalMedia({
                  url: media.url,
                  kind: media.kind,
                  title: media.title,
                })
              }
              onNotice={(msg) => setCopyNotice(msg)}
            />
          ) : activeView === 'images' ? (
            <ProjectMediaGallery
              theme={theme}
              kind="image"
              projectName={activeProject.name}
              projectId={activeProject.id}
              items={projectMedia}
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
              onRequestTagDialog={(url, label) => setGeneratedTagTarget({ url, label })}
              onSwitchToStudio={() => setActiveView('studio')}
              onNotice={(msg) => setCopyNotice(msg)}
            />
          ) : activeView === 'videos' ? (
            <ProjectMediaGallery
              theme={theme}
              kind="video"
              projectName={activeProject.name}
              projectId={activeProject.id}
              items={projectMedia}
              availableTags={allProjectTags}
              folders={projectFolders}
              onDeleteMedia={handleDeleteMedia}
              onRenameMedia={handleRenameMedia}
              onMoveMediaToFolder={handleMoveMediaToFolder}
              onCreateFolder={handleCreateFolder}
              onDeleteFolder={handleDeleteFolder}
              onImportMedia={handleImportMedia}
              onAttachToOtherVideo={handleAttachToOtherVideo}
              onExtendVideo={(item) =>
                handleExtendVideo({
                  role: 'assistant',
                  content: item.prompt,
                  mediaUrl: item.url,
                  mediaKind: 'Video',
                })
              }
              onEditVideo={(item) =>
                handleEditVideo({
                  role: 'assistant',
                  content: item.prompt,
                  mediaUrl: item.url,
                  mediaKind: 'Video',
                })
              }
              onSwitchToStudio={() => setActiveView('studio')}
              onNotice={(msg) => setCopyNotice(msg)}
            />
          ) : activeView === 'references' ? (
            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              <ReferenceLibraryPanel
                theme={theme}
                references={referenceLibrary}
                activeTags={new Set(promptTags)}
                missingTags={missingPromptTags}
                onRequestUpload={openReferenceUpload}
                onInsertTag={insertTagIntoPrompt}
                onNotice={(msg) => setCopyNotice(msg)}
              />
            </div>
          ) : (
            <>
              {/* Streamlined Studio Controls Bar */}
              <div
                className={cn(
                  'w-full max-w-full flex h-12 shrink-0 items-center justify-between border-b px-3 sm:px-4 md:px-6 transition-colors duration-150 gap-2 min-w-0',
                  theme === 'dark' ? 'border-white/10 bg-[#121216]' : 'border-black/10 bg-[#F9F8F6]'
                )}
              >
                {/* Left: Mode Switcher + Model Pills */}
                <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 overflow-x-auto no-scrollbar py-1">
                  {/* Mode Toggle (Image / Video) */}
                  <div
                    className={cn(
                      'flex items-center rounded-lg border p-0.5 gap-0.5 shadow-2xs shrink-0',
                      theme === 'dark' ? 'border-white/10 bg-[#18181F]' : 'border-black/10 bg-white'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => handleModeChange('image')}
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
                      onClick={() => handleModeChange('video')}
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
                      onClick={() => handleModeChange('chat')}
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
                    <button
                      type="button"
                      onClick={() => handleModeChange('agent')}
                      className={cn(
                        'flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-all relative group',
                        mode === 'agent'
                          ? 'bg-amber-500 text-black shadow-xs font-bold'
                          : theme === 'dark'
                            ? 'text-stone-400 hover:text-white'
                            : 'text-stone-600 hover:text-black'
                      )}
                      title="Interactions API Agent Mode: Autonomous execution, observable steps, & server-side state"
                    >
                      <Bot className="size-3.5" />
                      <span>Agent</span>
                      <span
                        className={cn(
                          'text-[9px] px-1 py-0.2 rounded font-mono uppercase font-bold tracking-tight',
                          mode === 'agent' ? 'bg-black/20 text-black' : 'bg-amber-500/20 text-amber-500'
                        )}
                      >
                        API
                      </span>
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
                            onClick={() => handleSelectModel(m)}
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

                {/* Right: New Chat, Agent, Save Chat & Settings */}
                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 ml-auto">
                  {/* New Chat Button */}
                  <button
                    type="button"
                    onClick={handleStartNewChat}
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

                  {/* New Agent Session Button */}
                  <button
                    type="button"
                    onClick={handleStartNewAgentChat}
                    className={cn(
                      'flex items-center gap-1.5 px-2.5 sm:px-3 py-1 text-xs rounded-lg border font-semibold transition-all shadow-xs cursor-pointer shrink-0',
                      mode === 'agent'
                        ? 'border-amber-500 bg-amber-500 text-stone-950 font-bold'
                        : theme === 'dark'
                          ? 'border-amber-500/30 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20'
                          : 'border-amber-500/30 bg-amber-50 text-amber-800 hover:bg-amber-100'
                    )}
                    title="Start an autonomous Agent session with Interactions API"
                  >
                    <Bot className="size-3.5 shrink-0" />
                    <span className="hidden md:inline">+ Agent</span>
                    <span className="md:hidden">Agent</span>
                  </button>

                  {/* Save Chat Button */}
                  <button
                    type="button"
                    onClick={() => handleExplicitSaveChat()}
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

                  {/* Settings Toggle */}
                  <button
                    type="button"
                    onClick={() => setIsParamsOpen((v) => !v)}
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

              {/* Scrollable WorkFeed */}
              <div
                className={cn(
                  'flex-1 min-h-0 overflow-y-auto px-3 sm:px-6 md:px-8 py-6 scroll-smooth',
                  attachments.length > 0 || activeTagRefs.length > 0 ? 'pb-72 sm:pb-80' : 'pb-52 sm:pb-60'
                )}
              >
                <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
                  {/* HERO WHEN EMPTY */}
                  {messages.length === 0 && (
                    <div className="flex flex-col items-center justify-center py-20 sm:py-28 text-center animate-in fade-in duration-300">
                      <div className="flex items-center gap-2 mb-3">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-amber-500/10 text-amber-500 border border-amber-500/20">
                          <Folder className="size-3.5" />
                          {activeProject.name}
                        </span>
                        <span className={cn('text-xs opacity-50 font-medium', theme === 'dark' ? 'text-stone-400' : 'text-stone-600')}>
                          · {mode === 'agent' ? `${model.name} (Interactions API)` : mode === 'image' ? model.name : mode === 'chat' ? 'Gemini 3.8 Flash' : 'Gemini Omni Video'}
                        </span>
                      </div>

                      <h1 className={cn('font-display font-black text-2xl sm:text-3xl tracking-tight', theme === 'dark' ? 'text-[#F4F0E9]' : 'text-[#0A0A0A]')}>
                        {mode === 'agent'
                          ? `Agentic Reasoning with ${model.name}`
                          : mode === 'chat'
                            ? 'Chat & Multimodal Reasoning with Gemini 3.8 Flash'
                            : mode === 'image'
                              ? 'Create images with Nano Banana'
                              : 'Generate motion scenes with Gemini Omni'}
                      </h1>

                      <p className={cn('mt-2 text-sm leading-relaxed max-w-md', theme === 'dark' ? 'text-stone-400' : 'text-stone-600')}>
                        {mode === 'agent'
                          ? 'Universal Interactions API with autonomous agent execution, multi-turn server-side caching, and live observable execution steps.'
                          : mode === 'chat'
                            ? 'Type a message or question below. Type @ to auto-send tagged reference images from your project.'
                            : 'Type a prompt directive below to begin. Type @ to insert tagged project references.'}
                      </p>
                    </div>
                  )}

                  {/* Message Feed */}
                  {messages.map((message, index) => (
                    <div key={index} className="w-full">
                      {message.role === 'user' ? (
                        /* USER DIRECTIVE CARD */
                        <div
                          className={cn(
                            'group ml-auto w-full max-w-full sm:max-w-2xl border p-4 sm:p-5 rounded-2xl shadow-sm transition-all',
                            theme === 'dark'
                              ? 'border-white/15 bg-[#18181D] text-[#F4F0E9]'
                              : 'border-black/15 bg-white text-[#0A0A0A]'
                          )}
                        >
                          {/* Clean Header: User label, timestamp, and actions (Edit / Resend / Copy) */}
                          <div
                            className={cn(
                              'flex items-center justify-between pb-2 mb-2.5 border-b',
                              theme === 'dark' ? 'border-white/10' : 'border-black/10'
                            )}
                          >
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-xs text-amber-500">You</span>
                              {message.systemRulePreset && (
                                <span
                                  className="px-1.5 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-400 font-mono text-[9px] font-bold flex items-center gap-1"
                                  title={message.systemPrompt ? `Master Rule: ${message.systemPrompt}` : 'Master System Rule applied on top'}
                                >
                                  <Zap className="size-2.5 fill-amber-400 text-amber-400" />
                                  <span>{findSystemPreset(message.systemRulePreset, customRules)?.name || 'MASTER RULE'}</span>
                                </span>
                              )}
                              <span className={cn('text-[11px] font-mono opacity-50', theme === 'dark' ? 'text-stone-400' : 'text-stone-600')}>
                                {new Date(message.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>

                            {/* Action buttons: Edit, Resend, Copy */}
                            {editingMessageIndex !== index && (
                              <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
                                <button
                                  type="button"
                                  onClick={() => handleStartEditMessage(index, message.content)}
                                  className={cn(
                                    'px-2 py-1 rounded-md text-[11px] font-medium transition-colors flex items-center gap-1 cursor-pointer',
                                    theme === 'dark'
                                      ? 'text-stone-400 hover:text-white hover:bg-white/10'
                                      : 'text-stone-600 hover:text-black hover:bg-black/5'
                                  )}
                                  title="Edit prompt and re-run (fresh generation)"
                                >
                                  <Pencil className="size-3 text-amber-500" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleResendUserMessage(index)}
                                  disabled={isLoading}
                                  className={cn(
                                    'px-2 py-1 rounded-md text-[11px] font-medium transition-colors flex items-center gap-1 disabled:opacity-40 cursor-pointer',
                                    theme === 'dark'
                                      ? 'text-stone-400 hover:text-white hover:bg-white/10'
                                      : 'text-stone-600 hover:text-black hover:bg-black/5'
                                  )}
                                  title="Resend prompt as a fresh generation (new branch)"
                                >
                                  <RotateCcw className="size-3 text-amber-500" />
                                  <span>Resend</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => copyText(message.content, `user-msg-${index}`)}
                                  className={cn(
                                    'p-1 rounded-md text-[11px] transition-colors flex items-center justify-center cursor-pointer',
                                    theme === 'dark'
                                      ? 'text-stone-400 hover:text-white hover:bg-white/10'
                                      : 'text-stone-600 hover:text-black hover:bg-black/5'
                                  )}
                                  title="Copy text"
                                >
                                  {isCopied === `user-msg-${index}` ? (
                                    <Check className="size-3 text-emerald-500" />
                                  ) : (
                                    <Copy className="size-3" />
                                  )}
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Attachment preview(s): sleek and compact */}
                          {((message.attachments && message.attachments.length > 0) || message.attachment) && (() => {
                            const items = (message.attachments && message.attachments.length > 0
                              ? message.attachments
                              : [message.attachment!])

                            return (
                              <div className="mb-3">
                                <div
                                  className={cn(
                                    'grid gap-2',
                                    items.length === 1
                                      ? 'grid-cols-1'
                                      : items.length === 2
                                        ? 'grid-cols-2'
                                        : 'grid-cols-2 sm:grid-cols-3'
                                  )}
                                >
                                  {items.map((att, attIdx) => {
                                    const isAttVideo = att.kind === 'Video' || isVideoMedia(att.kind, att.uploadUrl || att.dataUrl)
                                    const attMediaUrl = att.uploadUrl || att.dataUrl || (attIdx === 0 ? message.mediaUrl : '')

                                    return (
                                      <div
                                        key={attIdx}
                                        className={cn(
                                          'relative group/item rounded-xl overflow-hidden border transition-all cursor-pointer bg-black/80 flex items-center justify-center',
                                          theme === 'dark' ? 'border-white/10 hover:border-amber-500/50' : 'border-black/10 hover:border-amber-500/50',
                                          items.length === 1 ? 'max-h-56' : 'max-h-36'
                                        )}
                                        onClick={() => {
                                          if (attMediaUrl) {
                                            setModalMedia({
                                              url: attMediaUrl,
                                              kind: isAttVideo ? 'Video' : 'Image',
                                              title: att.name || 'Attached Media',
                                            })
                                          }
                                        }}
                                        title="Click to preview full size"
                                      >
                                        {isAttVideo ? (
                                          <>
                                            <video
                                              src={attMediaUrl}
                                              preload="metadata"
                                              muted
                                              playsInline
                                              className={cn('w-full object-contain bg-black', items.length === 1 ? 'max-h-56' : 'max-h-36')}
                                            />
                                            <div className="absolute inset-0 bg-black/30 group-hover/item:bg-black/10 flex items-center justify-center transition-colors">
                                              <div className="size-8 rounded-full bg-black/70 border border-white/20 flex items-center justify-center text-white shadow-md">
                                                <Play className="size-3.5 fill-white ml-0.5" />
                                              </div>
                                            </div>
                                          </>
                                        ) : (
                                          <img
                                            src={attMediaUrl}
                                            alt={att.name || 'Attachment'}
                                            className={cn('w-full object-contain transition-transform duration-200 group-hover/item:scale-105', items.length === 1 ? 'max-h-56' : 'max-h-36')}
                                          />
                                        )}
                                        <div className="absolute inset-0 bg-black/50 opacity-0 group-hover/item:opacity-100 transition-opacity flex items-center justify-center gap-1.5 text-white font-mono text-[10px] font-bold">
                                          <Maximize2 className="size-3 text-amber-500" />
                                          <span>EXPAND</span>
                                        </div>
                                        <div className="absolute bottom-1.5 left-1.5 right-1.5 px-2 py-0.5 rounded bg-black/75 backdrop-blur-xs flex items-center justify-between text-[10px] text-white pointer-events-none truncate">
                                          <span className="truncate font-medium">{att.name || (isAttVideo ? 'video.mp4' : 'image.png')}</span>
                                          <span className="text-[9px] opacity-70 ml-1 font-mono uppercase">{isAttVideo ? 'Video' : 'Image'}</span>
                                        </div>
                                      </div>
                                    )
                                  })}
                                </div>
                              </div>
                            )
                          })()}

                          {/* Tagged AI Reference Images (Sent as inputs to model) */}
                          {(() => {
                            const tags = message.referenceTags || (message.references || []).map((r) => r.tag)
                            if (!tags || tags.length === 0) return null
                            const uniqueTags = Array.from(new Set(tags))
                            const resolvedList = uniqueTags.map((tag) => {
                              const savedRef = message.references?.find(
                                (r) => r.tag.toLowerCase() === tag.toLowerCase() || normalizeTag(r.tag) === normalizeTag(tag)
                              )
                              if (savedRef && (savedRef.url || savedRef.dataUrl)) {
                                return { tag, url: savedRef.url || savedRef.dataUrl!, label: savedRef.label }
                              }
                              const liveRef = getReferenceTag(referencesByTag, tag)
                              const mediaUrl = liveRef?.url || (liveRef as any)?.dataUrl
                              return { tag, url: mediaUrl || '', label: liveRef?.label }
                            })

                            if (resolvedList.length === 0) return null

                            return (
                              <div className="mb-3 p-2.5 rounded-xl border border-amber-500/30 bg-amber-500/5 dark:bg-amber-500/5">
                                <div className="flex items-center justify-between mb-2">
                                  <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold text-amber-500 dark:text-amber-400">
                                    <AtSign className="size-3 text-amber-400" />
                                    <span>TAGGED AI REFERENCES ({resolvedList.length})</span>
                                  </div>
                                  <span className="text-[9px] font-mono text-emerald-500 dark:text-emerald-400 font-semibold flex items-center gap-1">
                                    <Check className="size-2.5" />
                                    SENT TO AI
                                  </span>
                                </div>

                                <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                                  {resolvedList.map((refItem, rIdx) => (
                                    <div
                                      key={`msg-ref-${rIdx}`}
                                      onClick={() => {
                                        if (refItem.url) {
                                          setModalMedia({
                                            url: refItem.url,
                                            kind: 'Image',
                                            title: `@${refItem.tag} Reference Image`,
                                          })
                                        }
                                      }}
                                      className={cn(
                                        'group relative size-18 sm:size-20 rounded-xl overflow-hidden border border-amber-500/40 bg-black/85 hover:border-amber-400 cursor-pointer shadow-xs transition-all shrink-0',
                                        !refItem.url && 'border-amber-500/20 bg-stone-900/60'
                                      )}
                                      title={refItem.url ? `Click to inspect @${refItem.tag} reference image` : `@${refItem.tag} (image not found)`}
                                    >
                                      {refItem.url ? (
                                        <img
                                          src={refItem.url}
                                          alt={refItem.tag}
                                          className="size-full object-cover group-hover:scale-105 transition-transform"
                                        />
                                      ) : (
                                        <div className="size-full flex flex-col items-center justify-center p-1 text-center bg-stone-900 text-stone-400">
                                          <AtSign className="size-3.5 text-amber-400 mb-0.5" />
                                          <span className="text-[8px] font-mono font-bold truncate max-w-full">@{refItem.tag}</span>
                                        </div>
                                      )}

                                      {/* Hover expand hint */}
                                      {refItem.url && (
                                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                          <Maximize2 className="size-3 text-white" />
                                        </div>
                                      )}

                                      {/* Top-left tag badge */}
                                      <div className="absolute top-1 left-1 px-1 py-0.2 rounded bg-black/80 backdrop-blur-xs border border-amber-400/50 flex items-center gap-0.5 text-[8px] text-amber-300 font-mono font-bold pointer-events-none">
                                        <AtSign className="size-2 text-amber-400" />
                                        <span>REF</span>
                                      </div>

                                      {/* Bottom info pill: tag name */}
                                      <div className="absolute inset-x-1 bottom-1 px-1.5 py-0.5 rounded-md bg-black/85 backdrop-blur-xs flex items-center justify-between text-[9px] text-amber-300 font-mono font-bold truncate pointer-events-none">
                                        <span className="truncate">@{refItem.tag}</span>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )
                          })()}

                          {/* Content or Inline Edit Mode */}
                          {editingMessageIndex === index ? (
                            <div className="space-y-2.5 mt-1">
                              <textarea
                                value={editingMessageText}
                                onChange={(e) => setEditingMessageText(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                                    e.preventDefault()
                                    handleSaveAndResendMessage(index)
                                  } else if (e.key === 'Escape') {
                                    handleCancelEditMessage()
                                  }
                                }}
                                rows={Math.min(8, Math.max(3, editingMessageText.split('\n').length + 1))}
                                autoFocus
                                className={cn(
                                  'w-full p-3 text-sm rounded-xl border font-sans resize-y focus:outline-none focus:border-amber-500 leading-relaxed',
                                  theme === 'dark'
                                    ? 'bg-[#101014] border-white/20 text-[#F4F0E9] placeholder-stone-500'
                                    : 'bg-[#FAF8F5] border-black/20 text-[#0A0A0A] placeholder-stone-400'
                                )}
                                placeholder="Edit your prompt..."
                              />
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className={cn('text-[11px] font-mono', theme === 'dark' ? 'text-stone-400' : 'text-stone-500')}>
                                  Esc to cancel · Ctrl+Enter to save & resend
                                </span>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={handleCancelEditMessage}
                                    className={cn(
                                      'px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer',
                                      theme === 'dark'
                                        ? 'border-white/10 text-stone-300 hover:bg-white/5'
                                        : 'border-black/10 text-stone-600 hover:bg-black/5'
                                    )}
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSaveAndResendMessage(index)}
                                    disabled={!editingMessageText.trim() || isLoading}
                                    className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold transition-all shadow-xs disabled:opacity-50 flex items-center gap-1.5 cursor-pointer active:scale-95"
                                  >
                                    <RotateCcw className="size-3" />
                                    <span>Save & Resend</span>
                                  </button>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="font-sans text-sm font-medium leading-relaxed whitespace-pre-wrap">
                              {message.content}
                            </div>
                          )}
                        </div>
                      ) : message.isError ? (
                        /* ASSISTANT ERROR CARD */
                        <div
                          className={cn(
                            'w-full border-2 p-4 sm:p-5 rounded-2xl shadow-xs overflow-hidden',
                            theme === 'dark'
                              ? 'border-red-500/40 bg-red-950/20 text-[#F4F0E9]'
                              : 'border-red-500/30 bg-red-50/80 text-[#0A0A0A]'
                          )}
                        >
                          <div className="flex items-center justify-between font-mono text-[10px] border-b border-red-500/20 pb-2 mb-3">
                            <div className="flex items-center gap-2">
                              <span className="size-2 rounded-full bg-red-500" />
                              <span className="font-bold text-red-500 uppercase tracking-wider">
                                PIPELINE EXCEPTION // {message.model || model.code}
                              </span>
                            </div>
                            <span className="text-red-500/80 font-mono text-[9px]">
                              FAILED AT {new Date(message.timestamp || Date.now()).toLocaleTimeString()}
                            </span>
                          </div>

                          {(() => {
                            const {
                              content: displayContent,
                              actionHint,
                              actionUrl,
                            } = formatPipelineError(
                              message.content,
                              message.errorDetails,
                              message.errorActionHint,
                              message.errorActionUrl
                            )

                            return (
                              <>
                                <div className="font-mono text-xs font-bold text-red-600 dark:text-red-400 mb-2 leading-relaxed">
                                  {displayContent}
                                </div>

                                <ReferenceTagList
                                  theme={theme}
                                  label="REFERENCES SENT:"
                                  tags={message.appliedReferenceTags}
                                  referencesByTag={referencesByTag}
                                  onPreviewImage={(url, tag) => {
                                    setModalMedia({
                                      url,
                                      kind: 'Image',
                                      title: `@${tag} Reference Image`,
                                    })
                                  }}
                                />
                                <ReferenceTagList
                                  theme={theme}
                                  label="NOT IN CONVEX:"
                                  tags={message.missingReferenceTags}
                                  tone="warning"
                                  referencesByTag={referencesByTag}
                                  onPreviewImage={(url, tag) => {
                                    setModalMedia({
                                      url,
                                      kind: 'Image',
                                      title: `@${tag} Reference Image`,
                                    })
                                  }}
                                />
                                <ReferenceTagList
                                  theme={theme}
                                  label="SKIPPED (LIMIT):"
                                  tags={message.skippedReferenceTags}
                                  tone="warning"
                                  referencesByTag={referencesByTag}
                                  onPreviewImage={(url, tag) => {
                                    setModalMedia({
                                      url,
                                      kind: 'Image',
                                      title: `@${tag} Reference Image`,
                                    })
                                  }}
                                />

                                {/* HOW TO FIX / ACTION REQUIRED CALLOUT */}
                                {(actionHint || actionUrl) && (
                                  <div
                                    className={cn(
                                      'p-3.5 rounded-xl border mb-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3',
                                      theme === 'dark'
                                        ? 'bg-amber-950/30 border-amber-500/40 text-amber-200'
                                        : 'bg-amber-50 border-amber-500/30 text-amber-900'
                                    )}
                                  >
                                    <div className="space-y-1 text-xs">
                                      <div className="font-mono font-bold text-[10px] uppercase tracking-wider text-amber-500 flex items-center gap-1.5">
                                        <span className="size-1.5 rounded-full bg-amber-500" />
                                        <span>HOW TO FIX / RESOLUTION:</span>
                                      </div>
                                      <p className="leading-relaxed font-sans font-medium">{actionHint}</p>
                                    </div>
                                    {actionUrl && (
                                      <a
                                        href={actionUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold font-mono text-xs rounded-lg transition-all shadow-xs hover:shadow active:scale-95"
                                      >
                                        <span>
                                          {actionUrl.includes('credentials') || actionUrl.includes('apikey')
                                            ? 'Manage API Key'
                                            : actionUrl.includes('projects') || actionUrl.includes('billing')
                                              ? 'Manage Projects & Billing'
                                              : actionUrl.includes('omni') || actionUrl.includes('limitations')
                                                ? 'View AI Limitations'
                                                : 'View Documentation'}
                                        </span>
                                        <ExternalLink className="size-3.5" />
                                      </a>
                                    )}
                                  </div>
                                )}

                                {message.textAnswer && (
                                  <div
                                    className={cn(
                                      'p-3.5 rounded-xl border mb-3',
                                      theme === 'dark'
                                        ? 'bg-amber-950/20 border-amber-500/30 text-amber-200/90'
                                        : 'bg-amber-50/80 border-amber-500/30 text-amber-900'
                                    )}
                                  >
                                    <div className="font-mono text-[10px] font-bold uppercase tracking-wider mb-1.5 flex items-center gap-1.5 text-amber-500">
                                      <span>MODEL RESPONSE / PARTIAL ANSWER:</span>
                                    </div>
                                    <div className="font-sans text-xs leading-relaxed whitespace-pre-wrap">
                                      {message.textAnswer}
                                    </div>
                                  </div>
                                )}

                                {message.errorDetails && (
                                  <div className="mb-3">
                                    <div className="font-mono text-[9px] font-bold text-stone-400 uppercase tracking-wider mb-1 flex items-center justify-between">
                                      <span>DIAGNOSTIC DETAILS & GOOGLE CLOUD RESPONSE:</span>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (message.errorDetails) {
                                            void navigator.clipboard.writeText(message.errorDetails)
                                          }
                                        }}
                                        className="inline-flex items-center gap-1 text-[9px] hover:text-stone-200 transition-colors cursor-pointer"
                                        title="Copy details to clipboard"
                                      >
                                        <Copy className="size-2.5" />
                                        <span>COPY</span>
                                      </button>
                                    </div>
                                    <div className={cn('p-3 rounded-lg border text-[11px] font-mono whitespace-pre-wrap break-all max-h-56 overflow-y-auto leading-relaxed shadow-inner', theme === 'dark' ? 'bg-black/60 border-red-500/20 text-stone-300' : 'bg-white border-red-500/20 text-stone-700')}>
                                      {message.errorDetails}
                                    </div>
                                  </div>
                                )}
                              </>
                            )
                          })()}

                          <div className="flex items-center justify-between pt-2 border-t border-red-500/20 font-mono text-[10px]">
                            <span className="text-stone-500 dark:text-stone-400 text-[10px]">
                              Model: {message.model || model.id} · {message.resolution || videoResolution}
                            </span>
                            {message.retryPrompt && (
                              <button
                                type="button"
                                onClick={() => submitPrompt(message.retryPrompt)}
                                disabled={isLoading}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-[#D97706] text-[#0A0A0A] hover:bg-[#F59E0B] font-bold rounded-lg transition-all shadow-xs active:scale-95 disabled:opacity-50"
                              >
                                <RefreshCw className={cn('size-3', isLoading && 'animate-spin')} />
                                <span>TRY AGAIN</span>
                              </button>
                            )}
                          </div>
                        </div>
                      ) : (
                        /* ASSISTANT OUTPUT CARD */
                        <div
                          className={cn(
                            'w-full border p-4 sm:p-5 rounded-2xl shadow-xs overflow-hidden',
                            theme === 'dark'
                              ? 'border-white/10 bg-[#121214] text-[#F4F0E9]'
                              : 'border-black/10 bg-white text-[#0A0A0A]'
                          )}
                        >
                          {/* Header */}
                          <div
                            className={cn(
                              'flex flex-wrap items-center justify-between gap-2.5 text-xs border-b pb-2.5 mb-3',
                              theme === 'dark' ? 'border-white/10' : 'border-black/10'
                            )}
                          >
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={cn('font-semibold flex items-center gap-1.5', theme === 'dark' ? 'text-[#F4F0E9]' : 'text-[#0A0A0A]')}>
                                {message.isAgent || message.steps ? (
                                  <Bot className="size-3.5 text-amber-500 shrink-0" />
                                ) : message.mediaKind === 'Video' ? (
                                  <Video className="size-3.5 text-amber-500 shrink-0" />
                                ) : message.mediaUrl ? (
                                  <Sparkles className="size-3.5 text-amber-500 shrink-0" />
                                ) : (
                                  <MessageSquarePlus className="size-3.5 text-amber-500 shrink-0" />
                                )}
                                <span>
                                  {message.isAgent || message.steps
                                    ? 'Agent Execution'
                                    : message.mediaKind === 'Video'
                                      ? 'Gemini Omni Video'
                                      : message.mediaUrl
                                        ? 'Generated Image'
                                        : 'Gemini Response'}
                                </span>
                              </span>
                              {(message.isAgent || message.steps) && (
                                <span className="px-1.5 py-0.5 rounded-md border font-mono text-[9px] font-bold border-amber-500/40 bg-amber-500/10 text-amber-500 flex items-center gap-1">
                                  <Workflow className="size-2.5" />
                                  INTERACTIONS API
                                </span>
                              )}
                              {message.serverStateCached && (
                                <span className="px-1.5 py-0.5 rounded-md border font-mono text-[9px] font-bold border-emerald-500/40 bg-emerald-500/10 text-emerald-400 flex items-center gap-1">
                                  <Check className="size-2.5" />
                                  SERVER STATE CACHED
                                </span>
                              )}
                              <span
                                className={cn(
                                  'px-1.5 py-0.5 rounded-md border font-mono text-[10px] font-medium',
                                  theme === 'dark'
                                    ? 'bg-white/5 text-stone-300 border-white/10'
                                    : 'bg-black/5 text-stone-700 border-black/10'
                                )}
                              >
                                {message.resolution || (message.mediaKind === 'Video' ? videoResolution : imageSize)}
                              </span>
                              {message.aspectRatio && (
                                <span className={cn('border rounded-md px-1.5 py-0.5 font-mono text-[10px]', theme === 'dark' ? 'border-white/10 text-stone-400' : 'border-black/10 text-stone-600')}>
                                  {message.aspectRatio}
                                </span>
                              )}
                              {message.mediaUrls && message.mediaUrls.length > 1 && (
                                <span className="px-1.5 py-0.5 rounded-md border font-mono text-[10px] font-bold border-amber-500/40 bg-amber-500/10 text-amber-500">
                                  {message.mediaUrls.length} OUTPUTS
                                </span>
                              )}
                              {message.mediaKind === 'Image' && message.storageProvider && (
                                <span className={cn('border rounded-md px-1.5 py-0.5 font-bold font-mono text-[9px]', message.storageProvider === 'bunny' ? 'border-emerald-500/40 text-emerald-500' : 'border-amber-500/40 text-amber-500')}>
                                  {message.storageProvider === 'bunny' ? 'BUNNY CDN' : 'LOCAL'}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2.5 flex-wrap">
                              <span className={cn('text-[11px] font-mono opacity-50', theme === 'dark' ? 'text-stone-400' : 'text-stone-600')}>
                                {new Date(message.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                              {message.mediaUrl && !isVideoMedia(message.mediaKind, message.mediaUrl) && (
                                <>
                                  <button
                                    onClick={() =>
                                      setGeneratedTagTarget({
                                        url: message.mediaUrl!,
                                        label: message.retryPrompt?.slice(0, 120),
                                      })
                                    }
                                    className="flex items-center gap-1 font-mono text-[10px] font-bold text-[#D97706] hover:text-[#F59E0B] transition-colors"
                                    title="Save this generated image in the @TAG reference library"
                                  >
                                    <Tag className="size-3" />
                                    <span>
                                      {referenceLibrary?.find((reference) => reference.url === message.mediaUrl)
                                        ? `[TAGGED @${referenceLibrary.find((reference) => reference.url === message.mediaUrl)?.tag}]`
                                        : '[SAVE AS @TAG]'}
                                    </span>
                                  </button>
                                  <button
                                    onClick={() => copyImageToClipboard(message.mediaUrl!, `img-${index}`)}
                                    className={cn(
                                      'flex items-center gap-1 font-mono text-[10px] hover:text-[#D97706] transition-colors',
                                      theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]'
                                    )}
                                    title="Copy image to clipboard"
                                  >
                                    <Copy className="size-3" />
                                    <span>{isCopied === `img-${index}` ? '[COPIED]' : '[COPY IMAGE]'}</span>
                                  </button>
                                </>
                              )}
                              <button
                                onClick={() => {
                                  const promptToRetry = message.retryPrompt || messages[index - 1]?.content
                                  if (promptToRetry) submitPrompt(promptToRetry)
                                }}
                                className={cn('flex items-center gap-1 font-mono text-[10px] hover:text-[#D97706] transition-colors', theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]')}
                                title="Regenerate this directive"
                              >
                                <RefreshCw className="size-3" />
                                <span>[TRY AGAIN]</span>
                              </button>
                              <button
                                onClick={() => copyText(message.content, `msg-${index}`)}
                                className={cn('hover:text-[#D97706] transition-colors font-mono text-[10px]', theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]')}
                              >
                                {isCopied === `msg-${index}` ? '[COPIED]' : '[COPY SPEC]'}
                              </button>
                            </div>
                          </div>

                          {/* MULTI-OUTPUT OR SINGLE OUTPUT MEDIA DISPLAY */}
                          {(() => {
                            const outputsList: string[] =
                              Array.isArray(message.mediaUrls) && message.mediaUrls.length > 0
                                ? message.mediaUrls
                                : message.mediaUrl
                                  ? [message.mediaUrl]
                                  : []

                            if (outputsList.length === 0) return null

                            const hasMultiple = outputsList.length > 1
                            const activeTab = selectedOutputTabs[index] ?? (hasMultiple ? -1 : 0) // -1 = Grid view, 0..N = single view
                            const displayedSingleUrl = activeTab >= 0 && activeTab < outputsList.length ? outputsList[activeTab] : outputsList[0]
                            const isSingleVideo = isVideoMedia(message.mediaKind, displayedSingleUrl)

                            return (
                              <div className="mb-4 space-y-2.5">
                                {/* Multi-Output Selector Bar (if > 1 output) */}
                                {hasMultiple && (
                                  <div
                                    className={cn(
                                      'flex items-center justify-between p-2 rounded-xl border text-xs',
                                      theme === 'dark' ? 'bg-[#151518] border-white/10' : 'bg-[#FAF8F5] border-black/10'
                                    )}
                                  >
                                    <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold text-amber-500">
                                      {message.mediaKind === 'Video' ? <Film className="size-3.5" /> : <LayoutGrid className="size-3.5" />}
                                      <span>{outputsList.length} {message.mediaKind === 'Video' ? 'PARALLEL VIDEO TAKES' : 'OUTPUTS GENERATED'}:</span>
                                    </div>
                                    <div className="flex items-center gap-1 flex-wrap">
                                      <button
                                        type="button"
                                        onClick={() => setSelectedOutputTabs((prev) => ({ ...prev, [index]: -1 }))}
                                        className={cn(
                                          'px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1',
                                          activeTab === -1
                                            ? 'bg-amber-500 text-stone-950 shadow-xs'
                                            : theme === 'dark'
                                              ? 'text-stone-400 hover:text-white hover:bg-white/10'
                                              : 'text-stone-600 hover:text-black hover:bg-black/5'
                                        )}
                                        title="View all takes simultaneously in grid"
                                      >
                                        <LayoutGrid className="size-3" />
                                        <span>ALL TAKES ({outputsList.length})</span>
                                      </button>
                                      {outputsList.map((_, outIdx) => (
                                        <button
                                          key={outIdx}
                                          type="button"
                                          onClick={() => setSelectedOutputTabs((prev) => ({ ...prev, [index]: outIdx }))}
                                          className={cn(
                                            'px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer',
                                            activeTab === outIdx
                                              ? 'bg-amber-500 text-stone-950 shadow-xs'
                                              : theme === 'dark'
                                                ? 'text-stone-400 hover:text-white hover:bg-white/10'
                                                : 'text-stone-600 hover:text-black hover:bg-black/5'
                                          )}
                                          title={`View take #${outIdx + 1} full-size`}
                                        >
                                          {message.mediaKind === 'Video' ? `TAKE #${outIdx + 1}` : `#${outIdx + 1}`}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                {/* Case A: Grid View for Multiple Outputs */}
                                {hasMultiple && activeTab === -1 ? (
                                  <div
                                    className={cn(
                                      'grid gap-3.5',
                                      outputsList.length === 2
                                        ? 'grid-cols-1 md:grid-cols-2'
                                        : outputsList.length === 3
                                          ? 'grid-cols-1 md:grid-cols-3'
                                          : 'grid-cols-1 md:grid-cols-2'
                                    )}
                                  >
                                    {outputsList.map((url, outIdx) => {
                                      const isOutVideo = isVideoMedia(message.mediaKind, url)
                                      return (
                                        <div
                                          key={outIdx}
                                          className={cn(
                                            'group/out relative border rounded-xl overflow-hidden transition-all bg-black flex flex-col justify-between shadow-sm',
                                            theme === 'dark' ? 'border-white/15 hover:border-amber-500/60' : 'border-black/15 hover:border-amber-500/60'
                                          )}
                                        >
                                          {/* Output Number Badge */}
                                          <div className="absolute top-2 left-2 z-20 flex items-center gap-1 bg-black/85 border border-white/20 px-2 py-0.5 rounded-md text-[10px] font-mono font-bold text-white shadow-md pointer-events-none">
                                            <span className="text-amber-500">#{outIdx + 1}</span>
                                            <span className="opacity-60">/ {outputsList.length}</span>
                                            {isOutVideo && <span className="text-[9px] text-amber-400/90 uppercase ml-0.5 font-sans font-bold">Take</span>}
                                          </div>

                                          {/* Fullscreen Expand Button */}
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation()
                                              setModalMedia({
                                                url,
                                                kind: isOutVideo ? 'Video' : 'Image',
                                                title: `${message.content.slice(0, 48)} (Take #${outIdx + 1})`,
                                                aspectRatio: message.aspectRatio,
                                              })
                                            }}
                                            className="absolute top-2 right-2 z-20 p-1.5 rounded-md bg-black/85 hover:bg-black text-white hover:text-amber-400 border border-white/20 transition-colors cursor-pointer shadow-md"
                                            title="Expand to Fullscreen Lightbox"
                                          >
                                            <Maximize2 className="size-3.5" />
                                          </button>

                                          {/* Media Canvas */}
                                          <div
                                            className={cn(
                                              'relative flex items-center justify-center bg-black/95 overflow-hidden',
                                              isOutVideo
                                                ? getVideoAspectRatioClass(message.aspectRatio)
                                                : 'aspect-video sm:aspect-square'
                                            )}
                                            onClick={() => {
                                              if (!isOutVideo) {
                                                setModalMedia({
                                                  url,
                                                  kind: 'Image',
                                                  title: `${message.content.slice(0, 48)} (Variation #${outIdx + 1})`,
                                                  aspectRatio: message.aspectRatio,
                                                })
                                              }
                                            }}
                                          >
                                            {isOutVideo ? (
                                              <video
                                                src={url}
                                                controls
                                                playsInline
                                                preload="metadata"
                                                onClick={(e) => e.stopPropagation()}
                                                className="w-full h-full object-contain z-10 bg-black"
                                              />
                                            ) : (
                                              <img
                                                src={url}
                                                alt={`Output variation ${outIdx + 1}`}
                                                className="w-full h-full object-contain transition-transform duration-300 group-hover/out:scale-102 cursor-pointer"
                                              />
                                            )}

                                            {/* Quick Expand hover hint for images */}
                                            {!isOutVideo && (
                                              <div className="absolute bottom-2 right-2 opacity-0 group-hover/out:opacity-100 transition-opacity bg-black/80 text-white font-mono text-[9px] px-2 py-0.5 rounded border border-white/20 pointer-events-none flex items-center gap-1">
                                                <Maximize2 className="size-2.5 text-amber-500" />
                                                <span>EXPAND</span>
                                              </div>
                                            )}
                                          </div>

                                          {/* Action Toolbar on Bottom of Card */}
                                          <div
                                            className={cn(
                                              'p-2.5 border-t flex items-center justify-between gap-1 text-[10px] font-mono',
                                              theme === 'dark' ? 'border-white/10 bg-[#16161A]' : 'border-black/10 bg-[#FBF9F5]'
                                            )}
                                          >
                                            <button
                                              type="button"
                                              onClick={() => setSelectedOutputTabs((prev) => ({ ...prev, [index]: outIdx }))}
                                              className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold transition-all flex items-center gap-1 cursor-pointer"
                                              title="Open theater view with full studio tools"
                                            >
                                              <Eye className="size-3" />
                                              <span>{isOutVideo ? 'THEATER VIEW' : 'SELECT'}</span>
                                            </button>

                                            <div className="flex items-center gap-1">
                                              {!isOutVideo ? (
                                                <>
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      setGeneratedTagTarget({
                                                        url,
                                                        label: `${message.retryPrompt?.slice(0, 100) || 'Output'} (#${outIdx + 1})`,
                                                      })
                                                    }
                                                    className="p-1 rounded hover:bg-amber-500/20 text-amber-500 transition-colors cursor-pointer"
                                                    title="Save this variation as @TAG"
                                                  >
                                                    <Tag className="size-3" />
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      handleUseAsReference(
                                                        url,
                                                        referenceNameFromPrompt(message.retryPrompt || message.content, outIdx)
                                                      )
                                                    }
                                                    className={cn(
                                                      'p-1 rounded transition-colors cursor-pointer',
                                                      theme === 'dark' ? 'hover:bg-white/10 text-stone-300' : 'hover:bg-black/5 text-stone-700'
                                                    )}
                                                    title="Use as reference image"
                                                  >
                                                    <Camera className="size-3" />
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() => handleUseAsStartFrame(url)}
                                                    className={cn(
                                                      'p-1 rounded transition-colors cursor-pointer',
                                                      theme === 'dark' ? 'hover:bg-white/10 text-stone-300' : 'hover:bg-black/5 text-stone-700'
                                                    )}
                                                    title="Animate to video (First Frame)"
                                                  >
                                                    <Play className="size-3" />
                                                  </button>
                                                </>
                                              ) : (
                                                <>
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      setGeneratedTagTarget({
                                                        url,
                                                        label: `${message.retryPrompt?.slice(0, 100) || 'Video'} (Take #${outIdx + 1})`,
                                                      })
                                                    }
                                                    className="p-1 rounded hover:bg-amber-500/20 text-amber-500 transition-colors cursor-pointer"
                                                    title="Save this video in reference library as @TAG"
                                                  >
                                                    <Tag className="size-3" />
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() => handleExtendVideo(message, url)}
                                                    className="px-1.5 py-0.5 rounded bg-black/70 hover:bg-amber-500 text-white hover:text-black border border-white/20 transition-colors flex items-center gap-1 font-bold cursor-pointer"
                                                    title="Extend this take (+10s)"
                                                  >
                                                    <Sparkles className="size-2.5 text-amber-500" />
                                                    <span>EXTEND</span>
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() => handleEditVideo(message, url)}
                                                    className="px-1.5 py-0.5 rounded bg-black/70 hover:bg-amber-500 text-white hover:text-black border border-white/20 transition-colors flex items-center gap-1 font-bold cursor-pointer"
                                                    title="Edit scene directive"
                                                  >
                                                    <Wand2 className="size-2.5 text-amber-500" />
                                                    <span>EDIT</span>
                                                  </button>
                                                </>
                                              )}

                                              <a
                                                href={url}
                                                download={`gemini-${Date.now()}-out${outIdx + 1}.${isOutVideo ? 'mp4' : 'png'}`}
                                                className={cn(
                                                  'p-1 rounded transition-colors cursor-pointer',
                                                  theme === 'dark' ? 'hover:bg-white/10 text-stone-300' : 'hover:bg-black/5 text-stone-700'
                                                )}
                                                title="Download this file"
                                              >
                                                <Download className="size-3" />
                                              </a>
                                            </div>
                                          </div>
                                        </div>
                                      )
                                    })}
                                  </div>
                                ) : (
                                  /* Case B: Single Selected Output (or Single Output) */
                                  <div className={cn('border rounded-xl overflow-hidden', theme === 'dark' ? 'border-white/20 bg-black' : 'border-black/15 bg-black')}>
                                    {hasMultiple && (
                                      <div
                                        className={cn(
                                          'px-3 py-1.5 border-b flex items-center justify-between text-[11px] font-mono font-bold',
                                          theme === 'dark' ? 'border-white/10 bg-[#16161A] text-stone-300' : 'border-black/10 bg-[#FBF9F5] text-stone-700'
                                        )}
                                      >
                                        <div className="flex items-center gap-1.5 text-amber-500">
                                          <Check className="size-3" />
                                          <span>{isSingleVideo ? `TAKE #${activeTab + 1} OF ${outputsList.length} (THEATER FOCUS)` : `VARIATION #${activeTab + 1} OF ${outputsList.length}`}</span>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => setSelectedOutputTabs((prev) => ({ ...prev, [index]: -1 }))}
                                          className="hover:text-amber-500 transition-colors flex items-center gap-1 cursor-pointer"
                                        >
                                          <LayoutGrid className="size-2.5" />
                                          <span>VIEW ALL TAKES IN GRID</span>
                                        </button>
                                      </div>
                                    )}

                                    {isSingleVideo ? (
                                      <div className="relative">
                                        <video
                                          src={displayedSingleUrl}
                                          controls
                                          playsInline
                                          preload="auto"
                                          className="w-full max-h-[58vh] object-contain bg-black"
                                        />
                                        <div className="absolute top-2 right-2 flex flex-wrap gap-1.5 font-mono text-[10px]">
                                          <button
                                            type="button"
                                            onClick={() => handleExtendVideo(message, displayedSingleUrl)}
                                            className="bg-black/85 hover:bg-[#D97706] text-white hover:text-black border border-white/25 px-2.5 py-1 rounded-md shadow-xs flex items-center gap-1 font-bold transition-colors cursor-pointer"
                                            title="Extend video by 10s continuing the scene"
                                          >
                                            <Sparkles className="size-3 text-[#D97706]" />
                                            <span>EXTEND (+10s)</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleEditVideo(message, displayedSingleUrl)}
                                            className="bg-black/85 hover:bg-[#D97706] text-white hover:text-black border border-white/25 px-2.5 py-1 rounded-md shadow-xs flex items-center gap-1 font-bold transition-colors cursor-pointer"
                                            title="Conversational video editing"
                                          >
                                            <Wand2 className="size-3 text-[#D97706]" />
                                            <span>EDIT SCENE</span>
                                          </button>
                                          <a
                                            href={displayedSingleUrl}
                                            download={`gemini-${Date.now()}.mp4`}
                                            className="bg-[#D97706] text-[#0A0A0A] hover:bg-[#F59E0B] px-2.5 py-1 rounded-md shadow-xs flex items-center gap-1 font-black transition-colors cursor-pointer"
                                          >
                                            <Download className="size-3" />
                                            <span>DOWNLOAD MP4</span>
                                          </a>
                                        </div>
                                      </div>
                                    ) : (
                                      <div className="relative group">
                                        <div
                                          className="cursor-pointer flex justify-center bg-black"
                                          onClick={() =>
                                            setModalMedia({
                                              url: displayedSingleUrl,
                                              kind: 'Image',
                                              title: message.content.slice(0, 48),
                                              aspectRatio: message.aspectRatio,
                                            })
                                          }
                                        >
                                          <img
                                            src={displayedSingleUrl}
                                            alt="Rendered result"
                                            className="w-full max-h-[58vh] object-contain"
                                          />
                                        </div>
                                        <div className="absolute top-2 right-2 flex flex-wrap gap-1 font-mono text-[10px] opacity-90 group-hover:opacity-100 transition-opacity">
                                          <button
                                            type="button"
                                            onClick={() => handleUseAsStartFrame(displayedSingleUrl)}
                                            className="bg-black/85 hover:bg-[#D97706] text-white hover:text-black border border-white/25 px-2 py-1 rounded-md flex items-center gap-1 font-bold shadow-xs transition-colors cursor-pointer"
                                            title="Use as opening video start frame (<FIRST_FRAME>)"
                                          >
                                            <Play className="size-3 text-[#D97706]" />
                                            <span>ANIMATE TO VIDEO</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleUseAsLastFrame(displayedSingleUrl)}
                                            className="bg-black/85 hover:bg-[#D97706] text-white hover:text-black border border-white/25 px-2 py-1 rounded-md flex items-center gap-1 font-bold shadow-xs transition-colors cursor-pointer"
                                            title="Use as ending transition frame (<LAST_FRAME>)"
                                          >
                                            <Sparkles className="size-3 text-[#D97706]" />
                                            <span>SET LAST FRAME</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleUseAsReference(
                                                displayedSingleUrl,
                                                referenceNameFromPrompt(message.retryPrompt || message.content, 0)
                                              )
                                            }
                                            className="bg-black/85 hover:bg-white/25 text-white border border-white/25 px-2 py-1 rounded-md flex items-center gap-1 font-bold shadow-xs transition-colors cursor-pointer"
                                            title="Add as reference image for style and character guidance"
                                          >
                                            <Tag className="size-3" />
                                            <span>ADD AS REF</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setGeneratedTagTarget({
                                                url: displayedSingleUrl,
                                                label: message.retryPrompt?.slice(0, 120),
                                              })
                                            }
                                            className="bg-[#D97706] text-stone-950 px-2 py-1 rounded-md flex items-center gap-1 font-bold shadow-xs transition-colors cursor-pointer hover:bg-[#F59E0B]"
                                            title="Save this generated image in the @TAG reference library"
                                          >
                                            <BookmarkPlus className="size-3" />
                                            <span>SAVE AS @TAG</span>
                                          </button>
                                        </div>
                                        <div className="absolute bottom-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity bg-black/80 text-white font-mono text-[10px] px-2.5 py-1 rounded-md flex items-center gap-1 border border-white/20 pointer-events-none">
                                          <Maximize2 className="size-3" />
                                          <span>EXPAND (LIGHTBOX)</span>
                                        </div>
                                      </div>
                                    )}

                                    {/* ALL PARALLEL TAKES / VARIATIONS FILMSTRIP (Always visible in single view) */}
                                    {hasMultiple && (
                                      <div
                                        className={cn(
                                          'p-3 border-t space-y-2',
                                          theme === 'dark' ? 'border-white/10 bg-[#121215]' : 'border-black/10 bg-[#FAF8F5]'
                                        )}
                                      >
                                        <div className="flex items-center justify-between text-[11px] font-mono">
                                          <div className="flex items-center gap-1.5 font-bold text-amber-500">
                                            <Layers className="size-3.5" />
                                            <span>ALL {outputsList.length} PARALLEL TAKES (CLICK TO SWITCH):</span>
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => setSelectedOutputTabs((prev) => ({ ...prev, [index]: -1 }))}
                                            className="text-amber-500 hover:text-amber-400 font-bold flex items-center gap-1 cursor-pointer transition-colors"
                                          >
                                            <LayoutGrid className="size-3" />
                                            <span>VIEW ALL IN 2x2 GRID</span>
                                          </button>
                                        </div>

                                        <div
                                          className={cn(
                                            'grid gap-2',
                                            outputsList.length === 2
                                              ? 'grid-cols-2'
                                              : outputsList.length === 3
                                                ? 'grid-cols-3'
                                                : 'grid-cols-2 sm:grid-cols-4'
                                          )}
                                        >
                                          {outputsList.map((takeUrl, takeIdx) => {
                                            const isSelected = activeTab === takeIdx
                                            const isTakeVid = isVideoMedia(message.mediaKind, takeUrl)
                                            return (
                                              <div
                                                key={takeIdx}
                                                onClick={() => setSelectedOutputTabs((prev) => ({ ...prev, [index]: takeIdx }))}
                                                className={cn(
                                                  'group/reel relative rounded-lg border overflow-hidden cursor-pointer transition-all flex flex-col justify-between',
                                                  isSelected
                                                    ? 'border-2 border-amber-500 bg-amber-500/10'
                                                    : theme === 'dark'
                                                      ? 'border-white/15 hover:border-amber-500/60 bg-black/50'
                                                      : 'border-black/15 hover:border-amber-500/60 bg-white'
                                                )}
                                              >
                                                <div className={cn('relative bg-black flex items-center justify-center overflow-hidden', isTakeVid ? getVideoAspectRatioClass(message.aspectRatio) : 'aspect-video')}>
                                                  {isTakeVid ? (
                                                    <video
                                                      src={takeUrl}
                                                      muted
                                                      playsInline
                                                      preload="metadata"
                                                      className="w-full h-full object-cover group-hover/reel:scale-105 transition-transform"
                                                    />
                                                  ) : (
                                                    <img
                                                      src={takeUrl}
                                                      alt={`Variation #${takeIdx + 1}`}
                                                      className="w-full h-full object-cover group-hover/reel:scale-105 transition-transform"
                                                    />
                                                  )}
                                                  {isSelected && (
                                                    <div className="absolute inset-0 bg-amber-500/20 pointer-events-none border border-amber-500 flex items-center justify-center">
                                                      <span className="bg-amber-500 text-stone-950 font-mono font-bold text-[9px] px-1.5 py-0.5 rounded shadow">
                                                        ACTIVE
                                                      </span>
                                                    </div>
                                                  )}
                                                </div>
                                                <div
                                                  className={cn(
                                                    'px-2 py-1 flex items-center justify-between text-[10px] font-mono',
                                                    isSelected
                                                      ? 'bg-amber-500 text-stone-950 font-bold'
                                                      : theme === 'dark'
                                                        ? 'bg-[#18181C] text-stone-300'
                                                        : 'bg-stone-100 text-stone-700'
                                                  )}
                                                >
                                                  <span>{isTakeVid ? `TAKE #0${takeIdx + 1}` : `VAR #${takeIdx + 1}`}</span>
                                                  {isSelected ? <Check className="size-2.5" /> : <Eye className="size-2.5 opacity-60" />}
                                                </div>
                                              </div>
                                            )
                                          })}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            )
                          })()}

                          {/* Observable Execution Steps (Interactions API Agentic Trace) */}
                          {message.steps && message.steps.length > 0 && (
                            <div
                              className={cn(
                                'rounded-xl border overflow-hidden transition-all shadow-xs mb-3',
                                theme === 'dark' ? 'bg-[#121214] border-white/10' : 'bg-stone-50 border-black/10'
                              )}
                            >
                              <div
                                onClick={() =>
                                  setExpandedSteps((prev) => ({
                                    ...prev,
                                    [index]: prev[index] !== undefined ? !prev[index] : false,
                                  }))
                                }
                                className={cn(
                                  'px-3.5 py-2.5 flex items-center justify-between cursor-pointer select-none transition-colors border-b',
                                  theme === 'dark'
                                    ? 'border-white/5 hover:bg-white/5'
                                    : 'border-black/5 hover:bg-black/5'
                                )}
                              >
                                <div className="flex items-center gap-2">
                                  {(expandedSteps[index] ?? true) ? (
                                    <ChevronDown className="size-4 text-amber-500" />
                                  ) : (
                                    <ChevronRight className="size-4 text-amber-500" />
                                  )}
                                  <BrainCircuit className="size-4 text-amber-500 animate-pulse" />
                                  <span className="font-mono text-xs font-bold tracking-tight">
                                    OBSERVABLE EXECUTION TRACE
                                  </span>
                                  <span className="px-1.5 py-0.2 rounded text-[10px] font-mono font-bold bg-amber-500/20 text-amber-500">
                                    {message.steps.length} {message.steps.length === 1 ? 'STEP' : 'STEPS'}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  {message.interactionId && (
                                    <span className="hidden sm:inline font-mono text-[10px] opacity-60">
                                      ID: {message.interactionId.slice(0, 16)}...
                                    </span>
                                  )}
                                  <span className="text-[10px] font-mono font-bold text-amber-500 hover:underline">
                                    {(expandedSteps[index] ?? true) ? 'COLLAPSE' : 'EXPAND'}
                                  </span>
                                </div>
                              </div>

                              {(expandedSteps[index] ?? true) && (
                                <div className="p-3 space-y-2.5">
                                  {message.steps.map((step, sIdx) => {
                                    const isThought = step.type === 'thought'
                                    const isSearch = step.type === 'google_search_call' || step.type === 'google_search_result'
                                    const isCode = step.type === 'code_execution_call' || step.type === 'code_execution_result'
                                    const isTool = step.type === 'function_call' || step.type === 'function_result'

                                    const stepColor = isThought
                                      ? 'border-violet-500/30 bg-violet-500/5 text-violet-300'
                                      : isSearch
                                        ? 'border-blue-500/30 bg-blue-500/5 text-blue-300'
                                        : isCode
                                          ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-300'
                                          : isTool
                                            ? 'border-amber-500/30 bg-amber-500/5 text-amber-300'
                                            : 'border-white/10 bg-white/5 text-stone-300'

                                    const stepBadgeColor = isThought
                                      ? 'bg-violet-500/20 text-violet-400 border-violet-500/30'
                                      : isSearch
                                        ? 'bg-blue-500/20 text-blue-400 border-blue-500/30'
                                        : isCode
                                          ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                          : isTool
                                            ? 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                                            : 'bg-stone-500/20 text-stone-400 border-stone-500/30'

                                    return (
                                      <div
                                        key={sIdx}
                                        className={cn('rounded-lg border p-2.5 transition-all text-xs font-mono', stepColor)}
                                      >
                                        <div className="flex items-center justify-between mb-1.5 flex-wrap gap-1">
                                          <div className="flex items-center gap-1.5">
                                            {isThought && <BrainCircuit className="size-3.5 text-violet-400 shrink-0" />}
                                            {isSearch && <Globe className="size-3.5 text-blue-400 shrink-0" />}
                                            {isCode && <Terminal className="size-3.5 text-emerald-400 shrink-0" />}
                                            {isTool && <Workflow className="size-3.5 text-amber-400 shrink-0" />}
                                            {!isThought && !isSearch && !isCode && !isTool && (
                                              <Activity className="size-3.5 text-stone-400 shrink-0" />
                                            )}
                                            <span className="font-bold tracking-tight text-[11px]">{step.title}</span>
                                          </div>
                                          <span
                                            className={cn(
                                              'px-1.5 py-0.2 rounded text-[9px] uppercase font-bold border',
                                              stepBadgeColor
                                            )}
                                          >
                                            {step.type.replace(/_/g, ' ')}
                                          </span>
                                        </div>

                                        {step.content && (
                                          <div
                                            className={cn(
                                              'p-2 rounded text-[11px] leading-relaxed whitespace-pre-wrap font-mono overflow-x-auto',
                                              theme === 'dark' ? 'bg-black/50 text-stone-200' : 'bg-white text-stone-800'
                                            )}
                                          >
                                            {step.content}
                                          </div>
                                        )}

                                        {step.data && (
                                          <details className="mt-1.5 text-[10px]">
                                            <summary className="cursor-pointer opacity-70 hover:opacity-100 font-semibold text-amber-500">
                                              View Raw Step Payload
                                            </summary>
                                            <pre
                                              className={cn(
                                                'mt-1 p-2 rounded text-[10px] overflow-x-auto',
                                                theme === 'dark' ? 'bg-black/60 text-stone-300' : 'bg-stone-100 text-stone-800'
                                              )}
                                            >
                                              {JSON.stringify(step.data, null, 2)}
                                            </pre>
                                          </details>
                                        )}
                                      </div>
                                    )
                                  })}

                                  {/* Turn Footer with Session ID & AI Studio Logs Link */}
                                  <div
                                    className={cn(
                                      'pt-2 mt-2 border-t flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono',
                                      theme === 'dark' ? 'border-white/10 text-stone-400' : 'border-black/10 text-stone-600'
                                    )}
                                  >
                                    <div className="flex items-center gap-2">
                                      {message.interactionId && (
                                        <span className="flex items-center gap-1">
                                          <span>INTERACTION:</span>
                                          <code
                                            className={cn(
                                              'px-1.5 py-0.5 rounded font-bold select-all',
                                              theme === 'dark' ? 'bg-white/10 text-amber-400' : 'bg-black/5 text-amber-600'
                                            )}
                                          >
                                            {message.interactionId}
                                          </code>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              navigator.clipboard.writeText(message.interactionId!)
                                              setCopyNotice('Copied Interaction ID to clipboard')
                                              setTimeout(() => setCopyNotice(null), 2000)
                                            }}
                                            className="hover:text-amber-500 p-0.5 cursor-pointer"
                                            title="Copy Interaction ID"
                                          >
                                            <Copy className="size-3" />
                                          </button>
                                        </span>
                                      )}
                                      {message.previousInteractionId && (
                                        <span className="text-[9px] text-emerald-500 font-bold">
                                          (CHAINED FROM: {message.previousInteractionId.slice(0, 10)}...)
                                        </span>
                                      )}
                                    </div>
                                    <a
                                      href="https://aistudio.google.com/logs"
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="flex items-center gap-1 text-amber-500 hover:underline font-bold"
                                    >
                                      <span>VIEW IN AI STUDIO LOGS</span>
                                      <ExternalLink className="size-3" />
                                    </a>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Content text (Collapsible by default for image & video to keep visual layout clean) */}
                          {message.content && (() => {
                            const hasMedia = Boolean(message.mediaUrl || (message.mediaUrls && message.mediaUrls.length > 0))
                            const isExpanded = Boolean(expandedTextIndices[index])

                            if (!hasMedia) {
                              // Text-only answer without image or video: show directly
                              const isVideoPromptOutput =
                                message.content.includes('SHOT SPECIFICATION') ||
                                message.content.includes('video generation prompt') ||
                                message.content.includes('<FIRST_FRAME>') ||
                                (Boolean(message.isAgent || message.steps) &&
                                  /\b(timeline|choreography|take \(\d+ seconds\))\b/i.test(message.content))

                              return (
                                <div className="space-y-3">
                                  <div
                                    className={cn(
                                      'font-sans text-sm leading-relaxed whitespace-pre-wrap',
                                      theme === 'dark' ? 'text-[#F4F0E9]' : 'text-[#0A0A0A]'
                                    )}
                                  >
                                    {message.content}
                                  </div>

                                  {isVideoPromptOutput && (
                                    <div
                                      className={cn(
                                        'p-3.5 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs transition-all',
                                        theme === 'dark'
                                          ? 'border-amber-500/40 bg-amber-500/10'
                                          : 'border-amber-500/40 bg-amber-50'
                                      )}
                                    >
                                      <div className="flex items-start sm:items-center gap-3">
                                        <div className="size-9 rounded-lg bg-amber-500 text-stone-950 flex items-center justify-center shrink-0 font-bold shadow-xs">
                                          <Video className="size-5" />
                                        </div>
                                        <div>
                                          <div className="text-xs font-bold text-amber-500 flex items-center gap-1.5">
                                            <span>Render This Video in Gemini Omni</span>
                                            <span className="text-[9px] px-1.5 py-0.2 rounded font-mono bg-amber-500/20 text-amber-400 font-bold border border-amber-500/30">
                                              OMNI-1.2
                                            </span>
                                          </div>
                                          <div
                                            className={cn(
                                              'text-[11px] mt-0.5',
                                              theme === 'dark' ? 'text-stone-300' : 'text-stone-600'
                                            )}
                                          >
                                            Agent Mode designed the cinematic shot choreography above. Click to switch to Video Studio and synthesize the actual 10s MP4 video!
                                          </div>
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          handleModeChange('video')
                                          const match = message.content.match(/```(?:markdown)?\s*([\s\S]*?)```/)
                                          const promptToUse = match ? match[1].trim() : message.content.trim()
                                          setPrompt(promptToUse)
                                          setCopyNotice('Switched to Video Mode! Gemini Omni Flash 1.1 ready to render video.')
                                          setTimeout(() => textareaRef.current?.focus(), 100)
                                        }}
                                        className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs flex items-center gap-1.5 shrink-0 shadow-xs transition-all cursor-pointer active:scale-95"
                                      >
                                        <Sparkles className="size-4" />
                                        <span>Render in Video Studio</span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )
                            }

                            // Image / Video: collapsible by default
                            return (
                              <div className="space-y-2">
                                <button
                                  type="button"
                                  onClick={() => setExpandedTextIndices((prev) => ({ ...prev, [index]: !prev[index] }))}
                                  className={cn(
                                    'group/toggle flex items-center justify-between w-full py-1.5 px-3 rounded-lg border text-xs font-mono transition-all cursor-pointer shadow-2xs',
                                    theme === 'dark'
                                      ? 'border-white/10 bg-white/5 hover:bg-white/10 text-stone-300'
                                      : 'border-black/10 bg-black/5 hover:bg-black/10 text-stone-700'
                                  )}
                                  title={isExpanded ? 'Collapse model output text' : 'Expand to see full model output text'}
                                >
                                  <div className="flex items-center gap-2">
                                    {isExpanded ? (
                                      <ChevronDown className="size-3.5 text-amber-500" />
                                    ) : (
                                      <ChevronRight className="size-3.5 text-amber-500 transition-transform group-hover/toggle:translate-x-0.5" />
                                    )}
                                    <span className="font-semibold text-[11px]">Model Output Text / Spec</span>
                                    <span className="text-[10px] opacity-60">
                                      ({message.content.length} chars)
                                    </span>
                                  </div>
                                  <span className="text-[10px] font-bold text-amber-500 group-hover/toggle:underline">
                                    {isExpanded ? 'HIDE TEXT' : 'SHOW TEXT'}
                                  </span>
                                </button>

                                {isExpanded && (
                                  <div
                                    className={cn(
                                      'p-3 rounded-xl border text-sm leading-relaxed whitespace-pre-wrap animate-in fade-in duration-150',
                                      theme === 'dark'
                                        ? 'bg-black/40 border-white/10 text-[#F4F0E9]'
                                        : 'bg-stone-50 border-black/10 text-[#0A0A0A]'
                                    )}
                                  >
                                    {message.content}
                                  </div>
                                )}
                              </div>
                            )
                          })()}

                          <ReferenceTagList
                            theme={theme}
                            label="REFERENCES APPLIED:"
                            tags={message.appliedReferenceTags}
                            referencesByTag={referencesByTag}
                            onPreviewImage={(url, tag) => {
                              setModalMedia({
                                url,
                                kind: 'Image',
                                title: `@${tag} Applied Reference Image`,
                              })
                            }}
                          />
                          <ReferenceTagList
                            theme={theme}
                            label="NOT IN CONVEX:"
                            tags={message.missingReferenceTags}
                            tone="warning"
                            referencesByTag={referencesByTag}
                            onPreviewImage={(url, tag) => {
                              setModalMedia({
                                url,
                                kind: 'Image',
                                title: `@${tag} Reference Image`,
                              })
                            }}
                          />
                          <ReferenceTagList
                            theme={theme}
                            label="SKIPPED (LIMIT):"
                            tags={message.skippedReferenceTags}
                            tone="warning"
                            referencesByTag={referencesByTag}
                            onPreviewImage={(url, tag) => {
                              setModalMedia({
                                url,
                                kind: 'Image',
                                title: `@${tag} Reference Image`,
                              })
                            }}
                          />

                          {/* Compact Interaction bar when no steps array (e.g. video / chat turn) */}
                          {(!message.steps || message.steps.length === 0) && message.interactionId && (
                            <div
                              className={cn(
                                'mt-2.5 pt-2 border-t flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono',
                                theme === 'dark' ? 'border-white/10 text-stone-400' : 'border-black/10 text-stone-600'
                              )}
                            >
                              <div className="flex items-center gap-2">
                                <span className="flex items-center gap-1">
                                  <span>INTERACTION:</span>
                                  <code
                                    className={cn(
                                      'px-1.5 py-0.5 rounded font-bold select-all',
                                      theme === 'dark' ? 'bg-white/10 text-amber-400' : 'bg-black/5 text-amber-600'
                                    )}
                                  >
                                    {message.interactionId}
                                  </code>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard.writeText(message.interactionId!)
                                      setCopyNotice('Copied Interaction ID to clipboard')
                                      setTimeout(() => setCopyNotice(null), 2000)
                                    }}
                                    className="hover:text-amber-500 p-0.5 cursor-pointer"
                                    title="Copy Interaction ID"
                                  >
                                    <Copy className="size-3" />
                                  </button>
                                </span>
                                {message.serverStateCached && (
                                  <span className="text-[9px] text-emerald-500 font-bold flex items-center gap-1">
                                    <Check className="size-2.5" />
                                    SERVER CACHED
                                  </span>
                                )}
                              </div>
                              <a
                                href="https://aistudio.google.com/logs"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-1 text-amber-500 hover:underline font-bold"
                              >
                                <span>AI STUDIO LOGS</span>
                                <ExternalLink className="size-3" />
                              </a>
                            </div>
                          )}

                          {/* Optional minimal footer */}
                          <div className={cn('mt-3 pt-2 border-t flex items-center justify-between font-mono text-[10px] opacity-60', theme === 'dark' ? 'border-white/10 text-[#A8A29E]' : 'border-black/10 text-[#57534E]')}>
                            <span>{message.model || model.name}</span>
                            <span>{new Date(message.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}

                  {/* SKELETON LOADER / PARALLEL TAKES BOARD */}
                  {isLoading && (
                    parallelTakesProgress && parallelTakesProgress.length > 1 ? (
                      <div
                        className={cn(
                          'w-full border p-4 sm:p-5 rounded-2xl shadow-lg animate-in fade-in duration-200 overflow-hidden space-y-4',
                          theme === 'dark' ? 'border-amber-500/20 bg-[#121215]' : 'border-amber-500/30 bg-amber-50/20'
                        )}
                      >
                        {/* Header: Parallel Omni Dispatch Status */}
                        <div className={cn('flex flex-wrap items-center justify-between pb-3 border-b gap-2', theme === 'dark' ? 'border-white/10' : 'border-black/10')}>
                          <div className="flex items-center gap-2.5">
                            <div className="size-4 rounded-full border-2 border-amber-500 border-t-transparent animate-spin shrink-0" />
                            <div className="flex items-center gap-2">
                              <span className={cn('text-xs font-bold uppercase tracking-wider', theme === 'dark' ? 'text-amber-400' : 'text-amber-700')}>
                                ⚡ Parallel Omni Flash Synthesis
                              </span>
                              <span className={cn('text-[11px] font-mono px-2 py-0.5 rounded-full border border-amber-500/30 bg-amber-500/10 text-amber-500 font-bold')}>
                                {parallelTakesProgress.filter((t) => t.status === 'completed').length} of {parallelTakesProgress.length} Takes Ready
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={cn('text-[10px] font-mono px-2 py-0.5 rounded-md border', theme === 'dark' ? 'border-white/10 bg-white/5 text-stone-300' : 'border-black/10 bg-black/5 text-stone-700')}>
                              {aspectRatio} · {videoResolution}
                            </span>
                            <span className="text-[10px] font-mono text-stone-500 hidden sm:inline">
                              Concurrent API Calls
                            </span>
                          </div>
                        </div>

                        {/* Parallel Takes Grid */}
                        <div
                          className={cn(
                            'grid gap-3.5',
                            parallelTakesProgress.length === 2
                              ? 'grid-cols-1 sm:grid-cols-2'
                              : parallelTakesProgress.length === 3
                                ? 'grid-cols-1 sm:grid-cols-3'
                                : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
                          )}
                        >
                          {parallelTakesProgress.map((take) => (
                            <div
                              key={`take-progress-${take.index}`}
                              className={cn(
                                'border rounded-xl p-3 flex flex-col justify-between transition-all overflow-hidden relative',
                                take.status === 'completed'
                                  ? 'border-emerald-500/40 bg-emerald-500/5 ring-1 ring-emerald-500/20'
                                  : take.status === 'error'
                                    ? 'border-red-500/40 bg-red-500/5'
                                    : theme === 'dark'
                                      ? 'border-amber-500/30 bg-[#16161A]'
                                      : 'border-amber-500/30 bg-white'
                              )}
                            >
                              {/* Take Top Bar */}
                              <div className="flex items-center justify-between pb-2 mb-2 border-b border-black/5 dark:border-white/5 text-[10px] font-mono">
                                <span className="font-bold text-amber-500">TAKE #0{take.index}</span>
                                <span
                                  className={cn(
                                    'px-1.5 py-0.5 rounded text-[9px] font-bold uppercase flex items-center gap-1',
                                    take.status === 'completed'
                                      ? 'bg-emerald-500/20 text-emerald-400'
                                      : take.status === 'error'
                                        ? 'bg-red-500/20 text-red-400'
                                        : 'bg-amber-500/20 text-amber-400'
                                  )}
                                >
                                  {take.status === 'completed' ? (
                                    <>
                                      <Check className="size-2.5" /> READY
                                    </>
                                  ) : take.status === 'error' ? (
                                    'FAILED'
                                  ) : (
                                    <>
                                      <div className="size-1.5 rounded-full bg-amber-400" /> CALLING API
                                    </>
                                  )}
                                </span>
                              </div>

                              {/* Take Canvas Preview */}
                              <div className={cn('relative rounded-lg overflow-hidden bg-black flex items-center justify-center', getVideoAspectRatioClass(aspectRatio))}>
                                {take.status === 'completed' && take.url ? (
                                  <video
                                    src={take.url}
                                    controls
                                    autoPlay
                                    playsInline
                                    muted
                                    loop
                                    className="w-full h-full object-contain"
                                  />
                                ) : take.status === 'error' ? (
                                  <div className="p-3 text-center space-y-1">
                                    <AlertTriangle className="size-5 text-red-400 mx-auto" />
                                    <p className="text-[10px] text-red-300 font-mono line-clamp-2">{take.error || 'Take failed'}</p>
                                  </div>
                                ) : (
                                  <div className="flex flex-col items-center justify-center p-4 text-center gap-2">
                                    <div className="size-8 rounded-full border-2 border-amber-500 border-t-transparent animate-spin" />
                                    <span className="text-[10px] font-mono text-stone-400">Rendering take...</span>
                                  </div>
                                )}
                              </div>

                              {/* Phase Text */}
                              <p className="mt-2 text-[10px] font-mono truncate text-stone-400">
                                {take.stepText || 'Executing Omni request...'}
                              </p>
                            </div>
                          ))}
                        </div>

                        <div className="text-[9px] font-mono opacity-50 text-center">
                          All video takes run as independent concurrent calls to Gemini Omni Flash Interactions API
                        </div>
                      </div>
                    ) : (
                      <div
                        className={cn(
                          'w-full border p-4 sm:p-5 rounded-2xl shadow-sm animate-in fade-in duration-200 overflow-hidden',
                          theme === 'dark'
                            ? 'border-white/10 bg-[#141416]'
                            : 'border-black/10 bg-white'
                        )}
                      >
                        <div className={cn('flex items-center justify-between pb-3 mb-3 border-b', theme === 'dark' ? 'border-white/10' : 'border-black/10')}>
                          <div className="flex items-center gap-2.5">
                            <div className="size-4 rounded-full border-2 border-amber-500 border-t-transparent animate-spin shrink-0" />
                            <div className="flex items-center gap-2">
                              <span className={cn('text-xs font-semibold', theme === 'dark' ? 'text-white' : 'text-stone-900')}>
                                {mode === 'video' ? 'Generating motion sequence...' : 'Generating image...'}
                              </span>
                              <span className={cn('text-[11px] font-mono opacity-60', theme === 'dark' ? 'text-stone-400' : 'text-stone-500')}>
                                · {model.name}
                              </span>
                            </div>
                          </div>
                          <span className={cn('text-[10px] font-mono px-2 py-0.5 rounded-md border', theme === 'dark' ? 'border-white/10 bg-white/5 text-stone-400' : 'border-black/10 bg-black/5 text-stone-600')}>
                            {aspectRatio} · {mode === 'video' ? videoResolution : imageSize}
                          </span>
                        </div>

                        <div
                          className={cn(
                            'w-full relative flex flex-col items-center justify-center p-8 rounded-xl overflow-hidden border',
                            theme === 'dark' ? 'bg-[#18181D] border-white/5' : 'bg-[#FAF8F5] border-black/5',
                            aspectRatio === '1:1'
                              ? 'aspect-square max-h-56'
                              : aspectRatio === '9:16'
                                ? 'aspect-[9/16] max-h-64'
                                : 'aspect-video max-h-56'
                          )}
                        >
                          <div className="relative z-10 flex flex-col items-center text-center gap-2.5">
                            <div className="size-11 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500 shadow-inner">
                              {mode === 'video' ? <Film className="size-5" /> : <Sparkles className="size-5" />}
                            </div>
                            <div className="space-y-0.5">
                              <p className={cn('text-xs font-medium', theme === 'dark' ? 'text-stone-200' : 'text-stone-800')}>
                                {creationSteps[mode][loadingStep]?.replace(/^\[\d+\/\d+\]\s*/, '') || 'Processing prompt...'}
                              </p>
                              <p className={cn('text-[10px] font-mono opacity-50', theme === 'dark' ? 'text-stone-400' : 'text-stone-500')}>
                                Step {loadingStep + 1} of 4
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  )}

                  <div ref={messagesEndRef} />
                </div>
              </div>

              {/* 4. FIXED FLOATING COMPOSER */}
              <div className="absolute bottom-3 sm:bottom-4 inset-x-0 z-20 px-3 sm:px-6 md:px-8 pointer-events-none">
                <div className="mx-auto w-full max-w-4xl pointer-events-auto">
                  {/* UNIFIED CHATGPT-STYLE FLOATING INPUT BOX */}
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
                      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                        void chooseFiles(e.dataTransfer.files)
                      }
                    }}
                    className={cn(
                      'relative rounded-[26px] p-2.5 sm:p-3 border transition-all duration-150',
                      isDragging
                        ? 'border-blue-500 bg-blue-500/10'
                        : theme === 'dark'
                          ? 'border-white/10 bg-[#212124] text-white'
                          : 'border-black/10 bg-[#F4F4F6] text-stone-900'
                    )}
                  >
                    {/* Drag and Drop Active Overlay */}
                    {isDragging && (
                      <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/85 backdrop-blur-xs text-blue-400 font-mono text-xs font-bold gap-1 rounded-[26px] border-2 border-dashed border-blue-500">
                        <ImagePlus className="size-6 animate-bounce" />
                        <span>Drop files to attach</span>
                      </div>
                    )}

                    {/* 0a. Edit/extend source slot: exactly one input clip (Video1), documented ≤15s (Omni 1.2) / ≤10s (Omni 1.1) */}
                    {mode === 'video' && (videoTask === 'edit' || videoTask === 'extend') && (
                      <div className="px-1 pb-2">
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-amber-500 flex items-center gap-1">
                            <Film className="size-2.5" />
                            {videoTask === 'edit' ? 'Edit source' : 'Extend source'}
                          </span>
                          <span className={cn('text-[9px] font-mono', theme === 'dark' ? 'text-stone-400' : 'text-stone-600')}>
                            {sourceVideoLimitLabel(activeMaxSourceVideoSeconds)}
                          </span>
                        </div>
                        <div className="flex items-stretch gap-2">
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => sourceVideoInputRef.current?.click()}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault()
                                sourceVideoInputRef.current?.click()
                              }
                            }}
                            onPaste={handleSourceVideoPaste}
                            onDragOver={(e) => {
                              e.preventDefault()
                              e.stopPropagation()
                              setSourceVideoDragActive(true)
                            }}
                            onDragLeave={() => setSourceVideoDragActive(false)}
                            onDrop={(e) => {
                              e.preventDefault()
                              e.stopPropagation()
                              setSourceVideoDragActive(false)
                              applySourceVideoFiles(e.dataTransfer.files)
                            }}
                            title={`Source video (Video1) — drop, paste (Ctrl+V) or click. Max ${activeMaxSourceVideoSeconds}s.`}
                            className={cn(
                              'group relative h-20 min-w-0 flex-1 rounded-lg overflow-hidden border-2 border-dashed cursor-pointer transition-colors outline-none',
                              sourceVideoAttachment
                                ? sourceVideoTooLong
                                  ? 'border-red-500 hover:border-red-400'
                                  : 'border-amber-500/70 hover:border-amber-400'
                                : sourceVideoDragActive
                                  ? 'border-amber-400 bg-amber-500/10'
                                  : theme === 'dark'
                                    ? 'border-white/20 bg-black/20 hover:border-white/40'
                                    : 'border-black/20 bg-black/5 hover:border-black/40'
                            )}
                          >
                            {sourceVideoAttachment ? (
                              <>
                                <video
                                  src={sourceVideoUrl}
                                  muted
                                  playsInline
                                  preload="metadata"
                                  className="size-full object-cover"
                                />
                                <span className="absolute top-1 left-1 px-1 py-0.5 rounded bg-black/75 text-[8px] font-mono font-bold text-amber-300 pointer-events-none">
                                  SOURCE · Video1
                                </span>
                                <span
                                  className={cn(
                                    'absolute bottom-1 left-1 px-1 py-0.5 rounded bg-black/75 text-[8px] font-mono pointer-events-none',
                                    sourceVideoTooLong ? 'text-red-300' : 'text-white/85'
                                  )}
                                >
                                  {sourceVideoSeconds !== null
                                    ? `${sourceVideoSeconds.toFixed(1)}s / ${activeMaxSourceVideoSeconds}s`
                                    : 'checking length…'}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    clearSourceVideo()
                                  }}
                                  className="absolute top-1 right-1 size-4 rounded-full bg-black/75 hover:bg-black text-white/80 hover:text-white flex items-center justify-center"
                                  title="Remove source video"
                                >
                                  <X className="size-2.5" />
                                </button>
                              </>
                            ) : (
                              <div className="size-full flex flex-col items-center justify-center gap-0.5 text-center px-2">
                                <Film className="size-3.5 text-amber-500" />
                                <span className="text-[9px] font-mono font-bold">SOURCE VIDEO</span>
                                <span className={cn('text-[8px]', theme === 'dark' ? 'text-stone-400' : 'text-stone-600')}>
                                  drop · paste · click
                                </span>
                                <span className={cn('text-[8px] font-mono', theme === 'dark' ? 'text-amber-400/80' : 'text-amber-600')}>
                                  ≤{activeMaxSourceVideoSeconds}s · ≤{Math.round(MAX_SOURCE_VIDEO_BYTES / (1024 * 1024))}MB
                                </span>
                              </div>
                            )}
                          </div>
                          <input
                            ref={sourceVideoInputRef}
                            type="file"
                            accept="video/*"
                            className="hidden"
                            onChange={(e) => {
                              applySourceVideoFiles(e.target.files)
                              e.target.value = ''
                            }}
                          />
                        </div>
                        <p
                          className={cn(
                            'mt-1 text-[9px] font-mono',
                            sourceVideoTooLong
                              ? 'text-red-500'
                              : theme === 'dark'
                                ? 'text-stone-400'
                                : 'text-stone-600'
                          )}
                        >
                          {sourceVideoTooLong
                            ? `This clip is ${sourceVideoSeconds?.toFixed(1)}s — the documented limit is ${activeMaxSourceVideoSeconds}s. Trim the clip before ${videoTask === 'edit' ? 'editing' : 'extending'}.`
                            : sourceVideoAttachment
                              ? `${sourceVideoAttachment.name} · sent as Video1. The model ${videoTask === 'edit' ? 'edits only this clip' : 'extends only this clip'} — describe the change below.`
                              : `${videoTask === 'edit' ? 'Edit' : 'Extend'} needs one source clip (≤${activeMaxSourceVideoSeconds}s). Drop/paste a file or click the box.`}
                        </p>
                      </div>
                    )}

                    {/* 0. Interpolation frames: fixed first/last slots (Image1 / Image2) */}
                    {mode === 'video' && (videoTask === 'interpolate' || firstFrame || lastFrame) && (
                      <div className="px-1 pb-2">
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-amber-500 flex items-center gap-1">
                            <Film className="size-2.5" />
                            Interpolation frames
                          </span>
                          <span className={cn('text-[9px] font-mono', theme === 'dark' ? 'text-stone-400' : 'text-stone-600')}>
                            Image1 = first · Image2 = last
                          </span>
                        </div>
                        <div className="flex items-stretch gap-2">
                          {(['first', 'last'] as const).map((role) => {
                            const frame = role === 'first' ? firstFrame : lastFrame
                            const inputRef = role === 'first' ? firstFrameInputRef : lastFrameInputRef
                            const isDragging = frameDragRole === role
                            const frameUrl = frame ? frame.uploadUrl || frame.dataUrl : ''
                            return (
                              <div key={role} className="flex items-center gap-2 flex-1 min-w-0">
                                {role === 'last' && (
                                  <ArrowRight className="size-3 shrink-0 text-amber-500/70" />
                                )}
                                <div
                                  role="button"
                                  tabIndex={0}
                                  onClick={() => inputRef.current?.click()}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault()
                                      inputRef.current?.click()
                                    }
                                  }}
                                  onPaste={(e) => handleFramePaste(role, e)}
                                  onDragOver={(e) => {
                                    e.preventDefault()
                                    e.stopPropagation()
                                    setFrameDragRole(role)
                                  }}
                                  onDragLeave={() => setFrameDragRole((prev) => (prev === role ? null : prev))}
                                  onDrop={(e) => {
                                    e.preventDefault()
                                    e.stopPropagation()
                                    setFrameDragRole(null)
                                    applyFrameFiles(role, e.dataTransfer.files)
                                  }}
                                  title={
                                    role === 'first'
                                      ? 'First frame (Image1) — drop, paste (Ctrl+V) or click'
                                      : 'Last frame (Image2) — drop, paste (Ctrl+V) or click'
                                  }
                                  className={cn(
                                    'group relative h-16 min-w-0 flex-1 rounded-lg overflow-hidden border-2 border-dashed cursor-pointer transition-colors outline-none',
                                    frame
                                      ? 'border-amber-500/70 hover:border-amber-400'
                                      : isDragging
                                        ? 'border-amber-400 bg-amber-500/10'
                                        : theme === 'dark'
                                          ? 'border-white/20 bg-black/20 hover:border-white/40'
                                          : 'border-black/20 bg-black/5 hover:border-black/40'
                                  )}
                                >
                                  {frame ? (
                                    <>
                                      <img src={frameUrl} alt={`${role} frame`} className="size-full object-cover" />
                                      <span className="absolute top-1 left-1 px-1 py-0.5 rounded bg-black/75 text-[8px] font-mono font-bold text-amber-300 pointer-events-none">
                                        {role === 'first' ? 'FIRST · Image1' : 'LAST · Image2'}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          clearFrame(role)
                                        }}
                                        className="absolute top-1 right-1 size-4 rounded-full bg-black/75 hover:bg-black text-white/80 hover:text-white flex items-center justify-center"
                                        title={`Remove ${role} frame`}
                                      >
                                        <X className="size-2.5" />
                                      </button>
                                    </>
                                  ) : (
                                    <div className="size-full flex flex-col items-center justify-center gap-0.5 text-center px-2">
                                      <ImagePlus className="size-3.5 text-amber-500" />
                                      <span className="text-[9px] font-mono font-bold">
                                        {role === 'first' ? 'FIRST FRAME' : 'LAST FRAME'}
                                      </span>
                                      <span className={cn('text-[8px]', theme === 'dark' ? 'text-stone-400' : 'text-stone-600')}>
                                        drop · paste · click
                                      </span>
                                    </div>
                                  )}
                                </div>
                                <input
                                  ref={inputRef}
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => {
                                    applyFrameFiles(role, e.target.files)
                                    e.target.value = ''
                                  }}
                                />
                              </div>
                            )
                          })}
                        </div>
                        {(!firstFrame || !lastFrame) && (
                          <p className={cn('mt-1 text-[9px] font-mono', theme === 'dark' ? 'text-amber-400/80' : 'text-amber-600')}>
                            {firstFrame
                              ? 'Add the LAST FRAME to interpolate. Without it the first frame loops as both.'
                              : lastFrame
                                ? 'Add the FIRST FRAME — interpolation needs a starting image.'
                                : 'Add a first frame and a last frame to interpolate.'}
                          </p>
                        )}
                      </div>
                    )}

                    {/* 1. Inside Top: Attached Media Cards (Uploads / Clips & Tagged AI References) */}
                    {(attachments.length > 0 || activeTagRefs.length > 0) && (
                      <div className="flex items-center gap-2 overflow-x-auto pb-2 pt-0.5 px-1 no-scrollbar">
                        {/* Direct Uploaded Attachments */}
                        {attachments.map((att, attIdx) => {
                          const isAttVideo =
                            att.kind === 'Video' || isVideoMedia(att.kind, att.uploadUrl || att.dataUrl)
                          const mediaUrl = att.uploadUrl || att.dataUrl
                          if (!mediaUrl) return null
                          // The dedicated edit/extend source slot already visualises Video1 —
                          // don't render the same clip twice in the strip.
                          if (isAttVideo && (videoTask === 'edit' || videoTask === 'extend')) return null

                          return (
                            <div
                              key={`att-${attIdx}`}
                              onClick={() => {
                                setModalMedia({
                                  url: mediaUrl,
                                  kind: isAttVideo ? 'Video' : 'Image',
                                  title: att.name || (isAttVideo ? 'Attached Video' : 'Attached Image'),
                                })
                              }}
                              className={cn(
                                'group relative size-16 sm:size-18 rounded-xl overflow-hidden shrink-0 cursor-pointer shadow-xs transition-all border',
                                theme === 'dark'
                                  ? 'bg-black/80 border-white/15 hover:border-white/40'
                                  : 'bg-black/90 border-black/10 hover:border-black/40'
                              )}
                              title="Click to view full mode"
                            >
                              {/* Media Preview */}
                              {isAttVideo ? (
                                <>
                                  <video
                                    src={mediaUrl}
                                    preload="metadata"
                                    muted
                                    playsInline
                                    className="size-full object-cover opacity-85"
                                  />
                                  <div className="absolute inset-0 flex items-center justify-center bg-black/30 group-hover:bg-black/10 transition-colors pointer-events-none">
                                    {uploadingAttachmentNames.has(att.name) ? (
                                      <div className="size-5 rounded-full border-2 border-amber-400 border-t-transparent animate-spin" />
                                    ) : (
                                      <div className="size-6 rounded-full bg-black/60 border border-white/25 flex items-center justify-center text-white/90 shadow-sm group-hover:scale-110 transition-transform">
                                        <Play className="size-3 fill-current ml-0.5" />
                                      </div>
                                    )}
                                  </div>
                                </>
                              ) : (
                                <img
                                  src={mediaUrl}
                                  alt={att.name}
                                  className="size-full object-cover group-hover:scale-105 transition-transform"
                                />
                              )}

                              {/* Hover expand hint */}
                              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                <Maximize2 className="size-3.5 text-white" />
                              </div>

                              {/* Bottom info pill: purple clapperboard/image icon + filename */}
                              <div className="absolute inset-x-1 bottom-1 px-1 py-0.5 rounded-md bg-black/80 backdrop-blur-xs flex items-center gap-1 text-[9px] text-white font-medium truncate pointer-events-none">
                                {isAttVideo ? (
                                  <Film className="size-2 text-purple-400 shrink-0" />
                                ) : (
                                  <Sparkles className="size-2 text-amber-400 shrink-0" />
                                )}
                                <span className="truncate">{att.name || (isAttVideo ? 'video.mp4' : 'image.png')}</span>
                              </div>

                              {/* Extend/edit: the first clip is the single source video */}
                              {isAttVideo && (videoTask === 'extend' || videoTask === 'edit') && attIdx === 0 && (
                                <div className="absolute top-1 left-1 px-1 py-0.2 rounded bg-black/80 backdrop-blur-xs border border-purple-400/50 flex items-center gap-0.5 text-[8px] text-purple-200 font-mono font-bold pointer-events-none">
                                  <Film className="size-2 text-purple-300" />
                                  <span>SOURCE</span>
                                  <span className="text-purple-300/80">Video1</span>
                                </div>
                              )}

                              {/* Close button at top-right on hover */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setAttachments((prev) => {
                                    const next = prev.filter((_, i) => i !== attIdx)
                                    const nextImgs = next.filter((a) => a.kind !== 'Video' && !isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)).length
                                    const nextVids = next.filter((a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl)).length
                                    if (nextImgs === 0 && nextVids === 0 && promptTags.length === 0) {
                                      setVideoTask('text_to_video')
                                    } else {
                                      setVideoTask((prevTask) =>
                                        prevTask === 'edit' || prevTask === 'extend' || prevTask === 'interpolate'
                                          ? prevTask
                                          : 'reference_to_video'
                                      )
                                    }
                                    return next
                                  })
                                }}
                                className="absolute top-0.5 right-0.5 size-4 rounded-full bg-black/75 hover:bg-black text-white/80 hover:text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-xs"
                                title="Remove attachment"
                              >
                                <X className="size-2.5" />
                              </button>
                            </div>
                          )
                        })}

                        {/* Divider if both direct attachments and tagged references are present */}
                        {attachments.length > 0 && activeTagRefs.length > 0 && (
                          <div className="h-10 w-px bg-white/20 dark:bg-white/15 mx-0.5 shrink-0" />
                        )}

                        {/* Tagged AI Reference Images Input Cards */}
                        {activeTagRefs.map(({ tag, ref }) => {
                          const mediaUrl = ref?.url || (ref as any)?.dataUrl
                          return (
                            <div
                              key={`input-ref-${tag}`}
                              onClick={() => {
                                if (mediaUrl) {
                                  setModalMedia({
                                    url: mediaUrl,
                                    kind: 'Image',
                                    title: `@${tag} Reference Image`,
                                  })
                                }
                              }}
                              className={cn(
                                'group relative size-16 sm:size-18 rounded-xl overflow-hidden shrink-0 cursor-pointer shadow-xs transition-all border',
                                'border-amber-500/50 hover:border-amber-400 bg-black/85 ring-1 ring-amber-500/20'
                              )}
                              title={`Tagged AI Reference: @${tag} (click to expand)`}
                            >
                              {mediaUrl ? (
                                <img
                                  src={mediaUrl}
                                  alt={tag}
                                  className="size-full object-cover group-hover:scale-105 transition-transform"
                                />
                              ) : (
                                <div className="size-full flex flex-col items-center justify-center p-1 bg-stone-900/90 text-amber-400">
                                  <AtSign className="size-4 animate-pulse" />
                                  <span className="text-[8px] font-mono mt-0.5 truncate max-w-full font-bold">@{tag}</span>
                                </div>
                              )}

                              {/* Hover expand hint */}
                              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                <Maximize2 className="size-3.5 text-white" />
                              </div>

                              {/* Top-left gold REF badge */}
                              <div className="absolute top-1 left-1 px-1 py-0.2 rounded bg-black/80 backdrop-blur-xs border border-amber-400/50 flex items-center gap-0.5 text-[8px] text-amber-300 font-mono font-bold pointer-events-none">
                                <AtSign className="size-2 text-amber-400" />
                                <span>REF</span>
                              </div>

                              {/* Bottom info pill: yellow tag name */}
                              <div className="absolute inset-x-1 bottom-1 px-1 py-0.5 rounded-md bg-black/85 backdrop-blur-xs flex items-center gap-0.5 text-[9px] text-amber-300 font-mono font-bold truncate pointer-events-none">
                                <span className="truncate">@{tag}</span>
                              </div>

                              {/* Close button at top-right on hover: removes @tag from prompt */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  handleRemoveTag(tag)
                                }}
                                className="absolute top-0.5 right-0.5 size-4 rounded-full bg-black/80 hover:bg-red-600 text-white/90 hover:text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-xs cursor-pointer z-10"
                                title={`Remove @${tag} reference`}
                              >
                                <X className="size-2.5" />
                              </button>
                            </div>
                          )
                        })}
                      </div>
                    )}

                    {/* Extend/edit reference guidance: the clip is the source, images are new subjects */}
                    {(videoTask === 'extend' || videoTask === 'edit') && mode === 'video' && (
                      <p className={cn('px-1 pt-0.5 text-[9px] font-mono leading-relaxed', theme === 'dark' ? 'text-stone-400' : 'text-stone-500')}>
                        {videoTask === 'extend' ? 'EXTEND' : 'EDIT'}: the clip is the source (Video1). Attached images
                        {' '}<span className="text-amber-500 font-bold">(@TAG or dropped)</span>{' '}
                        are references for newly added characters/objects — they appear only in the new portion. One source clip only.
                      </p>
                    )}


                    {/* Floating @TAG Autocomplete Popup */}
                    {autocompleteQuery !== null && (
                      <TagAutocompletePopup
                        theme={theme}
                        query={autocompleteQuery}
                        references={availableReferenceList}
                        onSelectTag={handleSelectAutocompleteTag}
                        onClose={() => setAutocompleteQuery(null)}
                      />
                    )}



                    {/* 3. Textarea with Colored @TAG Highlights in Yellow & Image Hover */}
                    <div className="relative w-full">
                      {prompt && (
                        <div
                          ref={backdropRef}
                          aria-hidden="true"
                          className={cn(
                            'pointer-events-none absolute inset-0 select-none overflow-hidden whitespace-pre-wrap break-words p-2.5 font-sans text-sm leading-relaxed m-0 block z-10',
                            theme === 'dark' ? 'text-stone-100' : 'text-stone-900'
                          )}
                          style={{
                            wordBreak: 'break-word',
                            lineHeight: '1.625',
                            fontFamily: 'inherit',
                          }}
                        >
                          {renderHighlightedPrompt(
                            prompt,
                            theme === 'dark',
                            referencesByTag,
                            setHoveredTagPreview,
                            () => textareaRef.current?.focus()
                          )}
                        </div>
                      )}
                      <textarea
                        ref={textareaRef}
                        value={prompt}
                        onScroll={(e) => {
                          if (backdropRef.current) {
                            backdropRef.current.scrollTop = e.currentTarget.scrollTop
                            backdropRef.current.scrollLeft = e.currentTarget.scrollLeft
                          }
                          setHoveredTagPreview(null)
                        }}
                        onChange={(e) => {
                          const val = e.target.value
                          setPrompt(val)
                          if (backdropRef.current) {
                            backdropRef.current.scrollTop = e.target.scrollTop
                          }
                          const cursor = e.target.selectionStart ?? val.length
                          const textBeforeCursor = val.slice(0, cursor)
                          const match = textBeforeCursor.match(/@([A-Za-z0-9_-]*)$/)
                          if (match) {
                            setAutocompleteQuery(match[1])
                          } else {
                            setAutocompleteQuery(null)
                          }
                        }}
                        onKeyDown={handleKeyDown}
                        onPaste={(e) => {
                          const handled = processClipboard(e.clipboardData)
                          if (handled) {
                            e.preventDefault()
                            e.stopPropagation()
                            e.nativeEvent.stopImmediatePropagation()
                            return
                          }
                          void announcePastedScript(e.clipboardData.getData('text/plain'))
                        }}
                        placeholder={
                          mode === 'chat'
                            ? 'Ask Gemini 3.8 Flash anything, analyze @TAG references, or reason about scenes... (type @ for tags)'
                            : mode === 'image'
                              ? 'Ask Gemini or describe an image directive... (type @ for tags)'
                              : `Ask Gemini or describe a motion scene... (${videoResolution})`
                        }
                        className={cn(
                          'relative min-h-[48px] max-h-36 w-full resize-none border-0 bg-transparent p-2.5 font-sans text-sm leading-relaxed shadow-none outline-none focus:outline-none focus:ring-0 m-0 block z-0',
                          prompt ? 'text-transparent' : '',
                          theme === 'dark' ? 'placeholder:text-stone-400' : 'placeholder:text-stone-500'
                        )}
                        style={{
                          WebkitTextFillColor: prompt ? 'transparent' : undefined,
                          caretColor: '#EAB308',
                          wordBreak: 'break-word',
                          lineHeight: '1.625',
                        }}
                      />
                    </div>

                    {/* Interactive @TAG Badges Bar inside prompt box */}
                    {promptTags.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap px-2.5 py-1.5 border-t border-white/5 dark:border-white/5 border-black/5 bg-black/10 dark:bg-black/30">
                        <span className="text-[9px] font-mono font-bold text-yellow-500 dark:text-yellow-400 flex items-center gap-1 shrink-0">
                          <AtSign className="size-2.5 text-yellow-400" />
                          TAGGED REFS ({promptTags.length}):
                        </span>
                        {promptTags.map((tag) => {
                          const ref = getReferenceTag(referencesByTag, tag)
                          const mediaUrl = ref?.url || (ref as any)?.dataUrl
                          return (
                            <span
                              key={`prompt-tag-${tag}`}
                              onMouseEnter={(e) => {
                                if (mediaUrl) {
                                  setHoveredTagPreview({
                                    tag: `@${tag}`,
                                    url: mediaUrl,
                                    label: ref?.label,
                                    rect: e.currentTarget.getBoundingClientRect(),
                                  })
                                }
                              }}
                              onMouseLeave={() => setHoveredTagPreview(null)}
                              onClick={() => {
                                if (mediaUrl) {
                                  setModalMedia({
                                    url: mediaUrl,
                                    kind: 'Image',
                                    title: `@${tag} Reference Image`,
                                  })
                                }
                              }}
                              className={cn(
                                'inline-flex items-center gap-1.5 text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border transition-all cursor-pointer select-none',
                                mediaUrl
                                  ? 'border-yellow-500/40 bg-yellow-500/15 text-yellow-300 dark:text-yellow-400 hover:border-yellow-400 hover:bg-yellow-500/25 shadow-2xs'
                                  : 'border-white/10 bg-stone-800 text-stone-300'
                              )}
                              title={`Click to view full image of @${tag}`}
                            >
                              {mediaUrl ? (
                                <img
                                  src={mediaUrl}
                                  alt={tag}
                                  className="size-3.5 rounded object-cover border border-yellow-400/50 shrink-0"
                                />
                              ) : (
                                <span className="size-1.5 rounded-full bg-yellow-400 shrink-0" />
                              )}
                              <span>@{tag}</span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  handleRemoveTag(tag)
                                }}
                                className="text-stone-400 hover:text-white cursor-pointer ml-0.5"
                                title={`Remove @${tag}`}
                              >
                                <X className="size-2.5" />
                              </button>
                            </span>
                          )
                        })}
                      </div>
                    )}

                    {/* 4. Bottom Action Bar (Inside the container) */}
                    <div className="flex items-center justify-between pt-1 px-1">
                      {/* Left: + Attach button */}
                      <div className="flex items-center gap-2">
                        <input
                          ref={fileRef}
                          type="file"
                          multiple
                          accept="image/*,video/*"
                          className="hidden"
                          onClick={(e) => {
                            ; (e.target as HTMLInputElement).value = ''
                          }}
                          onChange={(e) => chooseFiles(e.target.files)}
                        />
                        <button
                          type="button"
                          onClick={() => fileRef.current?.click()}
                          className={cn(
                            'size-8 rounded-full flex items-center justify-center transition-colors cursor-pointer border',
                            theme === 'dark'
                              ? 'border-white/10 hover:border-white/30 bg-white/5 hover:bg-white/10 text-stone-300'
                              : 'border-black/10 hover:border-black/30 bg-black/5 hover:bg-black/10 text-stone-700'
                          )}
                          title="Attach videos or images"
                        >
                          <Plus className="size-4" />
                        </button>



                        {/* Master Rule quick switch button */}
                        <div
                          className={cn(
                            'hidden sm:flex items-center gap-1.5 text-[11px] pl-2 pr-1.5 py-0.5 rounded-full font-mono border transition-all',
                            isSystemRuleEnabled && systemRuleId !== 'none'
                              ? 'border-amber-500/50 bg-amber-500/15 text-amber-400'
                              : theme === 'dark'
                                ? 'border-white/10 bg-white/5 text-stone-400 hover:border-amber-500/30'
                                : 'border-black/10 bg-black/5 text-stone-600 hover:border-amber-500/30'
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => setIsRulesModalOpen(true)}
                            className="flex items-center gap-1.5 hover:text-amber-400 cursor-pointer"
                            title="Open Master Rules Manager & Custom Rules"
                          >
                            <Zap className={cn('size-3 shrink-0', isSystemRuleEnabled && systemRuleId !== 'none' ? 'fill-amber-400 text-amber-400' : 'text-stone-400')} />
                            <span className="font-semibold">{isSystemRuleEnabled && systemRuleId !== 'none' ? activePresetObj?.badge || 'ACTIVE' : 'Rule: Off'}</span>
                          </button>
                          <TactileSwitch
                            size="sm"
                            checked={isSystemRuleEnabled && systemRuleId !== 'none'}
                            onChange={(val) => {
                              if (val) {
                                if (systemRuleId === 'none') handleSelectSystemRule('cinematic_master')
                                else handleToggleSystemRule(true)
                              } else {
                                handleToggleSystemRule(false)
                              }
                            }}
                          />
                        </div>
                      </div>

                      {/* Right: Options (Mic, Send Circle) */}
                      <div className="flex items-center gap-2">

                        {/* Voice / Mic Button */}
                        <button
                          type="button"
                          onClick={() => setCopyNotice('Type or paste prompt directive')}
                          className={cn(
                            'size-8 rounded-full flex items-center justify-center transition-colors',
                            theme === 'dark'
                              ? 'text-stone-400 hover:text-white hover:bg-white/5'
                              : 'text-stone-500 hover:text-black hover:bg-black/5'
                          )}
                          title="Voice input"
                        >
                          <Mic className="size-4" />
                        </button>

                        {/* Circular Action Button */}
                        <button
                          type="button"
                          onClick={() => submitPrompt()}
                          disabled={!prompt.trim() || isLoading}
                          className={cn(
                            'size-8 sm:size-9 rounded-full flex items-center justify-center transition-all shadow-md active:scale-95 shrink-0',
                            prompt.trim() && !isLoading
                              ? 'bg-blue-600 hover:bg-blue-500 text-white cursor-pointer'
                              : isLoading
                                ? 'bg-blue-600 text-white cursor-pointer'
                                : theme === 'dark'
                                  ? 'bg-white/10 text-stone-500 cursor-not-allowed'
                                  : 'bg-black/10 text-stone-400 cursor-not-allowed'
                          )}
                          title={isLoading ? 'Rendering...' : 'Send directive'}
                        >
                          {isLoading ? (
                            <Square className="size-3.5 fill-white" />
                          ) : (
                            <ArrowUp className="size-4 stroke-[2.5]" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className={cn('mt-1.5 flex items-center justify-between text-[11px] px-2 py-0.5 select-none', theme === 'dark' ? 'text-stone-400' : 'text-stone-500')}>
                    <span>Enter to generate · Shift + Enter for new line</span>
                    <span className="font-mono text-[10px]" suppressHydrationWarning>
                      Session #{mounted && chatId !== 'session-init' ? chatId.slice(0, 8) : '--------'}
                    </span>
                  </div>
                </div>
              </div>
            </>
          )}
        </section>

        {/* 5. RIGHT COLUMN: EDITORIAL PARAMETER INSPECTOR */}
        {isParamsOpen && (
          <>
            {/* Mobile/Tablet Backdrop */}
            <div
              onClick={() => setIsParamsOpen(false)}
              className="lg:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-xs transition-opacity"
              aria-hidden="true"
            />
            <aside
              className={cn(
                'flex shrink-0 flex-col border-l overflow-y-auto transition-colors duration-200',
                'lg:relative fixed inset-y-0 right-0 z-50 h-full w-full max-w-sm sm:w-88 shadow-2xl lg:shadow-none',
                theme === 'dark' ? 'border-white/10 bg-[#101012]' : 'border-black/10 bg-[#EAE5DC]'
              )}
            >
              {/* Inspector Header */}
              <div
                className={cn(
                  'flex h-13 items-center justify-between px-4 border-b',
                  theme === 'dark' ? 'border-white/10 bg-[#101012]' : 'border-black/10 bg-[#EAE5DC]'
                )}
              >
                <div>
                  <div
                    className={cn(
                      'flex items-center gap-1.5 font-display font-extrabold text-sm',
                      theme === 'dark' ? 'text-[#F4F0E9]' : 'text-[#0A0A0A]'
                    )}
                  >
                    <Sliders className="size-3.5 text-[#D97706]" />
                    <span>STUDIO INSPECTOR</span>
                  </div>
                  <p className={cn('text-[9px] font-mono', theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]')}>
                    PARAMETERS: {mode.toUpperCase()}
                  </p>
                </div>
                <button
                  onClick={() => setIsParamsOpen(false)}
                  className={cn(
                    'p-1 rounded-md transition-colors',
                    theme === 'dark' ? 'hover:bg-white/5 text-stone-300' : 'hover:bg-black/5 text-stone-700'
                  )}
                  title="Hide inspector"
                >
                  <PanelRightClose className="size-4" />
                </button>
              </div>

              <div className="p-4 space-y-5 font-mono text-xs">
                {/* MASTER SYSTEM DIRECTIVE & PRESET RULES (VIDEO & IMAGE) */}
                <div
                  className={cn(
                    'p-3.5 rounded-xl border transition-all space-y-3',
                    isSystemRuleEnabled && systemRuleId !== 'none'
                      ? 'border-amber-500/40 bg-amber-500/10'
                      : theme === 'dark'
                        ? 'border-white/10 bg-[#141416]'
                        : 'border-black/10 bg-white'
                  )}
                >
                  {/* Header with Tactile Switch */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Zap
                        className={cn(
                          'size-4 transition-colors',
                          isSystemRuleEnabled && systemRuleId !== 'none'
                            ? 'text-amber-400 fill-amber-400'
                            : 'text-stone-400'
                        )}
                      />
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={cn(
                              'font-bold text-[11px] tracking-wide',
                              isSystemRuleEnabled && systemRuleId !== 'none'
                                ? 'text-amber-400'
                                : theme === 'dark'
                                  ? 'text-stone-200'
                                  : 'text-stone-800'
                            )}
                          >
                            MASTER SYSTEM DIRECTIVE
                          </span>
                        </div>
                        <p className={cn('text-[9px] leading-tight', theme === 'dark' ? 'text-stone-400' : 'text-stone-500')}>
                          Injected on top of prompts for Video & Image models
                        </p>
                      </div>
                    </div>

                    <TactileSwitch
                      size="md"
                      checked={isSystemRuleEnabled && systemRuleId !== 'none'}
                      onChange={(checked) => {
                        if (checked) {
                          if (systemRuleId === 'none') {
                            handleSelectSystemRule('cinematic_master')
                          } else {
                            handleToggleSystemRule(true)
                          }
                        } else {
                          handleToggleSystemRule(false)
                        }
                      }}
                    />
                  </div>

                  {/* Active Directive Info Card */}
                  {isSystemRuleEnabled && systemRuleId !== 'none' ? (
                    <div className={cn(
                      'p-2.5 rounded-lg border text-[10px] space-y-1.5',
                      theme === 'dark' ? 'border-amber-500/30 bg-black/40' : 'border-amber-500/40 bg-amber-50/70'
                    )}>
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-bold text-amber-500 truncate">{activePresetObj?.name || 'Custom Rule'}</span>
                          <span className="text-[8px] font-mono font-bold px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-400 border border-amber-500/30 shrink-0">
                            {activePresetObj?.badge || 'ACTIVE'}
                          </span>
                        </div>
                        <span className="text-[9px] font-mono text-emerald-400 font-bold flex items-center gap-1 shrink-0">
                          <span className="size-1.5 rounded-full bg-emerald-400" />
                          ACTIVE
                        </span>
                      </div>
                      {activePresetObj?.description && (
                        <p className="text-[9px] opacity-75 line-clamp-2 font-sans">
                          {activePresetObj.description}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className={cn(
                      'p-2.5 rounded-lg border text-[10px] flex items-center justify-between',
                      theme === 'dark' ? 'border-white/5 bg-stone-900/40 text-stone-400' : 'border-black/5 bg-stone-100/70 text-stone-600'
                    )}>
                      <span>Direct Prompt Mode · No rule injected</span>
                      <button
                        type="button"
                        onClick={() => handleSelectSystemRule('cinematic_master')}
                        className="text-[9px] font-bold text-amber-500 hover:underline cursor-pointer"
                      >
                        Turn On
                      </button>
                    </div>
                  )}

                  {/* Manage & Custom Modal Trigger Button */}
                  <button
                    type="button"
                    onClick={() => setIsRulesModalOpen(true)}
                    className={cn(
                      'w-full py-2 px-3 rounded-lg border text-[10px] font-mono font-bold transition-all flex items-center justify-between cursor-pointer group',
                      isSystemRuleEnabled && systemRuleId !== 'none'
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 shadow-xs'
                        : theme === 'dark'
                          ? 'border-white/10 bg-white/5 text-stone-300 hover:bg-white/10'
                          : 'border-black/10 bg-black/5 text-stone-700 hover:bg-black/10'
                    )}
                  >
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="size-3.5 text-amber-400" />
                      Browse 16+ Rules & Custom Directives
                    </span>
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-black/30 text-amber-400 border border-amber-500/30 group-hover:bg-amber-500/30">
                      {customRules.length > 0 ? `+${customRules.length} Custom` : 'Open'}
                    </span>
                  </button>

                  {/* Quick Rule Selector Buttons */}
                  <div className="space-y-1">
                    <div className="text-[9px] font-mono font-bold text-stone-400 uppercase tracking-wider">
                      Quick Presets
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSelectSystemRule('none')}
                        className={cn(
                          'p-2 text-left rounded-md border text-[10px] transition-all flex items-center justify-between cursor-pointer',
                          systemRuleId === 'none' || !isSystemRuleEnabled
                            ? 'border-[#D97706] bg-[#D97706]/15 font-bold text-[#D97706]'
                            : theme === 'dark'
                              ? 'border-white/10 bg-[#161619] text-[#A8A29E] hover:bg-[#1C1C20] hover:text-[#F4F0E9]'
                              : 'border-black/10 bg-stone-50 text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                        )}
                      >
                        <span className="truncate">None (Direct)</span>
                        {(systemRuleId === 'none' || !isSystemRuleEnabled) && <Check className="size-3 text-[#D97706] shrink-0" />}
                      </button>

                      {/* Show top popular presets & any custom rules */}
                      {SYSTEM_RULE_PRESETS.slice(0, 5).map((p) => {
                        const isSelected = systemRuleId === p.id && isSystemRuleEnabled
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => handleSelectSystemRule(p.id)}
                            className={cn(
                              'p-2 text-left rounded-md border text-[10px] transition-all flex flex-col justify-between cursor-pointer',
                              isSelected
                                ? 'border-[#D97706] bg-[#D97706]/15 font-bold text-[#D97706]'
                                : theme === 'dark'
                                  ? 'border-white/10 bg-[#161619] text-[#A8A29E] hover:bg-[#1C1C20] hover:text-[#F4F0E9]'
                                  : 'border-black/10 bg-stone-50 text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                            )}
                            title={p.description}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="truncate font-semibold">{p.name}</span>
                              <span className="text-[8px] font-mono px-1 rounded bg-black/40 text-[#D97706] shrink-0">
                                {p.badge}
                              </span>
                            </div>
                          </button>
                        )
                      })}
                    </div>

                    {/* If user has custom rules, show them as quick pills */}
                    {customRules.length > 0 && (
                      <div className="pt-1.5 space-y-1">
                        <div className="text-[8px] font-mono font-bold text-amber-500 uppercase tracking-wider">
                          My Custom Rules ({customRules.length})
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {customRules.slice(0, 4).map((c) => {
                            const isSelected = systemRuleId === c.id && isSystemRuleEnabled
                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => handleSelectSystemRule(c.id)}
                                className={cn(
                                  'p-2 text-left rounded-md border text-[10px] transition-all flex items-center justify-between cursor-pointer',
                                  isSelected
                                    ? 'border-[#D97706] bg-[#D97706]/15 font-bold text-[#D97706]'
                                    : theme === 'dark'
                                      ? 'border-white/10 bg-[#161619] text-[#A8A29E] hover:bg-[#1C1C20] hover:text-[#F4F0E9]'
                                      : 'border-black/10 bg-stone-50 text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                                )}
                                title={c.prompt}
                              >
                                <span className="truncate font-semibold">{c.name}</span>
                                <span className="text-[8px] font-mono px-1 rounded bg-amber-500/20 text-[#D97706] shrink-0">
                                  {c.badge}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Custom / Editable Textarea */}
                  {isSystemRuleEnabled && systemRuleId !== 'none' && (
                    <div className="mt-2 space-y-1 pt-1.5 border-t border-white/10 dark:border-white/10 border-black/10">
                      <div className="flex items-center justify-between text-[9px]">
                        <span className="font-bold text-amber-500 uppercase">EDIT ACTIVE DIRECTIVE</span>
                        <div className="flex items-center gap-2">
                          {activePresetObj && customSystemPrompt !== activePresetObj.prompt && (
                            <button
                              type="button"
                              onClick={() => {
                                setCustomSystemPrompt(activePresetObj.prompt)
                                if (typeof window !== 'undefined') {
                                  localStorage.setItem('gemini_studio_custom_system_prompt', activePresetObj.prompt)
                                }
                              }}
                              className="text-[8px] text-amber-500 hover:underline cursor-pointer"
                              title="Reset to preset original prompt"
                            >
                              [Reset]
                            </button>
                          )}
                          <span className="text-stone-400 font-mono">{customSystemPrompt.length} chars</span>
                        </div>
                      </div>
                      <textarea
                        value={customSystemPrompt}
                        onChange={(e) => handleCustomSystemPromptChange(e.target.value)}
                        rows={3}
                        placeholder="Write your custom system prompt directive..."
                        className={cn(
                          'w-full text-[10px] font-sans p-2 rounded-md border resize-none leading-relaxed focus:outline-none focus:border-amber-500',
                          theme === 'dark'
                            ? 'bg-black/60 border-amber-500/30 text-stone-200 placeholder-stone-500'
                            : 'bg-white border-amber-500/30 text-stone-900 placeholder-stone-400'
                        )}
                      />
                    </div>
                  )}
                </div>

                {/* (01) ENGINE SWITCHER */}
                <div>
                  <div
                    className={cn(
                      'flex items-center justify-between text-[10px] font-bold mb-1.5',
                      theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]'
                    )}
                  >
                    <span>(01 / 05) MODEL ENGINE</span>
                    <span className="text-[#D97706]">[{model.code}]</span>
                  </div>
                  <div className="space-y-1">
                    {models.map((m) => {
                      const isSelected = model.id === m.id
                      return (
                        <button
                          key={`${m.id}-${m.mode}`}
                          onClick={() => handleSelectModel(m)}
                          className={cn(
                            'w-full text-left p-2.5 rounded-lg border transition-all shadow-xs',
                            isSelected
                              ? 'border-[#D97706] bg-[#D97706]/15'
                              : theme === 'dark'
                                ? 'border-white/10 bg-[#141416] text-[#A8A29E] hover:bg-[#18181B] hover:text-[#F4F0E9]'
                                : 'border-black/10 bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                          )}
                        >
                          <div className="flex items-center justify-between">
                            <span
                              className={cn(
                                'font-display font-bold text-xs',
                                theme === 'dark' ? 'text-[#F4F0E9]' : 'text-[#0A0A0A]'
                              )}
                            >
                              {m.name}
                            </span>
                            <span className="text-[9px] uppercase text-[#D97706] font-bold">{m.mode}</span>
                          </div>
                          <div className="text-[9px] opacity-80 mt-0.5 line-clamp-1">{m.spec}</div>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* (02) RESOLUTION / CAPABILITIES */}
                <div>
                  <div
                    className={cn(
                      'flex items-center justify-between text-[10px] font-bold mb-1.5',
                      theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]'
                    )}
                  >
                    <span>(02 / 05) {mode === 'agent' ? 'INTERACTIONS API SPEC & RETENTION' : mode === 'chat' ? 'CONTEXT & LIMITS' : 'RESOLUTION SPEC'}</span>
                    <span className="text-[#D97706]">
                      [{mode === 'agent' ? 'UNIVERSAL / STATEFUL' : mode === 'chat' ? '1M TOKENS' : mode === 'video' ? videoResolution : imageSize}]
                    </span>
                  </div>

                  {mode === 'agent' ? (
                    <div className={cn('p-3 rounded-lg border text-xs space-y-3', theme === 'dark' ? 'border-white/10 bg-[#141416]' : 'border-black/10 bg-white')}>
                      <div className="font-bold text-amber-500 text-[11px] flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <Bot className="size-3.5" />
                          <span>INTERACTIONS API</span>
                        </span>
                        <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30">
                          GA JUNE 2026
                        </span>
                      </div>

                      {/* Store Toggle */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                            <Database className="size-3 text-amber-500" />
                            <span>Server State Storage (store)</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setIsStoreEnabled((prev) => !prev)}
                            className={cn(
                              'px-2 py-0.5 rounded text-[10px] font-mono font-bold transition-all border cursor-pointer',
                              isStoreEnabled
                                ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                                : 'bg-stone-500/20 text-stone-400 border-stone-500/40'
                            )}
                          >
                            {isStoreEnabled ? 'STORE = TRUE' : 'STORE = FALSE'}
                          </button>
                        </div>
                        <p className="text-[9.5px] opacity-70 leading-relaxed font-mono">
                          {isStoreEnabled
                            ? 'Saves interaction session server-side for previous_interaction_id chaining & context caching (55-day paid / 1-day free retention).'
                            : 'Stateless mode: conversations are not stored on Google servers. Turn chaining is disabled.'}
                        </p>
                      </div>

                      {/* Background Execution Toggle */}
                      <div className="space-y-1 pt-2 border-t border-white/5">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                            <Cpu className="size-3 text-amber-500" />
                            <span>Background Execution (background)</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setIsBackgroundExecution((prev) => !prev)}
                            className={cn(
                              'px-2 py-0.5 rounded text-[10px] font-mono font-bold transition-all border cursor-pointer',
                              isBackgroundExecution
                                ? 'bg-amber-500/20 text-amber-400 border-amber-500/40'
                                : 'bg-stone-500/20 text-stone-400 border-stone-500/40'
                            )}
                          >
                            {isBackgroundExecution ? 'BACKGROUND = TRUE' : 'OFF (SYNC)'}
                          </button>
                        </div>
                        <p className="text-[9.5px] opacity-70 leading-relaxed font-mono">
                          Asynchronously dispatches long-running autonomous research tasks and polls interaction state until completion.
                        </p>
                      </div>

                      <div className="text-[9.5px] space-y-1 opacity-80 font-mono pt-2 border-t border-white/5">
                        <div>• Single API for Gemini models & autonomous agents</div>
                        <div>• Observable steps: thoughts, search, code sandboxes, tool calls</div>
                        <div>• Lower token costs via server-side context cache hit rates</div>
                        <div>• Auto-Resolved @TAG references: Up to 50 images</div>
                      </div>
                    </div>
                  ) : mode === 'chat' ? (
                    <div className={cn('p-3 rounded-lg border text-xs space-y-2', theme === 'dark' ? 'border-white/10 bg-[#141416]' : 'border-black/10 bg-white')}>
                      <div className="font-bold text-amber-500 text-[11px] flex items-center justify-between">
                        <span>GEMINI 3.8 FLASH</span>
                        <span className="text-[10px] font-mono text-emerald-500 font-bold">1M CONTEXT</span>
                      </div>
                      <div className="text-[10px] space-y-1 opacity-80 font-mono">
                        <div>• Context Window: 1,048,576 tokens (1M)</div>
                        <div>• Max Output: 65,536 tokens (64K)</div>
                        <div>• Auto-Resolved @TAGs: Up to 50 images</div>
                        <div>• API Limit: Up to 3,600 files per request</div>
                      </div>
                    </div>
                  ) : mode === 'video' ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-4 gap-1.5">
                        {(['360p', '720p', '1080p', '4k'] as VideoResolution[]).map((r) => (
                          <button
                            key={r}
                            onClick={() => setVideoResolution(r)}
                            className={cn(
                              'p-2 text-center rounded-md border font-bold transition-all shadow-xs',
                              videoResolution === r
                                ? 'border-[#D97706] bg-[#D97706]/20 font-black text-[#D97706]'
                                : theme === 'dark'
                                  ? 'border-white/10 bg-[#141416] text-[#A8A29E] hover:bg-[#18181B] hover:text-[#F4F0E9]'
                                  : 'border-black/10 bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                            )}
                          >
                            <div>{r}</div>
                            <div className="text-[8px] font-normal opacity-70">
                              {r === '720p' ? 'DEFAULT' : r === '1080p' ? 'HD · UPSCALE' : r === '4k' ? 'UHD · UPSCALE' : 'FAST'}
                            </div>
                          </button>
                        ))}
                      </div>
                      <p className={cn('text-[9px] leading-normal', theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]')}>
                        720p is generated natively and is the fastest. 1080p and 4K are upscaled from the 720p master
                        — expect a slower render and a larger download.
                      </p>

                      {/* VIDEO DURATION CONTROL (Gemini Omni 1.2 Flash: 3s to 15s, 3s to 10s for interpolate/extend) */}
                      <div className="pt-2 border-t border-white/10 dark:border-white/10 border-black/10 space-y-1.5">
                        <div className="flex items-center justify-between text-[10px] font-bold">
                          <span className={theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]'}>
                            VIDEO DURATION (3s–15s)
                          </span>
                          <span className="text-[#D97706]">
                            [{normalizeOutputVideoDuration(videoDuration, {
                              isInterpolation: videoTask === 'interpolate' || Boolean(firstFrame && lastFrame),
                              isExtension: videoTask === 'extend',
                            }) || '10s'}]
                          </span>
                        </div>
                        <div className="grid grid-cols-6 gap-1">
                          {(['3s', '5s', '8s', '10s', '12s', '15s'] as const).map((dur) => {
                            const sec = Number.parseInt(dur, 10)
                            const isClampedMode =
                              videoTask === 'interpolate' ||
                              videoTask === 'extend' ||
                              Boolean(firstFrame && lastFrame)
                            const isDisabled = isClampedMode && sec > 10
                            return (
                              <button
                                key={dur}
                                type="button"
                                disabled={isDisabled}
                                onClick={() => setVideoDuration(dur)}
                                className={cn(
                                  'py-1.5 px-1 text-center rounded-md border font-bold text-[10px] transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed',
                                  videoDuration === dur
                                    ? 'border-[#D97706] bg-[#D97706]/20 font-black text-[#D97706]'
                                    : theme === 'dark'
                                      ? 'border-white/10 bg-[#141416] text-[#A8A29E] hover:bg-[#18181B] hover:text-[#F4F0E9]'
                                      : 'border-black/10 bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                                )}
                                title={
                                  isDisabled
                                    ? 'Interpolation & extension support 3s–10s per turn'
                                    : `Generate ${dur} video${dur === '10s' ? ' (default)' : ''}`
                                }
                              >
                                {dur}
                              </button>
                            )
                          })}
                        </div>
                        <p className={cn('text-[9px] leading-normal font-mono', theme === 'dark' ? 'text-stone-500' : 'text-stone-400')}>
                          {videoTask === 'interpolate' || videoTask === 'extend' || Boolean(firstFrame && lastFrame)
                            ? '⚡ Interpolation & per-turn extension support 3s–10s (up to 30s total).'
                            : '⚡ Omni 1.2 Flash supports 3s–15s (default 10s). 11s–15s supports 1 ref video + up to 6 ref images.'}
                        </p>
                      </div>

                      {/* DELIVERY MODE (inline vs uri for >4MB videos) */}
                      <div className="pt-2 border-t border-white/10 dark:border-white/10 border-black/10 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className={cn('text-[10px] font-bold', theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]')}>
                            RESPONSE DELIVERY
                          </div>
                          <div className="text-[8.5px] opacity-70">
                            {videoDelivery === 'uri' ? 'URI polling for >4MB / 1080p–4K' : 'Inline Base64 SDK stream'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {(['inline', 'uri'] as const).map((deliv) => (
                            <button
                              key={deliv}
                              type="button"
                              onClick={() => setVideoDelivery(deliv)}
                              className={cn(
                                'px-2 py-1 rounded border text-[9px] font-mono font-bold uppercase cursor-pointer transition-all',
                                videoDelivery === deliv
                                  ? 'border-[#D97706] bg-[#D97706]/20 text-[#D97706]'
                                  : theme === 'dark'
                                    ? 'border-white/10 bg-[#141416] text-stone-400 hover:text-white'
                                    : 'border-black/10 bg-white text-stone-600 hover:text-black'
                              )}
                            >
                              {deliv}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(['512px', '1K', '2K', '4K'] as ImageSize[]).map((sz) => (
                          <button
                            key={sz}
                            onClick={() => setImageSize(sz)}
                            className={cn(
                              'p-2 text-center rounded-md border font-bold transition-all shadow-xs',
                              imageSize === sz
                                ? 'border-[#D97706] bg-[#D97706]/20 font-black text-[#D97706]'
                                : theme === 'dark'
                                  ? 'border-white/10 bg-[#141416] text-[#A8A29E] hover:bg-[#18181B] hover:text-[#F4F0E9]'
                                  : 'border-black/10 bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                            )}
                          >
                            <div>{sz}</div>
                            <div className="text-[8px] font-normal opacity-70">
                              {sz === '1K' ? 'NATIVE' : sz === '4K' ? 'PRINT' : sz === '2K' ? 'CRISP' : 'DRAFT'}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* (03) ASPECT RATIO */}
                <div>
                  <div
                    className={cn(
                      'flex items-center justify-between text-[10px] font-bold mb-1.5',
                      theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]'
                    )}
                  >
                    <span>(03 / 05) ASPECT COMPOSITION</span>
                    <span className="text-[#D97706]">[{aspectRatio}]</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        { id: '16:9', label: '16:9', sub: 'LANDSCAPE', tag: mode === 'video' ? 'DEFAULT' : undefined },
                        { id: '9:16', label: '9:16', sub: 'PORTRAIT', tag: mode === 'video' ? 'NATIVE' : undefined },
                        { id: '1:1', label: '1:1', sub: 'SQUARE', tag: mode !== 'video' ? 'DEFAULT' : undefined },
                        { id: '4:3', label: '4:3', sub: 'STANDARD' },
                        { id: '21:9', label: '21:9', sub: 'CINEMA' },
                        { id: '3:2', label: '3:2', sub: 'PHOTO' },
                        { id: '2:3', label: '2:3', sub: 'POSTER' },
                        { id: '4:5', label: '4:5', sub: 'SOCIAL' },
                      ] as { id: AspectRatio; label: string; sub: string; tag?: string }[]
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setAspectRatio(item.id)}
                        className={cn(
                          'py-1.5 px-1 text-center rounded-md border font-bold transition-all shadow-xs flex flex-col items-center justify-center cursor-pointer',
                          aspectRatio === item.id
                            ? 'border-[#D97706] bg-[#D97706]/20 font-black text-[#D97706]'
                            : theme === 'dark'
                              ? 'border-white/10 bg-[#141416] text-[#A8A29E] hover:bg-[#18181B] hover:text-[#F4F0E9]'
                              : 'border-black/10 bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                        )}
                      >
                        <span className="text-[11px] leading-tight">{item.label}</span>
                        <span className="text-[7.5px] font-mono tracking-tight opacity-70 mt-0.5">
                          {item.tag || item.sub}
                        </span>
                      </button>
                    ))}
                  </div>
                  {mode === 'video' && (
                    <p className={cn('mt-1.5 text-[9px] leading-normal font-mono', theme === 'dark' ? 'text-stone-500' : 'text-stone-400')}>
                      ⚡ Omni Flash Video: Natively outputs in 16:9 & 9:16, and formats 1:1, 4:3, 21:9, 3:2, 2:3, and 4:5 with cinematic composition framing.
                    </p>
                  )}
                </div>

                {/* NUMBER OF OUTPUTS (DOCS: 1 TO 4 VARIATIONS) */}
                <div>
                  <div
                    className={cn(
                      'flex items-center justify-between text-[10px] font-bold mb-1.5',
                      theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]'
                    )}
                  >
                    <span>NUMBER OF OUTPUTS (VARIATIONS)</span>
                    <span className="text-[#D97706]">[{outputCount} OUTPUT{outputCount > 1 ? 'S' : ''}]</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {([1, 2, 3, 4] as OutputCount[]).map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => setOutputCount(count)}
                        className={cn(
                          'py-2 px-1 text-center rounded-md border transition-all shadow-xs flex flex-col items-center justify-center cursor-pointer',
                          outputCount === count
                            ? 'border-[#D97706] bg-[#D97706]/20 font-black text-[#D97706]'
                            : theme === 'dark'
                              ? 'border-white/10 bg-[#141416] text-[#A8A29E] hover:bg-[#18181B] hover:text-[#F4F0E9]'
                              : 'border-black/10 bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                        )}
                      >
                        <span className="text-xs font-bold">{count}x</span>
                        <span className="text-[8px] opacity-70 mt-0.5 font-mono">
                          {count === 1 ? 'SINGLE' : count === 4 ? '4-GRID' : `${count} TAKES`}
                        </span>
                      </button>
                    ))}
                  </div>
                  <div className={cn('text-[9px] mt-1 font-mono', theme === 'dark' ? 'text-stone-500' : 'text-stone-400')}>
                    {mode === 'video'
                      ? '⚡ Omni Flash Video: Synthesizes up to 4 parallel video takes concurrently via parallel API calls.'
                      : 'Synthesizes up to 4 parallel variations in a single generation directive (Gemini & Omni docs).'}
                  </div>
                </div>

                {/* OMNI MULTIMODAL TASK (VIDEO MODE) */}
                {mode === 'video' && (
                  <div>
                    <div
                      className={cn(
                        'flex items-center justify-between text-[10px] font-bold mb-1.5',
                        theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]'
                      )}
                    >
                      <span>OMNI PIPELINE TASK</span>
                      <span className="text-[#D97706]">[{videoTask.toUpperCase()}]</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {[
                        { id: 'text_to_video', label: 'TEXT TO VIDEO', desc: 'Direct prompt synthesis' },
                        { id: 'image_to_video', label: 'IMAGE TO VIDEO', desc: 'Animate opening frame' },
                        { id: 'interpolate', label: 'INTERPOLATION', desc: '1st & last frame transition' },
                        { id: 'reference_to_video', label: 'MULTIMODAL REFS', desc: 'Character/subject likeness' },
                        { id: 'extend', label: 'EXTEND SCENE', desc: `≤${activeMaxSourceVideoSeconds}s source → +3s–10s tail` },
                        { id: 'edit', label: 'EDIT VIDEO', desc: `≤${activeMaxSourceVideoSeconds}s source → prompt edit` },
                      ].map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            const nextTask = t.id as VideoTask
                            setVideoTask(nextTask)
                            if (nextTask !== 'interpolate' && nextTask !== 'image_to_video') {
                              setFirstFrame(null)
                              setLastFrame(null)
                              setPrompt((prev) =>
                                prev.replace(/<FIRST_FRAME>\s*/g, '').replace(/<LAST_FRAME>\s*/g, '').trim()
                              )
                            } else if (nextTask === 'image_to_video') {
                              setLastFrame(null)
                              setPrompt((prev) => prev.replace(/<LAST_FRAME>\s*/g, '').trim())
                            }
                            if (nextTask !== 'extend' && nextTask !== 'edit') {
                              setAttachments((prev) => prev.filter((a) => a.name !== 'source_video.mp4'))
                              setLastInteractionId(null)
                            }
                            if (nextTask === 'interpolate' && !prompt.includes('<LAST_FRAME>')) {
                              setPrompt((prev) => (prev ? `<FIRST_FRAME> <LAST_FRAME> ${prev}`.trim() : '<FIRST_FRAME> <LAST_FRAME> '))
                            } else if (nextTask === 'extend' || nextTask === 'edit') {
                              if (nextTask === 'extend' && !prompt.includes('Extend')) {
                                setPrompt((prev) => (prev ? `Extend this video: ${prev}` : 'Extend this video: continue the scene seamlessly.'))
                              }
                              if (nextTask === 'edit' && !prompt.includes('Keep everything else the same')) {
                                setPrompt((prev) => (prev ? `Keep everything else the same, but ${prev}` : ''))
                              }
                              const hasExistingVideo = attachments.some((a) => a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl))
                              if (!hasExistingVideo) {
                                // Seed the dedicated source slot with the latest rendered clip.
                                const lastVideoMsg = [...messages].reverse().find((m) => m.mediaKind === 'Video' && m.mediaUrl)
                                if (lastVideoMsg && lastVideoMsg.mediaUrl) {
                                  const targetUrl = lastVideoMsg.mediaUrl
                                  const matchingItem = lastVideoMsg.mediaItems?.find((m) => m.url === targetUrl)
                                  setLastInteractionId(
                                    lastVideoMsg.interactionId && matchingItem?.chainable !== false
                                      ? lastVideoMsg.interactionId
                                      : null
                                  )
                                  const autoAttachment: MediaAttachment = {
                                    name: 'source_video.mp4',
                                    kind: 'Video',
                                    mimeType: inferMediaMimeType(targetUrl, undefined, 'video/mp4'),
                                    dataUrl: targetUrl,
                                    uploadUrl: targetUrl,
                                  }
                                  setAttachments((prev) => [
                                    autoAttachment,
                                    ...prev.filter((a) => !(a.kind === 'Video' || isVideoMedia(a.kind, a.uploadUrl || a.dataUrl))),
                                  ])
                                  setCopyNotice(
                                    nextTask === 'edit'
                                      ? 'Attached latest video as the edit source'
                                      : 'Attached latest video for extension (+10s)'
                                  )
                                }
                              }
                            }
                          }}
                          className={cn(
                            'p-2 text-left rounded-md border transition-all shadow-xs flex flex-col justify-between',
                            videoTask === t.id
                              ? 'border-[#D97706] bg-[#D97706]/15 font-bold text-[#D97706]'
                              : theme === 'dark'
                                ? 'border-white/10 bg-[#141416] text-[#A8A29E] hover:bg-[#18181B] hover:text-[#F4F0E9]'
                                : 'border-black/10 bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                          )}
                        >
                          <div className="text-[10px] font-bold truncate">{t.label}</div>
                          <div className="text-[8px] opacity-70 mt-0.5 line-clamp-1">{t.desc}</div>
                        </button>
                      ))}
                    </div>
                    <p className={cn('mt-1.5 text-[9px] leading-normal', theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]')}>
                      {videoTask === 'reference_to_video'
                        ? `Reference clips: up to ${MAX_VIDEOS_PER_REQUEST} videos. Short clips (≤3s each) work best as extra <VIDEO_REF_n> style subjects; longer clips compete with the main scene. Reference images are never tagged — tag a subject once and give it a short label.`
                        : videoTask === 'extend' || videoTask === 'edit'
                          ? `Edit/extend works on exactly one source clip (Video1, ≤${activeMaxSourceVideoSeconds}s). Drop/paste it in the source box above — longer clips are rejected, so trim first. Attach images to bring in new subjects; @tags bind them as references.`
                          : 'Interpolation takes exactly two frame boxes (first + last). Images 3+ in that mode become references.'}
                    </p>
                  </div>
                )}

                {/* (04) VIDEO SPECIFIC: CAMERA / IMAGE SPECIFIC: THINKING */}
                {mode === 'video' ? (
                  <div>
                    <div
                      className={cn(
                        'flex items-center justify-between text-[10px] font-bold mb-1.5',
                        theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]'
                      )}
                    >
                      <span>(04 / 05) CAMERA TRAJECTORY</span>
                      <span className="text-[#D97706] font-mono">[{cameraPreset ? 'DIRECTIVE ACTIVE' : 'NONE'}]</span>
                    </div>
                    <div className="space-y-1">
                      {CAMERA_PRESETS.map((c) => {
                        const isSelected = cameraPreset === c.value
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setCameraPreset(isSelected ? '' : c.value)}
                            className={cn(
                              'w-full text-left p-2 rounded-md border text-[11px] transition-all flex items-center justify-between shadow-xs cursor-pointer',
                              isSelected
                                ? 'border-[#D97706] bg-[#D97706]/15 font-bold text-[#D97706]'
                                : theme === 'dark'
                                  ? 'border-white/10 bg-[#141416] text-[#A8A29E] hover:bg-[#18181B] hover:text-[#F4F0E9]'
                                  : 'border-black/10 bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                            )}
                          >
                            <div className="flex flex-col min-w-0 pr-2">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate">{c.label}</span>
                                {c.id === 'none' && (
                                  <span className="text-[7.5px] font-mono font-bold px-1 py-0.2 rounded bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                                    CLEAN PROMPT
                                  </span>
                                )}
                              </div>
                              <span className="text-[8.5px] font-normal opacity-60 truncate mt-0.5">{c.desc}</span>
                            </div>
                            {isSelected && <Check className="size-3 text-[#D97706] shrink-0" />}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ) : (
                  <div>
                    <div
                      className={cn(
                        'flex items-center justify-between text-[10px] font-bold mb-1.5',
                        theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]'
                      )}
                    >
                      <span>(04 / 05) REASONING LEVEL</span>
                      <span className="text-[#D97706]">[{thinkingLevel}]</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        onClick={() => setThinkingLevel('minimal')}
                        className={cn(
                          'p-2.5 text-left rounded-lg border transition-all shadow-xs',
                          thinkingLevel === 'minimal'
                            ? 'border-[#D97706] bg-[#D97706]/20 font-bold'
                            : theme === 'dark'
                              ? 'border-white/10 bg-[#141416] text-[#A8A29E] hover:bg-[#18181B] hover:text-[#F4F0E9]'
                              : 'border-black/10 bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                        )}
                      >
                        <div className="font-bold">MINIMAL</div>
                        <div className="text-[9px] opacity-70">Fast generation</div>
                      </button>
                      <button
                        onClick={() => setThinkingLevel('high')}
                        className={cn(
                          'p-2.5 text-left rounded-lg border transition-all shadow-xs',
                          thinkingLevel === 'high'
                            ? 'border-[#D97706] bg-[#D97706]/20 font-bold'
                            : theme === 'dark'
                              ? 'border-white/10 bg-[#141416] text-[#A8A29E] hover:bg-[#18181B] hover:text-[#F4F0E9]'
                              : 'border-black/10 bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                        )}
                      >
                        <div className="font-bold">HIGH</div>
                        <div className="text-[9px] opacity-70">Deep composition</div>
                      </button>
                    </div>
                  </div>
                )}

                {/* (05) VIDEO SPECIFIC: ACOUSTICS / IMAGE SPECIFIC: STYLE */}
                {mode === 'video' ? (
                  <div>
                    <div
                      className={cn(
                        'flex items-center justify-between text-[10px] font-bold mb-1.5',
                        theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]'
                      )}
                    >
                      <span>(05 / 05) ACOUSTICS & FOLEY</span>
                      <span className="text-[#D97706] font-mono">[{audioMood ? 'DIRECTIVE ACTIVE' : 'NONE'}]</span>
                    </div>
                    <div className="space-y-1">
                      {AUDIO_PRESETS.map((a) => {
                        const isSelected = audioMood === a.value
                        return (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => setAudioMood(isSelected ? '' : a.value)}
                            className={cn(
                              'w-full text-left p-2 rounded-md border text-[11px] transition-all flex items-center justify-between shadow-xs cursor-pointer',
                              isSelected
                                ? 'border-[#D97706] bg-[#D97706]/15 font-bold text-[#D97706]'
                                : theme === 'dark'
                                  ? 'border-white/10 bg-[#141416] text-[#A8A29E] hover:bg-[#18181B] hover:text-[#F4F0E9]'
                                  : 'border-black/10 bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                            )}
                          >
                            <div className="flex flex-col min-w-0 pr-2">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate">{a.label}</span>
                                {a.id === 'none' && (
                                  <span className="text-[7.5px] font-mono font-bold px-1 py-0.2 rounded bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                                    CLEAN PROMPT
                                  </span>
                                )}
                              </div>
                              <span className="text-[8.5px] font-normal opacity-60 truncate mt-0.5">{a.desc}</span>
                            </div>
                            {isSelected && <Check className="size-3 text-[#D97706] shrink-0" />}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ) : (
                  <div>
                    <div
                      className={cn(
                        'flex items-center justify-between text-[10px] font-bold mb-1.5',
                        theme === 'dark' ? 'text-[#A8A29E]' : 'text-[#57534E]'
                      )}
                    >
                      <span>(05 / 05) STYLE DIRECTIVE</span>
                    </div>
                    <div className="space-y-1">
                      {STYLE_PRESETS.map((s) => {
                        const isSelected = selectedStyle === s.id
                        return (
                          <button
                            key={s.id}
                            onClick={() => setSelectedStyle(isSelected ? null : s.id)}
                            className={cn(
                              'w-full text-left p-2 rounded-md border text-[11px] transition-all flex items-center justify-between shadow-xs',
                              isSelected
                                ? 'border-[#D97706] bg-[#D97706]/15 font-bold'
                                : theme === 'dark'
                                  ? 'border-white/10 bg-[#141416] text-[#A8A29E] hover:bg-[#18181B] hover:text-[#F4F0E9]'
                                  : 'border-black/10 bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#0A0A0A]'
                            )}
                          >
                            <span>{s.name}</span>
                            {isSelected && <Check className="size-3 text-[#D97706]" />}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* Active Multi-Turn Turn Chaining Card (Interactions API / Video Chaining) */}
                {lastInteractionId && (
                  <div
                    className={cn(
                      'p-2.5 rounded-lg border shadow-xs',
                      theme === 'dark' ? 'bg-[#18181B] border-amber-500/30' : 'bg-amber-50/50 border-amber-500/30'
                    )}
                  >
                    <div className="flex items-center justify-between font-bold text-[10px]">
                      <span className="flex items-center gap-1.5 text-amber-500">
                        <Workflow className="size-3" />
                        <span>ACTIVE MULTI-TURN CHAIN</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setLastInteractionId(null)
                          setCopyNotice('Interaction chain reset to initial turn.')
                          setTimeout(() => setCopyNotice(null), 2500)
                        }}
                        className="text-amber-500 hover:underline cursor-pointer font-mono text-[9px] font-bold"
                      >
                        [RESET CHAIN]
                      </button>
                    </div>
                    <div className={cn('text-[9px] font-mono truncate mt-1 flex items-center justify-between gap-1', theme === 'dark' ? 'text-stone-300' : 'text-stone-700')}>
                      <span className="truncate">ID: {lastInteractionId}</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(lastInteractionId)
                          setCopyNotice('Copied Interaction ID')
                          setTimeout(() => setCopyNotice(null), 2000)
                        }}
                        className="hover:text-amber-500 p-0.5 cursor-pointer shrink-0"
                        title="Copy Interaction ID"
                      >
                        <Copy className="size-2.5" />
                      </button>
                    </div>
                    <p className="text-[8.5px] opacity-70 mt-1 font-mono leading-tight">
                      Subsequent requests automatically pass previous_interaction_id to maintain server-side conversation state & implicit caching.
                    </p>
                  </div>
                )}
              </div>

              {/* Bottom Status Ticker inside Inspector */}
              <div
                className={cn(
                  'mt-auto p-4 border-t font-mono text-[10px] rounded-lg m-2',
                  theme === 'dark' ? 'border-white/10 bg-[#141416] text-[#A8A29E]' : 'border-black/10 bg-white/70 text-[#57534E]'
                )}
              >
                <div className={cn('flex items-center justify-between font-bold mb-1', theme === 'dark' ? 'text-[#F4F0E9]' : 'text-[#0A0A0A]')}>
                  <span>INSPECTOR STATUS</span>
                  <span className="text-[#D97706]">SYNCHRONIZED</span>
                </div>
                <p className="leading-tight">
                  All parameters automatically bound to request payload in `/api/chat`.
                </p>
              </div>
            </aside>
          </>
        )}
      </div>

      {/* FULLSCREEN EDITORIAL LIGHTBOX */}
      {modalMedia && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setModalMedia(null)}
        >
          <div
            className={cn(
              'relative flex flex-col max-w-5xl w-full max-h-[92vh] border-2 rounded-2xl shadow-2xl overflow-hidden',
              theme === 'dark' ? 'border-white/20 bg-[#121214]' : 'border-black/20 bg-white'
            )}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Lightbox Header */}
            <div
              className={cn(
                'flex items-center justify-between border-b px-4 py-2.5 font-mono text-xs',
                theme === 'dark' ? 'border-white/10 bg-[#161618]' : 'border-black/10 bg-[#ECE7DE]'
              )}
            >
              <div className="flex items-center gap-2">
                <span className="font-bold text-[#D97706]">
                  [{modalMedia.kind.toUpperCase()} ARCHIVE]
                </span>
                <span className={cn('truncate max-w-md font-bold', theme === 'dark' ? 'text-[#F4F0E9]' : 'text-[#0A0A0A]')}>
                  {modalMedia.title || 'Master preview'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {modalMedia.kind === 'Image' && (
                  <button
                    onClick={() => copyImageToClipboard(modalMedia.url, 'modal-copy')}
                    className="bg-black/60 hover:bg-[#D97706] hover:text-[#0A0A0A] text-white border border-white/20 px-3 py-1 rounded-md font-mono font-bold text-[11px] tracking-wide transition-colors flex items-center gap-1.5"
                    title="Copy image to clipboard (Ctrl+V ready)"
                  >
                    <Copy className="size-3" />
                    <span>{isCopied === 'modal-copy' ? 'COPIED' : 'COPY'}</span>
                  </button>
                )}
                <a
                  href={modalMedia.url}
                  download={`gemini-${Date.now()}.${modalMedia.kind === 'Video' ? 'mp4' : 'png'}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bg-[#D97706] text-[#0A0A0A] hover:bg-[#F59E0B] px-3.5 py-1 rounded-md font-black text-[11px] tracking-wide transition-colors shadow-xs"
                >
                  SAVE MASTER
                </a>
                <button
                  onClick={() => setModalMedia(null)}
                  className="p-1 hover:opacity-75 rounded-md"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>

            {/* Media Area */}
            <div className="flex flex-1 items-center justify-center p-4 bg-black overflow-hidden">
              {modalMedia.kind === 'Video' ? (
                <video
                  src={modalMedia.url}
                  controls
                  autoPlay
                  playsInline
                  className="max-h-[75vh] w-auto max-w-full rounded-xl border border-white/10 object-contain shadow-sm bg-black"
                />
              ) : (
                <img
                  src={modalMedia.url}
                  alt="Expanded view"
                  className="max-h-[75vh] w-auto max-w-full rounded-xl border border-white/10 object-contain shadow-sm"
                />
              )}
            </div>
          </div>
        </div>
      )}

      <ReferenceUploadDialog
        theme={theme}
        open={uploadDialog.open}
        projectId={activeProjectId}
        presetTag={uploadDialog.presetTag}
        existingTags={libraryTagSet}
        onClose={() => setUploadDialog({ open: false })}
        onUploaded={(tags) => {
          setCopyNotice(`Saved ${tags.map((tag) => `@${tag}`).join(', ')} to Convex`)
          setSidebarTab('references')
        }}
      />

      <GeneratedImageTagDialog
        theme={theme}
        open={generatedTagTarget !== null}
        projectId={activeProjectId}
        imageUrl={generatedTagTarget?.url}
        initialLabel={generatedTagTarget?.label}
        existingTags={libraryTagSet}
        onClose={() => setGeneratedTagTarget(null)}
        onSaved={({ tag, replaced }) => {
          setCopyNotice(`${replaced ? 'Replaced' : 'Saved'} @${tag} · Bunny image is ready for Omni`)
          setSidebarTab('references')
        }}
      />

      {/* Floating Clipboard / Action Notification */}
      {copyNotice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 bg-[#D97706] text-[#0A0A0A] font-mono text-xs font-black px-4 py-2.5 rounded-xl shadow-2xl animate-in fade-in slide-in-from-bottom-3 duration-150 flex items-center gap-2 border border-black/20 max-w-md"
        >
          <Check className="size-3.5 stroke-[3] shrink-0" />
          <span>{copyNotice}</span>
        </div>
      )}

      {/* Full Master System Rules & Custom Directive Modal */}
      <SystemRulesModal
        isOpen={isRulesModalOpen}
        onClose={() => setIsRulesModalOpen(false)}
        theme={theme}
        activeRuleId={systemRuleId}
        isEnabled={isSystemRuleEnabled}
        customRules={customRules}
        activePromptText={customSystemPrompt}
        onSelectRule={handleSelectSystemRule}
        onToggleEnabled={handleToggleSystemRule}
        onSaveCustomRule={handleSaveCustomRule}
        onDeleteCustomRule={handleDeleteCustomRule}
        onUpdateActivePromptText={handleCustomSystemPromptChange}
      />

      {/* Theme & Appearance Dialog Modal */}
      <ThemeDialog
        isOpen={isThemeModalOpen}
        onClose={() => setIsThemeModalOpen(false)}
        currentTheme={theme}
        onSelectTheme={setThemeMode}
      />

      {/* Floating Hover Reference Image Preview for @TAGs */}
      {hoveredTagPreview && (
        <div
          style={{
            position: 'fixed',
            left: hoveredTagPreview.rect.left + hoveredTagPreview.rect.width / 2,
            top: hoveredTagPreview.rect.top - 8,
            transform: 'translate(-50%, -100%)',
            zIndex: 9999,
          }}
          className="pointer-events-none flex flex-col items-center animate-in fade-in zoom-in-95 duration-150"
        >
          <div className="p-2 rounded-xl bg-stone-950 border border-white/20 flex flex-col items-center gap-1.5 w-44">
            <img
              src={hoveredTagPreview.url}
              alt={hoveredTagPreview.tag}
              className="w-full h-28 object-cover rounded-lg border border-white/10 shadow-inner"
            />
            <div className="w-full flex items-center justify-between px-0.5">
              <span className="text-[11px] font-mono font-bold text-yellow-400 truncate">
                {hoveredTagPreview.tag}
              </span>
              <span className="text-[8px] font-mono font-semibold px-1 py-0.5 rounded bg-yellow-500/20 text-yellow-300 border border-yellow-500/30">
                REF IMAGE
              </span>
            </div>
            {hoveredTagPreview.label && (
              <span className="text-[9px] font-sans text-stone-300 truncate max-w-full px-0.5 opacity-80 self-start">
                {hoveredTagPreview.label}
              </span>
            )}
          </div>
          <div className="w-2.5 h-2.5 bg-stone-950 border-r border-b border-yellow-500/50 rotate-45 -mt-1.5" />
        </div>
      )}
    </main>
  )
}

