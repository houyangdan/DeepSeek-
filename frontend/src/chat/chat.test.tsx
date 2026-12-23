import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchMe } from '../api/auth'
import { ApiError } from '../api/client'
import {
  deleteConversation,
  fetchMeta,
  getConversation,
  listConversations,
  streamChat,
  type StreamChatCallbacks,
} from '../api/chat'
import { renderApp } from '../test/helpers'
import type { ChatMeta, Conversation, ConversationDetail } from '../types'

vi.mock('../api/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  fetchMe: vi.fn(),
}))

vi.mock('../api/chat', () => ({
  listConversations: vi.fn(),
  getConversation: vi.fn(),
  deleteConversation: vi.fn(),
  fetchMeta: vi.fn(),
  streamChat: vi.fn(),
}))

const USER = {
  id: 1,
  email: 'alice@example.com',
  username: 'alice',
  created_at: '2026-01-01T00:00:00Z',
}

const CONV7: Conversation = {
  id: 7,
  title: '你好',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

const CONV5: Conversation = {
  id: 5,
  title: '旧对话',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

const CONV5_DETAIL: ConversationDetail = {
  ...CONV5,
  messages: [
    {
      id: 1,
      role: 'user',
      content: '问题',
      created_at: '2026-01-01T00:00:00Z',
    },
    {
      id: 2,
      role: 'assistant',
      content: '**回答**',
      created_at: '2026-01-01T00:00:01Z',
    },
  ],
}

const mockedFetchMe = vi.mocked(fetchMe)
const mockedMeta = vi.mocked(fetchMeta)
const mockedList = vi.mocked(listConversations)
const mockedGet = vi.mocked(getConversation)
const mockedDelete = vi.mocked(deleteConversation)
const mockedStream = vi.mocked(streamChat)

beforeEach(() => {
  vi.clearAllMocks()
  mockedFetchMe.mockResolvedValue(USER)
  mockedMeta.mockResolvedValue({ llm_mode: 'mock', model: 'deepseek-flash' })
  mockedList.mockResolvedValue([])
  mockedDelete.mockResolvedValue(undefined)
})

function metaFor(conversation: Conversation, content = '你好'): ChatMeta {
  return {
    conversation,
    user_message: {
      id: 11,
      role: 'user',
      content,
      created_at: '2026-01-01T00:00:00Z',
    },
  }
}

describe('ChatPage', () => {
  it('shows the welcome empty state and fills the composer from a suggestion', async () => {
    const user = userEvent.setup()
    renderApp(['/'])

    expect(
      await screen.findByRole('heading', {
        name: '我是 DeepSeek，很高兴见到你！',
      }),
    ).toBeInTheDocument()

    await user.click(
      screen.getByRole('button', { name: /判断字符串是否为回文/ }),
    )
    expect(screen.getByPlaceholderText('给 DeepSeek 发送消息')).toHaveValue(
      '帮我写一个 Python 函数，判断字符串是否为回文',
    )
  })

  it('streams a new message and updates the route without reloading', async () => {
    const user = userEvent.setup()
    mockedList.mockResolvedValueOnce([]).mockResolvedValue([CONV7])
    const received: Array<{ input: unknown; signal: AbortSignal | undefined }> =
      []
    mockedStream.mockImplementation((input, callbacks, signal) => {
      received.push({ input, signal })
      callbacks.onMeta(metaFor(CONV7))
      callbacks.onDelta('你好，')
      callbacks.onDelta('我是 DeepSeek')
      callbacks.onDone({
        conversation: { ...CONV7, updated_at: '2026-01-01T00:00:05Z' },
        assistant_message: {
          id: 12,
          role: 'assistant',
          content: '你好，我是 DeepSeek',
          created_at: '2026-01-01T00:00:05Z',
        },
      })
      return Promise.resolve()
    })
    renderApp(['/'])
    const textarea = await screen.findByPlaceholderText(
      '给 DeepSeek 发送消息',
    )

    await user.type(textarea, '你好')
    await user.keyboard('{Enter}')

    expect(await screen.findByTestId('message-user')).toHaveTextContent('你好')
    expect(textarea).toHaveValue('')
    await waitFor(() => expect(mockedStream).toHaveBeenCalledTimes(1))
    expect(received[0].input).toEqual({
      conversation_id: null,
      content: '你好',
    })
    expect(received[0].signal).toBeInstanceOf(AbortSignal)
    expect(
      await screen.findByText('你好，我是 DeepSeek'),
    ).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/c/7')
    expect(mockedGet).not.toHaveBeenCalled()
    expect(
      await screen.findByRole('button', { name: '你好' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: '停止生成' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: '发送消息' }),
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(mockedList.mock.calls.length).toBeGreaterThanOrEqual(2),
    )
  })

  it('loads an existing conversation with messages and active sidebar item', async () => {
    mockedList.mockResolvedValue([CONV5])
    mockedGet.mockResolvedValue(CONV5_DETAIL)
    renderApp(['/c/5'])

    expect(await screen.findByText('问题')).toBeInTheDocument()
    expect((await screen.findByText('回答')).tagName).toBe('STRONG')
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '旧对话' })).toHaveAttribute(
        'aria-current',
        'true',
      ),
    )
    expect(mockedGet).toHaveBeenCalledWith(5)
  })

  it('redirects home when the conversation is not found', async () => {
    mockedGet.mockRejectedValue(
      new ApiError(404, 'CONVERSATION_NOT_FOUND', '对话不存在或已被删除'),
    )
    renderApp(['/c/999'])

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/'),
    )
    expect(
      await screen.findByRole('heading', {
        name: '我是 DeepSeek，很高兴见到你！',
      }),
    ).toBeInTheDocument()
  })

  it('shows a stream error event and removes the empty placeholder', async () => {
    const user = userEvent.setup()
    mockedStream.mockImplementation((_input, callbacks) => {
      callbacks.onMeta(metaFor(CONV7))
      callbacks.onError({
        code: 'LLM_RATE_LIMIT',
        message: 'DeepSeek 请求过于频繁，请稍后再试',
      })
      return Promise.resolve()
    })
    renderApp(['/'])
    const textarea = await screen.findByPlaceholderText(
      '给 DeepSeek 发送消息',
    )

    await user.type(textarea, '你好{Enter}')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'DeepSeek 请求过于频繁，请稍后再试',
    )
    expect(screen.queryByTestId('message-assistant')).not.toBeInTheDocument()
    const composer = screen.getByPlaceholderText('给 DeepSeek 发送消息')
    expect(composer).toBeEnabled()
    await user.type(composer, '重试')
    expect(screen.getByRole('button', { name: '发送消息' })).toBeEnabled()
  })

  it('restores the input and refreshes the list on pre-meta failure', async () => {
    const user = userEvent.setup()
    mockedStream.mockRejectedValue(
      new ApiError(500, 'INTERNAL_ERROR', '服务器内部错误，请稍后重试'),
    )
    renderApp(['/'])
    const textarea = await screen.findByPlaceholderText(
      '给 DeepSeek 发送消息',
    )

    await user.type(textarea, '你好{Enter}')

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        '服务器内部错误，请稍后重试',
      ),
    )
    expect(screen.getByPlaceholderText('给 DeepSeek 发送消息')).toHaveValue(
      '你好',
    )
    expect(screen.queryByTestId('message-assistant')).not.toBeInTheDocument()
    expect(screen.getByTestId('message-user')).toHaveTextContent('你好')
    await waitFor(() =>
      expect(mockedList.mock.calls.length).toBeGreaterThanOrEqual(2),
    )
  })

  it('clears the session and redirects to login on 401', async () => {
    const user = userEvent.setup()
    mockedStream.mockRejectedValue(
      new ApiError(401, 'NOT_AUTHENTICATED', '请先登录或登录已过期'),
    )
    renderApp(['/'])
    const textarea = await screen.findByPlaceholderText(
      '给 DeepSeek 发送消息',
    )

    await user.type(textarea, '你好{Enter}')

    expect(
      await screen.findByRole('heading', { name: '欢迎回来' }),
    ).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/login')
  })

  it('keeps partial text when generation is stopped', async () => {
    const user = userEvent.setup()
    let capturedCallbacks: StreamChatCallbacks | undefined
    mockedStream.mockImplementation((_input, callbacks, signal) => {
      capturedCallbacks = callbacks
      return new Promise<void>((_resolve, reject) => {
        signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'))
        })
      })
    })
    renderApp(['/'])
    const textarea = await screen.findByPlaceholderText(
      '给 DeepSeek 发送消息',
    )

    await user.type(textarea, '你好{Enter}')
    await waitFor(() => expect(mockedStream).toHaveBeenCalledTimes(1))

    await act(async () => {
      capturedCallbacks?.onMeta(metaFor(CONV7))
      capturedCallbacks?.onDelta('部分回复')
    })
    expect(await screen.findByText('部分回复')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '停止生成' }))

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: '发送消息' }),
      ).toBeInTheDocument(),
    )
    expect(screen.getByText('部分回复')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('confirms before deleting the active conversation', async () => {
    const user = userEvent.setup()
    mockedList.mockResolvedValue([CONV5])
    mockedGet.mockResolvedValue(CONV5_DETAIL)
    renderApp(['/c/5'])

    const deleteButton = await screen.findByRole('button', {
      name: '删除对话：旧对话',
    })
    await user.click(deleteButton)

    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: '取消' }))
    expect(mockedDelete).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )

    await user.click(deleteButton)
    const confirmDialog = await screen.findByRole('dialog')
    await user.click(
      within(confirmDialog).getByRole('button', { name: '删除' }),
    )

    await waitFor(() => expect(mockedDelete).toHaveBeenCalledWith(5))
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/'),
    )
    expect(
      await screen.findByRole('heading', {
        name: '我是 DeepSeek，很高兴见到你！',
      }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: '旧对话' }),
    ).not.toBeInTheDocument()
  })

  it('shows an error and keeps the item when deletion returns 404', async () => {
    const user = userEvent.setup()
    mockedList.mockResolvedValue([CONV5])
    mockedGet.mockResolvedValue(CONV5_DETAIL)
    mockedDelete.mockRejectedValue(
      new ApiError(404, 'CONVERSATION_NOT_FOUND', '对话不存在或已被删除'),
    )
    renderApp(['/c/5'])

    await user.click(
      await screen.findByRole('button', { name: '删除对话：旧对话' }),
    )
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: '删除' }))

    expect(
      await screen.findByText('对话不存在或已被删除'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '旧对话' })).toBeInTheDocument()
  })

  it('keeps partial assistant text when the stream errors after deltas', async () => {
    const user = userEvent.setup()
    mockedStream.mockImplementation((_input, callbacks) => {
      callbacks.onMeta(metaFor(CONV7))
      callbacks.onDelta('部分回复')
      callbacks.onError({
        code: 'STREAM_INTERRUPTED',
        message: '连接中断，回复可能不完整，请重试',
      })
      return Promise.resolve()
    })
    renderApp(['/'])
    const textarea = await screen.findByPlaceholderText(
      '给 DeepSeek 发送消息',
    )

    await user.type(textarea, '你好{Enter}')

    expect(await screen.findByText('部分回复')).toBeInTheDocument()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '连接中断，回复可能不完整，请重试',
    )
    expect(screen.getAllByTestId('message-assistant')).toHaveLength(1)
  })

  it('clears the session and redirects to login when deletion returns 401', async () => {
    const user = userEvent.setup()
    mockedList.mockResolvedValue([CONV5])
    mockedGet.mockResolvedValue(CONV5_DETAIL)
    mockedDelete.mockRejectedValue(
      new ApiError(401, 'NOT_AUTHENTICATED', '请先登录或登录已过期'),
    )
    renderApp(['/c/5'])

    await user.click(
      await screen.findByRole('button', { name: '删除对话：旧对话' }),
    )
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: '删除' }))

    expect(
      await screen.findByRole('heading', { name: '欢迎回来' }),
    ).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/login')
  })
})
