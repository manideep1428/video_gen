/**
 * Diagnostic error parser for Google GenAI / Gemini / Vertex AI Speakeasy client errors.
 *
 * Problem: The Speakeasy TypeScript SDK client serializes native fetch Request / Response
 * objects inside its error instances. Because those objects have un-enumerable properties,
 * Speakeasy's default `err.message` evaluates to:
 * `403 API error occurred: {"httpMeta":{"response":{},"request":{}}}`
 * which hides the actual underlying Google Cloud API error body, status code, and reason.
 *
 * This utility unpacks `err.body`, `err.status`, `err.statusCode`, and Google RPC ErrorInfo
 * structures to surface the real, human-readable error and actionable resolution steps.
 */

export interface ParsedGenAiError {
  message: string
  details?: string
  status?: number
  reason?: string
  actionHint?: string
  actionUrl?: string
  projectId?: string
  serviceName?: string
  methodName?: string
}

export function parseGenAiError(err: any): ParsedGenAiError {
  if (!err) {
    return { message: 'An unknown error occurred during generation.' }
  }

  let statusCode = err?.status || err?.statusCode || 500
  let rawBody = err?.body ?? err?.error ?? err?.response?.data

  // Google GenAI SDK (ApiError) stores the raw JSON string directly inside err.message
  if (!rawBody && typeof err?.message === 'string') {
    const trimmed = err.message.trim()
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        rawBody = JSON.parse(trimmed)
      } catch {
        // Not valid JSON
      }
    } else {
      const jsonMatch = trimmed.match(/(\{[\s\S]*\}|\[[\s\S]*\])/)
      if (jsonMatch) {
        try {
          rawBody = JSON.parse(jsonMatch[0])
        } catch {
          // Not valid JSON
        }
      }
    }
  }

  let parsedBody: any = null
  if (typeof rawBody === 'string') {
    try {
      parsedBody = JSON.parse(rawBody)
    } catch {
      // Body is plain text/HTML
      parsedBody = rawBody
    }
  } else if (typeof rawBody === 'object' && rawBody !== null) {
    parsedBody = rawBody
  }

  // Google APIs sometimes return an array of error objects: `[{ error: ... }]`
  if (Array.isArray(parsedBody)) {
    parsedBody = parsedBody[0]
  }

  const googleError = parsedBody?.error || (typeof parsedBody === 'object' ? parsedBody : null)

  let extractedMessage: string | undefined =
    typeof googleError?.message === 'string' ? googleError.message : undefined

  let reason: string | undefined = undefined
  let projectId: string | undefined = undefined
  let serviceName: string | undefined = undefined
  let methodName: string | undefined = undefined

  // Inspect Google RPC Error details: ErrorInfo, LocalizedMessage, etc.
  if (Array.isArray(googleError?.details)) {
    for (const d of googleError.details) {
      if (d?.['@type']?.includes('ErrorInfo') || d?.reason) {
        reason = d.reason || reason
        if (d?.metadata?.consumer) {
          const match = String(d.metadata.consumer).match(/projects\/([^\/]+)/)
          projectId = match ? match[1] : d.metadata.consumer
        }
        if (d?.metadata?.service || d?.metadata?.apiName) {
          serviceName = d.metadata.service || d.metadata.apiName
        }
        if (d?.metadata?.methodName) {
          methodName = d.metadata.methodName
        }
      }
      if (d?.['@type']?.includes('LocalizedMessage') && d?.message && !extractedMessage) {
        extractedMessage = d.message
      }
    }
  }

  if (googleError?.code && typeof googleError.code === 'number') {
    statusCode = googleError.code
  } else if (typeof googleError?.code === 'string' && !reason) {
    reason = googleError.code
  }

  const originalMessage = err?.message || String(err)
  // Check if original message contains the unhelpful Speakeasy serialization
  const isSpeakeasyMetaJunk =
    originalMessage.includes('"httpMeta"') ||
    originalMessage.includes('[object Response]') ||
    originalMessage.includes('[object Object]')

  let displayMessage = extractedMessage || ''

  if (!displayMessage || isSpeakeasyMetaJunk) {
    if (extractedMessage) {
      displayMessage = extractedMessage
    } else if (statusCode === 403) {
      displayMessage = '403 Forbidden: Request was blocked by Google Cloud API service restrictions.'
    } else if (statusCode === 401) {
      displayMessage = '401 Unauthorized: Invalid or missing Google API key.'
    } else if (statusCode === 429) {
      displayMessage = '429 Rate Limit Exceeded: Quota exhausted for Google Generative Language API.'
    } else if (statusCode === 404) {
      displayMessage = '404 Not Found: The requested Gemini model or endpoint is unavailable.'
    } else {
      const stripped = originalMessage.replace(/\s*\{"httpMeta":.*\}\s*/g, '').trim()
      displayMessage = stripped && !stripped.endsWith(':') ? stripped : `API error occurred (Status ${statusCode})`
    }
  }

  // Construct targeted resolution advice and Google Cloud links
  let actionHint: string | undefined = undefined
  let actionUrl: string | undefined = undefined

  if (reason === 'API_KEY_SERVICE_BLOCKED' || displayMessage.includes('blocked')) {
    const projText = projectId ? ` for project ${projectId}` : ''
    actionHint = `API Key Restriction: The API key${projText} has API restrictions configured in Google Cloud Console that block the Gemini Interactions API (${serviceName || 'generativelanguage.googleapis.com'}). In Google Cloud Console > APIs & Services > Credentials, edit the key restrictions to allow 'Generative Language API' or set to 'Don\'t restrict key'.`
    actionUrl = projectId
      ? `https://console.cloud.google.com/apis/credentials?project=${projectId}`
      : 'https://console.cloud.google.com/apis/credentials'
  } else if (reason === 'API_KEY_INVALID' || statusCode === 401) {
    actionHint = 'The configured GOOGLE_API_KEY in .env.local is invalid or inactive. Please verify or regenerate your API key in Google AI Studio or Google Cloud Console.'
    actionUrl = projectId
      ? `https://console.cloud.google.com/apis/credentials?project=${projectId}`
      : 'https://aistudio.google.com/app/apikey'
  } else if (statusCode === 402 || displayMessage.includes('prepayment') || displayMessage.includes('depleted')) {
    actionHint = 'Google AI Studio prepayment credits are depleted for your project. Please visit Google AI Studio at https://ai.studio/projects to manage billing or recharge your prepay balance.'
    actionUrl = 'https://ai.studio/projects'
  } else if (displayMessage.includes('Unsupported model interaction')) {
    actionHint = 'The Gemini Omni Interactions API is served via Google AI Studio / Generative Language API (generativelanguage.googleapis.com). Direct Interactions API routing is now active.'
    actionUrl = 'https://ai.google.dev/gemini-api/docs/interactions-overview'
  } else if (
    displayMessage.includes('prominent individuals') ||
    googleError?.code === 'prohibited_content' ||
    reason === 'PROHIBITED_CONTENT'
  ) {
    actionHint =
      'Google Responsible AI Safety Policy: Gemini Omni blocks uploaded media and prompts depicting recognizable public figures, celebrities, or politicians to prevent unauthorized deepfakes and face-swapping. Use an AI-generated fictional character portrait, an illustration, or an anonymous subject instead.'
    actionUrl = 'https://ai.google.dev/gemini-api/docs/omni#limitations'
  } else if (reason === 'RATE_LIMIT_EXCEEDED' || reason === 'RESOURCE_EXHAUSTED' || statusCode === 429) {
    actionHint = 'Google Generative Language quota exceeded. Please wait a moment before trying again or request a quota increase in Google Cloud Console.'
    actionUrl = projectId
      ? `https://console.cloud.google.com/apis/api/generativelanguage.googleapis.com/quotas?project=${projectId}`
      : undefined
  } else if (
    displayMessage.toLowerCase().includes('speech edit') ||
    displayMessage.toLowerCase().includes('speech edits') ||
    reason === 'UNABLE_TO_PROCESS_SPEECH_EDITS'
  ) {
    actionHint =
      'Google Gemini Omni Limitation: The video model does not support editing or modifying existing speech/audio tracks during extension. To extend seamlessly, continue from the video\'s final keyframe using image-to-video.'
    actionUrl = 'https://ai.google.dev/gemini-api/docs/omni#limitations'
  }

  // Format structured details
  const detailsParts: string[] = []
  if (statusCode) {
    detailsParts.push(`HTTP Status: ${statusCode}${googleError?.status ? ` (${googleError.status})` : ''}`)
  }
  if (reason) detailsParts.push(`Error Reason: ${reason}`)
  if (projectId) detailsParts.push(`Google Cloud Project: ${projectId}`)
  if (serviceName) detailsParts.push(`Target API Service: ${serviceName}`)
  if (methodName) detailsParts.push(`API Method: ${methodName}`)
  if (actionHint) detailsParts.push(`Resolution: ${actionHint}`)
  if (actionUrl) detailsParts.push(`Console URL: ${actionUrl}`)

  if (parsedBody && typeof parsedBody === 'object') {
    detailsParts.push('\n--- Raw Google Cloud Error Body ---')
    detailsParts.push(JSON.stringify(parsedBody, null, 2))
  } else if (typeof parsedBody === 'string' && parsedBody.trim().length > 0) {
    detailsParts.push('\n--- Raw Response Body ---')
    detailsParts.push(parsedBody)
  } else if (err?.stack && !isSpeakeasyMetaJunk) {
    detailsParts.push('\n--- Stack Trace ---')
    detailsParts.push(err.stack)
  }

  const details = detailsParts.join('\n')

  return {
    message: displayMessage,
    details,
    status: statusCode,
    reason,
    actionHint,
    actionUrl,
    projectId,
    serviceName,
    methodName,
  }
}

