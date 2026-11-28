import api from './api';
import { auth } from '@/lib/firebase';

// One checkout id per cart, stable across Pay clicks, reloads and tabs. The server maps it to a
// single Razorpay order and a single app order, so the same cart can't be paid or placed twice.
const KEY = 'vaquah_checkout_id';

const newId = () => {
  const rnd = (window.crypto?.randomUUID?.() || `${Date.now()}${Math.random()}`).replace(/[^A-Za-z0-9]/g, '');
  return `chk_${rnd.slice(0, 28)}`;
};

export const getCheckoutId = (create = true) => {
  try {
    let id = localStorage.getItem(KEY);
    if (!id && create) { id = newId(); localStorage.setItem(KEY, id); }
    return id;
  } catch {
    return create ? newId() : null;
  }
};

export const clearCheckoutId = () => { try { localStorage.removeItem(KEY); } catch { /* ignore */ } };

const authHeaders = async () => {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw Object.assign(new Error('Please sign in to continue.'), { code: 'auth' });
  return { Authorization: `Bearer ${token}` };
};

export const buildCartPayload = ({ cartItems, shippingMethod, discount, paymentMethod, shippingAddress }) => ({
  items: cartItems.map((ci) => ({
    _id: ci._id || ci.id, type: ci.type || 'product', qty: ci.qty, name: ci.name, image: ci.image || null,
    ...(ci.type === 'appointment' ? { serviceDetails: ci.serviceDetails || {} } : {}),
  })),
  shippingMethod,
  couponCode: discount?.code || null,
  paymentMethod,
  shippingAddress,
});

export const checkoutApi = {
  async prepare(checkoutId, cart) {
    const { data } = await api.post('/payments/checkout/prepare', { checkoutId, cart }, { headers: await authHeaders(), timeout: 30000 });
    return data;
  },
  async verify(payload) {
    const { data } = await api.post('/payments/checkout/verify', payload, { timeout: 30000 });
    return data;
  },
  async cod(checkoutId, cart) {
    const { data } = await api.post('/payments/checkout/cod', { checkoutId, cart }, { headers: await authHeaders(), timeout: 30000 });
    return data;
  },
  async status(checkoutId) {
    const { data } = await api.get(`/payments/checkout/${checkoutId}/status`, { headers: await authHeaders(), timeout: 20000 });
    return data;
  },
};

export const errorMessage = (e, fallback = 'Something went wrong. Please try again.') =>
  e?.response?.data?.message || (e?.code === 'auth' ? e.message : null) || (e?.code === 'ECONNABORTED' ? 'The server took too long to respond. Please try again.' : null) || fallback;
