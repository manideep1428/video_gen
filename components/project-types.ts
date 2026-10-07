export type Project = {
  id: string
  name: string
  description?: string
  color?: string
  createdAt: number
  updatedAt: number
  activeChatId?: string
}

export type ProjectMediaItem = {
  id: string
  projectId: string
  kind: 'image' | 'video'
  url: string
  name?: string
  prompt: string
  modelId: string
  modelName: string
  aspectRatio?: string
  resolution?: string
  duration?: string
  tag?: string
  folder?: string
  storageProvider?: string
  createdAt: number
}

const PROJECTS_STORAGE_KEY = 'gemini_studio_projects_v1'
const ACTIVE_PROJECT_STORAGE_KEY = 'gemini_studio_active_project_id_v1'
const MEDIA_STORAGE_PREFIX = 'gemini_studio_project_media_'
const FOLDERS_STORAGE_PREFIX = 'gemini_studio_project_folders_'

export const DEFAULT_PROJECT_FOLDERS: Record<string, string[]> = {
  'proj-earth-reborn': ['Characters', 'Environments', 'Vessels', 'Scene Sequences'],
  'proj-default-studio': ['Characters', 'Concept Art', 'Storyboards', 'R&D Experiments'],
}

export const DEFAULT_PROJECTS: Project[] = [
  {
    id: 'proj-earth-reborn',
    name: 'Earth Reborn',
    description: 'High-end 3D cinematic sci-fi animated series (Arc 1: The Invasion)',
    color: '#06B6D4',
    createdAt: 1774000000000,
    updatedAt: 1774000000000,
  },
  {
    id: 'proj-default-studio',
    name: 'Main Studio Workspace',
    description: 'General visual generation, creative experiments and quick prototypes',
    color: '#D97706',
    createdAt: 1774000000000,
    updatedAt: 1774000000000,
  },
]

export const STARTER_PROJECT_MEDIA: Record<string, ProjectMediaItem[]> = {
  'proj-earth-reborn': [
    {
      id: 'media-er-h1-img',
      projectId: 'proj-earth-reborn',
      kind: 'image',
      url: '/uploads/ref-1790927431998-h3gicm.jpeg',
      name: 'Earth Orbit Beam Impact H1',
      prompt: 'Earth seen from deep space at the first instant of impact. One colossal beam of pale cold cyan-white light contacts upper landmass.',
      modelId: 'gemini-3-pro-image',
      modelName: 'Gemini 3 Pro Image',
      aspectRatio: '16:9',
      resolution: '4K',
      tag: 'ENV_EARTH_ORBIT_V1',
      folder: 'Environments',
      createdAt: 1774000000000,
    },
    {
      id: 'media-er-s1a-img',
      projectId: 'proj-earth-reborn',
      kind: 'image',
      url: '/uploads/ref-1790927431927-q0ppq2.jpeg',
      name: 'Mothership Hull S1-A',
      prompt: 'Colossal matte near-black armoured hull of the Dominion mothership, concentric pale cyan energy rings glowing on underside.',
      modelId: 'gemini-3.1-flash-image',
      modelName: 'Gemini 3.1 Flash Image',
      aspectRatio: '16:9',
      resolution: '2K',
      tag: 'ENV_MOTHERSHIP_EXT_V1',
      folder: 'Vessels',
      createdAt: 1774000000000,
    },
    {
      id: 'media-er-v1',
      projectId: 'proj-earth-reborn',
      kind: 'video',
      url: '/uploads/ref-1790927440912-9mdk3k.mp4',
      name: 'Orbital Beam Strike H1',
      prompt: 'In a single continuous shot, colossal pale cyan energy beam strikes upper landmass of Earth from deep space. Shockwave expands through cloud layers.',
      modelId: 'gemini-omni-1.1-flash-preview',
      modelName: 'Gemini Omni Flash 1.1',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '4s',
      tag: 'S1_A',
      folder: 'Scene Sequences',
      createdAt: 1774000000000,
    },
    {
      id: 'media-er-v2',
      projectId: 'proj-earth-reborn',
      kind: 'video',
      url: '/uploads/ref-1790925394157-kh85ge.mp4',
      name: 'Megacity Stillness S2-A',
      prompt: 'Street level canyon of glass towers looking straight up at matte black underside of Dominion mothership aperture glowing pale cyan.',
      modelId: 'gemini-omni-1.1-flash-preview',
      modelName: 'Gemini Omni Flash 1.1',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '6s',
      tag: 'S2_A',
      folder: 'Scene Sequences',
      createdAt: 1774000000000,
    },
  ],
}

