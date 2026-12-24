import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, Lock, Mail, Eye, EyeOff, Loader2, ArrowLeft } from 'lucide-react';
import { apiRequest } from '../../api.js';
import BrandLogo from '../../components/BrandLogo.jsx';
import ThemeToggle from '../../components/ThemeToggle.jsx';
import LanguageSelector from '../../components/LanguageSelector.jsx';
import { useAdminAuth } from '../../context/AdminAuthContext.jsx';

export default function AdminLoginPage() {
  const navigate = useNavigate();
  const { setAuthenticatedAdmin } = useAdminAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest('/api/admin/auth/login', {
        method: 'POST',
        body: { email: email.trim(), password },
      });
      setAuthenticatedAdmin(res.token, res.admin);
      navigate('/admin');
    } catch (err) {
      setError(err.message || 'Admin sign in failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-brand-dark text-white flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <BrandLogo dark />
          <div className="flex items-center gap-2">
            <LanguageSelector variant="dark" />
            <ThemeToggle variant="dark" />
            <Link
              to="/"
              className="inline-flex items-center gap-1 text-xs text-stone-400 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Public site
            </Link>
          </div>
        </div>

        <div className="rounded-3xl bg-brand-dark-soft border border-white/10 p-6 sm:p-8 shadow-2xl space-y-5">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-brand-orange/20 text-brand-amber flex items-center justify-center shrink-0">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-xl font-extrabold">Admin Portal Sign In</h1>
              <p className="text-xs text-stone-300 mt-0.5">
                Protected by backend-verified RBAC. Customer accounts are denied access.
              </p>
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-red-500/15 border border-red-400/40 px-3.5 py-2.5 text-sm text-red-200">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-stone-300 mb-1">
                Admin Email
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@example.com"
                  className="w-full rounded-xl bg-brand-dark border border-white/15 pl-9 pr-3 py-2.5 text-sm text-white focus:border-brand-amber focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-300 mb-1">Password</label>
              <div className="relative">
                <Lock className="h-4 w-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter admin password"
                  className="w-full rounded-xl bg-brand-dark border border-white/15 pl-9 pr-10 py-2.5 text-sm text-white focus:border-brand-amber focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-white"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-brand-orange hover:bg-[#e85c10] text-white font-semibold py-2.5 text-sm transition flex items-center justify-center gap-2"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Sign In to Admin Portal
            </button>
          </form>

          <p className="text-[11px] text-stone-400 border-t border-white/10 pt-3">
            No public admin signup exists. Create admins locally via{' '}
            <code className="text-brand-amber">backend/scripts/create_admin.py</code>.
          </p>
        </div>
      </div>
    </div>
  );
}
