import { useEffect, useRef, type KeyboardEvent, type RefObject } from 'react'
import { ArrowUp, Square } from 'lucide-react'

interface ComposerProps {
  value: string
  onChange(value: string): void
  onSend(): void
  onStop(): void
  isStreaming: boolean
  disabled?: boolean
  inputRef?: RefObject<HTMLTextAreaElement | null>
}

const MAX_LENGTH = 8000
const COUNT_THRESHOLD = 7000
const MAX_HEIGHT = 200

export function Composer({
  value,
  onChange,
  onSend,
  onStop,
  isStreaming,
  disabled = false,
  inputRef,
}: ComposerProps) {
  const internalRef = useRef<HTMLTextAreaElement | null>(null)
  const textareaRef = inputRef ?? internalRef

  useEffect(() => {
    const element = textareaRef.current
    if (!element) {
      return
    }
    element.style.height = 'auto'
    element.style.height = `${Math.min(element.scrollHeight, MAX_HEIGHT)}px`
  }, [value, textareaRef])

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing &&
      event.keyCode !== 229
    ) {
      event.preventDefault()
      if (value.trim() && !isStreaming && !disabled) {
        onSend()
      }
    }
  }

  return (
    <div className="shrink-0 border-t border-border-soft bg-white px-4 pb-3 pt-4">
      <div className="mx-auto max-w-3xl">
        <div className="rounded-[24px] border border-border-soft bg-white px-4 py-3 shadow-sm transition-colors focus-within:border-brand/50 focus-within:ring-2 focus-within:ring-brand/10">
          <textarea
            ref={textareaRef}
            rows={1}
            maxLength={MAX_LENGTH}
            value={value}
            disabled={disabled}
            placeholder="给 DeepSeek 发送消息"
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={handleKeyDown}
            className="max-h-[200px] w-full resize-none bg-transparent text-sm leading-6 text-gray-900 outline-none placeholder:text-gray-400 disabled:cursor-not-allowed"
          />
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-xs text-gray-400">
              {value.length >= COUNT_THRESHOLD
                ? `${value.length} / ${MAX_LENGTH}`
                : ''}
            </span>
            {isStreaming ? (
              <button
                type="button"
                aria-label="停止生成"
                onClick={onStop}
                disabled={disabled}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-gray-900 text-white transition-colors hover:bg-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Square size={14} fill="currentColor" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                aria-label="发送消息"
                onClick={onSend}
                disabled={disabled || !value.trim()}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-brand text-white transition-colors hover:bg-brand-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400"
              >
                <ArrowUp size={18} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        <p className="mt-2 text-center text-xs text-gray-400">
          内容由 AI 生成，请仔细甄别
        </p>
      </div>
    </div>
  )
}
