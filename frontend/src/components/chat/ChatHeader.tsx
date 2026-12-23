import { Menu } from 'lucide-react'

import type { Meta } from '../../types'

interface ChatHeaderProps {
  onMenuClick(): void
  llmMode: Meta['llm_mode'] | null
  model?: string
  title?: string
}

export function ChatHeader({
  onMenuClick,
  llmMode,
  model,
  title,
}: ChatHeaderProps) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border-soft bg-white px-3 sm:px-4">
      <button
        type="button"
        aria-label="打开侧边栏"
        onClick={onMenuClick}
        className="rounded-lg p-2 text-gray-600 transition-colors hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand md:hidden"
      >
        <Menu size={20} aria-hidden="true" />
      </button>
      <div className="min-w-0 flex-1 truncate text-sm font-medium text-gray-700">
        {title}
      </div>
      {llmMode === 'mock' && (
        <span
          title="在 backend/.env 中配置 DEEPSEEK_API_KEY 并重启后端即可接入真实模型"
          className="shrink-0 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 ring-1 ring-amber-200"
        >
          演示模式 · 未配置 API Key
        </span>
      )}
      {llmMode === 'deepseek' && model && (
        <span className="shrink-0 rounded-full bg-[#eff4ff] px-2.5 py-1 text-xs font-medium text-brand">
          {model}
        </span>
      )}
    </header>
  )
}
