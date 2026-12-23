import { afterEach, describe, expect, it, vi } from 'vitest'

import { streamChat, type StreamChatCallbacks } from './chat'

const META_PAYLOAD = {
  conversation: {
    id: 5,
    title: '新对话',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  user_message: {
    id: 1,
    role: 'user',
    content: '你好',
    created_at: '2026-01-01T00:00:00Z',
  },
}

const DONE_PAYLOAD = {
  conversation: META_PAYLOAD.conversation,
  assistant_message: {
    id: 2,
    role: 'assistant',
    content: '你好',
    created_at: '2026-01-01T00:00:01Z',
  },
}

function streamResponse(chunks: string[], status = 200): Response {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk))
      }
      controller.close()
    },
  })
  return new Response(stream, {
    status,
    headers: { 'Content-Type': 'text/event-stream' },
  })
}

function makeCallbacks() {
  const onMeta = vi.fn()
  const onDelta = vi.fn()
  const onDone = vi.fn()
  const onError = vi.fn()
  const callbacks: StreamChatCallbacks = { onMeta, onDelta, onDone, onError }
  return { callbacks, onMeta, onDelta, onDone, onError }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('streamChat', () => {
  it('streams events in order and sends the expected request', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      streamResponse([
        `event: meta\ndata: ${JSON.stringify(META_PAYLOAD)}\n\n`,
        'event: delta\ndata: {"content":"你"}\n\n',
        'event: delta\ndata: {"content":"好"}\n\n',
        `event: done\ndata: ${JSON.stringify(DONE_PAYLOAD)}\n\n`,
      ]),
    )
    vi.stubGlobal('fetch', fetchMock)
    const { callbacks, onMeta, onDelta, onDone, onError } = makeCallbacks()

    await streamChat(
      { conversation_id: null, content: '你好' },
      callbacks,
    )

    expect(onMeta).toHaveBeenCalledWith(META_PAYLOAD)
    expect(onDelta).toHaveBeenNthCalledWith(1, '你')
    expect(onDelta).toHaveBeenNthCalledWith(2, '好')
    expect(onDone).toHaveBeenCalledWith(DONE_PAYLOAD)
    expect(onError).not.toHaveBeenCalled()
    expect(onMeta.mock.invocationCallOrder[0]).toBeLessThan(
      onDelta.mock.invocationCallOrder[0],
    )
    expect(onDelta.mock.invocationCallOrder[1]).toBeLessThan(
      onDone.mock.invocationCallOrder[0],
    )

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/chat')
    expect(init.method).toBe('POST')
    expect(init.credentials).toBe('include')
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(JSON.parse(init.body)).toEqual({
      conversation_id: null,
      content: '你好',
    })
  })

  it('throws ApiError for non-2xx responses without calling onError', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          detail: {
            code: 'NOT_AUTHENTICATED',
            message: '请先登录或登录已过期',
          },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    const { callbacks, onError } = makeCallbacks()

    await expect(
      streamChat({ conversation_id: null, content: '你好' }, callbacks),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      code: 'NOT_AUTHENTICATED',
    })
    expect(onError).not.toHaveBeenCalled()
  })

  it('calls onError STREAM_INTERRUPTED when the stream ends early', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      streamResponse([
        `event: meta\ndata: ${JSON.stringify(META_PAYLOAD)}\n\n`,
        'event: delta\ndata: {"content":"半句"}\n\n',
      ]),
    )
    vi.stubGlobal('fetch', fetchMock)
    const { callbacks, onError } = makeCallbacks()

    await streamChat({ conversation_id: 5, content: '你好' }, callbacks)

    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'STREAM_INTERRUPTED' }),
    )
  })

  it('rejects with AbortError when the signal is aborted and does not call onError', async () => {
    const controller = new AbortController()
    const abortError = new DOMException('Aborted', 'AbortError')
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      expect(init?.signal).toBe(controller.signal)
      controller.abort()
      return Promise.reject(abortError)
    })
    vi.stubGlobal('fetch', fetchMock)
    const { callbacks, onError } = makeCallbacks()

    await expect(
      streamChat(
        { conversation_id: null, content: '你好' },
        callbacks,
        controller.signal,
      ),
    ).rejects.toBe(abortError)
    expect(onError).not.toHaveBeenCalled()
  })
})
