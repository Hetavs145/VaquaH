// Renders the jobs written by build.py: SVG -> PNG (transparent where the SVG is) and the guidelines HTML -> PDF.
// Usage: node render.cjs .build/jobs.json   (needs the `playwright` package and its Chromium)
const { chromium } = require('playwright');
const fs = require('fs');

(async () => {
  const jobs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const j of jobs) {
    if (j.pdf) {
      const doc = await browser.newPage();
      await doc.goto('file://' + j.html, { waitUntil: 'load' });
      await doc.evaluate(() => document.fonts.ready);
      await doc.pdf({ path: j.pdf, width: '297mm', height: '210mm', printBackground: true });
      continue;
    }
    await page.setViewportSize({ width: j.w, height: j.h });
    await page.setContent(`<!doctype html><style>html,body{margin:0;background:transparent}
      svg{display:block;width:${j.w}px;height:${j.h}px}</style>${j.svg}`);
    await page.screenshot({ path: j.out, omitBackground: true, clip: { x: 0, y: 0, width: j.w, height: j.h } });
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
