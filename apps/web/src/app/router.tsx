import { lazy, Suspense, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { createBrowserRouter, Navigate, useLocation } from 'react-router-dom';
import { apiRequest } from '../lib/api.js';
import { useAuth } from '../lib/auth.js';
import { AppLayout, PublicLayout } from './layouts/Layouts.js';
import { ArogyaLoader } from '../components/ui/index.js';

const LandingPage = lazy(() => import('../pages/landing/LandingPage.js').then((m) => ({ default: m.LandingPage })));
const LoginPage = lazy(() => import('../pages/auth/AuthPages.js').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('../pages/auth/AuthPages.js').then((m) => ({ default: m.RegisterPage })));
const ForgotPasswordPage = lazy(() => import('../pages/auth/AuthPages.js').then((m) => ({ default: m.ForgotPasswordPage })));
const ResetPasswordPage = lazy(() => import('../pages/auth/AuthPages.js').then((m) => ({ default: m.ResetPasswordPage })));
const DashboardPage = lazy(() => import('../pages/dashboard/DashboardPage.js').then((m) => ({ default: m.DashboardPage })));
const ScanProductPage = lazy(() => import('../pages/scan-product/ScanProductPage.js').then((m) => ({ default: m.ScanProductPage })));
const ScanIngredientsPage = lazy(() => import('../pages/scan-ingredients/ScanIngredientsPage.js').then((m) => ({ default: m.ScanIngredientsPage })));
const ScanMatchPage = lazy(() => import('../pages/scan-match/ScanMatchPage.js').then((m) => ({ default: m.ScanMatchPage })));
const ScanIngredientsAnalysisPage = lazy(() => import('../pages/scan-ingredients-analysis/ScanIngredientsAnalysisPage.js').then((m) => ({ default: m.ScanIngredientsAnalysisPage })));
const ProductAnalysisPage = lazy(() => import('../pages/product-analysis/ProductAnalysisPage.js').then((m) => ({ default: m.ProductAnalysisPage })));
const ProductNutritionPage = lazy(() => import('../pages/product-nutrition/ProductNutritionPage.js').then((m) => ({ default: m.ProductNutritionPage })));
const ProductAlternativesPage = lazy(() => import('../pages/product-alternatives/ProductAlternativesPage.js').then((m) => ({ default: m.ProductAlternativesPage })));
const ComparePage = lazy(() => import('../pages/compare/ComparePage.js').then((m) => ({ default: m.ComparePage })));
const HistoryPage = lazy(() => import('../pages/history/HistoryPage.js').then((m) => ({ default: m.HistoryPage })));
const FavoritesPage = lazy(() => import('../pages/favorites/FavoritesPage.js').then((m) => ({ default: m.FavoritesPage })));
const ProfilePage = lazy(() => import('../pages/profile/ProfilePage.js').then((m) => ({ default: m.ProfilePage })));
const SettingsPage = lazy(() => import('../pages/settings/SettingsPage.js').then((m) => ({ default: m.SettingsPage })));
const AdminLoginPage = lazy(() => import('../pages/admin/AdminLoginPage.js').then((m) => ({ default: m.AdminLoginPage })));
const AdminPage = lazy(() => import('../pages/admin/AdminPage.js').then((m) => ({ default: m.AdminPage })));

function PageSuspense({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<ArogyaLoader fullHeight label="Loading AROGYA…" />}>
      {children}
    </Suspense>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <ArogyaLoader fullHeight label="Checking session…" />;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  return <>{children}</>;
}

function RequireAdminSession() {
  const { user, loading: userLoading } = useAuth();
  const sessionQuery = useQuery({
    queryKey: ['admin-session'],
    queryFn: () =>
      apiRequest<{ admin: { email: string } }>('/admin/auth/me', {
        method: 'GET',
        retryOn401: false,
      }),
    retry: false,
    staleTime: 0,
  });

  if (sessionQuery.isLoading || userLoading) {
    return <ArogyaLoader fullHeight label="Checking access…" />;
  }

  if (sessionQuery.isSuccess && sessionQuery.data?.admin?.email) {
    return <AdminPage adminEmail={sessionQuery.data.admin.email} />;
  }

  // Normal logged-in users cannot access /admin — redirect them back to the app
  if (user) {
    return <Navigate to="/app" replace />;
  }

  return <Navigate to="/admin/login" replace />;
}

export const router = createBrowserRouter([
  {
    element: <PublicLayout />,
    children: [
      { path: '/', element: <PageSuspense><LandingPage /></PageSuspense> },
      { path: '/login', element: <PageSuspense><LoginPage /></PageSuspense> },
      { path: '/register', element: <PageSuspense><RegisterPage /></PageSuspense> },
      { path: '/forgot-password', element: <PageSuspense><ForgotPasswordPage /></PageSuspense> },
      { path: '/reset-password', element: <PageSuspense><ResetPasswordPage /></PageSuspense> },
    ],
  },
  {
    path: '/app',
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <PageSuspense><DashboardPage /></PageSuspense> },
      { path: 'scan/product', element: <PageSuspense><ScanProductPage /></PageSuspense> },
      { path: 'scan/ingredients', element: <PageSuspense><ScanIngredientsPage /></PageSuspense> },
      { path: 'scan/:id/match', element: <PageSuspense><ScanMatchPage /></PageSuspense> },
      { path: 'scan/:id/ingredients', element: <PageSuspense><ScanIngredientsAnalysisPage /></PageSuspense> },
      { path: 'products/:id/analysis', element: <PageSuspense><ProductAnalysisPage /></PageSuspense> },
      { path: 'products/:id/nutrition', element: <PageSuspense><ProductNutritionPage /></PageSuspense> },
      { path: 'products/:id/alternatives', element: <PageSuspense><ProductAlternativesPage /></PageSuspense> },
      { path: 'compare', element: <PageSuspense><ComparePage /></PageSuspense> },
      { path: 'history', element: <PageSuspense><HistoryPage /></PageSuspense> },
      { path: 'favorites', element: <PageSuspense><FavoritesPage /></PageSuspense> },
      { path: 'profile', element: <PageSuspense><ProfilePage /></PageSuspense> },
      { path: 'settings', element: <PageSuspense><SettingsPage /></PageSuspense> },
    ],
  },
  {
    path: '/admin/login',
    element: <PageSuspense><AdminLoginPage /></PageSuspense>,
  },
  {
    path: '/admin',
    element: <PageSuspense><RequireAdminSession /></PageSuspense>,
  },
  {
    path: '/admin/*',
    element: <Navigate to="/admin" replace />,
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);
