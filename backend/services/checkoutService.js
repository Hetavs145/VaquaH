import Razorpay from 'razorpay';
import { db, AdminFieldValue } from '../lib/firebaseAdmin.js';
import { serviceAreaProblem } from '../lib/serviceAreas.js';

/*
 * Server-authoritative checkout.
 *
 *  - Prices are computed here from Firestore (products / services / offers), never trusted
 *    from the browser.
 *  - One checkout (client-generated checkoutId, stable across Pay clicks and tabs) maps to ONE
 *    Razorpay order. Clicking Pay again reuses it, and Razorpay accepts only one successful
 *    payment per order -> a customer can't be charged twice for the same checkout.
 *  - The app order is created exactly once, with document id = checkoutId, inside a Firestore
 *    transaction. The browser's verify call, its retries and the Razorpay webhook can all race
 *    to finalize; only the first one writes, the rest return the same order.
 */

const CHECKOUTS = 'checkouts';
const MAX_QTY = 5;

export class CheckoutError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

let rzp = null;
export const getRazorpay = () => {
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
    throw new CheckoutError(500, 'Payments are not configured (Razorpay keys missing on the server).');
  }
  if (!rzp) rzp = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
  return rzp;
};

const round2 = (n) => Math.round(n * 100) / 100;
const str = (v, max = 200) => (v == null ? '' : String(v).slice(0, max));

const isValidCheckoutId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(id);

// ---------------------------------------------------------------------------
// Pricing (mirrors the storefront rules in frontend/src/pages/Cart.jsx & Checkout.jsx)
// ---------------------------------------------------------------------------
export const priceCart = async ({ items, shippingMethod, couponCode, paymentMethod }) => {
  if (!Array.isArray(items) || !items.length) throw new CheckoutError(400, 'Your cart is empty.');
  if (items.length > 30) throw new CheckoutError(400, 'Too many items in the cart.');

  const priced = [];
  for (const raw of items) {
    const type = raw?.type === 'appointment' ? 'appointment' : 'product';
    if (type === 'product') {
      const id = str(raw._id || raw.id, 128);
      if (!id) throw new CheckoutError(400, 'Invalid product in cart.');
      const snap = await db.collection('products').doc(id).get();
      if (!snap.exists) throw new CheckoutError(409, `“${str(raw.name, 80) || 'A product'}” is no longer available. Please remove it from your cart.`);
      const p = snap.data();
      const price = Number(p.price);
      if (!Number.isFinite(price) || price < 0) throw new CheckoutError(409, `“${p.name || raw.name}” has no valid price.`);
      // Out of stock only when explicitly marked so (missing fields = in stock, like the storefront)
      const countKnown = p.countInStock !== undefined && p.countInStock !== null && p.countInStock !== '';
      const inStock = p.inStock === true || (p.inStock !== false && !(countKnown && Number(p.countInStock) <= 0));
      if (!inStock) throw new CheckoutError(409, `“${p.name || raw.name}” is out of stock. Please remove it from your cart.`);
      const qty = Math.min(Math.max(1, Math.floor(Number(raw.qty) || 1)), MAX_QTY);
      priced.push({ id, type, name: p.name || str(raw.name, 120), price, qty, image: p.image || p.imageUrl || raw.image || null });
    } else {
      const d = raw.serviceDetails || {};
      const serviceId = str(d.serviceId, 128);
      let visitingCharge = 100;
      if (serviceId) {
        const snap = await db.collection('services').doc(serviceId).get();
        if (snap.exists && Number(snap.data().visitingCharge) > 0) visitingCharge = Number(snap.data().visitingCharge);
      }
      priced.push({
        id: str(raw._id || raw.id, 128) || `appt_${priced.length}`,
        type,
        name: str(raw.name, 160) || `${str(d.service, 80)} - Visiting Charge`,
        price: visitingCharge,
        qty: 1, // a booking is always one visit
        image: raw.image || null,
        serviceDetails: {
          service: str(d.service, 120), serviceId, date: str(d.date, 20), time: str(d.time, 20),
          description: str(d.description, 1000), priority: str(d.priority, 20) || 'normal',
          fullName: str(d.fullName, 120), email: str(d.email, 160),
          contactPhone: str(d.contactPhone, 20), alternatePhone: str(d.alternatePhone, 20),
          address: str(d.address, 500), area: str(d.area, 80), city: str(d.city, 80), state: str(d.state, 80), zipCode: str(d.zipCode, 12),
          estimatedCost: Number(d.estimatedCost) || null,
        },
      });
    }
  }

  const products = priced.filter((i) => i.type === 'product');
  const services = priced.filter((i) => i.type === 'appointment');
  const productSubtotal = round2(products.reduce((t, i) => t + i.price * i.qty, 0));
  const visitingChargesTotal = round2(services.reduce((t, i) => t + i.price, 0));

  // Coupon (products only, minimum order value enforced)
  let discount = null;
  if (couponCode && productSubtotal > 0) {
    const snap = await db.collection('offers').where('code', '==', str(couponCode, 40).toUpperCase()).limit(1).get();
    const offer = snap.empty ? null : snap.docs[0].data();
    if (offer && offer.active) {
      const min = Number(offer.minOrderValue) || 0;
      const percent = Number(offer.discountPercent) || 0;
      if (productSubtotal >= min && percent > 0) {
        discount = { code: offer.code, percent, amount: round2(Math.min(productSubtotal, (productSubtotal * percent) / 100)) };
      }
    }
  }
  const productAfterDiscount = round2(Math.max(0, productSubtotal - (discount?.amount || 0)));

  let shippingCost = 0;
  if (products.length) shippingCost = shippingMethod === 'express' ? 150 : (productAfterDiscount > 999 ? 0 : 50);

  const total = round2(productAfterDiscount + visitingChargesTotal + shippingCost);

  const isCOD = paymentMethod === 'cod';
  if (isCOD && !products.length) throw new CheckoutError(400, 'Cash on Delivery is not available for service-only orders.');
  const codAdvance = isCOD && services.length > 0;
  // What is charged online now
  const payNow = !isCOD ? total : (codAdvance ? Math.round((productAfterDiscount + shippingCost) * 0.25 + visitingChargesTotal) : 0);

  return {
    items: priced, productSubtotal, visitingChargesTotal, discount, shippingMethod: products.length ? (shippingMethod === 'express' ? 'express' : 'standard') : 'none',
    shippingCost, total, paymentMethod: isCOD ? 'COD' : 'Razorpay', codAdvance, payNow,
  };
};

