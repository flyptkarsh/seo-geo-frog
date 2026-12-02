/* Real Chromium UI and audit functions with synthetic sites and explicit API stubs. */
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
process.chdir(path.resolve(__dirname, '../..'));
const artifacts = fs.mkdtempSync(path.join(os.tmpdir(), 'frog-workspace-'));
const origin = 'https://workspace-fixture.test';
const target = `${origin}/guide`;
const panelOrigin = 'https://frog-panel.test';
const image = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="50" height="30"%3E%3Crect width="50" height="30" fill="%23056"/%3E%3C/svg%3E';
const html = (title, content, description = 'Airport lounge planning and card access information.') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><meta name="description" content="${description}"></head><body><main><h1>${title}</h1>${content}</main></body></html>`;
const pages = {
  '/': html('Airport lounge planning', '<a href="/guide">Access guide</a><a href="/cards">Cards</a><a href="/copy">More cards</a><a href="/already">Existing reference</a><a href="/broken">Missing guide</a><a href="/private">Private page</a>'),
  '/guide': html('Airport lounge access guide', `<h3>Lounge benefits</h3><p>Airport lounge access includes quiet seating, food and drinks. A lounge day pass costs USD 49.</p><p>Compare airport lounge benefits and entry requirements before choosing a card.</p><img src='${image}'><script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Airport lounge access guide","offers":{"@type":"Offer","price":"59","priceCurrency":"USD"},"brand":{"@id":"#missing-brand"}}</script>`),
  '/cards': html('Airport lounge cards', '<p>Airport lounge access and card benefits make travel more comfortable.</p>'),
  '/copy': html('Airport lounge cards', '<p>Compare airport lounge card benefits and entry requirements.</p>'),
  '/already': html('Airport lounge membership', '<a href="/guide">Airport lounge access guide</a>'),
  '/private': html('Private content', '<p>This page must not be crawled.</p>')
};
const cors = {'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST, GET, OPTIONS','access-control-expose-headers':'x-robots-tag'};

