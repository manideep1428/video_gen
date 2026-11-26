import {
  DEFAULT_PROJECT_FOLDERS,
  DEFAULT_PROJECTS,
  STARTER_PROJECT_MEDIA,
} from './project-starter-data'

export { DEFAULT_PROJECT_FOLDERS, DEFAULT_PROJECTS, STARTER_PROJECT_MEDIA }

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
  const starters = STARTER_PROJECT_MEDIA[projectId] || []
  if (typeof window === 'undefined') return starters
  try {
    const raw = localStorage.getItem(`${MEDIA_STORAGE_PREFIX}${projectId}`)
    if (!raw) {
      if (starters.length > 0) {
        try {
          localStorage.setItem(`${MEDIA_STORAGE_PREFIX}${projectId}`, JSON.stringify(starters))
        } catch {}
      }
      return starters
    }
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      const map = new Map<string, ProjectMediaItem>()
      // 1. Load official starter items for this specific project only
      for (const item of starters) {
        map.set(item.id, { ...item, projectId })
      }
      // 2. Load stored items, strictly checking project ownership
      let needsCleanupWrite = false
      for (const item of parsed) {
        if (!item || !item.id || !item.url) {
          needsCleanupWrite = true
          continue
        }
        if (item.url.startsWith('/uploads/ref-17909274319')) {
          needsCleanupWrite = true
          continue
        }

        // Project isolation guard:
        // A) If not proj-earth-reborn, reject Earth Reborn episode starter frames/videos
        if (projectId !== 'proj-earth-reborn') {
          if (
            item.id.startsWith('bunny-frame-') ||
            item.id.startsWith('bunny-video-') ||
            item.url.includes('/earth-reborn/episodes/')
          ) {
            needsCleanupWrite = true
            continue
          }
        }
        // B) If not proj-default-studio, reject Main Studio starter demo showcase items (bunny-gen-1..7)
        if (projectId !== 'proj-default-studio') {
          if (item.id.startsWith('bunny-gen-')) {
            needsCleanupWrite = true
            continue
          }
        }
        // C) Strict Project Isolation: Only load items that explicitly belong to this projectId
        if (item.projectId !== projectId) {
          needsCleanupWrite = true
          continue
        }

        map.set(item.id, item)
      }
      const merged = Array.from(map.values())
      if (needsCleanupWrite || merged.length !== parsed.length) {
        try {
          localStorage.setItem(`${MEDIA_STORAGE_PREFIX}${projectId}`, JSON.stringify(merged))
        } catch (saveErr) {
          console.warn(`Storage refresh notice for project ${projectId}:`, saveErr)
        }
      }
      return merged
    }
  } catch (e) {
    console.error(`Failed to load media for project ${projectId}:`, e)
  }
  return starters
}

export function saveProjectMediaToStorage(projectId: string, items: ProjectMediaItem[]) {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(`${MEDIA_STORAGE_PREFIX}${projectId}`, JSON.stringify(items))
  } catch (e) {
    console.error(`Failed to save media for project ${projectId}:`, e)
    // If quota exceeded, sanitize large inline data URLs (>50KB) so project items are not lost
    try {
      const sanitized = items.map((item) => {
        if (item.url && item.url.startsWith('data:') && item.url.length > 50000) {
          return { ...item, url: '' }
        }
        return item
      })
      localStorage.setItem(`${MEDIA_STORAGE_PREFIX}${projectId}`, JSON.stringify(sanitized))
    } catch (fallbackErr) {
      console.error(`Fallback save also failed for project ${projectId}:`, fallbackErr)
    }
  }
}

export function addProjectMediaItems(projectId: string, itemsToAdd: ProjectMediaItem[]): ProjectMediaItem[] {
  if (!itemsToAdd || itemsToAdd.length === 0) return loadProjectMediaFromStorage(projectId)
  const current = loadProjectMediaFromStorage(projectId)
  let updated = [...current]
  for (const item of itemsToAdd) {
    const itemWithProj = { ...item, projectId }
    const existingIdx = updated.findIndex((m) => m.id === itemWithProj.id || (m.url && m.url === itemWithProj.url))
    if (existingIdx >= 0) {
      updated[existingIdx] = { ...updated[existingIdx], ...itemWithProj }
    } else {
      updated = [itemWithProj, ...updated]
    }
  }
  saveProjectMediaToStorage(projectId, updated)
  return updated
}

export function addProjectMediaItem(item: ProjectMediaItem): ProjectMediaItem[] {
  return addProjectMediaItems(item.projectId, [item])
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
    return DEFAULT_PROJECT_FOLDERS[projectId] || []
  }
  try {
    const raw = localStorage.getItem(`${FOLDERS_STORAGE_PREFIX}${projectId}`)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed
    }
  } catch (e) {
    console.error(`Failed to load folders for project ${projectId}:`, e)
  }
  const defaults = DEFAULT_PROJECT_FOLDERS[projectId] || []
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
  mode?: 'image' | 'video' | 'chat' | 'agent'
}

const SAVED_CHATS_STORAGE_KEY = 'gemini_studio_saved_chats_v1'

export function loadSavedChatsFromStorage(projectId?: string): LocalSavedChat[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(SAVED_CHATS_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const normalized: LocalSavedChat[] = parsed.map((c) => ({
      ...c,
      projectId: c.projectId || DEFAULT_PROJECTS[0].id,
    }))
    if (projectId) {
      return normalized.filter((c) => c.projectId === projectId)
    }
    return normalized
  } catch {
    return []
  }
}

export function saveLocalChatSummary(chat: LocalSavedChat): LocalSavedChat[] {
  if (typeof window === 'undefined') return []
  try {
    const existing = loadSavedChatsFromStorage()
    const filtered = existing.filter((c) => c.chatId !== chat.chatId)
    const updated = [{ ...chat, updatedAt: Date.now() }, ...filtered].slice(0, 100)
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
    const updated = existing.map((c) =>
      c.chatId === chatId ? { ...c, title: newTitle.trim() || c.title, updatedAt: Date.now() } : c
    )
    localStorage.setItem(SAVED_CHATS_STORAGE_KEY, JSON.stringify(updated))
    return updated
  } catch {
    return []
  }
}
