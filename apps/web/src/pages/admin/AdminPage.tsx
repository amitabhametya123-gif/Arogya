import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api.js';
import { formatDate } from '../../lib/formatters.js';
import { Badge, Button, Card, EmptyState, ErrorState, Skeleton, Tabs } from '../../components/ui/index.js';

export function AdminPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'overview' | 'verification' | 'rules' | 'submissions' | 'errors'>('overview');
  const [actionError, setActionError] = useState<string | null>(null);
  const [previewResult, setPreviewResult] = useState<{
    version: string;
    sampleSize: number;
    diffs: Array<{ productName: string; currentScore: number | null; previewScore: number | null; delta: number | null }>;
  } | null>(null);

  const statsQuery = useQuery({
    queryKey: ['admin', 'stats'],
    queryFn: () =>
      api.get<{
        users: number;
        products: number;
        ingredients: number;
        references: number;
        scans: number;
        pendingSubmissions: number;
        unverifiedProducts: number;
        errorsLast24h: number;
      }>('/admin/stats'),
  });

  const verificationQuery = useQuery({
    queryKey: ['admin', 'verification'],
    enabled: tab === 'verification',
    queryFn: () =>
      api.get<{
        items: Array<{ id: string; name: string; category: string; source: string; verificationStatus: string }>;
      }>('/admin/verification-queue'),
  });

  const rulesQuery = useQuery({
    queryKey: ['admin', 'rules'],
    enabled: tab === 'rules',
    queryFn: () =>
      api.get<{
        items: Array<{ id: string; type: string; version: string; status: string; changelog: string }>;
      }>('/admin/scoring-rules'),
  });

  const submissionsQuery = useQuery({
    queryKey: ['admin', 'submissions'],
    enabled: tab === 'submissions',
    queryFn: () =>
      api.get<{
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
      api.get<{
        items: Array<{ id: string; scope: string; code: string; message: string; createdAt: string }>;
      }>('/admin/errors'),
  });

  const verifyProduct = async (productId: string, status: 'VERIFIED' | 'REJECTED') => {
    setActionError(null);
    try {
      await api.post('/admin/verification-queue', { productId, status });
      void qc.invalidateQueries({ queryKey: ['admin'] });
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to update product verification.');
    }
  };

  const handleSubmission = async (id: string, action: 'approve' | 'reject') => {
    setActionError(null);
    try {
      await api.post(`/admin/submissions/${id}/${action}`, {});
      void qc.invalidateQueries({ queryKey: ['admin'] });
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to process submission.');
    }
  };

  const previewRule = async (id: string) => {
    setActionError(null);
    try {
      const res = await api.post<NonNullable<typeof previewResult>>(`/admin/scoring-rules/${id}/preview`, {});
      setPreviewResult(res);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to preview scoring rule.');
    }
  };

  const publishRule = async (id: string) => {
    setActionError(null);
    try {
      await api.post(`/admin/scoring-rules/${id}/publish`, {});
      void qc.invalidateQueries({ queryKey: ['admin', 'rules'] });
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to publish scoring rule.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Admin Console</h1>
        <p className="mt-1 text-sm text-ink-muted">Role-guarded management for verification, scoring rules, submissions, and error logs.</p>
      </div>

      <Tabs
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'verification', label: 'Verification queue' },
          { id: 'rules', label: 'Scoring rules' },
          { id: 'submissions', label: 'Submissions' },
          { id: 'errors', label: 'Error log' },
        ]}
        active={tab}
        onChange={(t) => setTab(t as typeof tab)}
      />

      {actionError ? <ErrorState message={actionError} onRetry={() => setActionError(null)} /> : null}

      {tab === 'overview' ? (
        statsQuery.isLoading ? (
          <Skeleton className="h-40" />
        ) : statsQuery.isError ? (
          <ErrorState message="Could not load admin statistics." onRetry={() => statsQuery.refetch()} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Users', value: statsQuery.data?.users ?? 0 },
              { label: 'Products', value: statsQuery.data?.products ?? 0 },
              { label: 'Ingredients', value: statsQuery.data?.ingredients ?? 0 },
              { label: 'Scientific Refs', value: statsQuery.data?.references ?? 0 },
              { label: 'Total Scans', value: statsQuery.data?.scans ?? 0 },
              { label: 'Pending Submissions', value: statsQuery.data?.pendingSubmissions ?? 0 },
              { label: 'Unverified Products', value: statsQuery.data?.unverifiedProducts ?? 0 },
              { label: 'Errors (24h)', value: statsQuery.data?.errorsLast24h ?? 0 },
            ].map((stat) => (
              <Card key={stat.label} className="p-5">
                <p className="text-xs font-medium text-ink-muted">{stat.label}</p>
                <p className="mt-1 tabular-nums font-display text-3xl font-semibold text-ink">{stat.value}</p>
              </Card>
            ))}
          </div>
        )
      ) : tab === 'verification' ? (
        verificationQuery.isLoading ? (
          <Skeleton className="h-32" />
        ) : verificationQuery.isError ? (
          <ErrorState message="Could not load verification queue." onRetry={() => verificationQuery.refetch()} />
        ) : (verificationQuery.data?.items?.length ?? 0) === 0 ? (
          <EmptyState title="Queue is clear" description="No products are waiting for verification." />
        ) : (
          <div className="space-y-3">
            {verificationQuery.data?.items.map((p) => (
              <Card key={p.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <p className="font-semibold text-ink">{p.name}</p>
                  <p className="text-xs text-ink-muted">
                    {p.category} · Source: {p.source} · {p.verificationStatus}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => verifyProduct(p.id, 'VERIFIED')}>
                    Verify
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => verifyProduct(p.id, 'REJECTED')}>
                    Reject
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )
      ) : tab === 'rules' ? (
        rulesQuery.isLoading ? (
          <Skeleton className="h-32" />
        ) : rulesQuery.isError ? (
          <ErrorState message="Could not load scoring rules." onRetry={() => rulesQuery.refetch()} />
        ) : (
          <div className="space-y-4">
            {(rulesQuery.data?.items?.length ?? 0) === 0 ? (
              <EmptyState title="No scoring rule sets" description="Create a scoring rule set draft via the admin API." />
            ) : (
              rulesQuery.data?.items.map((r) => (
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
              ))
            )}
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
        )
      ) : tab === 'submissions' ? (
        submissionsQuery.isLoading ? (
          <Skeleton className="h-32" />
        ) : submissionsQuery.isError ? (
          <ErrorState message="Could not load submissions." onRetry={() => submissionsQuery.refetch()} />
        ) : (submissionsQuery.data?.items?.length ?? 0) === 0 ? (
          <EmptyState title="No submissions yet" description="User-submitted unknown products will appear here." />
        ) : (
          <div className="space-y-3">
            {submissionsQuery.data?.items.map((s) => (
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
                      <Button size="sm" onClick={() => handleSubmission(s.id, 'approve')}>Approve</Button>
                      <Button size="sm" variant="outline" onClick={() => handleSubmission(s.id, 'reject')}>Reject</Button>
                    </>
                  ) : null}
                </div>
              </Card>
            ))}
          </div>
        )
      ) : errorsQuery.isLoading ? (
        <Skeleton className="h-32" />
      ) : errorsQuery.isError ? (
        <ErrorState message="Could not load error log." onRetry={() => errorsQuery.refetch()} />
      ) : (errorsQuery.data?.items?.length ?? 0) === 0 ? (
        <EmptyState title="No errors logged" description="Recent API and worker error events will appear here." />
      ) : (
        <div className="space-y-2.5">
          {errorsQuery.data?.items.map((err) => (
            <Card key={err.id} className="p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-danger-ink">
                  [{err.scope}] {err.code}
                </span>
                <span className="text-ink-subtle">{formatDate(err.createdAt)}</span>
              </div>
              <p className="mt-1 text-ink-muted">{err.message}</p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
