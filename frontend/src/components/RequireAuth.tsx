import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { STAFF_ROLES, type Role } from '@/shared';
import { useAuth } from '@/context/AuthContext';
import { PageSpinner } from './ui/States';

export function RequireAuth({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { user, checking } = useAuth();
  const location = useLocation();
  if (checking) return <PageSpinner />;
  if (!user) {
    const loginPath = location.pathname.startsWith('/student') ? '/student/login' : '/login';
    return <Navigate to={loginPath} state={{ from: location.pathname + location.search }} replace />;
  }
  if (roles && !roles.includes(user.role)) {
    const fallback = (STAFF_ROLES as readonly string[]).includes(user.role) ? '/admin' : '/student/dashboard';
    return <Navigate to={fallback} replace />;
  }
  return children;
}
