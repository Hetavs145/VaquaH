import { adminAuth } from '../lib/firebaseAdmin.js';

/** Requires a valid Firebase ID token (Authorization: Bearer <token>); sets req.user. */
export const requireUser = async (req, res, next) => {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ message: 'Please sign in to continue.' });
    req.user = await adminAuth.verifyIdToken(token);
    return next();
  } catch {
    return res.status(401).json({ message: 'Your session has expired. Please sign in again.' });
  }
};

/**
 * Simple per-user rate limit (in memory, per server instance) to protect the free AI quotas:
 * at most `max` requests per `windowMs` for each signed-in user.
 */
export const perUserLimit = ({ max = 40, windowMs = 60_000, name = 'requests' } = {}) => {
  const hits = new Map(); // uid -> [timestamps]
  return (req, res, next) => {
    const uid = req.user?.uid || req.ip;
    const now = Date.now();
    const recent = (hits.get(uid) || []).filter((t) => now - t < windowMs);
    if (recent.length >= max) {
      return res.status(429).json({ message: `Too many ${name}. Please wait a moment and try again.` });
    }
    recent.push(now);
    hits.set(uid, recent);
    if (hits.size > 5000) hits.clear(); // keep memory bounded
    return next();
  };
};
