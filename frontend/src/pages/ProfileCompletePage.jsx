import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, Loader2, MapPin, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../api.js';
import BrandLogo from '../components/BrandLogo.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import LanguageSelector from '../components/LanguageSelector.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

export default function ProfileCompletePage() {
  const navigate = useNavigate();
  const { token, profile, allergens, refreshProfile } = useAuth();
  const { pushToast } = useToast();

  const [meta, setMeta] = useState({ cities: [], allergens: [] });
  const [addressLine, setAddressLine] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [diet, setDiet] = useState('veg');
  const [budget, setBudget] = useState('500');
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
          city,
          diet,
          address_line: addressLine.trim() || null,
          default_budget: budget ? Number(budget) : null,
          allergens: selectedAllergens,
        },
      });
      await refreshProfile(token);
      pushToast('Profile saved! Ready to explore.', 'success');
      navigate('/dashboard');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-brand-cream flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-lg space-y-5">
        <div className="flex items-center justify-between">
          <BrandLogo />
          <div className="flex items-center gap-2">
            <LanguageSelector />
            <ThemeToggle />
            <Link to="/dashboard" className="text-xs font-semibold text-brand-muted hover:text-brand-ink">
              Skip for now →
            </Link>
          </div>
        </div>

        <div className="rounded-3xl bg-white border border-stone-200 shadow-card p-6 sm:p-8 space-y-5">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full mb-2">
              <CheckCircle2 className="h-3.5 w-3.5" /> Account created
            </div>
            <h1 className="font-display text-2xl font-extrabold text-brand-ink">
              Complete your food profile
            </h1>
            <p className="text-sm text-brand-muted mt-1">
              Add your delivery address and double-check your safety preferences.
            </p>
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-brand-ink mb-1 flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-brand-orange" /> Delivery Address
              </label>
              <input
                type="text"
                value={addressLine}
                onChange={(e) => setAddressLine(e.target.value)}
                placeholder="Flat / Street / Area / Landmark"
                className="w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm focus:border-brand-orange focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-brand-ink mb-1">City</label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-2.5 py-2 text-sm bg-white"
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
                  className="w-full rounded-xl border border-stone-300 px-2.5 py-2 text-sm bg-white"
                >
                  <option value="veg">Vegetarian</option>
                  <option value="jain">Jain</option>
                  <option value="eggetarian">Eggetarian</option>
                  <option value="nonveg">Non-Veg</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-brand-ink mb-1">Budget (₹)</label>
                <input
                  type="number"
                  min="1"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-2.5 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-brand-ink mb-1.5 flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> Declared Allergens
              </label>
              <div className="flex flex-wrap gap-1.5">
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
              className="w-full rounded-xl bg-brand-orange hover:bg-[#e85c10] text-white font-semibold py-3 text-sm transition flex items-center justify-center gap-2"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save &amp; Continue to Dashboard
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
