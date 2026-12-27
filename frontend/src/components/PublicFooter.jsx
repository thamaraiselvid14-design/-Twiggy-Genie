import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Terminal } from 'lucide-react';
import BrandLogo from './BrandLogo.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useAdminAuth } from '../context/AdminAuthContext.jsx';

export default function PublicFooter() {
  const { profile } = useAuth();
  const { isAdminAuthenticated } = useAdminAuth();
  const canSeeAdminPortal = isAdminAuthenticated || profile?.role === 'admin';
  return (
    <footer className="bg-brand-dark text-stone-300">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-4 gap-8">
        <div className="md:col-span-2 space-y-3">
          <BrandLogo dark />
          <p className="text-sm text-stone-400 max-w-md leading-relaxed">
            An AI-powered food ordering platform built on FastAPI, PostgreSQL, Google Gemini,
            and the official Model Context Protocol (MCP) — enforcing every safety, allergen,
            and order-confirmation rule on the backend.
          </p>
        </div>

        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-stone-400 mb-3">
            Explore
          </h4>
          <ul className="space-y-2 text-sm">
            <li>
              <Link to="/" className="hover:text-white transition">
                Home
              </Link>
            </li>
            <li>
              <Link to="/explore" className="hover:text-white transition">
                Explore Restaurants
              </Link>
            </li>
            <li>
              <Link to="/login" className="hover:text-white transition">
                Sign In
              </Link>
            </li>
            <li>
              <Link to="/signup" className="hover:text-white transition">
                Create Account
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-stone-400 mb-3">
            Platform
          </h4>
          <ul className="space-y-2 text-sm">
            <li>
              <Link to="/eval" className="inline-flex items-center gap-1.5 hover:text-white transition">
                <Terminal className="h-3.5 w-3.5 text-brand-amber" />
                Developer / Evaluation
              </Link>
            </li>
            {canSeeAdminPortal && (
              <li>
                <Link
                  to={isAdminAuthenticated ? '/admin' : '/admin/login'}
                  className="inline-flex items-center gap-1.5 hover:text-white transition"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-brand-orange" />
                  Admin Portal
                </Link>
              </li>
            )}
          </ul>
          <p className="mt-4 text-xs text-stone-500">
            Powered by official Twiggy Genie dataset (6 cities, 120 restaurants, 3,000 dishes).
          </p>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-stone-500">
          <span>© 2026 Twiggy Genie — India AI Open</span>
          <span>Secure MCP Streamable HTTP · Server-Enforced Safety</span>
        </div>
      </div>
    </footer>
  );
}
