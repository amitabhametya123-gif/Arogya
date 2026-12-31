import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Pencil,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ApiError, apiRequest } from '../../lib/api.js';
import { formatDate } from '../../lib/formatters.js';
import { ThemeToggleButton } from '../../lib/theme.js';
import { RatingBadge } from '../../components/domain/ScorePrimitives.js';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  Input,
  Modal,
  Skeleton,
  Tabs,
} from '../../components/ui/index.js';

type AdminTab =
  | 'overview'
  | 'users'
  | 'products'
  | 'verification'
  | 'scans'
  | 'rules'
  | 'submissions'
  | 'errors';

interface AdminStats {
  totalUsers: number;
  newUsersToday: number;
  newUsersThisWeek: number;
  products: number;
  productsBySource: {
    own: number;
    openfoodfacts: number;
    openbeautyfacts: number;
    user_photo: number;
  };
  ingredients: number;
  references: number;
  totalScans: number;
  scansToday: number;
  pendingSubmissions: number;
  unverifiedProducts: number;
  errorsLast24h: number;
  recentScans: ScanRow[];
}

interface ScanRow {
  id: string;
  kind: string;
  status: string;
  createdAt: string;
  userName: string;
  userEmail: string;
  productId: string | null;
  productName: string;
  score: number | null;
  rating: string | null;
}

interface UserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: string;
  lastActive: string;
  _count: { scans: number; favorites: number };
}

interface ProductRow {
  id: string;
  name: string;
  category: string;
  subcategory: string | null;
  quantity: string | null;
  barcode: string | null;
  source: 'OFF' | 'OBF' | 'USER' | 'ADMIN';
  verified: boolean;
  verificationStatus: string;
  createdAt: string;
  updatedAt: string;
  latestScore: number | null;
  latestRating: string | null;
  brand?: { name: string } | null;
  dataSourceInfo?: { key: string; label: string; verified: boolean };
}

function adminGet<T>(path: string) {
  return apiRequest<T>(path, { method: 'GET', retryOn401: false });
}

function adminSend<T>(path: string, method: 'POST' | 'PATCH' | 'DELETE', body?: unknown) {
  return apiRequest<T>(path, {
    method,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    retryOn401: false,
  });
}

function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (next: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(total, page * pageSize);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-ink-muted">
      <span>
        Showing {start}–{end} of {total}
      </span>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft className="h-3.5 w-3.5" /> Prev
        </Button>
        <span className="font-medium text-ink">
          Page {page} / {totalPages}
        </span>
        <Button
          size="sm"
          variant="outline"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}

const SOURCE_LABELS: Record<string, string> = {
  OFF: 'Open Food Facts',
  OBF: 'Open Beauty Facts',
  USER: 'User photo',
  ADMIN: 'Own (admin)',
};

