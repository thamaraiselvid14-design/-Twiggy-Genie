import React, { useEffect, useState } from 'react';
import { RefreshCw, CheckCircle2, X, Loader2 } from 'lucide-react';
import { apiRequest } from '../../api.js';
import { useAdminAuth } from '../../context/AdminAuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import AdminLayout from '../../components/AdminLayout.jsx';

export default function AdminOrdersPage() {
  const { adminToken } = useAdminAuth();
  const { pushToast } = useToast();

  const [orders, setOrders] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
      const res = await apiRequest(`/api/admin/orders${qs}`, { token: adminToken });
      setOrders(res.orders || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [adminToken, statusFilter]);

  const openDetail = async (id) => {
    try {
      const detail = await apiRequest(`/api/admin/orders/${id}`, { token: adminToken });
      setSelected(detail);
    } catch (err) {
      pushToast(err.message, 'error');
    }
  };

  const transition = async (orderId, targetStatus) => {
    try {
      await apiRequest(`/api/admin/orders/${orderId}/transition`, {
        method: 'POST',
        token: adminToken,
        body: { target_status: targetStatus },
      });
      pushToast(`Order ${orderId} moved to ${targetStatus}.`, 'success');
      load();
      if (selected?.id === orderId) openDetail(orderId);
    } catch (err) {
      pushToast(err.message, 'error');
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold text-brand-ink">Order Management</h1>
            <p className="text-sm text-brand-muted">Only valid lifecycle transitions are permitted by the backend.</p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-stone-300 px-3 py-2 text-sm bg-white"
            >
              <option value="">All statuses</option>
              {['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'].map(
                (s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                )
              )}
            </select>
            <button
              type="button"
              onClick={load}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-semibold"
            >
              <RefreshCw className="h-4 w-4" /> Refresh
            </button>
          </div>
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
                <th className="px-4 py-3">Order ID</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Restaurant</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-brand-muted">
                    <Loader2 className="h-4 w-4 animate-spin inline mr-2" /> Loading…
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-brand-muted">
                    No orders found.
                  </td>
                </tr>
              ) : (
                orders.map((o) => (
                  <tr key={o.id} className="hover:bg-brand-cream/40">
                    <td className="px-4 py-3 font-mono text-xs font-semibold">{o.id}</td>
                    <td className="px-4 py-3">{o.customer_name}</td>
                    <td className="px-4 py-3">{o.restaurant_name}</td>
                    <td className="px-4 py-3 font-semibold">₹{o.total}</td>
                    <td className="px-4 py-3">
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-stone-100 text-brand-ink">
                        {o.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-brand-muted">
                      {new Date(o.placed_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openDetail(o.id)}
                        className="text-xs font-semibold text-brand-orange hover:underline"
                      >
                        Manage
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="font-display font-bold text-lg">{selected.id}</h2>
                <p className="text-xs text-brand-muted">
                  {selected.customer_name} · {selected.restaurant_name} · ₹{selected.total}
                </p>
              </div>
              <button type="button" onClick={() => setSelected(null)}>
                <X className="h-5 w-5 text-stone-400" />
              </button>
            </div>

            <div className="rounded-xl bg-brand-cream p-3 text-xs space-y-1">
              {selected.items.map((item) => (
                <div key={item.dish_id} className="flex justify-between">
                  <span>
                    {item.quantity}× {item.name}
                  </span>
                  <span className="font-semibold">₹{item.line_total}</span>
                </div>
              ))}
            </div>

            <div>
              <div className="text-xs font-bold text-brand-muted uppercase mb-2">
                Append-Only Status History
              </div>
              <div className="space-y-1.5">
                {selected.status_events.map((ev) => (
                  <div key={ev.id} className="flex items-center gap-2 text-xs">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    <span className="font-bold">{ev.status}</span>
                    <span className="text-stone-400">
                      {new Date(ev.created_at).toLocaleTimeString()}
                    </span>
                    {ev.note && <span className="text-brand-muted truncate">— {ev.note}</span>}
                  </div>
                ))}
              </div>
            </div>

            {selected.allowed_next_statuses.length > 0 ? (
              <div className="pt-2 border-t border-stone-100 space-y-2">
                <div className="text-xs font-bold text-brand-ink">Valid Next Transitions:</div>
                <div className="flex flex-wrap gap-2">
                  {selected.allowed_next_statuses.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => transition(selected.id, st)}
                      className={`rounded-xl px-4 py-2 text-xs font-semibold text-white ${
                        st === 'CANCELLED'
                          ? 'bg-red-600 hover:bg-red-700'
                          : 'bg-brand-orange hover:bg-[#e85c10]'
                      }`}
                    >
                      Mark {st}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="text-xs text-stone-500 pt-2 border-t border-stone-100">
                Terminal status — no further transitions allowed.
              </div>
            )}
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