export function loadProjectsFromStorage(): Project[] {
  if (typeof window === 'undefined') return DEFAULT_PROJECTS
  try {
    const raw = localStorage.getItem(PROJECTS_STORAGE_KEY)
    if (!raw) {
      localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(DEFAULT_PROJECTS))
      return DEFAULT_PROJECTS
    }
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed) && parsed.length > 0) return parsed
  } catch (e) {
    console.error('Failed to parse stored projects:', e)
  }
  return DEFAULT_PROJECTS
}

export function saveProjectsToStorage(projects: Project[]) {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(projects))
  } catch (e) {
    console.error('Failed to save projects to storage:', e)
  }
}

export function loadActiveProjectId(availableProjects: Project[]): string {
  if (typeof window === 'undefined') return DEFAULT_PROJECTS[0].id
  try {
    const saved = localStorage.getItem(ACTIVE_PROJECT_STORAGE_KEY)
    if (saved && availableProjects.some((p) => p.id === saved)) {
      return saved
    }
  } catch (e) {
    console.error('Failed to load active project id:', e)
  }
  return availableProjects[0]?.id ?? DEFAULT_PROJECTS[0].id
}

export function saveActiveProjectId(projectId: string) {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, projectId)
  } catch (e) {
    console.error('Failed to save active project id:', e)
  }
}

export function loadProjectMediaFromStorage(projectId: string): ProjectMediaItem[] {
  if (typeof window === 'undefined') return STARTER_PROJECT_MEDIA[projectId] || []
  try {
    const raw = localStorage.getItem(`${MEDIA_STORAGE_PREFIX}${projectId}`)
    if (!raw) {
      const starters = STARTER_PROJECT_MEDIA[projectId] || []
      if (starters.length > 0) {
        localStorage.setItem(`${MEDIA_STORAGE_PREFIX}${projectId}`, JSON.stringify(starters))
      }
      return starters
    }
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) return parsed
  } catch (e) {
    console.error(`Failed to load media for project ${projectId}:`, e)
  }
  return STARTER_PROJECT_MEDIA[projectId] || []
}

export function saveProjectMediaToStorage(projectId: string, items: ProjectMediaItem[]) {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(`${MEDIA_STORAGE_PREFIX}${projectId}`, JSON.stringify(items))
  } catch (e) {
    console.error(`Failed to save media for project ${projectId}:`, e)
  }
}

export function addProjectMediaItem(item: ProjectMediaItem): ProjectMediaItem[] {
  const current = loadProjectMediaFromStorage(item.projectId)
  // De-duplicate by URL or ID
  const existingIdx = current.findIndex((m) => m.id === item.id || (m.url && m.url === item.url))
  let updated: ProjectMediaItem[]
  if (existingIdx >= 0) {
    updated = [...current]
    updated[existingIdx] = { ...updated[existingIdx], ...item }
  } else {
    updated = [item, ...current]
  }
  saveProjectMediaToStorage(item.projectId, updated)
  return updated
}

export function deleteProjectMediaItem(projectId: string, mediaId: string): ProjectMediaItem[] {
  const current = loadProjectMediaFromStorage(projectId)
  const updated = current.filter((m) => m.id !== mediaId)
  saveProjectMediaToStorage(projectId, updated)
  return updated
}