export function AdminPage({ adminEmail }: { adminEmail?: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [actionError, setActionError] = useState<string | null>(null);

  // Users search & pagination
  const [userSearch, setUserSearch] = useState('');
  const [userPage, setUserPage] = useState(1);
  const USER_PAGE_SIZE = 15;

  // Products search, filter & pagination
  const [productSearch, setProductSearch] = useState('');
  const [productSource, setProductSource] = useState<'ALL' | 'ADMIN' | 'OFF' | 'OBF' | 'USER'>('ALL');
  const [productVerified, setProductVerified] = useState<'all' | 'true' | 'false'>('all');
  const [productPage, setProductPage] = useState(1);
  const PRODUCT_PAGE_SIZE = 15;

  // Verification queue pagination
  const [verifyPage, setVerifyPage] = useState(1);
  // Scans pagination
  const [scansPage, setScansPage] = useState(1);

  // Edit product modal
  const [editing, setEditing] = useState<ProductRow | null>(null);
  const [editName, setEditName] = useState('');
  const [editBrand, setEditBrand] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editBarcode, setEditBarcode] = useState('');
  const [editQuantity, setEditQuantity] = useState('');
  const [editVerified, setEditVerified] = useState(false);
  const [editBusy, setEditBusy] = useState(false);

  // Delete confirm modal
  const [deleting, setDeleting] = useState<ProductRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const [previewResult, setPreviewResult] = useState<{
    version: string;
    sampleSize: number;
    diffs: Array<{
      productName: string;
      currentScore: number | null;
      previewScore: number | null;
      delta: number | null;
    }>;
  } | null>(null);

  const handleLogout = async () => {
    try {
      await adminSend('/admin/auth/logout', 'POST');
    } catch {
      // Clear local cache regardless
    }
    qc.removeQueries({ queryKey: ['admin-session'] });
    qc.removeQueries({ queryKey: ['admin'] });
    navigate('/admin/login', { replace: true });
  };

  const statsQuery = useQuery({
    queryKey: ['admin', 'stats'],
    queryFn: () => adminGet<AdminStats>('/admin/stats'),
  });

  const usersQuery = useQuery({
    queryKey: ['admin', 'users', userSearch.trim(), userPage],
    enabled: tab === 'users',
    queryFn: () =>
      adminGet<{ items: UserRow[]; total: number; page: number; pageSize: number }>(
        `/admin/users?q=${encodeURIComponent(userSearch.trim())}&page=${userPage}&pageSize=${USER_PAGE_SIZE}`
      ),
  });

  const productsQuery = useQuery({
    queryKey: ['admin', 'products', productSearch.trim(), productSource, productVerified, productPage],
    enabled: tab === 'products',
    queryFn: () =>
      adminGet<{ items: ProductRow[]; total: number; page: number; pageSize: number }>(
        `/admin/products?q=${encodeURIComponent(productSearch.trim())}&source=${productSource}&verified=${productVerified}&page=${productPage}&pageSize=${PRODUCT_PAGE_SIZE}`
      ),
  });

  const verificationQuery = useQuery({
    queryKey: ['admin', 'verification', verifyPage],
    enabled: tab === 'verification',
    queryFn: () =>
      adminGet<{ items: ProductRow[]; total: number; page: number; pageSize: number }>(
        `/admin/verification-queue?page=${verifyPage}&pageSize=15`
      ),
  });

  const scansQuery = useQuery({
    queryKey: ['admin', 'scans', scansPage],
    enabled: tab === 'scans',
    queryFn: () =>
      adminGet<{ items: ScanRow[]; total: number; page: number; pageSize: number }>(
        `/admin/scans?page=${scansPage}&pageSize=20`
      ),
  });

  const rulesQuery = useQuery({
    queryKey: ['admin', 'rules'],
    enabled: tab === 'rules',
    queryFn: () =>
      adminGet<{
        items: Array<{ id: string; type: string; version: string; status: string; changelog: string }>;
      }>('/admin/scoring-rules'),
  });

  const submissionsQuery = useQuery({
    queryKey: ['admin', 'submissions'],
    enabled: tab === 'submissions',
    queryFn: () =>
      adminGet<{
        items: Array<{
          id: string;
          status: string;
          createdAt: string;
          payload: { name?: string; category?: string; type?: string };
          submitter: { email: string };
        }>;
      }>('/admin/submissions'),
  });

  const errorsQuery = useQuery({
    queryKey: ['admin', 'errors'],
    enabled: tab === 'errors',
    queryFn: () =>
      adminGet<{
        items: Array<{ id: string; scope: string; code: string; message: string; createdAt: string }>;
      }>('/admin/errors'),
  });

  const openEditModal = (p: ProductRow) => {
    setActionError(null);
    setEditing(p);
    setEditName(p.name);
    setEditBrand(p.brand?.name ?? '');
    setEditCategory(p.category);
    setEditBarcode(p.barcode ?? '');
    setEditQuantity(p.quantity ?? '');
    setEditVerified(Boolean(p.verified));
  };

  const saveEditProduct = async () => {
    if (!editing) return;
    setActionError(null);
    setEditBusy(true);
    try {
      await adminSend(`/admin/products/${editing.id}`, 'PATCH', {
        name: editName.trim(),
        brandName: editBrand.trim() || null,
        category: editCategory.trim(),
        barcode: editBarcode.trim() || null,
        quantity: editQuantity.trim() || null,
        verified: editVerified,
      });
      setEditing(null);
      await qc.invalidateQueries({ queryKey: ['admin'] });
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Could not update product.');
    } finally {
      setEditBusy(false);
    }
  };

  const confirmDeleteProduct = async () => {
    if (!deleting) return;
    setActionError(null);
    setDeleteBusy(true);
    try {
      await adminSend(`/admin/products/${deleting.id}`, 'DELETE');
      setDeleting(null);
      await qc.invalidateQueries({ queryKey: ['admin'] });
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Could not delete product.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const toggleVerify = async (productId: string, status: 'VERIFIED' | 'UNVERIFIED' | 'REJECTED') => {
    setActionError(null);
    try {
      await adminSend('/admin/verification-queue', 'POST', { productId, status });
      await qc.invalidateQueries({ queryKey: ['admin'] });
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Could not update verification status.');
    }
  };

  const handleSubmission = async (id: string, action: 'approve' | 'reject') => {
    setActionError(null);
    await adminSend(`/admin/submissions/${id}/${action}`, 'POST', {});
    await qc.invalidateQueries({ queryKey: ['admin'] });
  };

  const previewRule = async (id: string) => {
    const res = await adminSend<NonNullable<typeof previewResult>>(
      `/admin/scoring-rules/${id}/preview`,
      'POST',
      {}
    );
    setPreviewResult(res);
  };

  const publishRule = async (id: string) => {
    await adminSend(`/admin/scoring-rules/${id}/publish`, 'POST', {});
    await qc.invalidateQueries({ queryKey: ['admin', 'rules'] });
  };

  const stats = statsQuery.data;

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Standalone Admin Header (completely separate from user app) */}
      <header className="pt-safe sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-forest-700 text-white">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="font-display text-lg font-semibold leading-none text-forest-900">
                AROGYA Admin
              </p>
              {adminEmail ? (
                <p className="mt-0.5 text-[11px] text-ink-muted">{adminEmail}</p>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggleButton />
            <Button variant="outline" size="sm" onClick={handleLogout}>
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Logout
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <Tabs
          tabs={[
            { id: 'overview', label: 'Overview' },
            { id: 'users', label: 'Users', count: stats?.totalUsers },
            { id: 'products', label: 'Products', count: stats?.products },
            { id: 'verification', label: 'Unverified', count: stats?.unverifiedProducts },
            { id: 'scans', label: 'Recent scans', count: stats?.totalScans },
            { id: 'rules', label: 'Scoring rules' },
            { id: 'submissions', label: 'Submissions', count: stats?.pendingSubmissions },
            { id: 'errors', label: 'Error log', count: stats?.errorsLast24h },
          ]}
          active={tab}
          onChange={(t) => {
            setActionError(null);
            setTab(t as AdminTab);
          }}
        />

        {actionError ? (
          <div
            role="alert"
            className="rounded-xl border border-danger/30 bg-danger-bg px-4 py-2.5 text-xs text-danger-ink"
          >
            {actionError}
          </div>
        ) : null}

        {/* OVERVIEW TAB */}
        {tab === 'overview' ? (
          statsQuery.isLoading ? (
            <Skeleton className="h-48" />
          ) : statsQuery.isError ? (
            <ErrorState message="Could not load admin statistics." onRetry={() => statsQuery.refetch()} />
          ) : stats ? (
            <div className="space-y-6">
              {/* Primary KPI cards */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card className="p-5">
                  <p className="text-xs font-medium text-ink-muted">Total users</p>
                  <p className="mt-1 font-display text-3xl font-semibold text-forest-900">
                    {stats.totalUsers}
                  </p>
                  <p className="mt-1 text-[11px] text-ink-subtle">
                    +{stats.newUsersToday} today · +{stats.newUsersThisWeek} this week
                  </p>
                </Card>

                <Card className="p-5">
                  <p className="text-xs font-medium text-ink-muted">Total scans</p>
                  <p className="mt-1 font-display text-3xl font-semibold text-forest-900">
                    {stats.totalScans}
                  </p>
                  <p className="mt-1 text-[11px] text-ink-subtle">
                    {stats.scansToday} scans today
                  </p>
                </Card>

                <Card className="p-5">
                  <p className="text-xs font-medium text-ink-muted">Total products</p>
                  <p className="mt-1 font-display text-3xl font-semibold text-forest-900">
                    {stats.products}
                  </p>
                  <p className="mt-1 text-[11px] text-ink-subtle">
                    {stats.ingredients} ingredients · {stats.references} refs
                  </p>
                </Card>

                <Card className="p-5">
                  <p className="text-xs font-medium text-ink-muted">Unverified review queue</p>
                  <p className="mt-1 font-display text-3xl font-semibold text-forest-900">
                    {stats.unverifiedProducts}
                  </p>
                  <p className="mt-1 text-[11px] text-ink-subtle">
                    {stats.pendingSubmissions} user submissions pending
                  </p>
                </Card>
              </div>

              {/* Products by Source */}
              <Card className="p-5">
                <h2 className="text-sm font-semibold text-ink">Products in database by source</h2>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-line bg-canvas p-3.5">
                    <p className="text-xs text-ink-muted">Own (admin)</p>
                    <p className="mt-1 font-display text-2xl font-semibold text-forest-900">
                      {stats.productsBySource.own}
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-canvas p-3.5">
                    <p className="text-xs text-ink-muted">Open Food Facts</p>
                    <p className="mt-1 font-display text-2xl font-semibold text-forest-900">
                      {stats.productsBySource.openfoodfacts}
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-canvas p-3.5">
                    <p className="text-xs text-ink-muted">Open Beauty Facts</p>
                    <p className="mt-1 font-display text-2xl font-semibold text-forest-900">
                      {stats.productsBySource.openbeautyfacts}
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-canvas p-3.5">
                    <p className="text-xs text-ink-muted">User photo</p>
                    <p className="mt-1 font-display text-2xl font-semibold text-forest-900">
                      {stats.productsBySource.user_photo}
                    </p>
                  </div>
                </div>
              </Card>

              {/* Recent Scans Preview */}
              <Card className="space-y-3 p-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-ink">Recent scans</h2>
                  <button
                    type="button"
                    onClick={() => setTab('scans')}
                    className="text-xs font-medium text-forest-700 hover:underline"
                  >
                    View all →
                  </button>
                </div>
                {stats.recentScans.length === 0 ? (
                  <p className="text-xs text-ink-muted">No scans recorded yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-line text-ink-muted">
                          <th className="py-2 pr-3 font-medium">Product</th>
                          <th className="py-2 pr-3 font-medium">User</th>
                          <th className="py-2 pr-3 font-medium">Type</th>
                          <th className="py-2 pr-3 font-medium">Score</th>
                          <th className="py-2 font-medium">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {stats.recentScans.slice(0, 8).map((s) => (
                          <tr key={s.id}>
                            <td className="py-2.5 pr-3 font-medium text-ink">{s.productName}</td>
                            <td className="py-2.5 pr-3 text-ink-muted">{s.userEmail || s.userName}</td>
                            <td className="py-2.5 pr-3">
                              <Badge tone="neutral">{s.kind}</Badge>
                            </td>
                            <td className="py-2.5 pr-3">
                              {s.score != null ? (
                                <span className="inline-flex items-center gap-2">
                                  <span className="font-semibold text-forest-900">
                                    {Math.round(s.score)}/100
                                  </span>
                                  {s.rating ? <RatingBadge rating={s.rating} size="sm" /> : null}
                                </span>
                              ) : (
                                <span className="text-ink-subtle">—</span>
                              )}
                            </td>
                            <td className="py-2.5 text-ink-subtle">{formatDate(s.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>
          ) : null
        ) : tab === 'users' ? (
          /* USERS TAB */
          <Card className="space-y-4 p-5">
            <div className="relative max-w-md">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-ink-subtle" />
              <Input
                type="search"
                value={userSearch}
                onChange={(e) => {
                  setUserSearch(e.target.value);
                  setUserPage(1);
                }}
                placeholder="Search users by name or email…"
                className="pl-9"
              />
            </div>

            {usersQuery.isLoading ? (
              <Skeleton className="h-40" />
            ) : usersQuery.isError ? (
              <ErrorState message="Could not load users." onRetry={() => usersQuery.refetch()} />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-muted">
                        <th className="py-2.5 pr-4 font-medium">Name</th>
                        <th className="py-2.5 pr-4 font-medium">Email</th>
                        <th className="py-2.5 pr-4 font-medium">Signup date</th>
                        <th className="py-2.5 pr-4 font-medium">Last active</th>
                        <th className="py-2.5 font-medium">Scans</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {(usersQuery.data?.items ?? []).length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-xs text-ink-muted">
                            No users match your search.
                          </td>
                        </tr>
                      ) : (
                        usersQuery.data!.items.map((u) => (
                          <tr key={u.id}>
                            <td className="py-3 pr-4 font-medium text-ink">{u.name}</td>
                            <td className="py-3 pr-4 text-ink-muted">{u.email}</td>
                            <td className="py-3 pr-4 text-xs text-ink-muted">
                              {formatDate(u.createdAt)}
                            </td>
                            <td className="py-3 pr-4 text-xs text-ink-muted">
                              {formatDate(u.lastActive)}
                            </td>
                            <td className="py-3 text-xs font-medium text-ink">
                              {u._count.scans}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  page={userPage}
                  pageSize={USER_PAGE_SIZE}
                  total={usersQuery.data?.total ?? 0}
                  onPageChange={setUserPage}
                />
              </>
            )}
          </Card>
        ) : tab === 'products' ? (
          /* PRODUCTS TAB */
          <Card className="space-y-4 p-5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-ink-subtle" />
                <Input
                  type="search"
                  value={productSearch}
                  onChange={(e) => {
                    setProductSearch(e.target.value);
                    setProductPage(1);
                  }}
                  placeholder="Search by name, brand, barcode, or category…"
                  className="pl-9"
                />
              </div>
              <select
                value={productSource}
                onChange={(e) => {
                  setProductSource(e.target.value as typeof productSource);
                  setProductPage(1);
                }}
                aria-label="Filter by source"
                className="rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink"
              >
                <option value="ALL">All sources</option>
                <option value="ADMIN">Own (admin)</option>
                <option value="OFF">Open Food Facts</option>
                <option value="OBF">Open Beauty Facts</option>
                <option value="USER">User photo</option>
              </select>
              <select
                value={productVerified}
                onChange={(e) => {
                  setProductVerified(e.target.value as typeof productVerified);
                  setProductPage(1);
                }}
                aria-label="Filter by verification status"
                className="rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink"
              >
                <option value="all">All status</option>
                <option value="true">Verified</option>
                <option value="false">Unverified</option>
              </select>
            </div>

            {productsQuery.isLoading ? (
              <Skeleton className="h-48" />
            ) : productsQuery.isError ? (
              <ErrorState message="Could not load products." onRetry={() => productsQuery.refetch()} />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-muted">
                        <th className="py-2.5 pr-4 font-medium">Product</th>
                        <th className="py-2.5 pr-4 font-medium">Barcode</th>
                        <th className="py-2.5 pr-4 font-medium">Source</th>
                        <th className="py-2.5 pr-4 font-medium">Status</th>
                        <th className="py-2.5 pr-4 font-medium">Score</th>
                        <th className="py-2.5 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {(productsQuery.data?.items ?? []).length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-xs text-ink-muted">
                            No products match your search/filters.
                          </td>
                        </tr>
                      ) : (
                        productsQuery.data!.items.map((p) => (
                          <tr key={p.id}>
                            <td className="py-3 pr-4">
                              <p className="font-medium text-ink">{p.name}</p>
                              <p className="text-xs text-ink-subtle">
                                {p.brand?.name ? `${p.brand.name} · ` : ''}
                                {p.category}
                              </p>
                            </td>
                            <td className="py-3 pr-4 font-mono text-xs text-ink-muted">
                              {p.barcode ?? '—'}
                            </td>
                            <td className="py-3 pr-4">
                              <Badge tone={p.source === 'USER' ? 'caution' : 'neutral'}>
                                {SOURCE_LABELS[p.source] ?? p.source}
                              </Badge>
                            </td>
                            <td className="py-3 pr-4">
                              <Badge tone={p.verified ? 'mint' : 'neutral'}>
                                {p.verified ? 'Verified' : 'Unverified'}
                              </Badge>
                            </td>
                            <td className="py-3 pr-4 text-xs font-semibold text-forest-900">
                              {p.latestScore != null ? `${Math.round(p.latestScore)}/100` : '—'}
                            </td>
                            <td className="py-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  size="sm"
                                  variant={p.verified ? 'outline' : 'secondary'}
                                  onClick={() =>
                                    toggleVerify(p.id, p.verified ? 'UNVERIFIED' : 'VERIFIED')
                                  }
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  {p.verified ? 'Unverify' : 'Verify'}
                                </Button>
                                <Button size="sm" variant="outline" onClick={() => openEditModal(p)}>
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                                <Button size="sm" variant="danger" onClick={() => setDeleting(p)}>
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  page={productPage}
                  pageSize={PRODUCT_PAGE_SIZE}
                  total={productsQuery.data?.total ?? 0}
                  onPageChange={setProductPage}
                />
              </>
            )}
          </Card>
        ) : tab === 'verification' ? (
          /* UNVERIFIED REVIEW QUEUE */
          <div className="space-y-3">
            {verificationQuery.isLoading ? (
              <Skeleton className="h-40" />
            ) : (verificationQuery.data?.items?.length ?? 0) === 0 ? (
              <Card className="p-6 text-center text-sm text-ink-muted">
                All products are verified.
              </Card>
            ) : (
              <>
                {verificationQuery.data!.items.map((p) => (
                  <Card key={p.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div>
                      <p className="font-semibold text-ink">{p.name}</p>
                      <p className="text-xs text-ink-muted">
                        {p.brand?.name ? `${p.brand.name} · ` : ''}
                        {p.category} · {SOURCE_LABELS[p.source] ?? p.source}
                        {p.barcode ? ` · ${p.barcode}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" onClick={() => toggleVerify(p.id, 'VERIFIED')}>
                        Verify
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => openEditModal(p)}>
                        Edit
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => toggleVerify(p.id, 'REJECTED')}>
                        Reject
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => setDeleting(p)}>
                        Delete
                      </Button>
                    </div>
                  </Card>
                ))}
                <Pagination
                  page={verifyPage}
                  pageSize={15}
                  total={verificationQuery.data?.total ?? 0}
                  onPageChange={setVerifyPage}
                />
              </>
            )}
          </div>
        ) : tab === 'scans' ? (
          /* ALL RECENT SCANS */
          <Card className="space-y-4 p-5">
            {scansQuery.isLoading ? (
              <Skeleton className="h-48" />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-muted">
                        <th className="py-2.5 pr-4 font-medium">Product</th>
                        <th className="py-2.5 pr-4 font-medium">User</th>
                        <th className="py-2.5 pr-4 font-medium">Type</th>
                        <th className="py-2.5 pr-4 font-medium">Status</th>
                        <th className="py-2.5 pr-4 font-medium">Score</th>
                        <th className="py-2.5 font-medium">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {(scansQuery.data?.items ?? []).map((s) => (
                        <tr key={s.id}>
                          <td className="py-3 pr-4 font-medium text-ink">{s.productName}</td>
                          <td className="py-3 pr-4 text-xs text-ink-muted">
                            {s.userName} ({s.userEmail})
                          </td>
                          <td className="py-3 pr-4">
                            <Badge tone="neutral">{s.kind}</Badge>
                          </td>
                          <td className="py-3 pr-4 text-xs text-ink-muted">{s.status}</td>
                          <td className="py-3 pr-4">
                            {s.score != null ? (
                              <span className="inline-flex items-center gap-2 text-xs">
                                <span className="font-semibold text-forest-900">
                                  {Math.round(s.score)}/100
                                </span>
                                {s.rating ? <RatingBadge rating={s.rating} size="sm" /> : null}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-3 text-xs text-ink-subtle">{formatDate(s.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  page={scansPage}
                  pageSize={20}
                  total={scansQuery.data?.total ?? 0}
                  onPageChange={setScansPage}
                />
              </>
            )}
          </Card>
        ) : tab === 'rules' ? (
          <div className="space-y-4">
            {(rulesQuery.data?.items ?? []).map((r) => (
              <Card key={r.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-ink">{r.version}</span>
                    <Badge tone={r.status === 'ACTIVE' ? 'forest' : 'neutral'}>{r.status}</Badge>
                    <Badge>{r.type}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">{r.changelog}</p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => previewRule(r.id)}>
                    Preview impact
                  </Button>
                  {r.status === 'DRAFT' ? (
                    <Button size="sm" onClick={() => publishRule(r.id)}>
                      Publish
                    </Button>
                  ) : null}
                </div>
              </Card>
            ))}
            {previewResult ? (
              <Card className="p-4">
                <p className="text-sm font-semibold text-ink">
                  Preview for {previewResult.version} ({previewResult.sampleSize} sample products)
                </p>
                <ul className="mt-2 space-y-1 text-xs text-ink-muted">
                  {previewResult.diffs.map((d, i) => (
                    <li key={i}>
                      {d.productName}: {d.currentScore ?? '—'} → {d.previewScore ?? '—'} (Δ {d.delta ?? '—'})
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
          </div>
        ) : tab === 'submissions' ? (
          <div className="space-y-3">
            {(submissionsQuery.data?.items ?? []).length === 0 ? (
              <Card className="p-6 text-center text-sm text-ink-muted">No submissions yet.</Card>
            ) : (
              submissionsQuery.data!.items.map((s) => (
                <Card key={s.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div>
                    <p className="font-semibold text-ink">{s.payload.name ?? 'Unnamed submission'}</p>
                    <p className="text-xs text-ink-muted">
                      {s.payload.type} · {s.payload.category} · by {s.submitter.email} · {formatDate(s.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={s.status === 'PENDING' ? 'caution' : 'neutral'}>{s.status}</Badge>
                    {s.status === 'PENDING' ? (
                      <>
                        <Button size="sm" onClick={() => handleSubmission(s.id, 'approve')}>
                          Approve
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => handleSubmission(s.id, 'reject')}>
                          Reject
                        </Button>
                      </>
                    ) : null}
                  </div>
                </Card>
              ))
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {(errorsQuery.data?.items ?? []).length === 0 ? (
              <Card className="p-6 text-center text-sm text-ink-muted">No errors logged.</Card>
            ) : (
              errorsQuery.data!.items.map((err) => (
                <Card key={err.id} className="p-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-danger-ink">
                      [{err.scope}] {err.code}
                    </span>
                    <span className="text-ink-subtle">{formatDate(err.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-ink-muted">{err.message}</p>
                </Card>
              ))
            )}
          </div>
        )}
      </main>

      {/* Edit Product Modal */}
      <Modal open={Boolean(editing)} title="Edit product" onClose={() => setEditing(null)}>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink">Product name</label>
            <Input value={editName} onChange={(e) => setEditName(e.target.value)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">Brand</label>
              <Input value={editBrand} onChange={(e) => setEditBrand(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">Category</label>
              <Input value={editCategory} onChange={(e) => setEditCategory(e.target.value)} />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">Barcode (8–14 digits)</label>
              <Input value={editBarcode} onChange={(e) => setEditBarcode(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">Quantity</label>
              <Input value={editQuantity} onChange={(e) => setEditQuantity(e.target.value)} />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 pt-1 text-sm text-ink">
            <input
              type="checkbox"
              checked={editVerified}
              onChange={(e) => setEditVerified(e.target.checked)}
            />
            Verified product
          </label>
          <div className="flex justify-end gap-2 pt-3">
            <Button variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button
              onClick={saveEditProduct}
              disabled={editBusy || !editName.trim() || !editCategory.trim()}
            >
              {editBusy ? 'Saving…' : 'Save changes'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Delete Product Modal */}
      <Modal
        open={Boolean(deleting)}
        title="Delete product?"
        onClose={() => setDeleting(null)}
      >
        <p className="text-sm text-ink-muted">
          Permanently remove <strong className="text-ink">{deleting?.name}</strong> from the
          database? This cannot be undone.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setDeleting(null)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirmDeleteProduct} disabled={deleteBusy}>
            {deleteBusy ? 'Deleting…' : 'Delete product'}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
