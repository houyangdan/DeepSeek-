export const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(
  /\/$/,
  '',
)

export class ApiError extends Error {
  status: number
  code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

export function extractErrorMessage(
  body: unknown,
  fallback: string,
): { code: string; message: string } {
  if (typeof body === 'string' && body.trim()) {
    return { code: 'HTTP_ERROR', message: body }
  }
  if (body !== null && typeof body === 'object' && 'detail' in body) {
    const detail = (body as { detail: unknown }).detail
    if (typeof detail === 'string' && detail.trim()) {
      return { code: 'HTTP_ERROR', message: detail }
    }
    if (detail !== null && typeof detail === 'object' && !Array.isArray(detail)) {
      const record = detail as { code?: unknown; message?: unknown }
      if (typeof record.code === 'string' && typeof record.message === 'string') {
        return { code: record.code, message: record.message }
      }
    }
  }
  return { code: 'HTTP_ERROR', message: fallback }
}

export interface ApiFetchOptions {
  method?: string
  json?: unknown
  signal?: AbortSignal
}

export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {},
): Promise<T> {
  const { method = 'GET', json, signal } = options
  const headers: Record<string, string> = { Accept: 'application/json' }
  const init: RequestInit = {
    method,
    credentials: 'include',
    headers,
    signal,
  }
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json'
    init.body = JSON.stringify(json)
  }

  let response: Response
  try {
    response = await fetch(`${API_BASE}/api${path}`, init)
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      (error as { name?: unknown }).name === 'AbortError'
    ) {
      throw error
    }
    throw new ApiError(0, 'NETWORK_ERROR', '网络连接失败，请检查网络后重试')
  }

  if (response.status === 204) {
    return undefined as T
  }

  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null)
    const { code, message } = extractErrorMessage(body, '请求失败，请稍后重试')
    throw new ApiError(response.status, code, message)
  }

  return (await response.json()) as T
}
