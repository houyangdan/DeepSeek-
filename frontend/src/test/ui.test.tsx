import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { BrandMark } from '../components/BrandMark'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import {
  ToastProvider,
  useToast,
  type ToastType,
} from '../components/ui/Toast'
import { cn } from '../lib/cn'

afterEach(() => {
  vi.useRealTimers()
})

function ToastDemo() {
  const { showToast } = useToast()
  return (
    <button
      type="button"
      onClick={() => showToast('保存成功', 'success')}
    >
      触发提示
    </button>
  )
}

function renderDialog(props: Partial<Parameters<typeof ConfirmDialog>[0]> = {}) {
  const onConfirm = vi.fn()
  const onCancel = vi.fn()
  render(
    <ConfirmDialog
      open
      title="删除对话？"
      description="删除后将无法恢复"
      confirmLabel="删除"
      cancelLabel="取消"
      onConfirm={onConfirm}
      onCancel={onCancel}
      {...props}
    />,
  )
  return { onConfirm, onCancel }
}

describe('cn', () => {
  it('filters falsy values and joins remaining strings', () => {
    expect(cn('a', false, null, undefined, 'b')).toBe('a b')
  })
})

describe('Toast', () => {
  it('shows a toast and auto-dismisses it after about 3 seconds', () => {
    vi.useFakeTimers()
    render(
      <ToastProvider>
        <ToastDemo />
      </ToastProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: '触发提示' }))
    expect(screen.getByText('保存成功')).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(3100)
    })
    expect(screen.queryByText('保存成功')).not.toBeInTheDocument()
  })

  it('uses role alert for error toasts and allows manual close', () => {
    function ErrorDemo() {
      const { showToast } = useToast()
      const type: ToastType = 'error'
      return (
        <button
          type="button"
          onClick={() => showToast('出错了', type)}
        >
          触发错误
        </button>
      )
    }

    render(
      <ToastProvider>
        <ErrorDemo />
      </ToastProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: '触发错误' }))

    expect(screen.getByRole('alert')).toHaveTextContent('出错了')

    fireEvent.click(screen.getByRole('button', { name: '关闭提示' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('ConfirmDialog', () => {
  it('renders an accessible modal and handles confirm, cancel and Escape', () => {
    const { onConfirm, onCancel } = renderDialog()

    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveAccessibleName('删除对话？')
    expect(dialog).toHaveAccessibleDescription('删除后将无法恢复')

    fireEvent.click(screen.getByRole('button', { name: '删除' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(onCancel).toHaveBeenCalledTimes(1)

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onCancel).toHaveBeenCalledTimes(2)
  })

  it('disables buttons and ignores Escape while loading', () => {
    const { onConfirm, onCancel } = renderDialog({ loading: true })

    expect(screen.getByRole('button', { name: '删除' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '取消' })).toBeDisabled()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onConfirm).not.toHaveBeenCalled()
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('does not render when closed', () => {
    render(
      <ConfirmDialog
        open={false}
        title="删除对话？"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('BrandMark', () => {
  it('renders a decorative svg marked aria-hidden', () => {
    const { container } = render(<BrandMark />)
    const svg = container.querySelector('svg')
    expect(svg).not.toBeNull()
    expect(svg).toHaveAttribute('aria-hidden', 'true')
  })
})
