import { GoogleGenAI } from '@google/genai'
import { writeFileSync, existsSync, mkdirSync, readFileSync } from 'fs'
import path from 'path'
import { NextResponse } from 'next/server'
import {
  bunnyPathFromPublicUrl,
  downloadFromBunny,
  getBunnyStorageConfig,
  uploadGeneratedImage,
  uploadGeneratedVideo,
} from '@/lib/bunny-storage'
import {
  extractLastFrameFromBase64Video,
  extractFirstFrameFromBase64Video,
  probeVideoDurationFromBase64Video,
  hasMp4AudioTrack,
  stripAudioFromBase64Video,
  restoreAudioFromBase64Video,
} from '@/lib/video-frames'
import {
  MAX_SOURCE_VIDEO_SECONDS,
  getMaxSourceVideoSeconds,
  normalizeOutputVideoDuration,
  sourceVideoPromptNote,
  validateSourceVideoDuration,
} from '@/lib/video-limits'
import { resolveReferences, type ReferenceResolution } from '@/lib/reference-resolver'
import {
  MAX_IMAGES_PER_REQUEST,
  MAX_INLINE_REQUEST_BYTES,
  MAX_VIDEOS_PER_REQUEST,
  bindOmniExtendReferences,
  bindOmniReferencePrompt,
  directImageMappingNote,
  imageReferenceLabel,
  imageReferencePreamble,
  inferMediaMimeType,
  isVideoMedia,
  normalizeTag,
  referenceLimit,
  resolveOmniTask,
  sanitizeVisualEditPrompt,
  stripOmniDeclarations,
  type PrimaryMediaKind,
} from '@/lib/reference-tags'
import { parseGenAiError } from '@/lib/genai-error'
import { buildPromptWithSystemRule } from '@/lib/system-presets'

export const maxDuration = 120

// Service Account credentials locator (strictly used for video generation via Vertex AI)
function getServiceAccountPath(): string | null {
  const envPath =
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON || process.env.GOOGLE_APPLICATION_CREDENTIALS
  if (envPath) {
    const candidate = path.isAbsolute(envPath) ? envPath : path.join(process.cwd(), envPath)
    if (existsSync(candidate)) return candidate
  }
  const rootClientSecrets = path.join(process.cwd(), 'client_secrets.json')
  if (existsSync(rootClientSecrets)) return rootClientSecrets

  const rootServiceAccount = path.join(process.cwd(), 'service_account.json')
  if (existsSync(rootServiceAccount)) return rootServiceAccount

  return null
}

const defaultApiKey =
  process.env.GOOGLE_API_KEY ||
  process.env.GOOGLE_CLOUD_API_KEY
let imageApiKeyServiceBlocked = false

// Vertex AI client (Gemini Omni Flash Video) - strictly authenticated via Service Account JSON file (client_secrets.json)
function getVideoAiClient() {
  const resolvedSecretsPath = getServiceAccountPath()
  if (!resolvedSecretsPath) {
    throw new Error(
      'Service account JSON file (client_secrets.json) not found. Video generation requires Google Cloud Service Account credentials.'
    )
  }

  let serviceAccountProjectId = 'project-a43845aa-9649-47b8-b6f'
  try {
    const secrets = JSON.parse(readFileSync(resolvedSecretsPath, 'utf8'))
    if (secrets.project_id) {
      serviceAccountProjectId = secrets.project_id
    }
  } catch (err) {
    console.warn('Could not parse service account JSON file:', err)
  }

  return new GoogleGenAI({
    vertexai: true,
    project: serviceAccountProjectId,
    location: 'global',
    googleAuthOptions: {
      keyFilename: resolvedSecretsPath,
    },
  })
}

// Image client (Gemini Nano Banana 2.1) - strictly uses API key only (never client_secrets.json / service account)
function getImageAiClient() {
  const key =
    process.env.GOOGLE_CLOUD_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    defaultApiKey

  if (!key) {
    throw new Error(
      'Google API key is required for image generation. Please configure GOOGLE_CLOUD_API_KEY or GOOGLE_API_KEY in .env.local.'
    )
  }

  return new GoogleGenAI({
    apiKey: key,
    vertexai: true,
    httpOptions: {
      headers: { 'x-goog-api-client': 'vertex-agent-studio-getcode/1' },
    },
  })
}


async function persistGeneratedVideo(bytes: Buffer, projectId?: string): Promise<{
  url: string
  provider: 'bunny' | 'local'
  bunnyPath?: string
  warning?: string
}> {
  let localUrl = ''
  try {
    const genDir = path.join(process.cwd(), 'public', 'generated')
    if (!existsSync(genDir)) mkdirSync(genDir, { recursive: true })
    const filename = `omni-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.mp4`
    writeFileSync(path.join(genDir, filename), bytes)
    localUrl = `/generated/${filename}`
  } catch (err) {
    console.warn('Local video backup notice:', err)
  }

  try {
    const uploaded = await uploadGeneratedVideo(new Uint8Array(bytes), 'video/mp4', { projectId })
    return { url: uploaded.url, provider: 'bunny', bunnyPath: uploaded.path }
  } catch (error) {
    console.error('Bunny generated-video upload failed; saved locally instead:', error)
    return {
      url: localUrl || `/generated/omni-fallback.mp4`,
      provider: 'local',
      warning: error instanceof Error ? `Bunny unavailable: ${error.message}` : 'Bunny unavailable; video saved locally.',
    }
  }
}

async function extractOmniVideoMedia(
  interaction: any,
  projectId?: string,
  restoreAudioSourceBase64?: string
): Promise<{ url: string; provider: 'bunny' | 'local'; bunnyPath?: string } | undefined> {
  if (interaction?.output_video?.data) {
    let videoBytes: Buffer = Buffer.from(interaction.output_video.data, 'base64')
    if (restoreAudioSourceBase64 && typeof restoreAudioFromBase64Video === 'function') {
      videoBytes = await restoreAudioFromBase64Video(videoBytes, restoreAudioSourceBase64)
    }
    return await persistGeneratedVideo(videoBytes, projectId)
  }
  if (interaction?.output_video?.uri) {
    return { url: interaction.output_video.uri, provider: 'local' }
  }

  if (interaction?.steps) {
    for (const step of interaction.steps) {
      if (step.type === 'model_output' && step.content) {
        for (const part of step.content) {
          if (part.type === 'video') {
            if (part.data) {
              let videoBytes: Buffer = Buffer.from(part.data, 'base64')
              if (restoreAudioSourceBase64 && typeof restoreAudioFromBase64Video === 'function') {
                videoBytes = await restoreAudioFromBase64Video(videoBytes, restoreAudioSourceBase64)
              }
              return await persistGeneratedVideo(videoBytes, projectId)
            }
            if (part.uri) {
              return { url: part.uri, provider: 'local' }
            }
          }
        }
      }
    }
  }
  return undefined
}

function extractOmniText(interaction: any): string {
  let generatedText = interaction?.output_text || ''
  if (Array.isArray(interaction?.outputs)) {
    for (const out of interaction.outputs) {
      if (out?.type === 'text' && out.text && !generatedText.includes(out.text)) {
        generatedText = (generatedText ? generatedText + '\n\n' : '') + out.text
      }
    }
  }
  if (Array.isArray(interaction?.steps)) {
    for (const step of interaction.steps) {
      if (step?.content && Array.isArray(step.content)) {
        for (const part of step.content) {
          if (part?.type === 'text' && part.text && !generatedText.includes(part.text)) {
            generatedText = (generatedText ? generatedText + '\n\n' : '') + part.text
          }
        }
      }
    }
  }
  return generatedText
}

/**
 * Sanitizes prompt for image_to_video fallback when Google Omni rejects speech edits on video extend/edit.
 * Strips extend/edit command prefixes that would otherwise confuse image_to_video task,
 * and formats a clean visual continuation directive.
 */
function buildContinuationPrompt(
  prompt: string,
  mode: 'extend' | 'edit',
  directives = ''
): string {
  let cleaned = prompt
    // Strip default extend prefixes
    .replace(/^Extend this video:\s*/i, '')
    .replace(/^Extend this scene:\s*/i, '')
    .replace(/^Continue the video:\s*/i, '')
    .replace(/^Extend:\s*/i, '')
    // Strip default edit prefixes
    .replace(/^Keep everything else the same,\s*but\s*/i, '')
    .replace(/^Edit this video:\s*/i, '')
    .replace(/^Modify this video:\s*/i, '')
    .trim()

  if (mode === 'extend') {
    const action = cleaned || 'continue the scene seamlessly with natural cinematic motion'
    return `Continuing seamlessly from this final keyframe: ${action}${directives || ''}`
  } else {
    const action = cleaned || 'apply seamless cinematic visual enhancements while preserving scene motion'
    return `Synthesize video starting from this keyframe with the following visual modification: ${action}${directives || ''}`
  }
}

