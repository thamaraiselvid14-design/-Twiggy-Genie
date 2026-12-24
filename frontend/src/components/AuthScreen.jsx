import React, { useState } from 'react';
import { Utensils, ShieldCheck, Sparkles, Loader2 } from 'lucide-react';
import { apiRequest } from '../api.js';

const CITIES = ['Bengaluru', 'Chennai', 'Delhi', 'Hyderabad', 'Mumbai', 'Pune'];
const DIETS = [
  { value: 'veg', label: 'Vegetarian' },
  { value: 'jain', label: 'Jain' },
  { value: 'eggetarian', label: 'Eggetarian' },
  { value: 'nonveg', label: 'Non-Veg' },
];
const ALLERGENS = ['dairy', 'egg', 'fish', 'gluten', 'peanut', 'shellfish', 'soy', 'tree_nut'];

export default function AuthScreen({ onAuthenticated }) {
  const [tab, setTab] = useState('eval');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Login fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Signup / Eval shared fields
  const [fullName, setFullName] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [diet, setDiet] = useState('veg');
  const [budget, setBudget] = useState('500');
  const [selectedAllergens, setSelectedAllergens] = useState([]);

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
      let token = null;
      if (tab === 'login') {
        const res = await apiRequest('/api/auth/login', {
          method: 'POST',
          body: { email, password },
        });
        token = res.token;
      } else if (tab === 'signup') {
        const res = await apiRequest('/api/auth/signup', {
          method: 'POST',
          body: {
            email,
            password,
            full_name: fullName || email.split('@')[0],
            city,
            address_line: addressLine || null,
            diet,
            allergens: selectedAllergens,
            default_budget: budget ? Number(budget) : null,
          },
        });
        token = res.token;
      } else {
        const res = await apiRequest('/api/eval/token', {
          method: 'POST',
          body: {
            diet,
            allergens: selectedAllergens,
            city,
            budget: Number(budget) || 500,
          },
        });
        token = res.token;
      }
      onAuthenticated(token);
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-orange-50 via-stone-50 to-amber-50 flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-xl border border-stone-200 overflow-hidden">
        <div className="bg-gradient-to-r from-orange-500 to-amber-500 px-6 py-6 text-white">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-white/20 flex items-center justify-center">
              <Utensils className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Twiggy Genie</h1>
              <p className="text-orange-100 text-sm">
                Safe AI food ordering over authenticated MCP
              </p>
            </div>
          </div>
        </div>

        <div className="p-6">
          <div className="grid grid-cols-3 gap-1 bg-stone-100 p-1 rounded-xl mb-5">
            {[
              { id: 'eval', label: 'Quick Eval' },
              { id: 'login', label: 'Sign In' },
              { id: 'signup', label: 'Sign Up' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setError('');
                }}
                className={`py-2 text-sm font-medium rounded-lg transition ${
                  tab === t.id
                    ? 'bg-white text-orange-600 shadow-sm'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'eval' && (
            <div className="mb-4 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
              <Sparkles className="h-4 w-4 mt-0.5 shrink-0 text-amber-600" />
              <span>
                Creates a fresh isolated evaluation user via <code>POST /api/eval/token</code>{' '}
                with your selected diet, city, budget, and allergies.
              </span>
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {(tab === 'login' || tab === 'signup') && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">Password</label>
                  <input
                    type="password"
                    required
                    minLength={tab === 'signup' ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"
                  />
                </div>
              </>
            )}

            {tab === 'signup' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">Name</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your name"
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">Address</label>
                  <input
                    type="text"
                    value={addressLine}
                    onChange={(e) => setAddressLine(e.target.value)}
                    placeholder="Optional street address"
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {tab !== 'login' && (
              <>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">City</label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full rounded-xl border border-stone-300 px-2.5 py-2 text-sm bg-white focus:border-orange-500 focus:outline-none"
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">Diet</label>
                    <select
                      value={diet}
                      onChange={(e) => setDiet(e.target.value)}
                      className="w-full rounded-xl border border-stone-300 px-2.5 py-2 text-sm bg-white focus:border-orange-500 focus:outline-none"
                    >
                      {DIETS.map((d) => (
                        <option key={d.value} value={d.value}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">
                      Budget (₹)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                      className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                    Allergens (enforced strictly in backend)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {ALLERGENS.map((code) => {
                      const active = selectedAllergens.includes(code);
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => toggleAllergen(code)}
                          className={`px-2.5 py-1 rounded-full text-xs font-medium border transition ${
                            active
                              ? 'bg-red-600 text-white border-red-600'
                              : 'bg-stone-50 text-stone-700 border-stone-300 hover:bg-stone-100'
                          }`}
                        >
                          {code}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-orange-500 hover:bg-orange-600 disabled:bg-orange-300 text-white font-semibold py-2.5 text-sm transition flex items-center justify-center gap-2"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {tab === 'eval'
                ? 'Start Evaluation Session'
                : tab === 'login'
                ? 'Sign In'
                : 'Create Account'}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-stone-100 flex items-center justify-center gap-1.5 text-xs text-stone-500">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            <span>GEMINI_API_KEY stays server-side only; browser uses your Bearer token.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
