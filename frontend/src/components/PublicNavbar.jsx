import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import BrandLogo from './BrandLogo.jsx';
import ThemeToggle from './ThemeToggle.jsx';
import LanguageSelector from './LanguageSelector.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function PublicNavbar() {
  const [open, setOpen] = useState(false);
  const { isAuthenticated } = useAuth();
  const location = useLocation();

  const onHome = location.pathname === '/';

  const navLinks = [
    { label: 'Home', to: '/' },
    { label: 'Explore Restaurants', to: '/explore' },
    { label: 'How It Works', to: onHome ? '#how-it-works' : '/#how-it-works', anchor: onHome },
    { label: 'About', to: onHome ? '#about' : '/#about', anchor: onHome },
  ];

  return (
    <header className="sticky top-0 z-40 bg-white/85 backdrop-blur-md border-b border-stone-200/70">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <Link to="/" onClick={() => setOpen(false)} className="shrink-0">
          <BrandLogo />
        </Link>

        <nav className="hidden md:flex items-center gap-7">
          {navLinks.map((item) =>
            item.anchor ? (
              <a
                key={item.label}
                href={item.to}
                className="text-sm font-medium text-brand-muted hover:text-brand-ink transition"
              >
                {item.label}
              </a>
            ) : (
              <Link
                key={item.label}
                to={item.to}
                className={`text-sm font-medium transition ${
                  location.pathname === item.to
                    ? 'text-brand-orange'
                    : 'text-brand-muted hover:text-brand-ink'
                }`}
              >
                {item.label}
              </Link>
            )
          )}
        </nav>

        <div className="hidden md:flex items-center gap-2.5">
          <LanguageSelector />
          <ThemeToggle />
          {isAuthenticated ? (
            <Link
              to="/app"
              className="rounded-xl bg-brand-orange hover:bg-[#e85c10] text-white text-sm font-semibold px-4 py-2 transition shadow-sm"
            >
              Open Dashboard
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="text-sm font-semibold text-brand-ink hover:text-brand-orange px-3 py-2 transition"
              >
                Sign In
              </Link>
              <Link
                to="/signup"
                className="rounded-xl bg-brand-orange hover:bg-[#e85c10] text-white text-sm font-semibold px-4 py-2 transition shadow-sm"
              >
                Get Started
              </Link>
            </>
          )}
        </div>

        <div className="md:hidden flex items-center gap-1.5">
          <LanguageSelector />
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="p-2 rounded-lg text-brand-ink hover:bg-stone-100"
            aria-label="Toggle menu"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="md:hidden border-t border-stone-200 bg-white px-4 py-4 space-y-3">
          {navLinks.map((item) =>
            item.anchor ? (
              <a
                key={item.label}
                href={item.to}
                onClick={() => setOpen(false)}
                className="block py-1.5 text-sm font-medium text-brand-ink"
              >
                {item.label}
              </a>
            ) : (
              <Link
                key={item.label}
                to={item.to}
                onClick={() => setOpen(false)}
                className="block py-1.5 text-sm font-medium text-brand-ink"
              >
                {item.label}
              </Link>
            )
          )}
          <div className="pt-3 border-t border-stone-100 flex flex-col gap-2">
            {isAuthenticated ? (
              <Link
                to="/app"
                onClick={() => setOpen(false)}
                className="text-center rounded-xl bg-brand-orange text-white text-sm font-semibold py-2.5"
              >
                Open Dashboard
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  onClick={() => setOpen(false)}
                  className="text-center rounded-xl border border-stone-300 text-brand-ink text-sm font-semibold py-2.5"
                >
                  Sign In
                </Link>
                <Link
                  to="/signup"
                  onClick={() => setOpen(false)}
                  className="text-center rounded-xl bg-brand-orange text-white text-sm font-semibold py-2.5"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
