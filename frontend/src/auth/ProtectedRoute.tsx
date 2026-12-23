import { Navigate, Outlet, useLocation } from 'react-router'

import { FullPageLoader } from '../components/FullPageLoader'
import { useAuth } from './AuthContext'

export function ProtectedRoute() {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return <FullPageLoader />
  }

  if (status === 'unauthenticated') {
    const fullPath = location.pathname + location.search + location.hash
    const from =
      fullPath === '/login' || fullPath === '/register' ? '/' : fullPath
    return <Navigate to="/login" replace state={{ from }} />
  }

  return <Outlet />
}
