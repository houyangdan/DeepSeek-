import { Link } from 'react-router'

export function NotFoundPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-white px-4 text-center">
      <p className="text-6xl font-bold text-brand">404</p>
      <h1 className="text-xl font-semibold text-gray-900">页面不存在</h1>
      <p className="text-sm text-gray-500">你访问的页面不存在或已被移动。</p>
      <Link
        to="/"
        className="mt-2 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
      >
        返回首页
      </Link>
    </main>
  )
}
