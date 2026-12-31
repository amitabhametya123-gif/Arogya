import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.js';
import i18n from '../../i18n/index.js';
import { Button, Card, Modal } from '../../components/ui/index.js';

export function SettingsPage() {
  const { user, refreshUser, logout } = useAuth();
  const navigate = useNavigate();
  const [locale, setLocale] = useState(user?.locale ?? 'en');
  const [retainImages, setRetainImages] = useState(user?.retainImages ?? true);
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const saveSettings = async () => {
    setSaved(false);
    await api.patch('/users/me', { locale, retainImages });
    await i18n.changeLanguage(locale);
    await refreshUser();
    setSaved(true);
  };

  const deleteAccount = async () => {
    await api.delete('/users/me');
    await logout();
    navigate('/');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold text-forest-900">Settings &amp; Privacy</h1>
        <p className="mt-1 text-sm text-ink-muted">Language, image retention, and account deletion.</p>
      </div>

      <Card className="space-y-5 p-6">
        <div>
          <label htmlFor="settings-lang" className="mb-1 block text-sm font-medium text-ink">
            Language
          </label>
          <select
            id="settings-lang"
            value={locale}
            onChange={(e) => setLocale(e.target.value)}
            className="rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink"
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

        {saved ? <p className="text-xs font-medium text-forest-700">Settings updated.</p> : null}
        <Button onClick={saveSettings}>Save settings</Button>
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
