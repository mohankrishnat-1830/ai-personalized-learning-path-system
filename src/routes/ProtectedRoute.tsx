import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import type { UserRole } from '../types/auth';
import './ProtectedRoute.css';

interface ProtectedRouteProps {
  allowedRoles: UserRole[];
  redirectTo: string;
}

export function ProtectedRoute({ allowedRoles, redirectTo }: ProtectedRouteProps) {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="protected-route__shell min-h-screen flex items-center justify-center p-6">
        <div className="protected-route__card rounded-xl px-5 py-3 text-sm font-medium">
          Verifying session with Flask API...
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to={redirectTo} replace />;
  }

  if (!allowedRoles.includes(user.role)) {
    const fallback = user.role === 'student' ? '/student/dashboard' : '/admin/dashboard';
    return <Navigate to={fallback} replace />;
  }

  if (
    user.role === 'student' &&
    user.profile_completed === false &&
    !location.pathname.startsWith('/student/profile-setup')
  ) {
    return <Navigate to="/student/profile-setup" replace />;
  }

  return <Outlet />;
}
