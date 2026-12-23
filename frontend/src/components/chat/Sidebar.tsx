import { useEffect } from 'react'
import { LogOut, Plus, Trash2 } from 'lucide-react'

import type { Conversation, User } from '../../types'
import { cn } from '../../lib/cn'
import { BrandMark } from '../BrandMark'

interface SidebarProps {
  open: boolean
  onClose(): void
  conversations: Conversation[]
  listLoading: boolean
  listError: string | null
  activeId: number | null
  onSelect(id: number): void
  onNewChat(): void
  onDeleteRequest(conv: Conversation): void
  onRetryList(): void
  user: User
  onLogout(): void
}

export function Sidebar({
  open,
  onClose,
  conversations,
  listLoading,
  listError,
  activeId,
  onSelect,
  onNewChat,
  onDeleteRequest,
  onRetryList,
  user,
  onLogout,
}: SidebarProps) {
  const avatar = user.username.charAt(0).toUpperCase() || '?'

  useEffect(() => {
    if (!open) {
      return
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('[role="dialog"]')) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  return (
    <>
      {open && (
        <div
          data-testid="sidebar-overlay"
          className="fixed inset-0 z-30 bg-black/30 md:hidden"
          onClick={onClose}
        />
      )}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-[260px] shrink-0 flex-col border-r border-border-soft bg-sidebar transition-transform duration-200 md:static md:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-14 shrink-0 items-center gap-2.5 px-4">
          <BrandMark size={28} />
          <span className="text-lg font-semibold text-gray-900">DeepSeek</span>
        </div>

        <div className="px-3 pb-3">
          <button
            type="button"
            onClick={onNewChat}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-3 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
          >
            <Plus size={16} aria-hidden="true" />
            开启新对话
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
          {listLoading ? (
            <p className="px-3 py-6 text-center text-sm text-gray-400">
              加载中…
            </p>
          ) : listError ? (
            <div className="px-3 py-6 text-center text-sm text-red-600">
              <p>{listError}</p>
              <button
                type="button"
                onClick={onRetryList}
                className="mt-2 rounded-lg border border-border-soft bg-white px-3 py-1.5 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                重试
              </button>
            </div>
          ) : conversations.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-gray-400">
              还没有对话
            </p>
          ) : (
            <ul className="space-y-1">
              {conversations.map((conversation) => {
                const isActive = activeId === conversation.id
                return (
                  <li key={conversation.id}>
                    <div className="group relative flex items-center">
                      <button
                        type="button"
                        onClick={() => onSelect(conversation.id)}
                        aria-current={isActive ? 'true' : undefined}
                        className={cn(
                          'w-full truncate rounded-lg px-3 py-2 pr-9 text-left text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand',
                          isActive
                            ? 'bg-[#eff4ff] font-medium text-brand'
                            : 'text-gray-700 hover:bg-gray-100',
                        )}
                      >
                        <span className="block truncate">
                          {conversation.title}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`删除对话：${conversation.title}`}
                        onClick={(event) => {
                          event.stopPropagation()
                          onDeleteRequest(conversation)
                        }}
                        className="absolute right-1 rounded-md p-1.5 text-gray-400 opacity-100 transition-opacity hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-brand md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100"
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <div className="shrink-0 border-t border-border-soft p-3">
          <div className="flex items-center gap-2.5">
            <div
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand/10 text-sm font-semibold text-brand"
            >
              {avatar}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-gray-900">
                {user.username}
              </p>
              <p className="truncate text-xs text-gray-500">{user.email}</p>
            </div>
            <button
              type="button"
              aria-label="退出登录"
              title="退出登录"
              onClick={onLogout}
              className="rounded-lg p-2 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              <LogOut size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>
    </>
  )
}
