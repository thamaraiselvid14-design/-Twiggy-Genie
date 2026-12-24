import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../api.js';
import { useAuth } from './AuthContext.jsx';

const CartContext = createContext(null);

export function CartProvider({ children }) {
  const { token, isAuthenticated } = useAuth();
  const [cart, setCart] = useState(null);
  const [cartLoading, setCartLoading] = useState(false);

  const refreshCart = useCallback(async () => {
    if (!token) {
      setCart(null);
      return null;
    }
    setCartLoading(true);
    try {
      const data = await apiRequest('/api/cart', { token });
      setCart(data);
      return data;
    } catch {
      return null;
    } finally {
      setCartLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (isAuthenticated && token) {
      refreshCart();
    } else {
      setCart(null);
    }
  }, [isAuthenticated, token, refreshCart]);

  const modifyCart = useCallback(
    async (dishId, quantity = 1, mode = 'add') => {
      const updated = await apiRequest('/api/cart/items', {
        method: 'POST',
        token,
        body: { dish_id: dishId, quantity, mode },
      });
      setCart(updated);
      return updated;
    },
    [token]
  );

  return (
    <CartContext.Provider
      value={{
        cart,
        cartCount: cart?.item_count || 0,
        cartLoading,
        refreshCart,
        modifyCart,
        setCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  return useContext(CartContext);
}
