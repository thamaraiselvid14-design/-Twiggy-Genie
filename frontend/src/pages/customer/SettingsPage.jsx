import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, LogOut, Terminal, Lock } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useTheme } from '../../context/ThemeContext.jsx';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { Sun, Moon, Globe } from 'lucide-react';
import CustomerLayout from '../../components/CustomerLayout.jsx';

export default function SettingsPage() {
  const navigate = useNavigate();
  const { profile, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const {
    currentLanguage,
    languages,
    setLanguage,
    autoDetectSpokenLanguage,
    setAutoDetectSpokenLanguage,
    voiceMuted,
    toggleVoiceMute,
  } = useLanguage();

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <CustomerLayout>
      <div className="max-w-2xl mx-auto space-y-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-brand-ink">
            Settings
          </h1>
          <p className="text-sm text-brand-muted mt-0.5">
            Theme preference, authentication protections, and session management.
          </p>
        </div>

        <div className="rounded-3xl bg-white border border-stone-200 p-6 shadow-card flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display font-bold text-base text-brand-ink">Appearance</h2>
            <p className="text-xs text-brand-muted mt-0.5">
              Defaults to your device theme and remembers your manual choice across sessions.
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-stone-200 bg-stone-50 p-1 gap-1">
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                theme === 'light'
                  ? 'bg-brand-orange text-white shadow-sm'
                  : 'text-brand-muted hover:text-brand-ink'
              }`}
            >
              <Sun className="h-3.5 w-3.5" /> Light
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                theme === 'dark'
                  ? 'bg-brand-orange text-white shadow-sm'
                  : 'text-brand-muted hover:text-brand-ink'
              }`}
            >
              <Moon className="h-3.5 w-3.5" /> Dark
            </button>
          </div>
        </div>

        <div className="rounded-3xl bg-white border border-stone-200 p-6 shadow-card space-y-4">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-orange-50 text-brand-orange flex items-center justify-center shrink-0">
              <Globe className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-brand-ink">
                Language &amp; Voice Preferences
              </h2>
              <p className="text-xs text-brand-muted mt-0.5">
                English UI copy is live now. The 9 Indian languages are saved as target
                preferences and activate once backend speech &amp; translation services are added.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-brand-ink mb-1">
                Preferred Language ({currentLanguage.bcp47})
              </label>
              <select
                value={currentLanguage.code}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm bg-white"
              >
                {languages.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.nativeName} ({l.name}) — {l.translationStatus === 'active' ? 'Live' : 'UI Ready'}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col justify-end gap-2 text-xs text-brand-ink">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoDetectSpokenLanguage}
                  onChange={(e) => setAutoDetectSpokenLanguage(e.target.checked)}
                />
                Auto-detect spoken language when supported
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={voiceMuted}
                  onChange={toggleVoiceMute}
                />
                Mute Genie spoken responses by default
              </label>
            </div>
          </div>
        </div>

        <div className="rounded-3xl bg-white border border-stone-200 p-6 shadow-card space-y-4">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-brand-ink">
                Security &amp; Privacy
              </h2>
              <ul className="mt-2 space-y-1.5 text-xs text-brand-muted">
                <li>• Account type: {profile?.is_eval_user ? 'Isolated Evaluation User' : 'Standard Customer Account'}</li>
                <li>• Authentication: Opaque random Bearer token hashed with HMAC-SHA256 in PostgreSQL.</li>
                <li>• Order protection: Every order requires single-use explicit backend approval (plus double confirmation above ₹2,000).</li>
                <li>• AI key isolation: <code>GEMINI_API_KEY</code> remains strictly server-side.</li>
              </ul>
            </div>
          </div>
        </div>

        <div className="rounded-3xl bg-white border border-stone-200 p-6 shadow-card flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-stone-100 text-brand-ink flex items-center justify-center">
              <Terminal className="h-5 w-5" />
            </div>
            <div>
              <div className="font-semibold text-sm text-brand-ink">Developer / Evaluation Portal</div>
              <div className="text-xs text-brand-muted">Create isolated test tokens via POST /api/eval/token.</div>
            </div>
          </div>
          <Link
            to="/eval"
            className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-semibold text-brand-ink hover:bg-stone-50"
          >
            Open /eval
          </Link>
        </div>

        <div className="rounded-3xl bg-white border border-red-200 p-6 shadow-card flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <div className="font-semibold text-sm text-brand-ink">Sign out of this session</div>
              <div className="text-xs text-brand-muted">Revokes your current Bearer token on the backend.</div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold px-4 py-2.5"
          >
            <LogOut className="h-3.5 w-3.5" /> Logout
          </button>
        </div>
      </div>
    </CustomerLayout>
  );
}
