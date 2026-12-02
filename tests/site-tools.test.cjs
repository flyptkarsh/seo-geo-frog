const {test} = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const {pageUrl,parseRobots,evaluateRobots,inspectAccess,scanSite,compareSource,suggestInternalLinks} = require('../frog-site-tools.js');

function harness(t, files = {}) {
  const windows = [];
  const calls = [];
  t.after(() => windows.forEach(w => w.close()));
  const parse = (text,type) => {
    const window = new JSDOM(text, type ? {contentType:type} : undefined).window;
    windows.push(window);
    return window.document;
  };
  return {calls,parseHtml:text=>parse(text),parseXml:text=>parse(text,'application/xml'),fetchImpl:async (url, options) => {
    calls.push({url,options});
    const file = files[new URL(url).pathname + new URL(url).search];
    if (file instanceof Error) throw file;
    if (typeof file === 'function') return file(url,options);
    return new Response(file?.body || '', {status:file?.status || (file ? 200 : 404),headers:{'content-type':file?.type || (new URL(url).pathname.endsWith('.txt') ? 'text/plain' : 'text/html'),'x-robots-tag':file?.xRobotsTag || ''}});
  }};
}
const html = (title,body='',description='',canonical='') => `<html><head><title>${title}</title><meta name="description" content="${description}">${canonical?`<link rel="canonical" href="${canonical}">`:''}</head><body><main><h1>${title}</h1>${body}</main></body></html>`;

