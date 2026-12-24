import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Store,
  UtensilsCrossed,
  Users,
  Package,
  Activity,
  CheckCircle2,
  XCircle,
  IndianRupee,
  Loader2,
} from 'lucide-react';
import { apiRequest } from '../../api.js';
import { useAdminAuth } from '../../context/AdminAuthContext.jsx';
import AdminLayout from '../../components/AdminLayout.jsx';

export default function AdminOverviewPage() {
  const { adminToken } = useAdminAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest('/api/admin/overview', { token: adminToken })
      .then((d) => setData(d))
      .catch((err) => setError(err.message));
  }, [adminToken]);

  const cards = data
    ? [
        { label: 'Total Restaurants', value: data.total_restaurants, sub: `${data.open_restaurants} open`, icon: Store, to: '/admin/restaurants' },
        { label: 'Total Dishes', value: data.total_dishes, sub: `${data.active_dishes} active`, icon: UtensilsCrossed, to: '/admin/menu' },
        { label: 'Total Customers', value: data.total_customers, sub: 'role = customer', icon: Users, to: '/admin/customers' },
        { label: 'Total Orders', value: data.total_orders, sub: 'all statuses', icon: Package, to: '/admin/orders' },
        { label: 'Active Orders', value: data.active_orders, sub: 'in progress', icon: Activity, to: '/admin/orders' },
        { label: 'Completed Orders', value: data.completed_orders, sub: 'DELIVERED', icon: CheckCircle2, to: '/admin/orders' },
        { label: 'Cancelled Orders', value: data.cancelled_orders, sub: 'CANCELLED', icon: XCircle, to: '/admin/orders' },
        { label: 'Total Revenue', value: `₹${data.total_revenue}`, sub: 'non-cancelled orders', icon: IndianRupee, to: '/admin/analytics' },
      ]
    : [];

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-brand-ink">
            Admin Overview
          </h1>
          <p className="text-sm text-brand-muted mt-0.5">
            Live statistics queried directly from PostgreSQL.
          </p>
        </div>

        {error && (
          <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {!data && !error && (
          <div className="flex items-center gap-2 text-sm text-brand-muted py-12 justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-brand-orange" /> Loading database stats…
          </div>
        )}

        {data && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {cards.map((c) => {
                const Icon = c.icon;
                return (
                  <Link
                    key={c.label}
                    to={c.to}
                    className="rounded-2xl bg-white border border-stone-200 p-5 shadow-card hover:border-brand-orange/50 transition"
                  >
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-semibold text-brand-muted">{c.label}</span>
                      <div className="h-8 w-8 rounded-lg bg-orange-50 text-brand-orange flex items-center justify-center">
                        <Icon className="h-4 w-4" />
                      </div>
                    </div>
                    <div className="font-display text-2xl font-extrabold text-brand-ink">
                      {c.value}
                    </div>
                    <div className="text-[11px] text-stone-400 mt-0.5">{c.sub}</div>
                  </Link>
                );
              })}
            </div>

            <div className="rounded-3xl bg-white border border-stone-200 shadow-card overflow-hidden">
              <div className="px-6 py-4 border-b border-stone-100">
                <h2 className="font-display font-bold text-base text-brand-ink">
                  Recent Admin Audit Logs
                </h2>
              </div>
              {data.recent_audits.length === 0 ? (
                <div className="p-6 text-sm text-brand-muted">No admin actions logged yet.</div>
              ) : (
                <div className="divide-y divide-stone-100">
                  {data.recent_audits.map((a) => (
                    <div
                      key={a.id}
                      className="px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-brand-dark text-brand-amber font-mono font-semibold">
                          {a.action}
                        </span>
                        <span className="text-brand-ink font-medium">
                          {a.target_type}:{a.target_id}
                        </span>
                      </div>
                      <span className="text-stone-400">
                        {new Date(a.created_at).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </AdminLayout>
  );
}
