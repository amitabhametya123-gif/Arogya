import { useState } from 'react';
import { COMMON_ALLERGENS } from '@arogya/shared';
import { api, ApiError } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.js';
import { Button, Card, Input } from '../../components/ui/index.js';

export function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [vegetarian, setVegetarian] = useState(Boolean(user?.dietaryPrefs.vegetarian));
  const [vegan, setVegan] = useState(Boolean(user?.dietaryPrefs.vegan));
  const [diabeticFriendly, setDiabeticFriendly] = useState(Boolean(user?.dietaryPrefs.diabeticFriendly));
  const [glutenFree, setGlutenFree] = useState(Boolean(user?.dietaryPrefs.glutenFree));
  const [allergens, setAllergens] = useState<string[]>(user?.dietaryPrefs.allergens ?? []);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSave = async () => {
    setSaved(false);
    setError(null);
    try {
      await api.patch('/users/me', {
        name,
        dietaryPrefs: { vegetarian, vegan, diabeticFriendly, glutenFree, allergens },
      });
      await refreshUser();
      setSaved(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save profile.');
    }
  };

  const quickAllergens = COMMON_ALLERGENS.slice(0, 12);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Profile &amp; Preferences</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Dietary flags and allergens are used strictly to highlight notices alongside scores—not as medical advice.
        </p>
      </div>

      <Card className="space-y-5 p-6">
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
                  className={`rounded-md border px-3 py-1 text-xs font-medium capitalize transition-colors ${
                    active
                      ? 'border-forest-700 bg-forest-700 text-white'
                      : 'border-line bg-surface text-ink-muted hover:border-accent hover:text-ink'
                  }`}
                >
                  {a}
                </button>
              );
            })}
          </div>
        </div>

        {error ? <p className="text-xs text-danger">{error}</p> : null}
        {saved ? <p className="text-xs font-medium text-accent">Preferences saved.</p> : null}

        <Button onClick={handleSave}>Save preferences</Button>
      </Card>
    </div>
  );
}
