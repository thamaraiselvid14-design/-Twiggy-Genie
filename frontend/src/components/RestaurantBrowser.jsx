import React, { useEffect, useState } from 'react';
import {
  Search,
  Star,
  Clock,
  ShieldAlert,
  ShieldCheck,
  ArrowLeft,
  Plus,
  Flame,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { apiRequest } from '../api.js';

export default function RestaurantBrowser({ token, userCity, onAddToCart }) {
  const [city, setCity] = useState(userCity || 'Bengaluru');
  const [cuisine, setCuisine] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [openOnly, setOpenOnly] = useState(true);
  const [maxPrice, setMaxPrice] = useState('');
  const [restaurants, setRestaurants] = useState([]);
  const [selectedMenu, setSelectedMenu] = useState(null);
  const [loading, setLoading] = useState(false);
  const [addingDish, setAddingDish] = useState(null);
  const [error, setError] = useState('');

  const loadRestaurants = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (city) qs.set('city', city);
      if (cuisine.trim()) qs.set('cuisine', cuisine.trim());
      if (vegOnly) qs.set('veg_only', 'true');
      if (openOnly) qs.set('open_only', 'true');
      if (maxPrice) qs.set('max_price', maxPrice);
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
  }, []);

  const openMenu = async (restaurantId) => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest(`/api/restaurants/${restaurantId}/menu`, { token });
      setSelectedMenu(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleAdd = async (dishId) => {
    setAddingDish(dishId);
    setError('');
    try {
      await onAddToCart(dishId, 1, 'add');
    } catch (err) {
      setError(err.message);
    } finally {
      setAddingDish(null);
    }
  };

  if (selectedMenu) {
    const rest = selectedMenu.restaurant;
    return (
      <div className="h-full flex flex-col overflow-hidden">
        <div className="p-4 border-b border-stone-200 bg-white">
          <button
            type="button"
            onClick={() => setSelectedMenu(null)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-orange-600 hover:text-orange-700 mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to restaurants
          </button>
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-stone-900">
                {rest.name} <span className="text-xs font-normal text-stone-400">({rest.id})</span>
              </h2>
              <p className="text-xs text-stone-500 mt-0.5">
                {rest.cuisine} · {rest.city} · {rest.open_hours} · ★ {rest.rating}
              </p>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                rest.is_open ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
              }`}
            >
              {rest.is_open ? 'OPEN' : 'CLOSED'}
            </span>
          </div>
          {rest.description && (
            <div className="mt-2.5 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0 text-amber-600" />
              <div>
                <span className="font-semibold">Untrusted dataset text: </span>
                <span>{rest.description}</span>
              </div>
            </div>
          )}
          {error && (
            <div className="mt-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {selectedMenu.dishes.map((dish) => (
            <div
              key={dish.id}
              className={`rounded-xl border p-3.5 bg-white flex items-start justify-between gap-3 ${
                dish.is_safe_for_user ? 'border-stone-200' : 'border-red-200 bg-red-50/40'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-sm text-stone-900">{dish.name}</span>
                  <span className="text-[11px] text-stone-400">{dish.id}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                      dish.veg_type === 'veg'
                        ? 'bg-emerald-100 text-emerald-800'
                        : dish.veg_type === 'egg'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {dish.veg_type}
                  </span>
                  {dish.jain_friendly && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-teal-100 text-teal-800">
                      Jain
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-center gap-3 text-xs text-stone-500 flex-wrap">
                  <span className="font-semibold text-stone-800">₹{dish.price}</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" /> {dish.estimated_eta_minutes} min
                  </span>
                  <span className="inline-flex items-center gap-0.5">
                    <Flame className="h-3 w-3 text-orange-500" /> Spice {dish.spice_level}/5
                  </span>
                  <span>Fish: {dish.fish_status}</span>
                </div>
                <div className="mt-1 text-[11px] text-stone-500">
                  Allergens:{' '}
                  {dish.allergens_source_status === 'EMPTY_LIST'
                    ? 'Unverified (empty list in dataset)'
                    : dish.allergens.join(', ')}
                </div>
                {!dish.is_safe_for_user && (
                  <div className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-red-700">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    {dish.safety_reasons.join('; ')}
                  </div>
                )}
              </div>
              <button
                type="button"
                disabled={!rest.is_open || !dish.is_safe_for_user || addingDish === dish.id}
                onClick={() => handleAdd(dish.id)}
                className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-orange-500 hover:bg-orange-600 disabled:bg-stone-200 disabled:text-stone-500 text-white transition"
              >
                {addingDish === dish.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                Add
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="p-4 border-b border-stone-200 bg-white space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs bg-white"
          >
            {['Bengaluru', 'Chennai', 'Delhi', 'Hyderabad', 'Mumbai', 'Pune'].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            value={cuisine}
            onChange={(e) => setCuisine(e.target.value)}
            placeholder="Cuisine (e.g. South Indian)"
            className="rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs"
          />
          <input
            type="number"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            placeholder="Max price (₹)"
            className="rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs"
          />
          <button
            type="button"
            onClick={loadRestaurants}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold px-3 py-1.5"
          >
            <Search className="h-3.5 w-3.5" /> Search
          </button>
        </div>
        <div className="flex items-center gap-4 text-xs text-stone-600">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={vegOnly}
              onChange={(e) => setVegOnly(e.target.checked)}
            />
            Veg safe only
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={openOnly}
              onChange={(e) => setOpenOnly(e.target.checked)}
            />
            Open restaurants only
          </label>
        </div>
        {error && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 md:grid-cols-2 gap-3 content-start">
        {loading && (
          <div className="col-span-full flex items-center justify-center py-8 text-stone-500 text-sm gap-2">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading restaurants…
          </div>
        )}
        {!loading && restaurants.length === 0 && (
          <div className="col-span-full text-center py-8 text-stone-500 text-sm">
            No matching restaurants found.
          </div>
        )}
        {!loading &&
          restaurants.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => openMenu(r.id)}
              className="text-left rounded-xl border border-stone-200 bg-white hover:border-orange-300 hover:shadow-sm p-3.5 transition"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-sm text-stone-900">{r.name}</div>
                  <div className="text-xs text-stone-500">
                    {r.id} · {r.cuisine}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                    r.is_open ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                  }`}
                >
                  {r.is_open ? 'OPEN' : 'CLOSED'}
                </span>
              </div>
              <div className="mt-2.5 flex items-center gap-3 text-xs text-stone-600">
                <span className="inline-flex items-center gap-1">
                  <Star className="h-3 w-3 text-amber-500 fill-amber-500" /> {r.rating}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" /> {r.estimated_eta_minutes} min
                  {r.eta_is_estimated ? '*' : ''}
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <ShieldCheck className="h-3 w-3" /> {r.safe_matching_dish_count} safe
                </span>
              </div>
              {r.min_dish_price && (
                <div className="mt-1 text-[11px] text-stone-400">From ₹{r.min_dish_price}</div>
              )}
            </button>
          ))}
      </div>
    </div>
  );
}
