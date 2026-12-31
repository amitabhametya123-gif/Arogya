import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarDays,
  Camera,
  Heart,
  Mail,
  Send,
  Shield,
  Sparkles,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { COMMON_ALLERGENS } from '@arogya/shared';
import { api, ApiError } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.js';
import { formatDate } from '../../lib/formatters.js';
import { RatingBadge } from '../../components/domain/ScorePrimitives.js';
import { Badge, Button, Card, Input, Skeleton } from '../../components/ui/index.js';

interface ProfileStats {
  memberSince: string;
  memberDays: number;
  totalScans: number;
  productScans: number;
  ingredientScans: number;
  totalFavorites: number;
  totalSubmissions: number;
  averageScore: number | null;
  scoredCount: number;
}

interface RecentScan {
  id: string;
  kind: 'PRODUCT' | 'INGREDIENTS';
  status: string;
  createdAt: string;
  analysisResults?: Array<{
    totalScore: number | null;
    rating: string;
    product?: { id: string; name: string } | null;
  }>;
}

interface FavoriteItem {
  id: string;
  product: {
    id: string;
    name: string;
    category: string;
    brand?: { name: string } | null;
    analysisResults?: Array<{ totalScore: number | null; rating: string }>;
  };
}

const LOCALE_LABELS: Record<string, string> = {
  en: 'English',
  hi: 'हिन्दी (Hindi)',
  bn: 'বাংলা (Bengali)',
};

