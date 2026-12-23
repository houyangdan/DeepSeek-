import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { Sidebar } from '../components/chat/Sidebar'
import type { Conversation, User } from '../types'

const CONVERSATIONS: Conversation[] = [
  {
    id: 1,
    title: '会话一',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 2,
    title: '会话二',
    created_at: '2026-01-02T00:00:00Z',
    updated_at: '2026-01-02T00:00:00Z',
  },
]

const USER: User = {
  id: 9,
  email: 'alice@example.com',
  username: 'alice',
  created_at: '2026-01-01T00:00:00Z',
}

function renderSidebar(props: Partial<Parameters<typeof Sidebar>[0]> = {}) {
  const handlers = {
    onClose: vi.fn(),
    onSelect: vi.fn(),
    onNewChat: vi.fn(),
    onDeleteRequest: vi.fn(),
    onRetryList: vi.fn(),
    onLogout: vi.fn(),
  }
  const utils = render(
    <Sidebar
      open
      conversations={CONVERSATIONS}
      listLoading={false}
      listError={null}
      activeId={1}
      user={USER}
      {...handlers}
      {...props}
    />,
  )
  return { ...utils, ...handlers }
}

describe('Sidebar', () => {
  it('shows the brand and opens a new chat', async () => {
    const user = userEvent.setup()
    const { onNewChat } = renderSidebar()

    expect(screen.getByText('DeepSeek')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '开启新对话' }))
    expect(onNewChat).toHaveBeenCalledTimes(1)
  })

  it('selects and requests deletion without triggering selection', async () => {
    const user = userEvent.setup()
    const { onSelect, onDeleteRequest } = renderSidebar()

    const first = screen.getByRole('button', { name: '会话一' })
    expect(first).toHaveAttribute('aria-current', 'true')
    expect(
      screen.getByRole('button', { name: '会话二' }),
    ).not.toHaveAttribute('aria-current')

    await user.click(first)
    expect(onSelect).toHaveBeenCalledWith(1)

    await user.click(
      screen.getByRole('button', { name: '删除对话：会话一' }),
    )
    expect(onDeleteRequest).toHaveBeenCalledWith(CONVERSATIONS[0])
    expect(onSelect).toHaveBeenCalledTimes(1)
  })

  it('shows loading state instead of empty state', () => {
    renderSidebar({ listLoading: true, conversations: [] })

    expect(screen.getByText('加载中…')).toBeInTheDocument()
    expect(screen.queryByText('还没有对话')).not.toBeInTheDocument()
  })

  it('shows empty state when there are no conversations', () => {
    renderSidebar({ conversations: [] })

    expect(screen.getByText('还没有对话')).toBeInTheDocument()
  })

  it('shows list errors with a retry button', async () => {
    const user = userEvent.setup()
    const { onRetryList } = renderSidebar({ listError: '加载失败' })

    expect(screen.getByText('加载失败')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '重试' }))
    expect(onRetryList).toHaveBeenCalledTimes(1)
  })

  it('shows user info and logs out', async () => {
    const user = userEvent.setup()
    const { onLogout } = renderSidebar()

    expect(screen.getByText('A')).toBeInTheDocument()
    expect(screen.getByText('alice')).toBeInTheDocument()
    expect(screen.getByText('alice@example.com')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '退出登录' }))
    expect(onLogout).toHaveBeenCalledTimes(1)
  })

  it('closes from the mobile overlay only when open', () => {
    const { onClose, unmount } = renderSidebar({ open: true })
    fireEvent.click(screen.getByTestId('sidebar-overlay'))
    expect(onClose).toHaveBeenCalledTimes(1)
    unmount()

    renderSidebar({ open: false })
    expect(screen.queryByTestId('sidebar-overlay')).not.toBeInTheDocument()
  })

  it('closes on Escape when open and ignores Escape when closed', () => {
    const { onClose, unmount } = renderSidebar({ open: true })
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    unmount()

    const closed = renderSidebar({ open: false })
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(closed.onClose).not.toHaveBeenCalled()
  })
})
