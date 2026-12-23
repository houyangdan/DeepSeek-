import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'

import { ApiError } from '../api/client'
import {
  deleteConversation,
  fetchMeta,
  getConversation,
  listConversations,
  streamChat,
  type StreamChatCallbacks,
} from '../api/chat'
import { useAuth } from '../auth/AuthContext'
import { ChatHeader } from '../components/chat/ChatHeader'
import { Composer } from '../components/chat/Composer'
import { EmptyState } from '../components/chat/EmptyState'
import { MessageList } from '../components/chat/MessageList'
import { Sidebar } from '../components/chat/Sidebar'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { useToast } from '../components/ui/Toast'
import type { ChatMessageUI, Conversation, Message, Meta } from '../types'

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  )
}

function toChatMessage(message: Message): ChatMessageUI {
  return {
    key: `db-${message.id}`,
    id: message.id,
    role: message.role,
    content: message.content,
    createdAt: message.created_at,
  }
}

export function ChatPage() {
  const { user, logout, clearSession } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const params = useParams<{ conversationId?: string }>()
  const routeId = params.conversationId
    ? Number(params.conversationId)
    : null

  const [messages, setMessages] = useState<ChatMessageUI[]>([])
  const [streamingKey, setStreamingKey] = useState<string | null>(null)
  const [streamError, setStreamError] = useState<string | null>(null)
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeId, setActiveId] = useState<number | null>(null)
  const [input, setInput] = useState('')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Conversation | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [meta, setMeta] = useState<Meta | null>(null)
  const [listLoading, setListLoading] = useState(true)
  const [listError, setListError] = useState<string | null>(null)
  const [loadingConversation, setLoadingConversation] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const abortRef = useRef<AbortController | null>(null)
  const requestIdRef = useRef(0)
  const skipLoadIdRef = useRef<number | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const refreshConversations = useCallback(async () => {
    setListLoading(true)
    setListError(null)
    try {
      const items = await listConversations()
      setConversations(items)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearSession()
      } else {
        setListError('加载会话失败，请重试')
      }
    } finally {
      setListLoading(false)
    }
  }, [clearSession])

  useEffect(() => {
    void refreshConversations()
    let cancelled = false
    fetchMeta()
      .then((value) => {
        if (!cancelled) {
          setMeta(value)
        }
      })
      .catch(() => {
        // meta 获取失败时静默
      })
    return () => {
      cancelled = true
    }
  }, [refreshConversations])

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
      abortRef.current = null
      requestIdRef.current += 1
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    if (routeId === null) {
      abortRef.current?.abort()
      abortRef.current = null
      requestIdRef.current += 1
      setStreamingKey(null)
      setMessages([])
      setStreamError(null)
      setActiveId(null)
      setLoadingConversation(false)
      setLoadError(null)
      return
    }

    if (skipLoadIdRef.current === routeId) {
      skipLoadIdRef.current = null
      return
    }

    abortRef.current?.abort()
    abortRef.current = null
    const requestId = ++requestIdRef.current
    let cancelled = false

    setActiveId(routeId)
    setStreamingKey(null)
    setLoadingConversation(true)
    setStreamError(null)
    setLoadError(null)

    getConversation(routeId)
      .then((detail) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return
        }
        setMessages(detail.messages.map(toChatMessage))
        setLoadingConversation(false)
      })
      .catch((error: unknown) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return
        }
        setLoadingConversation(false)
        if (error instanceof ApiError && error.status === 404) {
          showToast('对话不存在或已被删除', 'error')
          navigate('/', { replace: true })
        } else if (error instanceof ApiError && error.status === 401) {
          clearSession()
          navigate('/login', {
            replace: true,
            state: { from: location.pathname },
          })
        } else {
          setLoadError(
            error instanceof Error && error.message
              ? error.message
              : '加载对话失败，请稍后重试',
          )
        }
      })

    return () => {
      cancelled = true
    }
  }, [routeId, reloadKey, navigate, showToast, clearSession, location.pathname])

  const handleSend = async () => {
    const content = input.trim()
    if (!content || streamingKey !== null || loadingConversation || loadError) {
      return
    }

    const requestId = ++requestIdRef.current
    const userKey = `local-user-${requestId}`
    const assistantKey = `local-assistant-${requestId}`
    const startedWithId = activeId
    let sawMeta = false

    setMessages((current) => [
      ...current,
      {
        key: userKey,
        id: null,
        role: 'user',
        content,
        createdAt: new Date().toISOString(),
      },
      {
        key: assistantKey,
        id: null,
        role: 'assistant',
        content: '',
        createdAt: null,
        status: 'streaming',
      },
    ])
    setInput('')
    setStreamError(null)
    setStreamingKey(assistantKey)

    const controller = new AbortController()
    abortRef.current = controller

    const isCurrentRequest = () => requestId === requestIdRef.current

    const callbacks: StreamChatCallbacks = {
      onMeta(data) {
        if (!isCurrentRequest()) {
          return
        }
        sawMeta = true
        setMessages((current) =>
          current.map((message) =>
            message.key === userKey
              ? {
                  ...message,
                  id: data.user_message.id,
                  content: data.user_message.content || message.content,
                  createdAt: data.user_message.created_at,
                }
              : message,
          ),
        )
        setActiveId(data.conversation.id)
        setConversations((current) => [
          data.conversation,
          ...current.filter((item) => item.id !== data.conversation.id),
        ])
        if (startedWithId === null) {
          skipLoadIdRef.current = data.conversation.id
          navigate(`/c/${data.conversation.id}`, { replace: true })
        }
      },
      onDelta(text) {
        if (!isCurrentRequest()) {
          return
        }
        setMessages((current) =>
          current.map((message) =>
            message.key === assistantKey
              ? { ...message, content: message.content + text }
              : message,
          ),
        )
      },
      onDone(data) {
        if (!isCurrentRequest()) {
          return
        }
        setMessages((current) =>
          current.map((message) =>
            message.key === assistantKey
              ? {
                  key: assistantKey,
                  id: data.assistant_message.id,
                  role: 'assistant',
                  content: data.assistant_message.content,
                  createdAt: data.assistant_message.created_at,
                }
              : message,
          ),
        )
        setActiveId(data.conversation.id)
        setConversations((current) => [
          data.conversation,
          ...current.filter((item) => item.id !== data.conversation.id),
        ])
        setStreamingKey(null)
        abortRef.current = null
        void refreshConversations()
      },
      onError(payload) {
        if (!isCurrentRequest()) {
          return
        }
        setMessages((current) => {
          if (payload.assistant_message) {
            const assistant = payload.assistant_message
            return current.map((message) =>
              message.key === assistantKey
                ? {
                    key: assistantKey,
                    id: assistant.id,
                    role: 'assistant',
                    content: assistant.content,
                    createdAt: assistant.created_at,
                  }
                : message,
            )
          }
          return current.filter(
            (message) =>
              !(message.key === assistantKey && message.content === ''),
          )
        })
        setStreamError(payload.message)
        setStreamingKey(null)
        abortRef.current = null
        void refreshConversations()
      },
    }

    try {
      await streamChat(
        { conversation_id: startedWithId, content },
        callbacks,
        controller.signal,
      )
    } catch (error) {
      if (!isCurrentRequest()) {
        return
      }

      if (isAbortError(error)) {
        if (timerRef.current !== null) {
          clearTimeout(timerRef.current)
        }
        timerRef.current = setTimeout(() => {
          timerRef.current = null
          if (requestId === requestIdRef.current) {
            void refreshConversations()
          }
        }, 400)
      } else if (error instanceof ApiError && error.status === 401) {
        clearSession()
        navigate('/login', {
          replace: true,
          state: { from: location.pathname },
        })
      } else {
        const message =
          error instanceof Error && error.message
            ? error.message
            : '发送失败，请稍后重试'
        if (!sawMeta) {
          setMessages((current) =>
            current.filter((item) => item.key !== assistantKey),
          )
          setInput((prev) => (prev.trim() ? prev : content))
          void refreshConversations()
        } else {
          setMessages((current) =>
            current.filter(
              (item) => !(item.key === assistantKey && item.content === ''),
            ),
          )
        }
        setStreamError(message)
      }
    } finally {
      if (isCurrentRequest()) {
        setStreamingKey(null)
        abortRef.current = null
      }
    }
  }

  const handleStop = () => {
    abortRef.current?.abort()
  }

  const handleNewChat = () => {
    setSidebarOpen(false)
    abortRef.current?.abort()
    abortRef.current = null
    requestIdRef.current += 1
    setStreamingKey(null)
    if (routeId === null) {
      setMessages([])
      setStreamError(null)
      setActiveId(null)
      setLoadingConversation(false)
      setLoadError(null)
    } else {
      navigate('/')
    }
  }

  const handleSelect = (id: number) => {
    setSidebarOpen(false)
    if (id === activeId && !loadingConversation && routeId === id) {
      return
    }
    navigate(`/c/${id}`)
  }

  const handleConfirmDelete = async () => {
    const target = deleteTarget
    if (!target) {
      return
    }
    setDeleting(true)
    try {
      await deleteConversation(target.id)
      showToast('对话已删除', 'success')
      setConversations((current) =>
        current.filter((item) => item.id !== target.id),
      )
      setDeleteTarget(null)
      if (target.id === activeId || routeId === target.id) {
        abortRef.current?.abort()
        abortRef.current = null
        requestIdRef.current += 1
        setStreamingKey(null)
        if (routeId === null) {
          setMessages([])
          setStreamError(null)
          setActiveId(null)
        } else {
          navigate('/', { replace: true })
        }
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setDeleteTarget(null)
        clearSession()
        navigate('/login', {
          replace: true,
          state: { from: location.pathname },
        })
        return
      }
      const message =
        error instanceof Error && error.message
          ? error.message
          : '删除失败，请稍后重试'
      showToast(message || '删除失败，请稍后重试', 'error')
      setDeleteTarget(null)
    } finally {
      setDeleting(false)
    }
  }

  const handleLogout = async () => {
    abortRef.current?.abort()
    abortRef.current = null
    requestIdRef.current += 1
    setStreamingKey(null)
    await logout()
    navigate('/login', { replace: true })
  }

  const currentConversation = conversations.find(
    (item) => item.id === activeId,
  )

  return (
    <div className="flex h-dvh overflow-hidden bg-white text-slate-800">
      {user && (
        <Sidebar
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          conversations={conversations}
          listLoading={listLoading}
          listError={listError}
          activeId={activeId}
          onSelect={handleSelect}
          onNewChat={handleNewChat}
          onDeleteRequest={setDeleteTarget}
          onRetryList={() => void refreshConversations()}
          user={user}
          onLogout={() => void handleLogout()}
        />
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <ChatHeader
          onMenuClick={() => setSidebarOpen(true)}
          llmMode={meta?.llm_mode ?? null}
          model={meta?.model}
          title={currentConversation?.title}
        />

        {loadingConversation ? (
          <div className="flex flex-1 items-center justify-center">
            <p className="text-sm text-gray-500">正在加载对话…</p>
          </div>
        ) : loadError ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
            <p className="text-sm text-red-600">{loadError}</p>
            <button
              type="button"
              onClick={() => setReloadKey((key) => key + 1)}
              className="rounded-lg border border-border-soft bg-white px-3 py-1.5 text-sm text-gray-700 transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              重试
            </button>
          </div>
        ) : messages.length === 0 ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <EmptyState
              onPick={(prompt) => {
                setInput(prompt)
                inputRef.current?.focus()
              }}
            />
          </div>
        ) : (
          <MessageList
            messages={messages}
            streamingKey={streamingKey}
            errorMessage={streamError}
          />
        )}

        <Composer
          value={input}
          onChange={setInput}
          onSend={() => void handleSend()}
          onStop={handleStop}
          isStreaming={streamingKey !== null}
          disabled={loadingConversation || Boolean(loadError)}
          inputRef={inputRef}
        />
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="删除对话？"
        description="删除后将无法恢复，确定要删除这个对话吗？"
        confirmLabel="删除"
        cancelLabel="取消"
        danger
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => {
          if (!deleting) {
            setDeleteTarget(null)
          }
        }}
      />
    </div>
  )
}
