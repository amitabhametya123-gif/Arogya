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
import { ThemeSegmentedControl, ThemeToggleButton } from '../../lib/theme.js';
import { AttributionFooter } from '../../components/domain/ScorePrimitives.js';
import { Button } from '../../components/ui/index.js';

export function BrandLogo() {
  return (
    <Link to="/" className="inline-flex items-center gap-2 text-ink">
      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-forest-700 text-white">
        <Leaf className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="font-display text-lg font-semibold tracking-tight">AROGYA</span>
    </Link>
  );
}

export function PublicLayout() {
  const { user } = useAuth();
  const { t } = useTranslation();

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <BrandLogo />
          <nav className="flex items-center gap-2" aria-label="Primary navigation">
            <ThemeToggleButton />
            {user ? (
              <Link to="/app">
                <Button size="sm">Open app</Button>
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
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-60 lg:flex-col lg:border-r lg:border-line lg:bg-surface">
        <div className="flex h-14 items-center border-b border-line px-4">
          <BrandLogo />
        </div>
        <nav className="flex-1 space-y-0.5 p-3" aria-label="Dashboard navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors',
                    isActive
                      ? 'bg-subtle font-medium text-ink'
                      : 'text-ink-muted hover:bg-subtle/60 hover:text-ink'
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="space-y-3 border-t border-line p-3">
          <ThemeSegmentedControl className="w-full justify-between" />
          <div className="px-1">
            <p className="truncate text-xs font-medium text-ink">{user?.name}</p>
            <p className="truncate text-[11px] text-ink-subtle">{user?.email}</p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start"
            onClick={async () => {
              await logout();
              navigate('/');
            }}
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            {t('actions.logout')}
          </Button>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex min-h-screen flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-canvas/90 px-4 py-2.5 backdrop-blur-md lg:hidden">
          <BrandLogo />
          <div className="flex items-center gap-1.5">
            <ThemeToggleButton className="h-8 w-8" />
            {user?.role === 'ADMIN' ? (
              <Link to="/admin" aria-label="Admin" className="rounded-lg p-1.5 text-ink-muted hover:bg-subtle hover:text-ink">
                <Shield className="h-4 w-4" />
              </Link>
            ) : null}
            <Link to="/app/settings" aria-label="Settings" className="rounded-lg p-1.5 text-ink-muted hover:bg-subtle hover:text-ink">
              <Settings className="h-4 w-4" />
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 pb-24 lg:px-8 lg:py-8 lg:pb-10">
          <Outlet />
        </main>

        <div className="hidden lg:block">
          <AttributionFooter />
        </div>
      </div>

      {/* Mobile bottom navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-line bg-surface/95 px-2 py-1.5 backdrop-blur-md lg:hidden"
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
                  'flex min-w-0 flex-col items-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-medium transition-colors',
                  isActive ? 'text-accent' : 'text-ink-subtle'
                )
              }
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
