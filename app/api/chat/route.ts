import { NextResponse } from 'next/server'
import {
  extractLastFrameFromBase64Video,
  extractFirstFrameFromBase64Video,
  probeVideoDurationFromBase64Video,
  hasMp4AudioTrack,
  stripAudioFromBase64Video,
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
import {
  getVideoAiClient,
  getImageAiClient,
  isImageApiKeyServiceBlocked,
  setImageApiKeyServiceBlocked,
  persistGeneratedVideo,
  persistGeneratedImage,
  extractOmniVideoMedia,
  extractOmniText,
  buildContinuationPrompt,
  isPositionalDirectTag,
  hashString,
  loadAttachmentBase64Async,
  parseReferenceTags,
  base64ByteLength,
  referenceReport,
  referenceLookupError,
  isApiKeyServiceBlocked,
} from '@/lib/chat-route-helpers'

export const maxDuration = 300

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
        : body.mode === 'chat'
          ? 'chat'
          : 'image'
    const modelParam = typeof body.model === 'string' ? body.model : ''
    // Interpolation requests must always be routed to the Omni video pipeline, even if the
    // client sends no video attachment (the two frames are images).
    const isInterpolationRequest = body.task === 'interpolate'

    // Strict mode determination:
    // If explicitly in chat mode with gemini-4-neon, keep chat mode even when a video is attached
    // so Gemini 4 Neon can inspect video frames and answer questions about the video.
    const isNeonChatRequest = rawMode === 'chat' && modelParam === 'gemini-4-neon'
    const mode: 'image' | 'video' | 'chat' =
      isNeonChatRequest
        ? 'chat'
        : rawMode === 'video' || modelParam.includes('omni') || hasVideoAttachment || isInterpolationRequest
          ? 'video'
          : rawMode === 'chat' || modelParam.includes('3.8-flash') || modelParam.includes('neon')
            ? 'chat'
            : 'image'

    const aspectRatio = typeof body.aspectRatio === 'string' ? body.aspectRatio : mode === 'video' ? '9:16' : '1:1'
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
    const isChainedVideoTask = videoTask === 'extend' || videoTask === 'edit'
    const previousInteractionId =
      mode === 'chat'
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
    // 0. CHAT / MULTIMODAL REASONING PIPELINE
    // Gemini 4 Neon (`gemini-4-neon`) & Gemini 3.8 Flash (`gemini-3.8-flash`)
    // Strictly uses the Vertex AI service account JSON file (`client_secrets.json`)
    // Supports 1M maxOutputTokens, HIGH thinkingConfig, safetySettings OFF, video/image/file Q&A, and @TAG references
    // ==========================================
    if (mode === 'chat') {
      const requestedChatModel =
        modelParam === 'gemini-3.8-flash' ? 'gemini-3.8-flash' : 'gemini-4-neon'

      // Load all attached direct media (images, videos, gs:// URIs, json, documents)
      const loadedDirectParts: { data?: string; fileUri?: string; mimeType: string; name?: string }[] = []
      let totalDirectBytes = 0
      for (const a of rawAttachments) {
        const rawUrl = typeof a?.uploadUrl === 'string' && a.uploadUrl ? a.uploadUrl : typeof a?.dataUrl === 'string' ? a.dataUrl : ''
        const resolvedMime = inferMediaMimeType(rawUrl || a?.name, a?.mimeType, 'image/png')
        if (rawUrl.startsWith('gs://')) {
          loadedDirectParts.push({
            fileUri: rawUrl,
            mimeType: resolvedMime,
            name: a?.name,
          })
          continue
        }
        const data = await loadAttachmentBase64Async(a)
        if (data) {
          loadedDirectParts.push({
            data,
            mimeType: resolvedMime,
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
        return referenceLookupError(refErr, requestedChatModel)
      }

      try {
        const contents: any[] = []
        const chatMessageParts: any[] = []

        // 1. Add direct attachments (video/image/document via fileData or inlineData)
        for (let i = 0; i < loadedDirectParts.length; i++) {
          const part = loadedDirectParts[i]
          const label = `Attached file ${i + 1}${part.name ? ` (${part.name})` : ''}:`
          contents.push(label)
          if (part.fileUri) {
            const filePart = {
              fileData: {
                mimeType: part.mimeType,
                fileUri: part.fileUri,
              },
            }
            contents.push(filePart)
            chatMessageParts.push(filePart)
          } else if (part.data) {
            const inlinePart = {
              inlineData: {
                mimeType: part.mimeType,
                data: part.data,
              },
            }
            contents.push(inlinePart)
            chatMessageParts.push(inlinePart)
          }
        }

        // 2. Add auto-resolved @TAG reference images from Convex
        refs.references.forEach((reference, index) => {
          const refLabel = `Reference image ${index + 1} for @${reference.tag}${reference.label ? ` (${reference.label})` : ''}:`
          const refPart = {
            inlineData: {
              mimeType: reference.mimeType,
              data: reference.data,
            },
          }
          contents.push(refLabel)
          contents.push(refPart)
          chatMessageParts.push({ text: refLabel })
          chatMessageParts.push(refPart)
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
        chatMessageParts.push({ text: promptWithRefs })

        const candidateModels =
          requestedChatModel === 'gemini-3.8-flash'
            ? ['gemini-3.8-flash', 'gemini-4-neon']
            : ['gemini-4-neon', 'gemini-3.8-flash']

        // Authenticate strictly using the service account JSON file (`client_secrets.json`) via Vertex AI
        const chatAi = getVideoAiClient()

        const buildGenerationConfig = (modelToUse: string) => ({
          maxOutputTokens: modelToUse === 'gemini-4-neon' ? 1048576 : 65536,
          thinkingConfig: {
            thinkingLevel: (thinkingLevel === 'minimal' ? 'MINIMAL' : 'HIGH') as any,
          },
          safetySettings: [
            {
              category: 'HARM_CATEGORY_HATE_SPEECH' as any,
              threshold: 'OFF' as any,
            },
            {
              category: 'HARM_CATEGORY_DANGEROUS_CONTENT' as any,
              threshold: 'OFF' as any,
            },
            {
              category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT' as any,
              threshold: 'OFF' as any,
            },
            {
              category: 'HARM_CATEGORY_HARASSMENT' as any,
              threshold: 'OFF' as any,
            },
          ],
        })

        const executeChatCall = async (modelToUse: string): Promise<{ text: string }> => {
          const generationConfig = buildGenerationConfig(modelToUse)
          if (typeof (chatAi as any).chats?.create === 'function') {
            const chat = (chatAi as any).chats.create({
              model: modelToUse,
              config: generationConfig,
            })
            const responseStream = await chat.sendMessageStream({
              message: chatMessageParts,
            })
            let streamedText = ''
            for await (const chunk of responseStream) {
              if (chunk?.text) {
                streamedText += chunk.text
              } else if (chunk?.candidates?.[0]?.content?.parts) {
                streamedText += chunk.candidates[0].content.parts
                  .map((p: any) => p.text || '')
                  .join('')
              }
            }
            return { text: streamedText }
          }

          // Fallback for unit test mocks that only stub `models.generateContent`
          const res = await chatAi.models.generateContent({
            model: modelToUse,
            contents,
            config: generationConfig,
          } as any)
          let replyText = (res as any)?.text || ''
          if (!replyText && res?.candidates?.[0]?.content?.parts) {
            replyText = res.candidates[0].content.parts
              .map((p: any) => p.text || '')
              .filter(Boolean)
              .join('\n')
          }
          return { text: replyText }
        }

        let replyText = ''
        let usedModel = requestedChatModel
        let lastError: any = null

        for (const candidate of candidateModels) {
          try {
            const res = await executeChatCall(candidate)
            replyText = res.text
            usedModel = candidate
            break
          } catch (callErr: any) {
            lastError = callErr
            const errMsg = callErr instanceof Error ? callErr.message : String(callErr)
            if (
              errMsg.includes('404') ||
              errMsg.includes('not found') ||
              errMsg.includes('NOT_FOUND') ||
              errMsg.includes('403') ||
              errMsg.includes('PERMISSION_DENIED')
            ) {
              console.warn(`Chat model ${candidate} unavailable (${errMsg.slice(0, 120)}), trying fallback...`)
              continue
            }
            throw callErr
          }
        }

        if (!replyText && lastError) {
          throw lastError
        }

        return NextResponse.json({
          text: replyText || `No text content returned from ${usedModel}.`,
          model: usedModel,
          mode: 'chat',
          systemPrompt: systemPrompt || undefined,
          ...referenceReport(refs),
        })
      } catch (chatErr: any) {
        console.warn('Gemini Chat Error:', chatErr)
        const parsed = parseGenAiError(chatErr)
        return NextResponse.json(
          {
            error: `Gemini Chat Error (${requestedChatModel}): ${parsed.message}`,
            details: parsed.details || JSON.stringify(chatErr, null, 2),
            actionHint: parsed.actionHint,
            actionUrl: parsed.actionUrl,
            statusCode: parsed.status,
            model: requestedChatModel,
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
          const useExpress = isImageApiKeyServiceBlocked() && process.env.NODE_ENV !== 'test'
          const imgAi = getImageAiClient(useExpress)
          const req: any = {
            model: imageModel,
            contents,
            config: generationConfig,
          }
          try {
            return await imgAi.models.generateContent(req)
          } catch (callError: any) {
            if (isApiKeyServiceBlocked(callError) && !useExpress) {
              setImageApiKeyServiceBlocked(true)
              console.warn('Generative Language API is disabled/blocked for API key; retrying image generation in Vertex Express Mode.')
              return await getImageAiClient(true).models.generateContent(req)
            }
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
    // (up to 3s long) and up to 6 reference images, while videos from 3 to 10 seconds support up to 3 reference videos.
    const isLongOmni12Video =
      videoTask !== 'extend' && videoTask !== 'edit' && parsedOutputDurationSeconds >= 11
    const maxVideosAllowed = isLongOmni12Video ? 1 : MAX_VIDEOS_PER_REQUEST
    if (allVideoAttachments.length > maxVideosAllowed) {
      console.warn(
        `Gemini Omni supports up to ${maxVideosAllowed} video(s) per request for ${parsedOutputDurationSeconds}s output; dropping ${allVideoAttachments.length - maxVideosAllowed} extra video attachment(s).`
      )
    }
    const videoAttachments = allVideoAttachments.slice(0, maxVideosAllowed)
    const maxDirectImagesAllowed = isLongOmni12Video ? 6 : MAX_IMAGES_PER_REQUEST.video
    const directImageAttachments = rawAttachments
      .filter((a) => !isVideoAttachment(a))
      .slice(0, maxDirectImagesAllowed)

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
      const maxImageCapForVideo = isLongOmni12Video ? 6 : MAX_IMAGES_PER_REQUEST.video
      const remainingImageSlots = Math.max(
        0,
        maxImageCapForVideo - imagesActuallySent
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
      // Gemini Omni 1.2 Flash (`gemini-omni-1.2-flash`) is required for output durations > 10s (11s–15s, including 12s & 15s)
      // and non-720p resolutions; Omni 1.1 models strictly cap output duration at 10s and resolution at 720p.
      const normalizedModelParam =
        modelParam === 'gemini-omni-1.2-flash-preview' ? 'gemini-omni-1.2-flash' : modelParam
      const requiresOmni12ForDuration = parsedOutputDurationSeconds > 10 && videoTask !== 'edit'
      const primaryOmniModel = requiresOmni12ForDuration
        ? 'gemini-omni-1.2-flash'
        : normalizedModelParam && normalizedModelParam.includes('omni')
          ? normalizedModelParam
          : normalizedModelParam
            ? 'gemini-omni-1.1-flash-preview'
            : 'gemini-omni-1.2-flash'
      const disallowOmni11Fallback =
        requiresOmni12ForDuration ||
        (primaryOmniModel === 'gemini-omni-1.2-flash' &&
          (videoResolution !== '720p' || videoDelivery === 'uri'))
      const candidateModels = (
        disallowOmni11Fallback
          ? ['gemini-omni-1.2-flash']
          : [
              primaryOmniModel,
              'gemini-omni-1.2-flash',
              'gemini-omni-1.1-flash-preview',
              'gemini-omni-1.1-flash',
              'gemini-omni-flash-preview',
            ]
      ).filter((v, idx, arr) => arr.indexOf(v) === idx)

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

        // For 11s–15s (including 12s & 15s) videos, dispatch with `background: true` and poll
        // `interactions.get(id)` so large (>4MB) / longer-rendering MP4s never hit synchronous
        // inline size limits or HTTP POST connection timeouts on Vertex AI.
        const effectiveBackground =
          body.background !== undefined
            ? body.background
            : requiresOmni12ForDuration
              ? true
              : undefined

        const payload: any = {
          model: candidateModel,
          input: effectiveInput,
          response_format: takeResponseFormat,
          ...(usePreviousInteraction ? { previous_interaction_id: previousInteractionId } : {}),
          ...(body.store !== undefined ? { store: body.store } : {}),
          ...(effectiveBackground !== undefined ? { background: effectiveBackground } : {}),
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

        const maxAttemptsPerModel = candidateModels.length === 1 ? 3 : 2
        for (const candidateModel of candidateModels) {
          for (let attempt = 0; attempt < maxAttemptsPerModel; attempt++) {
            try {
              const createPayload = buildCreatePayload(candidateModel, takeIndex)
              interaction = await videoClient.interactions.create(createPayload)
              if (interaction && (interaction.status === 'failed' || interaction.error)) {
                const inlineErrStr = JSON.stringify(interaction.error || interaction).toLowerCase()
                const isLegacyModelLimitErr =
                  inlineErrStr.includes('exceeds maximum duration') ||
                  inlineErrStr.includes('only 720p resolution is supported')
                if (isLegacyModelLimitErr && candidateModel !== 'gemini-omni-1.2-flash') {
                  lastErr = new Error(interaction.error?.message || 'Legacy model limit reached; upgrading to gemini-omni-1.2-flash')
                  interaction = null
                  break
                }
              }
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
        const maxPollAttempts = 90 // up to ~180 seconds polling for 12s–15s videos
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