const cleanAddress = (a = {}) => ({
  firstName: str(a.firstName, 80), lastName: str(a.lastName, 80), email: str(a.email, 160), phone: str(a.phone, 20),
  address: str(a.address, 500), area: str(a.area, 80), city: str(a.city, 80), state: str(a.state, 80), zipCode: str(a.zipCode, 12),
});

// Every service visit and every delivery must be inside the service area (see lib/serviceAreas.js)
const assertServiceable = (cart, pricing) => {
  for (const s of pricing.items.filter((i) => i.type === 'appointment')) {
    const problem = serviceAreaProblem(s.serviceDetails);
    if (problem) throw new CheckoutError(400, `Service address for ${s.serviceDetails.service || 'your booking'}: ${problem}`);
  }
  if (pricing.items.some((i) => i.type === 'product')) {
    const problem = serviceAreaProblem(cart.shippingAddress || {});
    if (problem) throw new CheckoutError(400, `Delivery address: ${problem}`);
  }
};

// ---------------------------------------------------------------------------
// Online payment: create (or reuse) the Razorpay order for a checkout
// ---------------------------------------------------------------------------
export const prepareOnlinePayment = async ({ uid, checkoutId, cart }) => {
  if (!isValidCheckoutId(checkoutId)) throw new CheckoutError(400, 'Invalid checkout id.');
  const pricing = await priceCart(cart);
  assertServiceable(cart, pricing);
  if (pricing.payNow <= 0) throw new CheckoutError(400, 'Nothing to pay online for this order.');
  const amountPaise = Math.round(pricing.payNow * 100);

  const ref = db.collection(CHECKOUTS).doc(checkoutId);
  const existing = await ref.get();
  const prev = existing.exists ? existing.data() : null;
  if (prev && prev.uid !== uid) throw new CheckoutError(403, 'This checkout belongs to another account.');
  if (prev?.status === 'completed') {
    return { alreadyCompleted: true, orderId: prev.orderId };
  }

  const razorpay = getRazorpay();
  let razorpayOrderId = null;

  // Reuse the Razorpay order while the amount is unchanged; if it was already paid
  // (e.g. the browser closed before confirming), finalize instead of charging again.
  if (prev?.razorpayOrderId) {
    const rOrder = await razorpay.orders.fetch(prev.razorpayOrderId).catch(() => null);
    if (rOrder?.status === 'paid' || (rOrder && rOrder.amount_paid > 0)) {
      const payments = await razorpay.orders.fetchPayments(prev.razorpayOrderId).catch(() => ({ items: [] }));
      const paid = (payments.items || []).find((p) => p.status === 'captured' || p.status === 'authorized');
      if (paid) {
        const result = await finalizeOnlinePayment({ razorpayOrderId: prev.razorpayOrderId, paymentId: paid.id, source: 'prepare' });
        return { alreadyCompleted: true, orderId: result.orderId };
      }
    }
    if (rOrder && rOrder.status !== 'paid' && rOrder.amount === amountPaise) razorpayOrderId = rOrder.id;
  }

  if (!razorpayOrderId) {
    const order = await razorpay.orders.create({
      amount: amountPaise,
      currency: 'INR',
      receipt: checkoutId.slice(0, 40),
      notes: { checkoutId, uid },
    });
    razorpayOrderId = order.id;
  }

  // Two tabs clicking Pay at the same moment may each create a Razorpay order: settle it in a
  // transaction so both end up paying the SAME one (the other is abandoned unpaid).
  razorpayOrderId = await db.runTransaction(async (tx) => {
    const cur = await tx.get(ref);
    const c = cur.exists ? cur.data() : null;
    if (c && c.uid !== uid) throw new CheckoutError(403, 'This checkout belongs to another account.');
    if (c?.status === 'awaiting_payment' && c.razorpayOrderId && c.amountPaise === amountPaise && c.razorpayOrderId !== razorpayOrderId
        && (!prev || prev.razorpayOrderId !== c.razorpayOrderId)) {
      return c.razorpayOrderId; // someone else just stored one for this exact amount
    }
    tx.set(ref, {
      uid,
      status: 'awaiting_payment',
      razorpayOrderId,
      amountPaise,
      pricing,
      shippingAddress: cleanAddress(cart.shippingAddress),
      updatedAt: AdminFieldValue.serverTimestamp(),
      ...(c ? {} : { createdAt: AdminFieldValue.serverTimestamp() }),
    }, { merge: true });
    return razorpayOrderId;
  });
  // Look checkouts up by Razorpay order id (verify + webhook)
  await db.collection('razorpayOrders').doc(razorpayOrderId).set({ checkoutId, uid }, { merge: true });

  return { razorpayOrderId, amountPaise, amount: pricing.payNow, currency: 'INR', keyId: process.env.RAZORPAY_KEY_ID, pricing };
};

