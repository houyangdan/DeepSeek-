import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import {
  fetchMe,
  login as loginApi,
  logout as logoutApi,
  register as registerApi,
} from '../api/auth'
import type { LoginInput, RegisterInput, User } from '../types'

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated'

export interface AuthContextValue {
  user: User | null
  status: AuthStatus
  login(input: LoginInput): Promise<User>
  register(input: RegisterInput): Promise<User>
  logout(): Promise<void>
  refresh(): Promise<void>
  clearSession(): void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [status, setStatus] = useState<AuthStatus>('loading')

  const clearSession = useCallback(() => {
    setUser(null)
    setStatus('unauthenticated')
  }, [])

  const refresh = useCallback(async () => {
    try {
      const currentUser = await fetchMe()
      setUser(currentUser)
      setStatus('authenticated')
    } catch {
      setUser(null)
      setStatus('unauthenticated')
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const currentUser = await fetchMe()
        if (!cancelled) {
          setUser(currentUser)
          setStatus('authenticated')
        }
      } catch {
        if (!cancelled) {
          setUser(null)
          setStatus('unauthenticated')
        }
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])

  const login = useCallback(async (input: LoginInput) => {
    const loggedIn = await loginApi(input)
    setUser(loggedIn)
    setStatus('authenticated')
    return loggedIn
  }, [])

  const register = useCallback(async (input: RegisterInput) => {
    const registered = await registerApi(input)
    setUser(registered)
    setStatus('authenticated')
    return registered
  }, [])

  const logout = useCallback(async () => {
    try {
      await logoutApi()
    } catch {
      // 退出接口网络失败时仍清除本地登录态
    } finally {
      clearSession()
    }
  }, [clearSession])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      login,
      register,
      logout,
      refresh,
      clearSession,
    }),
    [user, status, login, register, logout, refresh, clearSession],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (context === null) {
    throw new Error('useAuth 必须在 AuthProvider 内使用')
  }
  return context
}
