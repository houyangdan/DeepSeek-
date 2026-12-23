import { describe, expect, it } from 'vitest'

import {
  hasErrors,
  safeRedirect,
  validateConfirmPassword,
  validateEmail,
  validateLoginForm,
  validatePassword,
  validateRegisterForm,
  validateUsername,
} from './validation'

const USERNAME_ERROR = '用户名需为 2–24 位中文、字母、数字或下划线'
const EMAIL_ERROR = '请输入有效的邮箱地址'
const PASSWORD_LENGTH_ERROR = '密码长度需为 8–64 位'

describe('validateUsername', () => {
  it('rejects short, long and invalid usernames', () => {
    expect(validateUsername('a')).toBe(USERNAME_ERROR)
    expect(validateUsername('a'.repeat(25))).toBe(USERNAME_ERROR)
    expect(validateUsername('a b')).toBe(USERNAME_ERROR)
    expect(validateUsername('a-b')).toBe(USERNAME_ERROR)
  })

  it('accepts valid usernames after trimming', () => {
    expect(validateUsername('ab')).toBeNull()
    expect(validateUsername('a'.repeat(24))).toBeNull()
    expect(validateUsername('小明_01')).toBeNull()
    expect(validateUsername('  ab  ')).toBeNull()
  })
})

describe('validateEmail', () => {
  it('requires an email value', () => {
    expect(validateEmail('')).toBe('请输入邮箱')
    expect(validateEmail('   ')).toBe('请输入邮箱')
  })

  it('rejects invalid formats and overlong addresses', () => {
    for (const value of ['abc', 'a@b', 'a b@c.com']) {
      expect(validateEmail(value)).toBe(EMAIL_ERROR)
    }
    expect(validateEmail(`${'a'.repeat(243)}@example.com`)).toBe(EMAIL_ERROR)
  })

  it('accepts a valid email after trimming', () => {
    expect(validateEmail(' user@example.com ')).toBeNull()
  })
})

describe('validatePassword', () => {
  it('requires a password and enforces length 8-64', () => {
    expect(validatePassword('')).toBe('请输入密码')
    expect(validatePassword('a'.repeat(7))).toBe(PASSWORD_LENGTH_ERROR)
    expect(validatePassword('a'.repeat(65))).toBe(PASSWORD_LENGTH_ERROR)
    expect(validatePassword('a'.repeat(8))).toBeNull()
    expect(validatePassword('a'.repeat(64))).toBeNull()
  })
})

describe('validateConfirmPassword', () => {
  it('requires confirmation and matching value', () => {
    expect(validateConfirmPassword('password1', '')).toBe('请再次输入密码')
    expect(validateConfirmPassword('password1', 'password2')).toBe(
      '两次输入的密码不一致',
    )
    expect(validateConfirmPassword('password1', 'password1')).toBeNull()
  })
})

describe('form validation helpers', () => {
  it('returns field-level login errors', () => {
    expect(validateLoginForm({ email: 'bad', password: '' })).toEqual({
      email: EMAIL_ERROR,
      password: '请输入密码',
    })
    expect(
      validateLoginForm({ email: 'a@b.com', password: 'password1' }),
    ).toEqual({})
  })

  it('returns field-level register errors', () => {
    expect(
      validateRegisterForm({
        username: 'a',
        email: 'bad',
        password: 'short',
        confirmPassword: 'other',
      }),
    ).toEqual({
      username: USERNAME_ERROR,
      email: EMAIL_ERROR,
      password: PASSWORD_LENGTH_ERROR,
      confirmPassword: '两次输入的密码不一致',
    })
    expect(
      validateRegisterForm({
        username: '小明',
        email: 'a@b.com',
        password: 'password1',
        confirmPassword: 'password1',
      }),
    ).toEqual({})
  })

  it('detects whether an error object has entries', () => {
    expect(hasErrors({})).toBe(false)
    expect(hasErrors({ email: 'x' })).toBe(true)
  })
})

describe('safeRedirect', () => {
  it('only allows same-site paths', () => {
    expect(safeRedirect('/c/3')).toBe('/c/3')
    expect(safeRedirect('https://evil.com')).toBe('/')
    expect(safeRedirect('//evil.com')).toBe('/')
    expect(safeRedirect(undefined)).toBe('/')
    expect(safeRedirect(null)).toBe('/')
  })
})
