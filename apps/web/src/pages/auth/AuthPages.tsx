import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { ForgotPasswordRequestSchema, LoginRequestSchema, RegisterRequestSchema, ResetPasswordRequestSchema } from '@arogya/shared';
import { api, ApiError } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.js';
import { IntegrationNotice } from '../../components/domain/ScorePrimitives.js';
import { Button, Card, Input } from '../../components/ui/index.js';

function DatabaseStatusBanner() {
  const status = useQuery({
    queryKey: ['integrations', 'status'],
    queryFn: () =>
      api.get<{ database?: { configured: boolean; connected: boolean } }>('/integrations/status'),
  });
  if (!status.data?.database || status.data.database.connected) return null;
  return (
    <div className="mb-4">
      <IntegrationNotice
        title="PostgreSQL database not connected"
        message={
          status.data.database.configured
            ? 'The server cannot reach PostgreSQL yet. Start PostgreSQL and run migrations/seed before signing in or creating an account.'
            : 'DATABASE_URL is not configured on this server. Copy .env.example to .env, start PostgreSQL, and run migrations/seed.'
        }
      />
    </div>
  );
}

function passwordStrength(pw: string): { label: string; color: string; pct: number } {
  if (!pw) return { label: '', color: '#E4E2D9', pct: 0 };
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 1) return { label: 'Weak', color: '#D64545', pct: 25 };
  if (score === 2) return { label: 'Fair', color: '#F2C94C', pct: 55 };
  if (score === 3) return { label: 'Good', color: '#4DAA7A', pct: 80 };
  return { label: 'Strong', color: '#1F5D3A', pct: 100 };
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof LoginRequestSchema>>({
    resolver: zodResolver(LoginRequestSchema),
  });

  const from = (location.state as { from?: string } | null)?.from ?? '/app';

  const onSubmit = async (values: z.infer<typeof LoginRequestSchema>) => {
    setServerError(null);
    try {
      await login(values.email, values.password);
      navigate(from, { replace: true });
    } catch (err) {
      setServerError(
        err instanceof ApiError ? err.message : 'Unable to sign in. Please check your credentials.'
      );
    }
  };

  return (
    <div className="mx-auto max-w-md px-3.5 py-8 sm:px-4 sm:py-14">
      <DatabaseStatusBanner />
      <Card className="p-5 sm:p-7">
        <h1 className="font-display text-2xl font-semibold text-forest-900 sm:text-3xl">Sign in</h1>
        <p className="mt-1 text-sm text-ink-muted">Continue analyzing products and ingredient labels.</p>

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
          <div>
            <label htmlFor="login-email" className="mb-1 block text-sm font-medium text-ink">
              Email
            </label>
            <Input id="login-email" type="email" autoComplete="email" {...register('email')} />
            {errors.email ? <p className="mt-1 text-xs text-danger">{errors.email.message}</p> : null}
          </div>
          <div>
            <label htmlFor="login-password" className="mb-1 block text-sm font-medium text-ink">
              Password
            </label>
            <div className="relative">
              <Input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                className="pr-11"
                {...register('password')}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-ink-subtle hover:text-ink"
              >
                {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
            {errors.password ? <p className="mt-1 text-xs text-danger">{errors.password.message}</p> : null}
          </div>

          {serverError ? (
            <p role="alert" className="rounded-xl bg-danger-bg px-3 py-2 text-xs text-danger-ink">
              {serverError}
            </p>
          ) : null}

          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>

        <div className="mt-5 flex items-center justify-between text-xs text-ink-muted">
          <Link to="/forgot-password" className="hover:text-forest-700 hover:underline">
            Forgot password?
          </Link>
          <Link to="/register" className="font-medium text-forest-700 hover:underline">
            Create an account
          </Link>
        </div>
      </Card>
    </div>
  );
}

