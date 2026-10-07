import { describe, expect, test } from 'bun:test'
import { parseGenAiError, formatPipelineError } from './genai-error'

describe('parseGenAiError', () => {
  test('unpacks Speakeasy 403 API_KEY_SERVICE_BLOCKED error with httpMeta junk in message', () => {
    const rawError = {
      name: 'PermissionDeniedError',
      message: '403 API error occurred: {"httpMeta":{"response":{},"request":{}}}',
      status: 403,
      statusCode: 403,
      body: JSON.stringify([
        {
          error: {
            code: 403,
            message:
              'Requests to this API generativelanguage.googleapis.com method google.learning.gemini.api.interactions.v1beta.InteractionsService.CreateInteractionHttp are blocked.',
            status: 'PERMISSION_DENIED',
            details: [
              {
                '@type': 'type.googleapis.com/google.rpc.ErrorInfo',
                reason: 'API_KEY_SERVICE_BLOCKED',
                domain: 'googleapis.com',
                metadata: {
                  consumer: 'projects/636294646174',
                  apiName: 'generativelanguage.googleapis.com',
                  methodName:
                    'google.learning.gemini.api.interactions.v1beta.InteractionsService.CreateInteractionHttp',
                  service: 'generativelanguage.googleapis.com',
                },
              },
              {
                '@type': 'type.googleapis.com/google.rpc.LocalizedMessage',
                locale: 'en-US',
                message:
                  'Requests to this API generativelanguage.googleapis.com method google.learning.gemini.api.interactions.v1beta.InteractionsService.CreateInteractionHttp are blocked.',
              },
            ],
          },
        },
      ]),
      error: {
        httpMeta: {},
      },
    }

    const result = parseGenAiError(rawError)

    expect(result.status).toBe(403)
    expect(result.reason).toBe('API_KEY_SERVICE_BLOCKED')
    expect(result.projectId).toBe('636294646174')
    expect(result.message).toBe(
      'Requests to this API generativelanguage.googleapis.com method google.learning.gemini.api.interactions.v1beta.InteractionsService.CreateInteractionHttp are blocked.'
    )
    expect(result.message.includes('httpMeta')).toBe(false)
    expect(result.actionHint).toContain('API Key Restriction')
    expect(result.actionHint).toContain('636294646174')
    expect(result.actionUrl).toBe(
      'https://console.cloud.google.com/apis/credentials?project=636294646174'
    )
    expect(result.details).toContain('HTTP Status: 403 (PERMISSION_DENIED)')
    expect(result.details).toContain('Error Reason: API_KEY_SERVICE_BLOCKED')
  })

  test('unpacks Vertex AI 400 invalid request error with body object', () => {
    const rawError = {
      name: 'BadRequestError',
      message: '400 Unsupported model interaction: gemini-omni-1.1-flash',
      status: 400,
      statusCode: 400,
      body: {
        error: {
          message: 'Unsupported model interaction: gemini-omni-1.1-flash',
          code: 'invalid_request',
        },
      },
    }

    const result = parseGenAiError(rawError)
    expect(result.status).toBe(400)
    expect(result.message).toBe('Unsupported model interaction: gemini-omni-1.1-flash')
    expect(result.details).toContain('Unsupported model interaction')
  })

  test('strips httpMeta even if body parsing fails', () => {
    const rawError = {
      message: '403 API error occurred: {"httpMeta":{"response":{},"request":{}}}',
      status: 403,
    }

    const result = parseGenAiError(rawError)
    expect(result.status).toBe(403)
    expect(result.message.includes('httpMeta')).toBe(false)
    expect(result.message).toBe(
      '403 Forbidden: Request was blocked by Google Cloud API service restrictions.'
    )
  })

  test('handles plain standard JS errors', () => {
    const err = new Error('Network connection timed out')
    const result = parseGenAiError(err)
    expect(result.message).toBe('Network connection timed out')
  })

  test('handles null/undefined gracefully', () => {
    const result = parseGenAiError(null)
    expect(result.message).toBe('An unknown error occurred during generation.')
  })

  test('unpacks Google GenAI SDK ApiError with JSON inside err.message without body', () => {
    const apiError = {
      name: 'ApiError',
      status: 400,
      message: JSON.stringify({
        error: {
          code: 400,
          message: 'API key not valid. Please pass a valid API key.',
          status: 'INVALID_ARGUMENT',
          details: [
            {
              '@type': 'type.googleapis.com/google.rpc.ErrorInfo',
              reason: 'API_KEY_INVALID',
              domain: 'googleapis.com',
              metadata: {
                service: 'generativelanguage.googleapis.com',
              },
            },
          ],
        },
      }),
    }

    const result = parseGenAiError(apiError)
    expect(result.status).toBe(400)
    expect(result.reason).toBe('API_KEY_INVALID')
    expect(result.message).toBe('API key not valid. Please pass a valid API key.')
    expect(result.details).toContain('HTTP Status: 400 (INVALID_ARGUMENT)')
    expect(result.details).toContain('Error Reason: API_KEY_INVALID')
    expect(result.details).toContain('--- Raw Google Cloud Error Body ---')
    expect(result.details).toContain('"code": 400')
  })
})

describe('formatPipelineError', () => {
  test('cleans raw httpMeta message and generates action instructions', () => {
    const raw =
      'Gemini Omni Video Error: 403 API error occurred: {"httpMeta":{"response":{},"request":{}}}'
    const result = formatPipelineError(raw)
    expect(result.content.includes('httpMeta')).toBe(false)
    expect(result.content).toBe(
      'Gemini Omni Video Error: 403 Forbidden — Requests to generativelanguage.googleapis.com are blocked by Google Cloud API key restrictions.'
    )
    expect(result.actionHint).toContain('API restrictions enabled')
    expect(result.actionUrl).toBe(
      'https://console.cloud.google.com/apis/credentials?project=636294646174'
    )
  })

  test('preserves existing actionHint and actionUrl if provided', () => {
    const result = formatPipelineError(
      'Custom error message',
      undefined,
      'Custom fix instruction',
      'https://custom.url'
    )
    expect(result.content).toBe('Custom error message')
    expect(result.actionHint).toBe('Custom fix instruction')
    expect(result.actionUrl).toBe('https://custom.url')
  })
})

