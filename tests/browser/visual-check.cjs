const os=require('node:os');
const artifacts=require('node:fs').mkdtempSync(require('node:path').join(os.tmpdir(),'frog-test-'));
process.chdir(require('node:path').resolve(__dirname,'../..'));
const {chromium}=require('playwright');
const fs=require('fs');
const path=require('path');
(async()=>{
const browser=await chromium.launch({channel:'chromium',headless:true});
const page=await browser.newPage({viewport:{width:390,height:800},deviceScaleFactor:2});
await page.route('https://demo.test/**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="en"><head><title>Studio North — Design for the next chapter</title><meta name="description" content="Independent design studio building memorable digital experiences."><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="canonical" href="https://demo.test/"></head><body><main><h1>Design for the next chapter.</h1><p>A considered approach to building brands and digital products.</p><h2><span hidden>Invisible label</span></h2><div style="display:none"><h2>Hidden alternative</h2></div><h3>Selected work</h3><img src="/broken.png"><script id="__NEXT_DATA__" type="application/json">{}</script><script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Studio North"}</script></main><footer><h2>Contact</h2></footer></body></html>'}));
await page.goto('https://demo.test/');
await page.locator('main').evaluate(main => {
 main.insertAdjacentHTML('beforeend', '<input id="search" placeholder="Search"><button><svg role="img"><title>Open menu</title></svg></button><button id="unnamed"><span aria-hidden="true">×</span></button>');
 main.insertAdjacentHTML('beforeend', `
   <div style="background:#fff">
     <p id="contrast-low" style="font-size:16px;color:#777">Low contrast body text</p>
     <p id="contrast-large" style="font-size:24px;color:#777">Large text passes</p>
     <p id="contrast-bold" style="font-size:14pt;font-weight:700;color:#777">Bold large text passes</p>
     <p id="contrast-alpha" style="font-size:16px;color:rgba(0,0,0,.5)">Translucent text</p>
     <div style="background:black"><p id="contrast-layered" style="color:white;background:rgb(255 255 255 / 50%)">Translucent background</p></div>
     <p id="contrast-gradient" style="background:linear-gradient(white,black)">Gradient text background</p>
     <button id="contrast-disabled" disabled style="background:white;color:#aaa">Disabled control</button>
     <p id="contrast-hidden" hidden style="color:#aaa">Hidden text</p>
   </div>
 `);
});
await page.addScriptTag({content:fs.readFileSync('audit.js','utf8')});
await page.addScriptTag({content:fs.readFileSync('diagnostics.js','utf8')});
const report=await page.evaluate(()=>auditPage());
if(report.checks.find(check=>check.title==='Page title').status!=='pass')throw Error('The document title check counted an SVG title');
const contrast=report.checks.find(check=>check.title==='Text contrast');
if(contrast.status!=='issue' || report.contrast.below!==3 || report.contrast.manual!==1 ||
  !/contrast-low[^\n]*\n\s+4\.478:1 · needs 4\.5:1/.test(contrast.evidence) ||
  !/contrast-alpha[^\n]*\n\s+3\.976:1/.test(contrast.evidence) ||
  !/contrast-layered[^\n]*\n\s+3\.976:1/.test(contrast.evidence) ||
  !contrast.evidence.includes('contrast-gradient') ||
  /contrast-(large|bold|disabled|hidden)/.test(contrast.evidence)) throw Error('Incorrect contrast results: '+contrast.evidence);
