const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');

const root = path.resolve(__dirname,'..');
const read = name => fs.readFileSync(path.join(root,name),'utf8');
const tick = () => new Promise(resolve => setTimeout(resolve,3));
function deferred() { let resolve; const promise = new Promise(done => { resolve = done; }); return {promise,resolve}; }
async function until(predicate, message = 'UI did not settle') {
  for (let count = 0; count < 150; count++) { if (predicate()) return; await tick(); }
  assert.fail(message);
}
function fixture(url = 'https://example.com/guide', title = 'Airport lounge guide') {
  const dom = new JSDOM(`<title>${title}</title><meta name="description" content="Airport lounge access and admission prices"><main><h1>${title}</h1><p>Airport lounge admission costs USD 35.</p><img src="/lounge.png"></main>`, {url,runScripts:'outside-only'});
  dom.window.eval(read('audit.js'));
  const report = dom.window.auditPage(); dom.window.close(); return report;
}
function visibility(question = 'Which airport lounge is best?', domain = 'example.com') {
  return {version:1,kind:'frog-visibility',observations:[{
    source:'Consumer observation',provider:'Manual search',model:'Unknown',observedBy:'Claimed verified source',
    question,answer:'rival.test has airport lounge information.',brandDomain:domain,competitors:['rival.test'],
    observedAt:'2026-12-02T12:00:00Z',citations:[{url:'https://rival.test/guide',title:'Rival guide'}]
  }]};
}
async function panel(t, {oauthClientId} = {}) {
  const w = new JSDOM(read('popup.html'),{url:'https://extension.test',runScripts:'outside-only',pretendToBeVisual:true}).window;
  t.after(() => w.close());
  const state = {tab:{id:1,windowId:1,url:'https://example.com/guide'},result:fixture(),data:{},requests:[],permissions:[],highlights:[],identityCalls:0,removedTokens:[],errors:[]};
  w.addEventListener('error',event => state.errors.push(event.error || event.message));
  w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder;
  w.fetch = async (value, options = {}) => {
    const url = String(value); state.requests.push({url,options});
    if (url.startsWith('https://searchconsole.googleapis.com/')) return new Response(JSON.stringify({inspectionResult:{indexStatusResult:{coverageState:'Indexed'},inspectionResultLink:'https://search.google.com/search-console/inspect'}}),{headers:{'content-type':'application/json'}});
    if (url.endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /\n',{headers:{'content-type':'text/plain'}});
    if (/\/sitemap(?:_index)?\.xml$/.test(url)) return new Response('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://example.com/guide</loc></url></urlset>',{headers:{'content-type':'application/xml'}});
    if (url.endsWith('/llms.txt')) return new Response('# Example guide\n',{headers:{'content-type':'text/plain'}});
    return new Response('<title>Public guide</title><main><h1>Airport lounge guide</h1><p>Airport lounge admission costs USD 35.</p></main>',{headers:{'content-type':'text/html'}});
  };
  w.chrome = {
    runtime:{getManifest:() => ({...JSON.parse(read('manifest.json')),...(oauthClientId ? {oauth2:{client_id:oauthClientId}} : {})})},
    action:Object.fromEntries(['setBadgeText','setBadgeBackgroundColor','setBadgeTextColor','setTitle'].map(method => [method,async () => {}])),
    storage:{local:{get:async key => ({[key]:structuredClone(state.data[key])}),set:async values => {Object.assign(state.data,structuredClone(values));}}},
    permissions:{request:async details => {state.permissions.push(details); return state.permission ? state.permission(details) : true;}},
    identity:{getAuthToken:async () => {state.identityCalls++; return state.auth ? state.auth() : {token:'fixture-token'};},removeCachedAuthToken:async ({token}) => {state.removedTokens.push(token);}},
    tabs:{query:async () => [{...state.tab}],onUpdated:{addListener:listener => {state.updated = listener;}},onActivated:{addListener:listener => {state.activated = listener;}}},
    scripting:{executeScript:async options => {
      if (options.func.name === 'auditPage') return [{result:structuredClone(state.result)}];
      if (options.func.name === 'collectDiagnostics') throw new Error('Runtime unavailable in synthetic fixture');
      if (options.func.name === 'collectPageContext') return [{result:{url:state.tab.url,title:state.result.title,mainText:'Airport lounge admission costs USD 35.',passages:[{text:'Airport lounge admission costs USD 35.',heading:'Admission'}],visiblePrices:[{value:35,currency:'USD',text:'USD 35'}],visibleDates:[]}}];
      if (options.func.name === 'highlightFinding') {state.highlights.push(options.args[0]); return [{result:{state:options.args[0] ? 'highlighted' : 'cleared',count:1,message:options.args[0] ? 'One element outlined.' : 'Page highlights cleared.'}}];}
      throw new Error(`Unexpected injected function ${options.func.name}`);
    }}
  };
  const files = ['audit','diagnostics','grades','prompt','summary','icons','social','learn','site-files','frog-history','frog-site-tools','frog-content-tools','frog-connections','frog-workspace','popup'];
  for (const file of files) w.eval(read(`${file}.js`));
  const $ = id => w.document.getElementById(id);
  await until(() => !$('results').hidden && $('workspace-page').textContent === state.tab.url);
  await tick();
  async function navigate(url = 'https://example.com/new-guide') {
    state.updated(1,{status:'loading'},{status:'loading'});
    state.tab.url = url; state.result = fixture(url,'Newest airport guide');
    $('rerun').click();
    await until(() => !$('results').hidden && $('workspace-page').textContent === url);
  }
  return {w,state,$,navigate};
}

test('workspace exposes exactly one of nine tool modes and finding highlights dispatch safely', async t => {
  const {w,state,$} = await panel(t);
  $('tab-optimize').click(); assert.equal($('panel-optimize').hidden,false);
  const modes = [...$('workspace-tool').options].map(option => option.value);
  assert.equal(modes.length,9);
  for (const mode of modes) {
    $('workspace-tool').value = mode; $('workspace-tool').dispatchEvent(new w.Event('change'));
    assert.deepEqual([...w.document.querySelectorAll('[data-workspace]')].filter(area => !area.hidden).map(area => area.dataset.workspace),[mode]);
  }
  $('tab-seo').click();
  const control = w.document.querySelector('.workspace-highlight'); assert.ok(control);
  control.querySelector('button').click(); await until(() => state.highlights.length === 1);
  assert.equal(typeof state.highlights[0].title,'string');
  control.querySelectorAll('button')[1].click(); await until(() => state.highlights.length === 2);
  assert.equal(state.highlights[1],null);
  assert.equal(state.errors.length,0);
});

test('saving a baseline and reauditing distinguishes fixed, new and unmeasured findings', async t => {
  const {state,$} = await panel(t);
  state.result.checks.push({group:'Content',title:'Synthetic baseline-only issue',status:'review',evidence:'This baseline check will no longer be measured',advice:'Review this fixture'});
  $('rerun').click(); await until(() => !$('results').hidden && !$('rerun').disabled);
  $('history-save').click(); await until(() => state.data.frogWorkspaceV1?.audits.length === 1);
  await until(() => !$('history-compare').disabled);
  const saved = structuredClone(state.data.frogWorkspaceV1.audits[0]);
  const missing = state.result.checks.find(check => check.title === 'Image alternatives'); assert.equal(missing.status,'review'); missing.status = 'pass';
  state.result.checks.push({group:'Content',title:'Synthetic new issue',status:'issue',evidence:'A new issue',advice:'Review this fixture'});
  state.result.checks = state.result.checks.filter(check => check.title !== 'Synthetic baseline-only issue');
  $('rerun').click(); await until(() => !$('results').hidden && !$('history-compare').disabled);
  $('history-compare').click(); await until(() => $('history-results').textContent.includes('Fixed · Image alternatives'));
  assert.match($('history-results').textContent,/New · Synthetic new issue/);
  assert.match($('history-results').textContent,/No longer measured · Synthetic baseline-only issue/);
  assert.equal(state.data.frogWorkspaceV1.audits.length,1);
  assert.deepEqual(state.data.frogWorkspaceV1.audits[0],saved);
});

for (const [name,button,method,host,result] of [
  ['crawler policy','access-start','inspectAccess','access-results',{state:'complete',httpStatus:200,agents:[{agent:'StaleBot',allowed:true,purpose:'Stale policy'}]}],
  ['HTML comparison','source-start','compareSource','source-results',{state:'complete',fields:[{field:'Stale title',changed:true,source:'old',rendered:'new'}]}],
  ['site scan','crawl-start','scanSite','crawl-results',{state:'complete',checked:1,attempted:1,findings:[{title:'Stale scan finding',evidence:'Old page'}]}]
]) test(`navigation cancels a pending ${name} without overwriting the next page`, async t => {
  const {w,state,$,navigate} = await panel(t), pending = deferred(); let signal,progress;
  w.FrogSiteTools[method] = async (...args) => {const options = args.at(-1); signal = options.signal; progress = options.onProgress; return pending.promise;};
  $(button).click(); await until(() => signal);
  await navigate(); assert.equal(signal.aborted,true);
  progress?.({checked:999}); pending.resolve(result); await tick(); await tick();
  assert.equal($(host).textContent,'');
  assert.doesNotMatch($('workspace-status').textContent,/Stale|999/);
  assert.equal($('workspace-page').textContent,state.tab.url);
  assert.equal($('crawl-start').disabled,false);
});

test('stock Google sign-in explains setup before requesting permissions or identity access', async t => {
  const {state,$} = await panel(t);
  $('console-connect').click(); await tick();
  assert.equal(state.permissions.length,0);
  assert.equal(state.identityCalls,0);
  assert.match($('workspace-status').textContent,/OAuth client ID/);
  assert.match($('workspace-status').textContent,/short-lived access token/i);
  assert.equal($('console-inspect').disabled,false);
});

test('a permission grant resolving after navigation cannot start old-page Google sign-in', async t => {
  const {state,$,navigate} = await panel(t,{oauthClientId:'fixture.apps.googleusercontent.com'}), permission = deferred();
  state.permission = () => permission.promise;
  $('console-connect').click(); await until(() => state.permissions.length === 1);
  assert.equal(state.identityCalls,0);
  await navigate(); permission.resolve(true); await tick(); await tick();
  assert.equal(state.identityCalls,0);
  assert.equal($('workspace-status').textContent,'');
});

test('a late API permission grant cannot erase observations imported on the next page', async t => {
  const {state,$,navigate} = await panel(t), permission = deferred();
  state.permission = () => permission.promise;
  $('visibility-questions').value = 'Old question'; $('visibility-key').value = 'session-key';
  $('visibility-run').click(); await until(() => state.permissions.length === 1);
  await navigate();
  $('visibility-import').value = JSON.stringify(visibility('New page observation'));
  $('visibility-import-button').click(); assert.match($('visibility-results').textContent,/New page observation/);
  permission.resolve(true); await tick(); await tick();
  assert.match($('visibility-results').textContent,/New page observation/);
  assert.equal(state.requests.filter(request => request.url.startsWith('https://api.openai.com/')).length,0);
});

test('disconnecting during Google sign-in discards the token returned later', async t => {
  const {state,$} = await panel(t,{oauthClientId:'fixture.apps.googleusercontent.com'}), auth = deferred(); state.auth = () => auth.promise;
  $('console-connect').click(); await until(() => state.identityCalls === 1);
  $('console-disconnect').click(); auth.resolve({token:'late-session-token'});
  await until(() => state.removedTokens.includes('late-session-token'));
  await until(() => !$('console-inspect').disabled);
  $('console-inspect').click(); await until(() => /access token/.test($('workspace-status').textContent));
  assert.equal(state.requests.filter(request => request.url.startsWith('https://searchconsole.googleapis.com/')).length,0);
  assert.equal($('console-token').value,'');
});

test('import, save, load and export preserve competitors and unverified observation provenance', async t => {
  const {w,state,$,navigate} = await panel(t);
  $('visibility-import').value = JSON.stringify(visibility()); $('visibility-import-button').click();
  assert.match($('visibility-results').textContent,/Recorded by: User import/);
  assert.match($('visibility-results').textContent,/not independently verified/);
  $('visibility-save').click(); await until(() => state.data.frogWorkspaceV1?.visibility.length === 1);
  const saved = state.data.frogWorkspaceV1.visibility[0];
  assert.deepEqual(saved.competitors,['rival.test']); assert.equal(saved.source,'Consumer observation'); assert.equal(saved.observedBy,'User import');
  assert.equal(saved.mentions.find(item => item.domain === 'rival.test').cited,true);
  await navigate('https://example.com/other');
  assert.equal($('visibility-results').textContent,'');
  $('visibility-load').click(); await until(() => $('visibility-results').textContent.includes('Which airport lounge is best?'));
  assert.match($('visibility-results').textContent,/not independently verified/);
  assert.equal($('visibility-questions').value,'Which airport lounge is best?');
  w.URL.createObjectURL = blob => {state.exportBlob = blob; return 'blob:fixture';}; w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function () {state.download = this.download;};
  $('visibility-export').click(); await until(() => state.exportBlob);
  const text = await new Promise((resolve,reject) => {const reader = new w.FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsText(state.exportBlob);});
  const exported = JSON.parse(text);
  assert.equal(state.download,'frog-visibility.json'); assert.equal(exported.kind,'frog-visibility');
  assert.deepEqual(exported.observations[0].competitors,['rival.test']); assert.equal(exported.observations[0].observedBy,'User import');
  assert.match(exported.observations[0].note,/not independently verified/);
  assert.equal(text.includes('session-key'),false);
});

test('a pending visibility load cannot replace a newer import and loading is disabled during API work', async t => {
  const {w,state,$} = await panel(t);
  $('visibility-import').value = JSON.stringify(visibility('Older saved observation')); $('visibility-import-button').click();
  $('visibility-save').click(); await until(() => state.data.frogWorkspaceV1?.visibility.length === 1);
  const saved = structuredClone(state.data.frogWorkspaceV1);
  const pendingRead = deferred(), originalGet = w.chrome.storage.local.get;
  let reads = 0;
  w.chrome.storage.local.get = async key => {reads++; return reads === 1 ? pendingRead.promise : originalGet(key);};
  $('visibility-load').click(); await until(() => reads === 1);
  $('visibility-import').value = JSON.stringify(visibility('Newer imported observation')); $('visibility-import-button').click();
  assert.match($('visibility-results').textContent,/Newer imported observation/);
  pendingRead.resolve({frogWorkspaceV1:saved}); await tick(); await tick();
  assert.match($('visibility-results').textContent,/Newer imported observation/);
  assert.doesNotMatch($('visibility-results').textContent,/Older saved observation/);

  const api = deferred(); let options;
  w.FrogConnections.runVisibilityTest = async value => {options = value; return api.promise;};
  $('visibility-questions').value = 'Fresh API question'; $('visibility-key').value = 'session-only-key';
  $('visibility-run').click(); await until(() => options);
  assert.equal($('visibility-load').disabled,true);
  const priorReads = reads; $('visibility-load').click(); await tick(); assert.equal(reads,priorReads);
  const observation = {...w.FrogConnections.importVisibilityResults(visibility('Fresh API observation')).observations[0],source:'API test',observedBy:'Fixture API',status:'complete'};
  options.onProgress({completed:1,total:1,observation}); api.resolve({observations:[observation]});
  await until(() => !$('visibility-load').disabled);
  assert.match($('visibility-results').textContent,/Fresh API observation/);
  assert.doesNotMatch($('visibility-results').textContent,/Older saved observation/);
});

test('workspace renders untrusted values as text and rejects unsafe result links', async t => {
  const {w,$} = await panel(t), attack = '<img src=x onerror=alert(1)>';
  w.FrogSiteTools.scanSite = async () => ({state:'complete',checked:1,attempted:1,findings:[{title:attack,evidence:'<script>attack()</script>',urls:['javascript:alert(1)','https://user:secret@example.com/','https://example.com/safe']}],notes:[]});
  $('crawl-start').click(); await until(() => $('crawl-results').textContent.includes(attack));
  assert.equal($('crawl-results').querySelector('img,script'),null);
  assert.deepEqual([...$('crawl-results').querySelectorAll('a')].map(a => a.href),['https://example.com/safe']);
  const payload = visibility(); payload.observations[0].question = attack; payload.observations[0].answer = '<svg onload=alert(1)>rival.test</svg>'; payload.observations[0].citations[0].title = attack;
  $('visibility-import').value = JSON.stringify(payload); $('visibility-import-button').click();
  assert.match($('visibility-results').textContent,/<img/); assert.equal($('visibility-results').querySelector('img,svg,script'),null);
  for (const link of $('visibility-results').querySelectorAll('a')) {assert.equal(link.target,'_blank');assert.equal(link.rel,'noopener noreferrer');}
  payload.observations[0].citations[0].url = 'javascript:alert(1)'; $('visibility-import').value = JSON.stringify(payload); $('visibility-import-button').click();
  assert.match($('workspace-status').textContent,/HTTP or HTTPS/);
  assert.equal($('visibility-results').querySelector('a[href^="javascript:"]'),null);
});
