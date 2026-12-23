import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { MessageList } from '../components/chat/MessageList'
import type { ChatMessageUI } from '../types'

function setScrollMetrics(
  element: HTMLElement,
  metrics: { scrollHeight: number; clientHeight: number; scrollTop: number },
) {
  Object.defineProperty(element, 'scrollHeight', {
    value: metrics.scrollHeight,
    configurable: true,
  })
  Object.defineProperty(element, 'clientHeight', {
    value: metrics.clientHeight,
    configurable: true,
  })
  Object.defineProperty(element, 'scrollTop', {
    value: metrics.scrollTop,
    writable: true,
    configurable: true,
  })
}

describe('MessageList', () => {
  it('forces scroll to bottom when a new user message is sent after scrolling up', () => {
    const baseMessages: ChatMessageUI[] = [
      {
        key: 'db-1',
        id: 1,
        role: 'assistant',
        content: '旧回复',
        createdAt: '2026-01-01T00:00:00Z',
      },
    ]
    const { container, rerender } = render(
      <MessageList messages={baseMessages} streamingKey={null} />,
    )
    const scroller = container.querySelector('.overflow-y-auto') as HTMLElement
    setScrollMetrics(scroller, {
      scrollHeight: 1000,
      clientHeight: 400,
      scrollTop: 100,
    })
    fireEvent.scroll(scroller)
    expect(
      screen.getByRole('button', { name: '回到底部' }),
    ).toBeInTheDocument()

    rerender(
      <MessageList
        messages={[
          ...baseMessages,
          {
            key: 'local-user-2',
            id: null,
            role: 'user',
            content: '新问题',
            createdAt: '2026-01-01T00:00:01Z',
          },
          {
            key: 'local-assistant-2',
            id: null,
            role: 'assistant',
            content: '',
            createdAt: null,
            status: 'streaming',
          },
        ]}
        streamingKey="local-assistant-2"
      />,
    )

    expect(scroller.scrollTop).toBe(1000)
  })
})
