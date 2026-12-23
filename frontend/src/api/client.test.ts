import { afterEach, describe, expect, it, vi } from 'vitest'

import { fetchMe, login, logout, register } from './auth'
import { ApiError, apiFetch, extractErrorMessage } from './client'

const USER = {
  id: 1,
  email: 'alice@example.com',
  username: 'Alice',
  created_at: '2026-01-01T00:00:00Z',
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('extractErrorMessage', () => {
  it('extracts structured error detail', () => {
    expect(
      extractErrorMessage(
        { detail: { code: 'EMAIL_TAKEN', message: '该邮箱已被注册' } },
        'fallback',
      ),
    ).toEqual({ code: 'EMAIL_TAKEN', message: '该邮箱已被注册' })
  })

  it('maps string detail to HTTP_ERROR', () => {
    expect(extractErrorMessage({ detail: 'Not Found' }, 'fallback')).toEqual({
      code: 'HTTP_ERROR',
      message: 'Not Found',
    })
  })

  it('falls back for array detail, null, undefined and unrelated objects', () => {
    expect(
      extractErrorMessage({ detail: [{ msg: 'bad' }] }, 'fallback'),
    ).toEqual({ code: 'HTTP_ERROR', message: 'fallback' })
    expect(extractErrorMessage(null, 'fallback')).toEqual({
      code: 'HTTP_ERROR',
      message: 'fallback',
    })
    expect(extractErrorMessage(undefined, 'fallback')).toEqual({
      code: 'HTTP_ERROR',
      message: 'fallback',
    })
    expect(extractErrorMessage({ nope: true }, 'fallback')).toEqual({
      code: 'HTTP_ERROR',
      message: 'fallback',
    })
  })

  it('uses a string body as the message', () => {
    expect(extractErrorMessage('oops', 'fallback')).toEqual({
      code: 'HTTP_ERROR',
      message: 'oops',
    })
  })
})

describe('apiFetch', () => {
  it('prefixes /api and sends credentials include', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ ok: true }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await apiFetch<{ ok: boolean }>('/auth/me')

    expect(result).toEqual({ ok: true })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/auth/me')
    expect(init.method).toBe('GET')
    expect(init.credentials).toBe('include')
    expect(init.headers).toMatchObject({ Accept: 'application/json' })
    expect(init.body).toBeUndefined()
  })

  it('serializes json bodies with content-type', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ user: USER }, 201))
    vi.stubGlobal('fetch', fetchMock)

    await apiFetch('/auth/register', {
      method: 'POST',
      json: { email: 'alice@example.com' },
    })

    const [, init] = fetchMock.mock.calls[0]
    expect(init.method).toBe('POST')
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(init.body).toBe(JSON.stringify({ email: 'alice@example.com' }))
  })

  it('returns undefined for 204 responses', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      apiFetch<void>('/auth/logout', { method: 'POST' }),
    ).resolves.toBeUndefined()
  })

  it('throws ApiError with status, code and message for non-2xx responses', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(
        { detail: { code: 'EMAIL_TAKEN', message: '该邮箱已被注册' } },
        409,
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    const error = await apiFetch('/auth/register', {
      method: 'POST',
      json: {},
    }).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      status: 409,
      code: 'EMAIL_TAKEN',
      message: '该邮箱已被注册',
    })
  })

  it('wraps network failures as NETWORK_ERROR', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiFetch('/auth/me')).rejects.toMatchObject({
      name: 'ApiError',
      status: 0,
      code: 'NETWORK_ERROR',
      message: '网络连接失败，请检查网络后重试',
    })
  })

  it('rethrows AbortError unchanged', async () => {
    const abortError = new DOMException('Aborted', 'AbortError')
    const fetchMock = vi.fn().mockRejectedValue(abortError)
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiFetch('/auth/me')).rejects.toBe(abortError)
  })
})

describe('auth api', () => {
  it('unwraps {user} and posts logout', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    fetchMock.mockResolvedValueOnce(jsonResponse({ user: USER }, 201))
    await expect(
      register({
        username: 'Alice',
        email: 'alice@example.com',
        password: 'password123',
      }),
    ).resolves.toEqual(USER)
    expect(fetchMock.mock.calls[0][0]).toBe('/api/auth/register')
    expect(fetchMock.mock.calls[0][1].method).toBe('POST')

    fetchMock.mockResolvedValueOnce(jsonResponse({ user: USER }))
    await expect(
      login({ email: 'alice@example.com', password: 'password123' }),
    ).resolves.toEqual(USER)
    expect(fetchMock.mock.calls[1][0]).toBe('/api/auth/login')

    fetchMock.mockResolvedValueOnce(jsonResponse({ user: USER }))
    await expect(fetchMe()).resolves.toEqual(USER)
    expect(fetchMock.mock.calls[2][0]).toBe('/api/auth/me')

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await expect(logout()).resolves.toBeUndefined()
    expect(fetchMock.mock.calls[3][0]).toBe('/api/auth/logout')
    expect(fetchMock.mock.calls[3][1].method).toBe('POST')
  })
})
