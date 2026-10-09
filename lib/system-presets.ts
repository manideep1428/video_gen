export type RuleCategory = 'all' | 'cinematic' | 'realism' | 'creative' | 'custom'

export interface SystemRulePreset {
  id: string
  name: string
  badge: string
  category: 'cinematic' | 'realism' | 'creative'
  description: string
  prompt: string
}

export interface CustomRule {
  id: string
  name: string
  badge: string
  description?: string
  prompt: string
  createdAt: number
}

export const SYSTEM_RULE_PRESETS: SystemRulePreset[] = [
  // --- CINEMATIC & FILM ---
  {
    id: 'cinematic_master',
    name: 'Cinematic 35mm Master',
    badge: 'FILM',
    category: 'cinematic',
    description: 'Hollywood anamorphic framing, 24fps motion cadence, shallow depth of field, natural film grain and atmospheric lighting.',
    prompt:
      'Master Cinematic Directive: Render as a high-budget cinematic film scene. Use 35mm anamorphic lenses, natural volumetric lighting, shallow depth of field, authentic film grain, and realistic 24fps temporal coherence. Avoid plastic textures or exaggerated CG sharpness.',
  },
  {
    id: 'imax_epic',
    name: 'IMAX 70mm Epic Scale',
    badge: 'IMAX',
    category: 'cinematic',
    description: 'Grand panoramic scale, extreme horizontal resolution, crisp deep focus, and awe-inspiring architectural/landscape majesty.',
    prompt:
      'Master IMAX Directive: Capture with the monumental scale of 70mm IMAX cinematography. Crisp deep focus from foreground to horizon, expansive panoramic composition, pristine atmospheric perspective, natural light falloff, and breathtaking visual gravitas.',
  },
  {
    id: 'neo_noir',
    name: 'Neo-Noir Chiaroscuro',
    badge: 'NOIR',
    category: 'cinematic',
    description: 'High-contrast shadows, rain-slicked city streets, moody streetlamps, and tense dramatic psychological lighting.',
    prompt:
      'Master Neo-Noir Directive: Infuse dark neo-noir aesthetic. Heavy chiaroscuro lighting, deep impenetrable blacks, glistening wet reflections on asphalt, sharp diagonal light slashes, moody cigarette smoke or steam, and evocative cynical atmospheric mood.',
  },
  {
    id: 'retro_vintage',
    name: '16mm Vintage Kodak Stock',
    badge: '16MM',
    category: 'cinematic',
    description: 'Nostalgic 1970s-80s film texture, authentic color chromatic aberration, warm halation, and analog imperfections.',
    prompt:
      'Master Vintage Directive: Render with the warm nostalgia of classic 16mm Kodak color negative stock. Subtle halation around light sources, gentle organic grain, rich warm mid-tones, natural analog color roll-off, and period-accurate optical texture.',
  },
  {
    id: 'vintage_vhs',
    name: '1990s VHS Camcorder',
    badge: 'VHS',
    category: 'cinematic',
    description: 'Retro 90s tape tracking scanlines, magnetic color bleed, nostalgic home-video low-fi charm.',
    prompt:
      'Master VHS Directive: Emulate authentic 1990s magnetic VHS video tape capture. Subtle horizontal scanline artifacts, soft magnetic color chroma bleed, mild interlaced edge softness, natural dynamic camera handheld sway, and nostalgic analog warmth.',
  },
  {
    id: 'action_camerawork',
    name: 'High-Octane Action Stunt',
    badge: 'ACTION',
    category: 'cinematic',
    description: 'Energetic camera pacing, immersive motion blur, fluid parallax movement, and high-octane physical choreography.',
    prompt:
      'Master Action Directive: Direct dynamic physical action and choreography. Employ high-impact camera movement, responsive spatial parallax, natural motion blur, tactile kinetic weight, and continuous cinematic momentum without abrupt spatial warping.',
  },

  // --- PHOTOREALISM & DOCUMENTARIES ---
  {
    id: 'photoreal_doc',
    name: 'Ultra Photorealistic Hasselblad',
    badge: 'RAW',
    category: 'realism',
    description: 'Medium-format optical authenticity, micro-textures, authentic human skin pores, true-to-life raw lighting.',
    prompt:
      'Master Realism Directive: Prioritize absolute photorealism and optical authenticity. Capture realistic skin pores, imperfect natural materials, authentic shadows, and real-world physics. Zero artificial smoothness or stylized filters. Emulate a pristine Hasselblad medium-format camera capture.',
  },
  {
    id: 'nature_doc',
    name: 'National Geographic Wildlife Doc',
    badge: 'WILD',
    category: 'realism',
    description: 'Telephoto shallow depth, golden savannah/jungle sun, authentic organic animal and ecosystem behavior.',
    prompt:
      'Master Wildlife Directive: Direct in the style of prestigious natural history documentaries (BBC / National Geographic). Use long telephoto prime lenses with creamy bokeh, golden hour natural sun rays, unposed organic behavior, and hyper-detailed fur, feather, and environmental micro-textures.',
  },
  {
    id: 'editorial_commercial',
    name: 'Luxury Studio Commercial Ad',
    badge: 'STUDIO',
    category: 'realism',
    description: 'High-fashion magazine advertising aesthetic, clean minimalist composition, crisp softbox lighting, pristine staging.',
    prompt:
      'Master Editorial Directive: Deliver a luxury commercial advertising aesthetic. Clean, purposeful composition, balanced multi-point studio softbox lighting, immaculate subject staging, elegant color balance, and ultra-crisp commercial polish.',
  },
  {
    id: 'minimalist_arch',
    name: 'Modernist Architectural Digest',
    badge: 'ARCH',
    category: 'realism',
    description: 'Clean architectural lines, raw concrete and timber materiality, natural diffuse daylight, sophisticated spatial depth.',
    prompt:
      'Master Architecture Directive: Emulate high-end architectural editorial photography. Emphasize geometric spatial harmony, raw tactile materials (board-formed concrete, warm oak, brushed brass), soft diffuse natural skylights, and crisp linear perspective.',
  },

  // --- CREATIVE, ART & 3D ---
  {
    id: 'anime_sakuga',
    name: 'Anime Sakuga Master',
    badge: 'ANIME',
    category: 'creative',
    description: 'Peak Japanese theatrical animation, dynamic keyframing, vibrant skies, and expressive character linework.',
    prompt:
      'Master Anime Directive: Produce in the style of peak Japanese theatrical anime. Render hand-painted detailed backgrounds, expressive character linework, rich color depth, glowing atmospheric sky gradients, and fluid cinematic anime keyframing.',
  },
  {
    id: 'cyberpunk_scifi',
    name: 'Cyberpunk Concept World',
    badge: 'SCI-FI',
    category: 'creative',
    description: 'Futuristic industrial design, atmospheric volumetric haze, neon rim-lights, and hard-surface detailing.',
    prompt:
      'Master Sci-Fi Directive: Infuse world-class science fiction concept art direction. Incorporate hard-surface mechanical detail, atmospheric haze, volumetric neon/amber rim lighting, intricate urban or planetary environments, and high-contrast color grading.',
  },
  {
    id: 'ethereal_fantasy',
    name: 'Ethereal Fantasy Dreamscape',
    badge: 'DREAM',
    category: 'creative',
    description: 'Mystical golden hour luminescence, soft otherworldly atmosphere, luminous particles, and poetic visual rhythm.',
    prompt:
      'Master Fantasy Directive: Bathe the scene in ethereal golden light, soft atmospheric mist, and poetic composition. Prioritize organic otherworldly beauty, luminous particle highlights, and serene, majestic aesthetic balance.',
  },
  {
    id: 'stylized_3d',
    name: 'Stylized 3D Feature Animation',
    badge: '3D-ART',
    category: 'creative',
    description: 'Pixar / DreamWorks cinematic 3D style, subsurface scattering, stylized character charm, rich tactile textures.',
    prompt:
      'Master Stylized 3D Directive: Render in the visual benchmark of premier animated feature films. Charming stylized character proportions, tactile cloth and skin subsurface scattering, rich volumetric keylighting, and expressive, emotionally resonant staging.',
  },
  {
    id: 'dark_fantasy',
    name: 'Grimdark Gothic Fantasy',
    badge: 'GRIM',
    category: 'creative',
    description: 'Eldritch gothic atmosphere, weathered armor, foggy ruins, ominous volumetric fog, dark painterly oil aesthetic.',
    prompt:
      'Master Grimdark Directive: Direct a dark fantasy gothic scene. Weathered steel armor, ancient damp stone masonry, suffocating volumetric fog, ember particles from fading fires, and a gritty, ominous painterly atmosphere reminiscent of classical dark oil paintings.',
  },
  {
    id: 'ue5_realtime',
    name: 'Unreal Engine 5 Next-Gen',
    badge: 'UE5',
    category: 'creative',
    description: 'Lumen real-time global illumination, Nanite micro-geometry, raytraced reflections, cutting-edge game cinematic.',
    prompt:
      'Master Unreal Engine 5 Directive: Render with the visual fidelity of state-of-the-art UE5 real-time cinematics. Flawless Lumen bounce lighting, Nanite sub-millimeter surface textures, physical depth-of-field, raytraced water and glass reflections, and next-gen cinematic grit.',
  },
]

