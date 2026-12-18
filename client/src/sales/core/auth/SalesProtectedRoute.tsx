import SalesLoader from '../components/SalesLoader';
import React from 'react';
import {
  Navigate,
  Outlet,
  useLocation,
} from 'react-router-dom';

import { useSalesAuth } from './SalesAuthProvider';

interface Props {
  adminOnly?: boolean;
}

export default function SalesProtectedRoute({
  adminOnly = false,
}: Props) {
  const {
    profile,
    loading,
    isAdmin,
  } = useSalesAuth();

  const location = useLocation();

  if (loading) {
    return (
      <SalesLoader mode="screen" />
    );
  }

  if (!profile) {
    return (
      <Navigate
        to="/sales/login"
        state={{ from: location.pathname }}
        replace
      />
    );
  }

  if (adminOnly && !isAdmin) {
    return <Navigate to="/sales" replace />;
  }

  return <Outlet />;
}