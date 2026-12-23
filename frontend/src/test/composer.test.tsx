import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { Composer } from '../components/chat/Composer'

function renderComposer(props: Partial<Parameters<typeof Composer>[0]> = {}) {
  const onSend = vi.fn()
  const onStop = vi.fn()
  const onChange = vi.fn()
  const utils = render(
    <Composer
      value=""
      onChange={onChange}
      onSend={onSend}
      onStop={onStop}
      isStreaming={false}
      {...props}
    />,
  )
  return { ...utils, onSend, onStop, onChange }
}

describe('Composer', () => {
  it('disables send for empty or whitespace input and sends with content', () => {
    const onSend = vi.fn()
    const onChange = vi.fn()
    const { rerender } = renderComposer({
      value: '   ',
      onSend,
      onChange,
    })

    const textarea = screen.getByPlaceholderText('给 DeepSeek 发送消息')
    expect(textarea).toHaveAttribute('maxlength', '8000')
    expect(screen.getByRole('button', { name: '发送消息' })).toBeDisabled()

    rerender(
      <Composer
        value="你好"
        onChange={onChange}
        onSend={onSend}
        onStop={vi.fn()}
        isStreaming={false}
      />,
    )
    const sendButton = screen.getByRole('button', { name: '发送消息' })
    expect(sendButton).toBeEnabled()
    fireEvent.click(sendButton)
    expect(onSend).toHaveBeenCalledTimes(1)
    expect(screen.getByText('内容由 AI 生成，请仔细甄别')).toBeInTheDocument()
  })

  it('sends on Enter and ignores Shift+Enter, composing Enter and keyCode 229', () => {
    const onSend = vi.fn()
    renderComposer({ value: '你好', onSend })
    const textarea = screen.getByPlaceholderText('给 DeepSeek 发送消息')

    fireEvent.keyDown(textarea, { key: 'Enter' })
    expect(onSend).toHaveBeenCalledTimes(1)

    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: true })
    fireEvent.keyDown(textarea, { key: 'Enter', isComposing: true })
    fireEvent.keyDown(textarea, { key: 'Enter', keyCode: 229 })
    expect(onSend).toHaveBeenCalledTimes(1)
  })

  it('shows a stop button while streaming without showing send', () => {
    const onSend = vi.fn()
    const onStop = vi.fn()
    renderComposer({ value: '你好', isStreaming: true, onSend, onStop })

    expect(
      screen.queryByRole('button', { name: '发送消息' }),
    ).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '停止生成' }))
    expect(onStop).toHaveBeenCalledTimes(1)
    expect(onSend).not.toHaveBeenCalled()
  })

  it('disables textarea and button when disabled', () => {
    renderComposer({ value: '你好', disabled: true })

    expect(screen.getByPlaceholderText('给 DeepSeek 发送消息')).toBeDisabled()
    expect(screen.getByRole('button', { name: '发送消息' })).toBeDisabled()
  })

  it('shows the character count near the limit', () => {
    renderComposer({ value: 'a'.repeat(7000) })

    const count = screen.getByText(/7000/)
    expect(count).toHaveTextContent('7000 / 8000')
  })
})
