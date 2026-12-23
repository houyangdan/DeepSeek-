import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { MarkdownContent } from '../components/chat/MarkdownContent'

afterEach(() => {
  vi.restoreAllMocks()
  Object.defineProperty(navigator, 'clipboard', {
    value: undefined,
    configurable: true,
  })
})

describe('MarkdownContent', () => {
  it('renders headings, bold, lists, GFM tables and safe links', () => {
    const { container } = render(
      <MarkdownContent
        content={
          '# 标题\n\n**加粗**\n\n- 第一项\n- 第二项\n\n| 列A | 列B |\n| --- | --- |\n| 值1 | 值2 |\n\n[链接](https://example.com)'
        }
      />,
    )

    expect(screen.getByRole('heading', { name: '标题' })).toBeInTheDocument()
    expect(screen.getByText('加粗').tagName).toBe('STRONG')
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(container.querySelector('table')).not.toBeNull()
    expect(screen.getByText('列A').tagName).toBe('TH')

    const link = screen.getByRole('link', { name: '链接' })
    expect(link).toHaveAttribute('href', 'https://example.com')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link.getAttribute('rel')).toContain('noopener')
    expect(link.getAttribute('rel')).toContain('noreferrer')
  })

  it('does not render raw HTML while keeping markdown formatting', () => {
    const { container } = render(
      <MarkdownContent
        content={
          '<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n**安全内容**'
        }
      />,
    )

    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByText('安全内容').tagName).toBe('STRONG')
  })

  it('renders code blocks with a language label and copy button', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    const { container } = render(
      <MarkdownContent
        content={'```python\nprint("hi")\n```\n\n行内 `npm test`'}
      />,
    )

    expect(screen.getByText('python')).toBeInTheDocument()
    const copyButton = screen.getByRole('button', { name: '复制' })
    fireEvent.click(copyButton)

    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText.mock.calls[0][0]).toContain('print("hi")')
    expect(
      await screen.findByRole('button', { name: '已复制' }),
    ).toBeInTheDocument()

    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(container.textContent).toContain('npm test')
  })

  it('handles empty content without throwing', () => {
    expect(() => render(<MarkdownContent content="" />)).not.toThrow()
  })
})
