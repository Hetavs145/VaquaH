// Builds the chat agent's knowledge index (data/index.json) from:
//   data/website.json  — nightly crawl of the live site (refresh-site.js)
//   data/catalog.json  — live products / services / public offers (fetch-catalog.js)
//   content/faq.md     — hand-written Q&A ("## Question" + answer)
// Every chunk is embedded locally (all-MiniLM-L6-v2, free) and stored as int8 vectors.
//
//   node scripts/build-index.js            build
//   node scripts/build-index.js --strict   also fail if a source is stale/missing or the index shrank a lot
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { chunkText } from '../kb/chunk.js';
import { embedForIndex as embed, EMBED_MODEL } from './embed-build.js';
import { encodeVector } from '../kb/vectorcodec.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const STRICT = process.argv.includes('--strict');
const MAX_AGE_DAYS = Number(process.env.KB_MAX_AGE_DAYS || 3);

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch { return null; } };
const ageDays = (iso) => (iso ? (Date.now() - new Date(iso).getTime()) / 86400e3 : Infinity);
const rupees = (n) => (n === undefined || n === null || n === '' ? null : `₹${Number(n).toLocaleString('en-IN')}`);
const listText = (v) => (Array.isArray(v) ? v.filter(Boolean).join('; ') : (v && typeof v === 'object' ? Object.entries(v).map(([k, x]) => `${k}: ${x}`).join('; ') : (v || '')));

const docs = [];
const add = (d) => { for (const [i, text] of chunkText(d.text).entries()) docs.push({ ...d, id: `${d.id}#${i}`, text }); };
const report = {};

// ---- website ----
const site = readJson('website.json');
if (site?.pages?.length) {
  for (const p of site.pages) {
    for (const [i, s] of p.sections.entries()) {
      add({ id: `page:${p.url}:${i}`, source: 'website', kind: p.url === '/contact' ? 'contact' : 'page', url: p.url,
        title: s.heading && s.heading !== p.title ? `${p.title} — ${s.heading}` : p.title, label: p.title, text: s.text });
    }
  }
  report.website = { fetchedAt: site.fetchedAt, pages: site.pages.length, stale: ageDays(site.fetchedAt) > MAX_AGE_DAYS };
} else report.website = { missing: true, stale: true };

// ---- catalogue ----
const cat = readJson('catalog.json');
if (cat) {
  for (const p of cat.products || []) {
    const stock = p.inStock === false || (p.countInStock !== undefined && Number(p.countInStock) <= 0) ? 'Out of stock' : 'In stock';
    add({ id: `product:${p.id}`, source: 'catalog', kind: 'product', url: `/products/${p.id}`, title: `Product: ${String(p.name).trim()}`, label: String(p.name).trim(),
      text: [`${String(p.name).trim()} (${[p.brand, p.category].filter(Boolean).join(', ')}).`, `Price: ${rupees(p.price)}.`, `${stock}.`,
        p.rating ? `Rated ${p.rating}/5 from ${p.numReviews || 0} reviews.` : '', p.description || '',
        listText(p.features) ? `Features: ${listText(p.features)}.` : '', listText(p.specifications) ? `Specifications: ${listText(p.specifications)}.` : ''].filter(Boolean).join(' ') });
  }
  for (const s of cat.services || []) {
    add({ id: `service:${s.id}`, source: 'catalog', kind: 'service', url: `/services/${s.id}`, title: `Service: ${s.name}`, label: s.name,
      text: [`${s.name}${s.category ? ` (${s.category})` : ''}.`, s.price ? `Estimated service cost: ${rupees(s.price)}.` : '',
        `Visiting charge (paid online when booking): ${rupees(s.visitingCharge || 100)}.`, s.description || '',
        listText(s.features) ? `Includes: ${listText(s.features)}.` : '', 'Book it on the Services page with "Book Now" (sign-in required).'].filter(Boolean).join(' ') });
  }
  if ((cat.offers || []).length) {
    add({ id: 'offers:public', source: 'catalog', kind: 'offer', url: '/cart', title: 'Current offers and coupon codes', label: 'Offers',
      text: `Current public offers (apply in the cart; coupons apply to products only, not visiting charges): ${cat.offers.map((o) => `${o.code} — ${o.discountPercent}% off${Number(o.minOrderValue) > 1 ? ` on product orders of ${rupees(o.minOrderValue)} or more` : ''}${o.title ? ` (${o.title})` : ''}`).join('; ')}.` });
  }
  report.catalog = { fetchedAt: cat.fetchedAt, products: (cat.products || []).length, services: (cat.services || []).length, offers: (cat.offers || []).length, stale: ageDays(cat.fetchedAt) > MAX_AGE_DAYS };
} else report.catalog = { missing: true, stale: true };

// ---- FAQ (hand-written) ----
let faqCount = 0;
try {
  const md = fs.readFileSync(path.join(ROOT, 'content', 'faq.md'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  for (const block of md.split(/^##\s+/m).slice(1)) {
    const [q, ...rest] = block.split('\n');
    const a = rest.join('\n').trim();
    if (q.trim() && a) { add({ id: `faq:${faqCount}`, source: 'faq', kind: 'faq', url: '/faqs', title: `FAQ: ${q.trim()}`, label: 'FAQ', text: `${q.trim()} ${a}` }); faqCount++; }
  }
} catch { /* no faq file */ }
report.faq = { entries: faqCount };

// ---- contact details (for Call / Email action chips) ----
const allText = docs.map((d) => d.text).join(' ');
const email = (allText.match(/[A-Za-z0-9._%+-]+@vaquah\.[a-z.]+/i) || [])[0] || null;
const phone = (allText.match(/\+91[\s-]?\d{5}[\s-]?\d{5}|\+91[\s-]?\d{10}/) || [])[0] || null;

// ---- embed ----
console.log(`embedding ${docs.length} chunks with ${EMBED_MODEL}...`);
const chunks = [];
for (const [i, d] of docs.entries()) {
  const { v, s } = encodeVector(await embed(`${d.title}\n${d.text}`));
  chunks.push({ id: d.id, source: d.source, kind: d.kind, url: d.url, title: d.title, label: d.label, text: d.text, v, s });
  if ((i + 1) % 25 === 0) console.log(`  ${i + 1}/${docs.length}`);
}

const prev = readJson('index.json');
const out = { model: EMBED_MODEL, dim: 384, encoding: 'int8-base64', builtAt: new Date().toISOString(), meta: { sources: report, contact: { email, phone } }, chunks };
fs.writeFileSync(path.join(DATA, 'index.json'), JSON.stringify(out));
console.log('sources:', JSON.stringify(report));
console.log(`index: ${chunks.length} chunks written (contact: ${email || '-'}, ${phone || '-'})`);

if (STRICT) {
  const problems = [];
  for (const [name, r] of Object.entries(report)) if (r.missing || r.stale) problems.push(`${name} is ${r.missing ? 'missing' : 'stale'}`);
  if (prev?.chunks?.length && chunks.length < prev.chunks.length * 0.7) problems.push(`index shrank from ${prev.chunks.length} to ${chunks.length} chunks`);
  if (problems.length) { console.error(`STRICT: ${problems.join('; ')}`); process.exit(1); }
}
