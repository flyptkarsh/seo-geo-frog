const {test} = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const fs = require('node:fs');
const path = require('node:path');

function scanner(t, pages) {
  const w = new JSDOM('', {runScripts: 'outside-only'}).window;
  t.after(() => w.close());
  const calls = [];
  w.AbortController = AbortController;
  w.TextDecoder = TextDecoder;
  w.fetch = async (url, options) => {
    calls.push({url, options});
    const file = pages[new URL(url).pathname];
    if (typeof file === 'function') return file(options);
    return new Response(file?.body || '', {
      status: file?.status || (file ? 200 : 404),
      headers: {'content-type': file?.type || 'text/html'}
    });
  };
  w.eval(fs.readFileSync(path.join(__dirname, '../site-files.js'), 'utf8'));
  return {scan: (url, options) => w.scanInternalBacklinks(url, options), calls};
}

test('internal backlink scan follows same-origin HTML and matches exact targets with fragment removal', async t => {
  const {scan, calls} = scanner(t, {
    '/': {body: '<a href="/about">About</a><a href="/query?sort=next">Query</a><a href="https://outside.test/a">External</a><a href="/document.pdf">PDF</a>'},
    '/target': {body: '<a href="#self">Self link</a>'},
    '/about': {body: '<title>About the team</title><base href="/guides/"><a href="../target#intro" rel="nofollow">Read the guide</a><a href="../target"> <img alt="Guide"> </a><a href="../target?different=1">Other target</a><a href="../target/">Trailing slash</a>'}
  });
  const result = await scan('https://example.com/target');
  assert.equal(result.state, 'complete');
  assert.equal(result.checked, 3);
  assert.equal(result.sources.length, 1);
  assert.equal(result.linkCount, 2);
  assert.equal(result.sources[0].url, 'https://example.com/about');
  assert.equal(result.sources[0].links[0].text, 'Read the guide');
  assert.equal(result.sources[0].links[0].rel, 'nofollow');
  assert.equal(result.sources[0].links[1].text, 'Guide');
  assert.ok(calls.every(call => new URL(call.url).origin === 'https://example.com'));
  assert.ok(!calls.some(call => /query|document\.pdf/.test(call.url)));
  assert.ok(calls.every(call => call.options.credentials === 'omit' && call.options.redirect === 'manual' && call.options.referrerPolicy === 'no-referrer'));
});

test('scan uses sitemap seeds and honors wildcard robots rules with longest allow matches', async t => {
  const {scan, calls} = scanner(t, {
    '/': {body: '<a href="/private/closed">Closed</a><a href="/private/open">Open</a><a href="/blocked">Blocked</a>'},
    '/target': {body: '<h1>Target</h1>'},
    '/private/open': {body: '<a href="/target">Allowed source</a>'},
    '/from-map': {body: '<a href="/target">Sitemap source</a>'},
    '/redirect': {status: 302},
    '/api': {body: '{}', type: 'application/json'}
  });
  const result = await scan('https://example.com/target', {siteFiles: {
    robots: {text: 'User-agent: otherbot\nDisallow: /\nUser-agent: *\nDisallow: /private/*\nAllow: /private/open$\nDisallow: /blocked'},
    sitemaps: [{url: 'https://example.com/sitemap.xml', text: '<urlset><url><loc>https://example.com/from-map</loc></url><url><loc>https://outside.test/source</loc></url><url><loc>https://example.com/redirect</loc></url><url><loc>https://example.com/api</loc></url></urlset>'}]
  }});
  assert.equal(result.sources.length, 2);
  assert.equal(result.skipped, 2);
  assert.ok(!calls.some(call => /\/private\/closed|\/blocked|outside.test/.test(call.url)));
  assert.ok(result.failures.some(file => file.state.includes('Redirect not followed')));
  assert.ok(result.failures.some(file => file.state === 'Non-HTML response'));
});

test('scan stops on denied robots access and bounds page fetches', async t => {
  const denied = scanner(t, {'/robots.txt': {status: 403}});
  assert.equal((await denied.scan('https://example.com/target')).state, 'unavailable');
  assert.equal(denied.calls.length, 1);
  const pages = {'/': {body: Array.from({length: 30}, (_, i) => `<a href="/p${i}">Page</a>`).join('')}};
  for (let i = 0; i < 30; i++) pages['/p' + i] = {body: '<a href="/target">Target</a>'};
  const bounded = scanner(t, pages);
  const result = await bounded.scan('https://example.com/target');
  assert.equal(result.state, 'limited');
  assert.equal(result.attempted, 25);
  assert.equal(bounded.calls.length, 26);
});

test('stopping a scan aborts its current request and prevents more requests', async t => {
  let started;
  const waiting = new Promise(resolve => { started = resolve; });
  const {scan, calls} = scanner(t, {
    '/': options => new Promise((resolve, reject) => {
      started();
      options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), {once: true});
    })
  });
  const controller = new AbortController();
  const pending = scan('https://example.com/target', {signal: controller.signal});
  await waiting;
  controller.abort();
  const result = await pending;
  assert.equal(result.state, 'stopped');
  assert.equal(result.checked, 0);
  assert.equal(calls.length, 2);
});
