process.chdir(require('node:path').resolve(__dirname,'../..'));
const {chromium}=require('playwright');
const fs=require('fs');
const path=require('path');
const {version}=JSON.parse(fs.readFileSync('manifest.json','utf8'));
const artifacts=path.resolve(process.argv[2] || path.join('docs','store',version));
fs.mkdirSync(artifacts,{recursive:true});
(async()=>{
const browser=await chromium.launch({channel:'chromium',headless:true});
const page=await browser.newPage({viewport:{width:648,height:736},deviceScaleFactor:1});
await page.route('https://demo.test/**',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><html lang="en"><head><title>Studio North — Design for the next chapter</title><meta name="description" content="Independent design studio building memorable digital experiences."><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="canonical" href="https://demo.test/"></head><body><main><h1>Design for the next chapter.</h1><p>A considered approach to building brands and digital products.</p><h3>Selected work</h3><img src="/broken.png"><script id="__NEXT_DATA__" type="application/json">{}</script><script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Studio North"}</script></main></body></html>'}));
await page.goto('https://demo.test/');
await page.locator('main').evaluate(main => {
 main.insertAdjacentHTML('beforeend', '<section style="background:#fff"><p id="project-summary" style="color:#777;font-size:16px">Explore recent brand and web projects.</p><p id="project-note" style="color:#aaa">Selected work is updated each season.</p><p id="feature-banner" style="background:linear-gradient(90deg,#d8edeb,#fff)">Featured work</p><label for="email">Email</label><input id="email" type="email"></section>');
});
await page.addScriptTag({content:fs.readFileSync('audit.js','utf8')});
await page.addScriptTag({content:fs.readFileSync('diagnostics.js','utf8')});
const report=await page.evaluate(()=>auditPage());
if(report.contrast.below!==2 || report.contrast.manual!==1)throw Error('Unexpected contrast evidence in the listing example.');
const contrastEvidence=report.checks.find(check=>check.title==='Text contrast').evidence;
const sampleRatios=[...contrastEvidence.matchAll(/(\d+\.\d+):1 · needs 4\.5:1/g)].map(match=>`${match[1]}:1`);
if(sampleRatios.length!==2)throw Error('Expected two measured contrast ratios in the listing example.');
await page.evaluate(()=>collectDiagnostics());
await page.evaluate(()=>window.dispatchEvent(new ErrorEvent('error',{message:'Cannot read properties of undefined (reading "map")',filename:'https://demo.test/assets/catalog.js',lineno:84,colno:17})));
const d=await page.evaluate(()=>collectDiagnostics(true));
if(d.errors.length!==1) throw Error('Runtime monitoring failed in Chrome');
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.addInitScript(({report,d})=>{window.chrome={tabs:{query:async()=>[{id:1,url:report.url}]},scripting:{executeScript:async options=>[{result:options.world==='MAIN'?d:structuredClone(report)}]}};},{report,d});
await page.route('https://demo.test/robots.txt',route=>route.fulfill({contentType:'text/plain',headers:{'access-control-allow-origin':'*'},body:'User-agent: *\nSitemap: https://demo.test/custom-map.xml'}));
await page.route('https://demo.test/llms.txt',route=>route.fulfill({contentType:'text/plain',headers:{'access-control-allow-origin':'*'},body:'# Demo documentation'}));
await page.route('https://demo.test/custom-map.xml',route=>route.fulfill({contentType:'application/xml',headers:{'access-control-allow-origin':'*'},body:'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://demo.test/</loc></url></urlset>'}));
await page.goto('file://'+path.resolve('popup.html'));
await page.locator('#results').waitFor({state:'visible'});

const shots=[
 ['overview','PAGE AUDIT','See what needs\nattention.','Review SEO, AI search signals, accessibility, speed, and JavaScript in one side panel.'],
 ['wcag','ACCESSIBILITY','Find low\ntext contrast.','See measured ratios, flagged text, and common accessibility issues in the WCAG tab.'],
 ['seo','SEO / AI','Check page\nstructure.','Inspect H1s, H2s, structured data, and public site files with evidence for each finding.'],
 ['previews','SEARCH & SOCIAL','Preview before\nyou share.','Compare approximate search results and social cards using the page’s metadata.'],
 ['fixes','FIX PROMPTS','Give your coding\ntool the evidence.','Copy an editable prompt with the findings and context needed to start a fix.']
];
const escape=value=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const logo=fs.readFileSync('icons/frog-128.png').toString('base64');
for(const [index,[key,label,title,subtitle]] of shots.entries()) {
 const wcag=key==='wcag';
 await page.setViewportSize(wcag ? {width:420,height:548} : {width:648,height:736});
 await page.locator('#tab-'+key).click();
 if(key==='seo') {
  await page.locator('#semantics-summary').locator('..').locator('summary').first().click();
  await page.locator('#semantics-summary summary').filter({hasText:'Section headings (H2)'}).click();
 }
 if(wcag) {
  if(await page.locator('#tab-wcag').getAttribute('aria-selected')!=='true')throw Error('WCAG is not selected as a top-level tab.');
  await page.locator('#show-contrast').click();
 }
 if(key==='fixes') await page.locator('#panel-fixes details').first().evaluate(node=>node.open=true);
 await page.evaluate(()=>scrollTo(0,0));
 const capture=await page.screenshot();
 const canvas=await browser.newPage({viewport:{width:1280,height:800},deviceScaleFactor:1});
 await canvas.setContent(`<!doctype html><html><head><style>
 *{box-sizing:border-box}
 body{margin:0;background:radial-gradient(ellipse at 95% 75%,#24564b 0%,transparent 65%),#102f29;color:#f5fcf8;font-family:system-ui,sans-serif}
 .copy{position:absolute;left:60px;top:52px;width:485px}
 .brand{display:flex;align-items:center;gap:12px;font-size:23px;font-weight:700}
 .brand img{width:48px;height:48px;border-radius:12px}
 .version{margin-left:auto;color:#b2d5c5;font-size:15px;font-variant-numeric:tabular-nums}
 .label{color:#9fe4c2;font-size:17px;letter-spacing:.14em;font-weight:700;margin-top:114px}
 h1{font-size:57px;line-height:1.02;letter-spacing:-2.1px;margin:15px 0 22px;white-space:pre-line;font-weight:730}
 p{font-size:25px;line-height:1.4;color:#d3e9de;max-width:450px}
 .sample{border-left:2px solid #9fe4c2;padding-left:13px;font-size:17px}
 .footer{position:absolute;left:60px;bottom:49px;width:485px;border-top:1px solid #548777;padding-top:17px;display:flex;justify-content:space-between;font-size:16px;color:#cce3d8}
 .ui{position:absolute;right:32px;top:32px;width:648px;height:736px;border-radius:14px;box-shadow:0 12px 40px #001a16aa}
 .ui.narrow{right:80px;width:564px;object-fit:contain}
 </style></head><body><div class="copy"><div class="brand"><img src="data:image/png;base64,${logo}" alt="">SEO/GEO Frog <span class="version">${escape(version)}</span></div><div class="label">${escape(label)}</div><h1>${escape(title)}</h1><p>${escape(subtitle)}</p>${wcag ? `<p class="sample">Demo results · ${escape(sampleRatios.join(' and '))}<br>Both below the 4.5:1 minimum for regular text.</p>` : ''}</div><div class="footer"><span>Actual extension · Demo page</span><span>0${index+1} / 05</span></div><img class="ui${wcag ? ' narrow' : ''}" src="data:image/png;base64,${capture.toString('base64')}" alt=""></body></html>`);
 const order=String(index+1).padStart(2,'0');
 await canvas.screenshot({path:path.join(artifacts,`screenshot-${order}-${key}.png`),omitBackground:false});
 await canvas.close();
}
if(errors.length)throw Error(errors.join('\n'));
await browser.close();
console.log('Five 1280 × 800 screenshots saved in '+artifacts);
})();
