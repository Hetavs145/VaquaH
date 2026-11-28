import React, { createContext, useContext, useReducer, useRef } from 'react';
import { useAuth } from './AuthContext';
import { trackEvent } from '@/lib/analytics';

const initialState = {
  cartItems: localStorage.getItem('cartItems')
    ? JSON.parse(localStorage.getItem('cartItems') || '[]')
    : [],
  shippingAddress: localStorage.getItem('shippingAddress')
    ? JSON.parse(localStorage.getItem('shippingAddress') || 'null')
    : null,
  paymentMethod: localStorage.getItem('paymentMethod') || null,
  // Persisted so a reload on checkout doesn't silently drop the coupon
  discount: (() => {
    try { return JSON.parse(localStorage.getItem('cartDiscount')) || { code: null, amount: 0, percent: 0 }; }
    catch { return { code: null, amount: 0, percent: 0 }; }
  })(),
  wishlist: localStorage.getItem('wishlist')
    ? JSON.parse(localStorage.getItem('wishlist') || '[]')
    : []
};

const cartReducer = (state, action) => {
  switch (action.type) {
    case 'ADD_TO_CART': {
      const existItem = state.cartItems.find(
        (item) => item._id === action.payload._id
      );

      const isAppointment = action.payload.type === 'appointment';
      const payload = isAppointment ? { ...action.payload, qty: 1 } : action.payload;
      if (existItem) {
        return {
          ...state,
          cartItems: state.cartItems.map((item) =>
            item._id === existItem._id
              // products: add to the existing quantity (max 5); bookings: replace with the new details
              ? (isAppointment ? payload : { ...item, ...payload, qty: Math.min((Number(item.qty) || 0) + (Number(payload.qty) || 1), 5) })
              : item
          ),
        };
      }
      return {
        ...state,
        cartItems: [...state.cartItems, payload],
      };
    }
    case 'REMOVE_FROM_CART':
      return {
        ...state,
        cartItems: state.cartItems.filter((item) => item._id !== action.payload),
      };
    case 'UPDATE_QUANTITY':
      return {
        ...state,
        cartItems: state.cartItems.map((item) =>
          item._id === action.payload.id
            ? { ...item, qty: item.type === 'appointment' ? 1 : action.payload.qty }
            : item
        ),
      };
    case 'SAVE_SHIPPING_ADDRESS':
      return {
        ...state,
        shippingAddress: action.payload,
      };
    case 'SAVE_PAYMENT_METHOD':
      return {
        ...state,
        paymentMethod: action.payload,
      };
    case 'CLEAR_CART':
      return {
        ...state,
        cartItems: [],
        discount: { code: null, amount: 0, percent: 0 }
      };
    case 'APPLY_DISCOUNT':
      return {
        ...state,
        discount: action.payload
      };
    case 'REMOVE_DISCOUNT':
      return {
        ...state,
        discount: { code: null, amount: 0, percent: 0 }
      };
    case 'ADD_TO_WISHLIST':
      if (state.wishlist.find(item => item._id === action.payload._id)) return state;
      return {
        ...state,
        wishlist: [action.payload, ...state.wishlist] // Add to beginning (latest first)
      };
    case 'REMOVE_FROM_WISHLIST':
      return {
        ...state,
        wishlist: state.wishlist.filter(item => item._id !== action.payload)
      };
    default:
      return state;
  }
};

const CartContext = createContext();

export const CartProvider = ({ children }) => {
  const [state, dispatch] = useReducer(cartReducer, initialState);

  // Persist cart items to local storage whenever they change
  React.useEffect(() => {
    localStorage.setItem('cartItems', JSON.stringify(state.cartItems));
  }, [state.cartItems]);

  // Persist shipping address whenever it changes
  React.useEffect(() => {
    if (state.shippingAddress) {
      localStorage.setItem('shippingAddress', JSON.stringify(state.shippingAddress));
    }
  }, [state.shippingAddress]);

  // Persist payment method whenever it changes
  React.useEffect(() => {
    if (state.paymentMethod) {
      localStorage.setItem('paymentMethod', state.paymentMethod);
    }
  }, [state.paymentMethod]);

  // Persist the applied coupon
  React.useEffect(() => {
    try { localStorage.setItem('cartDiscount', JSON.stringify(state.discount)); } catch { /* ignore */ }
  }, [state.discount]);

  // The cart lives in this browser: clear it when the user logs out, or when a different
  // account signs in, so nobody inherits someone else's cart (bookings hold their address/phone).
  const { user } = useAuth() || {};
  const prevUid = useRef(undefined);
  React.useEffect(() => {
    const uid = user?.uid || null;
    let owner = null;
    try { owner = localStorage.getItem('cartOwner'); } catch { /* ignore */ }
    if (uid) {
      if (owner && owner !== uid) dispatch({ type: 'CLEAR_CART' });
      try { localStorage.setItem('cartOwner', uid); } catch { /* ignore */ }
    } else if (prevUid.current) {
      // was signed in a moment ago -> logged out
      dispatch({ type: 'CLEAR_CART' });
      try { localStorage.removeItem('cartOwner'); } catch { /* ignore */ }
    }
    prevUid.current = uid;
  }, [user?.uid]);

  // Persist wishlist whenever it changes
  React.useEffect(() => {
    localStorage.setItem('wishlist', JSON.stringify(state.wishlist));
  }, [state.wishlist]);

  const addToCart = (product, qty) => {
    trackEvent(product?.type === 'appointment' ? 'service_added_to_cart' : 'product_added_to_cart');
    dispatch({
      type: 'ADD_TO_CART',
      payload: { ...product, qty },
    });
  };

  const removeFromCart = (id) => {
    dispatch({
      type: 'REMOVE_FROM_CART',
      payload: id,
    });
  };

  const updateQuantity = (id, qty) => {
    dispatch({
      type: 'UPDATE_QUANTITY',
      payload: { id, qty },
    });
  };

  const saveShippingAddress = (data) => {
    dispatch({
      type: 'SAVE_SHIPPING_ADDRESS',
      payload: data,
    });
  };

  const savePaymentMethod = (method) => {
    dispatch({
      type: 'SAVE_PAYMENT_METHOD',
      payload: method,
    });
  };

  const clearCart = () => {
    dispatch({ type: 'CLEAR_CART' });
    localStorage.removeItem('cartItems');
    localStorage.removeItem('cartDiscount');
  };

  const applyDiscount = (discountData) => {
    dispatch({
      type: 'APPLY_DISCOUNT',
      payload: discountData
    });
  };

  const removeDiscount = () => {
    dispatch({ type: 'REMOVE_DISCOUNT' });
  };

  const addToWishlist = (product) => {
    dispatch({ type: 'ADD_TO_WISHLIST', payload: product });
  };

  const removeFromWishlist = (productId) => {
    dispatch({ type: 'REMOVE_FROM_WISHLIST', payload: productId });
  };

  const isInWishlist = (productId) => {
    return state.wishlist.some(item => item._id === productId);
  };

  return (
    <CartContext.Provider
      value={{
        state,
        addToCart,
        removeFromCart,
        updateQuantity,
        saveShippingAddress,
        savePaymentMethod,
        clearCart,
        applyDiscount,
        removeDiscount,
        addToWishlist,
        removeFromWishlist,
        isInWishlist
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (context === undefined) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
};
