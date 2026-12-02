/* Capture real release UI on controlled fixtures; no real credentials or API calls.
 * Usage: node tests/browser/store-screenshots-4.6.cjs /path/to/release/source
 */
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = path.resolve(process.argv[2] || path.resolve(__dirname, '../..'));
const artifacts = path.resolve(__dirname, '../../docs/store/4.6.0');
const origin = 'https://demo.example';
const target = `${origin}/lounge-guide`;
const panelOrigin = 'https://frog-panel.test';
const image = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="640" height="400"%3E%3Crect width="640" height="400" fill="%23b4d4cf"/%3E%3C/svg%3E';
const html = (title, body, description = 'Practical airport lounge access and travel planning information.') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><meta name="description" content="${description}"><link rel="canonical" href="${target}"></head><body><main><h1>${title}</h1>${body}</main></body></html>`;
const pages = {
  '/': html('Airport lounge planning', '<p>Plan a more comfortable airport visit.</p><a href="/lounge-guide">Lounge guide</a><a href="/cards">Cards</a><a href="/compare">Compare cards</a><a href="/missing">Day pass details</a>'),
  '/lounge-guide': html('Airport lounge access guide', `<h3>Compare your options</h3><p>Airport lounge access includes quiet seating, food and drinks. A lounge day pass costs USD 49.</p><p>Compare airport lounge benefits and entry requirements before choosing a card.</p><h2>Who can use a lounge?</h2><p>Entry depends on the lounge, membership, credit card, airline status, or a purchased day pass. Check the specific location before you travel.</p><img src="${image}"><script type="application/ld+json">{"@context":"https://schema.org","@type":"Article","headline":"Airport lounge access guide","author":{"@type":"Person","name":"Example Travel Editor"},"datePublished":"2026-12-01"}</script>`),
  '/cards': html('Airport lounge cards', '<p>Airport lounge access and card benefits make travel more comfortable.</p>'),
  '/compare': html('Airport lounge cards', '<p>Compare airport lounge card benefits, day passes, and entry requirements.</p>')
};
const cors = {'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST, GET, OPTIONS','access-control-expose-headers':'x-robots-tag'};
const escape = value => String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

(async () => {
  assert.equal(JSON.parse(fs.readFileSync(path.join(source, 'manifest.json'), 'utf8')).version, '4.6.0');
  fs.mkdirSync(artifacts, {recursive:true});
  const browser = await chromium.launch({channel:'chromium', headless:true});
  try {
    const context = await browser.newContext({viewport:{width:560,height:800},deviceScaleFactor:1});
    const errors = [];
    await context.route(`${origin}/**`, route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/robots.txt') return route.fulfill({contentType:'text/plain',headers:cors,body:'User-agent: *\nAllow: /\nUser-agent: GPTBot\nDisallow: /\nSitemap: '+origin+'/sitemap.xml'});
      if (url.pathname === '/llms.txt') return route.fulfill({contentType:'text/plain',headers:cors,body:'# Example travel guidance'});
      if (url.pathname.includes('sitemap')) return route.fulfill({contentType:'application/xml',headers:cors,body:'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>'+target+'</loc></url></urlset>'});
      if (url.pathname === '/missing') return route.fulfill({status:404,contentType:'text/html',headers:cors,body:'Missing example destination'});
      return route.fulfill({contentType:'text/html',headers:{...cors,'x-robots-tag':'max-snippet:120'},body:pages[url.pathname] || html('Example page', '<p>Example response.</p>')});
    });
    await context.route('https://api.openai.com/**', route => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({status:204,headers:cors});
      return route.fulfill({contentType:'application/json',headers:cors,body:JSON.stringify({model:'demo-search-model',status:'completed',output:[{type:'web_search_call',status:'completed'},{type:'message',role:'assistant',content:[{type:'output_text',text:'demo.example explains lounge access, day passes and membership options. Compare another.example for another perspective.',annotations:[{type:'url_citation',url:target,title:'Airport lounge access guide',start_index:0,end_index:12},{type:'url_citation',url:'https://another.example/lounge',title:'Another lounge perspective',start_index:77,end_index:92}]}]}]})});
    });
    await context.route(`${panelOrigin}/**`, route => {
      const filename = path.resolve(source, '.' + decodeURIComponent(new URL(route.request().url()).pathname));
      assert.ok(filename.startsWith(source + path.sep));
      if (!fs.existsSync(filename)) return route.fulfill({status:204});
      const type = {'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'}[path.extname(filename)] || 'text/plain';
      return route.fulfill({contentType:type,body:fs.readFileSync(filename)});
    });
    const site = await context.newPage(); await site.goto(target);
    const panel = await context.newPage(); panel.on('pageerror', error => errors.push(error.message));
    await panel.exposeFunction('releaseQuery', () => [{id:1,windowId:1,url:site.url()}]);
    await panel.exposeFunction('releaseExecute', async ({source,args}) => [{result:await site.evaluate(({source,args}) => (new Function('args', `return (${source}).apply(null,args)`))(args), {source,args})}]);
    await panel.addInitScript(() => {
      const saved = {}, noop = () => {};
      window.chrome = {
        tabs:{query:()=>window.releaseQuery(),onActivated:{addListener:noop},onUpdated:{addListener:noop}},
        scripting:{executeScript:options=>window.releaseExecute({source:options.func.toString(),args:options.args || []})},
        runtime:{getManifest:()=>({version:'4.6.0'}),onMessage:{addListener:noop}},
        action:{setBadgeText:async()=>{},setBadgeBackgroundColor:async()=>{},setBadgeTextColor:async()=>{},setTitle:async()=>{}},
        storage:{local:{get:async key=>({[key]:structuredClone(saved[key])}),set:async values=>Object.assign(saved,structuredClone(values))}},
        permissions:{request:async()=>true}, identity:{removeCachedAuthToken:async()=>{}}
      };
    });
    await panel.goto(panelOrigin+'/popup.html'); await panel.locator('#results').waitFor({state:'visible'});
    const finished = () => panel.waitForFunction(()=>document.querySelector('#workspace-status').textContent==='Finished.');
    const choose = mode => panel.locator('#workspace-tool').selectOption(mode);
    async function capture(name, title, subtitle, note, {result = false, api = false} = {}) {
      if (result) await panel.evaluate(() => { const target=document.querySelector('[data-workspace]:not([hidden]) .workspace-result'); window.scrollTo(0,Math.max(0,target.getBoundingClientRect().top + scrollY - 105)); });
      else await panel.evaluate(()=>window.scrollTo(0,0));
      const ui = await panel.screenshot();
      const canvas = await browser.newPage({viewport:{width:1280,height:800},deviceScaleFactor:1});
      await canvas.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
        *{box-sizing:border-box}body{margin:0;background:#eff6f4;color:#203f4a;font-family:Arial,sans-serif}.copy{position:absolute;left:60px;top:62px;width:560px}.brand{display:flex;align-items:center;gap:14px;font-size:24px;font-weight:700}.brand img{width:52px;height:52px;border-radius:14px}.version{font-size:13px;color:#5d7983}h1{font-size:59px;line-height:1.07;letter-spacing:-2.2px;margin:76px 0 25px;white-space:pre-line;font-weight:650}p{font-size:24px;line-height:1.45;max-width:490px;color:#486976}.note{font-size:17px;line-height:1.6;max-width:490px;margin-top:34px}.footer{position:absolute;left:60px;bottom:36px;font-size:13px;line-height:1.5;color:#56737f;max-width:590px}.ui{position:absolute;right:0;top:0;width:560px;height:800px;box-shadow:-14px 0 45px #23465d13;object-fit:contain}
        </style></head><body><div class="copy"><div class="brand"><img alt="" src="data:image/png;base64,${fs.readFileSync(path.join(source,'icons/frog-128.png')).toString('base64')}">SEO/GEO Frog <span class="version">4.6.0</span></div><h1>${escape(title)}</h1><p>${escape(subtitle)}</p><p class="note">${escape(note)}</p></div><div class="footer">Controlled example · Actual extension UI${api ? ' · Demo API response' : ''}<br>No ranking or AI citation guarantees</div><img class="ui" alt="Actual SEO/GEO Frog interface on a controlled example" src="data:image/png;base64,${ui.toString('base64')}"></body></html>`);
      await canvas.screenshot({path:path.join(artifacts,name),omitBackground:false}); await canvas.close();
    }
    await capture('screenshot-01-overview.png','Your page,\nclearer.','Inspect SEO, AEO, GEO, speed and JavaScript findings in one side panel.','Expand each finding for evidence, documentation and a focused fix prompt.');
    await panel.locator('#tab-optimize').click(); await choose('history');
    await panel.locator('#history-save').click(); await panel.waitForFunction(()=>document.querySelector('#workspace-status').textContent==='Audit saved locally.');
    await site.evaluate(()=>{document.querySelector('img').alt='Quiet lounge seating';});
    await panel.locator('#rerun').click(); await panel.locator('#results').waitFor({state:'visible'});
    await panel.locator('#history-compare').click(); await panel.waitForFunction(()=>document.querySelector('#history-results').textContent.includes('Fixed · Image alternatives'));
    await panel.locator('#history-results .workspace-result').first().evaluate(node=>node.open=true);
    await capture('screenshot-02-history.png','Save a baseline.\nVerify the fix.','Compare saved audits with the current page after you make changes.','See fixed, new, unresolved and unmeasured findings. Baselines are saved locally only when you choose.',{result:true});
    await choose('crawl'); await panel.locator('#crawl-start').click(); await finished();
    await panel.locator('#crawl-results .workspace-result').first().evaluate(node=>node.open=true);
    await capture('screenshot-03-site-scan.png','Find problems\nacross your site.','Scan public pages for duplicate metadata, broken links and canonical conflicts.','User-started, same-origin scans check up to 25 pages. Coverage is partial; relevant scanned pages can become internal-link suggestions.',{result:true});
    await choose('answers'); await panel.locator('#answer-questions').fill('What does airport lounge access include?\nHow do lunar habitats grow tomatoes?');
    await panel.locator('#answers-start').click(); await finished();
    await capture('screenshot-04-answer-coverage.png','Find the passage.\nReview the answer.','Match audience questions to visible content and inspect the supporting evidence.','Local word matching helps you review coverage. It does not establish accuracy, intent or completeness.',{result:true});
    await choose('visibility'); await panel.locator('#visibility-questions').fill('Which airport lounge access options should I compare?');
    await panel.locator('#visibility-domain').fill('demo.example'); await panel.locator('#visibility-competitors').fill('another.example');
    await panel.locator('#visibility-key').fill('demo-key-not-a-real-credential'); await panel.locator('#visibility-run').click(); await finished();
    await panel.locator('#visibility-forget').click();
    await capture('screenshot-05-citation-tracking.png','Track observed\nAI citations.','Keep questions, source links, models and observation times together.','Optional API tests require your key and may incur charges. Imported consumer observations remain labeled as unverified.',{result:true,api:true});
    assert.deepEqual(errors,[]);
    console.log('Five 1280 × 800 release screenshots saved in '+artifacts);
    console.log('Captured source: '+source);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