export interface PipelineDisplayError {
  content: string
  actionHint?: string
  actionUrl?: string
}

export function formatPipelineError(
  rawContent?: string,
  rawDetails?: string,
  initialActionHint?: string,
  initialActionUrl?: string
): PipelineDisplayError {
  let content = rawContent || 'Pipeline exception occurred'
  let actionHint = initialActionHint
  let actionUrl = initialActionUrl

  // Check if content or details mention API key restrictions
  const isKeyBlocked =
    content.includes('API_KEY_SERVICE_BLOCKED') ||
    content.includes('InteractionsService.CreateInteractionHttp are blocked') ||
    (rawDetails ? rawDetails.includes('API_KEY_SERVICE_BLOCKED') : false) ||
    (content.includes('403') && (content.includes('blocked') || content.includes('httpMeta')))

  if (isKeyBlocked) {
    if (!actionHint) {
      actionHint =
        "The Google Cloud API key for project 636294646174 has API restrictions enabled that block the Gemini Interactions API (generativelanguage.googleapis.com). Go to Google Cloud Console > APIs & Services > Credentials to edit the key's restrictions to allow 'Generative Language API' or set to 'Don\'t restrict key'."
    }
    if (!actionUrl) {
      actionUrl = 'https://console.cloud.google.com/apis/credentials?project=636294646174'
    }
  }

  // Clean raw Speakeasy serialization junk if present
  if (content.includes('{"httpMeta"')) {
    content = content.replace(/\{"httpMeta":.*\}\s*/g, '').trim()
    if (!content || content.endsWith(':') || content.endsWith('occurred:')) {
      content =
        'Gemini Omni Video Error: 403 Forbidden — Requests to generativelanguage.googleapis.com are blocked by Google Cloud API key restrictions.'
    }
  }

  return { content, actionHint, actionUrl }
}

