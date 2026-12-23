const USERNAME_PATTERN = /^[A-Za-z0-9_\u4e00-\u9fff]+$/
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const EMAIL_MAX_LENGTH = 254

const USERNAME_ERROR = '用户名需为 2–24 位中文、字母、数字或下划线'
const EMAIL_REQUIRED_ERROR = '请输入邮箱'
const EMAIL_FORMAT_ERROR = '请输入有效的邮箱地址'
const PASSWORD_REQUIRED_ERROR = '请输入密码'
const PASSWORD_LENGTH_ERROR = '密码长度需为 8–64 位'
const CONFIRM_REQUIRED_ERROR = '请再次输入密码'
const CONFIRM_MISMATCH_ERROR = '两次输入的密码不一致'

export function validateUsername(value: string): string | null {
  const username = value.trim()
  if (
    username.length < 2 ||
    username.length > 24 ||
    !USERNAME_PATTERN.test(username)
  ) {
    return USERNAME_ERROR
  }
  return null
}

export function validateEmail(value: string): string | null {
  const email = value.trim()
  if (email.length === 0) {
    return EMAIL_REQUIRED_ERROR
  }
  if (email.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(email)) {
    return EMAIL_FORMAT_ERROR
  }
  return null
}

export function validatePassword(value: string): string | null {
  if (value.length === 0) {
    return PASSWORD_REQUIRED_ERROR
  }
  if (value.length < 8 || value.length > 64) {
    return PASSWORD_LENGTH_ERROR
  }
  return null
}

export function validateConfirmPassword(
  password: string,
  confirmPassword: string,
): string | null {
  if (confirmPassword.length === 0) {
    return CONFIRM_REQUIRED_ERROR
  }
  if (password !== confirmPassword) {
    return CONFIRM_MISMATCH_ERROR
  }
  return null
}

export interface LoginFormErrors {
  email?: string
  password?: string
}

export interface RegisterFormErrors {
  username?: string
  email?: string
  password?: string
  confirmPassword?: string
}

export function validateLoginForm(values: {
  email: string
  password: string
}): LoginFormErrors {
  const errors: LoginFormErrors = {}
  const emailError = validateEmail(values.email)
  if (emailError) {
    errors.email = emailError
  }
  const passwordError = validatePassword(values.password)
  if (passwordError) {
    errors.password = passwordError
  }
  return errors
}

export function validateRegisterForm(values: {
  username: string
  email: string
  password: string
  confirmPassword: string
}): RegisterFormErrors {
  const errors: RegisterFormErrors = {}
  const usernameError = validateUsername(values.username)
  if (usernameError) {
    errors.username = usernameError
  }
  const emailError = validateEmail(values.email)
  if (emailError) {
    errors.email = emailError
  }
  const passwordError = validatePassword(values.password)
  if (passwordError) {
    errors.password = passwordError
  }
  const confirmError = validateConfirmPassword(
    values.password,
    values.confirmPassword,
  )
  if (confirmError) {
    errors.confirmPassword = confirmError
  }
  return errors
}

export function hasErrors(errors: object): boolean {
  return Object.values(errors).some(Boolean)
}

export function safeRedirect(value: unknown): string {
  if (
    typeof value === 'string' &&
    value.startsWith('/') &&
    !value.startsWith('//')
  ) {
    return value
  }
  return '/'
}
