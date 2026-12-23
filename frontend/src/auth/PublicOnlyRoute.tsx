import { Navigate, Outlet } from 'react-router'

import { FullPageLoader } from '../components/FullPageLoader'
import { useAuth } from './AuthContext'

export function PublicOnlyRoute() {
  const { status } = useAuth()

  if (status === 'loading') {
    return <FullPageLoader />
  }

  if (status === 'authenticated') {
    return <Navigate to="/" replace />
  }

  return <Outlet />
}
