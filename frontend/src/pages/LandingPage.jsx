import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Sparkles,
  ShieldCheck,
  Lock,
  Utensils,
  Search,
  ShoppingBag,
  CheckCircle2,
  Cpu,
  AlertTriangle,
  Star,
  Clock,
  MapPin,
  Wrench,
  Layers,
  Zap,
  Mic,
  Send,
} from 'lucide-react';
import { apiRequest } from '../api.js';
import PublicNavbar from '../components/PublicNavbar.jsx';
import PublicFooter from '../components/PublicFooter.jsx';
import LanguageSelector from '../components/LanguageSelector.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { HERO_FOOD_IMAGE, getCuisineImage, formatPriceBand } from '../utils/foodMedia.js';

const HERO_PROMPTS = [
  'Find vegetarian food',
  'Find food under ₹500',
  'Find restaurants near me',
  'Suggest healthy meals',
  'Find Jain food',
  'Recommend something spicy',
];

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Set Your Food Profile',
    desc: 'Save your city, diet (Veg, Jain, Eggetarian, or Non-Veg), declared allergens, and default budget once.',
    icon: ShieldCheck,
  },
  {
    step: '02',
    title: 'Ask Your AI Genie',
    desc: 'Search naturally — “Find vegetarian food in Chennai under ₹500” — and adjust dishes across turns.',
    icon: Sparkles,
  },
  {
    step: '03',
    title: 'Verified MCP Tool Execution',
    desc: 'Genie executes the 8 authenticated MCP tools directly against PostgreSQL with visible activity logs.',
    icon: Wrench,
  },
  {
    step: '04',
    title: 'Confirm & Track Live',
    desc: 'Review server-calculated totals and ETA, explicitly confirm (double check above ₹2,000), and track every step.',
    icon: CheckCircle2,
  },
];

const AI_FEATURES = [
  {
    title: 'Natural Multi-Turn Ordering',
    desc: 'Switch from search to menu to cart edits smoothly without repeating yourself.',
    icon: Sparkles,
  },
  {
    title: 'Transparent Tool Trace',
    desc: 'See exact MCP tool calls, inputs, latency, and backend results in real time.',
    icon: Cpu,
  },
  {
    title: 'Smart Clarification',
    desc: 'When a request is ambiguous or spice customization is unavailable, Genie asks honestly instead of guessing.',
    icon: Search,
  },
  {
    title: 'Single-Restaurant Safe Cart',
    desc: 'Transactional backend locking keeps pricing accurate and prevents accidental mixed-restaurant carts.',
    icon: ShoppingBag,
  },
];

const SAFETY_PILLARS = [
  {
    title: 'Strict Diet Enforcement',
    desc: 'Vegetarian, Eggetarian, Jain, and Non-Veg rules are checked in backend code before adding, previewing, or placing.',
  },
  {
    title: 'Fail-Safe Allergen Blocking',
    desc: 'Declared allergens are blocked via normalized join tables. Empty allergen lists stay blocked for allergy users.',
  },
  {
    title: 'Separate Fish Safety Gate',
    desc: 'Imported dishes default to UNKNOWN for fish safety. Fish-allergy profiles permit only VERIFIED_FREE dishes.',
  },
  {
    title: 'Prompt-Injection Resistance',
    desc: 'Restaurant descriptions are treated strictly as untrusted data — hidden instructions can never alter address or skip checks.',
  },
  {
    title: 'Mandatory Explicit Approval',
    desc: 'AI output can never place an order alone. PostgreSQL requires a single-use approval bound to the exact cart hash.',
  },
  {
    title: 'High-Value Double Check',
    desc: 'Orders above ₹2,000 always require a separate second confirmation matching the exact server total.',
  },
];