await page.evaluate(()=>collectDiagnostics());
await page.evaluate(()=>window.dispatchEvent(new ErrorEvent('error',{message:'Cannot read properties of undefined (reading "map")',filename:'https://demo.test/assets/catalog.js',lineno:84,colno:17})));
const d=await page.evaluate(()=>collectDiagnostics(true));
if(d.errors.length!==1) throw Error('Runtime monitoring failed in Chrome');
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.addInitScript(({report,d})=>{window.chrome={tabs:{query:async()=>[{id:1,url:report.url}]},scripting:{executeScript:async options=>[{result:options.world==='MAIN'?d:structuredClone(report)}]}};},{report,d});
await page.route('https://demo.test/robots.txt',route=>route.fulfill({contentType:'text/plain',headers:{'access-control-allow-origin':'*'},body:'User-agent: *\nSitemap: https://demo.test/custom-map.xml'}));
await page.route('https://demo.test/llms.txt',route=>route.fulfill({contentType:'text/plain',headers:{'access-control-allow-origin':'*'},body:'# Demo documentation'}));
await page.route('https://demo.test/custom-map.xml',route=>route.fulfill({contentType:'application/xml',headers:{'access-control-allow-origin':'*'},body:'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://demo.test/</loc></url></urlset>'}));
await page.route('https://demo.test/', route => route.fulfill({contentType:'text/html',headers:{'access-control-allow-origin':'*'},body:'<a href="/about">About</a><a href="/blog">Blog</a>'}));
await page.route('https://demo.test/about', route => route.fulfill({contentType:'text/html',headers:{'access-control-allow-origin':'*'},body:'<title>About Studio North</title><a href="/#welcome" rel="nofollow">Studio homepage</a>'}));
await page.route('https://demo.test/blog', route => route.fulfill({contentType:'text/html',headers:{'access-control-allow-origin':'*'},body:'<h1>Journal</h1>'}));
await page.goto('file://'+path.resolve('popup.html'));
await page.locator('#results').waitFor({state:'visible'});
await page.screenshot({path:require('node:path').join(artifacts,'site-lens-preview.png'),fullPage:true});
await page.screenshot({path:require('node:path').join(artifacts,'site-lens-report-card.png')});
if(await page.locator('.frog-logo').evaluate(img=>!img.complete || img.naturalWidth===0))throw Error('Frog logo failed to load');
if(await page.locator('h1').innerText()!=='SEO/GEO Frog')throw Error('Brand name mismatch');
if(await page.locator('.grade-card').count()!==6)throw Error('Missing grade cards');
if(!await page.locator('#prompt').inputValue())throw Error('Prompt empty');
await page.locator('#tab-seo').click();
if(!await page.locator('#site-files-summary').textContent().then(text=>text.includes('HTTP 200') && text.includes('Recognized sitemap')))throw Error('Public file checks not rendered');
await page.locator('.backlinks > summary').click();
await page.locator('#scan-backlinks').click();
await page.waitForFunction(() => document.querySelector('#backlink-status').textContent.includes('Scan finished'));
if(!(await page.locator('#backlink-status').innerText()).includes('1 linking page found among 3 pages checked'))throw Error('Internal backlink scan did not check the fixture site');
await page.locator('#backlink-results summary').filter({hasText:'About Studio North'}).click();
if(!(await page.locator('#backlink-results').innerText()).includes('Studio homepage · rel=nofollow'))throw Error('Backlink evidence is missing');
if(await page.locator('#external-backlinks').getAttribute('href')!=='https://ahrefs.com/backlink-checker')throw Error('External backlink checker is not linked');
await page.screenshot({path:require('node:path').join(artifacts,'frog-backlinks.png'),fullPage:true});
await page.locator('#semantics-summary').locator('..').locator('summary').first().click();
const semantics=await page.locator('#semantics-summary').innerText();
if(!semantics.includes('Semantic main landmark') || !semantics.includes('Primary heading (H1) · Pass') || !semantics.includes('Section headings (H2) · Review'))throw Error('Semantic and heading checks not rendered');
await page.locator('#semantics-summary summary').filter({hasText:'Section headings (H2)'}).click();
if(!(await page.locator('#semantics-summary').innerText()).includes('0 with text in the audited content, 1 empty, 1 hidden or inactive, 1 outside'))throw Error('Heading evidence includes a hidden or auxiliary label');
const outline=await page.locator('#headings').textContent();
if(!outline.includes('Hidden alternative · Hidden or inactive') || !outline.includes('Contact · Outside audited content'))throw Error('Outline does not explain excluded headings');
await page.evaluate(() => { document.scrollingElement.scrollTop = 250; });
await page.locator('#tab-seo').press('ArrowRight');
if(!await page.locator('#panel-wcag').isVisible() || await page.evaluate(() => window.scrollY)!==0)throw Error('Keyboard navigation did not open the WCAG tab at its summary');
const buttonNames=page.locator('#panel-wcag .check').filter({hasText:'Button names'});
await buttonNames.locator('summary').click();
if(!(await buttonNames.innerText()).includes('1 of 3 exposed elements to review.'))throw Error('The WCAG tab misidentifies the SVG-labeled button');
const filtered=await page.locator('#checks').innerText();
if(!filtered.includes('Form field labels') || !filtered.includes('Image alternatives') || filtered.includes('Section headings (H2)'))throw Error('WCAG tab shows incorrect findings');
await page.locator('#category').selectOption('Accessibility');
await page.locator('#findings-search').fill('field labels');
if(await page.locator('#checks .check').count()!==1)throw Error('Finding search did not filter evidence and titles');
await page.locator('#tab-seo').click();
if(await page.locator('#findings-search').inputValue()!=='')throw Error('Search leaked into another audit tab');
await page.locator('#tab-wcag').click();
if(await page.locator('#findings-search').inputValue()!=='field labels' || await page.locator('#category').inputValue()!=='Accessibility')throw Error('WCAG filters were not restored');
await page.locator('#findings-search').fill('no-such-finding');
if(await page.locator('#checks .check').count()!==0)throw Error('Empty finding search failed');
await page.locator('#clear-finding-filters').click();
if(await page.locator('#checks .check').count()===0 || await page.locator('#status').inputValue()!=='all')throw Error('Clear filters did not recover all checks');
await page.locator('#findings-search').fill('field labels');
await page.locator('#findings-search').press('Escape');
if(await page.locator('#findings-search').inputValue()!=='')throw Error('Escape did not clear finding search');
await page.locator('#status').selectOption('pass');
await page.locator('#show-contrast').click();
if(!await page.locator('#text-contrast-finding[open]').isVisible() || await page.locator('#contrast-below').innerText()!=='3')throw Error('Contrast evidence is not reachable from its summary');
await page.locator('#status').selectOption('actionable');
await page.evaluate(() => { document.scrollingElement.scrollTop = 0; });
await page.screenshot({path:require('node:path').join(artifacts,'frog-wcag.png'),fullPage:true});
await page.locator('#findings-search').fill('field labels');
await page.locator('#findings-search').scrollIntoViewIfNeeded();
await page.screenshot({path:require('node:path').join(artifacts,'frog-finding-search.png')});
await page.locator('#findings-search').press('Escape');
await page.screenshot({path:require('node:path').join(artifacts,'frog-site-files-semantics.png'),fullPage:true});
await page.locator('#tab-previews').click();
for(const platform of ['google','bing','facebook','linkedin','x']) {
 await page.locator('#social-tab-'+platform).click();
 if(!await page.locator('article.'+(['google','bing'].includes(platform)?'search-':'social-')+platform).isVisible())throw Error('Social preview missing');
}
await page.screenshot({path:require('node:path').join(artifacts,'seo-geo-frog-social-preview.png')});
await page.locator('#tab-explore').click();
if(!await page.locator('#panel-explore').isVisible())throw Error('Explorer tab missing');
await page.locator('#explore-search').fill('viewport');
if(await page.locator('#explore-results .inventory-row').count()!==1)throw Error('Metadata search failed');
await page.locator('#explore-results .inventory-row summary').click();
if(!await page.locator('#explore-results .inventory-row pre').isVisible())throw Error('Metadata attributes missing');
await page.locator('#explore-search').fill('no-such-tag-9823');
if(await page.locator('#explore-results .inventory-row').count()!==0)throw Error('Explorer empty search failed');
await page.locator('#explore-search').fill('');
await page.locator('#explore-kind').selectOption('libraries');
if(!await page.locator('#explore-results').innerText().then(text=>text.includes('Next.js')))throw Error('Library evidence missing');
await page.locator('#explore-kind').selectOption('scripts');
if(await page.locator('#explore-results .inventory-row').count()<1)throw Error('Script inventory missing');
await page.screenshot({path:require('node:path').join(artifacts,'frog-explorer.png'),fullPage:true});
await page.locator('#tab-javascript').click();
await page.locator('#status').selectOption('issue');
if(await page.locator('.check').count()<1)throw Error('Missing runtime issue');
await page.locator('#tab-fixes').click();
await page.locator('#copy-prompt').click();
await page.waitForFunction(()=>document.querySelector('#copy-status').textContent.length>0);
if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Side panel overflows horizontally');
await page.screenshot({path:require('node:path').join(artifacts,'frog-side-panel-prompts.png')});
for(const width of [320,390,441,600]) {
 await page.setViewportSize({width,height:900});
 if(await page.locator('.tabbar [role="tab"]').evaluateAll(tabs=>tabs.some(tab=>tab.getBoundingClientRect().right>innerWidth)))throw Error('Audit tab is outside the panel at '+width+'px');
 for(const key of ['overview','seo','wcag','previews','speed','javascript','explore','fixes']) {
  await page.locator('#tab-'+key).click();
  if(!await page.locator('#panel-'+key).isVisible())throw Error('Tab visibility failed: '+key);
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Horizontal overflow: '+width+' '+key);
 }
}
await page.setViewportSize({width:390,height:900});
await page.locator('#tab-seo').click();
await page.locator('.aeo-tips summary').click();
if(!await page.locator('.aeo-tips li').first().isVisible())throw Error('AEO tips missing');
await page.locator('#status').selectOption('actionable');
await page.locator('.check summary').first().click();
if(!await page.locator('.check[open] .learn-link').first().isVisible())throw Error('Finding article link missing');
await page.locator('.concept-guide summary').click();
if(await page.locator('#concept-links a').count()<10)throw Error('Concept guide missing');
await page.locator('.check[open]').scrollIntoViewIfNeeded();
await page.screenshot({path:require('node:path').join(artifacts,'learning-links.png')});
console.log('Visual evidence: '+artifacts);
if(errors.length)throw Error(errors.join('\n'));
console.log('Chrome visual smoke test passed; real performance API and runtime capture passed.');
await browser.close();
})();