function isPositionalDirectTag(tag: string, directImgCount: number, directVidCount = 0): boolean {
  const mImg = tag.match(/^IMAGE_?(\d+)$/i)
  if (mImg) {
    const idx = Number.parseInt(mImg[1], 10)
    return idx >= 1 && idx <= directImgCount
  }
  const mVid = tag.match(/^VIDEO_?(\d+)$/i)
  if (mVid) {
    const idx = Number.parseInt(mVid[1], 10)
    return idx >= 1 && idx <= directVidCount
  }
  return false
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
    const rawAttachments: any[] = Array.isArray(body.attachments)
      ? body.attachments
      : body.attachment && typeof body.attachment === 'object'
        ? [body.attachment]
        : []
    const attachment = rawAttachments[0] ?? null

    const hasVideoAttachment = rawAttachments.some(
      (a) => a?.kind === 'Video' || isVideoMedia(a?.kind, a?.uploadUrl || a?.dataUrl || a?.name || a?.mimeType)
    )

    const rawMode =
      body.mode === 'video'
        ? 'video'
        : body.mode === 'agent'
          ? 'agent'
          : body.mode === 'chat'
            ? 'chat'
            : 'image'
    const modelParam = typeof body.model === 'string' ? body.model : ''
    // Interpolation requests must always be routed to the Omni video pipeline, even if the
    // client sends no video attachment (the two frames are images).
    const isInterpolationRequest = body.task === 'interpolate'

    const isAgentRequest =
      !hasVideoAttachment &&
      (rawMode === 'agent' ||
        modelParam.includes('deep-research') ||
        modelParam.includes('antigravity') ||
        modelParam.includes('argon'))

    // Strict mode determination:
    // Video attachments cannot be rendered by conversational chat or static image models.
    // If a video attachment is present, or if video mode/omni model requested -> strictly route to Gemini Omni video!
    const mode: 'image' | 'video' | 'chat' | 'agent' =
      rawMode === 'video' || modelParam.includes('omni') || hasVideoAttachment || isInterpolationRequest
        ? 'video'
        : isAgentRequest
          ? 'agent'
          : rawMode === 'chat' || modelParam.includes('3.8-flash')
            ? 'chat'
            : 'image'

    const aspectRatio = typeof body.aspectRatio === 'string' ? body.aspectRatio : mode === 'video' ? '16:9' : '1:1'
    const videoResolution = typeof body.resolution === 'string' ? body.resolution : '720p'
    const rawVideoTask = typeof body.task === 'string' ? body.task : undefined
    const isPromptExplicitEdit =
      hasVideoAttachment &&
      (/^(keep everything else the same\b|edit this video\b|modify this video\b)/i.test(prompt) ||
        /\b(replace\s+(?:the\s+)?(?:man|woman|person|character|face|subject|background|sky|clothes|outfit)\s+in\s+(?:the\s+|this\s+)?video|swap\s+(?:the\s+)?face|only\s+face\s+swap)\b/i.test(prompt))
    const isPromptExplicitExtend =
      hasVideoAttachment &&
      /^(extend this video\b|extend this scene\b|continue the video\b)/i.test(prompt)
    const videoTask =
      rawVideoTask === 'edit' || rawVideoTask === 'extend' || rawVideoTask === 'interpolate'
        ? rawVideoTask
        : isPromptExplicitEdit
          ? 'edit'
          : isPromptExplicitExtend
            ? 'extend'
            : rawVideoTask
    const rawVideoDuration = body.duration
    const videoDelivery: 'inline' | 'uri' = body.delivery === 'uri' ? 'uri' : 'inline'
    const cameraPreset = typeof body.cameraPreset === 'string' ? body.cameraPreset : ''
    const audioMood = typeof body.audioMood === 'string' ? body.audioMood : ''
    const systemPrompt = typeof body.systemPrompt === 'string' ? body.systemPrompt.trim() : ''
    const rawPreviousInteractionId = typeof body.previousInteractionId === 'string' ? body.previousInteractionId : ''
    // Safety guard: previousInteractionId is only honored for video when videoTask is explicitly 'extend' or 'edit'.
    // For agent & chat interactions, previousInteractionId represents the server-side conversation state turn.
    const isChainedVideoTask = videoTask === 'extend' || videoTask === 'edit'
    const previousInteractionId =
      mode === 'agent' || mode === 'chat'
        ? rawPreviousInteractionId
        : isChainedVideoTask
          ? rawPreviousInteractionId
          : ''
    const referenceTags = parseReferenceTags(body.referenceTags)
    const clientReferences = Array.isArray(body.references)
      ? body.references.filter((r: any) => r && typeof r.tag === 'string')
      : undefined
    const projectId = typeof body.projectId === 'string' ? body.projectId.trim() : undefined

    const imageSize = typeof body.imageSize === 'string' ? body.imageSize : '1K'
    const thinkingLevel = body.thinkingLevel === 'high' ? 'high' : 'minimal'
    const rawOutputCount = Number(body.outputCount)
    const outputCount = Number.isInteger(rawOutputCount) && rawOutputCount >= 1 && rawOutputCount <= 4 ? rawOutputCount : 1
    const takeIndex = Number.isInteger(Number(body.takeIndex)) ? Number(body.takeIndex) : undefined

    if (!prompt) {
      return NextResponse.json({ error: 'Prompt is required' }, { status: 400 })
    }

    // ==========================================
    // 0. AGENT / INTERACTIONS API PIPELINE
    // Universal interface for autonomous agents and Gemini models (GA June 2026)
    // Features: Unified endpoint for agents & models, optional server-side conversation state
    // via previous_interaction_id, observable execution steps, background execution.
    // ==========================================
    if (mode === 'agent') {
      const isAgentEndpoint = [
        'deep-research-preview-04-2026',
        'deep-research-max-preview-04-2026',
        'antigravity-preview-09-2026',
      ].includes(modelParam)

      // Load all attached direct media (images, videos, json, documents)
      const loadedDirectParts: { data: string; mimeType: string; name?: string }[] = []
      let totalDirectBytes = 0
      for (const a of rawAttachments) {
        const data = await loadAttachmentBase64Async(a)
        if (data) {
          loadedDirectParts.push({
            data,
            mimeType: a?.mimeType || 'image/png',
            name: a?.name,
          })
          totalDirectBytes += base64ByteLength(data)
        }
      }

      // Auto-resolve @TAG references from Convex / client project media
      let refs: ReferenceResolution
      try {
        refs = await resolveReferences(referenceTags, {
          limit: Math.max(0, referenceLimit('agent', null) - loadedDirectParts.length),
          byteBudget: MAX_INLINE_REQUEST_BYTES - totalDirectBytes,
          clientReferences,
          projectId,
        })
      } catch (refErr) {
        return referenceLookupError(refErr, modelParam || 'agent')
      }

      try {
        let promptWithRefs = prompt
        if (refs.references.length > 0) {
          const refSummary = refs.references.map((r) => `@${r.tag}`).join(', ')
          promptWithRefs = `[System: The user included project reference images: ${refSummary}. Analyze and reference them as needed in your response.]\n\n${prompt}`
        }
        if (systemPrompt) {
          promptWithRefs = buildPromptWithSystemRule(promptWithRefs, systemPrompt)
        }

        const effectiveModelOrAgent =
          modelParam === 'gemini-3.8-flash-agent' ? 'gemini-3.8-flash' : modelParam || 'gemini-3.8-flash'

        // Construct input for Interactions API: string if text only, or array of typed parts if multimodal
        let inputPayload: any = promptWithRefs
        if (loadedDirectParts.length > 0 || refs.references.length > 0) {
          const parts: any[] = []
          for (let i = 0; i < loadedDirectParts.length; i++) {
            const part = loadedDirectParts[i]
            parts.push({
              type: part.mimeType.startsWith('image/') ? 'image' : 'document',
              data: part.data,
              mime_type: part.mimeType,
            })
          }
          for (const reference of refs.references) {
            parts.push({
              type: 'image',
              data: reference.data,
              mime_type: reference.mimeType,
            })
          }
          parts.push({
            type: 'text',
            text: promptWithRefs,
          })
          inputPayload = parts
        }

        // Build create interaction payload
        const interactionPayload: any = {
          input: inputPayload,
          store: body.store !== false,
        }

        if (previousInteractionId) {
          interactionPayload.previous_interaction_id = previousInteractionId
        }

        if (body.background === true) {
          interactionPayload.background = true
        }

        if (isAgentEndpoint) {
          interactionPayload.agent = effectiveModelOrAgent
        } else {
          interactionPayload.model = effectiveModelOrAgent
          if (systemPrompt) {
            interactionPayload.system_instruction = systemPrompt
          }
          if (thinkingLevel) {
            interactionPayload.generation_config = {
              thinking_level: thinkingLevel,
            }
          }
        }

        // USER REQUIREMENT: Strictly use the client JSON service account (client_secrets.json) for agent models
        const executeAgentInteractionsCall = async (payloadToUse: any) => {
          const vertexClient = getVideoAiClient()
          return await vertexClient.interactions.create(payloadToUse)
        }

        let interaction: any = null
        let usedModelOrAgent = modelParam || 'gemini-3.8-flash'
        try {
          interaction = await executeAgentInteractionsCall(interactionPayload)
        } catch (callErr: any) {
          const errMsg = callErr instanceof Error ? callErr.message : String(callErr)
          if (
            isAgentEndpoint &&
            (errMsg.includes('404') ||
              errMsg.includes('not found') ||
              errMsg.includes('NOT_FOUND') ||
              errMsg.includes('400') ||
              errMsg.includes('INVALID_ARGUMENT'))
          ) {
            console.warn(`Agent ${modelParam} returned error (${errMsg}); falling back to gemini-3.8-flash via Interactions API...`)
            const fallbackPayload = { ...interactionPayload, model: 'gemini-3.8-flash' }
            delete fallbackPayload.agent
            usedModelOrAgent = 'gemini-3.8-flash'
            interaction = await executeAgentInteractionsCall(fallbackPayload)
          } else {
            throw callErr
          }
        }

        // Poll if interaction is async / in_progress
        if (
          interaction &&
          (interaction.status === 'in_progress' || interaction.status === 'pending') &&
          interaction.id
        ) {
          let attempts = 0
          const maxAttempts = body.background ? 60 : 25
          const activeClient = getVideoAiClient()
          while (
            interaction &&
            (interaction.status === 'in_progress' || interaction.status === 'pending') &&
            attempts < maxAttempts
          ) {
            await new Promise((r) => setTimeout(r, 1500))
            attempts++
            try {
              if (activeClient?.interactions?.get) {
                interaction = await activeClient.interactions.get(interaction.id)
              }
            } catch (pollErr) {
              console.warn(`Polling notice for agent interaction ${interaction.id}:`, pollErr)
            }
          }
        }

        // Extract response text and execution steps
        let replyText = interaction?.output_text || ''
        const rawSteps: any[] = Array.isArray(interaction?.steps) ? interaction.steps : []
        const steps: any[] = []

        for (const step of rawSteps) {
          const stepType = step?.type || 'step'
          let title = 'Execution Step'
          let detail = ''

          if (stepType === 'thought') {
            title = 'Model Reasoning / Thought'
            if (Array.isArray(step.summary)) {
              detail = step.summary.map((s: any) => s.text || s.content || '').join('\n')
            } else if (typeof step.thought === 'string') {
              detail = step.thought
            }
          } else if (stepType === 'google_search_call' || stepType === 'search_call') {
            title = 'Google Search Query'
            detail = step.query || (step.args ? JSON.stringify(step.args) : '')
          } else if (stepType === 'google_search_result' || stepType === 'search_result') {
            title = 'Web Grounding Sources'
            detail = Array.isArray(step.results)
              ? step.results.map((r: any) => `• ${r.title || r.url}: ${r.snippet || ''}`).join('\n')
              : JSON.stringify(step.result || step)
          } else if (stepType === 'code_execution_call') {
            title = 'Code Execution'
            detail = step.code || (step.args ? JSON.stringify(step.args) : '')
          } else if (stepType === 'code_execution_result') {
            title = 'Execution Output'
            detail = step.output || (step.result ? JSON.stringify(step.result) : '')
          } else if (stepType === 'function_call') {
            title = `Tool Call: ${step.name || 'function'}`
            detail = JSON.stringify(step.args || {}, null, 2)
          } else if (stepType === 'function_result') {
            title = `Tool Result: ${step.name || 'function'}`
            detail = typeof step.response === 'string' ? step.response : JSON.stringify(step.response || {}, null, 2)
          } else if (stepType === 'model_output') {
            title = 'Model Output'
            if (!replyText && step.content) {
              const contentList = Array.isArray(step.content) ? step.content : [step.content]
              for (const c of contentList) {
                if (c?.parts) {
                  replyText = c.parts.map((p: any) => p.text || '').filter(Boolean).join('\n')
                } else if (typeof c?.text === 'string') {
                  replyText = c.text
                }
              }
            }
          }

          steps.push({
            type: stepType,
            title,
            detail: detail || undefined,
            raw: step,
          })
        }

        if (!replyText && steps.length > 0) {
          const lastOutputStep = steps.slice().reverse().find((s) => s.type === 'model_output')
          if (lastOutputStep?.detail) replyText = lastOutputStep.detail
        }

        if (!replyText && interaction?.id) {
          replyText = `Agent interaction completed (ID: ${interaction.id}).`
        }

        return NextResponse.json({
          text: replyText || 'No text output returned from Agent.',
          model: usedModelOrAgent,
          mode: 'agent',
          isAgent: true,
          interactionId: interaction?.id,
          previousInteractionId: interaction?.previous_interaction_id || previousInteractionId || undefined,
          steps,
          usage: interaction?.usage,
          serverStateCached: Boolean(previousInteractionId),
          status: interaction?.status || 'completed',
          systemPrompt: systemPrompt || undefined,
          ...referenceReport(refs),
        })
      } catch (err: any) {
        console.error('Agent Interactions API pipeline error:', err)
        const parsed = parseGenAiError(err)
        const errorStatus = parsed.status && parsed.status >= 400 && parsed.status < 600 ? parsed.status : 500
        return NextResponse.json(
          {
            error: parsed.message,
            statusCode: errorStatus,
            actionHint: parsed.actionHint,
            actionUrl: parsed.actionUrl,
            details: parsed.details,
            isError: true,
            mode: 'agent',
            model: modelParam || 'agent',
            ...referenceReport(refs),
          },
          { status: errorStatus }
        )
      }
    }

    // ==========================================
    // 0. CHAT / MULTIMODAL REASONING PIPELINE
    // Gemini 3.8 Flash (`gemini-3.8-flash`)
    // Supports 1M token context, multimodal reference auto-binding, and direct attachments
    // ==========================================
    if (mode === 'chat') {
      const chatModel = 'gemini-3.8-flash'

      // Load all attached direct media (images, videos, json, documents)
      const loadedDirectParts: { data: string; mimeType: string; name?: string }[] = []
      let totalDirectBytes = 0
      for (const a of rawAttachments) {
        const data = await loadAttachmentBase64Async(a)
        if (data) {
          loadedDirectParts.push({
            data,
            mimeType: a?.mimeType || 'image/png',
            name: a?.name,
          })
          totalDirectBytes += base64ByteLength(data)
        }
      }

      // Auto-resolve @TAG references from Convex / client project media (up to 50 reference images for chat)
      let refs: ReferenceResolution
      try {
        refs = await resolveReferences(referenceTags, {
          limit: Math.max(0, referenceLimit('chat', null) - loadedDirectParts.length),
          byteBudget: MAX_INLINE_REQUEST_BYTES - totalDirectBytes,
          clientReferences,
          projectId,
        })
      } catch (refErr) {
        return referenceLookupError(refErr, chatModel)
      }

      try {
        const contents: any[] = []

        // 1. Add direct attachments
        for (let i = 0; i < loadedDirectParts.length; i++) {
          const part = loadedDirectParts[i]
          contents.push(`Attached file ${i + 1}${part.name ? ` (${part.name})` : ''}:`)
          contents.push({
            inlineData: {
              mimeType: part.mimeType,
              data: part.data,
            },
          })
        }

        // 2. Add auto-resolved @TAG reference images from Convex
        refs.references.forEach((reference, index) => {
          contents.push(`Reference image ${index + 1} for @${reference.tag}${reference.label ? ` (${reference.label})` : ''}:`)
          contents.push({
            inlineData: {
              mimeType: reference.mimeType,
              data: reference.data,
            },
          })
        })

        // 3. Add prompt
        let promptWithRefs = prompt
        if (refs.references.length > 0) {
          const refSummary = refs.references.map((r) => `@${r.tag}`).join(', ')
          promptWithRefs = `[System: The user included the following project reference images: ${refSummary}. Analyze and reference them as needed in your response.]\n\n${prompt}`
        }
        if (systemPrompt) {
          promptWithRefs = buildPromptWithSystemRule(promptWithRefs, systemPrompt)
        }
        contents.push(promptWithRefs)

        const candidateModels = [chatModel, 'gemini-2.5-flash', 'gemini-2.0-flash']

        const executeChatCall = async (modelToUse: string) => {
          if (imageApiKeyServiceBlocked && process.env.NODE_ENV !== 'test') {
            return await getImageAiClient(true).models.generateContent({ model: modelToUse, contents })
          }
          try {
            const chatAi = getImageAiClient(false)
            return await chatAi.models.generateContent({
              model: modelToUse,
              contents,
            })
          } catch (apiKeyError: any) {
            if (!isApiKeyServiceBlocked(apiKeyError)) throw apiKeyError
            imageApiKeyServiceBlocked = true
            console.warn('Generative Language API is disabled/blocked for API key; retrying with API key in Vertex Express Mode.')
            const expressAi = getImageAiClient(true)
            return await expressAi.models.generateContent({
              model: modelToUse,
              contents,
            })
          }
        }

        let response: any = null
        let usedModel = chatModel
        let lastError: any = null

        for (const candidate of candidateModels) {
          try {
            response = await executeChatCall(candidate)
            usedModel = candidate
            break
          } catch (callErr: any) {
            lastError = callErr
            const errMsg = callErr instanceof Error ? callErr.message : String(callErr)
            if (errMsg.includes('404') || errMsg.includes('not found') || errMsg.includes('NOT_FOUND')) {
              console.warn(`Model ${candidate} not found, trying fallback...`)
              continue
            }
            throw callErr
          }
        }

        if (!response) {
          throw lastError || new Error('Failed to generate response with Gemini 3.8 Flash.')
        }

        let replyText = response.text || ''
        if (!replyText && response.candidates?.[0]?.content?.parts) {
          replyText = response.candidates[0].content.parts
            .map((p: any) => p.text || '')
            .filter(Boolean)
            .join('\n')
        }

        return NextResponse.json({
          text: replyText || 'No text content returned from Gemini 3.8 Flash.',
          model: usedModel,
          mode: 'chat',
          systemPrompt: systemPrompt || undefined,
          ...referenceReport(refs),
        })
      } catch (chatErr: any) {
        console.warn('Gemini 3.8 Flash Chat Error:', chatErr)
        const parsed = parseGenAiError(chatErr)
        return NextResponse.json(
          {
            error: `Gemini 3.8 Flash Error: ${parsed.message}`,
            details: parsed.details || JSON.stringify(chatErr, null, 2),
            actionHint: parsed.actionHint,
            actionUrl: parsed.actionUrl,
            statusCode: parsed.status,
            model: chatModel,
            isError: true,
            ...referenceReport(refs),
          },
          { status: 500 }
        )
      }
    }

    // ==========================================
    // 1. IMAGE GENERATION PIPELINE
    // Strictly uses Image Models (Gemini Nano Banana 2.1)
    // NEVER calls Gemini Omni or returns Video!
    // ==========================================
    if (mode === 'image') {
      const imageModel = 'gemini-nano-banana-2.1'

      if (rawAttachments.some((a) => a?.kind === 'Video' || isVideoMedia(a?.kind, a?.uploadUrl || a?.dataUrl))) {
        return NextResponse.json(
          { error: 'Image models (Nano Banana) only support image files. Switch to Gemini Omni for video.' },
          { status: 400 }
        )
      }

      // Load ALL attached direct images concurrently (up to 14 for image models)
      const loadedDirectImages: { data: string; mimeType: string; name?: string }[] = []
      let totalDirectBytes = 0
      const loadedDirectResults = await Promise.all(
        rawAttachments.map(async (a) => {
          const data = await loadAttachmentBase64Async(a)
          if (!data) return null
          return {
            data,
            mimeType: inferMediaMimeType(a?.dataUrl || a?.uploadUrl || a?.name, a?.mimeType, 'image/png'),
            name: a?.name,
          }
        })
      )
      for (const item of loadedDirectResults) {
        if (item) {
          loadedDirectImages.push(item)
          totalDirectBytes += base64ByteLength(item.data)
        }
      }

      let refs: ReferenceResolution
      try {
        const directSlots = loadedDirectImages.length
        const imageRefTags =
          directSlots > 0
            ? referenceTags.filter((t) => !isPositionalDirectTag(t, directSlots, 0))
            : referenceTags
        refs = await resolveReferences(imageRefTags, {
          limit: Math.max(0, referenceLimit('image', directSlots > 0 ? 'image' : null) - Math.max(0, directSlots - 1)),
          byteBudget: MAX_INLINE_REQUEST_BYTES - totalDirectBytes,
          clientReferences,
          projectId,
        })
      } catch (refErr) {
        return referenceLookupError(refErr, imageModel)
      }

      try {
        const contents: any[] = []
        const hasReferences = refs.references.length > 0 || loadedDirectImages.length > 1

        // Add all direct input images
        for (let i = 0; i < loadedDirectImages.length; i++) {
          const img = loadedDirectImages[i]
          if (hasReferences) {
            contents.push(
              loadedDirectImages.length === 1
                ? 'Primary input image:'
                : `Input reference image ${i + 1}${img.name ? ` (${img.name})` : ''}:`
            )
          }
          contents.push({
            inlineData: {
              mimeType: img.mimeType,
              data: img.data,
            },
          })
        }

        // Add all @TAG reference images from Convex
        refs.references.forEach((reference, index) => {
          contents.push(imageReferenceLabel(reference, index))
          contents.push({ inlineData: { mimeType: reference.mimeType, data: reference.data } })
        })

        // Detailed prompt with composition instructions
        let imageReferenceNote = ''
        if (loadedDirectImages.length > 1) {
          imageReferenceNote = `All ${loadedDirectImages.length} attached input images are visual references. ${directImageMappingNote(
            loadedDirectImages.length,
            loadedDirectImages.map((img) => img.name)
          )} `
        }
        const cleanImagePrompt = stripOmniDeclarations(prompt).replace(/\s*\[attach:\s*[^\]]+\]/gi, '')
        const userPromptWithSpecs = `${imageReferenceNote}${imageReferencePreamble(refs.references, loadedDirectImages.length === 1)}${cleanImagePrompt} (Aspect ratio: ${aspectRatio}, Target resolution: ${imageSize})`
        const imagePrompt = buildPromptWithSystemRule(userPromptWithSpecs, systemPrompt)
        contents.push(imagePrompt)

        const generationConfig: any = {
          maxOutputTokens: 32768,
          responseModalities: ['TEXT', 'IMAGE'],
          thinkingConfig: {
            thinkingLevel: thinkingLevel === 'minimal' ? 'MINIMAL' : 'MEDIUM',
          },
          imageConfig: {
            aspectRatio: aspectRatio && aspectRatio !== 'auto' ? aspectRatio : 'auto',
            imageSize: imageSize || '1K',
            outputMimeType: 'image/jpeg',
            personGeneration: 'ALLOW_ALL',
            prominentPeople: 'ALLOW_PROMINENT_PEOPLE',
          },
          safetySettings: [
            { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'OFF' },
            { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'OFF' },
            { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'OFF' },
            { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'OFF' },
            { category: 'HARM_CATEGORY_CIVIC_INTEGRITY', threshold: 'OFF' },
          ],
        }

        const executeSingleImageCall = async () => {
          const imgAi = getImageAiClient()
          const req: any = {
            model: imageModel,
            contents,
            config: generationConfig,
          }
          try {
            return await imgAi.models.generateContent(req)
          } catch (callError: any) {
            const errorMsg = String(callError?.message || '')
            const isImageConfigUnsupported =
              errorMsg.includes('personGeneration parameter is only supported') ||
              errorMsg.includes('outputMimeType parameter is only supported')
            const isSafetySettingsUnsupported =
              errorMsg.includes('HarmCategory') ||
              errorMsg.includes('safety_settings')

            if (isImageConfigUnsupported || isSafetySettingsUnsupported) {
              const sanitizedConfig: any = { ...generationConfig }
              if (isImageConfigUnsupported) {
                sanitizedConfig.imageConfig = {
                  aspectRatio: generationConfig.imageConfig?.aspectRatio || 'auto',
                  imageSize: generationConfig.imageConfig?.imageSize || '1K',
                }
              }
              if (isSafetySettingsUnsupported) {
                delete sanitizedConfig.safetySettings
              }
              const sanitizedReq = {
                ...req,
                config: sanitizedConfig,
              }
              return await imgAi.models.generateContent(sanitizedReq)
            }
            throw callError
          }
        }

        const responses: any[] = []
        if (outputCount <= 1) {
          responses.push(await executeSingleImageCall())
        } else {
          // As in official docs: generate multiple candidates in parallel
          const settled = await Promise.allSettled(
            Array.from({ length: outputCount }, () => executeSingleImageCall())
          )
          for (const s of settled) {
            if (s.status === 'fulfilled' && s.value) {
              responses.push(s.value)
            }
          }
          if (responses.length === 0) {
            const firstErr = settled.find((s) => s.status === 'rejected') as PromiseRejectedResult | undefined
            throw firstErr?.reason || new Error('All image candidate generation attempts failed.')
          }
        }

        const generatedImagesBase64: string[] = []
        let textExplanation = ''

        for (const resp of responses) {
          if (resp?.candidates) {
            for (const cand of resp.candidates) {
              if (cand?.content?.parts) {
                for (const part of cand.content.parts) {
                  if (part.inlineData?.data) {
                    generatedImagesBase64.push(part.inlineData.data)
                  }
                  if (part.text && !textExplanation) {
                    textExplanation = part.text
                  }
                }
              }
            }
          }
        }

        if (generatedImagesBase64.length > 0) {
          const storedImages = await Promise.all(
            generatedImagesBase64.slice(0, 4).map(async (b64, idx) => {
              const imageBytes = Buffer.from(b64, 'base64')
              const stored = await persistGeneratedImage(imageBytes, projectId)
              return {
                url: stored.url,
                size: imageBytes.byteLength,
                provider: stored.provider,
                bunnyPath: stored.bunnyPath,
                warning: stored.warning,
                index: idx + 1,
              }
            })
          )

          const modelDisplayName = 'Gemini Nano Banana 2.1'

          const outputHeader =
            storedImages.length > 1
              ? ` (${storedImages.length} Outputs Rendered)`
              : ' Render Complete'

          return NextResponse.json({
            text:
              textExplanation ||
              `🎨 **${modelDisplayName}${outputHeader}**\n\n• **Prompt:** "${prompt}"\n• **Outputs:** ${storedImages.length} variation${storedImages.length > 1 ? 's' : ''}\n• **Aspect Ratio:** ${aspectRatio}\n• **Resolution:** ${imageSize}\n• **Model:** ${imageModel}\n• **Storage:** ${storedImages[0]?.provider === 'bunny' ? 'Bunny CDN' : 'Local fallback'}\n\n*Ultra-high dynamic range image synthesized directly via Google Vertex AI.*`,
            mediaUrl: storedImages[0].url,
            mediaUrls: storedImages.map((img) => img.url),
            mediaItems: storedImages.map((img, idx) => ({
              id: `img-${Date.now()}-${idx}`,
              url: img.url,
              kind: 'Image',
              mediaMimeType: 'image/png',
              size: img.size,
              storageProvider: img.provider,
              bunnyPath: img.bunnyPath,
              index: idx + 1,
            })),
            outputCount: storedImages.length,
            mediaKind: 'Image',
            mediaMimeType: 'image/png',
            mediaSize: storedImages[0].size,
            storageProvider: storedImages[0].provider,
            bunnyPath: storedImages[0].bunnyPath,
            storageWarning: storedImages[0].warning,
            aspectRatio,
            imageSize,
            model: imageModel,
            systemPrompt: systemPrompt || undefined,
            ...referenceReport(refs),
          })
        }

        // If generation completed without image data (e.g. safety block, policy refusal, or text-only)
        const firstResp = responses[0]
        const candidate = firstResp?.candidates?.[0]
        const finishReason = candidate?.finishReason
        const promptFeedback = firstResp?.promptFeedback

        const failureReason =
          textExplanation ||
          (promptFeedback?.blockReason
            ? `Blocked by Google safety policy: ${promptFeedback.blockReason}`
            : finishReason && finishReason !== 'STOP'
              ? `Image synthesis concluded with status: ${finishReason}`
              : 'Image model completed without returning visual data.')

        const diagnosticDetailsParts: string[] = []
        if (finishReason) diagnosticDetailsParts.push(`Finish Reason: ${finishReason}`)
        if (promptFeedback) {
          diagnosticDetailsParts.push('\n--- Prompt Feedback ---')
          diagnosticDetailsParts.push(JSON.stringify(promptFeedback, null, 2))
        }
        if (candidate?.safetyRatings) {
          diagnosticDetailsParts.push('\n--- Safety Ratings ---')
          diagnosticDetailsParts.push(JSON.stringify(candidate.safetyRatings, null, 2))
        }
        if (diagnosticDetailsParts.length === 0) {
          diagnosticDetailsParts.push(JSON.stringify(firstResp || responses, null, 2))
        }

        return NextResponse.json(
          {
            error: `Image Model Error: ${failureReason}`,
            text: textExplanation || undefined,
            details: diagnosticDetailsParts.join('\n'),
            model: imageModel,
            resolution: imageSize,
            statusCode: 400,
            isError: true,
            ...referenceReport(refs),
          },
          { status: 400 }
        )
      } catch (imageErr: any) {
        console.warn('Image generation error notice:', imageErr)
        const parsed = parseGenAiError(imageErr)

        return NextResponse.json(
          {
            error: `Image Model Error: ${parsed.message}`,
            details: parsed.details || JSON.stringify(imageErr, null, 2),
            actionHint: parsed.actionHint,
            actionUrl: parsed.actionUrl,
            statusCode: parsed.status,
            model: imageModel,
            resolution: imageSize,
            isError: true,
            ...referenceReport(refs),
          },
          { status: 500 }
        )
      }
    }

    // ==========================================
    // 2. VIDEO GENERATION PIPELINE
    // Strictly uses Gemini Omni Flash (`gemini-omni-1.1-flash`)
    // Supports 720p, 1080p, 360p, 4k, multi-turn editing & extensions
    // ==========================================
    // Google GenAI Gemini Omni Flash native aspect ratio values are "16:9" (default landscape) and "9:16" (portrait).
    // For all other aspect ratios (1:1, 4:3, 21:9, 3:2, 2:3, 4:5), map to the closest native container stream,
    // and inject cinematic framing composition instructions into the prompt.
    const omniAspectRatio: '16:9' | '9:16' =
      aspectRatio === '9:16' || aspectRatio === '2:3' || aspectRatio === '4:5' ? '9:16' : '16:9'

    // Separate video inputs (up to 3 for Gemini Omni) and direct image attachments.
    // Classify by media kind FIRST, then cap at 3: attachments beyond the video cap must be
    // dropped, never reclassified as images — a 4th clip sent with mime_type "video/mp4" on the
    // image path would shift @Image numbering and corrupt tagged <IMAGE_REF_N> bindings.
    const isVideoAttachment = (a: any) =>
      a?.kind === 'Video' || isVideoMedia(a?.kind, a?.uploadUrl || a?.dataUrl || a?.name || a?.mimeType)
    const allVideoAttachments = rawAttachments.filter(isVideoAttachment)
    const normalizedVideoDuration = normalizeOutputVideoDuration(rawVideoDuration, {
      isInterpolation: videoTask === 'interpolate',
      isExtension: videoTask === 'extend',
    })
    const parsedOutputDurationSeconds = normalizedVideoDuration
      ? Number.parseInt(normalizedVideoDuration, 10)
      : 10
    // Gemini Omni 1.2 Flash docs: Videos from 11 to 15 seconds support 1 reference video
    // (up to 3s long), while videos from 3 to 10 seconds support up to 3 reference videos.
    const maxVideosAllowed =
      videoTask !== 'extend' && videoTask !== 'edit' && parsedOutputDurationSeconds >= 11
        ? 1
        : MAX_VIDEOS_PER_REQUEST
    if (allVideoAttachments.length > maxVideosAllowed) {
      console.warn(
        `Gemini Omni supports up to ${maxVideosAllowed} video(s) per request for ${parsedOutputDurationSeconds}s output; dropping ${allVideoAttachments.length - maxVideosAllowed} extra video attachment(s).`
      )
    }
    const videoAttachments = allVideoAttachments.slice(0, maxVideosAllowed)
    const directImageAttachments = rawAttachments.filter((a) => !isVideoAttachment(a))

    const loadedVideos: { data: string; mimeType: string }[] = []
    let totalDirectBytes = 0

    const loadedVideoResults = await Promise.all(
      videoAttachments.map(async (v) => {
        const data = await loadAttachmentBase64Async(v)
        if (!data) return null
        const mimeType = inferMediaMimeType(v.dataUrl || v.uploadUrl || v.name, v.mimeType, 'video/mp4')
        return { data, mimeType }
      })
    )
    for (const v of loadedVideoResults) {
      if (v) {
        loadedVideos.push(v)
        totalDirectBytes += base64ByteLength(v.data)
      }
    }

    const loadedImages: { data: string; mimeType: string; name?: string }[] = []
    const loadedImageResults = await Promise.all(
      directImageAttachments.map(async (img) => {
        const data = await loadAttachmentBase64Async(img)
        if (!data) return null
        const mimeType = inferMediaMimeType(img.dataUrl || img.uploadUrl || img.name, img.mimeType, 'image/png')
        return { data, mimeType, name: img.name }
      })
    )
    for (const img of loadedImageResults) {
      if (img) {
        loadedImages.push(img)
        totalDirectBytes += base64ByteLength(img.data)
      }
    }

    // The client (and, for API callers, the server) may add a keyframe for the speech-edit
    // fallback. It must not travel in the main edit/extend payload: the docs use extra images
    // there as subject references, while this frame is just a continuation anchor.
    const AUTO_FRAME_NAMES = new Set(['last_frame.png', 'keyframe.png', 'fallback_frame.png'])
    const isAutoFrameImage = (img: { name?: string }) => Boolean(img.name && AUTO_FRAME_NAMES.has(img.name))

    const primaryKind: PrimaryMediaKind = loadedVideos.length > 0 ? 'video' : loadedImages.length > 0 ? 'image' : null

    const isExtendOrEdit = videoTask === 'extend' || videoTask === 'edit'

    // Number of images the user actually attached (chips). Auto keyframes are kept in
    // `loadedImages` for the speech-edit fallback but filtered out of the main payload, or
    // they would occupy an Image slot and shift <IMAGE_REF_N>.
    const userImageCount = loadedImages.length
    const userAttachedImages = loadedImages
      .slice(0, userImageCount)
      .filter((img) => !isAutoFrameImage(img))
    const userAttachedImageCount = userAttachedImages.length

    // Extend/edit DO accept reference images (docs: "Extending with reference media" —
    // input [video, image, text] with the subject bound as <IMAGE_REF_0>; @ImageN numbers
    // image parts only, so the first image is @Image1). Tagged references ride along as
    // auxiliary images; only the source clip count is restricted.
    // Filter out positional @Image1..@ImageN / @Video1..@VideoM tags when direct attachments
    // occupy those slots so they bind directly to the attached media instead of querying Convex.
    const videoRefTags =
      userAttachedImageCount > 0 || loadedVideos.length > 0
        ? referenceTags.filter((t) => !isPositionalDirectTag(t, userAttachedImageCount, loadedVideos.length))
        : referenceTags

    // Documented Omni limit: edit/extend take exactly one source clip (up to 15s on Omni 1.2 Flash,
    // 10s on Omni 1.1 Flash). Probe the real bytes with ffmpeg rather than trusting the client;
    // standalone requests are rejected before any model call, and the measured length is remembered for the prompt.
    const maxSourceSecondsForModel = getMaxSourceVideoSeconds(modelParam)
    let sourceVideoSeconds: number | null = null
    if (isExtendOrEdit && loadedVideos.length > 0) {
      sourceVideoSeconds = await probeVideoDurationFromBase64Video(loadedVideos[0].data)
      // With previous_interaction_id the binary is never sent — the model edits the previous
      // turn's clip, so only validate (and describe) a clip that actually travels as Video1.
      if (!previousInteractionId) {
        const durationVerdict = validateSourceVideoDuration(
          sourceVideoSeconds,
          videoTask === 'edit' ? 'edit' : 'extend',
          maxSourceSecondsForModel
        )
        if (!durationVerdict.ok) {
          return NextResponse.json(
            {
              error: `Gemini Omni Video Error: ${durationVerdict.message}`,
              isError: true,
              statusCode: 400,
              model: modelParam && modelParam.includes('omni') ? modelParam : 'gemini-omni-1.1-flash-preview',
              resolution: videoResolution,
              sourceVideoSeconds,
              maxSourceVideoSeconds: maxSourceSecondsForModel,
            },
            { status: 400 }
          )
        }
        if (sourceVideoSeconds !== null) {
          console.info(
            `Gemini Omni ${videoTask}: source clip measured at ${sourceVideoSeconds.toFixed(2)}s (limit ${maxSourceSecondsForModel}s).`
          )
        }
      } else {
        sourceVideoSeconds = null
      }
    }

    // If extending or editing and the client did not supply a keyframe, extract one from the
    // source video (last frame for extend, first/last for edit) to guarantee a seamless
    // fallback if Google rejects speech edits. It is prepended to `loadedImages` so the
    // fallback binder treats it as Image1 and user reference images start at Image2.
    if (isExtendOrEdit && loadedImages.some(isAutoFrameImage)) {
      const autoFrames = loadedImages.filter(isAutoFrameImage)
      const nonAutoFrames = loadedImages.filter((img) => !isAutoFrameImage(img))
      loadedImages.splice(0, loadedImages.length, ...autoFrames, ...nonAutoFrames)
    } else if (isExtendOrEdit && loadedVideos.length > 0 && !loadedImages.some(isAutoFrameImage)) {
      try {
        const frameBase64 =
          videoTask === 'edit'
            ? (await extractFirstFrameFromBase64Video(loadedVideos[0].data)) ||
            (await extractLastFrameFromBase64Video(loadedVideos[0].data))
            : await extractLastFrameFromBase64Video(loadedVideos[0].data)
        if (frameBase64) {
          loadedImages.unshift({
            data: frameBase64,
            mimeType: 'image/png',
            name: 'fallback_frame.png',
          })
        }
      } catch (err) {
        console.warn('Frame extraction notice:', err)
      }
    }

    // Interpolation guard: a first/last frame transition needs at least a starting image.
    // Without one, Vertex AI rejects image_to_video or silently generates text_to_video.
    if (videoTask === 'interpolate' && loadedImages.length === 0) {
      return NextResponse.json(
        {
          error:
            'Interpolation needs a first frame image. Add a FIRST FRAME (Image1) and a LAST FRAME (Image2) in the interpolation boxes.',
          isError: true,
          statusCode: 400,
          model: 'gemini-omni-1.1-flash',
          resolution: videoResolution,
        },
        { status: 400 }
      )
    }

    let refs: ReferenceResolution = { references: [], applied: [], missing: [], skipped: [] }
    if (videoRefTags.length > 0) {
      // Image budget for the video pipeline: every image part counts against the model cap
      // (direct attachments included), except for the extend/edit keyframe which is reserved
      // for the speech-edit fallback and never sent in the main payload.
      // Deriving it from the parts actually sent keeps @Image numbering and the cap aligned.
      const imagesActuallySent = isExtendOrEdit ? userAttachedImageCount : loadedImages.length
      const remainingImageSlots = Math.max(
        0,
        MAX_IMAGES_PER_REQUEST.video - imagesActuallySent
      )
      try {
        refs = await resolveReferences(videoRefTags, {
          limit: remainingImageSlots,
          byteBudget: MAX_INLINE_REQUEST_BYTES - totalDirectBytes,
          clientReferences,
          projectId,
        })
      } catch (refErr) {
        // A text_to_video request cannot use reference images at all, so a failed lookup must
        // not fail the generation. Report the tags as missing and continue.
        if (videoTask === 'text_to_video' && loadedVideos.length === 0 && loadedImages.length === 0) {
          console.warn('Reference lookup failed on a text_to_video request; continuing without refs:', refErr)
          refs = { references: [], applied: [], missing: videoRefTags, skipped: [] }
        } else {
          return referenceLookupError(refErr, 'gemini-omni-1.1-flash')
        }
      }
    }

    // Deduplicate reference images: two @TAGs pointing at the same file must not be uploaded
    // twice (that would consume an extra image slot and shift every later <IMAGE_REF_n>).
    // The second tag adopts the first tag's slot via `duplicateOf`.
    if (refs.references.length > 1) {
      const seen = new Map<string, string>()
      const deduped: typeof refs.references = []
      for (const reference of refs.references) {
        const identity = `${reference.mimeType || ''}:${reference.data}`
        const originalTag = seen.get(identity)
        if (originalTag) {
          deduped.push({ ...reference, duplicateOf: originalTag })
        } else {
          seen.set(identity, reference.tag)
          deduped.push(reference)
        }
      }
      refs = { ...refs, references: deduped }
    }

    // Only unique images become input parts; duplicates bind to an existing <IMAGE_REF_n>.
    const uniqueRefs = refs.references.filter((r) => !r.duplicateOf)

    try {
      const inputParts: any[] = []
      const originalSourceVideoBase64 = loadedVideos[0]?.data || ''
      let strippedSourceAudioForEdit = false

      // Vertex AI Gemini Omni rule for `edit`:
      // When a source MP4 video contains a speech/audio track, Vertex AI rejects `task: "edit"`
      // with "The model is currently unable to process speech edits."
      // By stripping the audio stream from the input MP4 before sending `Video1` to `task: "edit"`
      // and losslessly restoring the original audio stream onto the edited output MP4 via ffmpeg,
      // visual video edits work on any speech video while keeping the original voice 100% intact.
      if (
        videoTask === 'edit' &&
        loadedVideos.length > 0 &&
        typeof hasMp4AudioTrack === 'function' &&
        hasMp4AudioTrack(originalSourceVideoBase64)
      ) {
        try {
          const silentVideoBase64 = await stripAudioFromBase64Video(originalSourceVideoBase64)
          if (silentVideoBase64) {
            loadedVideos[0] = { ...loadedVideos[0], data: silentVideoBase64 }
            strippedSourceAudioForEdit = true
          }
        } catch (stripErr) {
          console.warn('Proactive audio strip for video edit notice:', stripErr)
        }
      }

      // Vertex AI rule: Exactly one input video is required for extend/edit task.
      // Auxiliary *reference images* ARE allowed (docs: video + image + text), but only a
      // single source video may be sent — multi-video prompting is unsupported.
      // Only user-attached images are sent here; the auto-extracted keyframe is reserved for
      // the speech-edit fallback so it never steals an <IMAGE_REF_N> slot.
      let extendImageCount = 0
      const userImages = userAttachedImages
      if (isExtendOrEdit) {
        if (previousInteractionId) {
          // Multi-turn extend/edit interaction:
          // The previous video session is already loaded in Vertex AI via previous_interaction_id.
          // DO NOT send loadedVideos[0] in inputParts!
          // Sending a video binary alongside previous_interaction_id triggers Vertex AI speech edit restrictions:
          // "The model is currently unable to process speech edits."
          // Reference images remain allowed: they are new subjects, not the source video.
          for (const img of userImages) {
            inputParts.push({
              type: 'image',
              data: img.data,
              mime_type: img.mimeType,
            })
            extendImageCount++
          }
          for (const reference of uniqueRefs) {
            inputParts.push({ type: 'image', data: reference.data, mime_type: reference.mimeType })
            extendImageCount++
          }
        } else if (loadedVideos.length > 0) {
          // Standalone extend/edit: exactly one video input is provided (extra clips ignored
          // because cross-video referencing is unsupported).
          if (loadedVideos.length > 1) {
            console.warn(
              `Gemini Omni ${videoTask} accepts a single source video; ignoring ${loadedVideos.length - 1} extra clip(s).`
            )
          }
          inputParts.push({
            type: 'video',
            data: loadedVideos[0].data,
            mime_type: loadedVideos[0].mimeType || 'video/mp4',
            name: 'Video1',
          })
          // Then the reference/auxiliary images. @ImageN numbers image parts only, so the
          // first auxiliary image is Image1 (the source video is @Video1, not an image slot).
          for (const img of userImages) {
            inputParts.push({
              type: 'image',
              data: img.data,
              mime_type: img.mimeType,
            })
            extendImageCount++
          }
          for (const reference of uniqueRefs) {
            inputParts.push({ type: 'image', data: reference.data, mime_type: reference.mimeType })
            extendImageCount++
          }
        } else {
          return NextResponse.json(
            {
              error: `Gemini Omni Video Error: Exactly one input video is required for ${videoTask} task. Please ensure the video to ${videoTask} is attached.`,
              isError: true,
              statusCode: 400,
              model: 'gemini-omni-1.1-flash',
              resolution: videoResolution,
            },
            { status: 400 }
          )
        }
      } else {
        // 1. Add video source / reference clips (up to 3).
        // Current Omni 1.1 docs use {"type":"video"}; older cookbook cells that used
        // {"type":"document"} for an uploaded clip are stale.
        for (let i = 0; i < loadedVideos.length; i++) {
          const v = loadedVideos[i]
          inputParts.push({
            type: 'video',
            data: v.data,
            mime_type: v.mimeType,
            name: `Video${i + 1}`,
          })
        }

        // 2. Add direct image inputs (e.g. start frame or direct image references)
        for (const img of loadedImages) {
          inputParts.push({
            type: 'image',
            data: img.data,
            mime_type: img.mimeType,
          })
        }

        // 3. @TAG reference images from Convex / client project media
        for (const reference of uniqueRefs) {
          inputParts.push({ type: 'image', data: reference.data, mime_type: reference.mimeType })
        }
      }

      // Assemble descriptive prompt with camera motion and audio directives
      let directives = ''
      if (cameraPreset) {
        directives += `. Camera: ${cameraPreset}`
      }
      if (audioMood) {
        directives += `. Audio: ${audioMood}`
      }
      if (aspectRatio && aspectRatio !== '16:9' && aspectRatio !== '9:16') {
        directives += `. Composition: ${aspectRatio} aspect ratio framing`
      }
      const rawPromptWithSystem = buildPromptWithSystemRule(prompt, systemPrompt)
      const promptWithSystem =
        videoTask === 'edit' ? sanitizeVisualEditPrompt(rawPromptWithSystem) : rawPromptWithSystem
      // The speech-edit fallback switches to image_to_video from a keyframe; repeat the
      // measured source length so the "edit only that clip" instruction survives the switch.
      const fallbackDirectives = isExtendOrEdit
        ? `${directives} ${sourceVideoPromptNote(sourceVideoSeconds, videoTask === 'edit' ? 'edit' : 'extend', maxSourceSecondsForModel)}`
        : directives
      // Interpolation guard: the frame roles must be declared explicitly, otherwise the model
      // falls back to treating Image1 as a plain start-frame reference.
      const interpolationPrompt = videoTask === 'interpolate' && !promptWithSystem.includes('<FIRST_FRAME>')
        ? `<FIRST_FRAME> <LAST_FRAME> ${promptWithSystem}`
        : promptWithSystem

      // Resolve the task before binding the prompt: a media-only request with no explicit task
      // is reference_to_video, so a single attached image must be declared as a reference
      // (`<IMAGE_REF_0>`) rather than accidentally promoted to a start frame.
      const effectiveTask = resolveOmniTask(videoTask, {
        referenceCount: refs.references.length,
        directImageCount: loadedImages.length,
        videoCount: loadedVideos.length,
        primary: primaryKind,
        hasPreviousInteraction: Boolean(previousInteractionId),
      })

      // Safety check: Vertex AI strictly rejects 'image_to_video' if no image part exists in inputParts
      const totalImagesInInput = loadedImages.length + refs.references.length
      let safeEffectiveTask =
        effectiveTask === 'image_to_video' && totalImagesInInput === 0
          ? 'text_to_video'
          : effectiveTask

      // USER REQUIREMENT: If images are present (attached or references), Omni model must use 'reference_to_video', NOT 'text_to_video'
      if (totalImagesInInput > 0 && safeEffectiveTask === 'text_to_video' && !isExtendOrEdit) {
        safeEffectiveTask = 'reference_to_video'
      }

      // Vertex AI Gemini Omni rule: When multiple images are provided (2 or more), task must strictly be 'reference_to_video', NOT 'image_to_video'
      // EXCEPTION — interpolation: the two frames are the declared FIRST/LAST sources, not character
      // references, so the task must stay 'image_to_video'.
      const isInterpolationTask = videoTask === 'interpolate'
      if (totalImagesInInput > 1 && safeEffectiveTask === 'image_to_video' && !isExtendOrEdit && !isInterpolationTask) {
        safeEffectiveTask = 'reference_to_video'
      }

      // The binder needs role intent, not necessarily the payload task: an explicit
      // image_to_video still means "Image1 is the start frame" when only 1 direct image is attached
      // (or when Image1 is explicitly named as a start/keyframe), whereas attaching 2+ regular user
      // images means all attached images are visual references (<IMAGE_REF_0>, <IMAGE_REF_1>, ...).
      const hasExplicitStartFrame =
        videoTask === 'image_to_video' &&
        (loadedImages.length === 1 ||
          isAutoFrameImage(loadedImages[0] ?? {}) ||
          /^(?:first|start)_?frame/i.test(loadedImages[0]?.name || ''))
      const binderTask =
        videoTask === 'interpolate'
          ? 'interpolate'
          : hasExplicitStartFrame
            ? 'image_to_video'
            : videoTask === 'edit' || videoTask === 'extend'
              ? videoTask
              : safeEffectiveTask

      const videoPromptText = isExtendOrEdit
        ? bindOmniExtendReferences(interpolationPrompt, refs.references, {
          hasSourceVideo: Boolean(!previousInteractionId && loadedVideos.length > 0),
          usesPreviousInteraction: Boolean(previousInteractionId),
          directImageCount: extendImageCount - uniqueRefs.length,
          directImageNames: userImages.map((img) => img.name),
          task: binderTask,
          suffix: directives || '',
          sourceSeconds: sourceVideoSeconds,
          maxSourceSeconds: maxSourceSecondsForModel,
        })
        : bindOmniReferencePrompt(
          interpolationPrompt,
          refs.references,
          primaryKind,
          directives,
          loadedVideos.length,
          loadedImages.length,
          binderTask,
          loadedImages.map((img) => img.name)
        )
      // Parallel takes 2..N and standalone retries do not send previous_interaction_id;
      // they send the clip bytes instead. Bind the prompt for that exact payload, otherwise
      // it would wrongly say "the previous turn's video" / <PREVIOUS_VIDEO>.
      const standaloneVideoPromptText =
        isExtendOrEdit && previousInteractionId
          ? bindOmniExtendReferences(interpolationPrompt, refs.references, {
            hasSourceVideo: loadedVideos.length > 0,
            usesPreviousInteraction: false,
            directImageCount: extendImageCount - uniqueRefs.length,
            directImageNames: userImages.map((img) => img.name),
            task: binderTask,
            suffix: directives || '',
            sourceSeconds: sourceVideoSeconds,
            maxSourceSeconds: maxSourceSecondsForModel,
          })
          : videoPromptText
      // When a parallel take cannot use previous_interaction_id and there are no clip bytes,
      // it falls back to the extracted/user keyframe. Bind that image-only payload with image
      // roles instead of leaving a <PREVIOUS_VIDEO> declaration that no part can satisfy.
      const standaloneKeyframePromptText =
        isExtendOrEdit && previousInteractionId
          ? bindOmniReferencePrompt(
            buildContinuationPrompt(
              promptWithSystem,
              videoTask === 'edit' ? 'edit' : 'extend',
              fallbackDirectives
            ),
            refs.references,
            'image',
            '',
            0,
            loadedImages.length,
            'image_to_video',
            loadedImages.map((img) => img.name)
          )
          : videoPromptText

      inputParts.push({
        type: 'text',
        text: videoPromptText,
      })

      // Configure video response format with user-selected resolution (default: 720p),
      // optional duration ("3s" to "15s", clamped to "3s"–"10s" for interpolation/extension),
      // and delivery mode ("inline" default, or "uri" for >4MB videos).
      // Vertex AI Gemini Omni Video rule:
      // "Aspect ratio cannot be set in response format for extend task."
      // For extend (and edit) tasks, aspect_ratio is strictly disallowed in response_format
      // because dimensions and aspect ratio are determined by the source video being extended/edited.
      // It is only allowed for initial generation (text_to_video, image_to_video, reference_to_video).
      const effectiveDuration = normalizeOutputVideoDuration(rawVideoDuration, {
        isInterpolation: isInterpolationTask,
        isExtension: videoTask === 'extend',
      })
      // Vertex AI rule for `edit`: edited video duration must match the source video's duration,
      // so `duration` must be omitted from response_format on `edit` (otherwise a 6.4s clip
      // fails with "Edited video duration (6.4s) does not match config duration (10s)").
      const baseResponseFormat: any = {
        type: 'video',
        resolution: videoResolution, // '720p' (default), '1080p', '360p', '4k'
        delivery: videoDelivery,
        ...(effectiveDuration && videoTask !== 'edit' ? { duration: effectiveDuration } : {}),
      }
      const responseFormatWithAspect: any = {
        type: 'video',
        resolution: videoResolution,
        delivery: videoDelivery,
        ...(effectiveDuration ? { duration: effectiveDuration } : {}),
        aspect_ratio: omniAspectRatio,
      }
      const responseFormat: any = isExtendOrEdit ? baseResponseFormat : responseFormatWithAspect

      const inputPayload = inputParts.length === 1 && inputParts[0].type === 'text'
        ? videoPromptText
        : inputParts

      // STRICT RULE: Video strictly uses the service account JSON file (client_secrets.json) with Vertex AI (vertexai: true).
      // Supports both Gemini Omni 1.2 Flash (`gemini-omni-1.2-flash`)
      // and Gemini Omni 1.1 Flash (`gemini-omni-1.1-flash-preview` / `gemini-omni-1.1-flash`),
      // prioritizing whichever Omni model the caller requested.
      const normalizedModelParam =
        modelParam === 'gemini-omni-1.2-flash-preview' ? 'gemini-omni-1.2-flash' : modelParam
      const primaryOmniModel =
        normalizedModelParam && normalizedModelParam.includes('omni')
          ? normalizedModelParam
          : normalizedModelParam
            ? 'gemini-omni-1.1-flash-preview'
            : 'gemini-omni-1.2-flash'
      const candidateModels = [
        primaryOmniModel,
        'gemini-omni-1.2-flash',
        'gemini-omni-1.1-flash-preview',
        'gemini-omni-1.1-flash',
        'gemini-omni-flash-preview',
      ].filter((v, idx, arr) => arr.indexOf(v) === idx)

      let lastCallError: any = null
      let currentInteraction: any = null

      // STRICT RULE: Video uses the service account JSON file only with Vertex AI, never the API key.
      const videoClient = getVideoAiClient()

      const buildCreatePayload = (candidateModel: string, takeIdx = 0) => {
        const usePreviousInteraction = Boolean(previousInteractionId && takeIdx === 0)
        let effectiveInput = inputPayload
        let effectiveTaskForTake = safeEffectiveTask

        if (isExtendOrEdit && !usePreviousInteraction) {
          // Independent branch for parallel takes 2..N: provide standalone video (or image
          // frame) input. Reference images must ride along so take 2..N match take 1.
          if (loadedVideos.length > 0) {
            effectiveInput = [
              {
                type: 'video',
                data: loadedVideos[0].data,
                mime_type: loadedVideos[0].mimeType || 'video/mp4',
                name: 'Video1',
              },
              ...userImages.map((img) => ({
                type: 'image',
                data: img.data,
                mime_type: img.mimeType || 'image/png',
              })),
              ...uniqueRefs.map((reference) => ({
                type: 'image',
                data: reference.data,
                mime_type: reference.mimeType,
              })),
              {
                type: 'text',
                text: standaloneVideoPromptText,
              },
            ]
            effectiveTaskForTake = videoTask === 'edit' ? 'edit' : 'extend'
          } else if (loadedImages.length > 0) {
            // No source clip: the keyframe becomes the start frame. Use the image-only bound
            // prompt so take 2..N never declare a <PREVIOUS_VIDEO> that isn't in the request.
            effectiveInput = [
              ...loadedImages.map((img) => ({
                type: 'image',
                data: img.data,
                mime_type: img.mimeType || 'image/png',
              })),
              ...uniqueRefs.map((reference) => ({
                type: 'image',
                data: reference.data,
                mime_type: reference.mimeType,
              })),
              {
                type: 'text',
                text: standaloneKeyframePromptText,
              },
            ]
            effectiveTaskForTake = 'image_to_video'
          }
        }

        const isTaskExtendOrEdit =
          isExtendOrEdit ||
          effectiveTaskForTake === 'extend' ||
          effectiveTaskForTake === 'edit' ||
          usePreviousInteraction
        const takeResponseFormat = isTaskExtendOrEdit ? baseResponseFormat : responseFormatWithAspect

        const payload: any = {
          model: candidateModel,
          input: effectiveInput,
          response_format: takeResponseFormat,
          ...(usePreviousInteraction ? { previous_interaction_id: previousInteractionId } : {}),
          ...(body.store !== undefined ? { store: body.store } : {}),
          ...(body.background !== undefined ? { background: body.background } : {}),
        }

        // Conversational edits/extensions that chain from `previous_interaction_id` omit
        // `video_config.task`. Standalone requests (including standalone `edit` and `extend`
        // with `[video, image, text]` reference images) MUST set `video_config.task`, because
        // omitting `task` on a standalone request causes Vertex AI to default to initial
        // generation (`reference_to_video`) instead of editing/extending `Video1`.
        if (effectiveTaskForTake && !usePreviousInteraction) {
          payload.generation_config = {
            video_config: {
              task: effectiveTaskForTake, // 'text_to_video' | 'image_to_video' | 'reference_to_video' | 'extend' | 'edit'
            },
          }
        }
        return payload
      }

      const runSingleInteraction = async (takeIndex: number) => {
        let interaction: any = null
        let lastErr: any = null

        if (takeIndex > 0) {
          // Stagger parallel requests slightly to prevent Vertex AI concurrency limits
          await new Promise((r) => setTimeout(r, takeIndex * 1500))
        }

        for (const candidateModel of candidateModels) {
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              const createPayload = buildCreatePayload(candidateModel, takeIndex)
              interaction = await videoClient.interactions.create(createPayload)
              if (interaction) break
            } catch (mErr: any) {
              const mErrStr = mErr?.message || String(mErr)
              console.warn(`[Take ${takeIndex + 1}] interactions.create with ${candidateModel} error:`, mErrStr)
              lastErr = mErr

              // If rate limit / 429 / resource exhausted, pause and retry
              if (mErrStr.includes('429') || mErrStr.toLowerCase().includes('resource') || mErrStr.toLowerCase().includes('quota')) {
                console.info(`[Take ${takeIndex + 1}] Hit concurrency limit, pausing 2.5s before retry...`)
                await new Promise((r) => setTimeout(r, 2500))
                continue
              }

              const isSpeechErr =
                mErrStr.toLowerCase().includes('speech edit') ||
                mErrStr.toLowerCase().includes('speech edits') ||
                mErrStr.includes('UNABLE_TO_PROCESS_SPEECH_EDITS')

              // If previousInteractionId failed (and not a speech edit error), retry as a standalone extend interaction
              if (previousInteractionId && !isSpeechErr && loadedVideos.length > 0) {
                try {
                  console.info(`[Take ${takeIndex + 1}] Retrying extend as standalone payload with loaded video...`)
                  const fallbackInputParts: any[] = [
                    {
                      type: 'video',
                      data: loadedVideos[0].data,
                      mime_type: loadedVideos[0].mimeType || 'video/mp4',
                      name: 'Video1',
                    },
                    ...userImages.map((img) => ({
                      type: 'image',
                      data: img.data,
                      mime_type: img.mimeType || 'image/png',
                    })),
                    ...uniqueRefs.map((reference) => ({
                      type: 'image',
                      data: reference.data,
                      mime_type: reference.mimeType,
                    })),
                    {
                      type: 'text',
                      text: standaloneVideoPromptText,
                    },
                  ]
                  const fallbackPayload: any = {
                    model: candidateModel,
                    input: fallbackInputParts,
                    response_format: baseResponseFormat,
                    generation_config: {
                      video_config: {
                        task: videoTask === 'edit' ? 'edit' : 'extend',
                      },
                    },
                  }
                  interaction = await videoClient.interactions.create(fallbackPayload)
                  if (interaction) break
                } catch (fallbackErr: any) {
                  console.warn(`[Take ${takeIndex + 1}] Standalone fallback error:`, fallbackErr?.message || fallbackErr)
                  lastErr = fallbackErr
                }
              }

              // SPEECH EDIT FALLBACK (Synchronous):
              // 1. First, if we have a source video whose audio stream was not yet stripped, strip
              //    its audio track (`Video1`) and retry `task: "edit"` / `"extend"` with the full
              //    silent video + reference images (restoring the original audio on `edit` via ffmpeg).
              // 2. Only if audio stripping is unavailable or still rejected, fall back to a keyframe
              //    `image_to_video` continuation.
              if (isSpeechErr && (isExtendOrEdit || loadedVideos.length > 0)) {
                if (
                  loadedVideos.length > 0 &&
                  !strippedSourceAudioForEdit &&
                  typeof stripAudioFromBase64Video === 'function'
                ) {
                  try {
                    const silentFallbackBase64 = await stripAudioFromBase64Video(originalSourceVideoBase64)
                    if (silentFallbackBase64) {
                      loadedVideos[0] = { ...loadedVideos[0], data: silentFallbackBase64 }
                      strippedSourceAudioForEdit = videoTask === 'edit'
                      const silentVideoPayload: any = {
                        model: candidateModel,
                        input: [
                          {
                            type: 'video',
                            data: silentFallbackBase64,
                            mime_type: loadedVideos[0].mimeType || 'video/mp4',
                            name: 'Video1',
                          },
                          ...userImages.map((img) => ({
                            type: 'image',
                            data: img.data,
                            mime_type: img.mimeType || 'image/png',
                          })),
                          ...uniqueRefs.map((reference) => ({
                            type: 'image',
                            data: reference.data,
                            mime_type: reference.mimeType,
                          })),
                          {
                            type: 'text',
                            text: sanitizeVisualEditPrompt(standaloneVideoPromptText),
                          },
                        ],
                        response_format: baseResponseFormat,
                        generation_config: {
                          video_config: {
                            task: videoTask === 'edit' ? 'edit' : 'extend',
                          },
                        },
                      }
                      interaction = await videoClient.interactions.create(silentVideoPayload)
                      if (interaction) break
                    }
                  } catch (silentRetryErr: any) {
                    console.warn(`[Take ${takeIndex + 1}] Silent video edit retry notice:`, silentRetryErr?.message || silentRetryErr)
                    lastErr = silentRetryErr
                  }
                }

                if (!loadedImages.some(isAutoFrameImage) && loadedVideos.length > 0) {
                  try {
                    const frameBase64 =
                      videoTask === 'edit'
                        ? (await extractFirstFrameFromBase64Video(loadedVideos[0].data)) ||
                        (await extractLastFrameFromBase64Video(loadedVideos[0].data))
                        : await extractLastFrameFromBase64Video(loadedVideos[0].data)
                    if (frameBase64) {
                      loadedImages.unshift({
                        data: frameBase64,
                        mimeType: 'image/png',
                        name: 'fallback_frame.png',
                      })
                    }
                  } catch (frameErr) {
                    console.warn(`[Take ${takeIndex + 1}] Keyframe extraction notice:`, frameErr)
                  }
                }

                if (loadedImages.length > 0) {
                  try {
                    const orderedFallbackImages = [
                      ...loadedImages.filter(isAutoFrameImage),
                      ...loadedImages.filter((img) => !isAutoFrameImage(img)),
                    ]
                    const continuationPrompt = buildContinuationPrompt(
                      promptWithSystem,
                      videoTask === 'edit' ? 'edit' : 'extend',
                      fallbackDirectives
                    )
                    console.info(`[Take ${takeIndex + 1}] Speech edit detected. Falling back to seamless image_to_video continuation from keyframe with prompt: "${continuationPrompt}"`)
                    // Carry the user's reference images through the fallback instead of
                    // silently dropping them — the keyframe becomes the start frame
                    // (Image1) and references follow at Image2, Image3, ...
                    const fallbackText =
                      refs.references.length > 0 || orderedFallbackImages.length > 1
                        ? bindOmniReferencePrompt(
                          continuationPrompt,
                          refs.references,
                          'image',
                          '',
                          0, // no video part is sent on this fallback — only images + text
                          orderedFallbackImages.length,
                          'image_to_video',
                          orderedFallbackImages.map((img) => img.name)
                        )
                        : continuationPrompt
                    const imgFallbackPayload: any = {
                      model: candidateModel,
                      input: [
                        ...orderedFallbackImages.map((img) => ({
                          type: 'image',
                          data: img.data,
                          mime_type: img.mimeType || 'image/png',
                        })),
                        ...uniqueRefs.map((reference) => ({
                          type: 'image',
                          data: reference.data,
                          mime_type: reference.mimeType,
                        })),
                        {
                          type: 'text',
                          text: fallbackText,
                        },
                      ],
                      response_format: responseFormatWithAspect,
                      generation_config: {
                        video_config: {
                          task: 'image_to_video',
                        },
                      },
                    }
                    interaction = await videoClient.interactions.create(imgFallbackPayload)
                    if (interaction) {
                      ; (interaction as any).__usedImageFallback = true
                      break
                    }
                  } catch (imgErr: any) {
                    console.warn(`[Take ${takeIndex + 1}] Synchronous image_to_video fallback error:`, imgErr?.message || imgErr)
                    lastErr = imgErr
                  }
                }
              }

              break
            }
          }
          if (interaction) break
        }

        if (!interaction) {
          throw lastErr || new Error(`Failed to initiate interaction for video take ${takeIndex + 1}`)
        }

        let pollAttempts = 0
        const maxPollAttempts = 40 // up to ~80 seconds polling
        while (
          interaction &&
          (interaction.status === 'in_progress' || interaction.status === 'pending') &&
          pollAttempts < maxPollAttempts
        ) {
          await new Promise((resolve) => setTimeout(resolve, 2000))
          pollAttempts++
          try {
            if (videoClient?.interactions?.get) {
              interaction = await videoClient.interactions.get(interaction.id)
            }
          } catch (pollErr) {
            console.warn(`Poll notice for take ${takeIndex + 1}:`, pollErr)
          }
        }

        // SPEECH EDIT FALLBACK (Asynchronous during polling):
        // Google Omni returns "The model is currently unable to process speech edits"
        // if an existing video with speech/audio is extended or edited.
        if (interaction?.status === 'failed' || interaction?.error) {
          const errString = JSON.stringify(interaction.error || interaction).toLowerCase()
          const isSpeechError =
            errString.includes('speech edit') ||
            errString.includes('speech edits') ||
            errString.includes('unable_to_process_speech_edits')

          if (isSpeechError && (isExtendOrEdit || loadedVideos.length > 0)) {
            console.info(`[Take ${takeIndex + 1}] Polling returned speech edit restriction. Executing keyframe continuation via image_to_video...`)

            if (!loadedImages.some(isAutoFrameImage) && loadedVideos.length > 0) {
              try {
                const frameBase64 =
                  videoTask === 'edit'
                    ? (await extractFirstFrameFromBase64Video(loadedVideos[0].data)) ||
                    (await extractLastFrameFromBase64Video(loadedVideos[0].data))
                    : await extractLastFrameFromBase64Video(loadedVideos[0].data)
                if (frameBase64) {
                  loadedImages.unshift({
                    data: frameBase64,
                    mimeType: 'image/png',
                    name: 'fallback_frame.png',
                  })
                }
              } catch (frameErr) {
                console.warn(`[Take ${takeIndex + 1}] Polling fallback frame extraction notice:`, frameErr)
              }
            }

            if (loadedImages.length > 0) {
              try {
                const orderedFallbackImages = [
                  ...loadedImages.filter(isAutoFrameImage),
                  ...loadedImages.filter((img) => !isAutoFrameImage(img)),
                ]
                const continuationPrompt = buildContinuationPrompt(
                  promptWithSystem,
                  videoTask === 'edit' ? 'edit' : 'extend',
                  fallbackDirectives
                )
                console.info(`[Take ${takeIndex + 1}] Model cannot edit speech track. Falling back to seamless image_to_video continuation from keyframe with prompt: "${continuationPrompt}"`)
                // Keep the user's reference images and their <IMAGE_REF_n> bindings here too —
                // this path used to send only the keyframe and drop every reference.
                const pollingFallbackText =
                  refs.references.length > 0 || orderedFallbackImages.length > 1
                    ? bindOmniReferencePrompt(
                      continuationPrompt,
                      refs.references,
                      'image',
                      '',
                      0, // no video part is sent on this fallback — only images + text
                      orderedFallbackImages.length,
                      'image_to_video',
                      orderedFallbackImages.map((img) => img.name)
                    )
                    : continuationPrompt
                const imgFallbackPayload: any = {
                  model: candidateModels[0],
                  input: [
                    ...orderedFallbackImages.map((img) => ({
                      type: 'image',
                      data: img.data,
                      mime_type: img.mimeType || 'image/png',
                    })),
                    ...uniqueRefs.map((reference) => ({
                      type: 'image',
                      data: reference.data,
                      mime_type: reference.mimeType,
                    })),
                    {
                      type: 'text',
                      text: pollingFallbackText,
                    },
                  ],
                  response_format: responseFormatWithAspect,
                  generation_config: {
                    video_config: {
                      task: 'image_to_video',
                    },
                  },
                }
                let fallbackInteraction = await videoClient.interactions.create(imgFallbackPayload)
                let imgPoll = 0
                while (
                  fallbackInteraction &&
                  (fallbackInteraction.status === 'in_progress' || fallbackInteraction.status === 'pending') &&
                  imgPoll < maxPollAttempts
                ) {
                  await new Promise((resolve) => setTimeout(resolve, 2000))
                  imgPoll++
                  fallbackInteraction = await videoClient.interactions.get(fallbackInteraction.id)
                }
                if (fallbackInteraction && fallbackInteraction.status !== 'failed' && !(fallbackInteraction as any).error) {
                  ; (fallbackInteraction as any).__usedImageFallback = true
                  interaction = fallbackInteraction
                }
              } catch (imgErr) {
                console.warn(`[Take ${takeIndex + 1}] Last frame fallback error:`, imgErr)
              }
            }
          }
        }

        return interaction
      }

      const interactions: any[] = []
      if (outputCount <= 1) {
        interactions.push(await runSingleInteraction(0))
      } else {
        const settled = await Promise.allSettled(
          Array.from({ length: outputCount }, (_, i) => runSingleInteraction(i))
        )
        for (const s of settled) {
          if (s.status === 'fulfilled' && s.value) {
            interactions.push(s.value)
          }
        }
        if (interactions.length === 0) {
          const firstErr = settled.find((s) => s.status === 'rejected') as PromiseRejectedResult | undefined
          throw firstErr?.reason || new Error('All video generation attempts failed.')
        }
      }

      const validVideos: Array<{
        url: string
        interactionId?: string
        model?: string
        provider?: 'bunny' | 'local'
        bunnyPath?: string
      }> = []
      let generatedText = ''

      for (const inter of interactions) {
        if (!inter) continue
        const restoreAudioSource =
          strippedSourceAudioForEdit && originalSourceVideoBase64 && !(inter as any).__usedImageFallback
            ? originalSourceVideoBase64
            : undefined
        const videoMedia = await extractOmniVideoMedia(inter, projectId, restoreAudioSource)
        if (videoMedia?.url) {
          validVideos.push({
            url: videoMedia.url,
            interactionId: inter.id,
            model: inter.model || candidateModels[0] || 'gemini-omni-1.1-flash-preview',
            provider: videoMedia.provider,
            bunnyPath: videoMedia.bunnyPath,
          })
        }
        const text = extractOmniText(inter)
        if (text && !generatedText.includes(text)) {
          generatedText = (generatedText ? generatedText + '\n\n' : '') + text
        }
      }

      // Check if all interactions terminated in failure
      const firstInter = interactions[0]
      if (validVideos.length === 0 && (firstInter?.status === 'failed' || firstInter?.error)) {
        const parsed = parseGenAiError(firstInter.error || firstInter)
        const errorMsg =
          parsed.message ||
          `Video processing concluded with status: ${firstInter.status}`

        return NextResponse.json(
          {
            error: `Gemini Omni Video Error: ${errorMsg}`,
            text: generatedText || undefined,
            details: parsed.details || JSON.stringify(firstInter.error || firstInter, null, 2),
            actionHint: parsed.actionHint,
            actionUrl: parsed.actionUrl,
            statusCode: parsed.status,
            model: 'gemini-omni-1.1-flash',
            resolution: videoResolution,
            isError: true,
            ...referenceReport(refs),
          },
          { status: 500 }
        )
      }

      // Successful video synthesis (single or multi-output up to 4)
      if (validVideos.length > 0) {
        const outputHeader =
          validVideos.length > 1
            ? ` (${validVideos.length} Video Outputs Rendered)`
            : ' Rendered'
        // Report the model that actually produced the video (an alias may have been used).
        const reportedModel = validVideos[0].model || candidateModels[0] || 'gemini-omni-1.1-flash-preview'

        return NextResponse.json({
          text:
            generatedText ||
            `🎬 **Gemini Omni Flash Video${outputHeader}**\n\n• **Prompt:** "${prompt}"\n• **Outputs:** ${validVideos.length} take${validVideos.length > 1 ? 's' : ''}\n• **Duration:** ${effectiveDuration || '10s'}\n• **Resolution:** ${videoResolution}\n• **Aspect Ratio:** ${aspectRatio}${aspectRatio !== omniAspectRatio ? ` (${omniAspectRatio} container)` : ''}\n• **Model:** ${reportedModel}\n• **Storage:** ${validVideos[0].provider === 'bunny' ? 'Bunny CDN' : 'Local fallback'}\n\n*Cinematic motion sequence synthesized directly via Google Gemini Omni Interactions API.*`,
          mediaUrl: validVideos[0].url,
          mediaUrls: validVideos.map((v) => v.url),
          mediaItems: validVideos.map((v, idx) => ({
            id: `video-${Date.now()}-${idx}`,
            url: v.url,
            kind: 'Video',
            interactionId: v.interactionId,
            storageProvider: v.provider,
            bunnyPath: v.bunnyPath,
            index: idx + 1,
            takeIndex: idx,
            // A stored interaction can be chained with previous_interaction_id; with
            // store:false the id exists but the session cannot be resumed.
            chainable: Boolean(v.interactionId) && body.store !== false,
          })),
          outputCount: validVideos.length,
          mediaKind: 'Video',
          mode: 'video',
          task: safeEffectiveTask || videoTask,
          storageProvider: validVideos[0].provider,
          bunnyPath: validVideos[0].bunnyPath,
          aspectRatio: aspectRatio,
          nativeAspectRatio: omniAspectRatio,
          resolution: videoResolution,
          duration: effectiveDuration || '10s',
          delivery: videoDelivery,
          sourceVideoSeconds: sourceVideoSeconds ?? undefined,
          maxSourceVideoSeconds: isExtendOrEdit ? maxSourceSecondsForModel : undefined,
          interactionId: validVideos[0].interactionId,
          model: validVideos[0].model || candidateModels[0] || 'gemini-omni-1.1-flash-preview',
          takeIndex,
          systemPrompt: systemPrompt || undefined,
          ...referenceReport(refs),
        })
      }

      // If text answer was returned without video buffer
      if (generatedText) {
        return NextResponse.json({
          text: generatedText,
          mediaUrl: undefined,
          mediaKind: 'Video',
          aspectRatio: aspectRatio,
          nativeAspectRatio: omniAspectRatio,
          resolution: videoResolution,
          interactionId: firstInter?.id,
          model: firstInter?.model || candidateModels[0] || 'gemini-omni-1.1-flash-preview',
          systemPrompt: systemPrompt || undefined,
          ...referenceReport(refs),
        })
      }

      throw new Error('Gemini Omni completed without returning video data or output stream.')
    } catch (videoErr: any) {
      console.error('Gemini Omni Flash video call failed:', videoErr)
      const parsed = parseGenAiError(videoErr)

      return NextResponse.json(
        {
          error: `Gemini Omni Video Error: ${parsed.message}`,
          details: parsed.details,
          actionHint: parsed.actionHint,
          actionUrl: parsed.actionUrl,
          statusCode: parsed.status,
          model: 'gemini-omni-1.1-flash-preview',
          resolution: videoResolution,
          isError: true,
          ...referenceReport(refs),
        },
        { status: 500 }
      )
    }
  } catch (err: any) {
    console.error('API Error in /api/chat:', err)
    const parsed = parseGenAiError(err)
    return NextResponse.json(
      {
        error: `Studio processing error: ${parsed.message}`,
        details: parsed.details,
        actionHint: parsed.actionHint,
        actionUrl: parsed.actionUrl,
        statusCode: parsed.status,
        isError: true,
      },
      { status: 500 }
    )
  }
}

