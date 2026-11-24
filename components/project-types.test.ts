import { describe, expect, test, beforeEach } from 'bun:test'
import {
  loadProjectMediaFromStorage,
  saveProjectMediaToStorage,
  addProjectMediaItem,
  addProjectMediaItems,
  deleteProjectMediaItem,
  updateProjectMediaItem,
  loadSavedChatsFromStorage,
  saveLocalChatSummary,
  type ProjectMediaItem,
  type LocalSavedChat,
} from './project-types'

// Mock browser localStorage for bun test environment
const mockStorage: Record<string, string> = {}
;(globalThis as any).localStorage = {
  getItem: (key: string) => mockStorage[key] ?? null,
  setItem: (key: string, value: string) => {
    mockStorage[key] = value
  },
  removeItem: (key: string) => {
    delete mockStorage[key]
  },
  clear: () => {
    for (const k of Object.keys(mockStorage)) delete mockStorage[k]
  },
}
;(globalThis as any).window = globalThis

describe('project-types media storage & asset persistence', () => {
  beforeEach(() => {
    globalThis.localStorage.clear()
  })

  test('imported asset with Bunny uploads CDN URL persists across loads in proj-earth-reborn', () => {
    const asset: ProjectMediaItem = {
      id: 'media-upload-test-123',
      projectId: 'proj-earth-reborn',
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/gemini/uploads/2026/10/13/1791234567-character_v1.png',
      name: 'Character V1',
      prompt: 'Imported file Character V1',
      modelId: 'upload',
      modelName: 'User Upload',
      folder: 'Characters',
      createdAt: Date.now(),
    }

    addProjectMediaItem(asset)

    // Reload from storage as happens on page refresh or project switch
    const reloaded = loadProjectMediaFromStorage('proj-earth-reborn')
    const found = reloaded.find((item) => item.id === 'media-upload-test-123')

    expect(found).toBeDefined()
    expect(found?.name).toBe('Character V1')
    expect(found?.url).toBe(asset.url)
    expect(found?.folder).toBe('Characters')
  })

  test('generated asset with Bunny generated CDN URL persists in proj-earth-reborn', () => {
    const asset: ProjectMediaItem = {
      id: 'media-gen-take-1',
      projectId: 'proj-earth-reborn',
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/gemini/generated/2026/10/13/1791234567-gen.png',
      name: 'Cinematic Take 1',
      prompt: 'Cinematic scene',
      modelId: 'gemini-3.1-flash-image',
      modelName: 'Gemini 3.1 Flash Image',
      createdAt: Date.now(),
    }

    addProjectMediaItem(asset)

    const reloaded = loadProjectMediaFromStorage('proj-earth-reborn')
    const found = reloaded.find((item) => item.id === 'media-gen-take-1')

    expect(found).toBeDefined()
    expect(found?.name).toBe('Cinematic Take 1')
  })

  test('custom project retains its imported assets without interference from starter templates', () => {
    const customProjId = 'proj-custom-999'
    const asset: ProjectMediaItem = {
      id: 'media-upload-custom-1',
      projectId: customProjId,
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/gemini/uploads/2026/10/13/logo.png',
      name: 'Project Logo',
      prompt: 'Logo asset',
      modelId: 'upload',
      modelName: 'User Upload',
      createdAt: Date.now(),
    }

    addProjectMediaItem(asset)

    const reloaded = loadProjectMediaFromStorage(customProjId)
    expect(reloaded.length).toBe(1)
    expect(reloaded[0].id).toBe('media-upload-custom-1')

    // Ensure Earth Reborn starter items do not leak into custom project
    expect(reloaded.some((m) => m.id.startsWith('bunny-frame-'))).toBe(false)
    // Ensure Default Studio starter items do not leak into custom project
    expect(reloaded.some((m) => m.id.startsWith('bunny-gen-'))).toBe(false)
  })

  test('batch asset import via addProjectMediaItems saves all items atomically', () => {
    const items: ProjectMediaItem[] = [
      {
        id: 'batch-1',
        projectId: 'proj-earth-reborn',
        kind: 'image',
        url: 'https://gemini-ideas.b-cdn.net/gemini/uploads/2026/10/13/asset-1.png',
        name: 'Asset 1',
        createdAt: 100,
      },
      {
        id: 'batch-2',
        projectId: 'proj-earth-reborn',
        kind: 'video',
        url: 'https://gemini-ideas.b-cdn.net/gemini/uploads/2026/10/13/asset-2.mp4',
        name: 'Asset 2',
        createdAt: 200,
      },
    ]

    addProjectMediaItems('proj-earth-reborn', items)

    const reloaded = loadProjectMediaFromStorage('proj-earth-reborn')
    expect(reloaded.some((m) => m.id === 'batch-1')).toBe(true)
    expect(reloaded.some((m) => m.id === 'batch-2')).toBe(true)
  })

  test('updating and deleting project media updates storage correctly', () => {
    const asset: ProjectMediaItem = {
      id: 'media-update-test',
      projectId: 'proj-earth-reborn',
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/gemini/uploads/2026/10/13/update.png',
      name: 'Before Update',
      folder: 'Old Folder',
      createdAt: 500,
    }

    addProjectMediaItem(asset)
    updateProjectMediaItem('proj-earth-reborn', 'media-update-test', {
      name: 'After Update',
      folder: 'New Folder',
    })

    let reloaded = loadProjectMediaFromStorage('proj-earth-reborn')
    let found = reloaded.find((m) => m.id === 'media-update-test')
    expect(found?.name).toBe('After Update')
    expect(found?.folder).toBe('New Folder')

    deleteProjectMediaItem('proj-earth-reborn', 'media-update-test')
    reloaded = loadProjectMediaFromStorage('proj-earth-reborn')
    found = reloaded.find((m) => m.id === 'media-update-test')
    expect(found).toBeUndefined()
  })

  test('strict project isolation: assets in Project A never leak into Project B', () => {
    const projA = 'proj-alpha'
    const projB = 'proj-beta'

    addProjectMediaItem({
      id: 'asset-a-1',
      projectId: projA,
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/gemini/uploads/alpha-img.png',
      name: 'Alpha Asset',
      createdAt: Date.now(),
    })

    addProjectMediaItem({
      id: 'asset-b-1',
      projectId: projB,
      kind: 'video',
      url: 'https://gemini-ideas.b-cdn.net/gemini/uploads/beta-vid.mp4',
      name: 'Beta Asset',
      createdAt: Date.now(),
    })

    const mediaA = loadProjectMediaFromStorage(projA)
    const mediaB = loadProjectMediaFromStorage(projB)

    // Project Alpha contains only its own assets
    expect(mediaA.some((m) => m.id === 'asset-a-1')).toBe(true)
    expect(mediaA.some((m) => m.id === 'asset-b-1')).toBe(false)

    // Project Beta contains only its own assets
    expect(mediaB.some((m) => m.id === 'asset-b-1')).toBe(true)
    expect(mediaB.some((m) => m.id === 'asset-a-1')).toBe(false)
  })

  test('loadProjectMediaFromStorage rejects items belonging to another project', () => {
    const projTarget = 'proj-gamma'
    // Simulate corrupted storage entry where an item from another project was stored
    mockStorage[`gemini_studio_project_media_${projTarget}`] = JSON.stringify([
      {
        id: 'valid-gamma',
        projectId: projTarget,
        kind: 'image',
        url: 'https://cdn.example.com/gamma.png',
      },
      {
        id: 'foreign-item',
        projectId: 'proj-other',
        kind: 'image',
        url: 'https://cdn.example.com/other.png',
      },
    ])

    const loaded = loadProjectMediaFromStorage(projTarget)
    expect(loaded.some((m) => m.id === 'valid-gamma')).toBe(true)
    expect(loaded.some((m) => m.id === 'foreign-item')).toBe(false)
  })

  test('loadSavedChatsFromStorage returns only chats belonging to the specified project', () => {
    const chatProjectA: LocalSavedChat = {
      chatId: 'chat-proj-a-1',
      title: 'Earth Reborn Script Scene 1',
      modelId: 'gemini-3.1-flash-image',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messageCount: 5,
      projectId: 'proj-earth-reborn',
    }

    const chatProjectB: LocalSavedChat = {
      chatId: 'chat-proj-b-1',
      title: 'Cyberpunk Drone Chase Scene',
      modelId: 'gemini-omni-1.1-flash-preview',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messageCount: 3,
      projectId: 'proj-cyberpunk',
    }

    saveLocalChatSummary(chatProjectA)
    saveLocalChatSummary(chatProjectB)

    // Load Project A chats only
    const chatsA = loadSavedChatsFromStorage('proj-earth-reborn')
    expect(chatsA.length).toBe(1)
    expect(chatsA[0].chatId).toBe('chat-proj-a-1')
    expect(chatsA[0].projectId).toBe('proj-earth-reborn')

    // Load Project B chats only
    const chatsB = loadSavedChatsFromStorage('proj-cyberpunk')
    expect(chatsB.length).toBe(1)
    expect(chatsB[0].chatId).toBe('chat-proj-b-1')
    expect(chatsB[0].projectId).toBe('proj-cyberpunk')

    // Unscoped legacy chat is normalized to default project and never appears in Project B
    mockStorage['gemini_studio_saved_chats_v1'] = JSON.stringify([
      {
        chatId: 'legacy-chat-unscoped',
        title: 'Old chat before scoping',
        modelId: 'gemini-3.1-flash-image',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        messageCount: 2,
      },
      chatProjectB,
    ])

    const reloadedB = loadSavedChatsFromStorage('proj-cyberpunk')
    expect(reloadedB.some((c) => c.chatId === 'legacy-chat-unscoped')).toBe(false)
    expect(reloadedB.some((c) => c.chatId === 'chat-proj-b-1')).toBe(true)
  })

  test('starter projects preserve existing Episode 1 videos and include new Gemini Omni 1.2 Flash showcase videos', () => {
    const earthRebornMedia = loadProjectMediaFromStorage('proj-earth-reborn')
    const defaultStudioMedia = loadProjectMediaFromStorage('proj-default-studio')

    // Existing Episode 1 Omni 1.1 videos remain intact
    expect(earthRebornMedia.some((m) => m.id === 'bunny-video-S1-A' && m.modelId === 'gemini-omni-1.1-flash-preview')).toBe(true)
    expect(earthRebornMedia.some((m) => m.id === 'bunny-video-S7-B' && m.modelId === 'gemini-omni-1.1-flash-preview')).toBe(true)

    // New Gemini Omni 1.2 Flash showcase videos from the docs are present in both starter projects
    const omni12ErIds = [
      'omni-1-2-video-misty-mountains-er',
      'omni-1-2-video-keyframe-interpolation-er',
      'omni-1-2-video-scene-extension-base-er',
      'omni-1-2-video-scene-extension-extended-er',
      'omni-1-2-video-traveler-extension-er',
    ]
    for (const id of omni12ErIds) {
      expect(earthRebornMedia.some((m) => m.id === id && m.modelId === 'gemini-omni-1.2-flash')).toBe(true)
    }

    expect(defaultStudioMedia.some((m) => m.id === 'omni-1-2-video-misty-mountains-ds' && m.modelId === 'gemini-omni-1.2-flash')).toBe(true)
    expect(defaultStudioMedia.some((m) => m.id === 'omni-1-2-video-traveler-extension-ds' && m.modelId === 'gemini-omni-1.2-flash')).toBe(true)
  })
})
