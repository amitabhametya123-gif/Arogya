import React, { useEffect } from 'react';
import { AlertCircle, Inbox, Leaf, X } from 'lucide-react';
import { cn } from '../../lib/formatters.js';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  type = 'button',
  ...props
}: ButtonProps) {
  const variants = {
    primary: 'bg-forest-700 text-white hover:bg-forest-900 disabled:opacity-50',
    secondary: 'bg-mint-50 text-forest-900 border border-mint-300 hover:bg-mint-100',
    outline: 'bg-surface text-ink border border-line hover:bg-mint-50/50',
    ghost: 'bg-transparent text-ink hover:bg-black/5',
    danger: 'bg-danger text-white hover:opacity-90 disabled:opacity-50',
  };
  const sizes = {
    sm: 'min-h-[36px] px-3 py-1.5 text-xs rounded-xl gap-1.5',
    md: 'min-h-[44px] px-4 py-2.5 text-sm rounded-xl gap-2',
    lg: 'min-h-[48px] px-6 py-3.5 text-base rounded-2xl gap-2.5',
  };

  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    />
  );
}

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-card border border-line bg-surface p-5 shadow-soft',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: React.ReactNode;
  tone?: 'neutral' | 'forest' | 'mint' | 'caution' | 'danger';
  className?: string;
}) {
  const tones = {
    neutral: 'bg-canvas text-ink-muted border-line',
    forest: 'bg-forest-700 text-white border-forest-700',
    mint: 'bg-mint-50 text-forest-900 border-mint-300',
    caution: 'bg-caution-bg text-caution-ink border-caution',
    danger: 'bg-danger-bg text-danger-ink border-danger/40',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium',
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(function Input({ className, ...props }, ref) {
  return (
    <input
      ref={ref}
      className={cn(
        'w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-base sm:text-sm text-ink placeholder:text-ink-subtle focus:border-forest-700 focus:outline-none focus:ring-2 focus:ring-forest-700/15',
        className
      )}
      {...props}
    />
  );
});

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className, ...props }, ref) {
  return (
    <textarea
      ref={ref}
      className={cn(
        'w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-base sm:text-sm text-ink placeholder:text-ink-subtle focus:border-forest-700 focus:outline-none focus:ring-2 focus:ring-forest-700/15',
        className
      )}
      {...props}
    />
  );
});

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded-xl bg-black/5', className)}
    />
  );
}

export function ArogyaLoader({
  label = 'Loading…',
  fullHeight = false,
  className,
}: {
  label?: string;
  fullHeight?: boolean;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex flex-col items-center justify-center gap-3',
        fullHeight ? 'min-h-[60vh]' : 'py-12',
        className
      )}
    >
      <div className="relative flex h-12 w-12 items-center justify-center">
        <span
          aria-hidden="true"
          className="arogya-ring-spin absolute inset-0 rounded-full border-2 border-mint-300 border-t-forest-700"
        />
        <span className="arogya-leaf-pulse flex h-8 w-8 items-center justify-center rounded-full bg-mint-50 text-forest-700">
          <Leaf className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>
      {label ? <p className="text-xs font-medium text-ink-muted">{label}</p> : null}
    </div>
  );
}

export function Tabs({
  tabs,
  active,
  onChange,
}: {
  tabs: Array<{ id: string; label: string; count?: number }>;
  active: string;
  onChange: (id: string) => void;
}) {
  return (
    <div
      role="tablist"
      className="flex gap-1 overflow-x-auto rounded-2xl border border-line bg-surface p-1"
    >
      {tabs.map((tab) => {
        const selected = tab.id === active;
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={selected}
            onClick={() => onChange(tab.id)}
            className={cn(
              'whitespace-nowrap rounded-xl px-4 py-2 text-sm font-medium transition-colors',
              selected
                ? 'bg-forest-700 text-white'
                : 'text-ink-muted hover:bg-mint-50 hover:text-forest-900'
            )}
          >
            {tab.label}
            {tab.count !== undefined ? (
              <span
                className={cn(
                  'ml-1.5 rounded-full px-1.5 py-0.5 text-xs',
                  selected ? 'bg-white/20 text-white' : 'bg-black/5 text-ink-muted'
                )}
              >
                {tab.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-card border border-line bg-surface p-6 shadow-elevated"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="text-xl font-semibold text-forest-900">{title}</h2>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-black/5"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-card border border-dashed border-line bg-surface/70 px-6 py-12 text-center">
      <div className="mb-3 rounded-2xl bg-mint-50 p-3 text-forest-700">
        <Inbox className="h-6 w-6" aria-hidden="true" />
      </div>
      <h3 className="text-lg font-semibold text-ink">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-ink-muted">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-card border border-danger/30 bg-danger-bg px-6 py-10 text-center"
    >
      <AlertCircle className="mb-2 h-7 w-7 text-danger" aria-hidden="true" />
      <h3 className="text-base font-semibold text-danger-ink">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-danger-ink/90">{message}</p>
      {onRetry ? (
        <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}