function hashString(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i)
    hash |= 0
  }
  return hash
}

const PUBLIC_DIR = path.join(process.cwd(), 'public')
const SERVABLE_MEDIA_DIRS = ['uploads', 'generated', 'ref'].map((dir) => path.join(PUBLIC_DIR, dir) + path.sep)

/**
 * Base64 bytes for the primary attachment: a file under public/ref, public/generated,
 * public/uploads, or an inline data URL. Paths that escape those folders
 * (e.g. "/ref/../../client_secrets.json") are rejected.
 */
function loadAttachmentBase64(attachment: any): string {
  const urlCandidate =
    typeof attachment?.uploadUrl === 'string' && attachment.uploadUrl
      ? attachment.uploadUrl
      : typeof attachment?.dataUrl === 'string'
        ? attachment.dataUrl
        : ''

  if (!urlCandidate) return ''

  // Normalize path if given as full URL e.g. http://localhost:3000/ref/...
  let normalizedUrl = urlCandidate
  const refIdx = normalizedUrl.indexOf('/ref/')
  const uploadsIdx = normalizedUrl.indexOf('/uploads/')
  const generatedIdx = normalizedUrl.indexOf('/generated/')
  if (refIdx !== -1) {
    normalizedUrl = normalizedUrl.slice(refIdx)
  } else if (uploadsIdx !== -1) {
    normalizedUrl = normalizedUrl.slice(uploadsIdx)
  } else if (generatedIdx !== -1) {
    normalizedUrl = normalizedUrl.slice(generatedIdx)
  }

  if (normalizedUrl.startsWith('/ref/') || normalizedUrl.startsWith('/uploads/') || normalizedUrl.startsWith('/generated/')) {
    const cleanRelPath = normalizedUrl.split(/[?#]/)[0].slice(1)
    const filePath = path.resolve(PUBLIC_DIR, cleanRelPath)
    if (!SERVABLE_MEDIA_DIRS.some((dir) => filePath.startsWith(dir))) return ''
    if (existsSync(filePath)) {
      try {
        return readFileSync(filePath).toString('base64')
      } catch (readErr) {
        console.warn('Attachment read notice:', readErr)
        return ''
      }
    }
  }

  const rawData = typeof attachment?.dataUrl === 'string' ? attachment.dataUrl : ''
  if (rawData.includes('base64,')) {
    return rawData.split('base64,')[1]
  }

  if (
    rawData &&
    !rawData.startsWith('/') &&
    !rawData.startsWith('http://') &&
    !rawData.startsWith('https://') &&
    !rawData.startsWith('blob:')
  ) {
    return rawData
  }

  return ''
}

const inflightAttachmentFetches = new Map<string, Promise<string>>()
const remoteAttachmentCache = new Map<string, { data: string; expiresAt: number }>()
const REMOTE_ATTACHMENT_CACHE_TTL_MS = 60_000
const REMOTE_ATTACHMENT_CACHE_MAX = 12

/**
 * Asynchronously loads base64 data for an attachment:
 * 1. Checks local disk / inline data URL via loadAttachmentBase64
 * 2. If it is a Bunny CDN or remote HTTP/HTTPS URL, fetches the binary stream into base64
 *    with in-flight deduplication across parallel video takes and Bunny Storage API fallback.
 */
async function loadAttachmentBase64Async(attachment: any): Promise<string> {
  const syncLoaded = loadAttachmentBase64(attachment)
  if (syncLoaded) return syncLoaded

  const urlCandidate =
    typeof attachment?.uploadUrl === 'string' && attachment.uploadUrl
      ? attachment.uploadUrl
      : typeof attachment?.dataUrl === 'string'
        ? attachment.dataUrl
        : ''

  if (!urlCandidate) return ''

  // If candidate is a full URL pointing to public/ref, public/uploads, or public/generated
  try {
    if (urlCandidate.includes('/ref/') || urlCandidate.includes('/uploads/') || urlCandidate.includes('/generated/')) {
      const match = urlCandidate.match(/\/(ref|uploads|generated)\/[^\s?#]+/)
      if (match) {
        const filePath = path.resolve(PUBLIC_DIR, match[0].slice(1))
        if (SERVABLE_MEDIA_DIRS.some((dir) => filePath.startsWith(dir)) && existsSync(filePath)) {
          return readFileSync(filePath).toString('base64')
        }
      }
    }
  } catch (fsErr) {
    console.warn('Local file fallback check notice:', fsErr)
  }

  // If candidate is a remote HTTP/HTTPS URL (Bunny CDN, Cloud Storage, or external CDN)
  if (urlCandidate.startsWith('http://') || urlCandidate.startsWith('https://')) {
    if (process.env.NODE_ENV !== 'test') {
      const cached = remoteAttachmentCache.get(urlCandidate)
      if (cached && cached.expiresAt > Date.now()) {
        return cached.data
      }
    }

    const existingInflight = inflightAttachmentFetches.get(urlCandidate)
    if (existingInflight) {
      return await existingInflight
    }

    const fetchPromise = (async (): Promise<string> => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const resp = await fetch(urlCandidate, { signal: AbortSignal.timeout(25000) })
          if (resp.ok) {
            const buf = Buffer.from(await resp.arrayBuffer())
            if (buf.length > 0) {
              const b64 = buf.toString('base64')
              if (process.env.NODE_ENV !== 'test') {
                if (remoteAttachmentCache.size >= REMOTE_ATTACHMENT_CACHE_MAX) {
                  const oldest = remoteAttachmentCache.keys().next().value
                  if (oldest) remoteAttachmentCache.delete(oldest)
                }
                remoteAttachmentCache.set(urlCandidate, {
                  data: b64,
                  expiresAt: Date.now() + REMOTE_ATTACHMENT_CACHE_TTL_MS,
                })
              }
              return b64
            }
          } else {
            console.warn(`Fetch attachment failed with status ${resp.status} for ${urlCandidate} (attempt ${attempt + 1})`)
          }
        } catch (fetchErr: any) {
          console.warn('Attachment remote fetch notice:', urlCandidate, fetchErr?.message || fetchErr)
        }
      }

      // Fallback: if this is a Bunny CDN pull-zone URL and CDN edge propagation failed,
      // download directly from Bunny Storage API using our storage credentials.
      try {
        const bunnyConfig = getBunnyStorageConfig()
        const bunnyPath = bunnyPathFromPublicUrl(urlCandidate, bunnyConfig)
        if (bunnyPath) {
          const downloaded = await downloadFromBunny(bunnyPath, { config: bunnyConfig })
          if (downloaded.bytes.byteLength > 0) {
            const b64 = Buffer.from(downloaded.bytes).toString('base64')
            if (process.env.NODE_ENV !== 'test') {
              remoteAttachmentCache.set(urlCandidate, {
                data: b64,
                expiresAt: Date.now() + REMOTE_ATTACHMENT_CACHE_TTL_MS,
              })
            }
            return b64
          }
        }
      } catch {
        // Not a Bunny URL or Bunny storage credentials unavailable
      }

      return ''
    })()

    inflightAttachmentFetches.set(urlCandidate, fetchPromise)
    try {
      return await fetchPromise
    } finally {
      inflightAttachmentFetches.delete(urlCandidate)
    }
  }

  return ''
}

/** Canonical, de-duplicated @TAGs requested by the client (never trusted beyond format). */
function parseReferenceTags(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const tags = value
    .filter((tag): tag is string => typeof tag === 'string')
    .map(normalizeTag)
    .filter((tag): tag is string => tag !== null)
  return [...new Set(tags)].slice(0, 50)
}

function base64ByteLength(data: string): number {
  return Math.floor((data.length * 3) / 4)
}

function referenceReport(refs: ReferenceResolution) {
  return {
    appliedReferenceTags: refs.applied,
    missingReferenceTags: refs.missing,
    skippedReferenceTags: refs.skipped,
  }
}

function referenceLookupError(err: unknown, model: string) {
  const message = err instanceof Error ? err.message : String(err)
  console.error('Reference image lookup failed:', err)
  return NextResponse.json(
    {
      error: `Reference Lookup Error: could not load @TAG images from Convex (${message}). Nothing was generated.`,
      details: err instanceof Error ? err.stack : message,
      model,
      isError: true,
    },
    { status: 502 }
  )
}


async function persistGeneratedImage(bytes: Buffer, projectId?: string): Promise<{
  url: string
  provider: 'bunny' | 'local'
  bunnyPath?: string
  warning?: string
}> {
  try {
    const uploaded = await uploadGeneratedImage(new Uint8Array(bytes), 'image/png', { projectId })
    return { url: uploaded.url, provider: 'bunny', bunnyPath: uploaded.path }
  } catch (error) {
    // Do not discard paid model output if Bunny is temporarily unavailable. Keep a local
    // copy; the Save as @TAG API can upload that historical local image to Bunny later.
    console.error('Bunny generated-image upload failed; saved locally instead:', error)
    const genDir = path.join(process.cwd(), 'public', 'generated')
    if (!existsSync(genDir)) mkdirSync(genDir, { recursive: true })
    const filename = `image-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.png`
    writeFileSync(path.join(genDir, filename), bytes)
    return {
      url: `/generated/${filename}`,
      provider: 'local',
      warning: error instanceof Error ? `Bunny unavailable: ${error.message}` : 'Bunny unavailable; image saved locally.',
    }
  }
}


function isApiKeyServiceBlocked(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.message}\n${JSON.stringify((error as any).error ?? (error as any).details ?? '')}`
      : String(error)
  return (
    message.includes('API_KEY_SERVICE_BLOCKED') ||
    message.includes('GenerativeService.GenerateContent are blocked') ||
    message.includes('SERVICE_DISABLED') ||
    message.includes('generativelanguage.googleapis.com') ||
    message.includes('Gemini API has not been used in project')
  )
}