// ---------------------------------------------------------------------------
// Create the app order exactly once (transaction, deterministic ids)
// ---------------------------------------------------------------------------
const writeOrderOnce = async ({ checkoutId, uid, pricing, shippingAddress, payment }) => {
  const checkoutRef = db.collection(CHECKOUTS).doc(checkoutId);
  const orderRef = db.collection('orders').doc(checkoutId);

  return db.runTransaction(async (tx) => {
    const existingOrder = await tx.get(orderRef);
    if (existingOrder.exists) return { orderId: orderRef.id, duplicate: true };

    const now = AdminFieldValue.serverTimestamp();
    const isCOD = pricing.paymentMethod === 'COD';
    const verified = payment ? payment.verified : true;
    const amountPaid = payment ? payment.amount / 100 : 0;

    tx.set(orderRef, {
      userId: uid,
      checkoutId,
      items: pricing.items.map(({ serviceDetails, ...i }) => i),
      shippingAddress,
      shippingMethod: pricing.shippingMethod,
      shippingCost: pricing.shippingCost,
      discount: pricing.discount,
      productSubtotal: pricing.productSubtotal,
      visitingChargesTotal: pricing.visitingChargesTotal,
      totalPrice: pricing.total,
      paymentMethod: pricing.paymentMethod,
      paymentId: payment?.paymentId || null,
      razorpayOrderId: payment?.razorpayOrderId || null,
      paymentVerified: verified,
      isPaid: !isCOD && verified,
      advanceRequired: pricing.codAdvance,
      advanceAmount: pricing.codAdvance ? amountPaid : 0,
      amountPaid,
      balanceDue: round2(Math.max(0, pricing.total - amountPaid)),
      status: !verified ? 'payment_verification_pending' : (isCOD ? (pricing.codAdvance ? 'advance_paid' : 'cod_pending') : 'paid'),
      createdAt: now,
      updatedAt: now,
    });

    pricing.items.filter((i) => i.type === 'appointment').forEach((item, idx) => {
      const d = item.serviceDetails || {};
      tx.set(db.collection('appointments').doc(`${checkoutId}_${idx}`), {
        ...d,
        userId: uid,
        status: 'pending',
        paymentStatus: verified ? 'paid' : 'verification_pending',
        visitingCharge: item.price,
        paymentId: payment?.paymentId || null,
        orderId: orderRef.id,
        createdAt: now,
        updatedAt: now,
      });
    });

    tx.set(checkoutRef, { uid, status: 'completed', orderId: orderRef.id, paymentId: payment?.paymentId || null, completedAt: now, updatedAt: now }, { merge: true });
    return { orderId: orderRef.id, duplicate: false };
  });
};

