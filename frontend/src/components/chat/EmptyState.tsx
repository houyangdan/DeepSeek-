import { Code2, Lightbulb, PenLine } from 'lucide-react'

import { BrandMark } from '../BrandMark'

interface EmptyStateProps {
  onPick(prompt: string): void
}

const SUGGESTIONS = [
  {
    icon: Code2,
    label: '编程',
    summary: '帮我写一个判断字符串是否为回文的 Python 函数',
    prompt: '帮我写一个 Python 函数，判断字符串是否为回文',
  },
  {
    icon: Lightbulb,
    label: '概念解释',
    summary: '通俗解释 JWT 与 HttpOnly Cookie',
    prompt: '用通俗的话解释什么是 JWT，以及它为什么适合放在 HttpOnly Cookie 里',
  },
  {
    icon: PenLine,
    label: '写作',
    summary: '写一段技术社区自我介绍',
    prompt: '帮我写一段简洁的自我介绍，适合用在技术社区',
  },
]

export function EmptyState({ onPick }: EmptyStateProps) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-4 py-10 text-center">
      <BrandMark size={56} />
      <h2 className="mt-4 text-2xl font-semibold text-gray-900">
        我是 DeepSeek，很高兴见到你！
      </h2>
      <p className="mt-2 max-w-xl text-sm text-gray-500">
        我可以帮你写代码、写作、学习与解答问题，请把你的任务交给我吧
      </p>
      <div className="mt-8 grid w-full max-w-3xl gap-3 sm:grid-cols-3">
        {SUGGESTIONS.map(({ icon: Icon, label, summary, prompt }) => (
          <button
            key={label}
            type="button"
            onClick={() => onPick(prompt)}
            className="flex flex-col items-start gap-2 rounded-2xl border border-border-soft bg-white p-4 text-left transition-colors hover:border-brand/40 hover:bg-[#f5f7ff] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            <span className="flex items-center gap-2 text-sm font-medium text-gray-900">
              <Icon size={18} className="text-brand" aria-hidden="true" />
              {label}
            </span>
            <span className="text-xs leading-5 text-gray-500">{summary}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
