const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const {analyzeAnswers, checkSchemaConsistency} = require('../frog-content-tools.js');
const source = fs.readFileSync(require.resolve('../frog-content-tools.js'),'utf8');

function page(html) {
  const dom = new JSDOM(html,{url:'https://example.com/guide',runScripts:'outside-only',pretendToBeVisual:true});
  dom.window.eval(source);
  return dom;
}

test('visible context excludes navigation, hidden content, private form values, and closed disclosures', t => {
  const dom = page(`<title>Travel guide</title><nav><p>Airport lounge prices $999</p></nav><main><h1>Airport lounges</h1><p>Access costs USD 29.99.</p><p style="display:none">Secret price $599</p><p aria-hidden="true">Hidden text</p><details><summary>More</summary><p>Closed detail answer</p></details><input value="private value"><textarea>private draft</textarea><time datetime="2026-12-02">December 2, 2026</time><p>Also €1.299,95 and 12 GBP.</p></main>`);
  t.after(() => dom.window.close());
  const context = dom.window.FrogContentTools.collectPageContext();
  assert.match(context.mainText,/Access costs USD 29\.99/);
  assert.doesNotMatch(context.mainText,/999|599|Hidden text|Closed detail answer|private/);
  assert.equal(context.url,'https://example.com/guide');
  assert.deepEqual(Array.from(context.visiblePrices,p=>p.value),[29.99,1299.95,12]);
  assert.deepEqual(Array.from(context.visiblePrices,p=>p.currency),['USD','EUR','GBP']);
  assert.equal(context.visibleDates[0].value,'2026-12-02');
  assert.equal(context.passages[0].heading,'Airport lounges');
  assert.equal(context.headings[0].level,1);
});

test('collectPageContext works as a serialized dependency-free injection and bounds page text', t => {
  const dom = page(`<main><h1>Topic</h1><p>${'sample '.repeat(35000)}</p></main>`);
  t.after(() => dom.window.close());
  const serialized = dom.window.FrogContentTools.collectPageContext.toString();
  delete dom.window.FrogContentTools;
  const context = dom.window.eval(`(${serialized})()`);
  assert.equal(context.truncated,true);
  assert.ok(context.mainText.length <= 200000);
  assert.ok(context.passages[0].text.length <= 3000);
});

test('question coverage returns source evidence rather than fabricated answers', () => {
  const context = {passages:[
    {heading:'Entry and prices',text:'Airport lounge admission costs $35 per adult. Children enter free.'},
    {heading:'Airport lounge admission showers',text:'The restaurant serves breakfast each morning.'},
    {heading:'Showers',text:'A shower room is available to guests.'}
  ]};
  const result = analyzeAnswers(context,['What does airport lounge admission cost?','Are airport lounge showers available?','Does parking include electric charging?','How do I do that?']);
  assert.equal(result.results[0].state,'matched');
  assert.match(result.results[0].passages[0].text,/\$35/);
  assert.equal(result.results[1].state,'review');
  assert.equal(result.results[2].state,'missing');
  assert.equal(result.results[3].state,'missing');
  assert.equal(result.results[3].passages.length,0);
  assert.match(result.results[0].note,/does not establish/);
  assert.equal(result.results[0].passages.some(p=>p.text.includes('restaurant')),false);
});

test('question coverage treats markup as ordinary data and bounds questions', () => {
  const question = '<img src=x onerror=alert(1)> airport entry?';
  const result = analyzeAnswers({passages:[{text:'Airport entry requires a ticket.',heading:'Entry'}],truncated:true},[question,...Array(40).fill('Airport entry?')]);
  assert.equal(result.results[0].question,question);
  assert.equal(result.results.length,30);
  assert.match(result.limitations.join(' '),/omitted/);
});

