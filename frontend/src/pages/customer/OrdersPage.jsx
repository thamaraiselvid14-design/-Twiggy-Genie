import React from 'react';
import CustomerLayout from '../../components/CustomerLayout.jsx';
import OrdersPanel from '../../components/OrdersPanel.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

export default function OrdersPage() {
  const { token } = useAuth();
  return (
    <CustomerLayout>
      <div className="max-w-4xl mx-auto space-y-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-brand-ink">
            My Orders
          </h1>
          <p className="text-sm text-brand-muted mt-0.5">
            Track live order status transitions and cancel before preparation begins.
          </p>
        </div>
        <div className="rounded-3xl bg-white border border-stone-200 shadow-card overflow-hidden">
          <OrdersPanel token={token} refreshTick={0} />
        </div>
      </div>
    </CustomerLayout>
  );
}
