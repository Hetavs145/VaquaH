import cron from 'node-cron';
import { db } from '../lib/firebaseAdmin.js';

// Orders and appointments are business records (invoices, payments, GST). The Privacy Policy
// says we keep them as long as tax law requires, generally up to 8 years, so only records older
// than that are removed. Nothing newer is ever deleted automatically.
const RETENTION_YEARS = 8;
const BATCH = 400;

const cutoff = () => {
  const d = new Date();
  d.setFullYear(d.getFullYear() - RETENTION_YEARS);
  return d;
};

// createdAt is a Firestore Timestamp on both collections (server timestamps), so it compares
// correctly with a JS Date. (Appointments' `date` is a "YYYY-MM-DD" string and must not be used.)
const purge = async (collection, before) => {
  let total = 0;
  for (let round = 0; round < 25; round++) {
    const snap = await db.collection(collection).where('createdAt', '<', before).limit(BATCH).get();
    if (snap.empty) break;
    const batch = db.batch();
    snap.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
    total += snap.size;
    if (snap.size < BATCH) break;
  }
  return total;
};

export const cleanupOldData = async () => {
  const before = cutoff();
  console.log(`[cleanup] removing orders and appointments created before ${before.toISOString()} (${RETENTION_YEARS}-year retention)`);
  try {
    const orders = await purge('orders', before);
    const appointments = await purge('appointments', before);
    console.log(`[cleanup] done: ${orders} orders, ${appointments} appointments removed`);
  } catch (error) {
    console.error('[cleanup] failed:', error.message);
  }
};

export const initCleanupService = () => {
  // Daily at 00:00 (server time). On Vercel this only runs while an instance is warm; it is a
  // housekeeping job, so missing a day is harmless.
  cron.schedule('0 0 * * *', () => { cleanupOldData(); });
  console.log(`[cleanup] scheduled daily (${RETENTION_YEARS}-year retention for orders and appointments)`);
};
