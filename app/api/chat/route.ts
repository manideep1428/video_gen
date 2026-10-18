import { GoogleGenAI } from '@google/genai'
import { writeFileSync, existsSync, mkdirSync, readFileSync } from 'fs'
import path from 'path'
import { NextResponse } from 'next/server'
import { uploadGeneratedImage, uploadGeneratedVideo } from '@/lib/bunny-storage'
import { extractLastFrameFromBase64Video, extractFirstFrameFromBase64Video } from '@/lib/video-frames'
import { resolveReferences, type ReferenceResolution } from '@/lib/reference-resolver'
import {
  MAX_INLINE_REQUEST_BYTES,
  bindOmniReferencePrompt,
  imageReferenceLabel,
  imageReferencePreamble,
  isVideoMedia,
  normalizeTag,
  referenceLimit,
  resolveOmniTask,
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

  process.env.GOOGLE_APPLICATION_CREDENTIALS = resolvedSecretsPath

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
  })
}

// Image client (Nano Banana 2 / Gemini 3.1 Flash Image) - strictly uses API key only (no Vertex AI, no project, no service account)
function getImageAiClient() {
  const key = defaultApiKey

  if (!key) {
    throw new Error(
      'Google API key is required for image generation. Please configure GOOGLE_CLOUD_API_KEY or GOOGLE_API_KEY in .env.local.'
    )
  }

  return new GoogleGenAI({ apiKey: key })
}

const CURATED_IMAGES = [
  'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1579783900882-c0d3dad7b119?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1534447677768-be436bb09401?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1200&q=80',
]