test('schema comparisons resolve references across JSON-LD blocks and report external uncertainty separately', () => {
  const report = {url:'https://example.com/guide',jsonld:[
    {valid:true,data:{'@type':'Article',headline:'Airport lounges',author:{'@id':'#author'},publisher:{'@id':'#missing'},about:{'@id':'https://other.example/entity'}}},
    {valid:true,data:{'@id':'https://example.com/guide#author','@type':'Person',name:'A Writer'}}
  ]};
  const result = checkSchemaConsistency(report,{mainText:'Airport lounges are useful.'});
  assert.equal(result.findings.filter(f=>f.title==='Unresolved local schema reference').length,1);
  assert.match(result.findings.find(f=>f.title==='Unresolved local schema reference').evidence,/#missing/);
  assert.equal(result.findings.find(f=>f.title==='External schema reference').status,'info');
  assert.equal(result.findings.find(f=>f.title==='Structured headline and visible content').status,'pass');
  assert.equal(result.findings.some(f=>f.evidence.endsWith('#author')),false);
});

test('schema amount/date/name comparisons distinguish matching and review evidence', () => {
  const report = {url:'https://example.com/guide',jsonld:[{valid:true,data:{'@graph':[
    {'@type':'Product',name:'Airport pass',offers:{'@type':'Offer',price:'29.99',priceCurrency:'USD'}},
    {'@type':'Article',headline:'Invisible headline',datePublished:'2026-12-02',dateModified:'2026-12-03'},
    {'@type':'Offer',price:'29.99',priceCurrency:'EUR'}
  ]}}]};
  const result = checkSchemaConsistency(report,{mainText:'Airport pass for USD 29.99.',visiblePrices:[{value:29.99,currency:'USD',text:'USD 29.99'}],visibleDates:[{value:'2026-12-02',kind:'datePublished'}]});
  assert.equal(result.findings.find(f=>f.title==='Structured name and visible content').status,'pass');
  assert.equal(result.findings.find(f=>f.title==='Structured headline and visible content').status,'review');
  assert.equal(result.findings.find(f=>f.title==='Structured datePublished and visible dates').status,'pass');
  assert.equal(result.findings.find(f=>f.title==='Structured dateModified and visible dates').status,'review');
  const prices = result.findings.filter(f=>f.title==='Structured price and visible prices');
  assert.deepEqual(prices.map(f=>f.status),['pass','review']);
  assert.match(result.limitations.join(' '),/not full schema.org validation/);
});

test('schema missing/invalid blocks produce an honest empty state', () => {
  const result = checkSchemaConsistency({jsonld:[{valid:false,raw:'{bad'}]},{});
  assert.equal(result.findings.length,1);
  assert.equal(result.findings[0].status,'info');
  assert.match(result.findings[0].title,/No comparable/);
});

test('hidden machine date values alone do not establish visible date agreement', () => {
  const report = {url:'https://example.com/guide',jsonld:[{valid:true,data:{datePublished:'2026-12-02'}}]};
  const inspect = text => checkSchemaConsistency(report,{visibleDates:[{value:'2026-12-02',text,kind:'datePublished'}]}).findings[0];
  assert.equal(inspect('Updated').status,'review');
  assert.equal(inspect('December 1, 2026').status,'review');
  assert.equal(inspect('December 2, 2026').status,'pass');
});

test('a bare dollar sign cannot confirm a structured currency', () => {
  const result = checkSchemaConsistency({jsonld:[{valid:true,data:{price:'20',priceCurrency:'USD'}}]}, {visiblePrices:[{value:20,currency:'',symbol:'$',text:'$20'}]});
  assert.equal(result.findings[0].status,'review');
});

test('highlight injection targets affected elements without changing page styles and clears cleanly', t => {
  const dom = page(`<main style="color: red"><h1>Topic</h1><img id="missing" src="image.png"><img id="decorative" alt="" src="decoration.png"><img hidden src="hidden.png"></main>`);
  t.after(() => dom.window.close());
  const fn = dom.window.FrogContentTools.highlightFinding.toString();
  delete dom.window.FrogContentTools;
  const highlight = finding => dom.window.eval(`(${fn})(${JSON.stringify(finding)})`);
  const before = dom.window.document.querySelector('main').outerHTML;
  const result = highlight({title:'Image alternatives'});
  assert.equal(result.state,'highlighted');
  assert.equal(result.count,1);
  assert.equal(dom.window.document.querySelector('main').outerHTML,before);
  assert.equal(dom.window.document.querySelectorAll('[data-seo-geo-frog-highlight]').length,1);
  highlight({title:'Unknown finding'});
  assert.equal(dom.window.document.querySelectorAll('[data-seo-geo-frog-highlight]').length,0);
  assert.equal(highlight(null).state,'cleared');
});

test('highlights exclude named controls, decorative images, hidden nodes and unrelated headings', t => {
  const dom = page(`<nav><h1>Navigation</h1></nav><main><h1>Topic</h1><h3>Skipped</h3><h2>Fine</h2><a href="a"><img alt="Named link"></a><a href="b" aria-label="Named"></a><a href="c"></a><label for="named">Name</label><input id="named"><input id="unlabeled" placeholder="Email"><input type="submit"><button><svg><title>Close</title></svg></button><button></button><div id="repeat">First</div><div id="repeat">Second</div></main>`);
  t.after(() => dom.window.close());
  const highlight = dom.window.FrogContentTools.highlightFinding;
  assert.equal(highlight({title:'Primary heading (H1)'}).count,1);
  assert.equal(highlight({title:'Heading hierarchy'}).count,1);
  assert.equal(highlight({title:'Link labels'}).count,1);
  assert.equal(highlight({title:'Form field labels'}).count,1);
  assert.equal(highlight({title:'Button names'}).count,1);
  assert.equal(highlight({title:'Duplicate element IDs'}).count,2);
  highlight(null);
});

test('missing markup does not cause the whole body to be highlighted', t => {
  const dom = page('<div><p>No H1 or main landmark here.</p></div>');
  t.after(() => dom.window.close());
  assert.equal(dom.window.FrogContentTools.highlightFinding({title:'Primary heading (H1)'}).state,'not-found');
  assert.equal(dom.window.FrogContentTools.highlightFinding({title:'Semantic main landmark'}).count,0);
  assert.equal(dom.window.document.querySelector('[data-seo-geo-frog-highlight]'),null);
});
