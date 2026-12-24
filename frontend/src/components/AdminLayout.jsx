import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Store,
  UtensilsCrossed,
  Package,
  Users,
  BarChart3,
  LogOut,
  ShieldCheck,
  Menu,
  X,
  ExternalLink,
} from 'lucide-react';
import BrandLogo from './BrandLogo.jsx';
import ThemeToggle from './ThemeToggle.jsx';
import LanguageSelector from './LanguageSelector.jsx';
import { useAdminAuth } from '../context/AdminAuthContext.jsx';

const ADMIN_NAV = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/restaurants', label: 'Restaurants', icon: Store },
  { to: '/admin/menu', label: 'Menu Items', icon: UtensilsCrossed },
  { to: '/admin/orders', label: 'Orders', icon: Package },
  { to: '/admin/customers', label: 'Customers', icon: Users },
  { to: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
];

export default function AdminLayout({ children }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();
  const { admin, adminLogout } = useAdminAuth();

  const handleLogout = async () => {
    await adminLogout();
    navigate('/admin/login');
  };

  const sidebar = (
    <div className="h-full flex flex-col bg-brand-dark text-white">
      <div className="h-16 px-4 flex items-center justify-between gap-2 border-b border-white/10">
        <Link to="/admin" onClick={() => setMobileOpen(false)}>
          <BrandLogo dark size="sm" />
        </Link>
        <div className="flex items-center gap-1">
          <LanguageSelector variant="dark" />
          <ThemeToggle variant="dark" />
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1 text-stone-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="mx-3 mt-4 rounded-xl bg-brand-dark-soft border border-white/10 px-3 py-2.5">
        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-brand-amber">
          <ShieldCheck className="h-3.5 w-3.5" /> Admin Portal
        </div>
        <div className="text-xs font-semibold text-white truncate mt-1">
          {admin?.full_name || admin?.email}
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {ADMIN_NAV.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                  isActive
                    ? 'bg-brand-orange text-white shadow-sm'
                    : 'text-stone-300 hover:bg-white/5 hover:text-white'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="p-3 border-t border-white/10 space-y-1">
        <Link
          to="/"
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-stone-400 hover:text-white hover:bg-white/5 transition"
        >
          <ExternalLink className="h-3.5 w-3.5" /> Public Site
        </Link>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-red-300 hover:bg-red-500/15 transition"
        >
          <LogOut className="h-4 w-4" /> Logout
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-brand-cream flex">
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">{sidebar}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <div className="relative w-64 max-w-[82vw] h-full">{sidebar}</div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden sticky top-0 z-30 h-14 bg-brand-dark text-white px-4 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="p-2 -ml-2 rounded-lg hover:bg-white/10"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-display font-bold text-sm">Admin Portal</span>
          <div className="flex items-center gap-1.5">
            <LanguageSelector variant="dark" />
            <ThemeToggle variant="dark" />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
