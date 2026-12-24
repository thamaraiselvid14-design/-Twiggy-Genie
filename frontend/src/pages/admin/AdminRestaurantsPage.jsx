import React, { useEffect, useState } from 'react';
import { Plus, Search, X, Loader2 } from 'lucide-react';
import { apiRequest } from '../../api.js';
import { useAdminAuth } from '../../context/AdminAuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import AdminLayout from '../../components/AdminLayout.jsx';

const CITIES = ['Bengaluru', 'Chennai', 'Delhi', 'Hyderabad', 'Mumbai', 'Pune'];

const EMPTY_FORM = {
  id: '',
  name: '',
  city: 'Bengaluru',
  cuisine: 'South Indian',
  description: '',
  lat: '12.9716',
  lng: '77.5946',
  open_hours: '10:00-23:00',
  price_band: '2',
  rating: '4.0',
  is_open: true,
};

export default function AdminRestaurantsPage() {
  const { adminToken } = useAdminAuth();
  const { pushToast } = useToast();

  const [restaurants, setRestaurants] = useState([]);
  const [city, setCity] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (city) qs.set('city', city);
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiRequest(`/api/admin/restaurants?${qs.toString()}`, {
        token: adminToken,
      });
      setRestaurants(res.restaurants || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [adminToken, city]);

  const toggleOpen = async (r) => {
    try {
      await apiRequest(`/api/admin/restaurants/${r.id}`, {
        method: 'PATCH',
        token: adminToken,
        body: { is_open: !r.is_open },
      });
      pushToast(`${r.name} marked ${!r.is_open ? 'OPEN' : 'CLOSED'}.`, 'success');
      load();
    } catch (err) {
      pushToast(err.message, 'error');
    }
  };

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (r) => {
    setEditing(r);
    setForm({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: r.description || '',
      lat: String(r.lat),
      lng: String(r.lng),
      open_hours: r.open_hours,
      price_band: String(r.price_band),
      rating: String(r.rating),
      is_open: r.is_open,
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await apiRequest(`/api/admin/restaurants/${editing.id}`, {
          method: 'PATCH',
          token: adminToken,
          body: {
            name: form.name,
            city: form.city,
            cuisine: form.cuisine,
            description: form.description,
            open_hours: form.open_hours,
            price_band: Number(form.price_band),
            rating: Number(form.rating),
            is_open: form.is_open,
          },
        });
        pushToast('Restaurant updated.', 'success');
      } else {
        await apiRequest('/api/admin/restaurants', {
          method: 'POST',
          token: adminToken,
          body: {
            id: form.id.trim() || null,
            name: form.name,
            city: form.city,
            cuisine: form.cuisine,
            description: form.description,
            lat: Number(form.lat),
            lng: Number(form.lng),
            open_hours: form.open_hours,
            price_band: Number(form.price_band),
            rating: Number(form.rating),
            is_open: form.is_open,
          },
        });
        pushToast('Restaurant created.', 'success');
      }
      setModalOpen(false);
      load();
    } catch (err) {
      pushToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold text-brand-ink">
              Restaurant Management
            </h1>
            <p className="text-sm text-brand-muted">Manage availability and details directly in PostgreSQL.</p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-orange hover:bg-[#e85c10] text-white text-sm font-semibold px-4 py-2.5"
          >
            <Plus className="h-4 w-4" /> Add Restaurant
          </button>
        </div>

        <div className="rounded-2xl bg-white border border-stone-200 p-3 flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="h-4 w-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && load()}
              placeholder="Search ID, name, or cuisine…"
              className="w-full rounded-xl border border-stone-300 pl-9 pr-3 py-2 text-sm"
            />
          </div>
          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="rounded-xl border border-stone-300 px-3 py-2 text-sm bg-white"
          >
            <option value="">All cities</option>
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={load}
            className="rounded-xl bg-brand-dark text-white text-sm font-semibold px-4 py-2"
          >
            Filter
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="rounded-3xl bg-white border border-stone-200 shadow-card overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-stone-50 text-xs uppercase text-brand-muted border-b border-stone-200">
              <tr>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">City</th>
                <th className="px-4 py-3">Cuisine</th>
                <th className="px-4 py-3">Rating</th>
                <th className="px-4 py-3">Dishes</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-brand-muted">
                    <Loader2 className="h-4 w-4 animate-spin inline mr-2" /> Loading…
                  </td>
                </tr>
              ) : (
                restaurants.map((r) => (
                  <tr key={r.id} className="hover:bg-brand-cream/40">
                    <td className="px-4 py-3 font-mono text-xs">{r.id}</td>
                    <td className="px-4 py-3 font-semibold text-brand-ink">{r.name}</td>
                    <td className="px-4 py-3">{r.city}</td>
                    <td className="px-4 py-3">{r.cuisine}</td>
                    <td className="px-4 py-3">★ {r.rating}</td>
                    <td className="px-4 py-3">{r.dish_count}</td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleOpen(r)}
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          r.is_open ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {r.is_open ? 'OPEN' : 'CLOSED'}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(r)}
                        className="text-xs font-semibold text-brand-orange hover:underline"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-lg">
                {editing ? `Edit ${editing.id}` : 'Add Restaurant'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="h-5 w-5 text-stone-400" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3 text-sm">
              {!editing && (
                <input
                  value={form.id}
                  onChange={(e) => setForm({ ...form, id: e.target.value })}
                  placeholder="Optional custom ID (auto-generated if blank)"
                  className="w-full rounded-xl border border-stone-300 px-3 py-2"
                />
              )}
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Restaurant name"
                className="w-full rounded-xl border border-stone-300 px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  className="rounded-xl border border-stone-300 px-3 py-2 bg-white"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  required
                  value={form.cuisine}
                  onChange={(e) => setForm({ ...form, cuisine: e.target.value })}
                  placeholder="Cuisine"
                  className="rounded-xl border border-stone-300 px-3 py-2"
                />
              </div>
              {!editing && (
                <div className="grid grid-cols-2 gap-3">
                  <input
                    required
                    type="number"
                    step="any"
                    value={form.lat}
                    onChange={(e) => setForm({ ...form, lat: e.target.value })}
                    placeholder="Latitude"
                    className="rounded-xl border border-stone-300 px-3 py-2"
                  />
                  <input
                    required
                    type="number"
                    step="any"
                    value={form.lng}
                    onChange={(e) => setForm({ ...form, lng: e.target.value })}
                    placeholder="Longitude"
                    className="rounded-xl border border-stone-300 px-3 py-2"
                  />
                </div>
              )}
              <div className="grid grid-cols-3 gap-3">
                <input
                  value={form.open_hours}
                  onChange={(e) => setForm({ ...form, open_hours: e.target.value })}
                  placeholder="10:00-23:00"
                  className="rounded-xl border border-stone-300 px-3 py-2"
                />
                <input
                  type="number"
                  min="1"
                  max="4"
                  value={form.price_band}
                  onChange={(e) => setForm({ ...form, price_band: e.target.value })}
                  placeholder="Price band"
                  className="rounded-xl border border-stone-300 px-3 py-2"
                />
                <input
                  type="number"
                  min="0"
                  max="5"
                  step="0.1"
                  value={form.rating}
                  onChange={(e) => setForm({ ...form, rating: e.target.value })}
                  placeholder="Rating"
                  className="rounded-xl border border-stone-300 px-3 py-2"
                />
              </div>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Description"
                className="w-full rounded-xl border border-stone-300 px-3 py-2"
              />
              <label className="inline-flex items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={form.is_open}
                  onChange={(e) => setForm({ ...form, is_open: e.target.checked })}
                />
                Restaurant is OPEN
              </label>
              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-xl bg-brand-orange text-white font-semibold py-2.5"
              >
                {saving ? 'Saving…' : 'Save Restaurant'}
              </button>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
