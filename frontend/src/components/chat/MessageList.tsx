import { useEffect, useRef, useState } from 'react'
import { ArrowDown } from 'lucide-react'

import type { ChatMessageUI } from '../../types'
import { MessageItem } from './MessageItem'

interface MessageListProps {
  messages: ChatMessageUI[]
  streamingKey: string | null
  errorMessage?: string | null
}

const BOTTOM_THRESHOLD = 80

export function MessageList({
  messages,
  streamingKey,
  errorMessage,
}: MessageListProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const atBottomRef = useRef(true)
  const previousLastUserKeyRef = useRef<string | null>(null)
  const [showScrollButton, setShowScrollButton] = useState(false)

  const scrollToBottom = () => {
    const element = containerRef.current
    if (element) {
      element.scrollTop = element.scrollHeight
    }
    atBottomRef.current = true
    setShowScrollButton(false)
  }

  const handleScroll = () => {
    const element = containerRef.current
    if (!element) {
      return
    }
    const atBottom =
      element.scrollHeight - element.scrollTop - element.clientHeight <
      BOTTOM_THRESHOLD
    atBottomRef.current = atBottom
    setShowScrollButton(!atBottom)
  }

  useEffect(() => {
    const element = containerRef.current
    if (!element) {
      return
    }
    const lastUserMessage = [...messages]
      .reverse()
      .find((message) => message.role === 'user')
    const lastUserKey = lastUserMessage?.key ?? null
    const isNewUserMessage =
      lastUserKey !== null && lastUserKey !== previousLastUserKeyRef.current
    previousLastUserKeyRef.current = lastUserKey

    if (atBottomRef.current || isNewUserMessage) {
      element.scrollTop = element.scrollHeight
    }
  }, [messages, streamingKey])

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto"
      >
        <div className="mx-auto max-w-3xl space-y-6 px-4 py-6">
          {messages.map((message) => (
            <MessageItem
              key={message.key}
              message={message}
              isStreaming={message.key === streamingKey}
            />
          ))}
          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {errorMessage}
            </div>
          )}
        </div>
      </div>
      {showScrollButton && (
        <button
          type="button"
          aria-label="回到底部"
          onClick={scrollToBottom}
          className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full border border-border-soft bg-white p-2 text-gray-600 shadow-md transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          <ArrowDown size={18} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