const CURATED_VIDEOS = [
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyBlazes.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
]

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
  projectId?: string
): Promise<{ url: string; provider: 'bunny' | 'local'; bunnyPath?: string } | undefined> {
  if (interaction?.output_video?.data) {
    return await persistGeneratedVideo(Buffer.from(interaction.output_video.data, 'base64'), projectId)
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
              return await persistGeneratedVideo(Buffer.from(part.data, 'base64'), projectId)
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

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
    const rawMode = body.mode === 'video' ? 'video' : body.mode === 'chat' ? 'chat' : 'image'
    const modelParam = typeof body.model === 'string' ? body.model : ''

    // Strict mode determination: video models -> video; chat / 3.8-flash -> chat; else image
    const mode: 'image' | 'video' | 'chat' =
      rawMode === 'video' || modelParam.includes('omni')
        ? 'video'
        : rawMode === 'chat' || modelParam.includes('3.8-flash')
          ? 'chat'
          : 'image'

    const aspectRatio = typeof body.aspectRatio === 'string' ? body.aspectRatio : mode === 'video' ? '16:9' : '1:1'
    const videoResolution = typeof body.resolution === 'string' ? body.resolution : '720p'
    const videoTask = typeof body.task === 'string' ? body.task : undefined
    const cameraPreset = typeof body.cameraPreset === 'string' ? body.cameraPreset : ''
    const audioMood = typeof body.audioMood === 'string' ? body.audioMood : ''
    const systemPrompt = typeof body.systemPrompt === 'string' ? body.systemPrompt.trim() : ''
    const rawPreviousInteractionId = typeof body.previousInteractionId === 'string' ? body.previousInteractionId : ''
    // Strict safety guard: previousInteractionId is only honored when videoTask is explicitly 'extend' or 'edit'.
    // If the client is performing a standard generation (text_to_video, image_to_video, reference_to_video, interpolate)
    // or resending a prompt as a new clean branch, previousInteractionId must never chain or extend previous videos.
    const isChainedVideoTask = videoTask === 'extend' || videoTask === 'edit'
    const previousInteractionId = isChainedVideoTask ? rawPreviousInteractionId : ''
    const rawAttachments: any[] = Array.isArray(body.attachments)
      ? body.attachments
      : body.attachment && typeof body.attachment === 'object'
        ? [body.attachment]
        : []
    const attachment = rawAttachments[0] ?? null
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
    // 0. CHAT / MULTIMODAL REASONING PIPELINE
    // Gemini 3.8 Flash (`gemini-3.8-flash`)
    // Supports 1M token context, multimodal reference auto-binding, and direct attachments
    // ==========================================
    if (mode === 'chat' || modelParam === 'gemini-3.8-flash') {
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
          if (imageApiKeyServiceBlocked) {
            return await getVideoAiClient().models.generateContent({ model: modelToUse, contents })
          }
          try {
            const chatAi = getImageAiClient()
            return await chatAi.models.generateContent({
              model: modelToUse,
              contents,
            })
          } catch (apiKeyError: any) {
            if (!isApiKeyServiceBlocked(apiKeyError)) throw apiKeyError
            imageApiKeyServiceBlocked = true
            console.warn('API key service blocked; falling back to Vertex AI service account for chat.')
            const vertexAi = getVideoAiClient()
            return await vertexAi.models.generateContent({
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
    // Strictly uses Image Models (Nano Banana 2 / Gemini 3.1 Flash Image)
    // NEVER calls Gemini Omni or returns Video!
    // ==========================================
    if (mode === 'image') {
      let imageModel = 'gemini-3.1-flash-image'
      if (modelParam.includes('pro')) {
        imageModel = 'gemini-3-pro-image'
      } else if (modelParam.includes('lite')) {
        imageModel = 'gemini-3.1-flash-lite-image'
      }

      if (rawAttachments.some((a) => a?.kind === 'Video' || isVideoMedia(a?.kind, a?.uploadUrl || a?.dataUrl))) {
        return NextResponse.json(
          { error: 'Image models (Nano Banana) only support image files. Switch to Gemini Omni for video.' },
          { status: 400 }
        )
      }

      // Load ALL attached direct images (up to 14 for image models)
      const loadedDirectImages: { data: string; mimeType: string; name?: string }[] = []
      let totalDirectBytes = 0
      for (const a of rawAttachments) {
        const data = await loadAttachmentBase64Async(a)
        if (data) {
          loadedDirectImages.push({
            data,
            mimeType: a?.mimeType || 'image/png',
            name: a?.name,
          })
          totalDirectBytes += base64ByteLength(data)
        }
      }

      let refs: ReferenceResolution
      try {
        const directSlots = loadedDirectImages.length
        refs = await resolveReferences(referenceTags, {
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
          imageReferenceNote = `Use all ${loadedDirectImages.length} attached input images as character, style, and subject visual references. `
        }
        const userPromptWithSpecs = `${imageReferenceNote}${imageReferencePreamble(refs.references, loadedDirectImages.length > 0)}${prompt} (Aspect ratio: ${aspectRatio}, Target resolution: ${imageSize})`
        const imagePrompt = buildPromptWithSystemRule(userPromptWithSpecs, systemPrompt)
        contents.push(imagePrompt)

        const executeSingleImageCall = async () => {
          if (imageApiKeyServiceBlocked) {
            return await getVideoAiClient().models.generateContent({ model: imageModel, contents })
          }
          try {
            const imgAi = getImageAiClient()
            return await imgAi.models.generateContent({
              model: imageModel,
              contents,
            })
          } catch (apiKeyError) {
            if (!isApiKeyServiceBlocked(apiKeyError)) throw apiKeyError
            imageApiKeyServiceBlocked = true
            console.warn('Image API key is blocked for Generative Language API; retrying through Vertex AI service account.')
            const vertexImageAi = getVideoAiClient()
            return await vertexImageAi.models.generateContent({
              model: imageModel,
              contents,
            })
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

          const modelDisplayName =
            imageModel === 'gemini-3-pro-image'
              ? 'Gemini 3 Pro Image (Nano Banana Pro)'
              : imageModel === 'gemini-3.1-flash-lite-image'
                ? 'Gemini 3.1 Flash Lite Image'
                : 'Gemini 3.1 Flash Image (Nano Banana 2)'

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

    // Separate video inputs (up to 3 for Gemini Omni) and direct image attachments
    const videoAttachments = rawAttachments
      .filter((a) => a?.kind === 'Video' || isVideoMedia(a?.kind, a?.uploadUrl || a?.dataUrl))
      .slice(0, 3)
    const directImageAttachments = rawAttachments.filter((a) => !videoAttachments.includes(a))

    const loadedVideos: { data: string; mimeType: string }[] = []
    let totalDirectBytes = 0

    for (const v of videoAttachments) {
      const data = await loadAttachmentBase64Async(v)
      if (data) {
        loadedVideos.push({ data, mimeType: v.mimeType || 'video/mp4' })
        totalDirectBytes += base64ByteLength(data)
      }
    }

    const loadedImages: { data: string; mimeType: string }[] = []
    for (const img of directImageAttachments) {
      const data = await loadAttachmentBase64Async(img)
      if (data) {
        loadedImages.push({ data, mimeType: img.mimeType || 'image/png' })
        totalDirectBytes += base64ByteLength(data)
      }
    }

    const primaryData = loadedVideos[0]?.data || loadedImages[0]?.data || ''
    const primaryKind: PrimaryMediaKind = loadedVideos.length > 0 ? 'video' : loadedImages.length > 0 ? 'image' : null

    const isExtendOrEdit = videoTask === 'extend' || videoTask === 'edit'
    // Reference images must strictly never be resolved or injected for video extension or edits
    const videoRefTags = isExtendOrEdit ? [] : referenceTags

    // If extending or editing and no image is attached, auto-extract the keyframe from the source video
    // (last frame for extend, first/key frame for edit) to guarantee an immediate, seamless fallback if Google rejects speech edits.
    if (isExtendOrEdit && loadedImages.length === 0 && loadedVideos.length > 0) {
      try {
        const frameBase64 =
          videoTask === 'edit'
            ? (await extractFirstFrameFromBase64Video(loadedVideos[0].data)) ||
              (await extractLastFrameFromBase64Video(loadedVideos[0].data))
            : await extractLastFrameFromBase64Video(loadedVideos[0].data)
        if (frameBase64) {
          loadedImages.push({
            data: frameBase64,
            mimeType: 'image/png',
          })
        }
      } catch (err) {
        console.warn('Frame extraction notice:', err)
      }
    }

    let refs: ReferenceResolution = { references: [], applied: [], missing: [], skipped: [] }
    if (videoRefTags.length > 0) {
      try {
        const directImageSlots = primaryKind === 'image' ? Math.max(0, loadedImages.length - 1) : loadedImages.length
        refs = await resolveReferences(videoRefTags, {
          limit: Math.max(0, referenceLimit('video', primaryKind) - directImageSlots),
          byteBudget: MAX_INLINE_REQUEST_BYTES - totalDirectBytes,
          clientReferences,
          projectId,
        })
      } catch (refErr) {
        return referenceLookupError(refErr, 'gemini-omni-1.1-flash')
      }
    }

    try {
      const inputParts: any[] = []

      // Vertex AI rule: Exactly one input video is required for extend/edit task.
      // Do not include auxiliary images or multiple videos.
      if (isExtendOrEdit) {
        if (previousInteractionId) {
          // Multi-turn extend/edit interaction:
          // The previous video session is already loaded in Vertex AI via previous_interaction_id.
          // DO NOT send loadedVideos[0] or auxiliary images in inputParts!
          // Sending a video binary alongside previous_interaction_id triggers Vertex AI speech edit restrictions:
          // "The model is currently unable to process speech edits."
        } else if (loadedVideos.length > 0) {
          // Standalone extend/edit: exactly one video input is provided
          inputParts.push({
            type: 'video',
            data: loadedVideos[0].data,
            mime_type: loadedVideos[0].mimeType || 'video/mp4',
            name: 'Video1',
          })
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
        // 1. Add video source / reference clips (up to 3)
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

        // 3. @TAG reference images from Convex / client project media (only when not extending/editing)
        for (const reference of refs.references) {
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
      const promptWithSystem = buildPromptWithSystemRule(prompt, systemPrompt)
      const videoPromptText = isExtendOrEdit
        ? promptWithSystem + (directives || '')
        : bindOmniReferencePrompt(
            promptWithSystem,
            refs.references,
            primaryKind,
            directives,
            loadedVideos.length,
            loadedImages.length,
            videoTask
          )

      inputParts.push({
        type: 'text',
        text: videoPromptText,
      })

      // Configure video response format with user-selected resolution (default: 720p).
      // Vertex AI Gemini Omni Video rule:
      // "Aspect ratio cannot be set in response format for extend task."
      // For extend (and edit) tasks, aspect_ratio is strictly disallowed in response_format
      // because dimensions and aspect ratio are determined by the source video being extended/edited.
      // It is only allowed for initial generation (text_to_video, image_to_video, reference_to_video).
      const baseResponseFormat: any = {
        type: 'video',
        resolution: videoResolution, // '720p' (default), '1080p', '360p', '4k'
        delivery: 'inline',
      }
      const responseFormatWithAspect: any = {
        ...baseResponseFormat,
        aspect_ratio: omniAspectRatio,
      }
      const responseFormat: any = isExtendOrEdit ? baseResponseFormat : responseFormatWithAspect

      const inputPayload = inputParts.length === 1 && inputParts[0].type === 'text'
        ? videoPromptText
        : inputParts

      // STRICT RULE: Video strictly uses the service account JSON file (client_secrets.json) with Vertex AI (vertexai: true).
      // On Vertex AI, the valid model identifier is strictly 'gemini-omni-1.1-flash-preview'.
      const candidateModels = ['gemini-omni-1.1-flash-preview']

      let lastCallError: any = null
      let currentInteraction: any = null

      // With @TAG references or multi-media: reference_to_video or omitted to steer the model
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
      if (totalImagesInInput > 1 && safeEffectiveTask === 'image_to_video' && !isExtendOrEdit) {
        safeEffectiveTask = 'reference_to_video'
      }

      // STRICT RULE: Video uses the service account JSON file only with Vertex AI, never the API key.
      const videoClient = getVideoAiClient()
      const activeClient = videoClient

      const buildCreatePayload = (candidateModel: string, takeIdx = 0) => {
        const usePreviousInteraction = Boolean(previousInteractionId && takeIdx === 0)
        let effectiveInput = inputPayload
        let effectiveTaskForTake = safeEffectiveTask

        if (isExtendOrEdit && !usePreviousInteraction) {
          // Independent branch for parallel takes 2..N: provide standalone video or image frame input
          if (loadedVideos.length > 0) {
            effectiveInput = [
              {
                type: 'video',
                data: loadedVideos[0].data,
                mime_type: loadedVideos[0].mimeType || 'video/mp4',
                name: 'Video1',
              },
              {
                type: 'text',
                text: promptWithSystem + (directives || ''),
              },
            ]
            effectiveTaskForTake = videoTask === 'edit' ? 'edit' : 'extend'
          } else if (loadedImages.length > 0) {
            effectiveInput = [
              {
                type: 'image',
                data: loadedImages[0].data,
                mime_type: loadedImages[0].mimeType || 'image/png',
              },
              {
                type: 'text',
                text: promptWithSystem + (directives || ''),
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
        }

        // Google Gemini Omni rule: video task is strictly disallowed when previous_interaction_id is set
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
                  const fallbackInputParts = [
                    {
                      type: 'video',
                      data: loadedVideos[0].data,
                      mime_type: loadedVideos[0].mimeType || 'video/mp4',
                      name: 'Video1',
                    },
                    {
                      type: 'text',
                      text: promptWithSystem + (directives || ''),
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
              // When extending/editing a video that contains speech/audio, Google Gemini Omni rejects speech edits ("The model is currently unable to process speech edits").
              // To solve this, we extract the keyframe of the video and use 'image_to_video' with a clean continuation prompt.
              // This creates a seamless visual continuation without triggering speech edit restrictions!
              if (isSpeechErr || isExtendOrEdit) {
                if (loadedImages.length === 0 && loadedVideos.length > 0) {
                  try {
                    const frameBase64 =
                      videoTask === 'edit'
                        ? (await extractFirstFrameFromBase64Video(loadedVideos[0].data)) ||
                          (await extractLastFrameFromBase64Video(loadedVideos[0].data))
                        : await extractLastFrameFromBase64Video(loadedVideos[0].data)
                    if (frameBase64) {
                      loadedImages.push({
                        data: frameBase64,
                        mimeType: 'image/png',
                      })
                    }
                  } catch (frameErr) {
                    console.warn(`[Take ${takeIndex + 1}] Keyframe extraction notice:`, frameErr)
                  }
                }

                if (loadedImages.length > 0) {
                  try {
                    const continuationPrompt = buildContinuationPrompt(
                      prompt,
                      videoTask === 'edit' ? 'edit' : 'extend',
                      directives
                    )
                    console.info(`[Take ${takeIndex + 1}] Speech edit detected. Falling back to seamless image_to_video continuation from keyframe with prompt: "${continuationPrompt}"`)
                    const imgFallbackPayload: any = {
                      model: candidateModel,
                      input: [
                        {
                          type: 'image',
                          data: loadedImages[0].data,
                          mime_type: loadedImages[0].mimeType || 'image/png',
                        },
                        {
                          type: 'text',
                          text: continuationPrompt,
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
                    if (interaction) break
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
            if (activeClient?.interactions?.get) {
              interaction = await activeClient.interactions.get(interaction.id)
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

            if (loadedImages.length === 0 && loadedVideos.length > 0) {
              try {
                const frameBase64 =
                  videoTask === 'edit'
                    ? (await extractFirstFrameFromBase64Video(loadedVideos[0].data)) ||
                      (await extractLastFrameFromBase64Video(loadedVideos[0].data))
                    : await extractLastFrameFromBase64Video(loadedVideos[0].data)
                if (frameBase64) {
                  loadedImages.push({
                    data: frameBase64,
                    mimeType: 'image/png',
                  })
                }
              } catch (frameErr) {
                console.warn(`[Take ${takeIndex + 1}] Polling fallback frame extraction notice:`, frameErr)
              }
            }

            if (loadedImages.length > 0) {
              try {
                const continuationPrompt = buildContinuationPrompt(
                  prompt,
                  videoTask === 'edit' ? 'edit' : 'extend',
                  directives
                )
                console.info(`[Take ${takeIndex + 1}] Model cannot edit speech track. Falling back to seamless image_to_video continuation from keyframe with prompt: "${continuationPrompt}"`)
                const imgFallbackPayload: any = {
                  model: candidateModels[0],
                  input: [
                    {
                      type: 'image',
                      data: loadedImages[0].data,
                      mime_type: loadedImages[0].mimeType || 'image/png',
                    },
                    {
                      type: 'text',
                      text: continuationPrompt,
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
                  fallbackInteraction = await activeClient.interactions.get(fallbackInteraction.id)
                }
                if (fallbackInteraction && fallbackInteraction.status !== 'failed' && !(fallbackInteraction as any).error) {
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
        const videoMedia = await extractOmniVideoMedia(inter, projectId)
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

        return NextResponse.json({
          text:
            generatedText ||
            `🎬 **Gemini Omni Flash Video${outputHeader}**\n\n• **Prompt:** "${prompt}"\n• **Outputs:** ${validVideos.length} take${validVideos.length > 1 ? 's' : ''}\n• **Resolution:** ${videoResolution}\n• **Aspect Ratio:** ${aspectRatio}${aspectRatio !== omniAspectRatio ? ` (${omniAspectRatio} container)` : ''}\n• **Model:** gemini-omni-1.1-flash\n• **Storage:** ${validVideos[0].provider === 'bunny' ? 'Bunny CDN' : 'Local fallback'}\n\n*Cinematic motion sequence synthesized directly via Google Gemini Omni Interactions API.*`,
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
          })),
          outputCount: validVideos.length,
          mediaKind: 'Video',
          storageProvider: validVideos[0].provider,
          bunnyPath: validVideos[0].bunnyPath,
          aspectRatio: aspectRatio,
          nativeAspectRatio: omniAspectRatio,
          resolution: videoResolution,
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
    const filePath = path.resolve(PUBLIC_DIR, normalizedUrl.slice(1))
    if (!SERVABLE_MEDIA_DIRS.some((dir) => filePath.startsWith(dir)) || !existsSync(filePath)) return ''
    try {
      return readFileSync(filePath).toString('base64')
    } catch (readErr) {
      console.warn('Attachment read notice:', readErr)
      return ''
    }
  }

  const rawData = typeof attachment?.dataUrl === 'string' ? attachment.dataUrl : ''
  if (rawData.includes('base64,')) {
    return rawData.split('base64,')[1]
  }

  if (
    rawData &&
    !rawData.startsWith('http://') &&
    !rawData.startsWith('https://') &&
    !rawData.startsWith('blob:')
  ) {
    return rawData
  }

  return ''
}

/**
 * Asynchronously loads base64 data for an attachment:
 * 1. Checks local disk / inline data URL via loadAttachmentBase64
 * 2. If it is a Bunny CDN or remote HTTP/HTTPS URL, fetches the binary stream into base64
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
    try {
      const resp = await fetch(urlCandidate, { signal: AbortSignal.timeout(20000) })
      if (resp.ok) {
        const buf = Buffer.from(await resp.arrayBuffer())
        if (buf.length > 0) {
          return buf.toString('base64')
        }
      } else {
        console.warn(`Fetch attachment failed with status ${resp.status} for ${urlCandidate}`)
      }
    } catch (fetchErr: any) {
      console.warn('Attachment remote fetch notice:', urlCandidate, fetchErr?.message || fetchErr)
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
  return message.includes('API_KEY_SERVICE_BLOCKED') || message.includes('GenerativeService.GenerateContent are blocked')
}
