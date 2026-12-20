import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth.js';
import { AppLayout, PublicLayout } from './layouts/Layouts.js';
import { Skeleton } from '../components/ui/index.js';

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
const AdminPage = lazy(() => import('../pages/admin/AdminPage.js').then((m) => ({ default: m.AdminPage })));

function PageSuspense({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 p-4">
          <Skeleton className="h-10 w-56" />
          <Skeleton className="h-44 w-full" />
        </div>
      }
    >
      {children}
    </Suspense>
  );
}

function RequireGuest({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Skeleton className="mx-auto my-14 h-72 max-w-md" />;
  if (user) return <Navigate to="/app" replace />;
  return <>{children}</>;
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Skeleton className="m-8 h-48" />;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  return <>{children}</>;
}

function RequireAdmin({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Skeleton className="m-8 h-48" />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'ADMIN') return <Navigate to="/app" replace />;
  return <>{children}</>;
}

export const router = createBrowserRouter([
  {
    element: <PublicLayout />,
    children: [
      { path: '/', element: <PageSuspense><LandingPage /></PageSuspense> },
      { path: '/login', element: <RequireGuest><PageSuspense><LoginPage /></PageSuspense></RequireGuest> },
      { path: '/register', element: <RequireGuest><PageSuspense><RegisterPage /></PageSuspense></RequireGuest> },
      { path: '/forgot-password', element: <RequireGuest><PageSuspense><ForgotPasswordPage /></PageSuspense></RequireGuest> },
      { path: '/reset-password', element: <RequireGuest><PageSuspense><ResetPasswordPage /></PageSuspense></RequireGuest> },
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
    path: '/admin',
    element: (
      <RequireAdmin>
        <AppLayout />
      </RequireAdmin>
    ),
    children: [
      { index: true, element: <PageSuspense><AdminPage /></PageSuspense> },
      { path: '*', element: <PageSuspense><AdminPage /></PageSuspense> },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);
