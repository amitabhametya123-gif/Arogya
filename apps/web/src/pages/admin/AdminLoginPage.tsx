import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ApiError, apiRequest } from '../../lib/api.js';
import { ThemeToggleButton } from '../../lib/theme.js';
import { ArogyaLoader, Button, Card, Input } from '../../components/ui/index.js';

export function AdminLoginPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  if (sessionQuery.isLoading) {
    return <ArogyaLoader fullHeight label="Checking session…" />;
  }

  if (sessionQuery.isSuccess && sessionQuery.data?.admin?.email) {
    return <Navigate to="/admin" replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ admin: { email: string } }>('/admin/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
        retryOn401: false,
      });
      qc.setQueryData(['admin-session'], res);
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Sign in failed. Please check your credentials and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <header className="flex items-center justify-end px-6 py-4">
        <ThemeToggleButton />
      </header>

      <main className="flex flex-1 items-center justify-center px-4 pb-16">
        <Card className="w-full max-w-md space-y-6 p-7">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-forest-700 text-white shadow-soft">
              <ShieldCheck className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 font-display text-2xl font-semibold text-forest-900">
              AROGYA Admin
            </h1>
            <p className="mt-1 text-xs text-ink-muted">
              Restricted administrator console
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="admin-email" className="mb-1 block text-xs font-medium text-ink">
                Admin email
              </label>
              <Input
                id="admin-email"
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@example.com"
              />
            </div>

            <div>
              <label htmlFor="admin-password" className="mb-1 block text-xs font-medium text-ink">
                Password
              </label>
              <div className="relative">
                <Input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-2.5 rounded-md p-1 text-ink-subtle hover:text-ink"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error ? (
              <div
                role="alert"
                className="rounded-xl border border-danger/30 bg-danger-bg px-3 py-2 text-xs text-danger-ink"
              >
                {error}
              </div>
            ) : null}

            <Button type="submit" className="w-full" disabled={submitting}>
              <Lock className="h-4 w-4" aria-hidden="true" />
              {submitting ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>
        </Card>
      </main>
    </div>
  );
}
