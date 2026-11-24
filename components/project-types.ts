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
  'proj-earth-reborn': ['Characters', 'Environments', 'Vessels', 'Scene Sequences', 'Omni 1.2 Showcase'],
  'proj-default-studio': ['Characters', 'Concept Art', 'Storyboards', 'R&D Experiments', 'Omni 1.2 Showcase'],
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
    // --- 13 Episode 1 Keyframes (Bunny Storage) ---
    {
      id: 'bunny-frame-H1',
      projectId: 'proj-earth-reborn',
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/frames/H1.png',
      name: 'Earth Orbit Beam Impact H1',
      prompt: 'Earth seen from deep space at the first instant of impact. One colossal beam of pale cold cyan-white light contacts upper landmass.',
      modelId: 'gemini-3-pro-image',
      modelName: 'Gemini 3 Pro Image',
      aspectRatio: '16:9',
      resolution: '4K',
      tag: 'H1',
      folder: 'Environments',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-frame-S1-A',
      projectId: 'proj-earth-reborn',
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/frames/S1-A.png',
      name: 'Mothership Hull S1-A',
      prompt: 'Colossal matte near-black armoured hull of the Dominion mothership, concentric pale cyan energy rings glowing on underside.',
      modelId: 'gemini-3.1-flash-image',
      modelName: 'Gemini 3.1 Flash Image',
      aspectRatio: '16:9',
      resolution: '2K',
      tag: 'S1_A',
      folder: 'Vessels',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-frame-S2-A',
      projectId: 'proj-earth-reborn',
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/frames/S2-A.png',
      name: 'Megacity Canyon Stillness S2-A',
      prompt: 'Street level canyon of glass towers looking straight up at matte black underside of Dominion mothership aperture glowing pale cyan.',
      modelId: 'gemini-3.1-flash-image',
      modelName: 'Gemini 3.1 Flash Image',
      aspectRatio: '16:9',
      resolution: '2K',
      tag: 'S2_A',
      folder: 'Environments',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-frame-S2-B',
      projectId: 'proj-earth-reborn',
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/frames/S2-B.png',
      name: 'Boulevard Low Angle S2-B',
      prompt: 'Low angle boulevard perspective beneath towering megastructures as warning sirens echo through empty plaza.',
      modelId: 'gemini-3.1-flash-image',
      modelName: 'Gemini 3.1 Flash Image',
      aspectRatio: '16:9',
      resolution: '2K',
      tag: 'S2_B',
      folder: 'Environments',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-frame-S3-A',
      projectId: 'proj-earth-reborn',
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/frames/S3-A.png',
      name: 'Atmospheric Shockwave S3-A',
      prompt: 'Shockwave expands outward through lower atmosphere, vaporizing condensation rings above skyline.',
      modelId: 'gemini-3.1-flash-image',
      modelName: 'Gemini 3.1 Flash Image',
      aspectRatio: '16:9',
      resolution: '2K',
      tag: 'S3_A',
      folder: 'Scene Sequences',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-frame-S3-B',
      projectId: 'proj-earth-reborn',
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/frames/S3-B.png',
      name: 'Planetary Debris S3-B',
      prompt: 'Debris and atmospheric displacement spreading across planetary curve as mothership holds stationary orbit.',
      modelId: 'gemini-3.1-flash-image',
      modelName: 'Gemini 3.1 Flash Image',
      aspectRatio: '16:9',
      resolution: '2K',
      tag: 'S3_B',
      folder: 'Scene Sequences',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-frame-S4-A',
      projectId: 'proj-earth-reborn',
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/frames/S4-A.png',
      name: 'Skybridge Crowd Evacuation S4-A',
      prompt: 'Civilians on lower pedestrian sky-bridges staring in stunned silence at the looming silhouette.',
      modelId: 'gemini-3.1-flash-image',
      modelName: 'Gemini 3.1 Flash Image',
      aspectRatio: '16:9',
      resolution: '2K',
      tag: 'S4_A',
      folder: 'Characters',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-frame-S4-B',
      projectId: 'proj-earth-reborn',
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/frames/S4-B.png',
      name: 'Shattered Glass Reflection S4-B',
      prompt: 'Shattered reflective glass panels reflecting the pulsating cyan reactor rings overhead.',
      modelId: 'gemini-3.1-flash-image',
      modelName: 'Gemini 3.1 Flash Image',
      aspectRatio: '16:9',
      resolution: '2K',
      tag: 'S4_B',
      folder: 'Scene Sequences',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-frame-S5-A',
      projectId: 'proj-earth-reborn',
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/frames/S5-A.png',
      name: 'Dominion Fleet Formation S5-A',
      prompt: 'Dominion vanguard attack wings deploying in diamond formation against darkened stratosphere.',
      modelId: 'gemini-3.1-flash-image',
      modelName: 'Gemini 3.1 Flash Image',
      aspectRatio: '16:9',
      resolution: '2K',
      tag: 'S5_A',
      folder: 'Vessels',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-frame-S6-A',
      projectId: 'proj-earth-reborn',
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/frames/S6-A.png',
      name: 'Dropships Deploying Units S6-A',
      prompt: 'Drop pods descending rapidly through burning horizon, decelerating with pulse repulsors.',
      modelId: 'gemini-3.1-flash-image',
      modelName: 'Gemini 3.1 Flash Image',
      aspectRatio: '16:9',
      resolution: '2K',
      tag: 'S6_A',
      folder: 'Vessels',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-frame-S6-B',
      projectId: 'proj-earth-reborn',
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/frames/S6-B.png',
      name: 'Ground Defense Activation S6-B',
      prompt: 'Ground defense anti-orbital turrets charging power capacitors across defense perimeter.',
      modelId: 'gemini-3.1-flash-image',
      modelName: 'Gemini 3.1 Flash Image',
      aspectRatio: '16:9',
      resolution: '2K',
      tag: 'S6_B',
      folder: 'Scene Sequences',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-frame-S7-A',
      projectId: 'proj-earth-reborn',
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/frames/S7-A.png',
      name: 'Xerath Hologram Projection S7-A',
      prompt: 'Holographic broadcast of High Warlord Xerath projecting across the burning night sky.',
      modelId: 'gemini-3.1-flash-image',
      modelName: 'Gemini 3.1 Flash Image',
      aspectRatio: '16:9',
      resolution: '2K',
      tag: 'S7_A',
      folder: 'Characters',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-frame-S7-B',
      projectId: 'proj-earth-reborn',
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/frames/S7-B.png',
      name: 'Red Dawn Horizon S7-B',
      prompt: 'Final dawn silhouette over ruined metropolis as red smoke drifts into high atmosphere.',
      modelId: 'gemini-3.1-flash-image',
      modelName: 'Gemini 3.1 Flash Image',
      aspectRatio: '16:9',
      resolution: '2K',
      tag: 'S7_B',
      folder: 'Environments',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },

    // --- 15 Episode 1 Cinematic Videos (Bunny Storage) ---
    {
      id: 'bunny-video-H1',
      projectId: 'proj-earth-reborn',
      kind: 'video',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/videos/H1.mp4',
      name: 'Orbital Beam Strike H1',
      prompt: 'In a single continuous shot, colossal pale cyan energy beam strikes upper landmass of Earth from deep space. Shockwave expands through cloud layers.',
      modelId: 'gemini-omni-1.1-flash-preview',
      modelName: 'Gemini Omni Flash 1.1',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '4s',
      tag: 'H1',
      folder: 'Scene Sequences',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-video-S1-A',
      projectId: 'proj-earth-reborn',
      kind: 'video',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/videos/S1-A.mp4',
      name: 'Atmosphere Penetration S1-A',
      prompt: 'Mothership breaks through cloud barrier with pale glowing rings, slow camera push.',
      modelId: 'gemini-omni-1.1-flash-preview',
      modelName: 'Gemini Omni Flash 1.1',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '5s',
      tag: 'S1_A',
      folder: 'Scene Sequences',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-video-S1-B',
      projectId: 'proj-earth-reborn',
      kind: 'video',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/videos/S1-B.mp4',
      name: 'Dominion Fleet Descent S1-B',
      prompt: 'Vanguard fleet entering atmosphere in diamond formation, roaring sonic trails.',
      modelId: 'gemini-omni-1.1-flash-preview',
      modelName: 'Gemini Omni Flash 1.1',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '6s',
      tag: 'S1_B',
      folder: 'Scene Sequences',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-video-S2-A',
      projectId: 'proj-earth-reborn',
      kind: 'video',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/videos/S2-A.mp4',
      name: 'Megacity Stillness S2-A',
      prompt: 'Street level canyon of glass towers looking straight up at matte black underside of Dominion mothership aperture glowing pale cyan.',
      modelId: 'gemini-omni-1.1-flash-preview',
      modelName: 'Gemini Omni Flash 1.1',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '5s',
      tag: 'S2_A',
      folder: 'Scene Sequences',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-video-S2-B',
      projectId: 'proj-earth-reborn',
      kind: 'video',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/videos/S2-B.mp4',
      name: 'Siren Echo Boulevard S2-B',
      prompt: 'Low angle perspective beneath towering megastructures as warning sirens echo through empty plaza.',
      modelId: 'gemini-omni-1.1-flash-preview',
      modelName: 'Gemini Omni Flash 1.1',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '4s',
      tag: 'S2_B',
      folder: 'Scene Sequences',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-video-S3-A',
      projectId: 'proj-earth-reborn',
      kind: 'video',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/videos/S3-A.mp4',
      name: 'Dominion Landing Shockwave S3-A',
      prompt: 'Shockwave expands outward through lower atmosphere, vaporizing condensation rings above skyline.',
      modelId: 'gemini-omni-1.1-flash-preview',
      modelName: 'Gemini Omni Flash 1.1',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '5s',
      tag: 'S3_A',
      folder: 'Scene Sequences',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-video-S3-B',
      projectId: 'proj-earth-reborn',
      kind: 'video',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/videos/S3-B.mp4',
      name: 'Shockwave Expansion S3-B',
      prompt: 'Debris and atmospheric displacement spreading across planetary curve as mothership holds stationary orbit.',
      modelId: 'gemini-omni-1.1-flash-preview',
      modelName: 'Gemini Omni Flash 1.1',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '4s',
      tag: 'S3_B',
      folder: 'Scene Sequences',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-video-S4-A',
      projectId: 'proj-earth-reborn',
      kind: 'video',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/videos/S4-A.mp4',
      name: 'Boulevard Evacuation Rush S4-A',
      prompt: 'Pedestrian panic on elevated highways as massive shadows engulf the metropolis.',
      modelId: 'gemini-omni-1.1-flash-preview',
      modelName: 'Gemini Omni Flash 1.1',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '4s',
      tag: 'S4_A',
      folder: 'Scene Sequences',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-video-S4-B',
      projectId: 'proj-earth-reborn',
      kind: 'video',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/videos/S4-B.mp4',
      name: 'Tower Collapse Shockwave S4-B',
      prompt: 'High-rise glass facade shattering simultaneously from subsonic acoustic pulse.',
      modelId: 'gemini-omni-1.1-flash-preview',
      modelName: 'Gemini Omni Flash 1.1',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '5s',
      tag: 'S4_B',
      folder: 'Scene Sequences',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-video-S5-A',
      projectId: 'proj-earth-reborn',
      kind: 'video',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/videos/S5-A.mp4',
      name: 'Fleet Hovering Formation S5-A',
      prompt: 'Hundreds of heavy support craft stationary above skyscrapers, cyan searchlights scanning streets.',
      modelId: 'gemini-omni-1.1-flash-preview',
      modelName: 'Gemini Omni Flash 1.1',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '5s',
      tag: 'S5_A',
      folder: 'Scene Sequences',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-video-S5-B',
      projectId: 'proj-earth-reborn',
      kind: 'video',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/videos/S5-B.mp4',
      name: 'Aerial Energy Dispersion S5-B',
      prompt: 'Electromagnetic shield pulse ripples across city skyline, silencing communications grid.',
      modelId: 'gemini-omni-1.1-flash-preview',
      modelName: 'Gemini Omni Flash 1.1',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '6s',
      tag: 'S5_B',
      folder: 'Scene Sequences',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-video-S6-A',
      projectId: 'proj-earth-reborn',
      kind: 'video',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/videos/S6-A.mp4',
      name: 'Dropships Deploying Armoured Units S6-A',
      prompt: 'Heavy dropships landing on plazas, mechanized infantry disembarking in synchronized unison.',
      modelId: 'gemini-omni-1.1-flash-preview',
      modelName: 'Gemini Omni Flash 1.1',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '4s',
      tag: 'S6_A',
      folder: 'Scene Sequences',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-video-S6-B',
      projectId: 'proj-earth-reborn',
      kind: 'video',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/videos/S6-B.mp4',
      name: 'Defence Battery Intercept Strike S6-B',
      prompt: 'Terran defense kinetic artillery batteries returning fire into the underbelly aperture.',
      modelId: 'gemini-omni-1.1-flash-preview',
      modelName: 'Gemini Omni Flash 1.1',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '4s',
      tag: 'S6_B',
      folder: 'Scene Sequences',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-video-S7-A',
      projectId: 'proj-earth-reborn',
      kind: 'video',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/videos/S7-A.mp4',
      name: 'Warlord Xerath Demands Surrender S7-A',
      prompt: 'Colossal glowing holographic avatar of High Warlord Xerath looms over the metropolis giving ultimatum.',
      modelId: 'gemini-omni-1.1-flash-preview',
      modelName: 'Gemini Omni Flash 1.1',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '5s',
      tag: 'S7_A',
      folder: 'Scene Sequences',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },
    {
      id: 'bunny-video-S7-B',
      projectId: 'proj-earth-reborn',
      kind: 'video',
      url: 'https://gemini-ideas.b-cdn.net/earth-reborn/episodes/ep-01/videos/S7-B.mp4',
      name: 'Epilogue Red Dawn Smoke Trail S7-B',
      prompt: 'Slow tracking wide shot pulling back from burning skyline as dawn sun breaks through smoke.',
      modelId: 'gemini-omni-1.1-flash-preview',
      modelName: 'Gemini Omni Flash 1.1',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '5s',
      tag: 'S7_B',
      folder: 'Scene Sequences',
      storageProvider: 'bunny',
      createdAt: 1774000000000,
    },

    // --- Gemini Omni 1.2 Flash Official Docs Showcase Videos ---
    {
      id: 'omni-1-2-video-misty-mountains-er',
      projectId: 'proj-earth-reborn',
      kind: 'video',
      url: 'https://storage.googleapis.com/generativeai-downloads/videos/omni_misty_mountains_1080p.mp4',
      name: 'Omni 1.2 · Misty Mountains Sunrise (1080p)',
      prompt: 'A drone shot of a mountain landscape at sunrise.',
      modelId: 'gemini-omni-1.2-flash',
      modelName: 'Gemini Omni 1.2 Flash',
      aspectRatio: '16:9',
      resolution: '1080p',
      duration: '10s',
      tag: 'OMNI_MISTY_MOUNTAINS',
      folder: 'Omni 1.2 Showcase',
      storageProvider: 'google-gcs',
      createdAt: 1791500000001,
    },
    {
      id: 'omni-1-2-video-keyframe-interpolation-er',
      projectId: 'proj-earth-reborn',
      kind: 'video',
      url: 'https://storage.googleapis.com/generativeai-downloads/videos/omni_keyframe_interpolation.mp4',
      name: 'Omni 1.2 · First & Last Frame Interpolation',
      prompt: 'A smooth cinematic transition from a lush green forest at sunrise to a snowy forest under a starry night sky.',
      modelId: 'gemini-omni-1.2-flash',
      modelName: 'Gemini Omni 1.2 Flash',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '10s',
      tag: 'OMNI_INTERPOLATION',
      folder: 'Omni 1.2 Showcase',
      storageProvider: 'google-gcs',
      createdAt: 1791500000002,
    },
    {
      id: 'omni-1-2-video-scene-extension-base-er',
      projectId: 'proj-earth-reborn',
      kind: 'video',
      url: 'https://storage.googleapis.com/generativeai-downloads/videos/omni_scene_extension_base.mp4',
      name: 'Omni 1.2 · Scene Extension (Base Clip)',
      prompt: 'Base cinematic scene before multi-turn extension with Gemini Omni 1.2 Flash.',
      modelId: 'gemini-omni-1.2-flash',
      modelName: 'Gemini Omni 1.2 Flash',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '10s',
      tag: 'OMNI_EXTEND_BASE',
      folder: 'Omni 1.2 Showcase',
      storageProvider: 'google-gcs',
      createdAt: 1791500000003,
    },
    {
      id: 'omni-1-2-video-scene-extension-extended-er',
      projectId: 'proj-earth-reborn',
      kind: 'video',
      url: 'https://storage.googleapis.com/generativeai-downloads/videos/omni_scene_extension_extended.mp4',
      name: 'Omni 1.2 · Scene Extension (+10s Extended)',
      prompt: 'Continue the scene seamlessly using the final 10 seconds of context.',
      modelId: 'gemini-omni-1.2-flash',
      modelName: 'Gemini Omni 1.2 Flash',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '20s',
      tag: 'OMNI_EXTEND_RESULT',
      folder: 'Omni 1.2 Showcase',
      storageProvider: 'google-gcs',
      createdAt: 1791500000004,
    },
    {
      id: 'omni-1-2-video-traveler-extension-er',
      projectId: 'proj-earth-reborn',
      kind: 'video',
      url: 'https://storage.googleapis.com/generativeai-downloads/videos/omni_traveler_extension.mp4',
      name: 'Omni 1.2 · Extending with Reference Character',
      prompt: 'Extend this video: have the character shown in the reference image enter the scene and wave.',
      modelId: 'gemini-omni-1.2-flash',
      modelName: 'Gemini Omni 1.2 Flash',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '15s',
      tag: 'OMNI_TRAVELER_EXTEND',
      folder: 'Omni 1.2 Showcase',
      storageProvider: 'google-gcs',
      createdAt: 1791500000005,
    },
  ],

  'proj-default-studio': [
    // --- 7 Generated Visuals from Bunny CDN ---
    {
      id: 'bunny-gen-1',
      projectId: 'proj-default-studio',
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/gemini/generated/2026/10/02/1790926519118-f2659c68-b519-4a79-b10b-14f310054573.png',
      name: 'Gemini Synthesized Concept Take 1',
      prompt: 'High fidelity cinematic conceptual render generated via Gemini and hosted on Bunny Storage CDN.',
      modelId: 'gemini-3.1-flash-image',
      modelName: 'Gemini 3.1 Flash Image',
      aspectRatio: '1:1',
      resolution: '1K',
      folder: 'R&D Experiments',
      storageProvider: 'bunny',
      createdAt: 1790926519118,
    },
    {
      id: 'bunny-gen-2',
      projectId: 'proj-default-studio',
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/gemini/generated/2026/10/02/1790926963089-1f35d52e-0fd1-41f1-9ac4-c3be29c8ca6d.png',
      name: 'Gemini Synthesized Concept Take 2',
      prompt: 'Detailed character style reference synthesized via Google Gemini Studio.',
      modelId: 'gemini-3.1-flash-image',
      modelName: 'Gemini 3.1 Flash Image',
      aspectRatio: '1:1',
      resolution: '1K',
      folder: 'R&D Experiments',
      storageProvider: 'bunny',
      createdAt: 1790926963089,
    },
    {
      id: 'bunny-gen-3',
      projectId: 'proj-default-studio',
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/gemini/generated/2026/10/03/1791047160614-cbc7d91d-3c02-4419-bca5-e618d935f097.png',
      name: 'Gemini Visual Study Take 3',
      prompt: 'Photorealistic atmospheric rendering generated through Vertex AI.',
      modelId: 'gemini-3.1-flash-image',
      modelName: 'Gemini 3.1 Flash Image',
      aspectRatio: '1:1',
      resolution: '1K',
      folder: 'Concept Art',
      storageProvider: 'bunny',
      createdAt: 1791047160614,
    },
    {
      id: 'bunny-gen-4',
      projectId: 'proj-default-studio',
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/gemini/generated/2026/10/03/1791047324832-234d6346-2c6f-468c-a680-1b8e372b3d68.png',
      name: 'Gemini Visual Study Take 4',
      prompt: 'Ultra-crisp composition asset saved directly to Bunny CDN storage.',
      modelId: 'gemini-3.1-flash-image',
      modelName: 'Gemini 3.1 Flash Image',
      aspectRatio: '1:1',
      resolution: '1K',
      folder: 'Concept Art',
      storageProvider: 'bunny',
      createdAt: 1791047324832,
    },
    {
      id: 'bunny-gen-5',
      projectId: 'proj-default-studio',
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/gemini/generated/2026/10/03/1791047373804-2a32351d-f105-4afb-b4e0-aec72dfbb2d6.png',
      name: 'Gemini Visual Study Take 5',
      prompt: 'Dynamic lighting study rendered via Gemini 3.1 Flash Image.',
      modelId: 'gemini-3.1-flash-image',
      modelName: 'Gemini 3.1 Flash Image',
      aspectRatio: '1:1',
      resolution: '1K',
      folder: 'Storyboards',
      storageProvider: 'bunny',
      createdAt: 1791047373804,
    },
    {
      id: 'bunny-gen-6',
      projectId: 'proj-default-studio',
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/gemini/generated/2026/10/03/1791047452209-4988292f-6445-42a7-bd09-604051bf3ab8.png',
      name: 'Gemini Visual Study Take 6',
      prompt: 'High dynamic range cinematic visual study hosted on Bunny CDN.',
      modelId: 'gemini-3.1-flash-image',
      modelName: 'Gemini 3.1 Flash Image',
      aspectRatio: '1:1',
      resolution: '1K',
      folder: 'Storyboards',
      storageProvider: 'bunny',
      createdAt: 1791047452209,
    },
    {
      id: 'bunny-gen-7',
      projectId: 'proj-default-studio',
      kind: 'image',
      url: 'https://gemini-ideas.b-cdn.net/gemini/generated/2026/10/03/1791049745181-1e5d6feb-bd12-42b0-8dfd-0c12c41ca195.png',
      name: 'Gemini Visual Study Take 7',
      prompt: 'Sci-fi worldbuilding environment asset synthesized and archived in Bunny.',
      modelId: 'gemini-3.1-flash-image',
      modelName: 'Gemini 3.1 Flash Image',
      aspectRatio: '1:1',
      resolution: '1K',
      folder: 'R&D Experiments',
      storageProvider: 'bunny',
      createdAt: 1791049745181,
    },

    // --- Gemini Omni 1.2 Flash Official Docs Showcase Videos ---
    {
      id: 'omni-1-2-video-misty-mountains-ds',
      projectId: 'proj-default-studio',
      kind: 'video',
      url: 'https://storage.googleapis.com/generativeai-downloads/videos/omni_misty_mountains_1080p.mp4',
      name: 'Omni 1.2 · Misty Mountains Sunrise (1080p)',
      prompt: 'A drone shot of a mountain landscape at sunrise.',
      modelId: 'gemini-omni-1.2-flash',
      modelName: 'Gemini Omni 1.2 Flash',
      aspectRatio: '16:9',
      resolution: '1080p',
      duration: '10s',
      tag: 'OMNI_MISTY_MOUNTAINS',
      folder: 'Omni 1.2 Showcase',
      storageProvider: 'google-gcs',
      createdAt: 1791500000001,
    },
    {
      id: 'omni-1-2-video-keyframe-interpolation-ds',
      projectId: 'proj-default-studio',
      kind: 'video',
      url: 'https://storage.googleapis.com/generativeai-downloads/videos/omni_keyframe_interpolation.mp4',
      name: 'Omni 1.2 · First & Last Frame Interpolation',
      prompt: 'A smooth cinematic transition from a lush green forest at sunrise to a snowy forest under a starry night sky.',
      modelId: 'gemini-omni-1.2-flash',
      modelName: 'Gemini Omni 1.2 Flash',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '10s',
      tag: 'OMNI_INTERPOLATION',
      folder: 'Omni 1.2 Showcase',
      storageProvider: 'google-gcs',
      createdAt: 1791500000002,
    },
    {
      id: 'omni-1-2-video-scene-extension-base-ds',
      projectId: 'proj-default-studio',
      kind: 'video',
      url: 'https://storage.googleapis.com/generativeai-downloads/videos/omni_scene_extension_base.mp4',
      name: 'Omni 1.2 · Scene Extension (Base Clip)',
      prompt: 'Base cinematic scene before multi-turn extension with Gemini Omni 1.2 Flash.',
      modelId: 'gemini-omni-1.2-flash',
      modelName: 'Gemini Omni 1.2 Flash',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '10s',
      tag: 'OMNI_EXTEND_BASE',
      folder: 'Omni 1.2 Showcase',
      storageProvider: 'google-gcs',
      createdAt: 1791500000003,
    },
    {
      id: 'omni-1-2-video-scene-extension-extended-ds',
      projectId: 'proj-default-studio',
      kind: 'video',
      url: 'https://storage.googleapis.com/generativeai-downloads/videos/omni_scene_extension_extended.mp4',
      name: 'Omni 1.2 · Scene Extension (+10s Extended)',
      prompt: 'Continue the scene seamlessly using the final 10 seconds of context.',
      modelId: 'gemini-omni-1.2-flash',
      modelName: 'Gemini Omni 1.2 Flash',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '20s',
      tag: 'OMNI_EXTEND_RESULT',
      folder: 'Omni 1.2 Showcase',
      storageProvider: 'google-gcs',
      createdAt: 1791500000004,
    },
    {
      id: 'omni-1-2-video-traveler-extension-ds',
      projectId: 'proj-default-studio',
      kind: 'video',
      url: 'https://storage.googleapis.com/generativeai-downloads/videos/omni_traveler_extension.mp4',
      name: 'Omni 1.2 · Extending with Reference Character',
      prompt: 'Extend this video: have the character shown in the reference image enter the scene and wave.',
      modelId: 'gemini-omni-1.2-flash',
      modelName: 'Gemini Omni 1.2 Flash',
      aspectRatio: '16:9',
      resolution: '720p',
      duration: '15s',
      tag: 'OMNI_TRAVELER_EXTEND',
      folder: 'Omni 1.2 Showcase',
      storageProvider: 'google-gcs',
      createdAt: 1791500000005,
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
      for (const item of parsed) {
        if (!item || !item.id || !item.url) continue
        if (item.url.startsWith('/uploads/ref-17909274319')) continue

        // Project isolation guard:
        // A) If not proj-earth-reborn, reject Earth Reborn episode starter frames/videos
        if (projectId !== 'proj-earth-reborn') {
          if (
            item.id.startsWith('bunny-frame-') ||
            item.id.startsWith('bunny-video-') ||
            item.url.includes('/earth-reborn/episodes/')
          ) {
            continue
          }
        }
        // B) If not proj-default-studio, reject Main Studio starter demo showcase items (bunny-gen-1..7)
        if (projectId !== 'proj-default-studio') {
          if (item.id.startsWith('bunny-gen-')) {
            continue
          }
        }
        // C) Strict Project Isolation: Only load items that explicitly belong to this projectId
        if (item.projectId !== projectId) {
          continue
        }

        map.set(item.id, item)
      }
      const merged = Array.from(map.values())
      try {
        localStorage.setItem(`${MEDIA_STORAGE_PREFIX}${projectId}`, JSON.stringify(merged))
      } catch (saveErr) {
        console.warn(`Storage refresh notice for project ${projectId}:`, saveErr)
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


