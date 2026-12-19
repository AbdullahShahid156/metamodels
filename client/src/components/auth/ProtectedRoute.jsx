import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

/**
 * Route guard.
 * - requiredRole="seller" / "buyer" checks the profile role.
 * - requiredRole="admin" checks profile.is_admin.
 */
export const ProtectedRoute = ({ requiredRole }) => {
  const { user, profile, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="h-[70vh] flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-[#E2B340]" />
      </div>
    );
  }

  if (!user) {
    const mode = location.pathname.startsWith('/admin') ? '' : '?mode=login';
    return <Navigate to={`/auth${mode}`} replace />;
  }

  // The profile is required for role checks. If it has not loaded, wait once.
  if (requiredRole && !profile) {
    return (
      <div className="h-[70vh] flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-[#E2B340]" />
      </div>
    );
  }

  if (requiredRole === 'admin' && profile?.is_admin !== true) {
    return <Navigate to="/marketplace" replace />;
  }

  if (requiredRole === 'seller' && profile.role !== 'seller' && profile.role !== 'both') {
    return <Navigate to="/marketplace" replace />;
  }

  if (requiredRole === 'buyer' && profile.role !== 'buyer' && profile.role !== 'both') {
    return <Navigate to="/marketplace" replace />;
  }

  return <Outlet />;
};
