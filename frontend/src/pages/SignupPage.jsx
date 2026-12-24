import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2, ShieldCheck, UserPlus } from 'lucide-react';
import { apiRequest } from '../api.js';
import BrandLogo from '../components/BrandLogo.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import LanguageSelector from '../components/LanguageSelector.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { HERO_FOOD_IMAGE } from '../utils/foodMedia.js';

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

const DIET_OPTIONS = [
  { value: 'veg', label: 'Vegetarian' },
  { value: 'jain', label: 'Jain' },
  { value: 'eggetarian', label: 'Eggetarian' },
  { value: 'nonveg', label: 'Non-Veg' },
];

export default function SignupPage() {
  const navigate = useNavigate();
  const { setAuthenticatedToken } = useAuth();
  const { pushToast } = useToast();

  const [cities, setCities] = useState(FALLBACK_CITIES);
  const [allergenOptions, setAllergenOptions] = useState(FALLBACK_ALLERGENS);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [city, setCity] = useState('Bengaluru');
  const [diet, setDiet] = useState('veg');
  const [addressLine, setAddressLine] = useState('');
  const [budget, setBudget] = useState('500');
  const [selectedAllergens, setSelectedAllergens] = useState([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Load canonical cities & allergen codes from backend so UI never drifts (fixes sesame->egg).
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
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest('/api/auth/signup', {
        method: 'POST',
        body: {
          full_name: fullName.trim() || null,
          email: email.trim(),
          password,
          city,
          diet,
          address_line: addressLine.trim() || null,
          default_budget: budget ? Number(budget) : null,
          allergens: selectedAllergens,
        },
      });
      setAuthenticatedToken(res.token);
      pushToast('Account created! Let’s verify your profile preferences.', 'success');
      navigate('/profile-setup');
    } catch (err) {
      setError(err.message || 'Could not create your account.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-brand-cream grid grid-cols-1 lg:grid-cols-12">
      <div className="hidden lg:flex lg:col-span-4 relative bg-brand-dark text-white overflow-hidden flex-col justify-between p-10">
        <img
          src={HERO_FOOD_IMAGE}
          alt="Fresh meal platter"
          className="absolute inset-0 w-full h-full object-cover opacity-25"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-brand-dark via-brand-dark/80 to-brand-dark/60" />
        <div className="relative z-10">
          <Link to="/">
            <BrandLogo dark />
          </Link>
        </div>
        <div className="relative z-10 space-y-3">
          <h2 className="font-display text-3xl font-extrabold leading-tight">
            Personalized food safety starts with your profile.
          </h2>
          <p className="text-sm text-stone-300 leading-relaxed">
            Every recommendation, cart addition, and order preview automatically respects your
            diet preference and declared allergens on the backend.
          </p>
          <div className="flex items-center gap-2 text-xs text-emerald-300 pt-2">
            <ShieldCheck className="h-4 w-4" />
            Missing allergen lists are blocked automatically for allergic users.
          </div>
        </div>
      </div>

      <div className="lg:col-span-8 flex flex-col justify-center items-center p-6 sm:p-10">
        <div className="w-full max-w-xl space-y-6">
          <div className="flex items-center justify-between">
            <div className="lg:hidden">
              <Link to="/">
                <BrandLogo />
              </Link>
            </div>
            <div className="hidden lg:block" />
            <div className="flex items-center gap-2">
              <LanguageSelector />
              <ThemeToggle showLabel />
            </div>
          </div>

          <div>
            <h1 className="font-display text-3xl font-extrabold text-brand-ink">
              Create your account
            </h1>
            <p className="text-sm text-brand-muted mt-1">
              Set up your preferences once and order safely with AI Genie.
            </p>
          </div>

          <div className="rounded-3xl bg-white border border-stone-200 shadow-card p-6 sm:p-8 space-y-5">
            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-brand-ink mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Priya Sharma"
                    className="w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm focus:border-brand-orange focus:outline-none focus:ring-2 focus:ring-orange-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-brand-ink mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="priya@example.com"
                    className="w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm focus:border-brand-orange focus:outline-none focus:ring-2 focus:ring-orange-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-brand-ink mb-1">
                  Password (min 8 characters)
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a strong password"
                    className="w-full rounded-xl border border-stone-300 pl-3 pr-10 py-2.5 text-sm focus:border-brand-orange focus:outline-none focus:ring-2 focus:ring-orange-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-brand-ink mb-1">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm bg-white focus:border-brand-orange focus:outline-none"
                  >
                    {cities.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-brand-ink mb-1">
                    Diet Preference
                  </label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm bg-white focus:border-brand-orange focus:outline-none"
                  >
                    {DIET_OPTIONS.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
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
                    className="w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm focus:border-brand-orange focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-brand-ink mb-1">
                  Delivery Address <span className="text-stone-400 font-normal">(optional now)</span>
                </label>
                <input
                  type="text"
                  value={addressLine}
                  onChange={(e) => setAddressLine(e.target.value)}
                  placeholder="House / street / landmark"
                  className="w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm focus:border-brand-orange focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-brand-ink mb-1.5">
                  Allergens <span className="text-stone-400 font-normal">(enforced in backend)</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  {allergenOptions.map((a) => {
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
                        {a.display_name || a.code}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-brand-orange hover:bg-[#e85c10] disabled:bg-orange-300 text-white font-semibold py-3 text-sm transition flex items-center justify-center gap-2 shadow-sm"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UserPlus className="h-4 w-4" />
                )}
                Create Account
              </button>
            </form>

            <div className="text-center text-sm text-brand-muted pt-1">
              Already have an account?{' '}
              <Link to="/login" className="font-semibold text-brand-orange hover:underline">
                Sign In
              </Link>
            </div>
          </div>

          <div className="text-xs text-brand-muted px-1">
            <Link to="/" className="hover:text-brand-ink">
              ← Back to home
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
