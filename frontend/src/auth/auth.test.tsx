import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchMe, login, register } from '../api/auth'
import { ApiError } from '../api/client'
import { renderApp } from '../test/helpers'

vi.mock('../api/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  fetchMe: vi.fn(),
}))

const TEST_USER = {
  id: 1,
  email: 'user@example.com',
  username: 'user',
  created_at: '2026-01-01T00:00:00Z',
}

const mockedFetchMe = vi.mocked(fetchMe)
const mockedLogin = vi.mocked(login)
const mockedRegister = vi.mocked(register)

beforeEach(() => {
  vi.clearAllMocks()
  mockedFetchMe.mockRejectedValue(
    new ApiError(401, 'NOT_AUTHENTICATED', '请先登录'),
  )
})

describe('route guards', () => {
  it('redirects unauthenticated visitors from root to login', async () => {
    renderApp(['/'])

    expect(
      await screen.findByRole('heading', { name: '欢迎回来' }),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent('/login')
    })
  })

  it('redirects authenticated visitors away from login to chat', async () => {
    mockedFetchMe.mockResolvedValue(TEST_USER)

    renderApp(['/login'])

    expect(
      await screen.findByText('我是 DeepSeek，很高兴见到你！'),
    ).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/')
  })
})

describe('login page', () => {
  it('blocks submission when validation fails', async () => {
    const user = userEvent.setup()
    renderApp(['/login'])
    await screen.findByRole('heading', { name: '欢迎回来' })

    await user.click(screen.getByRole('button', { name: '登录' }))

    expect(screen.getByText('请输入邮箱')).toBeInTheDocument()
    expect(screen.getByText('请输入密码')).toBeInTheDocument()
    expect(mockedLogin).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText('邮箱'), 'abc')
    await user.type(screen.getByLabelText('密码'), '123')
    await user.click(screen.getByRole('button', { name: '登录' }))

    expect(screen.getByText('请输入有效的邮箱地址')).toBeInTheDocument()
    expect(mockedLogin).not.toHaveBeenCalled()
  })

  it('returns to the protected route after successful login', async () => {
    const user = userEvent.setup()
    mockedLogin.mockResolvedValue(TEST_USER)
    renderApp(['/'])
    await screen.findByRole('heading', { name: '欢迎回来' })

    await user.type(screen.getByLabelText('邮箱'), 'user@example.com')
    await user.type(screen.getByLabelText('密码'), 'password123')
    await user.click(screen.getByRole('button', { name: '登录' }))

    expect(
      await screen.findByText('我是 DeepSeek，很高兴见到你！'),
    ).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/')
    expect(mockedLogin).toHaveBeenCalledWith({
      email: 'user@example.com',
      password: 'password123',
    })
  })

  it('shows the server error message when login fails', async () => {
    const user = userEvent.setup()
    mockedLogin.mockRejectedValue(
      new ApiError(401, 'INVALID_CREDENTIALS', '邮箱或密码错误'),
    )
    renderApp(['/login'])
    await screen.findByRole('heading', { name: '欢迎回来' })

    await user.type(screen.getByLabelText('邮箱'), 'user@example.com')
    await user.type(screen.getByLabelText('密码'), 'password123')
    await user.click(screen.getByRole('button', { name: '登录' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('邮箱或密码错误')
    expect(screen.getByRole('button', { name: '登录' })).toBeEnabled()
  })

  it('disables the submit button while login is pending', async () => {
    const user = userEvent.setup()
    mockedLogin.mockReturnValue(new Promise(() => {}))
    renderApp(['/login'])
    await screen.findByRole('heading', { name: '欢迎回来' })

    await user.type(screen.getByLabelText('邮箱'), 'user@example.com')
    await user.type(screen.getByLabelText('密码'), 'password123')
    await user.click(screen.getByRole('button', { name: '登录' }))

    const pendingButton = await screen.findByRole('button', {
      name: '登录中…',
    })
    expect(pendingButton).toBeDisabled()
  })
})

describe('register page', () => {
  it('shows mismatch error and does not submit mismatched passwords', async () => {
    const user = userEvent.setup()
    renderApp(['/register'])
    await screen.findByRole('heading', { name: '创建账号' })

    await user.type(screen.getByLabelText('用户名'), 'alice')
    await user.type(screen.getByLabelText('邮箱'), 'alice@example.com')
    await user.type(screen.getByLabelText('密码'), 'password123')
    await user.type(screen.getByLabelText('确认密码'), 'password456')
    await user.click(screen.getByRole('button', { name: '注册' }))

    expect(
      await screen.findByText('两次输入的密码不一致'),
    ).toBeInTheDocument()
    expect(mockedRegister).not.toHaveBeenCalled()
  })

  it('trims fields and submits registration', async () => {
    const user = userEvent.setup()
    mockedRegister.mockResolvedValue(TEST_USER)
    renderApp(['/register'])
    await screen.findByRole('heading', { name: '创建账号' })

    await user.type(screen.getByLabelText('用户名'), '  alice  ')
    await user.type(screen.getByLabelText('邮箱'), ' Alice@Example.com ')
    await user.type(screen.getByLabelText('密码'), 'password123')
    await user.type(screen.getByLabelText('确认密码'), 'password123')
    await user.click(screen.getByRole('button', { name: '注册' }))

    await waitFor(() => {
      expect(mockedRegister).toHaveBeenCalledWith({
        username: 'alice',
        email: 'Alice@Example.com',
        password: 'password123',
      })
    })
    expect(
      await screen.findByText('我是 DeepSeek，很高兴见到你！'),
    ).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/')
  })

  it('shows server errors from registration', async () => {
    const user = userEvent.setup()
    mockedRegister.mockRejectedValue(
      new ApiError(409, 'EMAIL_TAKEN', '该邮箱已被注册'),
    )
    renderApp(['/register'])
    await screen.findByRole('heading', { name: '创建账号' })

    await user.type(screen.getByLabelText('用户名'), 'alice')
    await user.type(screen.getByLabelText('邮箱'), 'alice@example.com')
    await user.type(screen.getByLabelText('密码'), 'password123')
    await user.type(screen.getByLabelText('确认密码'), 'password123')
    await user.click(screen.getByRole('button', { name: '注册' }))

    expect(await screen.findByText('该邮箱已被注册')).toBeInTheDocument()
  })
})

describe('not found page', () => {
  it('renders the not found page with a home link', async () => {
    renderApp(['/nope'])

    expect(await screen.findByText('页面不存在')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '返回首页' })).toHaveAttribute(
      'href',
      '/',
    )
  })
})