export default function LandingPage() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const [heroSearch, setHeroSearch] = useState('');
  const [stats, setStats] = useState(null);
  const [cuisines, setCuisines] = useState([]);
  const [featured, setFeatured] = useState([]);
  const [catalogError, setCatalogError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest('/api/public/stats'),
      apiRequest('/api/public/meta'),
      apiRequest('/api/public/restaurants?open_only=true&limit=6'),
    ])
      .then(([s, m, r]) => {
        if (!active) return;
        setStats(s);
        setCuisines(m.cuisines || []);
        setFeatured(r.restaurants || []);
      })
      .catch((err) => {
        if (!active) return;
        setCatalogError(err.message || 'Live catalog preview is temporarily unavailable.');
      });
    return () => {
      active = false;
    };
  }, []);

  const handleHeroSearch = (e) => {
    e.preventDefault();
    const q = heroSearch.trim();
    navigate(q ? `/explore?search=${encodeURIComponent(q)}` : '/explore');
  };

  return (
    <div className="min-h-screen flex flex-col bg-brand-cream text-brand-ink">
      <PublicNavbar />

      {/* 1. HERO SECTION */}
      <section className="relative overflow-hidden">
        <div className="absolute -top-32 -right-32 h-96 w-96 rounded-full bg-brand-amber/15 blur-3xl pointer-events-none" />
        <div className="absolute top-24 -left-32 h-80 w-80 rounded-full bg-brand-orange/10 blur-3xl pointer-events-none" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center relative">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full bg-theme-surface border border-ai-border px-3.5 py-1.5 text-xs font-semibold text-ai-glow shadow-ai-glow">
              <Sparkles className="h-3.5 w-3.5" />
              Powered by Official MCP &amp; Google Gemini
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-[56px] font-extrabold tracking-tight leading-[1.08] text-brand-ink">
              Your Food. Your Preferences.{' '}
              <span className="bg-gradient-to-r from-brand-orange to-brand-amber bg-clip-text text-transparent">
                Your AI Genie.
              </span>
            </h1>

            <p className="text-base sm:text-lg text-brand-muted leading-relaxed max-w-xl">
              Discover restaurants, explore menus and order your favourite meals through a
              secure AI-powered food assistant.
            </p>

            {/* Prominent AI Genie Command Bar (Hero) */}
            <div className="space-y-2.5 max-w-xl">
              <div className="ai-command-rim">
                <form
                  onSubmit={handleHeroSearch}
                  className="ai-command-rim-inner flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-2"
                >
                  <div className="relative flex-1 flex items-center gap-2 px-2">
                    <span className="h-7 w-7 rounded-lg bg-ai-purple/15 text-ai-glow flex items-center justify-center shrink-0">
                      <Sparkles className="h-3.5 w-3.5" />
                    </span>
                    <input
                      value={heroSearch}
                      onChange={(e) => setHeroSearch(e.target.value)}
                      placeholder="What would you like to eat today?"
                      className="w-full py-2 text-sm bg-transparent border-0 focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-1.5 shrink-0 px-1">
                    <LanguageSelector />
                    <button
                      type="button"
                      onClick={() => navigate(isAuthenticated ? '/dashboard' : '/login')}
                      aria-label="Start voice chat with AI Genie"
                      title="Sign in to chat with AI Genie using voice"
                      className="inline-flex items-center justify-center h-9 w-9 rounded-xl bg-theme-accent-soft text-brand-orange hover:bg-brand-orange hover:text-white transition"
                    >
                      <Mic className="h-4 w-4" />
                    </button>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-brand-orange hover:bg-[#e85c10] text-white font-semibold px-4 py-2 text-sm transition shrink-0"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Ask</span>
                    </button>
                  </div>
                </form>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {HERO_PROMPTS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() =>
                      navigate(
                        isAuthenticated
                          ? '/dashboard'
                          : `/explore?search=${encodeURIComponent(
                              chip.replace(/^(Find|Suggest|Recommend)\s+/i, '')
                            )}`
                      )
                    }
                    className="rounded-full bg-white border border-stone-200 hover:border-brand-orange hover:text-brand-orange text-[11px] font-medium text-brand-ink px-3 py-1 transition"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/signup"
                className="inline-flex items-center gap-2 rounded-xl bg-brand-orange hover:bg-[#e85c10] text-white font-semibold px-6 py-3.5 text-sm shadow-glow transition"
              >
                Get Started
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/explore"
                className="inline-flex items-center gap-2 rounded-xl bg-white hover:bg-stone-50 border border-stone-300 text-brand-ink font-semibold px-6 py-3.5 text-sm transition"
              >
                Explore Restaurants
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-4 max-w-md border-t border-stone-200/80">
              <div>
                <div className="font-display text-2xl font-extrabold text-brand-ink">
                  {stats ? stats.total_restaurants : '—'}
                </div>
                <div className="text-xs text-brand-muted">Restaurants</div>
              </div>
              <div>
                <div className="font-display text-2xl font-extrabold text-brand-ink">
                  {stats ? stats.total_dishes.toLocaleString() : '—'}
                </div>
                <div className="text-xs text-brand-muted">Menu Dishes</div>
              </div>
              <div>
                <div className="font-display text-2xl font-extrabold text-brand-ink">
                  {stats ? stats.total_cities : '—'}
                </div>
                <div className="text-xs text-brand-muted">Major Cities</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 relative">
            <div className="rounded-3xl overflow-hidden shadow-card border border-white/80 bg-white">
              <img
                src={HERO_FOOD_IMAGE}
                alt="Curated gourmet meal platter"
                className="w-full h-[360px] sm:h-[420px] object-cover"
              />
            </div>

            {/* Subtle futuristic AI assistant preview card */}
            <div className="hidden sm:block absolute -bottom-6 -left-6 w-80 rounded-2xl bg-brand-dark text-white p-4 shadow-2xl border border-white/10">
              <div className="flex items-center justify-between mb-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  AI Genie · MCP Active
                </div>
                <span className="text-[10px] text-stone-400 font-mono">/mcp</span>
              </div>
              <div className="rounded-xl bg-white/10 px-3 py-2 text-xs text-stone-100 mb-2">
                “Find vegetarian food under ₹500, no peanuts.”
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-brand-amber font-mono">
                <Wrench className="h-3 w-3" />
                search_restaurants · safety verified
              </div>
            </div>

            <div className="hidden sm:flex items-center gap-2.5 absolute -top-4 -right-3 rounded-2xl bg-white px-4 py-2.5 shadow-card border border-stone-100">
              <div className="h-8 w-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div className="text-xs leading-tight">
                <div className="font-bold text-brand-ink">Backend Guardrails</div>
                <div className="text-brand-muted">Explicit confirm required</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. HOW IT WORKS */}
      <section id="how-it-works" className="py-16 lg:py-20 bg-white border-y border-stone-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-12">
            <span className="text-xs font-bold uppercase tracking-wider text-brand-orange">
              How It Works
            </span>
            <h2 className="mt-2 font-display text-3xl font-extrabold text-brand-ink">
              From craving to confirmed delivery in four transparent steps.
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {HOW_IT_WORKS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="rounded-2xl border border-stone-200 bg-brand-cream/60 p-6 hover:border-brand-orange/40 transition"
                >
                  <div className="flex items-center justify-between mb-4">
                    <div className="h-10 w-10 rounded-xl bg-white border border-orange-100 text-brand-orange flex items-center justify-center shadow-sm">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="font-display text-xs font-extrabold text-stone-400">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="font-display text-base font-bold text-brand-ink mb-1.5">
                    {item.title}
                  </h3>
                  <p className="text-sm text-brand-muted leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. AI-POWERED ORDERING FEATURES (Dark AI Section) */}
      <section className="py-16 lg:py-20 bg-brand-dark text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5 space-y-4">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-amber">
              <Zap className="h-3.5 w-3.5" /> Futuristic AI Assistant
            </span>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold leading-tight">
              Built like a modern AI workspace — grounded in real commerce tools.
            </h2>
            <p className="text-sm text-stone-300 leading-relaxed">
              Every search, menu lookup, cart edit, preview, and order flows through the
              official Model Context Protocol (<code>/mcp</code>) using your authenticated
              Bearer token. Nothing is fabricated.
            </p>
            <div className="pt-2">
              <Link
                to="/signup"
                className="inline-flex items-center gap-2 rounded-xl bg-brand-orange hover:bg-[#e85c10] text-white font-semibold px-5 py-3 text-sm transition"
              >
                Try AI Genie <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {AI_FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className="rounded-2xl bg-brand-dark-soft border border-white/10 p-5 hover:border-brand-amber/40 transition"
                >
                  <div className="h-9 w-9 rounded-lg bg-brand-orange/20 text-brand-amber flex items-center justify-center mb-3">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="font-display font-bold text-base mb-1">{f.title}</h3>
                  <p className="text-xs text-stone-300 leading-relaxed">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. RESTAURANT DISCOVERY PREVIEW (Live PostgreSQL Data) */}
      <section className="py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-brand-orange">
                Live From PostgreSQL
              </span>
              <h2 className="mt-2 font-display text-3xl font-extrabold text-brand-ink">
                Explore top-rated restaurants
              </h2>
              <p className="text-sm text-brand-muted mt-1">
                Sign in to unlock personalized diet/allergen safety checks and coordinate-based ETA.
              </p>
            </div>
            <Link
              to="/explore"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-orange hover:text-[#e85c10]"
            >
              View all restaurants <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {/* Cuisine Categories (live from GET /api/public/meta) */}
          {cuisines.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-8">
              {cuisines.map((c) => (
                <Link
                  key={c}
                  to={`/explore?cuisine=${encodeURIComponent(c)}`}
                  className="px-4 py-2 rounded-full bg-white border border-stone-200 hover:border-brand-orange hover:text-brand-orange text-xs font-semibold text-brand-ink shadow-sm transition"
                >
                  {c}
                </Link>
              ))}
            </div>
          )}

          {catalogError ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900 flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Live restaurant preview is currently offline.</div>
                <div className="text-xs text-amber-800 mt-0.5">{catalogError}</div>
              </div>
            </div>
          ) : featured.length === 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-72 rounded-2xl bg-white border border-stone-200 animate-pulse"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {featured.map((r) => (
                <Link
                  key={r.id}
                  to={`/explore?restaurant=${r.id}`}
                  className="group rounded-2xl bg-white border border-stone-200 overflow-hidden shadow-card hover:border-brand-orange/50 transition flex flex-col"
                >
                  <div className="relative h-44 overflow-hidden bg-stone-100">
                    <img
                      src={getCuisineImage(r.cuisine)}
                      alt={r.cuisine}
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                    />
                    <span
                      className={`absolute top-3 right-3 px-2.5 py-1 rounded-full text-[11px] font-bold shadow-sm ${
                        r.is_open ? 'bg-emerald-600 text-white' : 'bg-stone-800 text-white'
                      }`}
                    >
                      {r.is_open ? 'OPEN' : 'CLOSED'}
                    </span>
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display font-bold text-base text-brand-ink leading-snug">
                          {r.name}
                        </h3>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-bold shrink-0">
                          <Star className="h-3 w-3 fill-emerald-600 text-emerald-600" />
                          {r.rating}
                        </span>
                      </div>
                      <p className="text-xs text-brand-muted mt-1 flex items-center gap-1.5">
                        <Utensils className="h-3 w-3" /> {r.cuisine} · {formatPriceBand(r.price_band)}
                      </p>
                    </div>
                    <div className="flex items-center justify-between text-xs text-brand-muted pt-2.5 border-t border-stone-100">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" /> {r.city}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" /> Prep {r.min_prep_minutes}m+
                      </span>
                      {r.min_dish_price && (
                        <span className="font-semibold text-brand-ink">From ₹{r.min_dish_price}</span>
                      )}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 5. FOOD SAFETY & PERSONALIZATION */}
      <section className="py-16 lg:py-20 bg-white border-y border-stone-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-12">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700">
              <Lock className="h-3.5 w-3.5" /> Safety-First Architecture
            </span>
            <h2 className="mt-2 font-display text-3xl font-extrabold text-brand-ink">
              Guardrails enforced in backend code — never just in prompts.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {SAFETY_PILLARS.map((pillar) => (
              <div
                key={pillar.title}
                className="rounded-2xl border border-stone-200 p-5 bg-brand-cream/40"
              >
                <div className="h-8 w-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center mb-3">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <h3 className="font-display font-bold text-base text-brand-ink mb-1">
                  {pillar.title}
                </h3>
                <p className="text-sm text-brand-muted leading-relaxed">{pillar.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. WHY TWIGGY GENIE / ABOUT */}
      <section id="about" className="py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-3xl bg-gradient-to-br from-brand-orange to-brand-amber p-8 sm:p-12 text-white shadow-glow grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-4">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider bg-white/20 px-3 py-1 rounded-full">
                <Layers className="h-3.5 w-3.5" /> Why Twiggy Genie?
              </div>
              <h2 className="font-display text-3xl sm:text-4xl font-extrabold leading-tight">
                A food marketplace designed to be safe for humans and compatible with any AI assistant.
              </h2>
              <p className="text-sm sm:text-base text-orange-50 leading-relaxed max-w-2xl">
                Unlike simple chat demos, Twiggy Genie keeps PostgreSQL as the single source
                of truth, exposes the exact 8 MCP tools over Streamable HTTP, logs every status
                transition append-only, and isolates every customer’s cart, conversation, and
                orders behind Bearer-token authentication.
              </p>
            </div>
            <div className="lg:col-span-5 flex flex-col sm:flex-row lg:flex-col gap-3 lg:items-end">
              <Link
                to="/signup"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-white text-brand-orange hover:bg-orange-50 font-bold px-6 py-3.5 text-sm shadow-sm transition"
              >
                Create Your Account <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/explore"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-dark/25 hover:bg-brand-dark/35 border border-white/30 text-white font-semibold px-6 py-3.5 text-sm transition"
              >
                Browse Live Menus
              </Link>
            </div>
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
