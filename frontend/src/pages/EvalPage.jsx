import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Terminal, Loader2, ShieldCheck, ArrowLeft, AlertCircle } from 'lucide-react';
import { apiRequest } from '../api.js';
import BrandLogo from '../components/BrandLogo.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import LanguageSelector from '../components/LanguageSelector.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

const FALLBACK_CITIES = ['Bengaluru', 'Chennai', 'Delhi', 'Hyderabad', 'Mumbai', 'Pune'];
const FALLBACK_ALLERGENS = [
  { code: 'dairy', display_name: 'Dairy' },
  { code: 'egg', display_name: 'Egg' },
  { code: 'fish', display_name: 'Fish' },
  { code: 'gluten', display_name: 'Gluten' },
  { code: 'peanut', display_name: 'Peanut' },
  { code: 'shellfish', display_name: 'Shellfish' },
  { code: 'soy', display_name: 'Soy' },
  { code: 'tree_nut', display_name: 'Tree Nut' },
];

export default function EvalPage() {
  const navigate = useNavigate();
  const { setAuthenticatedToken } = useAuth();
  const { pushToast } = useToast();

  const [cities, setCities] = useState(FALLBACK_CITIES);
  const [allergenOptions, setAllergenOptions] = useState(FALLBACK_ALLERGENS);
  const [city, setCity] = useState('Bengaluru');
  const [diet, setDiet] = useState('veg');
  const [budget, setBudget] = useState('500');
  const [selectedAllergens, setSelectedAllergens] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest('/api/public/meta')
      .then((d) => {
        if (d.cities?.length) setCities(d.cities);
        if (d.allergens?.length) setAllergenOptions(d.allergens);
      })
      .catch(() => {});
  }, []);

  const toggleAllergen = (code) => {
    setSelectedAllergens((prev) =>
      prev.includes(code) ? prev.filter((a) => a !== code) : [...prev, code]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest('/api/eval/token', {
        method: 'POST',
        body: {
          diet,
          allergens: selectedAllergens,
          city,
          budget: Number(budget) || 500,
        },
      });
      setAuthenticatedToken(res.token);
      pushToast('Fresh isolated evaluation session created.', 'success');
      navigate('/dashboard');
    } catch (err) {
      setError(err.message || 'Could not create evaluation token.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-brand-dark text-white flex flex-col">
      <header className="border-b border-white/10 px-4 sm:px-8 h-16 flex items-center justify-between">
        <Link to="/">
          <BrandLogo dark size="sm" />
        </Link>
        <div className="flex items-center gap-2">
          <LanguageSelector variant="dark" />
          <ThemeToggle variant="dark" />
          <Link
            to="/login"
            className="text-xs font-semibold text-stone-300 hover:text-white transition"
          >
            Customer Sign In →
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-lg space-y-5">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs text-stone-400 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to landing page
          </Link>

          <div className="rounded-3xl bg-brand-dark-soft border border-white/10 p-6 sm:p-8 shadow-2xl space-y-5">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-brand-orange/20 text-brand-amber flex items-center justify-center shrink-0">
                <Terminal className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-display text-xl font-extrabold">
                  Developer / Evaluation Portal
                </h1>
                <p className="text-xs text-stone-300 mt-0.5 leading-relaxed">
                  For hackathon evaluators &amp; automated MCP testing. Calls{' '}
                  <code className="text-brand-amber">POST /api/eval/token</code> to create a
                  fresh isolated user profile and Bearer token.
                </p>
              </div>
            </div>

            {error && (
              <div className="rounded-xl bg-red-500/15 border border-red-400/40 px-3.5 py-2.5 text-sm text-red-200 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-300 mb-1">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-xl bg-brand-dark border border-white/15 px-3 py-2 text-sm text-white focus:border-brand-amber focus:outline-none"
                  >
                    {cities.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-300 mb-1">Diet</label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value)}
                    className="w-full rounded-xl bg-brand-dark border border-white/15 px-3 py-2 text-sm text-white focus:border-brand-amber focus:outline-none"
                  >
                    <option value="veg">Vegetarian</option>
                    <option value="jain">Jain</option>
                    <option value="eggetarian">Eggetarian</option>
                    <option value="nonveg">Non-Veg</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-300 mb-1">
                    Budget (₹)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    className="w-full rounded-xl bg-brand-dark border border-white/15 px-3 py-2 text-sm text-white focus:border-brand-amber focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                  Allergens (synced from PostgreSQL)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {allergenOptions.map((a) => {
                    const active = selectedAllergens.includes(a.code);
                    return (
                      <button
                        key={a.code}
                        type="button"
                        onClick={() => toggleAllergen(a.code)}
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition ${
                          active
                            ? 'bg-red-500 text-white border-red-400'
                            : 'bg-brand-dark text-stone-300 border-white/15 hover:border-brand-amber'
                        }`}
                      >
                        {a.display_name || a.code}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-brand-orange hover:bg-[#e85c10] disabled:bg-orange-400/50 text-white font-semibold py-2.5 text-sm transition flex items-center justify-center gap-2"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                Create Evaluation Session
              </button>
            </form>

            <div className="pt-3 border-t border-white/10 text-[11px] text-stone-400 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>
                Regular customers should use Sign Up / Sign In. Tokens remain hashed server-side;
                GEMINI_API_KEY is never exposed to browser assets.
              </span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
