import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  ShieldAlert,
  Clock,
  Loader2,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../../api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCart } from '../../context/CartContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import CustomerLayout from '../../components/CustomerLayout.jsx';

export default function CartPage() {
  const navigate = useNavigate();
  const { token } = useAuth();
  const { cart, modifyCart, refreshCart } = useCart();
  const { pushToast } = useToast();

  const [preview, setPreview] = useState(null);
  const [hvChecked, setHvChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const items = cart?.items || [];

  const handleQty = async (dishId, nextQty) => {
    setBusy(true);
    setError('');
    try {
      await modifyCart(dishId, Math.max(0, nextQty), 'set');
      setPreview(null);
      setHvChecked(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async () => {
    setBusy(true);
    setError('');
    try {
      const data = await apiRequest('/api/orders/preview', { method: 'POST', token });
      setPreview(data);
      setHvChecked(false);
      pushToast('Order preview generated. Please confirm to place your order.', 'info');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmAndPlace = async () => {
    if (!preview) return;
    setBusy(true);
    setError('');
    try {
      const cid = preview.confirmation_id;
      await apiRequest(`/api/orders/confirmations/${cid}/approve`, {
        method: 'POST',
        token,
      });
      if (preview.requires_high_value_confirm && hvChecked) {
        await apiRequest(`/api/orders/confirmations/${cid}/confirm-high-value`, {
          method: 'POST',
          token,
          body: { confirmed_total: preview.total },
        });
      }
      const order = await apiRequest('/api/orders', {
        method: 'POST',
        token,
        body: { confirmation_id: cid },
      });
      setPreview(null);
      await refreshCart();
      pushToast(`Order ${order.id} placed successfully!`, 'success');
      navigate('/orders');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <CustomerLayout>
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-brand-ink">
              My Cart
            </h1>
            <p className="text-sm text-brand-muted mt-0.5">
              Single-restaurant cart with server-calculated totals and mandatory explicit confirmation.
            </p>
          </div>
          <Link
            to="/genie"
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-dark text-white text-xs font-semibold px-4 py-2"
          >
            <Sparkles className="h-3.5 w-3.5 text-brand-amber" /> Edit with AI Genie
          </Link>
        </div>

        {error && (
          <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {items.length === 0 ? (
          <div className="rounded-3xl bg-white border border-stone-200 p-12 text-center shadow-card space-y-4">
            <div className="h-14 w-14 rounded-2xl bg-orange-50 text-brand-orange flex items-center justify-center mx-auto">
              <ShoppingBag className="h-7 w-7" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-brand-ink">Your cart is empty</h2>
              <p className="text-sm text-brand-muted mt-1">
                Explore open restaurants or ask AI Genie to find safe dishes for you.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-3">
              <Link
                to="/discover"
                className="rounded-xl bg-brand-orange hover:bg-[#e85c10] text-white text-sm font-semibold px-5 py-2.5"
              >
                Discover Restaurants
              </Link>
              <Link
                to="/genie"
                className="rounded-xl border border-stone-300 bg-white text-brand-ink text-sm font-semibold px-5 py-2.5"
              >
                Ask AI Genie
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 rounded-3xl bg-white border border-stone-200 p-6 shadow-card space-y-4">
              <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                <div>
                  <div className="font-display font-bold text-base text-brand-ink">
                    {cart.restaurant_name}
                  </div>
                  <div className="text-xs text-brand-muted">ID: {cart.restaurant_id}</div>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                    cart.restaurant_is_open
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-red-50 text-red-700'
                  }`}
                >
                  {cart.restaurant_is_open ? 'OPEN' : 'CLOSED'}
                </span>
              </div>

              <div className="space-y-3">
                {items.map((item) => (
                  <div
                    key={item.dish_id}
                    className="rounded-2xl border border-stone-100 bg-brand-cream/60 p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-brand-ink truncate">
                        {item.name}
                      </div>
                      <div className="text-xs text-brand-muted">
                        ₹{item.unit_price} × {item.quantity} ={' '}
                        <span className="font-semibold text-brand-ink">₹{item.line_total}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleQty(item.dish_id, item.quantity - 1)}
                        className="h-8 w-8 rounded-lg border border-stone-300 bg-white hover:bg-stone-100 flex items-center justify-center"
                      >
                        {item.quantity === 1 ? (
                          <Trash2 className="h-3.5 w-3.5 text-red-600" />
                        ) : (
                          <Minus className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <span className="w-7 text-center text-sm font-bold">{item.quantity}</span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleQty(item.dish_id, item.quantity + 1)}
                        className="h-8 w-8 rounded-lg border border-stone-300 bg-white hover:bg-stone-100 flex items-center justify-center"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-3xl bg-white border border-stone-200 p-6 shadow-card space-y-3">
                <h2 className="font-display font-bold text-base text-brand-ink">
                  Server Bill Summary
                </h2>
                <div className="space-y-1.5 text-sm">
                  <div className="flex justify-between text-brand-muted">
                    <span>Subtotal</span>
                    <span>₹{cart.subtotal}</span>
                  </div>
                  <div className="flex justify-between text-brand-muted">
                    <span>Delivery fee</span>
                    <span>₹{cart.delivery_fee}</span>
                  </div>
                  <div className="flex justify-between font-display font-extrabold text-base text-brand-ink pt-2 border-t border-stone-100">
                    <span>Total</span>
                    <span>₹{cart.total}</span>
                  </div>
                </div>

                {!preview && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handlePreview}
                    className="w-full rounded-xl bg-brand-dark hover:bg-brand-dark-soft text-white text-sm font-semibold py-3 transition flex items-center justify-center gap-2"
                  >
                    {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                    Preview Order
                  </button>
                )}
              </div>

              {preview && (
                <div className="rounded-3xl bg-amber-50 border border-amber-200 p-5 space-y-3 shadow-card">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wide text-amber-900">
                        Confirm Order Preview
                      </div>
                      <div className="text-[11px] text-amber-800 break-all mt-0.5">
                        <code>{preview.confirmation_id}</code>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-900">
                      <Clock className="h-3.5 w-3.5" /> {preview.eta_minutes}m
                    </span>
                  </div>

                  <div className="rounded-xl bg-white border border-amber-200 p-3 text-xs space-y-1">
                    <div className="text-brand-muted">Deliver to: {preview.delivery_address}</div>
                    <div className="font-bold text-brand-ink">Final Total: ₹{preview.total}</div>
                    <div className="text-[10px] text-stone-400">
                      Expires {new Date(preview.expires_at).toLocaleTimeString()}
                    </div>
                  </div>

                  {preview.requires_high_value_confirm && (
                    <label className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hvChecked}
                        onChange={(e) => setHvChecked(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        <span className="font-bold flex items-center gap-1">
                          <ShieldAlert className="h-3.5 w-3.5" /> High-value confirmation (&gt; ₹2,000)
                        </span>
                        I explicitly confirm placing this order for ₹{preview.total}.
                      </span>
                    </label>
                  )}

                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy || (preview.requires_high_value_confirm && !hvChecked)}
                      onClick={handleConfirmAndPlace}
                      className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white text-xs font-semibold py-2.5 flex items-center justify-center gap-1.5"
                    >
                      {busy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      Confirm &amp; Place
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setPreview(null)}
                      className="rounded-xl border border-stone-300 bg-white text-brand-ink text-xs font-semibold px-3 py-2.5 flex items-center gap-1"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </CustomerLayout>
  );
}
