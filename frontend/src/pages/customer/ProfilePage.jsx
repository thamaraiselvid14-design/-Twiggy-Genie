import React, { useEffect, useState } from 'react';
import { Loader2, Save, ShieldCheck, MapPin } from 'lucide-react';
import { apiRequest } from '../../api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import CustomerLayout from '../../components/CustomerLayout.jsx';

export default function ProfilePage() {
  const { token, profile, allergens, refreshProfile } = useAuth();
  const { pushToast } = useToast();

  const [meta, setMeta] = useState({ cities: [], allergens: [] });
  const [fullName, setFullName] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [diet, setDiet] = useState('veg');
  const [budget, setBudget] = useState('');
  const [selectedAllergens, setSelectedAllergens] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest('/api/public/meta')
      .then((d) => setMeta({ cities: d.cities || [], allergens: d.allergens || [] }))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name || '');
      setAddressLine(profile.address_line || '');
      setCity(profile.city || 'Bengaluru');
      setDiet(profile.diet || 'veg');
      setBudget(profile.default_budget != null ? String(profile.default_budget) : '');
      setSelectedAllergens(allergens || []);
    }
  }, [profile, allergens]);

  const toggleAllergen = (code) => {
    setSelectedAllergens((prev) =>
      prev.includes(code) ? prev.filter((a) => a !== code) : [...prev, code]
    );
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiRequest('/api/profile/me', {
        method: 'PATCH',
        token,
        body: {
          full_name: fullName.trim() || null,
          address_line: addressLine.trim() || null,
          city,
          diet,
          default_budget: budget ? Number(budget) : null,
          allergens: selectedAllergens,
        },
      });
      await refreshProfile(token);
      pushToast('Profile updated in PostgreSQL.', 'success');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <CustomerLayout>
      <div className="max-w-2xl mx-auto space-y-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-brand-ink">
            My Profile
          </h1>
          <p className="text-sm text-brand-muted mt-0.5">
            Backend-verified diet, allergens, address, and default budget.
          </p>
        </div>

        <form
          onSubmit={handleSave}
          className="rounded-3xl bg-white border border-stone-200 p-6 sm:p-8 shadow-card space-y-5"
        >
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-brand-ink mb-1">Full Name</label>
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your name"
                className="w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-brand-ink mb-1">Email</label>
              <input
                disabled
                value={profile?.email || (profile?.is_eval_user ? 'Evaluation user' : '')}
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-sm text-stone-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-brand-ink mb-1 flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-brand-orange" /> Delivery Address
            </label>
            <input
              value={addressLine}
              onChange={(e) => setAddressLine(e.target.value)}
              placeholder="House / street / landmark"
              className="w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-brand-ink mb-1">City</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm bg-white"
              >
                {(meta.cities.length ? meta.cities : [city]).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-brand-ink mb-1">Diet</label>
              <select
                value={diet}
                onChange={(e) => setDiet(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm bg-white"
              >
                <option value="veg">Vegetarian</option>
                <option value="jain">Jain</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="nonveg">Non-Veg</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-brand-ink mb-1">
                Default Budget (₹)
              </label>
              <input
                type="number"
                min="1"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-brand-ink mb-1.5 flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> Declared Allergens
            </label>
            <div className="flex flex-wrap gap-2">
              {meta.allergens.map((a) => {
                const active = selectedAllergens.includes(a.code);
                return (
                  <button
                    key={a.code}
                    type="button"
                    onClick={() => toggleAllergen(a.code)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border transition ${
                      active
                        ? 'bg-red-600 text-white border-red-600'
                        : 'bg-brand-cream text-brand-ink border-stone-300 hover:border-brand-orange'
                    }`}
                  >
                    {a.display_name}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-brand-orange hover:bg-[#e85c10] text-white text-sm font-semibold px-6 py-3 transition"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save Changes
          </button>
        </form>
      </div>
    </CustomerLayout>
  );
}
