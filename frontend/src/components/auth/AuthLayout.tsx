import type { ReactNode } from 'react'

import { BrandMark } from '../BrandMark'

interface AuthLayoutProps {
  title: string
  subtitle?: string
  children: ReactNode
  footer?: ReactNode
}

const FEATURES = [
  '深度思考，流畅对话',
  '历史会话，随时继续',
  '安全登录，数据隔离',
]

export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: AuthLayoutProps) {
  return (
    <div className="min-h-screen bg-white lg:grid lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-[#4d6bfe] via-[#3f5ae8] to-[#1d3fbf] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-20 top-16 h-64 w-64 rounded-full bg-white/10 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 bottom-10 h-72 w-72 rounded-full bg-sky-300/20 blur-3xl"
        />
        <div className="relative flex items-center gap-3">
          <BrandMark size={40} />
          <span className="text-2xl font-semibold tracking-tight">
            DeepSeek
          </span>
        </div>
        <div className="relative max-w-md">
          <p className="text-4xl font-semibold leading-tight">探索未至之境</p>
          <ul className="mt-8 space-y-3 text-blue-100">
            {FEATURES.map((feature) => (
              <li key={feature} className="flex items-center gap-2 text-base">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-white/80"
                />
                {feature}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-sm text-blue-100/80">
          DeepSeek 风格 AI 聊天助手
        </p>
      </aside>

      <main className="flex min-h-screen items-center justify-center px-4 py-10 sm:px-6">
        <div className="w-full max-w-md">
          <div className="mb-8 text-center lg:hidden">
            <div className="inline-flex items-center gap-2">
              <BrandMark size={32} />
              <span className="text-xl font-semibold text-gray-900">
                DeepSeek
              </span>
            </div>
          </div>
          <div className="rounded-2xl border border-border-soft bg-white p-6 shadow-sm sm:p-8">
            <h1 className="text-2xl font-semibold text-gray-900">{title}</h1>
            {subtitle && (
              <p className="mt-2 text-sm text-gray-500">{subtitle}</p>
            )}
            <div className="mt-6">{children}</div>
          </div>
          {footer && (
            <div className="mt-6 text-center text-sm text-gray-500">
              {footer}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