export const DEFAULT_SYSTEM_RULE_ID = 'none'

export function findSystemPreset(
  id: string,
  customRules: CustomRule[] = []
): { id: string; name: string; badge: string; prompt: string; description?: string } | undefined {
  if (id === 'none') {
    return {
      id: 'none',
      name: 'Direct Prompt (No Rule)',
      badge: 'OFF',
      description: 'Standard prompt generation without any injected rules.',
      prompt: '',
    }
  }

  // 1. Check custom rules first
  const custom = customRules.find((c) => c.id === id)
  if (custom) return custom

  // 2. Check built-in presets
  return SYSTEM_RULE_PRESETS.find((p) => p.id === id)
}

/**
 * Builds the composite prompt with the master system rule prepended on top.
 */
export function buildPromptWithSystemRule(userPrompt: string, systemPrompt?: string): string {
  const cleanRule = systemPrompt?.trim()
  if (!cleanRule) return userPrompt
  return `[SYSTEM RULE / MASTER DIRECTIVE: ${cleanRule}]\n\n${userPrompt}`
}

const STORAGE_KEY_CUSTOM_RULES = 'gemini_studio_custom_rules_list_v2'

export function loadCustomRulesFromStorage(): CustomRule[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CUSTOM_RULES)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveCustomRulesToStorage(rules: CustomRule[]): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY_CUSTOM_RULES, JSON.stringify(rules))
  } catch (err) {
    console.warn('Failed to save custom rules:', err)
  }
}
