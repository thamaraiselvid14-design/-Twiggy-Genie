import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, ArrowLeft } from 'lucide-react';
import BrandLogo from '../components/BrandLogo.jsx';

export default function AdminPortalComingSoon() {
  return (
    <div className="min-h-screen bg-brand-dark text-white flex flex-col items-center justify-center p-6">
      <div className="max-w-md w-full rounded-3xl bg-brand-dark-soft border border-white/10 p-8 text-center space-y-4">
        <div className="flex justify-center">
          <BrandLogo dark />
        </div>
        <div className="h-12 w-12 rounded-2xl bg-brand-orange/20 text-brand-amber flex items-center justify-center mx-auto">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <h1 className="font-display text-2xl font-extrabold">Admin Portal</h1>
        <p className="text-sm text-stone-300 leading-relaxed">
          Role-based admin authentication, management tables, and real-data analytics will be
          enabled in Stage 5.
        </p>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 px-4 py-2 text-sm font-semibold transition"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Twiggy Genie
        </Link>
      </div>
    </div>
  );
}
