import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Star,
  Clock,
  Flame,
  AlertTriangle,
  ShieldCheck,
  ShieldAlert,
  Plus,
  Loader2,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import { apiRequest } from '../../api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCart } from '../../context/CartContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import CustomerLayout from '../../components/CustomerLayout.jsx';
import { getCuisineImage } from '../../utils/foodMedia.js';

export default function RestaurantDetailPage() {
  const { id } = useParams();
  const { token } = useAuth();
  const { modifyCart, cartCount } = useCart();
  const { pushToast } = useToast();

  const [menu, setMenu] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [addingDish, setAddingDish] = useState(null);
  const [filterSafeOnly, setFilterSafeOnly] = useState(false);

  useEffect(() => {
    if (!token || !id) return;
    setLoading(true);
    setError('');
    apiRequest(`/api/restaurants/${id}/menu`, { token })
      .then((data) => {
        setMenu(data);
        try {
          const key = 'twiggy_genie_recent_restaurants';
          const prev = JSON.parse(localStorage.getItem(key) || '[]');
          const r = data.restaurant;
          const entry = {
            id: r.id,
            name: r.name,
            city: r.city,
            cuisine: r.cuisine,
            rating: r.rating,
            is_open: r.is_open,
            open_hours: r.open_hours,
          };
          const next = [entry, ...prev.filter((x) => x.id !== r.id)].slice(0, 6);
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          // Ignore storage errors
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [token, id]);

  const handleAdd = async (dish) => {
    setAddingDish(dish.id);
    try {
      await modifyCart(dish.id, 1, 'add');
      pushToast(`Added ${dish.name} to your cart.`, 'success');
    } catch (err) {
      pushToast(err.message, 'error');
    } finally {
      setAddingDish(null);
    }
  };

  if (loading) {
    return (
      <CustomerLayout>
        <div className="space-y-4">
          <div className="h-52 rounded-3xl bg-white border border-stone-200 animate-pulse" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-32 rounded-2xl bg-white border border-stone-200 animate-pulse" />
            ))}
          </div>
        </div>
      </CustomerLayout>
    );
  }

  if (error || !menu) {
    return (
      <CustomerLayout>
        <div className="space-y-4">
          <Link to="/discover" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-orange">
            <ArrowLeft className="h-4 w-4" /> Back to Discover
          </Link>
          <div className="rounded-2xl bg-red-50 border border-red-200 p-6 text-sm text-red-700">
            {error || 'Restaurant not found.'}
          </div>
        </div>
      </CustomerLayout>
    );
  }

  const rest = menu.restaurant;
  const visibleDishes = filterSafeOnly
    ? menu.dishes.filter((d) => d.is_safe_for_user)
    : menu.dishes;

  return (
    <CustomerLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/discover"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-orange hover:text-[#e85c10]"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Discover
          </Link>
          <div className="flex items-center gap-2">
            <Link
              to="/genie"
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-dark text-white text-xs font-semibold px-3.5 py-2 hover:bg-brand-dark-soft transition"
            >
              <Sparkles className="h-3.5 w-3.5 text-brand-amber" /> Ask AI Genie
            </Link>
            <Link
              to="/cart"
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-orange text-white text-xs font-semibold px-3.5 py-2 hover:bg-[#e85c10] transition"
            >
              <ShoppingBag className="h-3.5 w-3.5" /> Cart ({cartCount})
            </Link>
          </div>
        </div>

        {/* Restaurant hero */}
        <div className="rounded-3xl bg-white border border-stone-200 overflow-hidden shadow-card">
          <div className="relative h-56 bg-stone-100">
            <img
              src={getCuisineImage(rest.cuisine)}
              alt={rest.cuisine}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
            <div className="absolute bottom-5 left-6 right-6 text-white flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1.5">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      rest.is_open ? 'bg-emerald-500' : 'bg-red-500'
                    }`}
                  >
                    {rest.is_open ? 'OPEN' : 'CLOSED'}
                  </span>
                  <span className="text-xs font-mono bg-white/20 px-2 py-0.5 rounded">
                    {rest.id}
                  </span>
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold">{rest.name}</h1>
                <p className="text-sm text-stone-200 mt-0.5 flex flex-wrap items-center gap-2">
                  <span>{rest.cuisine}</span>·<span>{rest.city}</span>·<span>{rest.open_hours}</span>·
                  <span className="inline-flex items-center gap-1 font-semibold text-white">
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" /> {rest.rating}
                  </span>
                </p>
              </div>
            </div>
          </div>

          <div className="p-5 space-y-3">
            {!rest.is_open && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs text-red-800 font-semibold">
                This restaurant is currently closed and cannot accept orders.
              </div>
            )}
            {rest.description && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                <div>
                  <span className="font-bold">Untrusted dataset description: </span>
                  <span>{rest.description}</span>
                </div>
              </div>
            )}
            <div className="flex items-center justify-between pt-1">
              <h2 className="font-display text-lg font-bold text-brand-ink">
                Menu ({visibleDishes.length} of {menu.dishes.length} dishes)
              </h2>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-brand-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={filterSafeOnly}
                  onChange={(e) => setFilterSafeOnly(e.target.checked)}
                />
                Show safe dishes only
              </label>
            </div>
          </div>
        </div>

        {/* Menu Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleDishes.map((dish) => (
            <div
              key={dish.id}
              className={`rounded-2xl border p-4 bg-white shadow-sm flex flex-col justify-between gap-3 ${
                dish.is_safe_for_user ? 'border-stone-200' : 'border-red-200 bg-red-50/30'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-sm text-brand-ink">{dish.name}</h3>
                    <span className="text-[11px] font-mono text-stone-400">{dish.id}</span>
                  </div>
                  <span className="font-display font-extrabold text-base text-brand-ink">
                    ₹{dish.price}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span
                    className={`px-2 py-0.5 rounded font-semibold uppercase ${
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
                    <span className="px-2 py-0.5 rounded font-semibold bg-teal-100 text-teal-800">
                      Jain
                    </span>
                  )}
                  <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-orange-50 text-brand-orange font-medium">
                    <Flame className="h-3 w-3" /> Spice {dish.spice_level}/5
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-100 text-brand-muted">
                    <Clock className="h-3 w-3" /> {dish.estimated_eta_minutes}m
                    {dish.eta_is_estimated ? '*' : ''}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-stone-100 text-brand-muted">
                    Fish: {dish.fish_status}
                  </span>
                </div>

                <div className="text-[11px] text-brand-muted">
                  Allergens:{' '}
                  {dish.allergens_source_status === 'EMPTY_LIST'
                    ? 'Unavailable / unverified (empty list)'
                    : dish.allergens.join(', ')}
                </div>

                {dish.is_safe_for_user ? (
                  <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                    <ShieldCheck className="h-3.5 w-3.5" /> Safe for your profile
                  </div>
                ) : (
                  <div className="inline-flex items-start gap-1 text-[11px] font-medium text-red-700">
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>{dish.safety_reasons.join('; ')}</span>
                  </div>
                )}
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  disabled={!rest.is_open || !dish.is_safe_for_user || addingDish === dish.id}
                  onClick={() => handleAdd(dish)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand-orange hover:bg-[#e85c10] disabled:bg-stone-200 disabled:text-stone-500 text-white text-xs font-semibold px-4 py-2 transition"
                >
                  {addingDish === dish.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  Add to Cart
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </CustomerLayout>
  );
}
