import { describe, expect, it, vi } from 'vitest'

import { createSseParser } from './sse'

describe('createSseParser', () => {
  it('parses multiple events in a single chunk', () => {
    const onEvent = vi.fn()
    const parser = createSseParser(onEvent)

    parser.push(
      'event: meta\ndata: {"a":1}\n\nevent: delta\ndata: {"content":"你"}\n\n',
    )

    expect(onEvent).toHaveBeenNthCalledWith(1, 'meta', { a: 1 })
    expect(onEvent).toHaveBeenNthCalledWith(2, 'delta', { content: '你' })
    expect(onEvent).toHaveBeenCalledTimes(2)
  })

  it('handles every possible split point with CRLF and Chinese text', () => {
    const text =
      'event: meta\r\ndata: {"title":"你好，世界"}\r\n\r\n' +
      'event: delta\r\ndata: {"content":"流式回复"}\r\n\r\n'

    for (let index = 0; index <= text.length; index += 1) {
      const onEvent = vi.fn()
      const parser = createSseParser(onEvent)
      parser.push(text.slice(0, index))
      parser.push(text.slice(index))

      expect(onEvent).toHaveBeenNthCalledWith(1, 'meta', {
        title: '你好，世界',
      })
      expect(onEvent).toHaveBeenNthCalledWith(2, 'delta', {
        content: '流式回复',
      })
      expect(onEvent).toHaveBeenCalledTimes(2)
    }
  })

  it('joins multiple data lines with a newline before parsing JSON', () => {
    const onEvent = vi.fn()
    const parser = createSseParser(onEvent)

    parser.push('data: {"a":\ndata: 1}\n\n')

    expect(onEvent).toHaveBeenCalledWith('message', { a: 1 })
  })

  it('skips invalid JSON and still emits later events', () => {
    const onEvent = vi.fn()
    const parser = createSseParser(onEvent)

    parser.push(
      'event: delta\ndata: {oops\n\nevent: delta\ndata: {"content":"ok"}\n\n',
    )

    expect(onEvent).toHaveBeenCalledTimes(1)
    expect(onEvent).toHaveBeenCalledWith('delta', { content: 'ok' })
  })

  it('ignores comments and blocks without data, defaulting event to message', () => {
    const onEvent = vi.fn()
    const parser = createSseParser(onEvent)

    parser.push(': keep-alive\n\nevent: ping\n\ndata: {"ok":true}\n\n')

    expect(onEvent).toHaveBeenCalledTimes(1)
    expect(onEvent).toHaveBeenCalledWith('message', { ok: true })
  })

  it('flushes a residual event without a trailing blank line', () => {
    const onEvent = vi.fn()
    const parser = createSseParser(onEvent)

    parser.push('event: done\ndata: {"ok":true}')
    expect(onEvent).not.toHaveBeenCalled()

    parser.flush()
    expect(onEvent).toHaveBeenCalledWith('done', { ok: true })
  })
})
