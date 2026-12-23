import { BrandMark } from './BrandMark'

export function FullPageLoader() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex h-full min-h-screen flex-col items-center justify-center gap-4 bg-white"
    >
      <BrandMark size={48} />
      <div
        aria-hidden="true"
        className="h-6 w-6 animate-spin rounded-full border-2 border-brand border-t-transparent"
      />
      <p className="text-sm text-gray-500">正在加载…</p>
    </div>
  )
}
