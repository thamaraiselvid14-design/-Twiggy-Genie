import React, { useEffect, useState } from 'react';
import { RefreshCw, XCircle, CheckCircle2, Clock, Package, Loader2 } from 'lucide-react';
import { apiRequest } from '../api.js';

const STATUS_STYLE = {
  PLACED: 'bg-sky-50 text-sky-700 border-sky-200',
  ACCEPTED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  PREPARING: 'bg-amber-50 text-amber-800 border-amber-200',
  OUT_FOR_DELIVERY: 'bg-orange-50 text-orange-800 border-orange-200',
  DELIVERED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CANCELLED: 'bg-red-50 text-red-700 border-red-200',
};

export default function OrdersPanel({ token, refreshTick }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [cancellingId, setCancellingId] = useState(null);
  const [error, setError] = useState('');

  const loadOrders = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/api/orders', { token });
      setOrders(data.orders || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();
  }, [refreshTick]);

  const handleCancel = async (orderId) => {
    setCancellingId(orderId);
    setError('');
    try {
      await apiRequest(`/api/orders/${orderId}/cancel`, { method: 'POST', token });
      await loadOrders();
    } catch (err) {
      setError(err.message);
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="px-4 py-3 border-b border-stone-200 bg-white flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold text-stone-900">Order Tracking</h2>
          <p className="text-xs text-stone-500">
            Cancellation allowed only before PREPARING begins
          </p>
        </div>
        <button
          type="button"
          onClick={loadOrders}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-700"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="mx-4 mt-3 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {loading && orders.length === 0 && (
          <div className="flex items-center justify-center py-10 text-stone-500 text-sm gap-2">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading orders…
          </div>
        )}
        {!loading && orders.length === 0 && (
          <div className="text-center py-10 text-stone-500 text-sm flex flex-col items-center gap-2">
            <Package className="h-8 w-8 text-stone-300" />
            <span>No orders placed yet.</span>
          </div>
        )}

        {orders.map((order) => {
          const canCancel = order.status === 'PLACED' || order.status === 'ACCEPTED';
          return (
            <div
              key={order.id}
              className="rounded-xl border border-stone-200 bg-white p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-sm text-stone-900">
                    {order.restaurant_name}{' '}
                    <span className="text-xs font-normal text-stone-400">({order.id})</span>
                  </div>
                  <div className="text-xs text-stone-500 flex items-center gap-2 mt-0.5">
                    <span className="font-semibold text-stone-800">₹{order.total}</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" /> ETA {order.eta_minutes} min
                    </span>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                    STATUS_STYLE[order.status] || 'bg-stone-100 text-stone-700 border-stone-200'
                  }`}
                >
                  {order.status}
                </span>
              </div>

              <div className="text-xs text-stone-600 border-t border-stone-100 pt-2 space-y-1">
                {order.items.map((item) => (
                  <div key={item.dish_id} className="flex justify-between">
                    <span>
                      {item.quantity}× {item.dish_name_snapshot}
                    </span>
                    <span className="font-medium">₹{item.line_total}</span>
                  </div>
                ))}
              </div>

              <div className="border-t border-stone-100 pt-2">
                <div className="text-[11px] font-semibold text-stone-500 mb-1.5">
                  Append-Only Status History
                </div>
                <div className="space-y-1">
                  {order.status_events.map((ev) => (
                    <div key={ev.id} className="flex items-center gap-2 text-[11px] text-stone-600">
                      <CheckCircle2
                        className={`h-3 w-3 shrink-0 ${
                          ev.status === 'CANCELLED' ? 'text-red-500' : 'text-emerald-600'
                        }`}
                      />
                      <span className="font-semibold">{ev.status}</span>
                      <span className="text-stone-400">
                        {new Date(ev.created_at).toLocaleTimeString()}
                      </span>
                      {ev.note && <span className="text-stone-500 truncate">— {ev.note}</span>}
                    </div>
                  ))}
                </div>
              </div>

              {canCancel && (
                <div className="pt-1">
                  <button
                    type="button"
                    disabled={cancellingId === order.id}
                    onClick={() => handleCancel(order.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold px-3 py-1.5"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    {cancellingId === order.id ? 'Cancelling…' : 'Cancel Order'}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
