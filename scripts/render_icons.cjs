// Render the original vector mark without adding a runtime dependency.
const { chromium } = require('playwright');
const fs = require('node:fs/promises');
const path = require('node:path');
(async () => {
  const root = path.resolve(__dirname, '..');
  const svg = await fs.readFile(path.join(root, 'icons/seo-frog.svg'), 'utf8');
  const browser = await chromium.launch({headless:true});
  try {
    const page = await browser.newPage({deviceScaleFactor:1});
    for (const size of [16,32,48,128,512]) {
      await page.setViewportSize({width:size,height:size});
      await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:100vw;height:100vh}</style>${svg}`);
      await page.screenshot({path:path.join(root, `icons/seo-frog-${size}.png`),omitBackground:true});
    }
  } finally { await browser.close(); }
})();
