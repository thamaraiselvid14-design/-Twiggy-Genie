import React, { useState } from 'react';
import {
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Wrench,
  Activity,
  ChevronDown,
  ChevronRight,
  Loader2,
  Clock,
  Sparkles,
} from 'lucide-react';

export const TOOL_FRIENDLY_LABELS = {
  search_restaurants: 'Searching restaurants',
  get_menu: 'Fetching menu',
  add_to_cart: 'Updating cart',
  view_cart: 'Checking cart',
  preview_order: 'Preparing order preview',
  place_order: 'Placing confirmed order',
  track_order: 'Checking order status',
  cancel_order: 'Cancelling order',
};

export default function SidePanel({
  cart,
  pendingPreview,
  toolActivity,
  latestMetrics,
  busyAction,
  onUpdateQty,
  onPreviewOrder,
  onConfirmAndPlace,
  onCancelPreview,
}) {
  const [expandedTool, setExpandedTool] = useState(null);
  const [hvChecked, setHvChecked] = useState(false);

  const items = cart?.items || [];
  const requiresHv = Boolean(pendingPreview?.requires_high_value_confirm);
  const hvAlreadyDone = Boolean(pendingPreview?.high_value_confirmed);

  return (
    <aside className="w-full h-full bg-white flex flex-col overflow-y-auto">
      {/* Live Cart */}
      <section className="p-4 border-b border-stone-200">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-display text-sm font-bold text-brand-ink flex items-center gap-1.5">
            <ShoppingCart className="h-4 w-4 text-brand-orange" />
            Live Cart
          </h3>
          {cart?.restaurant_name && (
            <span className="text-[11px] font-medium text-brand-muted truncate max-w-[160px]">
              {cart.restaurant_name}
            </span>
          )}
        </div>

        {items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-200 bg-brand-cream/50 px-3 py-4 text-center text-xs text-brand-muted">
            Your backend cart is empty. Ask Genie or add dishes from any menu.
          </div>
        ) : (
          <div className="space-y-2">
            {items.map((item) => (
              <div
                key={item.dish_id}
                className="flex items-center justify-between gap-2 rounded-xl border border-stone-100 bg-brand-cream/60 px-2.5 py-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-brand-ink truncate">{item.name}</div>
                  <div className="text-[11px] text-brand-muted">
                    ₹{item.unit_price} × {item.quantity} ={' '}
                    <span className="font-semibold text-brand-ink">₹{item.line_total}</span>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => onUpdateQty(item.dish_id, item.quantity - 1)}
                    className="h-6 w-6 rounded-md border border-stone-300 bg-white hover:bg-stone-100 flex items-center justify-center"
                    title="Decrease quantity"
                  >
                    {item.quantity === 1 ? (
                      <Trash2 className="h-3 w-3 text-red-500" />
                    ) : (
                      <Minus className="h-3 w-3" />
                    )}
                  </button>
                  <span className="w-5 text-center text-xs font-bold">{item.quantity}</span>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => onUpdateQty(item.dish_id, item.quantity + 1)}
                    className="h-6 w-6 rounded-md border border-stone-300 bg-white hover:bg-stone-100 flex items-center justify-center"
                    title="Increase quantity"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}

            <div className="pt-2.5 mt-2 border-t border-stone-200 space-y-1 text-xs">
              <div className="flex justify-between text-brand-muted">
                <span>Subtotal</span>
                <span>₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between text-brand-muted">
                <span>Delivery fee</span>
                <span>₹{cart.delivery_fee}</span>
              </div>
              <div className="flex justify-between font-display font-extrabold text-sm text-brand-ink pt-1">
                <span>Server Total</span>
                <span>₹{cart.total}</span>
              </div>
            </div>

            <button
              type="button"
              disabled={busyAction}
              onClick={() => {
                setHvChecked(false);
                onPreviewOrder();
              }}
              className="mt-2 w-full rounded-xl bg-brand-dark hover:bg-brand-dark-soft disabled:bg-stone-300 text-white text-xs font-semibold py-2.5 transition flex items-center justify-center gap-1.5"
            >
              {busyAction && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Preview Order
            </button>
          </div>
        )}
      </section>

      {/* Pending Explicit Confirmation Card */}
      {pendingPreview && (
        <section className="p-4 border-b border-amber-200 bg-amber-50/80 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-amber-900 uppercase tracking-wide flex items-center gap-1">
                <Sparkles className="h-3.5 w-3.5 text-brand-orange" />
                Waiting for Confirmation
              </h3>
              <p className="text-[11px] text-amber-800 mt-0.5 break-all">
                <code>{pendingPreview.confirmation_id}</code>
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] text-amber-900 font-semibold shrink-0">
              <Clock className="h-3 w-3" /> {pendingPreview.eta_minutes}m
            </span>
          </div>

          <div className="rounded-xl bg-white border border-amber-200 p-2.5 text-xs space-y-1">
            <div className="font-semibold text-brand-ink">{pendingPreview.restaurant_name}</div>
            {Array.isArray(pendingPreview.items) && pendingPreview.items.length > 0 && (
              <ul className="space-y-0.5 text-[11px] text-stone-700 py-1 border-t border-stone-100">
                {pendingPreview.items.map((item) => (
                  <li key={item.dish_id} className="flex justify-between gap-2">
                    <span className="truncate">{item.quantity} × {item.name}</span>
                    <span className="font-medium shrink-0">₹{item.line_total}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="text-[11px] text-brand-muted">
              Deliver to: {pendingPreview.delivery_address}
            </div>
            <div className="flex justify-between font-bold text-brand-ink pt-1 border-t border-stone-100">
              <span>Final Total</span>
              <span>₹{pendingPreview.total}</span>
            </div>
            {pendingPreview.expires_at && (
              <div className="text-[10px] text-stone-400">
                Expires {new Date(pendingPreview.expires_at).toLocaleTimeString()}
              </div>
            )}
          </div>

          {requiresHv && !hvAlreadyDone && (
            <label className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 p-2.5 text-[11px] text-red-800 cursor-pointer">
              <input
                type="checkbox"
                checked={hvChecked}
                onChange={(e) => setHvChecked(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <span className="font-bold flex items-center gap-1">
                  <ShieldAlert className="h-3.5 w-3.5" /> High-value double check
                </span>
                Confirm order above ₹2,000 (₹{pendingPreview.total}).
              </span>
            </label>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              disabled={busyAction || (requiresHv && !hvAlreadyDone && !hvChecked)}
              onClick={() => onConfirmAndPlace(requiresHv && hvChecked)}
              className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white text-xs font-semibold py-2 flex items-center justify-center gap-1 transition"
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> Confirm &amp; Place
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={onCancelPreview}
              className="rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-brand-ink text-xs font-semibold px-3 py-2 flex items-center justify-center gap-1"
            >
              <XCircle className="h-3.5 w-3.5" /> Cancel
            </button>
          </div>
        </section>
      )}

      {/* MCP Tool Activity */}
      <section className="p-4 border-b border-stone-200">
        <h3 className="font-display text-xs font-bold text-brand-ink uppercase tracking-wide flex items-center gap-1.5 mb-2.5">
          <Wrench className="h-3.5 w-3.5 text-ai-glow" />
          MCP Tool Trace ({toolActivity.length})
        </h3>
        {toolActivity.length === 0 ? (
          <p className="text-[11px] text-brand-muted leading-relaxed">
            Real tool calls executed against <code>/mcp</code> appear here with inputs, results,
            and latency.
          </p>
        ) : (
          <div className="space-y-1.5 max-h-64 overflow-y-auto pr-0.5">
            {toolActivity.map((entry, idx) => {
              const isOpen = expandedTool === idx;
              const friendly = TOOL_FRIENDLY_LABELS[entry.name] || entry.name;
              return (
                <div
                  key={`${entry.name}-${idx}`}
                  className={`rounded-xl border text-[11px] ${
                    entry.is_error
                      ? 'border-red-200 bg-red-50/70'
                      : entry.status === 'RUN'
                      ? 'border-orange-200 bg-orange-50/60'
                      : 'border-stone-200 bg-brand-cream/40'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setExpandedTool(isOpen ? null : idx)}
                    className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 font-semibold text-brand-ink truncate">
                        {isOpen ? (
                          <ChevronDown className="h-3 w-3 shrink-0" />
                        ) : (
                          <ChevronRight className="h-3 w-3 shrink-0" />
                        )}
                        <code>{entry.name}</code>
                      </div>
                      <div className="text-[10px] text-brand-muted pl-4 truncate">{friendly}</div>
                    </div>
                    <span
                      className={`shrink-0 font-mono text-[10px] font-bold ${
                        entry.is_error
                          ? 'text-red-700'
                          : entry.status === 'RUN'
                          ? 'text-brand-orange'
                          : 'text-emerald-700'
                      }`}
                    >
                      {entry.status || (entry.is_error ? 'ERR' : 'OK')}
                      {entry.latency_ms !== undefined ? ` ${entry.latency_ms}ms` : ''}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="px-2.5 pb-2 space-y-1 border-t border-stone-200/70 pt-1.5 font-mono text-[10px] overflow-x-auto">
                      <div className="text-stone-500">args:</div>
                      <pre className="whitespace-pre-wrap break-all">
                        {JSON.stringify(entry.args || {}, null, 2)}
                      </pre>
                      {entry.result !== undefined && (
                        <>
                          <div className="text-stone-500 pt-1">result:</div>
                          <pre className="whitespace-pre-wrap break-all max-h-32 overflow-y-auto">
                            {JSON.stringify(entry.result, null, 2)}
                          </pre>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Last Turn Metrics */}
      {latestMetrics && (
        <section className="p-4">
          <h3 className="font-display text-xs font-bold text-brand-ink uppercase tracking-wide flex items-center gap-1.5 mb-2">
            <Activity className="h-3.5 w-3.5 text-brand-orange" />
            Last Turn Metrics
          </h3>
          <div className="grid grid-cols-2 gap-1.5 text-[11px] text-brand-muted">
            <div className="rounded-lg bg-brand-cream px-2.5 py-1.5">
              <div className="text-[10px] text-stone-400">Model</div>
              <div className="font-semibold text-brand-ink truncate">{latestMetrics.model_name}</div>
            </div>
            <div className="rounded-lg bg-brand-cream px-2.5 py-1.5">
              <div className="text-[10px] text-stone-400">Latency</div>
              <div className="font-semibold text-brand-ink">
                {latestMetrics.total_turn_latency_ms} ms
              </div>
            </div>
            <div className="rounded-lg bg-brand-cream px-2.5 py-1.5">
              <div className="text-[10px] text-stone-400">Tokens</div>
              <div className="font-semibold text-brand-ink">
                {latestMetrics.total_tokens ?? 'n/a'}
              </div>
            </div>
            <div className="rounded-lg bg-brand-cream px-2.5 py-1.5">
              <div className="text-[10px] text-stone-400">Est. Cost</div>
              <div className="font-semibold text-brand-ink">
                {latestMetrics.estimated_cost_usd
                  ? `$${latestMetrics.estimated_cost_usd}`
                  : 'Unset'}
              </div>
            </div>
            <div className="rounded-lg bg-brand-cream px-2.5 py-1.5">
              <div className="text-[10px] text-stone-400">Tools / Fails</div>
              <div className="font-semibold text-brand-ink">
                {latestMetrics.tool_call_count} / {latestMetrics.tool_failure_count}
              </div>
            </div>
            <div className="rounded-lg bg-brand-cream px-2.5 py-1.5">
              <div className="text-[10px] text-stone-400">API Fails / Retries</div>
              <div className="font-semibold text-brand-ink">
                {latestMetrics.api_failure_count} / {latestMetrics.retry_count}
              </div>
            </div>
          </div>
        </section>
      )}
    </aside>
  );
}