export function RegisterPage() {
  const { register: signUp } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const {
    register,
    watch,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof RegisterRequestSchema>>({
    resolver: zodResolver(RegisterRequestSchema),
    defaultValues: { locale: 'en' },
  });

  const pw = watch('password') ?? '';
  const strength = passwordStrength(pw);

  const onSubmit = async (values: z.infer<typeof RegisterRequestSchema>) => {
    setServerError(null);
    try {
      await signUp(values.name, values.email, values.password);
      navigate('/app', { replace: true });
    } catch (err) {
      setServerError(
        err instanceof ApiError ? err.message : 'Unable to create account. Please try again.'
      );
    }
  };

  return (
    <div className="mx-auto max-w-md px-3.5 py-8 sm:px-4 sm:py-14">
      <DatabaseStatusBanner />
      <Card className="p-5 sm:p-7">
        <h1 className="font-display text-2xl font-semibold text-forest-900 sm:text-3xl">Create account</h1>
        <p className="mt-1 text-sm text-ink-muted">Save scans, set allergen alerts, and compare products.</p>

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
          <div>
            <label htmlFor="reg-name" className="mb-1 block text-sm font-medium text-ink">
              Full name
            </label>
            <Input id="reg-name" autoComplete="name" {...register('name')} />
            {errors.name ? <p className="mt-1 text-xs text-danger">{errors.name.message}</p> : null}
          </div>
          <div>
            <label htmlFor="reg-email" className="mb-1 block text-sm font-medium text-ink">
              Email
            </label>
            <Input id="reg-email" type="email" autoComplete="email" {...register('email')} />
            {errors.email ? <p className="mt-1 text-xs text-danger">{errors.email.message}</p> : null}
          </div>
          <div>
            <label htmlFor="reg-password" className="mb-1 block text-sm font-medium text-ink">
              Password
            </label>
            <div className="relative">
              <Input
                id="reg-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                className="pr-11"
                {...register('password')}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-ink-subtle hover:text-ink"
              >
                {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
            {pw ? (
              <div className="mt-1.5 space-y-1">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/5">
                  <div
                    className="h-full transition-all"
                    style={{ width: `${strength.pct}%`, backgroundColor: strength.color }}
                  />
                </div>
                <p className="text-[11px] text-ink-muted">Strength: {strength.label} (min 8 chars, include a number)</p>
              </div>
            ) : null}
            {errors.password ? <p className="mt-1 text-xs text-danger">{errors.password.message}</p> : null}
          </div>

          {serverError ? (
            <p role="alert" className="rounded-xl bg-danger-bg px-3 py-2 text-xs text-danger-ink">
              {serverError}
            </p>
          ) : null}

          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? 'Creating account…' : 'Create account'}
          </Button>
        </form>

        <p className="mt-5 text-center text-xs text-ink-muted">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-forest-700 hover:underline">
            Sign in
          </Link>
        </p>
      </Card>
    </div>
  );
}

export function ForgotPasswordPage() {
  const [message, setMessage] = useState<string | null>(null);
  const { register, handleSubmit, formState: { isSubmitting, errors } } = useForm<
    z.infer<typeof ForgotPasswordRequestSchema>
  >({ resolver: zodResolver(ForgotPasswordRequestSchema) });

  const onSubmit = async (values: z.infer<typeof ForgotPasswordRequestSchema>) => {
    const res = await api.post<{ message: string }>('/auth/forgot-password', values);
    setMessage(res.message);
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <Card className="p-7">
        <h1 className="font-display text-2xl font-semibold text-forest-900">Reset password</h1>
        <p className="mt-1 text-sm text-ink-muted">Enter your email to request a reset link.</p>
        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
          <Input type="email" placeholder="you@example.com" {...register('email')} />
          {errors.email ? <p className="text-xs text-danger">{errors.email.message}</p> : null}
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            Send reset instructions
          </Button>
          {message ? (
            <p className="rounded-xl bg-mint-50 p-3 text-xs text-forest-900">{message}</p>
          ) : null}
        </form>
        <Link to="/login" className="mt-4 inline-block text-xs text-forest-700 hover:underline">
          ← Back to sign in
        </Link>
      </Card>
    </div>
  );
}

export function ResetPasswordPage() {
  const [status, setStatus] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const { register, handleSubmit, formState: { isSubmitting } } = useForm<
    z.infer<typeof ResetPasswordRequestSchema>
  >({ resolver: zodResolver(ResetPasswordRequestSchema) });

  const onSubmit = async (values: z.infer<typeof ResetPasswordRequestSchema>) => {
    setErr(null);
    try {
      const res = await api.post<{ message: string }>('/auth/reset-password', values);
      setStatus(res.message);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Unable to reset password.');
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <Card className="p-7">
        <h1 className="font-display text-2xl font-semibold text-forest-900">Set new password</h1>
        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
          <Input placeholder="Reset token" {...register('token')} />
          <div className="relative">
            <Input
              type={showPassword ? 'text' : 'password'}
              placeholder="New password (min 8 chars + number)"
              className="pr-11"
              {...register('password')}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-ink-subtle hover:text-ink"
            >
              {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
          {err ? <p className="text-xs text-danger">{err}</p> : null}
          {status ? <p className="text-xs text-forest-700">{status}</p> : null}
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            Update password
          </Button>
        </form>
      </Card>
    </div>
  );
}
