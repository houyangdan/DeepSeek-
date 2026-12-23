import type { ChatMessageUI } from '../../types'
import { BrandMark } from '../BrandMark'
import { MarkdownContent } from './MarkdownContent'

interface MessageItemProps {
  message: ChatMessageUI
  isStreaming: boolean
}

export function MessageItem({ message, isStreaming }: MessageItemProps) {
  if (message.role === 'user') {
    return (
      <div data-testid="message-user" className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-[#eff4ff] px-4 py-2.5 text-sm leading-7 text-gray-900 sm:text-[15px]">
          {message.content}
        </div>
      </div>
    )
  }

  return (
    <div data-testid="message-assistant" className="flex items-start gap-3">
      <div className="mt-0.5 shrink-0">
        <BrandMark size={28} />
      </div>
      <div className="min-w-0 flex-1 text-sm leading-7 text-gray-800 sm:text-[15px]">
        {isStreaming && message.content === '' ? (
          <span className="inline-flex items-center gap-2 text-gray-500">
            <span>正在思考</span>
            <span className="typing-dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
          </span>
        ) : (
          <>
            <MarkdownContent content={message.content} />
            {isStreaming && message.content !== '' && (
              <span className="stream-cursor" aria-hidden="true" />
            )}
          </>
        )}
      </div>
    </div>
  )
}