export function updateProjectMediaItem(
  projectId: string,
  mediaId: string,
  updates: Partial<ProjectMediaItem>
): ProjectMediaItem[] {
  const current = loadProjectMediaFromStorage(projectId)
  const updated = current.map((m) => (m.id === mediaId ? { ...m, ...updates } : m))
  saveProjectMediaToStorage(projectId, updated)
  return updated
}

export function loadProjectFolders(projectId: string): string[] {
  if (typeof window === 'undefined') {
    return DEFAULT_PROJECT_FOLDERS[projectId] || ['Characters', 'Environments', 'Scene Sequences']
  }
  try {
    const raw = localStorage.getItem(`${FOLDERS_STORAGE_PREFIX}${projectId}`)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed) && parsed.length > 0) return parsed
    }
  } catch (e) {
    console.error(`Failed to load folders for project ${projectId}:`, e)
  }
  const defaults = DEFAULT_PROJECT_FOLDERS[projectId] || ['Characters', 'Environments', 'Scene Sequences']
  try {
    localStorage.setItem(`${FOLDERS_STORAGE_PREFIX}${projectId}`, JSON.stringify(defaults))
  } catch {}
  return defaults
}

export function saveProjectFolders(projectId: string, folders: string[]) {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(`${FOLDERS_STORAGE_PREFIX}${projectId}`, JSON.stringify(folders))
  } catch (e) {
    console.error(`Failed to save folders for project ${projectId}:`, e)
  }
}

export function addProjectFolder(projectId: string, folderName: string): string[] {
  const clean = folderName.trim()
  if (!clean) return loadProjectFolders(projectId)
  const current = loadProjectFolders(projectId)
  if (!current.includes(clean)) {
    const updated = [...current, clean]
    saveProjectFolders(projectId, updated)
    return updated
  }
  return current
}

export function deleteProjectFolder(projectId: string, folderName: string): string[] {
  const current = loadProjectFolders(projectId)
  const updated = current.filter((f) => f.toLowerCase() !== folderName.toLowerCase())
  saveProjectFolders(projectId, updated)
  return updated
}

export type LocalSavedChat = {
  chatId: string
  title: string
  modelId: string
  modelName?: string
  createdAt: number
  updatedAt: number
  messageCount: number
  previewText?: string
  projectId?: string
}

const SAVED_CHATS_STORAGE_KEY = 'gemini_studio_saved_chats_v1'

export function loadSavedChatsFromStorage(): LocalSavedChat[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(SAVED_CHATS_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveLocalChatSummary(chat: LocalSavedChat): LocalSavedChat[] {
  if (typeof window === 'undefined') return []
  try {
    const existing = loadSavedChatsFromStorage()
    const filtered = existing.filter((c) => c.chatId !== chat.chatId)
    const updated = [chat, ...filtered]
    localStorage.setItem(SAVED_CHATS_STORAGE_KEY, JSON.stringify(updated))
    return updated
  } catch {
    return []
  }
}

export function deleteLocalChatSummary(chatId: string): LocalSavedChat[] {
  if (typeof window === 'undefined') return []
  try {
    const existing = loadSavedChatsFromStorage()
    const updated = existing.filter((c) => c.chatId !== chatId)
    localStorage.setItem(SAVED_CHATS_STORAGE_KEY, JSON.stringify(updated))
    return updated
  } catch {
    return []
  }
}

export function renameLocalChatSummary(chatId: string, newTitle: string): LocalSavedChat[] {
  if (typeof window === 'undefined') return []
  try {
    const existing = loadSavedChatsFromStorage()
    const updated = existing.map((c) => (c.chatId === chatId ? { ...c, title: newTitle, updatedAt: Date.now() } : c))
    localStorage.setItem(SAVED_CHATS_STORAGE_KEY, JSON.stringify(updated))
    return updated
  } catch {
    return []
  }
}


