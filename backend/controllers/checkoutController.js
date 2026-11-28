import crypto from 'crypto';
import {
  CheckoutError, prepareOnlinePayment, finalizeOnlinePayment, placeCodOrder, getCheckoutStatus,
} from '../services/checkoutService.js';

const send = (res, fn) => fn.then((data) => res.json(data)).catch((e) => {
  if (e instanceof CheckoutError) return res.status(e.status).json({ message: e.message, ...e.extra });
  console.error('[checkout] error:', e?.error?.description || e.message);
  return res.status(500).json({ message: 'Something went wrong with checkout. Please try again.' });
});

// POST /api/payments/checkout/prepare  (auth) -> Razorpay order to pay (reused per checkout)
export const prepare = (req, res) => send(res, prepareOnlinePayment({
  uid: req.user.uid, checkoutId: req.body?.checkoutId, cart: req.body?.cart || {},
}));

// POST /api/payments/checkout/verify -> verifies Razorpay's signature, then creates the order once
export const verify = (req, res) => {
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {};
  if (!orderId || !paymentId || !signature) return res.status(400).json({ message: 'Missing payment details.' });
  if (!process.env.RAZORPAY_KEY_SECRET) return res.status(500).json({ message: 'Payments are not configured.' });
  const expected = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');
  const ok = expected.length === signature.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
  if (!ok) return res.status(400).json({ message: 'Payment signature is invalid.' });
  return send(res, finalizeOnlinePayment({ razorpayOrderId: orderId, paymentId, source: 'verify' }));
};

// POST /api/payments/checkout/cod  (auth) -> product-only Cash on Delivery order
export const cod = (req, res) => send(res, placeCodOrder({
  uid: req.user.uid, checkoutId: req.body?.checkoutId, cart: req.body?.cart || {},
}));

// GET /api/payments/checkout/:checkoutId/status  (auth)
export const status = (req, res) => send(res, getCheckoutStatus({ uid: req.user.uid, checkoutId: req.params.checkoutId }));

// POST /api/payments/razorpay/webhook -> Razorpay server-to-server (needs RAZORPAY_WEBHOOK_SECRET)
// Completes the order even if the customer's browser closed right after paying.
export const webhook = async (req, res) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return res.status(503).json({ message: 'Webhook not configured' });
  const sig = req.headers['x-razorpay-signature'];
  const body = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
  const expected = crypto.createHmac('sha256', secret).update(body).digest('hex');
  if (!sig || sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return res.status(400).json({ message: 'Invalid signature' });
  }
  const event = req.body?.event;
  const payment = req.body?.payload?.payment?.entity;
  try {
    if ((event === 'payment.captured' || event === 'order.paid' || event === 'payment.authorized') && payment?.order_id) {
      await finalizeOnlinePayment({ razorpayOrderId: payment.order_id, paymentId: payment.id, source: `webhook:${event}` });
    }
  } catch (e) {
    // 404 = an order not created through this checkout (e.g. legacy); acknowledge so Razorpay doesn't retry forever
    if (!(e instanceof CheckoutError && e.status === 404)) {
      console.error('[checkout] webhook error:', e.message);
      return res.status(500).json({ message: 'retry' });
    }
  }
  return res.json({ ok: true });
};
