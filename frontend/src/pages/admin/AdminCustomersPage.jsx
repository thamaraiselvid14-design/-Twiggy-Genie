import React, { useEffect, useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../../api.js';
import { useAdminAuth } from '../../context/AdminAuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import AdminLayout from '../../components/AdminLayout.jsx';

export default function AdminCustomersPage() {
  const { adminToken } = useAdminAuth();
  const { pushToast } = useToast();

  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/api/admin/customers', { token: adminToken });
      setCustomers(res.customers || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [adminToken]);

  const toggleStatus = async (c) => {
    try {
      await apiRequest(`/api/admin/customers/${c.id}/status`, {
        method: 'PATCH',
        token: adminToken,
        body: { is_active: !c.is_active },
      });
      pushToast(`Account ${!c.is_active ? 'activated' : 'deactivated'}.`, 'success');
      load();
    } catch (err) {
      pushToast(err.message, 'error');
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-5">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-brand-ink">Customer Management</h1>
          <p className="text-sm text-brand-muted">
            Safe account view — passwords, hashes, and tokens are never returned by the API.
          </p>
        </div>

        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-900 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
          Deactivated accounts immediately lose API and MCP access.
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
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">City</th>
                <th className="px-4 py-3">Diet</th>
                <th className="px-4 py-3">Orders</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-brand-muted">
                    <Loader2 className="h-4 w-4 animate-spin inline mr-2" /> Loading…
                  </td>
                </tr>
              ) : (
                customers.map((c) => (
                  <tr key={c.id} className="hover:bg-brand-cream/40">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-brand-ink">
                        {c.full_name || (c.is_eval_user ? 'Evaluation User' : '—')}
                      </div>
                      <div className="text-xs text-brand-muted">
                        {c.email || `eval:${c.id.slice(0, 8)}`}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs font-mono uppercase">{c.role}</td>
                    <td className="px-4 py-3">{c.city}</td>
                    <td className="px-4 py-3 text-xs uppercase font-semibold">{c.diet}</td>
                    <td className="px-4 py-3">{c.order_count}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          c.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {c.is_active ? 'ACTIVE' : 'SUSPENDED'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleStatus(c)}
                        className="text-xs font-semibold text-brand-orange hover:underline"
                      >
                        {c.is_active ? 'Suspend' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AdminLayout>
  );
}
