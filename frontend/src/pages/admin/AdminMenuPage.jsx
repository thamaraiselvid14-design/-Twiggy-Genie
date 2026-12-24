import React, { useEffect, useState } from 'react';
import { Plus, Search, X, Loader2, ShieldAlert } from 'lucide-react';
import { apiRequest } from '../../api.js';
import { useAdminAuth } from '../../context/AdminAuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import AdminLayout from '../../components/AdminLayout.jsx';

const EMPTY_DISH = {
  restaurant_id: 'R001',
  name: '',
  veg_type: 'veg',
  jain_friendly: false,
  spice_level: '1',
  price: '199',
  prep_minutes: '15',
  rating: '4.0',
  is_active: true,
};

export default function AdminMenuPage() {
  const { adminToken } = useAdminAuth();
  const { pushToast } = useToast();

  const [dishes, setDishes] = useState([]);
  const [restaurantId, setRestaurantId] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_DISH);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ limit: '100' });
      if (restaurantId.trim()) qs.set('restaurant_id', restaurantId.trim());
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiRequest(`/api/admin/dishes?${qs.toString()}`, {
        token: adminToken,
      });
      setDishes(res.dishes || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [adminToken]);

  const toggleActive = async (d) => {
    try {
      await apiRequest(`/api/admin/dishes/${d.id}`, {
        method: 'PATCH',
        token: adminToken,
        body: { is_active: !d.is_active },
      });
      pushToast(`${d.name} ${!d.is_active ? 'activated' : 'deactivated'}.`, 'success');
      load();
    } catch (err) {
      pushToast(err.message, 'error');
    }
  };

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY_DISH, restaurant_id: restaurantId.trim() || 'R001' });
    setModalOpen(true);
  };

  const openEdit = (d) => {
    setEditing(d);
    setForm({
      restaurant_id: d.restaurant_id,
      name: d.name,
      veg_type: d.veg_type,
      jain_friendly: d.jain_friendly,
      spice_level: String(d.spice_level),
      price: String(d.price),
      prep_minutes: String(d.prep_minutes),
      rating: String(d.rating),
      is_active: d.is_active,
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await apiRequest(`/api/admin/dishes/${editing.id}`, {
          method: 'PATCH',
          token: adminToken,
          body: {
            name: form.name,
            veg_type: form.veg_type,
            jain_friendly: form.jain_friendly,
            spice_level: Number(form.spice_level),
            price: Number(form.price),
            prep_minutes: Number(form.prep_minutes),
            rating: Number(form.rating),
            is_active: form.is_active,
          },
        });
        pushToast('Dish updated (allergen & fish verification untouched).', 'success');
      } else {
        await apiRequest('/api/admin/dishes', {
          method: 'POST',
          token: adminToken,
          body: {
            restaurant_id: form.restaurant_id.trim(),
            name: form.name,
            veg_type: form.veg_type,
            jain_friendly: form.jain_friendly,
            spice_level: Number(form.spice_level),
            price: Number(form.price),
            prep_minutes: Number(form.prep_minutes),
            rating: Number(form.rating),
            is_active: form.is_active,
          },
        });
        pushToast('Dish created with fail-safe UNVERIFIED allergen defaults.', 'success');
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
            <h1 className="font-display text-2xl font-extrabold text-brand-ink">Menu Management</h1>
            <p className="text-sm text-brand-muted">
              Manage dishes safely — allergen verification and fish status are never silently altered.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-orange hover:bg-[#e85c10] text-white text-sm font-semibold px-4 py-2.5"
          >
            <Plus className="h-4 w-4" /> Add Dish
          </button>
        </div>

        <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-900 flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0" />
          New dishes default to <code>EMPTY_LIST</code> (unverified) and <code>fish_status=UNKNOWN</code> so allergic customers stay protected.
        </div>

        <div className="rounded-2xl bg-white border border-stone-200 p-3 flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="h-4 w-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && load()}
              placeholder="Search dish name or ID…"
              className="w-full rounded-xl border border-stone-300 pl-9 pr-3 py-2 text-sm"
            />
          </div>
          <input
            value={restaurantId}
            onChange={(e) => setRestaurantId(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load()}
            placeholder="Restaurant ID (e.g. R001)"
            className="rounded-xl border border-stone-300 px-3 py-2 text-sm w-44"
          />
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
                <th className="px-4 py-3">Rest</th>
                <th className="px-4 py-3">Dish Name</th>
                <th className="px-4 py-3">Price</th>
                <th className="px-4 py-3">Diet</th>
                <th className="px-4 py-3">Allergens</th>
                <th className="px-4 py-3">Active</th>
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
                dishes.map((d) => (
                  <tr key={d.id} className="hover:bg-brand-cream/40">
                    <td className="px-4 py-3 font-mono text-xs">{d.id}</td>
                    <td className="px-4 py-3 font-mono text-xs">{d.restaurant_id}</td>
                    <td className="px-4 py-3 font-semibold text-brand-ink">{d.name}</td>
                    <td className="px-4 py-3">₹{d.price}</td>
                    <td className="px-4 py-3 text-xs uppercase font-semibold">{d.veg_type}</td>
                    <td className="px-4 py-3 text-xs text-brand-muted">
                      {d.allergens_source_status === 'EMPTY_LIST'
                        ? 'Unverified'
                        : d.allergens.join(', ')}
                      <span className="block text-[10px] text-stone-400">Fish: {d.fish_status}</span>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleActive(d)}
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          d.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-200 text-stone-600'
                        }`}
                      >
                        {d.is_active ? 'ACTIVE' : 'HIDDEN'}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(d)}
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
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-lg">
                {editing ? `Edit ${editing.id}` : 'Add Dish'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="h-5 w-5 text-stone-400" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3 text-sm">
              {!editing && (
                <input
                  required
                  value={form.restaurant_id}
                  onChange={(e) => setForm({ ...form, restaurant_id: e.target.value })}
                  placeholder="Restaurant ID (e.g. R001)"
                  className="w-full rounded-xl border border-stone-300 px-3 py-2"
                />
              )}
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Dish name"
                className="w-full rounded-xl border border-stone-300 px-3 py-2"
              />
              <div className="grid grid-cols-3 gap-3">
                <select
                  value={form.veg_type}
                  onChange={(e) => setForm({ ...form, veg_type: e.target.value })}
                  className="rounded-xl border border-stone-300 px-3 py-2 bg-white"
                >
                  <option value="veg">veg</option>
                  <option value="egg">egg</option>
                  <option value="nonveg">nonveg</option>
                </select>
                <input
                  required
                  type="number"
                  step="0.01"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                  placeholder="Price"
                  className="rounded-xl border border-stone-300 px-3 py-2"
                />
                <input
                  required
                  type="number"
                  min="0"
                  max="5"
                  value={form.spice_level}
                  onChange={(e) => setForm({ ...form, spice_level: e.target.value })}
                  placeholder="Spice 0-5"
                  className="rounded-xl border border-stone-300 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  type="number"
                  min="1"
                  value={form.prep_minutes}
                  onChange={(e) => setForm({ ...form, prep_minutes: e.target.value })}
                  placeholder="Prep minutes"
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
              <div className="flex gap-4 text-xs font-semibold">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={form.jain_friendly}
                    onChange={(e) => setForm({ ...form, jain_friendly: e.target.checked })}
                  />
                  Jain friendly
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                  />
                  Active on menu
                </label>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-xl bg-brand-orange text-white font-semibold py-2.5"
              >
                {saving ? 'Saving…' : 'Save Dish'}
              </button>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
