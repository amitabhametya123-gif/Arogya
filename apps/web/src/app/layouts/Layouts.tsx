import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  GitCompareArrows,
  Heart,
  History,
  Home,
  Leaf,
  LogOut,
  Settings,
  Shield,
  User,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../lib/auth.js';
import { cn } from '../../lib/formatters.js';
import { AttributionFooter } from '../../components/domain/ScorePrimitives.js';
import { Button } from '../../components/ui/index.js';

export function BrandLogo() {
  return (
    <Link to="/" className="inline-flex items-center gap-2 text-forest-900">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-forest-700 text-white">
        <Leaf className="h-5 w-5" aria-hidden="true" />
      </span>
      <span className="font-display text-xl font-semibold tracking-tight">AROGYA</span>
    </Link>
  );
}

export function PublicLayout() {
  const { user } = useAuth();
  const { t } = useTranslation();

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-line/80 bg-canvas/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5">
          <BrandLogo />
          <nav className="flex items-center gap-2 sm:gap-3" aria-label="Primary navigation">
            {user ? (
              <Link to="/app">
                <Button size="sm">Open Dashboard</Button>
              </Link>
            ) : (
              <>
                <Link to="/login">
                  <Button variant="ghost" size="sm">
                    {t('actions.signIn')}
                  </Button>
                </Link>
                <Link to="/register">
                  <Button size="sm">{t('actions.getStarted')}</Button>
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>
      <main>
        <Outlet />
      </main>
      <AttributionFooter />
    </div>
  );
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { t } = useTranslation();

  const navItems = [
    { to: '/app', label: t('nav.dashboard'), icon: Home, end: true },
    { to: '/app/history', label: t('nav.history'), icon: History },
    { to: '/app/favorites', label: t('nav.favorites'), icon: Heart },
    { to: '/app/compare', label: t('nav.compare'), icon: GitCompareArrows },
    { to: '/app/profile', label: t('nav.profile'), icon: User },
    { to: '/app/settings', label: t('nav.settings'), icon: Settings },
  ];

  if (user?.role === 'ADMIN') {
    navItems.push({ to: '/admin', label: t('nav.admin'), icon: Shield });
  }

  return (
    <div className="min-h-screen bg-canvas text-ink lg:flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-line lg:bg-white">
        <div className="flex h-16 items-center border-b border-line px-5">
          <BrandLogo />
        </div>
        <nav className="flex-1 space-y-1 p-4" aria-label="Dashboard navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-mint-50 text-forest-900'
                      : 'text-ink-muted hover:bg-canvas hover:text-ink'
                  )
                }
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {item.label}
              </NavLink>
            );
          })}
        </nav>
        <div className="border-t border-line p-4">
          <p className="truncate text-xs font-medium text-ink">{user?.name}</p>
          <p className="truncate text-[11px] text-ink-subtle">{user?.email}</p>
          <Button
            variant="ghost"
            size="sm"
            className="mt-3 w-full justify-start text-ink-muted"
            onClick={async () => {
              await logout();
              navigate('/');
            }}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            {t('actions.logout')}
          </Button>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex min-h-screen flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-canvas/90 px-4 py-3 backdrop-blur lg:hidden">
          <BrandLogo />
          <div className="flex items-center gap-1">
            {user?.role === 'ADMIN' ? (
              <Link to="/admin" aria-label="Admin" className="rounded-xl p-2 text-ink-muted hover:bg-white">
                <Shield className="h-5 w-5" />
              </Link>
            ) : null}
            <Link to="/app/settings" aria-label="Settings" className="rounded-xl p-2 text-ink-muted hover:bg-white">
              <Settings className="h-5 w-5" />
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 pb-24 lg:px-8 lg:pb-10">
          <Outlet />
        </main>

        <div className="hidden lg:block">
          <AttributionFooter />
        </div>
      </div>

      {/* Mobile bottom navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-line bg-white/95 px-2 py-2 backdrop-blur lg:hidden"
      >
        {navItems.slice(0, 5).map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex min-w-0 flex-col items-center gap-0.5 rounded-xl px-2 py-1.5 text-[11px] font-medium',
                  isActive ? 'text-forest-700' : 'text-ink-muted'
                )
              }
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
