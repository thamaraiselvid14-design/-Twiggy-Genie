import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck, Terminal } from 'lucide-react';
import { apiRequest } from '../api.js';
import BrandLogo from '../components/BrandLogo.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import LanguageSelector from '../components/LanguageSelector.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { HERO_FOOD_IMAGE } from '../utils/foodMedia.js';

export default function LoginPage() {
  const navigate = useNavigate();
  const { setAuthenticatedToken } = useAuth();
  const { pushToast } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter both your email and password.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: email.trim(), password },
      });
      setAuthenticatedToken(res.token);
      pushToast(`Welcome back${res.user?.full_name ? `, ${res.user.full_name}` : ''}!`, 'success');
      navigate('/dashboard');
    } catch (err) {
      setError(err.message || 'Sign in failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-brand-cream grid grid-cols-1 lg:grid-cols-12">
      {/* Left visual panel */}
      <div className="hidden lg:flex lg:col-span-5 relative bg-brand-dark text-white overflow-hidden flex-col justify-between p-10">
        <img
          src={HERO_FOOD_IMAGE}
          alt="Delicious food spread"
          className="absolute inset-0 w-full h-full object-cover opacity-30"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-brand-dark via-brand-dark/75 to-brand-dark/50" />
        <div className="relative z-10">
          <Link to="/">
            <BrandLogo dark />
          </Link>
        </div>
        <div className="relative z-10 space-y-4">
          <h2 className="font-display text-3xl font-extrabold leading-tight">
            Order smarter with safety enforced in every step.
          </h2>
          <p className="text-sm text-stone-300 leading-relaxed">
            Your diet, declared allergens, delivery address, and conversations stay isolated
            behind your authenticated Bearer token.
          </p>
          <div className="flex items-center gap-2 text-xs text-emerald-300 pt-2">
            <ShieldCheck className="h-4 w-4" />
            Argon2id passwords · HMAC-SHA256 hashed tokens
          </div>
        </div>
      </div>

      {/* Right form */}
      <div className="lg:col-span-7 flex flex-col justify-center items-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6">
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
            <h1 className="font-display text-3xl font-extrabold text-brand-ink">Welcome back</h1>
            <p className="text-sm text-brand-muted mt-1">
              Sign in to access your restaurants, AI Genie, cart, and orders.
            </p>
          </div>

          <div className="rounded-3xl bg-white border border-stone-200 shadow-card p-6 sm:p-8 space-y-5">
            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-brand-ink mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-stone-300 pl-9 pr-3 py-2.5 text-sm focus:border-brand-orange focus:outline-none focus:ring-2 focus:ring-orange-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-brand-ink mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-xl border border-stone-300 pl-9 pr-10 py-2.5 text-sm focus:border-brand-orange focus:outline-none focus:ring-2 focus:ring-orange-100"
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

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-brand-orange hover:bg-[#e85c10] disabled:bg-orange-300 text-white font-semibold py-3 text-sm transition flex items-center justify-center gap-2 shadow-sm"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                Sign In
              </button>
            </form>

            <div className="text-center text-sm text-brand-muted pt-2">
              New to Twiggy Genie?{' '}
              <Link to="/signup" className="font-semibold text-brand-orange hover:underline">
                Create an account
              </Link>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-brand-muted px-1">
            <Link to="/" className="hover:text-brand-ink">
              ← Back to home
            </Link>
            <Link
              to="/eval"
              className="inline-flex items-center gap-1 hover:text-brand-orange font-medium"
            >
              <Terminal className="h-3.5 w-3.5" />
              Hackathon Evaluation Mode
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
