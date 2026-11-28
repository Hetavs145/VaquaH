// Crawls the live website with a real browser (Playwright) and saves the readable text of each page.
// The site is a React SPA, so a browser is needed for the content to render.
// Writes data/website.json; on failure keeps the previous snapshot.
// Env: SITE_URL (default https://www.vaquah.in)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'website.json');
const SITE = (process.env.SITE_URL || 'https://www.vaquah.in').replace(/\/$/, '');
const SEED = ['/', '/services', '/products', '/contracts', '/about', '/contact', '/faqs', '/warranty', '/shipping', '/returns', '/privacy-policy', '/terms', '/guide', '/track-order'];
// Pages that need sign-in, are admin-only or have no public content
const SKIP = /^\/(admin|login|register|cart|checkout|dashboard|wishlist|appointments|orders|search)(\/|$)/;
const MAX_PAGES = 60;

const run = async () => {
  // CI installs playwright with `npm i --no-save`; fall back to a globally installed copy
  const { chromium } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const queue = [...SEED];
  const seen = new Set();
  const pages = [];
  while (queue.length && pages.length < MAX_PAGES) {
    const p = queue.shift();
    if (seen.has(p) || SKIP.test(p)) continue;
    seen.add(p);
    try {
      // 'networkidle' never fires on pages with a live Firestore connection: wait for load + settle
      await page.goto(SITE + p, { waitUntil: 'load', timeout: 45000 });
      await page.waitForTimeout(3500);
      // open collapsed accordions / tabs (FAQ answers aren't in the DOM until opened)
      for (let round = 0; round < 3; round++) {
        const triggers = await page.locator('[data-state="closed"][aria-expanded="false"], [role="tab"][aria-selected="false"]').all();
        if (!triggers.length) break;
        for (const t of triggers.slice(0, 80)) { await t.click({ timeout: 1500 }).catch(() => {}); }
        await page.waitForTimeout(400);
      }
      // scroll so lazy sections render
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += window.innerHeight / 2) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); }
        window.scrollTo(0, 0);
      });
      const data = await page.evaluate(() => {
        const root = document.querySelector('main') || document.body;
        const clone = root.cloneNode(true);
        clone.querySelectorAll('nav, header, footer, script, style, noscript, svg, button, [data-assistant-overlay], [role="dialog"], form').forEach((n) => n.remove());
        // group text by headings
        const sections = [];
        let cur = { heading: document.querySelector('h1')?.innerText?.trim() || document.title, text: '' };
        const blocks = [];
        const taken = new Set();
        const all = clone.querySelectorAll('h1,h2,h3,h4,p,li,td,th,dd,dt,blockquote,div,span');
        for (const el of all) {
          if (/^H[1-4]$/.test(el.tagName)) { blocks.push({ h: el.textContent.trim() }); continue; }
          const isText = /^(P|LI|TD|TH|DD|DT|BLOCKQUOTE)$/.test(el.tagName);
          // plain DIV/SPAN only when it holds text directly (React often renders copy in divs)
          const leafish = !isText && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 2)
            && !el.querySelector('p,li,div,h1,h2,h3,h4');
          if (!isText && !leafish) continue;
          if ([...taken].some((t) => t.contains(el))) continue; // already captured by an ancestor
          const text = el.textContent.replace(/\s+/g, ' ').trim();
          if (text.length > 2) { blocks.push({ t: text }); taken.add(el); }
        }
        for (const b of blocks) {
          if (b.h) { if (cur.text.trim().length > 40) sections.push(cur); cur = { heading: b.h, text: '' }; }
          else if (b.t && b.t.length > 2) cur.text += `${b.t}\n`;
        }
        if (cur.text.trim().length > 40) sections.push(cur);
        const links = [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'));
        return { title: document.querySelector('h1')?.innerText?.trim() || document.title, sections, links };
      });
      const sections = data.sections.map((s) => ({ heading: s.heading, text: s.text.replace(/\n{2,}/g, '\n').trim() }))
        .filter((s) => s.text.length > 40);
      if (sections.length) pages.push({ url: p, title: data.title, sections });
      for (const href of data.links) {
        if (!href || !href.startsWith('/') || href.startsWith('//')) continue;
        const clean = href.split(/[?#]/)[0].replace(/\/$/, '') || '/';
        if (!seen.has(clean) && !SKIP.test(clean)) queue.push(clean);
      }
      console.log(`crawled ${p}: ${sections.length} sections`);
    } catch (e) {
      console.warn(`skip ${p}: ${e.message.split('\n')[0]}`);
    }
  }
  await browser.close();
  if (!pages.length) throw new Error('no pages crawled');
  fs.writeFileSync(OUT, JSON.stringify({ url: SITE, fetchedAt: new Date().toISOString(), pages }, null, 2));
  console.log(`website: ${pages.length} pages saved`);
};

run().catch((e) => { console.error(`site crawl failed (keeping previous snapshot): ${e.message}`); process.exitCode = 0; });
