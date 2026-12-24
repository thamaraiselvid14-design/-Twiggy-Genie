import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Search,
  Star,
  Clock,
  MapPin,
  ArrowLeft,
  ShieldCheck,
  AlertTriangle,
  Flame,
  Loader2,
  Utensils,
} from 'lucide-react';
import { apiRequest } from '../api.js';
import PublicNavbar from '../components/PublicNavbar.jsx';
import PublicFooter from '../components/PublicFooter.jsx';
import { getCuisineImage, formatPriceBand } from '../utils/foodMedia.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function ExplorePage() {
  const { isAuthenticated } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get('restaurant');

  const [meta, setMeta] = useState({ cities: [], cuisines: [] });
  const [city, setCity] = useState(searchParams.get('city') || '');
  const [cuisine, setCuisine] = useState(searchParams.get('cuisine') || '');
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [openOnly, setOpenOnly] = useState(false);

  const [restaurants, setRestaurants] = useState([]);
  const [menuData, setMenuData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest('/api/public/meta')
      .then((d) => setMeta({ cities: d.cities || [], cuisines: d.cuisines || [] }))
      .catch(() => {});
  }, []);

  const loadRestaurants = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ limit: '60' });
      if (city) qs.set('city', city);
      if (cuisine) qs.set('cuisine', cuisine);
      if (search.trim()) qs.set('search', search.trim());
      if (openOnly) qs.set('open_only', 'true');
      const data = await apiRequest(`/api/public/restaurants?${qs.toString()}`);
      setRestaurants(data.restaurants || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!selectedId) {
      loadRestaurants();
    }
  }, [selectedId, city, cuisine, openOnly]);

  useEffect(() => {
    if (!selectedId) {
      setMenuData(null);
      return;
    }
    setLoading(true);
    setError('');
    apiRequest(`/api/public/restaurants/${selectedId}`)
      .then((d) => setMenuData(d))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [selectedId]);

  return (
    <div className="min-h-screen flex flex-col bg-brand-cream">
      <PublicNavbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {selectedId && menuData ? (
          <div className="space-y-6">
            <button
              type="button"
              onClick={() => setSearchParams({})}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-orange hover:text-[#e85c10]"
            >
              <ArrowLeft className="h-4 w-4" /> Back to Explore Restaurants
            </button>

            <div className="rounded-3xl bg-white border border-stone-200 overflow-hidden shadow-card">
              <div className="relative h-56 bg-stone-100">
                <img
                  src={getCuisineImage(menuData.restaurant.cuisine)}
                  alt={menuData.restaurant.cuisine}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                <div className="absolute bottom-5 left-6 right-6 text-white flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          menuData.restaurant.is_open ? 'bg-emerald-500' : 'bg-red-500'
                        }`}
                      >
                        {menuData.restaurant.is_open ? 'OPEN' : 'CLOSED'}
                      </span>
                      <span className="text-xs font-mono bg-white/20 px-2 py-0.5 rounded">
                        {menuData.restaurant.id}
                      </span>
                    </div>
                    <h1 className="font-display text-2xl sm:text-3xl font-extrabold">
                      {menuData.restaurant.name}
                    </h1>
                    <p className="text-sm text-stone-200 mt-0.5">
                      {menuData.restaurant.cuisine} · {menuData.restaurant.city} ·{' '}
                      {menuData.restaurant.open_hours} · ★ {menuData.restaurant.rating}
                    </p>
                  </div>
                  <Link
                    to={isAuthenticated ? '/app' : '/login'}
                    className="rounded-xl bg-brand-orange hover:bg-[#e85c10] text-white text-sm font-semibold px-5 py-2.5 shadow-sm transition"
                  >
                    {isAuthenticated ? 'Order in Dashboard' : 'Sign In to Order'}
                  </Link>
                </div>
              </div>

              <div className="p-6 space-y-4">
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-900 flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>{menuData.safety_note}</span>
                </div>

                {menuData.restaurant.description && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900 flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold">Untrusted restaurant description: </span>
                      <span>{menuData.restaurant.description}</span>
                    </div>
                  </div>
                )}

                <h2 className="font-display text-lg font-bold text-brand-ink pt-2">
                  Menu Preview ({menuData.dishes.length} dishes)
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {menuData.dishes.map((d) => (
                    <div
                      key={d.id}
                      className="rounded-xl border border-stone-200 p-4 bg-brand-cream/40 flex flex-col gap-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="font-semibold text-sm text-brand-ink">{d.name}</span>
                          <span className="ml-2 text-[11px] font-mono text-stone-400">{d.id}</span>
                        </div>
                        <span className="font-bold text-sm text-brand-ink">₹{d.price}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span
                          className={`px-2 py-0.5 rounded font-semibold uppercase ${
                            d.veg_type === 'veg'
                              ? 'bg-emerald-100 text-emerald-800'
                              : d.veg_type === 'egg'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {d.veg_type}
                        </span>
                        {d.jain_friendly && (
                          <span className="px-2 py-0.5 rounded font-semibold bg-teal-100 text-teal-800">
                            Jain-friendly
                          </span>
                        )}
                        <span className="inline-flex items-center gap-0.5 text-brand-muted">
                          <Flame className="h-3 w-3 text-brand-orange" /> Spice {d.spice_level}/5
                        </span>
                        <span className="text-brand-muted">Prep {d.prep_minutes}m</span>
                        <span className="text-brand-muted">Fish: {d.fish_status}</span>
                      </div>
                      <div className="text-[11px] text-brand-muted">
                        Allergens:{' '}
                        {d.allergens_source_status === 'EMPTY_LIST'
                          ? 'Unavailable / unverified (empty list)'
                          : d.allergens.join(', ')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-3xl font-extrabold text-brand-ink">
                  Explore Restaurants
                </h1>
                <p className="text-sm text-brand-muted mt-1">
                  Live catalogue from PostgreSQL across 6 cities. Sign in for personalized allergen checks &amp; ordering.
                </p>
              </div>
              {!isAuthenticated && (
                <Link
                  to="/signup"
                  className="inline-flex items-center justify-center rounded-xl bg-brand-orange hover:bg-[#e85c10] text-white text-sm font-semibold px-4 py-2.5 transition"
                >
                  Create Free Account
                </Link>
              )}
            </div>

            <div className="rounded-2xl bg-white border border-stone-200 p-4 shadow-sm flex flex-col md:flex-row gap-3 items-stretch md:items-center">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadRestaurants()}
                  placeholder="Search restaurant, cuisine, or city…"
                  className="w-full rounded-xl border border-stone-300 pl-9 pr-3 py-2 text-sm focus:border-brand-orange focus:outline-none"
                />
              </div>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="rounded-xl border border-stone-300 px-3 py-2 text-sm bg-white"
              >
                <option value="">All cities</option>
                {meta.cities.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={cuisine}
                onChange={(e) => setCuisine(e.target.value)}
                className="rounded-xl border border-stone-300 px-3 py-2 text-sm bg-white"
              >
                <option value="">All cuisines</option>
                {meta.cuisines.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-2 text-sm text-brand-ink px-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={openOnly}
                  onChange={(e) => setOpenOnly(e.target.checked)}
                />
                Open only
              </label>
              <button
                type="button"
                onClick={loadRestaurants}
                className="rounded-xl bg-brand-orange hover:bg-[#e85c10] text-white text-sm font-semibold px-4 py-2"
              >
                Search
              </button>
            </div>

            {error && (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                {error}
              </div>
            )}

            {loading ? (
              <div className="flex items-center justify-center py-16 text-brand-muted gap-2 text-sm">
                <Loader2 className="h-5 w-5 animate-spin text-brand-orange" />
                Loading restaurants…
              </div>
            ) : restaurants.length === 0 ? (
              <div className="rounded-2xl border border-stone-200 bg-white p-12 text-center text-sm text-brand-muted">
                No restaurants matched your filters.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {restaurants.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSearchParams({ restaurant: r.id })}
                    className="text-left group rounded-2xl bg-white border border-stone-200 overflow-hidden shadow-card hover:border-brand-orange/50 transition flex flex-col"
                  >
                    <div className="relative h-40 overflow-hidden bg-stone-100">
                      <img
                        src={getCuisineImage(r.cuisine)}
                        alt={r.cuisine}
                        className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                      />
                      <span
                        className={`absolute top-3 right-3 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          r.is_open ? 'bg-emerald-600 text-white' : 'bg-stone-800 text-white'
                        }`}
                      >
                        {r.is_open ? 'OPEN' : 'CLOSED'}
                      </span>
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between gap-2.5">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-display font-bold text-base text-brand-ink">
                            {r.name}
                          </h3>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-bold shrink-0">
                            <Star className="h-3 w-3 fill-emerald-600 text-emerald-600" />
                            {r.rating}
                          </span>
                        </div>
                        <p className="text-xs text-brand-muted mt-1 flex items-center gap-1">
                          <Utensils className="h-3 w-3" /> {r.cuisine} · {formatPriceBand(r.price_band)}
                        </p>
                      </div>
                      <div className="flex items-center justify-between text-xs text-brand-muted pt-2 border-t border-stone-100">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" /> {r.city}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" /> Prep {r.min_prep_minutes}m+
                        </span>
                        {r.min_dish_price && (
                          <span className="font-semibold text-brand-ink">
                            From ₹{r.min_dish_price}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      <PublicFooter />
    </div>
  );
}
