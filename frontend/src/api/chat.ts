import type {
  ChatDone,
  ChatErrorPayload,
  ChatMeta,
  Conversation,
  ConversationDetail,
  Meta,
} from '../types'
import { API_BASE, ApiError, apiFetch, extractErrorMessage } from './client'
import { createSseParser } from './sse'

export async function listConversations(): Promise<Conversation[]> {
  const data = await apiFetch<{ items: Conversation[] }>('/conversations')
  return data.items
}

export async function getConversation(id: number): Promise<ConversationDetail> {
  return apiFetch<ConversationDetail>(`/conversations/${id}`)
}

export async function deleteConversation(id: number): Promise<void> {
  await apiFetch<void>(`/conversations/${id}`, { method: 'DELETE' })
}

export async function fetchMeta(): Promise<Meta> {
  return apiFetch<Meta>('/meta')
}

export interface StreamChatCallbacks {
  onMeta: (payload: ChatMeta) => void
  onDelta: (content: string) => void
  onDone: (payload: ChatDone) => void
  onError: (payload: ChatErrorPayload) => void
}

const INTERRUPTED_ERROR: ChatErrorPayload = {
  code: 'STREAM_INTERRUPTED',
  message: '连接中断，回复可能不完整，请重试',
}

export async function streamChat(
  input: { conversation_id: number | null; content: string },
  callbacks: StreamChatCallbacks,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(`${API_BASE}/api/chat`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  })

  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null)
    const { code, message } = extractErrorMessage(body, '请求失败，请稍后重试')
    throw new ApiError(response.status, code, message)
  }

  if (!response.body) {
    if (!signal?.aborted) {
      callbacks.onError({ ...INTERRUPTED_ERROR })
    }
    return
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let sawTerminal = false

  const parser = createSseParser((event, data) => {
    if (event === 'meta') {
      callbacks.onMeta(data as ChatMeta)
    } else if (event === 'delta') {
      const content = (data as { content?: unknown }).content
      if (typeof content === 'string') {
        callbacks.onDelta(content)
      }
    } else if (event === 'done') {
      sawTerminal = true
      callbacks.onDone(data as ChatDone)
    } else if (event === 'error') {
      sawTerminal = true
      callbacks.onError(data as ChatErrorPayload)
    }
  })

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) {
        break
      }
      parser.push(decoder.decode(value, { stream: true }))
    }
    parser.push(decoder.decode())
    parser.flush()
  } catch (error) {
    const isAbortError =
      typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      (error as { name?: unknown }).name === 'AbortError'
    if (signal?.aborted || isAbortError) {
      throw error
    }
    if (!sawTerminal) {
      callbacks.onError({ ...INTERRUPTED_ERROR })
    }
    return
  } finally {
    try {
      reader.releaseLock()
    } catch {
      // 忽略释放锁失败
    }
  }

  if (!sawTerminal && !signal?.aborted) {
    callbacks.onError({ ...INTERRUPTED_ERROR })
  }
}