test('public URLs reject credential and non-HTTP targets and preserve significant query strings',()=>{
  assert.equal(pageUrl('javascript:alert(1)'),null);
  assert.equal(pageUrl('https://a:secret@example.test/'),null);
  assert.equal(pageUrl('/x?a=1#section','https://example.test/').href,'https://example.test/x?a=1');
});
test('robots selects most-specific product groups and merges equal groups without wildcard fallback',()=>{
  const robots='User-agent: *\nDisallow: /\nUser-agent: Googlebot\nDisallow: /private\nUser-agent: Googlebot\nAllow: /private/public\nUser-agent: Googlebot-News\nDisallow: /news';
  assert.equal(parseRobots(robots).length,4);
  assert.equal(evaluateRobots(robots,'https://example.test/open','Googlebot').allowed,true);
  assert.equal(evaluateRobots(robots,'https://example.test/private','Googlebot').allowed,false);
  assert.equal(evaluateRobots(robots,'https://example.test/private/public','Googlebot').allowed,true);
  assert.equal(evaluateRobots(robots,'https://example.test/private','Googlebot-News').allowed,true);
  assert.equal(evaluateRobots(robots,'https://example.test/news','Googlebot-News').allowed,false);
  assert.equal(evaluateRobots(robots,'https://example.test/open','Bingbot').allowed,false);
});
test('robots applies longest rule, Allow tie, wildcard and end anchors without treating paths case insensitively',()=>{
  const robots='User-agent: *\nDisallow: /*.pdf$\nDisallow: /secret\nAllow: /secret\nDisallow: /Private\nDisallow: /a*b*c$';
  assert.equal(evaluateRobots(robots,'https://example.test/docs/a.pdf').allowed,false);
  assert.equal(evaluateRobots(robots,'https://example.test/docs/a.pdf?download=1').allowed,true);
  assert.equal(evaluateRobots(robots,'https://example.test/secret').allowed,true);
  assert.equal(evaluateRobots(robots,'https://example.test/private').allowed,true);
  assert.equal(evaluateRobots(robots,'https://example.test/a1b2c').allowed,false);
  assert.equal(evaluateRobots(robots,'https://example.test/a1b2cd').allowed,true);
});
test('robots specificity includes wildcard and terminal marker as documented by Google',()=>{
  assert.equal(evaluateRobots('User-agent: *\nAllow: /page\nDisallow: /*.htm','https://example.test/page.htm').allowed,false);
  assert.equal(evaluateRobots('User-agent: *\nAllow: /page\nDisallow: /*.ph','https://example.test/page.php5').allowed,true);
  assert.equal(evaluateRobots('User-agent: *\nAllow: /\nDisallow: /$','https://example.test/').allowed,false);
});
test('robots normalizes percent-encoded unreserved characters while retaining reserved slashes',()=>{
  const robots='User-agent: *\nDisallow: /%7Euser\nDisallow: /x%2fy\nDisallow: /😀';
  assert.equal(evaluateRobots(robots,'https://example.test/~user').allowed,false);
  assert.equal(evaluateRobots(robots,'https://example.test/x%2Fy').allowed,false);
  assert.equal(evaluateRobots(robots,'https://example.test/x/y').allowed,true);
  assert.equal(evaluateRobots(robots,'https://example.test/😀').allowed,false);
});
test('access inspector separates crawler policy and training permissions and includes exposed headers',async t=>{
  const h=harness(t,{'/robots.txt':{body:'User-agent: *\nDisallow:\nUser-agent: GPTBot\nDisallow: /'},'/article':{body:html('Article'),xRobotsTag:'noindex, nosnippet'}});
  const r=await inspectAccess('https://example.test/article',h);
  assert.equal(r.state,'complete');
  assert.equal(r.agents.find(a=>a.agent==='GPTBot').allowed,false);
  assert.equal(r.agents.find(a=>a.agent==='OAI-SearchBot').allowed,true);
  assert.match(r.xRobotsTag,/noindex/);
  assert.ok(h.calls.every(c=>c.options.credentials==='omit'&&c.options.redirect==='manual'&&c.options.referrerPolicy==='no-referrer'));
});
test('access inspector distinguishes missing policy from unavailable and malformed policy',async t=>{
  for (const [file,expected] of [[{status:404},'complete'],[{status:403},'unavailable'],[{body:'Please sign in'},'unavailable'],[{body:'# comment only'},'complete']]) {
    const r=await inspectAccess('https://example.test/article',harness(t,{'/robots.txt':file}));
    assert.equal(r.state,expected);
    assert.equal(r.agents[0].allowed,expected==='complete'?true:null);
  }
});
test('bounded crawl discovers sitewide duplicates, broken links and low incoming counts',async t=>{
  const h=harness(t,{
    '/robots.txt':{body:'User-agent: *\nDisallow: /private'},
    '/':{body:html('Same title','<a href="/a">A</a><a href="/b">B</a><a href="/missing">Broken</a><a href="/private">Private</a><a href="https://other.test/">Outside</a><a href="/logout">Logout</a><a href="/q?x=1">Query</a>','Shared description')},
    '/a':{body:html('Same title','<a href="/b">B</a>','Shared description','/b')},
    '/b':{body:html('Unique title','','Unique','/b')}
  });
  const r=await scanSite('https://example.test/',h);
  assert.equal(r.state,'complete');assert.equal(r.checked,3);assert.equal(r.attempted,4);assert.equal(r.skipped,1);
  assert.ok(r.findings.some(f=>f.kind==='duplicate'&&f.title==='Duplicate title'&&f.urls.length===2));
  assert.ok(r.findings.some(f=>f.kind==='broken-link'&&f.urls.includes('https://example.test/missing')));
  assert.ok(r.findings.some(f=>f.kind==='canonical'&&f.urls[0]==='https://example.test/a'));
  assert.equal(r.pages.find(p=>p.url.endsWith('/b')).incoming,2);
  assert.ok(!h.calls.some(c=>/other\.test|private|logout|\?/.test(c.url)));
});
test('crawl honors Frog-specific policy instead of wildcard and stops at page cap',async t=>{
  const h=harness(t,{'/robots.txt':{body:'User-agent: *\nDisallow: /\nUser-agent: SEO-GEO-Frog\nDisallow: /blocked'},'/':{body:html('Home','<a href="/one">One</a><a href="/two">Two</a>')},'/one':{body:html('One')}});
  const r=await scanSite('https://example.test/',{...h,maxPages:2});
  assert.equal(r.state,'limited');assert.equal(r.attempted,2);assert.equal(r.checked,2);
});
test('crawl respects cancellation, unavailable robots and redirects without expanding destination',async t=>{
  const controller=new AbortController();controller.abort();
  const h=harness(t);
  assert.equal((await scanSite('https://example.test/',{...h,signal:controller.signal})).state,'stopped');assert.equal(h.calls.length,0);
  assert.equal((await scanSite('https://example.test/',harness(t,{'/robots.txt':{status:503}}))).state,'unavailable');
  const redirect=harness(t,{'/robots.txt':{body:''},'/':{status:302}});
  const r=await scanSite('https://example.test/',redirect);
  assert.equal(r.checked,0);assert.equal(r.failures[0].state,'redirect');assert.equal(redirect.calls.length,2);
});
test('crawl marks oversized and non-HTML pages unavailable without parsing them',async t=>{
  const h=harness(t,{'/robots.txt':{body:''},'/':{body:html('Home','<a href="/large">Large</a><a href="/data">Data</a>')},'/large':{body:'x'.repeat(270000)},'/data':{body:'{"hello":1}',type:'application/json'}});
  const r=await scanSite('https://example.test/',h);
  assert.equal(r.checked,1);assert.match(r.failures.find(f=>f.url.endsWith('/large')).reason,/256 KiB/);
  assert.equal(r.failures.find(f=>f.url.endsWith('/data')).state,'non-html');
});
test('crawl incorporates already retrieved same-origin urlset sitemaps and ignores external/index files',async t=>{
  const h=harness(t,{'/':{body:html('Home')},'/hidden':{body:html('Hidden')}});
  const r=await scanSite('https://example.test/',{...h,siteFiles:{robots:{text:''},sitemaps:[{url:'https://example.test/map.xml',text:'<urlset><url><loc>https://example.test/hidden</loc></url><url><loc>https://external.test/page</loc></url></urlset>'}]}});
  assert.equal(r.checked,2);assert.equal(h.calls.length,2);assert.ok(!h.calls.some(c=>c.url.includes('external')));
});
test('source comparison reports changed metadata, injected JSON-LD and optional main content',async t=>{
  const h=harness(t,{'/page':{body:html('Server title','<p>Server content</p>','Server description','/page')}});
  const r=await compareSource('https://example.test/page',{title:'Client title',url:'https://example.test/page',canonical:'https://example.test/page',meta:[{name:'description',content:'Client description'}],headings:[{text:'Client title',inContent:true,exposed:true}],jsonld:[{valid:true,data:{'@type':'Article'}}],mainText:'Client content'},h);
  assert.equal(r.state,'complete');assert.equal(r.fields.find(f=>f.field==='Canonical').changed,false);
  for(const field of ['Title','Description','JSON-LD','Main content'])assert.equal(r.fields.find(f=>f.field===field).changed,true,field);
  assert.match(r.notes[0],/not a Googlebot/);
});
test('source comparison preserves unavailable result rather than claiming missing source metadata',async t=>{
  const r=await compareSource('https://example.test/page',{},harness(t,{'/page':{status:403}}));
  assert.equal(r.state,'http-error');assert.equal(r.fields.length,0);assert.equal(r.httpStatus,403);
});
test('link suggestions require shared topic evidence, exclude existing links and outside origins',()=>{
  const target={url:'https://example.test/guide',title:'Airport lounge access',headings:[{text:'Premium airport lounges'}]};
  const pages=[
    {url:'https://example.test/cards',title:'Cards with lounge access',headings:[],text:'Airport lounge access for travelers',links:[]},
    {url:'https://example.test/already',title:'Airport lounge access',links:[{url:target.url+'#section'}]},
    {url:'https://other.test/page',title:'Airport lounge access',links:[]},
    {url:'https://example.test/unrelated',title:'Garden watering',text:'Vegetables and soil',links:[]}
  ];
  const r=suggestInternalLinks({pages},target);
  assert.equal(r.length,1);assert.equal(r[0].url,'https://example.test/cards');assert.match(r[0].evidence,/Shared topic terms/);assert.equal(r[0].anchor,target.title);
});

test('source comparison includes all native heading levels on both sides',async t=>{
  const h=harness(t,{'/page':{body:html('Static','<h4>Details</h4><nav><h2>Navigation</h2></nav>')}});
  const r=await compareSource('https://example.test/page',{title:'Static',headings:[{text:'Static'},{text:'Details'},{text:'Navigation',inContent:false}],meta:[],jsonld:[]},h);
  assert.equal(r.fields.find(f=>f.field==='Headings').changed,false);
});
test('cancelled crawl retains completed pages and stops fetching queued pages',async t=>{
  const controller=new AbortController();
  const h=harness(t,{'/robots.txt':{body:''},'/':{body:html('Home','<a href="/next">Next</a>')},'/next':{body:html('Next')}});
  const r=await scanSite('https://example.test/',{...h,signal:controller.signal,onProgress:()=>controller.abort()});
  assert.equal(r.state,'stopped');assert.equal(r.checked,1);assert.equal(h.calls.length,2);
});
