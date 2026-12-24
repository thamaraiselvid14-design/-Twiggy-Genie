import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal, AlertCircle } from 'lucide-react';
import { apiRequest } from '../../api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import CustomerLayout from '../../components/CustomerLayout.jsx';
import RestaurantCard from '../../components/RestaurantCard.jsx';

export default function DiscoverPage() {
  const { token, profile } = useAuth();
  const [searchParams] = useSearchParams();

  const [cities, setCities] = useState(['Bengaluru', 'Chennai', 'Delhi', 'Hyderabad', 'Mumbai', 'Pune']);
  const [cuisines, setCuisines] = useState([]);

  const [city, setCity] = useState(profile?.city || 'Bengaluru');
  const [cuisine, setCuisine] = useState(searchParams.get('cuisine') || '');
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [vegOnly, setVegOnly] = useState(false);
  const [openOnly, setOpenOnly] = useState(true);
  const [maxPrice, setMaxPrice] = useState('');
  const [minRating, setMinRating] = useState('');
  const [maxEta, setMaxEta] = useState('');

  const [restaurants, setRestaurants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest('/api/public/meta')
      .then((d) => {
        if (d.cities?.length) setCities(d.cities);
        if (d.cuisines?.length) setCuisines(d.cuisines);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (profile?.city) setCity(profile.city);
  }, [profile?.city]);

  const loadRestaurants = async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (city) qs.set('city', city);
      if (cuisine) qs.set('cuisine', cuisine);
      if (vegOnly) qs.set('veg_only', 'true');
      if (openOnly) qs.set('open_only', 'true');
      if (maxPrice) qs.set('max_price', maxPrice);
      if (minRating) qs.set('min_rating', minRating);
      if (maxEta) qs.set('max_eta_minutes', maxEta);
      const data = await apiRequest(`/api/restaurants?${qs.toString()}`, { token });
      setRestaurants(data.restaurants || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRestaurants();
  }, [token, city, cuisine, vegOnly, openOnly]);

  const visible = search.trim()
    ? restaurants.filter((r) => {
        const q = search.trim().toLowerCase();
        return r.name.toLowerCase().includes(q) || r.cuisine.toLowerCase().includes(q);
      })
    : restaurants;

  return (
    <CustomerLayout>
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-brand-ink">
            Discover Restaurants
          </h1>
          <p className="text-sm text-brand-muted mt-1">
            Real ETA, availability, and safe dish counts calculated strictly by the backend.
          </p>
        </div>

        <div className="rounded-2xl bg-white border border-stone-200 p-4 shadow-card space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="relative lg:col-span-2">
              <Search className="h-4 w-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by restaurant name or cuisine…"
                className="w-full rounded-xl border border-stone-300 pl-9 pr-3 py-2 text-sm focus:border-brand-orange focus:outline-none"
              />
            </div>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="rounded-xl border border-stone-300 px-3 py-2 text-sm bg-white"
            >
              {cities.map((c) => (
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
              {cuisines.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={loadRestaurants}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-orange hover:bg-[#e85c10] text-white text-sm font-semibold px-4 py-2 transition"
            >
              <SlidersHorizontal className="h-4 w-4" /> Apply
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-brand-ink pt-1">
            <input
              type="number"
              min="1"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder="Max price (₹)"
              className="w-32 rounded-lg border border-stone-300 px-2.5 py-1.5"
            />
            <input
              type="number"
              min="0"
              max="5"
              step="0.1"
              value={minRating}
              onChange={(e) => setMinRating(e.target.value)}
              placeholder="Min rating"
              className="w-28 rounded-lg border border-stone-300 px-2.5 py-1.5"
            />
            <input
              type="number"
              min="1"
              value={maxEta}
              onChange={(e) => setMaxEta(e.target.value)}
              placeholder="Max ETA (min)"
              className="w-32 rounded-lg border border-stone-300 px-2.5 py-1.5"
            />
            <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
              <input type="checkbox" checked={vegOnly} onChange={(e) => setVegOnly(e.target.checked)} />
              Veg safe only
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
              <input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} />
              Open only
            </label>
          </div>
        </div>

        {error && (
          <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-64 rounded-2xl bg-white border border-stone-200 animate-pulse" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="rounded-2xl bg-white border border-stone-200 p-12 text-center text-sm text-brand-muted">
            No restaurants matched your filters. Try adjusting price, rating, or city.
          </div>
        ) : (
          <>
            <p className="text-xs text-brand-muted">
              Showing <strong>{visible.length}</strong> restaurant{visible.length !== 1 ? 's' : ''} (* ETA estimated from city center if no street address coordinates are saved).
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {visible.map((r) => (
                <RestaurantCard key={r.id} restaurant={r} />
              ))}
            </div>
          </>
        )}
      </div>
    </CustomerLayout>
  );
}
