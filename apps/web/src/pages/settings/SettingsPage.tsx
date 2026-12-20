import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.js';
import { ThemeSegmentedControl } from '../../lib/theme.js';
import i18n from '../../i18n/index.js';
import { Button, Card, Modal } from '../../components/ui/index.js';

export function SettingsPage() {
  const { user, refreshUser, logout } = useAuth();
  const navigate = useNavigate();
  const [locale, setLocale] = useState(user?.locale ?? 'en');
  const [retainImages, setRetainImages] = useState(user?.retainImages ?? true);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const saveSettings = async () => {
    setSaved(false);
    setError(null);
    try {
      await api.patch('/users/me', { locale, retainImages });
      await i18n.changeLanguage(locale);
      await refreshUser();
      setSaved(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update settings.');
    }
  };

  const exportData = async () => {
    setError(null);
    try {
      const data = await api.get<unknown>('/users/me/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'arogya-personal-data.json';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to export personal data.');
    }
  };

  const deleteAccount = async () => {
    setError(null);
    try {
      await api.delete('/users/me');
      await logout();
      navigate('/');
    } catch (err) {
      setConfirmDelete(false);
      setError(err instanceof ApiError ? err.message : 'Failed to delete account.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Settings &amp; Privacy</h1>
        <p className="mt-1 text-sm text-ink-muted">Appearance, language, image retention, personal data export, and account deletion.</p>
      </div>

      <Card className="flex flex-col gap-3 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-ink">Appearance</h2>
          <p className="text-xs text-ink-muted">Follow your browser theme automatically or choose Light / Dark.</p>
        </div>
        <ThemeSegmentedControl />
      </Card>

      <Card className="space-y-5 p-6">
        <div>
          <label htmlFor="settings-lang" className="mb-1 block text-sm font-medium text-ink">
            Language
          </label>
          <select
            id="settings-lang"
            value={locale}
            onChange={(e) => setLocale(e.target.value)}
            className="rounded-lg border border-line bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
          >
            <option value="en">English</option>
            <option value="hi">हिन्दी (Hindi — scaffolded)</option>
            <option value="bn">বাংলা (Bengali — scaffolded)</option>
          </select>
        </div>

        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={!retainImages}
            onChange={(e) => setRetainImages(!e.target.checked)}
            className="mt-1"
          />
          <span>
            <strong>Do not store my images after analysis</strong>
            <span className="block text-xs text-ink-muted">
              Original photos are deleted once the scan finishes; only extracted text and analysis results are retained.
            </span>
          </span>
        </label>

        {error ? (
          <p role="alert" className="rounded-xl bg-danger-bg px-3 py-2 text-xs text-danger-ink">
            {error}
          </p>
        ) : null}
        {saved ? <p className="text-xs font-medium text-accent">Settings updated.</p> : null}
        <Button onClick={saveSettings}>Save settings</Button>
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <h2 className="text-base font-semibold text-ink">Export personal data</h2>
          <p className="text-xs text-ink-muted">Download your profile, scans, favorites, and submissions as JSON (GDPR &amp; DPDP Act).</p>
        </div>
        <Button variant="outline" onClick={exportData}>
          Download JSON
        </Button>
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-4 border-danger/30 bg-danger-bg/40 p-6">
        <div>
          <h2 className="text-base font-semibold text-danger-ink">Delete account</h2>
          <p className="text-xs text-danger-ink/80">Permanently removes your account, scan history, and all stored images.</p>
        </div>
        <Button variant="danger" onClick={() => setConfirmDelete(true)}>
          Delete account
        </Button>
      </Card>

      <Modal open={confirmDelete} title="Confirm account deletion" onClose={() => setConfirmDelete(false)}>
        <p className="text-sm text-ink-muted">
          This action is permanent and cannot be undone. All your scans, images, favorites, and profile data will be erased.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirmDelete(false)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={deleteAccount}>
            Yes, permanently delete
          </Button>
        </div>
      </Modal>
    </div>
  );
}
