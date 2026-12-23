import type { LoginInput, RegisterInput, User } from '../types'
import { apiFetch } from './client'

interface AuthResponse {
  user: User
}

export async function register(input: RegisterInput): Promise<User> {
  const data = await apiFetch<AuthResponse>('/auth/register', {
    method: 'POST',
    json: input,
  })
  return data.user
}

export async function login(input: LoginInput): Promise<User> {
  const data = await apiFetch<AuthResponse>('/auth/login', {
    method: 'POST',
    json: input,
  })
  return data.user
}

export async function logout(): Promise<void> {
  await apiFetch<void>('/auth/logout', { method: 'POST' })
}

export async function fetchMe(): Promise<User> {
  const data = await apiFetch<AuthResponse>('/auth/me')
  return data.user
}
