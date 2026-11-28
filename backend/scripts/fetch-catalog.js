// Fetches the live catalogue (products, services, public offers) from Firestore's public REST API.
// Writes data/catalog.json; on failure keeps the previous snapshot (build-index --strict reports staleness).
// Env: FIREBASE_PROJECT_ID (default vaquah-react), FIREBASE_WEB_API_KEY (the public web key).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'catalog.json');
const PROJECT = process.env.FIREBASE_PROJECT_ID || 'vaquah-react';
const KEY = process.env.FIREBASE_WEB_API_KEY || process.env.VITE_FIREBASE_API_KEY || '';

const val = (v) => {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(val);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, val(x)]));
  return null;
};

const list = async (collection) => {
  const docs = [];
  let pageToken = '';
  do {
    const url = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/${collection}?pageSize=300${KEY ? `&key=${KEY}` : ''}${pageToken ? `&pageToken=${pageToken}` : ''}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${collection}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    const data = await res.json();
    for (const d of data.documents || []) {
      docs.push({ id: d.name.split('/').pop(), ...Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, val(v)])) });
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken);
  return docs;
};

// Offers: hidden codes aren't readable by the public, so ask only for public, active ones.
const publicOffers = async () => {
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents:runQuery${KEY ? `?key=${KEY}` : ''}`;
  const eq = (field, value) => ({ fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: { booleanValue: value } } });
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'offers' }], where: { compositeFilter: { op: 'AND', filters: [eq('active', true), eq('isHidden', false)] } } } }),
  });
  if (!res.ok) throw new Error(`offers: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  return (await res.json()).filter((r) => r.document).map(({ document: d }) => ({ id: d.name.split('/').pop(), ...Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, val(v)])) }));
};

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined && o[k] !== null && o[k] !== '').map((k) => [k, o[k]]));

try {
  const [products, services, offers] = await Promise.all([list('products'), list('services'), publicOffers()]);
  const out = {
    fetchedAt: new Date().toISOString(),
    products: products.map((p) => pick(p, ['id', 'name', 'brand', 'category', 'price', 'inStock', 'countInStock', 'description', 'features', 'specifications', 'rating', 'numReviews'])),
    // same seeded/dummy services the website hides (frontend/src/services/marketingService.js)
    services: services.filter((s) => !['service_ac_install', 'service_ac_maintenance', 'service_ac_repair'].includes(s.id)).map((s) => pick(s, ['id', 'name', 'category', 'price', 'visitingCharge', 'description', 'features', 'rating', 'numReviews'])),
    // Only public, active offers — hidden codes must never reach the chat bot.
    offers: offers.filter((o) => o.active === true && o.isHidden === false)
      .map((o) => pick(o, ['code', 'title', 'discountPercent', 'minOrderValue'])),
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  console.log(`catalog: ${out.products.length} products, ${out.services.length} services, ${out.offers.length} public offers`);
} catch (e) {
  console.error(`catalog fetch failed (keeping previous snapshot): ${e.message}`);
  process.exitCode = 0;
}