function getInitials(name?: string | null): string {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [vegetarian, setVegetarian] = useState(Boolean(user?.dietaryPrefs.vegetarian));
  const [vegan, setVegan] = useState(Boolean(user?.dietaryPrefs.vegan));
  const [diabeticFriendly, setDiabeticFriendly] = useState(Boolean(user?.dietaryPrefs.diabeticFriendly));
  const [glutenFree, setGlutenFree] = useState(Boolean(user?.dietaryPrefs.glutenFree));
  const [allergens, setAllergens] = useState<string[]>(user?.dietaryPrefs.allergens ?? []);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setName(user.name);
    setVegetarian(Boolean(user.dietaryPrefs.vegetarian));
    setVegan(Boolean(user.dietaryPrefs.vegan));
    setDiabeticFriendly(Boolean(user.dietaryPrefs.diabeticFriendly));
    setGlutenFree(Boolean(user.dietaryPrefs.glutenFree));
    setAllergens(user.dietaryPrefs.allergens ?? []);
  }, [user]);

  const statsQuery = useQuery({
    queryKey: ['users', 'me', 'stats'],
    queryFn: () => api.get<ProfileStats>('/users/me/stats'),
  });

  const scansQuery = useQuery({
    queryKey: ['scans', 'profile-preview'],
    queryFn: () => api.get<{ items: RecentScan[] }>('/scans?page=1&pageSize=5'),
  });

  const favoritesQuery = useQuery({
    queryKey: ['favorites'],
    queryFn: () => api.get<{ items: FavoriteItem[] }>('/favorites'),
  });

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSave = async () => {
    setSaved(false);
    setError(null);
    setSaving(true);
    try {
      await api.patch('/users/me', {
        name,
        dietaryPrefs: { vegetarian, vegan, diabeticFriendly, glutenFree, allergens },
      });
      await refreshUser();
      setSaved(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const createdAt = statsQuery.data?.memberSince ?? user?.createdAt;
  const fallbackDays = createdAt
    ? Math.max(1, Math.floor((Date.now() - new Date(createdAt).getTime()) / 86_400_000) + 1)
    : 1;
  const memberDays = statsQuery.data?.memberDays ?? fallbackDays;
  const memberLabel = `Member since ${memberDays} ${memberDays === 1 ? 'day' : 'days'}`;

  const quickAllergens = COMMON_ALLERGENS.slice(0, 12);
  const stats = statsQuery.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold text-forest-900">Profile &amp; Account</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Your account details, scan activity, saved preferences, and dietary highlights.
        </p>
      </div>

      {/* Account Overview Card */}
      <Card className="p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-forest-700 font-display text-2xl font-semibold text-white shadow-soft">
              {getInitials(user?.name)}
            </div>
            <div className="min-w-0">
              <h2 className="truncate font-display text-2xl font-semibold text-forest-900">
                {user?.name ?? 'AROGYA User'}
              </h2>
              <p className="mt-0.5 flex items-center gap-1.5 truncate text-sm text-ink-muted">
                <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{user?.email}</span>
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Badge tone="mint">
                  <CalendarDays className="h-3 w-3" aria-hidden="true" />
                  {memberLabel}
                </Badge>
                <Badge tone="neutral">
                  <Shield className="h-3 w-3" aria-hidden="true" />
                  {user?.role === 'ADMIN' ? 'Admin' : 'Member'}
                </Badge>
                <Badge tone="neutral">{LOCALE_LABELS[user?.locale ?? 'en'] ?? user?.locale}</Badge>
              </div>
            </div>
          </div>

          {createdAt ? (
            <div className="rounded-xl border border-line bg-canvas px-4 py-3 text-left sm:text-right">
              <p className="text-[11px] font-medium uppercase tracking-wide text-ink-subtle">
                Joined on
              </p>
              <p className="mt-0.5 text-sm font-semibold text-ink">{formatDate(createdAt)}</p>
            </div>
          ) : null}
        </div>

        {/* Account Details Grid */}
        <div className="mt-6 grid gap-3 border-t border-line pt-5 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-line bg-canvas/60 p-3">
            <p className="text-ink-subtle">Display name</p>
            <p className="mt-0.5 font-medium text-ink">{user?.name ?? '—'}</p>
          </div>
          <div className="rounded-xl border border-line bg-canvas/60 p-3">
            <p className="text-ink-subtle">Email</p>
            <p className="mt-0.5 truncate font-medium text-ink">{user?.email ?? '—'}</p>
          </div>
          <div className="rounded-xl border border-line bg-canvas/60 p-3">
            <p className="text-ink-subtle">Photo retention</p>
            <p className="mt-0.5 font-medium text-ink">
              {user?.retainImages ? 'Saved for history' : 'Deleted after scan'}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-canvas/60 p-3">
            <p className="text-ink-subtle">Language</p>
            <p className="mt-0.5 font-medium text-ink">
              {LOCALE_LABELS[user?.locale ?? 'en'] ?? user?.locale ?? 'English'}
            </p>
          </div>
        </div>
      </Card>

      {/* Activity Stats */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-medium">Total scans</span>
            <Camera className="h-4 w-4 text-forest-700" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-3xl font-semibold text-forest-900">
            {statsQuery.isLoading ? '—' : stats?.totalScans ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-ink-subtle">
            {stats ? `${stats.productScans} product · ${stats.ingredientScans} ingredient` : 'All scans'}
          </p>
        </Card>

        <Link to="/app/favorites" className="block">
          <Card className="h-full p-4 transition-colors hover:border-forest-700/40">
            <div className="flex items-center justify-between text-ink-muted">
              <span className="text-xs font-medium">Favorites saved</span>
              <Heart className="h-4 w-4 text-forest-700" aria-hidden="true" />
            </div>
            <p className="mt-2 font-display text-3xl font-semibold text-forest-900">
              {statsQuery.isLoading ? '—' : stats?.totalFavorites ?? 0}
            </p>
            <p className="mt-1 text-[11px] text-ink-subtle">View saved products →</p>
          </Card>
        </Link>

        <Card className="p-4">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-medium">Average score</span>
            <Sparkles className="h-4 w-4 text-forest-700" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-3xl font-semibold text-forest-900">
            {statsQuery.isLoading
              ? '—'
              : stats?.averageScore != null
              ? `${stats.averageScore}/100`
              : '—'}
          </p>
          <p className="mt-1 text-[11px] text-ink-subtle">
            {stats && stats.scoredCount > 0
              ? `Across ${stats.scoredCount} scored item${stats.scoredCount === 1 ? '' : 's'}`
              : 'Scan a product to see your average'}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-medium">Submissions</span>
            <Send className="h-4 w-4 text-forest-700" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-3xl font-semibold text-forest-900">
            {statsQuery.isLoading ? '—' : stats?.totalSubmissions ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-ink-subtle">Products sent for review</p>
        </Card>
      </div>

      {/* Recent Scans & Favorites Preview */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">Recent scans</h2>
            <Link to="/app/history" className="text-xs font-medium text-forest-700 hover:underline">
              View all →
            </Link>
          </div>
          {scansQuery.isLoading ? (
            <Skeleton className="h-24" />
          ) : (scansQuery.data?.items?.length ?? 0) === 0 ? (
            <p className="text-xs text-ink-muted">No scans yet.</p>
          ) : (
            <div className="divide-y divide-line">
              {scansQuery.data!.items.map((s) => {
                const latest = s.analysisResults?.[0];
                const dest = latest?.product?.id
                  ? `/app/products/${latest.product.id}/analysis`
                  : `/app/scan/${s.id}/${s.kind === 'PRODUCT' ? 'match' : 'ingredients'}`;
                return (
                  <Link
                    key={s.id}
                    to={dest}
                    className="flex items-center justify-between gap-3 py-2.5 text-sm hover:opacity-80"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">
                        {latest?.product?.name ??
                          (s.kind === 'PRODUCT' ? 'Product Scan' : 'Ingredient Label Scan')}
                      </p>
                      <p className="text-[11px] text-ink-subtle">
                        {s.kind} · {formatDate(s.createdAt)}
                      </p>
                    </div>
                    {latest ? <RatingBadge rating={latest.rating} size="sm" /> : null}
                  </Link>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="space-y-3 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">Saved favorites</h2>
            <Link to="/app/favorites" className="text-xs font-medium text-forest-700 hover:underline">
              Manage →
            </Link>
          </div>
          {favoritesQuery.isLoading ? (
            <Skeleton className="h-24" />
          ) : (favoritesQuery.data?.items?.length ?? 0) === 0 ? (
            <p className="text-xs text-ink-muted">No favorite products saved yet.</p>
          ) : (
            <div className="divide-y divide-line">
              {favoritesQuery.data!.items.slice(0, 5).map((fav) => {
                const latest = fav.product.analysisResults?.[0];
                return (
                  <Link
                    key={fav.id}
                    to={`/app/products/${fav.product.id}/analysis`}
                    className="flex items-center justify-between gap-3 py-2.5 text-sm hover:opacity-80"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">{fav.product.name}</p>
                      <p className="truncate text-[11px] text-ink-subtle">
                        {fav.product.brand?.name ?? fav.product.category}
                      </p>
                    </div>
                    {latest ? <RatingBadge rating={latest.rating} size="sm" /> : null}
                  </Link>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      {/* Editable Preferences */}
      <Card className="space-y-5 p-6">
        <div>
          <h2 className="font-display text-xl font-semibold text-forest-900">
            Edit profile &amp; dietary preferences
          </h2>
          <p className="mt-1 text-xs text-ink-muted">
            Dietary flags and allergens are used strictly to highlight notices alongside scores—not as medical advice.
          </p>
        </div>

        <div>
          <label htmlFor="profile-name" className="mb-1 block text-sm font-medium text-ink">
            Display name
          </label>
          <Input id="profile-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium text-ink">Dietary highlights</p>
          <div className="flex flex-wrap gap-4 text-sm text-ink-muted">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={vegetarian} onChange={(e) => setVegetarian(e.target.checked)} />
              Vegetarian
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={vegan} onChange={(e) => setVegan(e.target.checked)} />
              Vegan
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={glutenFree} onChange={(e) => setGlutenFree(e.target.checked)} />
              Gluten-free
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={diabeticFriendly} onChange={(e) => setDiabeticFriendly(e.target.checked)} />
              Diabetic-friendly highlight
            </label>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium text-ink">Allergens to flag</p>
          <div className="flex flex-wrap gap-2">
            {quickAllergens.map((a) => {
              const active = allergens.includes(a);
              return (
                <button
                  key={a}
                  type="button"
                  onClick={() => toggleAllergen(a)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium capitalize transition-colors ${
                    active
                      ? 'border-forest-700 bg-forest-700 text-white'
                      : 'border-line bg-surface text-ink-muted hover:border-forest-700'
                  }`}
                >
                  {a}
                </button>
              );
            })}
          </div>
        </div>

        {error ? <p className="text-xs text-danger">{error}</p> : null}
        {saved ? <p className="text-xs font-medium text-forest-700">Preferences saved.</p> : null}

        <Button onClick={handleSave} disabled={saving}>
          {saving ? 'Saving…' : 'Save preferences'}
        </Button>
      </Card>
    </div>
  );
}
