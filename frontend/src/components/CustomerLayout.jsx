import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Home,
  Search,
  ShoppingBag,
  Package,
  User,
  MapPin,
  Bell,
  ChevronDown,
  LogOut,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import BrandLogo from './BrandLogo.jsx';
import ThemeToggle from './ThemeToggle.jsx';
import LanguageSelector from './LanguageSelector.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useAdminAuth } from '../context/AdminAuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';

const PRIMARY_NAV = [
  { to: '/dashboard', label: 'Home', icon: Home },
  { to: '/search', label: 'Search', icon: Search },
  { to: '/cart', label: 'Cart', icon: ShoppingBag, showCartBadge: true },
  { to: '/orders', label: 'Orders', icon: Package },
  { to: '/profile', label: 'Profile', icon: User },
];

export default function CustomerLayout({ children, fullWidth = false }) {
  const navigate = useNavigate();
  const { profile, allergens, logout } = useAuth();
  const { isAdminAuthenticated } = useAdminAuth();
  const { cartCount } = useCart();
  const canSeeAdminPortal = isAdminAuthenticated || profile?.role === 'admin';

  const [bellOpen, setBellOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const bellRef = useRef(null);
  const profileRef = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (bellRef.current && !bellRef.current.contains(e.target)) setBellOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const handleLogout = async () => {
    setProfileOpen(false);
    await logout();
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-brand-cream flex flex-col">
      {/* Sticky Top Header (Desktop + Mobile) */}
      <header className="sticky top-0 z-40 h-16 bg-theme-surface/95 backdrop-blur-md border-b border-theme-subtle">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
          {/* Left: Logo + Delivery Location */}
          <div className="flex items-center gap-3 min-w-0">
            <Link to="/dashboard" className="shrink-0">
              <BrandLogo size="sm" />
            </Link>
            <Link
              to="/profile"
              title="Update delivery address & city"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-theme-subtle bg-theme-surface-muted hover:border-brand-orange px-3 py-1.5 text-xs font-medium text-theme-ink transition max-w-[200px]"
            >
              <MapPin className="h-3.5 w-3.5 text-brand-orange shrink-0" />
              <span className="truncate">{profile?.city || 'Set location'}</span>
              <ChevronDown className="h-3 w-3 opacity-60 shrink-0" />
            </Link>
          </div>

          {/* Center: Clean 5-Item Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-1 bg-theme-surface-muted p-1 rounded-2xl border border-theme-subtle">
            {PRIMARY_NAV.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `relative inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition ${
                      isActive
                        ? 'bg-brand-orange text-white shadow-sm'
                        : 'text-theme-secondary hover:text-theme-ink hover:bg-theme-surface'
                    }`
                  }
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{item.label}</span>
                  {item.showCartBadge && cartCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-brand-dark text-white text-[10px] font-bold leading-none">
                      {cartCount}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </nav>

          {/* Right: Language + Theme + Notifications + Profile */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <LanguageSelector />
            <ThemeToggle />

            {/* Notifications popover (honestly marked planned) */}
            <div ref={bellRef} className="relative hidden sm:block">
              <button
                type="button"
                onClick={() => setBellOpen((v) => !v)}
                aria-label="Notifications"
                className="p-2 rounded-xl border border-theme-subtle bg-theme-surface hover:bg-theme-surface-muted text-theme-ink transition"
              >
                <Bell className="h-4 w-4" />
              </button>
              {bellOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-theme-subtle bg-theme-surface text-theme-ink shadow-card p-4 z-50 space-y-2">
                  <div className="font-display font-bold text-sm">Notifications</div>
                  <p className="text-xs text-theme-muted leading-relaxed">
                    A live notifications feed is planned for a later phase. For real-time order
                    status updates, visit{' '}
                    <Link
                      to="/orders"
                      onClick={() => setBellOpen(false)}
                      className="text-brand-orange font-semibold hover:underline"
                    >
                      Orders
                    </Link>
                    .
                  </p>
                </div>
              )}
            </div>

            {/* Profile menu */}
            <div ref={profileRef} className="relative hidden sm:block">
              <button
                type="button"
                onClick={() => setProfileOpen((v) => !v)}
                aria-label="Customer profile menu"
                className="inline-flex items-center gap-2 rounded-xl border border-theme-subtle bg-theme-surface hover:bg-theme-surface-muted pl-2 pr-2.5 py-1.5 text-xs font-semibold text-theme-ink transition"
              >
                <span className="h-6 w-6 rounded-lg bg-gradient-to-br from-brand-orange to-brand-amber text-white flex items-center justify-center text-[11px] font-bold uppercase">
                  {(profile?.full_name || profile?.email || 'U').slice(0, 1)}
                </span>
                <span className="hidden xl:inline max-w-[90px] truncate">
                  {profile?.full_name || (profile?.is_eval_user ? 'Eval' : 'Account')}
                </span>
              </button>
              {profileOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-2xl border border-theme-subtle bg-theme-surface text-theme-ink shadow-card overflow-hidden z-50">
                  <div className="px-4 py-3 border-b border-theme-subtle bg-theme-surface-muted">
                    <div className="font-semibold text-xs truncate">
                      {profile?.full_name || (profile?.is_eval_user ? 'Evaluation User' : profile?.email)}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1 text-[10px]">
                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold uppercase">
                        {profile?.diet}
                      </span>
                      {allergens.length > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-red-50 text-red-700 font-semibold">
                          No {allergens.join(', ')}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="p-1.5 space-y-0.5 text-xs">
                    <Link
                      to="/profile"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-theme-surface-muted"
                    >
                      <User className="h-3.5 w-3.5" /> My Profile &amp; Preferences
                    </Link>
                    <Link
                      to="/settings"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-theme-surface-muted"
                    >
                      <Settings className="h-3.5 w-3.5" /> Settings
                    </Link>
                    {canSeeAdminPortal && (
                      <Link
                        to={isAdminAuthenticated ? '/admin' : '/admin/login'}
                        onClick={() => setProfileOpen(false)}
                        className="flex items-center gap-2 rounded-lg px-3 py-2 text-brand-orange font-semibold hover:bg-theme-accent-soft"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" /> Admin Portal
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-red-600 hover:bg-red-50"
                    >
                      <LogOut className="h-3.5 w-3.5" /> Logout
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={
          fullWidth
            ? 'flex-1 min-h-0 flex flex-col pb-16 lg:pb-0'
            : 'flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 pb-24 lg:pb-10'
        }
      >
        {children}
      </main>

      {/* Persistent 5-Item Mobile Bottom Navigation */}
      <nav
        aria-label="Customer bottom navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-theme-surface/95 backdrop-blur-md border-t border-theme-subtle grid grid-cols-5"
      >
        {PRIMARY_NAV.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition ${
                  isActive ? 'text-brand-orange' : 'text-theme-muted hover:text-theme-ink'
                }`
              }
            >
              <div className="relative">
                <Icon className="h-5 w-5" />
                {item.showCartBadge && cartCount > 0 && (
                  <span className="absolute -top-1.5 -right-2 h-4 min-w-[16px] px-1 rounded-full bg-brand-orange text-white text-[9px] font-bold flex items-center justify-center">
                    {cartCount}
                  </span>
                )}
              </div>
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
