import express from 'express';
import { prepare, verify, cod, status, webhook } from '../controllers/checkoutController.js';
import { requireUser } from '../middleware/userAuth.js';

const router = express.Router();

// Server-authoritative, idempotent checkout (current frontend)
router.post('/checkout/prepare', requireUser, prepare);
router.post('/checkout/verify', verify);
router.post('/checkout/cod', requireUser, cod);
router.get('/checkout/:checkoutId/status', requireUser, status);
router.post('/razorpay/webhook', webhook);

export default router;