(async () => {
  const browser = await chromium.launch({headless:true});
  try {
    const context = await browser.newContext({viewport:{width:390,height:900},acceptDownloads:true});
    const requests = [], apiCalls = [], errors = [], injections = [];
    await context.route(`${origin}/**`, async route => {
      const url = new URL(route.request().url()); requests.push(url.pathname);
      if (url.pathname === '/robots.txt') return route.fulfill({contentType:'text/plain',headers:cors,body:'User-agent: *\nDisallow: /private\nUser-agent: GPTBot\nDisallow: /\nSitemap: '+origin+'/sitemap.xml'});
      if (url.pathname === '/llms.txt') return route.fulfill({contentType:'text/plain',headers:cors,body:'# Synthetic test site'});
      if (url.pathname.includes('sitemap')) return route.fulfill({contentType:'application/xml',headers:cors,body:'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>'+target+'</loc></url></urlset>'});
      if (url.pathname === '/broken') return route.fulfill({status:404,contentType:'text/html',headers:cors,body:'Missing synthetic guide'});
      return route.fulfill({contentType:'text/html',headers:{...cors,'x-robots-tag':'max-snippet:120'},body:pages[url.pathname] || html('Synthetic fixture', '<p>Fixture response.</p>')});
    });
    await context.route('https://searchconsole.googleapis.com/**', async route => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({status:204,headers:cors});
      apiCalls.push({service:'google',body:route.request().postDataJSON(),authorization:route.request().headers().authorization});
      return route.fulfill({contentType:'application/json',headers:cors,body:JSON.stringify({inspectionResult:{inspectionResultLink:'https://search.google.com/search-console/inspect?resource_id='+encodeURIComponent(origin+'/'),indexStatusResult:{verdict:'PASS',coverageState:'Submitted and indexed',robotsTxtState:'ALLOWED',indexingState:'INDEXING_ALLOWED',googleCanonical:target,userCanonical:target,lastCrawlTime:'2026-12-01T10:00:00Z'}}})});
    });
    await context.route('https://api.openai.com/**', async route => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({status:204,headers:cors});
      apiCalls.push({service:'openai',body:route.request().postDataJSON(),authorization:route.request().headers().authorization});
      return route.fulfill({contentType:'application/json',headers:cors,body:JSON.stringify({model:'synthetic-web-search-model',status:'completed',output:[{type:'web_search_call',status:'completed'},{type:'message',role:'assistant',content:[{type:'output_text',text:'workspace-fixture.test explains airport lounge access. Compare competitor.test for another perspective.',annotations:[{type:'url_citation',url:target,title:'Airport lounge access guide',start_index:0,end_index:22},{type:'url_citation',url:'https://competitor.test/lounge',title:'Another lounge perspective',start_index:62,end_index:77}]}]}]})});
    });
    // Serve the panel over a routed origin: file:// CSS masks trigger artificial CORS errors.
    await context.route(`${panelOrigin}/**`, async route => {
      const root = process.cwd();
      const pathname = decodeURIComponent(new URL(route.request().url()).pathname);
      const filename = path.resolve(root, '.' + pathname);
      assert.ok(filename.startsWith(root + path.sep), 'Panel fixture escaped repository');
      if (!fs.existsSync(filename)) return route.fulfill({status:204});
      const type = {'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'}[path.extname(filename)] || 'text/plain';
      return route.fulfill({contentType:type,body:fs.readFileSync(filename)});
    });
    const site = await context.newPage();
    await site.goto(target);
    const panel = await context.newPage();
    panel.on('pageerror', error => errors.push(error.message));
    panel.on('console', message => {
      // The deliberate missing destination is evidence for the broken-link finding.
      if (message.type() === 'error' && !(message.location().url === `${origin}/broken` && /404/.test(message.text()))) errors.push(message.text());
    });
    await panel.exposeFunction('workspaceQuery', () => [{id:1,windowId:1,url:site.url()}]);
    await panel.exposeFunction('workspaceExecute', async ({name,source,args}) => {
      assert.ok(['auditPage','collectDiagnostics','collectPageContext','highlightFinding'].includes(name), `Unexpected injected function ${name}`);
      injections.push(name);
      return [{result:await site.evaluate(({source,args}) => (new Function('args', `return (${source}).apply(null,args)`))(args), {source,args})}];
    });
    await panel.addInitScript(() => {
      const saved = {};
      window.workspaceTest = {permissions:[],allowPermissions:true,saved};
      const noop = () => {};
      window.chrome = {
        tabs:{query:()=>window.workspaceQuery(),onActivated:{addListener:noop},onUpdated:{addListener:noop}},
        scripting:{executeScript:options=>window.workspaceExecute({name:options.func.name,source:options.func.toString(),args:options.args || []})},
        runtime:{getManifest:()=>({version:'4.6.0'}),onMessage:{addListener:noop}},
        action:{setBadgeText:async()=>{},setBadgeBackgroundColor:async()=>{},setBadgeTextColor:async()=>{},setTitle:async()=>{}},
        storage:{local:{get:async key=>({[key]:structuredClone(saved[key])}),set:async values=>Object.assign(saved,structuredClone(values))}},
        permissions:{request:async request=>{window.workspaceTest.permissions.push(request);return window.workspaceTest.allowPermissions;}},
        identity:{removeCachedAuthToken:async()=>{}}
      };
    });
    await panel.goto(panelOrigin+'/popup.html');
    await panel.locator('#results').waitFor({state:'visible'});
    assert.equal(apiCalls.length,0,'Local audits must not call connected APIs');
    assert.equal(await panel.evaluate(()=>workspaceTest.permissions.length),0,'Local audits must not request connection permissions');
    await panel.locator('#tab-optimize').click();
    assert.equal(await panel.locator('#workspace-tool option').count(),9);
    await panel.locator('#history-save').click();
    await panel.waitForFunction(()=>document.querySelector('#workspace-status').textContent==='Audit saved locally.');
    assert.match(await panel.locator('#history-count').innerText(),/1 saved for this page/);
    await site.evaluate(()=>{document.querySelector('img').alt='Quiet airport lounge seating';document.title+=' — updated';});
    await panel.locator('#rerun').click();
    await panel.locator('#results').waitFor({state:'visible'});
    await panel.locator('#history-compare').click();
    await panel.waitForFunction(()=>document.querySelector('#history-results').textContent.includes('fixed'));
    assert.match(await panel.locator('#history-results').innerText(),/1 fixed/);
    assert.match(await panel.locator('#history-results').textContent(),/Fixed · Image alternatives/);
    await panel.locator('#tab-seo').click();
    const hierarchy = panel.locator('.check').filter({hasText:'Heading hierarchy'}).first();
    await hierarchy.locator('summary').click();
    await hierarchy.getByRole('button',{name:'Show on page',exact:true}).click();
    await site.locator('[data-seo-geo-frog-highlight]').waitFor();
    await hierarchy.getByRole('button',{name:'Clear highlight',exact:true}).click();
    await site.locator('[data-seo-geo-frog-highlight]').waitFor({state:'detached'});
    assert.equal(injections.filter(name=>name==='highlightFinding').length,2);
    await panel.locator('#tab-optimize').click();
    const choose = mode => panel.locator('#workspace-tool').selectOption(mode);
    const finished = async () => panel.waitForFunction(()=>document.querySelector('#workspace-status').textContent==='Finished.');
    await choose('crawl'); await panel.locator('#crawl-start').click(); await finished();
    assert.match(await panel.locator('#crawl-results').textContent(),/Duplicate title/);
    assert.match(await panel.locator('#crawl-results').textContent(),/Broken internal destination \(HTTP 404\)/);
    assert.ok(!requests.includes('/private'),'Robots-excluded page was fetched');
    await choose('links'); await panel.locator('#links-start').click(); await finished();
    assert.match(await panel.locator('#links-results').textContent(),/Airport lounge cards/);
    assert.equal(await panel.locator('#links-results a[href="'+origin+'/already"]').count(),0,'Existing links must not become suggestions');
    await choose('access'); await panel.locator('#access-start').click(); await finished();
    assert.match(await panel.locator('#access-results').textContent(),/GPTBot · Disallowed by observed robots policy/);
    assert.match(await panel.locator('#access-results').textContent(),/OAI-SearchBot · Allowed by observed robots policy/);
    assert.match(await panel.locator('#access-results').textContent(),/max-snippet:120/);
    await choose('source'); await panel.locator('#source-start').click(); await finished();
    assert.match(await panel.locator('#source-results').textContent(),/Title · Changed/);
    assert.match(await panel.locator('#source-results').textContent(),/Airport lounge access guide — updated/);
    await choose('answers'); await panel.locator('#answer-questions').fill('What does airport lounge access include?\nHow do lunar habitats grow tomatoes?');
    await panel.locator('#answers-start').click(); await finished();
    assert.match(await panel.locator('#answers-results').textContent(),/matched · What does airport lounge access include/);
    assert.match(await panel.locator('#answers-results').textContent(),/missing · How do lunar habitats/);
    assert.match(await panel.locator('#answers-results blockquote').first().innerText(),/quiet seating/);
    await choose('schema'); await panel.locator('#schema-start').click(); await finished();
    assert.match(await panel.locator('#schema-results').textContent(),/Unresolved local schema reference/);
    assert.match(await panel.locator('#schema-results').textContent(),/review · Structured price and visible prices/);
    assert.ok(injections.includes('collectPageContext'),'Context collector was not injected');
    await choose('console');
    await panel.evaluate(()=>{workspaceTest.allowPermissions=false;});
    await panel.locator('#console-token').fill('synthetic-google-token');
    await panel.locator('#console-inspect').click();
    await panel.waitForFunction(()=>document.querySelector('#workspace-status').textContent.includes('not granted'));
    assert.equal(apiCalls.length,0,'Denied permissions must prevent network calls');
    await panel.evaluate(()=>{workspaceTest.allowPermissions=true;});
    await panel.locator('#console-inspect').click(); await finished();
    assert.match(await panel.locator('#console-results').textContent(),/Submitted and indexed/);
    assert.match(await panel.locator('#console-results').textContent(),/does not run a live indexability test/);
    assert.equal(await panel.locator('#console-token').inputValue(),'');
    const google = apiCalls.find(call=>call.service==='google');
    assert.equal(google.authorization,'Bearer synthetic-google-token');assert.equal(google.body.inspectionUrl,target);
    await panel.locator('#console-disconnect').click();
    await choose('visibility');
    await panel.locator('#visibility-questions').fill('Which airport lounge access options should I compare?');
    await panel.locator('#visibility-competitors').fill('competitor.test');
    await panel.locator('#visibility-key').fill('synthetic-openai-key');
    await panel.locator('#visibility-run').click(); await finished();
    const visibility = await panel.locator('#visibility-results').textContent();
    assert.match(visibility,/API test · OpenAI · synthetic-web-search-model/);
    assert.match(visibility,/Recorded by: OpenAI Responses API/);
    assert.match(visibility,/2 observed citation\(s\)/);
    assert.equal(await panel.locator('#visibility-results .citation-links a[href="'+target+'"]').count(),1);
    assert.match(visibility,/competitor.test: domain mentioned yes · cited yes/);
    const openai = apiCalls.find(call=>call.service==='openai');
    assert.equal(openai.authorization,'Bearer synthetic-openai-key');assert.equal(openai.body.store,false);
    assert.equal(openai.body.input,'Which airport lounge access options should I compare?');
    assert.ok(!JSON.stringify(openai.body).includes('workspace-fixture.test'),'Target domain must not bias the prompt');
    await panel.locator('#visibility-save').click();
    await panel.waitForFunction(()=>document.querySelector('#workspace-status').textContent==='Observations saved locally.');
    await panel.locator('#visibility-forget').click();assert.equal(await panel.locator('#visibility-key').inputValue(),'');
    await panel.locator('#panel-optimize details.inspector > summary').click();
    const imported = {version:1,kind:'frog-visibility',observations:[{source:'Consumer observation',provider:'Example consumer search',model:'Not displayed',question:'How can I compare lounge passes?',brandDomain:'workspace-fixture.test',competitors:[],observedAt:'2026-12-02T15:00:00Z',answer:'A manually reviewed synthetic search result.',citations:[{url:target,title:'Observed lounge guide'}]}]};
    await panel.locator('#visibility-import').fill(JSON.stringify(imported));await panel.locator('#visibility-import-button').click();
    assert.match(await panel.locator('#visibility-results').textContent(),/Recorded by: User import/);
    assert.match(await panel.locator('#visibility-results').textContent(),/Consumer observation · Example consumer search/);
    await panel.locator('#visibility-save').click();await panel.waitForFunction(()=>document.querySelector('#workspace-status').textContent==='Observations saved locally.');
    await panel.locator('#visibility-load').click();await panel.waitForFunction(()=>document.querySelectorAll('#visibility-results > details').length===2);
    assert.match(await panel.locator('#visibility-results').textContent(),/Recorded by: OpenAI Responses API/);
    assert.match(await panel.locator('#visibility-results').textContent(),/Recorded by: User import/);
    const downloadPromise = panel.waitForEvent('download');await panel.locator('#visibility-export').click();const download = await downloadPromise;
    const exported = JSON.parse(fs.readFileSync(await download.path(),'utf8'));
    assert.equal(exported.kind,'frog-visibility');assert.equal(exported.observations.length,2);
    assert.deepEqual(new Set(exported.observations.map(row=>row.observedBy)),new Set(['OpenAI Responses API','User import']));
    const savedText = await panel.evaluate(()=>JSON.stringify(workspaceTest.saved));
    assert.ok(!savedText.includes('synthetic-openai-key')&&!savedText.includes('synthetic-google-token'),'Credentials leaked to local storage');
    assert.ok(!JSON.stringify(exported).includes('synthetic-openai-key'),'Credentials leaked to export');
    assert.deepEqual(await panel.evaluate(()=>workspaceTest.permissions.map(p=>p.origins[0])),['https://searchconsole.googleapis.com/*','https://searchconsole.googleapis.com/*','https://api.openai.com/*']);
    for (const width of [320,390,600]) {
      await panel.setViewportSize({width,height:900});
      for (const mode of ['history','crawl','access','source','answers','schema','links','console','visibility']) {
        await choose(mode);
        assert.equal(await panel.locator(`[data-workspace="${mode}"]`).isVisible(),true,`${mode} is hidden`);
        assert.equal(await panel.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`Horizontal overflow at ${width}px in ${mode}`);
      }
    }
    await panel.setViewportSize({width:390,height:900});await choose('visibility');
    await panel.screenshot({path:path.join(artifacts,'frog-citation-tracking.png'),fullPage:true});
    await choose('crawl');await panel.locator('#crawl-start').click();await finished();
    await panel.locator('#crawl-results .workspace-result').first().evaluate(node=>{node.open=true;});
    await panel.evaluate(()=>window.scrollTo(0,0));
    if (process.env.FROG_UPDATE_SCREENSHOTS === '1') {
      const storeDir=path.resolve('docs/store/4.6.0');fs.mkdirSync(storeDir,{recursive:true});
      await panel.screenshot({path:path.join(storeDir,'screenshot-optimize.png'),fullPage:true});
    }
    await panel.screenshot({path:path.join(artifacts,'frog-optimize-workspace.png'),fullPage:true});
    assert.deepEqual(errors,[],'Browser console errors');
    console.log('PASS: all nine Optimize modes, real audits/context/highlights, local baseline comparison, site scans and linking, crawler policy, source differences, answer/schema checks, explicit connected API requests, citation provenance, import/save/load/export, and 320/390/600px layout.');
    console.log('Workspace screenshots: '+artifacts);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
