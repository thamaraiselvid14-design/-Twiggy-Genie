import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { AdminAuthProvider, useAdminAuth } from './context/AdminAuthContext.jsx';
import { CartProvider } from './context/CartContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { ThemeProvider } from './context/ThemeContext.jsx';
import { LanguageProvider } from './context/LanguageContext.jsx';
import LandingPage from './pages/LandingPage.jsx';
import ExplorePage from './pages/ExplorePage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import SignupPage from './pages/SignupPage.jsx';
import EvalPage from './pages/EvalPage.jsx';
import ProfileCompletePage from './pages/ProfileCompletePage.jsx';
import DashboardPage from './pages/customer/DashboardPage.jsx';
import DiscoverPage from './pages/customer/DiscoverPage.jsx';
import RestaurantDetailPage from './pages/customer/RestaurantDetailPage.jsx';
import CartPage from './pages/customer/CartPage.jsx';
import OrdersPage from './pages/customer/OrdersPage.jsx';
import ProfilePage from './pages/customer/ProfilePage.jsx';
import SettingsPage from './pages/customer/SettingsPage.jsx';
import GeniePage from './pages/customer/GeniePage.jsx';
import AdminLoginPage from './pages/admin/AdminLoginPage.jsx';
import AdminOverviewPage from './pages/admin/AdminOverviewPage.jsx';
import AdminRestaurantsPage from './pages/admin/AdminRestaurantsPage.jsx';
import AdminMenuPage from './pages/admin/AdminMenuPage.jsx';
import AdminOrdersPage from './pages/admin/AdminOrdersPage.jsx';
import AdminCustomersPage from './pages/admin/AdminCustomersPage.jsx';
import AdminAnalyticsPage from './pages/admin/AdminAnalyticsPage.jsx';

function ProtectedCustomerRoute({ children }) {
  const { isAuthenticated, authLoading } = useAuth();
  if (authLoading && !isAuthenticated) return null;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return children;
}

function ProtectedAdminRoute({ children }) {
  const { isAdminAuthenticated, adminLoading } = useAdminAuth();
  if (adminLoading) return null;
  if (!isAdminAuthenticated) return <Navigate to="/admin/login" replace />;
  return children;
}

export default function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <ToastProvider>
        <AuthProvider>
        <AdminAuthProvider>
          <CartProvider>
            <BrowserRouter>
              <Routes>
                {/* Public */}
                <Route path="/" element={<LandingPage />} />
                <Route path="/explore" element={<ExplorePage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/signup" element={<SignupPage />} />
                <Route path="/eval" element={<EvalPage />} />

                {/* Authenticated Customer Routes */}
                <Route
                  path="/profile-setup"
                  element={
                    <ProtectedCustomerRoute>
                      <ProfileCompletePage />
                    </ProtectedCustomerRoute>
                  }
                />
                <Route
                  path="/dashboard"
                  element={
                    <ProtectedCustomerRoute>
                      <DashboardPage />
                    </ProtectedCustomerRoute>
                  }
                />
                <Route
                  path="/discover"
                  element={
                    <ProtectedCustomerRoute>
                      <DiscoverPage />
                    </ProtectedCustomerRoute>
                  }
                />
                <Route
                  path="/search"
                  element={
                    <ProtectedCustomerRoute>
                      <DiscoverPage />
                    </ProtectedCustomerRoute>
                  }
                />
                <Route
                  path="/restaurants/:id"
                  element={
                    <ProtectedCustomerRoute>
                      <RestaurantDetailPage />
                    </ProtectedCustomerRoute>
                  }
                />
                <Route
                  path="/genie"
                  element={
                    <ProtectedCustomerRoute>
                      <GeniePage />
                    </ProtectedCustomerRoute>
                  }
                />
                <Route
                  path="/cart"
                  element={
                    <ProtectedCustomerRoute>
                      <CartPage />
                    </ProtectedCustomerRoute>
                  }
                />
                <Route
                  path="/orders"
                  element={
                    <ProtectedCustomerRoute>
                      <OrdersPage />
                    </ProtectedCustomerRoute>
                  }
                />
                <Route
                  path="/profile"
                  element={
                    <ProtectedCustomerRoute>
                      <ProfilePage />
                    </ProtectedCustomerRoute>
                  }
                />
                <Route
                  path="/settings"
                  element={
                    <ProtectedCustomerRoute>
                      <SettingsPage />
                    </ProtectedCustomerRoute>
                  }
                />
                <Route path="/app/*" element={<Navigate to="/dashboard" replace />} />

                {/* Protected Admin Portal */}
                <Route path="/admin/login" element={<AdminLoginPage />} />
                <Route
                  path="/admin"
                  element={
                    <ProtectedAdminRoute>
                      <AdminOverviewPage />
                    </ProtectedAdminRoute>
                  }
                />
                <Route
                  path="/admin/restaurants"
                  element={
                    <ProtectedAdminRoute>
                      <AdminRestaurantsPage />
                    </ProtectedAdminRoute>
                  }
                />
                <Route
                  path="/admin/menu"
                  element={
                    <ProtectedAdminRoute>
                      <AdminMenuPage />
                    </ProtectedAdminRoute>
                  }
                />
                <Route
                  path="/admin/orders"
                  element={
                    <ProtectedAdminRoute>
                      <AdminOrdersPage />
                    </ProtectedAdminRoute>
                  }
                />
                <Route
                  path="/admin/customers"
                  element={
                    <ProtectedAdminRoute>
                      <AdminCustomersPage />
                    </ProtectedAdminRoute>
                  }
                />
                <Route
                  path="/admin/analytics"
                  element={
                    <ProtectedAdminRoute>
                      <AdminAnalyticsPage />
                    </ProtectedAdminRoute>
                  }
                />

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
          </CartProvider>
        </AdminAuthProvider>
      </AuthProvider>
        </ToastProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