/**
 * Finalize an online payment. Safe to call many times (browser verify, retries, webhook).
 * Checks with Razorpay that the payment really is for this order and amount, and captures it
 * if the account uses manual capture.
 */
export const finalizeOnlinePayment = async ({ razorpayOrderId, paymentId, source = 'verify' }) => {
  const map = await db.collection('razorpayOrders').doc(razorpayOrderId).get();
  if (!map.exists) throw new CheckoutError(404, 'Unknown payment order.');
  const { checkoutId } = map.data();
  const chk = await db.collection(CHECKOUTS).doc(checkoutId).get();
  if (!chk.exists) throw new CheckoutError(404, 'Checkout not found.');
  const c = chk.data();
  const razorpay = getRazorpay();
  if (c.status === 'completed' && c.orderId) {
    if (c.paymentId && c.paymentId !== paymentId) await refundDuplicate({ razorpay, paymentId, checkoutId, orderId: c.orderId });
    return { orderId: c.orderId, duplicate: true };
  }

  let payment = await razorpay.payments.fetch(paymentId);
  if (payment.order_id !== razorpayOrderId) throw new CheckoutError(400, 'Payment does not belong to this order.');
  if (payment.amount !== c.amountPaise) {
    console.error(`[checkout] amount mismatch for ${checkoutId}: paid ${payment.amount}, expected ${c.amountPaise}`);
  }
  if (payment.status === 'authorized') {
    payment = await razorpay.payments.capture(paymentId, payment.amount, payment.currency || 'INR');
  }
  if (payment.status !== 'captured') {
    throw new CheckoutError(402, `Payment is ${payment.status}.`);
  }

  const result = await writeOrderOnce({
    checkoutId,
    uid: c.uid,
    pricing: c.pricing,
    shippingAddress: c.shippingAddress,
    payment: {
      paymentId,
      razorpayOrderId,
      amount: payment.amount,
      verified: payment.amount === c.amountPaise,
    },
  });
  if (result.duplicate) {
    const done = await db.collection(CHECKOUTS).doc(checkoutId).get();
    const firstPayment = done.exists ? done.data().paymentId : null;
    if (firstPayment && firstPayment !== paymentId) await refundDuplicate({ razorpay, paymentId, checkoutId, orderId: result.orderId });
  }
  console.log(`[checkout] ${checkoutId} finalized via ${source}${result.duplicate ? ' (already done)' : ''}`);
  return result;
};

