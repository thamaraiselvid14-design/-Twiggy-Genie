import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
} from 'recharts';
import { Loader2, IndianRupee } from 'lucide-react';
import { apiRequest } from '../../api.js';
import { useAdminAuth } from '../../context/AdminAuthContext.jsx';
import { useTheme } from '../../context/ThemeContext.jsx';
import AdminLayout from '../../components/AdminLayout.jsx';

const PIE_COLORS = ['#FF6B1A', '#FF9F1C', '#10B981', '#6366F1', '#EF4444', '#64748B'];

export default function AdminAnalyticsPage() {
  const { adminToken } = useAdminAuth();
  const { isDark } = useTheme();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const css = getComputedStyle(document.documentElement);
  const gridColor = css.getPropertyValue('--chart-grid').trim();
  const axisColor = css.getPropertyValue('--chart-axis').trim();
  const tooltipStyle = {
    backgroundColor: css.getPropertyValue('--chart-tooltip-bg').trim(),
    borderColor: css.getPropertyValue('--chart-tooltip-border').trim(),
    color: css.getPropertyValue('--chart-tooltip-text').trim(),
    borderRadius: '12px',
    fontSize: '12px',
  };
  const altBarColor = css.getPropertyValue('--chart-bar-alt').trim();
  const primaryBarColor = css.getPropertyValue('--brand-primary').trim();
  const areaFillColor = css.getPropertyValue('--brand-secondary').trim();

  useEffect(() => {
    apiRequest('/api/admin/analytics', { token: adminToken })
      .then((d) => setData(d))
      .catch((err) => setError(err.message));
  }, [adminToken]);

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-extrabold text-brand-ink">Analytics</h1>
            <p className="text-sm text-brand-muted">
              100% real SQL aggregations computed from PostgreSQL records.
            </p>
          </div>
          {data && (
            <div className="rounded-2xl bg-brand-dark text-white px-5 py-3 flex items-center gap-3">
              <IndianRupee className="h-5 w-5 text-brand-amber" />
              <div>
                <div className="text-[10px] uppercase tracking-wider text-stone-400">
                  Total Revenue (Non-Cancelled)
                </div>
                <div className="font-display text-xl font-extrabold">₹{data.total_revenue}</div>
              </div>
            </div>
          )}
        </div>

        {error && (
          <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {!data && !error && (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-brand-muted">
            <Loader2 className="h-5 w-5 animate-spin text-brand-orange" /> Loading analytics…
          </div>
        )}

        {data && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Restaurants by City */}
            <div className="rounded-3xl bg-white border border-stone-200 p-5 shadow-card">
              <h2 className="font-display font-bold text-base text-brand-ink mb-4">
                Restaurants by City
              </h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.restaurants_by_city}>
                    <defs>
                      <linearGradient id="orangeBarGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#FF8F2D" stopOpacity={1} />
                        <stop offset="100%" stopColor="#FF6B1A" stopOpacity={0.65} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                    <XAxis dataKey="city" tick={{ fontSize: 12, fill: axisColor }} />
                    <YAxis tick={{ fontSize: 12, fill: axisColor }} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar dataKey="count" fill="url(#orangeBarGrad)" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Orders by Status */}
            <div className="rounded-3xl bg-white border border-stone-200 p-5 shadow-card">
              <h2 className="font-display font-bold text-base text-brand-ink mb-4">
                Orders by Status
              </h2>
              {data.orders_by_status.length === 0 ? (
                <div className="h-64 flex items-center justify-center text-sm text-brand-muted">
                  No orders recorded yet.
                </div>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.orders_by_status}
                        dataKey="count"
                        nameKey="status"
                        cx="50%"
                        cy="50%"
                        outerRadius={85}
                        label
                      >
                        {data.orders_by_status.map((_, idx) => (
                          <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={tooltipStyle} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Orders Over Time */}
            <div className="rounded-3xl bg-white border border-stone-200 p-5 shadow-card">
              <h2 className="font-display font-bold text-base text-brand-ink mb-4">
                Orders Over Time
              </h2>
              {data.orders_over_time.length === 0 ? (
                <div className="h-64 flex items-center justify-center text-sm text-brand-muted">
                  No order history recorded yet.
                </div>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.orders_over_time}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: axisColor }} />
                      <YAxis tick={{ fontSize: 12, fill: axisColor }} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Area
                        type="monotone"
                        dataKey="orders"
                        stroke={primaryBarColor}
                        fill={areaFillColor}
                        fillOpacity={0.25}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Popular Dishes */}
            <div className="rounded-3xl bg-white border border-stone-200 p-5 shadow-card">
              <h2 className="font-display font-bold text-base text-brand-ink mb-4">
                Popular Dishes (by Quantity)
              </h2>
              {data.popular_dishes.length === 0 ? (
                <div className="h-64 flex items-center justify-center text-sm text-brand-muted">
                  No dish sales recorded yet.
                </div>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.popular_dishes} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                      <XAxis type="number" tick={{ fontSize: 11, fill: axisColor }} />
                      <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 11, fill: axisColor }} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar dataKey="quantity" fill={altBarColor} radius={[0, 8, 8, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
