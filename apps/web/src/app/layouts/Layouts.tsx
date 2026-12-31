import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  GitCompareArrows,
  Heart,
  History,
  Home,
  Leaf,
  LogOut,
  Settings,
  User,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../lib/auth.js';
import { cn } from '../../lib/formatters.js';
import { ThemeToggleButton } from '../../lib/theme.js';
import { AttributionFooter } from '../../components/domain/ScorePrimitives.js';
import { Button } from '../../components/ui/index.js';

export function triggerNavPulse() {
  window.dispatchEvent(new Event('arogya:nav-pulse'));
}

export function BrandLogo() {
  return (
    <Link
      to="/"
      onClick={triggerNavPulse}
      className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap text-forest-900"
    >
      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-forest-700 text-white transition-transform duration-150 active:scale-95 sm:h-9 sm:w-9">
        <Leaf className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
      </span>
      <span className="font-display text-lg font-semibold tracking-tight sm:text-xl">AROGYA</span>
    </Link>
  );
}

export function PublicLayout() {
  const { user } = useAuth();
  const { t } = useTranslation();

  return (
    <div className="min-h-screen overflow-x-clip bg-canvas text-ink">
      <header className="pt-safe sticky top-0 z-40 border-b border-line/80 bg-canvas/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-4 sm:py-3">
          <BrandLogo />
          <nav className="relative z-40 flex shrink-0 items-center gap-1.5 sm:gap-2.5" aria-label="Primary navigation">
            <ThemeToggleButton className="h-9 w-9 sm:h-10 sm:w-10" />
            {user ? (
              <Link to="/app" onClick={triggerNavPulse}>
                <Button size="sm" className="min-h-[38px] whitespace-nowrap px-3">
                  Dashboard
                </Button>
              </Link>
            ) : (
              <>
                <Link to="/login">
                  <Button variant="ghost" size="sm" className="min-h-[38px] whitespace-nowrap px-2 sm:px-3">
                    {t('actions.signIn')}
                  </Button>
                </Link>
                <Link to="/register">
                  <Button size="sm" className="min-h-[38px] whitespace-nowrap px-2.5 sm:px-3">
                    <span className="sm:hidden">Sign Up</span>
                    <span className="hidden sm:inline">{t('actions.getStarted')}</span>
                  </Button>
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

  return (
    <div className="min-h-screen overflow-x-clip bg-canvas text-ink lg:flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-line lg:bg-surface">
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
                onClick={triggerNavPulse}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all active:scale-[0.98]',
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
        <header className="pt-safe sticky top-0 z-40 flex items-center justify-between border-b border-line bg-canvas/95 px-3 py-2.5 backdrop-blur lg:hidden">
          <BrandLogo />
          <div className="relative z-40 flex shrink-0 items-center gap-1.5">
            <ThemeToggleButton className="h-10 w-10" />
            <Link
              to="/app/settings"
              onClick={triggerNavPulse}
              aria-label="Settings"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-ink-muted transition-transform hover:bg-surface active:scale-95"
            >
              <Settings className="h-5 w-5" />
            </Link>
          </div>
        </header>

        <div className="hidden justify-end px-8 pt-4 lg:flex">
          <ThemeToggleButton />
        </div>

        <main className="mx-auto w-full max-w-5xl flex-1 px-3.5 py-5 pb-28 sm:px-4 sm:py-6 lg:px-8 lg:pb-10">
          <Outlet />
        </main>

        <div className="hidden lg:block">
          <AttributionFooter />
        </div>
      </div>

      {/* Mobile bottom navigation */}
      <nav
        aria-label="Mobile navigation"
        className="pb-safe fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around border-t border-line bg-surface/95 px-1 pt-1.5 backdrop-blur lg:hidden"
      >
        {navItems.slice(0, 5).map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={triggerNavPulse}
              className={({ isActive }) =>
                cn(
                  'flex min-h-[48px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-medium transition-transform active:scale-95 sm:text-[11px]',
                  isActive ? 'text-forest-700' : 'text-ink-muted'
                )
              }
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="max-w-full truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