// A checkout was paid twice (e.g. two tabs paid two Razorpay orders at the same moment):
// refund the extra payment automatically and keep a record for the team.
const refundDuplicate = async ({ razorpay, paymentId, checkoutId, orderId }) => {
  const ref = db.collection('duplicatePayments').doc(paymentId);
  const seen = await ref.get();
  if (seen.exists && seen.data().refunded) return;
  let refund = null;
  let error = null;
  try {
    const p = await razorpay.payments.fetch(paymentId);
    if (p.status === 'captured') refund = await razorpay.payments.refund(paymentId, { notes: { reason: 'duplicate payment', checkoutId } });
  } catch (e) {
    error = e?.error?.description || e.message;
  }
  console.error(`[checkout] duplicate payment ${paymentId} for ${checkoutId}: ${refund ? 'refunded' : `NOT refunded (${error || 'not captured'})`}`);
  await ref.set({ checkoutId, orderId, refunded: !!refund, refundId: refund?.id || null, error, at: AdminFieldValue.serverTimestamp() }, { merge: true });
};

// ---------------------------------------------------------------------------
// Product-only Cash on Delivery: no payment, same exactly-once order creation
// ---------------------------------------------------------------------------
export const placeCodOrder = async ({ uid, checkoutId, cart }) => {
  if (!isValidCheckoutId(checkoutId)) throw new CheckoutError(400, 'Invalid checkout id.');
  const pricing = await priceCart({ ...cart, paymentMethod: 'cod' });
  assertServiceable(cart, pricing);
  if (pricing.payNow > 0) throw new CheckoutError(400, 'This order needs an advance payment online.');

  const ref = db.collection(CHECKOUTS).doc(checkoutId);
  const prev = await ref.get();
  if (prev.exists && prev.data().uid !== uid) throw new CheckoutError(403, 'This checkout belongs to another account.');
  if (prev.exists && prev.data().status === 'completed') return { orderId: prev.data().orderId, duplicate: true };

  await ref.set({ uid, status: 'placing_cod', pricing, updatedAt: AdminFieldValue.serverTimestamp() }, { merge: true });
  return writeOrderOnce({ checkoutId, uid, pricing, shippingAddress: cleanAddress(cart.shippingAddress), payment: null });
};

export const getCheckoutStatus = async ({ uid, checkoutId }) => {
  if (!isValidCheckoutId(checkoutId)) throw new CheckoutError(400, 'Invalid checkout id.');
  const snap = await db.collection(CHECKOUTS).doc(checkoutId).get();
  if (!snap.exists) return { status: 'new' };
  const c = snap.data();
  if (c.uid !== uid) throw new CheckoutError(403, 'Not your checkout.');
  // If Razorpay already took the money but we never confirmed (tab closed), finish it now.
  if (c.status === 'awaiting_payment' && c.razorpayOrderId) {
    try {
      const razorpay = getRazorpay();
      const rOrder = await razorpay.orders.fetch(c.razorpayOrderId);
      if (rOrder.status === 'paid' || rOrder.amount_paid > 0) {
        const payments = await razorpay.orders.fetchPayments(c.razorpayOrderId);
        const paid = (payments.items || []).find((p) => p.status === 'captured' || p.status === 'authorized');
        if (paid) {
          const r = await finalizeOnlinePayment({ razorpayOrderId: c.razorpayOrderId, paymentId: paid.id, source: 'status-check' });
          return { status: 'completed', orderId: r.orderId };
        }
      }
    } catch (e) {
      console.warn('[checkout] status reconcile failed:', e.message);
    }
  }
  return { status: c.status, orderId: c.orderId || null };
};
