import { useState, type FormEvent } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Link, useNavigate } from 'react-router'

import { ApiError } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { AuthLayout } from '../components/auth/AuthLayout'
import { FormField } from '../components/auth/FormField'
import {
  hasErrors,
  validateRegisterForm,
  type RegisterFormErrors,
} from '../lib/validation'

export function RegisterPage() {
  const { register } = useAuth()
  const navigate = useNavigate()

  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [errors, setErrors] = useState<RegisterFormErrors>({})
  const [serverError, setServerError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) {
      return
    }

    const nextErrors = validateRegisterForm({
      username,
      email,
      password,
      confirmPassword,
    })
    setErrors(nextErrors)
    if (hasErrors(nextErrors)) {
      return
    }

    setServerError(null)
    setSubmitting(true)
    try {
      await register({
        username: username.trim(),
        email: email.trim(),
        password,
      })
      navigate('/', { replace: true })
    } catch (error) {
      setServerError(
        error instanceof ApiError ? error.message : '注册失败，请稍后重试',
      )
    } finally {
      setSubmitting(false)
    }
  }

  const renderVisibilityButton = (
    visible: boolean,
    toggle: () => void,
  ) => (
    <button
      type="button"
      aria-label={visible ? '隐藏密码' : '显示密码'}
      onClick={toggle}
      className="rounded p-0.5 text-gray-400 transition-colors hover:text-gray-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
    >
      {visible ? (
        <EyeOff size={18} aria-hidden="true" />
      ) : (
        <Eye size={18} aria-hidden="true" />
      )}
    </button>
  )

  return (
    <AuthLayout
      title="创建账号"
      subtitle="注册 DeepSeek，开启你的智能对话"
      footer={
        <>
          已有账号？
          <Link
            to="/login"
            className="ml-1 font-medium text-brand hover:text-brand-hover"
          >
            立即登录
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {serverError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {serverError}
          </div>
        )}
        <FormField
          id="username"
          label="用户名"
          value={username}
          onChange={setUsername}
          error={errors.username}
          placeholder="2–24 位中文、字母、数字或下划线"
          autoComplete="username"
          disabled={submitting}
        />
        <FormField
          id="email"
          label="邮箱"
          type="email"
          value={email}
          onChange={setEmail}
          error={errors.email}
          placeholder="you@example.com"
          autoComplete="email"
          disabled={submitting}
        />
        <div>
          <FormField
            id="password"
            label="密码"
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={setPassword}
            error={errors.password}
            placeholder="至少 8 位密码"
            autoComplete="new-password"
            disabled={submitting}
            rightSlot={renderVisibilityButton(showPassword, () =>
              setShowPassword((visible) => !visible),
            )}
          />
          <p className="mt-1 text-xs text-gray-500">密码需为 8–64 位</p>
        </div>
        <FormField
          id="confirmPassword"
          label="确认密码"
          type={showConfirmPassword ? 'text' : 'password'}
          value={confirmPassword}
          onChange={setConfirmPassword}
          error={errors.confirmPassword}
          placeholder="请再次输入密码"
          autoComplete="new-password"
          disabled={submitting}
          rightSlot={renderVisibilityButton(showConfirmPassword, () =>
            setShowConfirmPassword((visible) => !visible),
          )}
        />
        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-brand px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? '注册中…' : '注册'}
        </button>
      </form>
    </AuthLayout>
  )
}
