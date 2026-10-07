import { readFileSync, existsSync } from 'fs'
import path from 'path'
import crypto from 'crypto'

export interface CachedToken {
  token: string
  expiresAt: number
}

let cachedToken: CachedToken | null = null

export interface ServiceAccountSecrets {
  project_id?: string
  client_email?: string
  private_key?: string
  token_uri?: string
}

export function getServiceAccountPath(): string | null {
  const envPath = process.env.GOOGLE_SERVICE_ACCOUNT_JSON || process.env.GOOGLE_APPLICATION_CREDENTIALS
  if (envPath) {
    const candidate = path.isAbsolute(envPath) ? envPath : path.join(process.cwd(), envPath)
    if (existsSync(candidate)) return candidate
  }
  const rootSecrets = path.join(process.cwd(), 'client_secrets.json')
  if (existsSync(rootSecrets)) return rootSecrets

  const rootSa = path.join(process.cwd(), 'service_account.json')
  if (existsSync(rootSa)) return rootSa

  return null
}

export function getServiceAccountCredentials(): ServiceAccountSecrets | null {
  const filePath = getServiceAccountPath()
  if (!filePath) return null
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'))
  } catch (err) {
    console.warn('Could not parse Google service account file:', err)
    return null
  }
}

export async function getServiceAccountAccessToken(
  scopes = [
    'https://www.googleapis.com/auth/generative-language',
    'https://www.googleapis.com/auth/cloud-platform',
  ]
): Promise<string | null> {
  const now = Math.floor(Date.now() / 1000)
  if (cachedToken && cachedToken.expiresAt > now + 60) {
    return cachedToken.token
  }

  const creds = getServiceAccountCredentials()
  if (!creds || !creds.client_email || !creds.private_key) {
    return null
  }

  const header = { alg: 'RS256', typ: 'JWT' }
  const claimSet = {
    iss: creds.client_email,
    scope: scopes.join(' '),
    aud: creds.token_uri || 'https://oauth2.googleapis.com/token',
    exp: now + 3600,
    iat: now,
  }

  const b64Header = Buffer.from(JSON.stringify(header)).toString('base64url')
  const b64Claim = Buffer.from(JSON.stringify(claimSet)).toString('base64url')
  const signatureInput = `${b64Header}.${b64Claim}`

  const signer = crypto.createSign('RSA-SHA256')
  signer.update(signatureInput)
  const signature = signer.sign(creds.private_key, 'base64url')

  const jwt = `${signatureInput}.${signature}`

  const res = await fetch(creds.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  })

  if (!res.ok) {
    const errorText = await res.text()
    console.warn(`OAuth token fetch failed (${res.status}):`, errorText)
    return null
  }

  const data: any = await res.json()
  if (data?.access_token) {
    cachedToken = {
      token: data.access_token,
      expiresAt: now + (data.expires_in || 3600),
    }
    return data.access_token
  }

  return null
}

export interface OmniInteractionResult {
  id?: string
  status?: string
  model?: string
  output_text?: string
  output_video?: {
    data?: string
    uri?: string
    mime_type?: string
  }
  steps?: Array<{
    type?: string
    content?: Array<{
      type?: string
      mime_type?: string
      data?: string
      uri?: string
      text?: string
    }>
  }>
  error?: any
  rawResponse?: any
}

/**
 * Execute Gemini Omni video request directly against the Google Generative Language Interactions API.
 * Uses Service Account OAuth2 token if available, otherwise falls back to API key.
 */
export async function callOmniInteractionsApi(
  payload: any,
  options: {
    apiKey?: string
    maxPollAttempts?: number
    pollIntervalMs?: number
  } = {}
): Promise<OmniInteractionResult> {
  const { apiKey, maxPollAttempts = 35, pollIntervalMs = 2000 } = options

  // 1. Try Service Account OAuth2 Bearer token first (user requirement: service account for video)
  let bearerToken = await getServiceAccountAccessToken()
  const creds = getServiceAccountCredentials()

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }

  let requestUrl = 'https://generativelanguage.googleapis.com/v1beta/interactions'

  if (bearerToken) {
    headers['Authorization'] = `Bearer ${bearerToken}`
  } else if (apiKey) {
    headers['x-goog-api-key'] = apiKey
  } else {
    throw new Error(
      'Missing Google credentials: Video generation requires either a valid client_secrets.json service account file or GOOGLE_API_KEY.'
    )
  }

  let res = await fetch(requestUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  })

  let rawBodyText = await res.text()
  let parsedJson: any = null
  try {
    parsedJson = JSON.parse(rawBodyText)
  } catch {
    // raw text
  }

  // Handle errors
  if (!res.ok) {
    const errorObj = Array.isArray(parsedJson) ? parsedJson[0]?.error : parsedJson?.error || parsedJson
    const customErr: any = new Error(
      errorObj?.message || `Google API error ${res.status}: ${rawBodyText.slice(0, 300)}`
    )
    customErr.status = res.status
    customErr.statusCode = res.status
    customErr.body = parsedJson || rawBodyText
    customErr.projectId = creds?.project_id
    throw customErr
  }

  let interaction: OmniInteractionResult = parsedJson

  // Handle polling for async processing if status is in_progress / pending
  let attempts = 0
  while (
    interaction &&
    (interaction.status === 'in_progress' || interaction.status === 'pending') &&
    attempts < maxPollAttempts
  ) {
    await new Promise((r) => setTimeout(r, pollIntervalMs))
    attempts++

    if (!interaction.id) break

    const pollHeaders: Record<string, string> = {}
    if (bearerToken) {
      pollHeaders['Authorization'] = `Bearer ${bearerToken}`
    } else if (apiKey) {
      pollHeaders['x-goog-api-key'] = apiKey
    }

    try {
      const pollRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/interactions/${interaction.id}`,
        { headers: pollHeaders }
      )
      if (pollRes.ok) {
        interaction = await pollRes.json()
      }
    } catch (pollErr) {
      console.warn(`Polling notice for interaction ${interaction.id}:`, pollErr)
    }
  }

  return interaction
}
