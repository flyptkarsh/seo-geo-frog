const {test}=require('node:test');
const assert=require('node:assert/strict');
const F=require('../frog-connections.js');
const json=(payload,status=200,headers={})=>new Response(JSON.stringify(payload),{status,headers:{'content-type':'application/json',...headers}});
const answerResponse=(text='See example.com and competitor.example.',citations=[{type:'url_citation',url:'https://example.com/guide',title:'Guide',start_index:4,end_index:15}])=>({model:'test-model',status:'completed',output:[{type:'web_search_call'},{type:'message',role:'assistant',content:[{type:'output_text',text,annotations:citations}]}]});

test('Search Console enforces exact prefix and domain boundaries before sending credentials',async()=>{
 let calls=0;const fetchImpl=async()=>{calls++;return json({});};
 const options={siteUrl:'sc-domain:example.com',accessToken:'secret',fetchImpl};
 await assert.rejects(F.inspectUrl({...options,url:'https://example.com.attacker.test/'}),/outside/);
 await assert.rejects(F.inspectUrl({...options,url:'https://notexample.com/'}),/outside/);
 await assert.rejects(F.inspectUrl({...options,url:'https://user:secret@example.com/'}),/regular HTTP/);
 await assert.rejects(F.inspectUrl({...options,siteUrl:'https://example.com/a/',url:'https://example.com/ab/'}),/outside/);
 await assert.rejects(F.inspectUrl({...options,siteUrl:'https://example.com/',url:'http://example.com/'}),/outside/);
 assert.equal(calls,0);
 assert.equal(F.propertyForURL('https://sub.example.com/path#x','sc-domain:example.com').url,'https://sub.example.com/path');
 assert.equal(F.propertyForURL('https://example.com/a/b','https://example.com/a/').siteUrl,'https://example.com/a/');
});

test('Search Console sends only readonly inspection payload to fixed endpoint and returns indexed state',async()=>{
 let request;
 const result=await F.inspectUrl({url:'https://example.com/a',siteUrl:'sc-domain:example.com',accessToken:'secret',fetchImpl:async(url,options)=>{request={url,options};return json({inspectionResult:{inspectionResultLink:'https://search.google.com/search-console/inspect?id=1',indexStatusResult:{verdict:'PASS',googleCanonical:'https://example.com/a',lastCrawlTime:'2026-12-01T12:00:00Z',referringUrls:['javascript:alert(1)','https://example.com/'],unknown:'ignored'},secret:'should not propagate'}});}});
 assert.equal(request.url,'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect');
 assert.deepEqual(JSON.parse(request.options.body),{inspectionUrl:'https://example.com/a',siteUrl:'sc-domain:example.com',languageCode:'en-US'});
 assert.equal(request.options.headers.Authorization,'Bearer secret');assert.equal(request.options.credentials,'omit');assert.equal(request.options.redirect,'error');
 assert.equal(result.indexedVersion,true);assert.equal(result.indexStatus.verdict,'PASS');assert.equal(result.indexStatus.unknown,undefined);assert.deepEqual(result.indexStatus.referringUrls,['https://example.com/']);assert.doesNotMatch(JSON.stringify(result),/secret/);
});

test('Google connection uses configured extension client and denies missing scopes',async()=>{
 let requested;
 const chromeApi={runtime:{getManifest:()=>({oauth2:{client_id:'123-test.apps.googleusercontent.com'}})},identity:{getAuthToken:async options=>{requested=options;return {token:'session-only',grantedScopes:[F.SEARCH_SCOPE]};}}};
 const result=await F.connectSearchConsole({chromeApi});assert.equal(result.accessToken,'session-only');assert.equal(requested.interactive,true);assert.deepEqual(requested.scopes,[F.SEARCH_SCOPE]);
 await assert.rejects(F.connectSearchConsole({chromeApi:{runtime:{getManifest:()=>({})}}}),/OAuth client ID/);
 chromeApi.identity.getAuthToken=async()=>({token:'session-only',grantedScopes:[]});await assert.rejects(F.connectSearchConsole({chromeApi}),/did not grant/);
 let removed;chromeApi.identity.removeCachedAuthToken=async value=>{removed=value;};await F.disconnectSearchConsole('session-only',{chromeApi});assert.deepEqual(removed,{token:'session-only'});
});

test('credential errors, provider bodies and fetch error messages never expose secrets',async()=>{
 for(const status of [401,403,429,500]) {
  await assert.rejects(F.inspectUrl({url:'https://example.com/',siteUrl:'sc-domain:example.com',accessToken:'super-secret',fetchImpl:async()=>json({error:{message:'super-secret'}},status)}),error=>!error.message.includes('super-secret') && /Search Console/.test(error.message));
 }
 await assert.rejects(F.inspectUrl({url:'https://example.com/',siteUrl:'sc-domain:example.com',accessToken:'super-secret',fetchImpl:async()=>{throw new Error('super-secret');}}),error=>!error.message.includes('super-secret'));
 await assert.rejects(F.inspectUrl({url:'https://example.com/',siteUrl:'sc-domain:example.com',accessToken:'bad\nAuthorization: leaked'}),/valid/);
});

test('visibility tests send unbiased questions only and parse actual citation annotations',async()=>{
 const requests=[],progress=[];
 const result=await F.runVisibilityTest({questions:['What is useful?','How do I compare?'],brandDomain:'example.com',competitors:['competitor.example'],apiKey:'api-secret',fetchImpl:async(url,options)=>{requests.push({url,options});return json(answerResponse());},onProgress:p=>progress.push(p)});
 assert.equal(requests.length,2);assert.equal(result.observations.length,2);assert.equal(progress[0].completed,1);
 const body=JSON.parse(requests[0].options.body);assert.equal(body.input,'What is useful?');assert.equal(body.store,false);assert.deepEqual(body.tools,[{type:'web_search'}]);assert.deepEqual(body.tool_choice,{type:'web_search'});assert.doesNotMatch(body.input+body.instructions,/example.com|competitor/);assert.equal(requests[0].url,'https://api.openai.com/v1/responses');
 const observed=result.observations[0];assert.equal(observed.source,'API test');assert.equal(observed.provider,'OpenAI');assert.equal(observed.searched,true);assert.equal(observed.citations[0].url,'https://example.com/guide');assert.deepEqual(observed.mentions,[{domain:'example.com',mentioned:true,cited:true,citationCount:1},{domain:'competitor.example',mentioned:true,cited:false,citationCount:0}]);assert.doesNotMatch(JSON.stringify(result),/api-secret/);
});

test('citation tracking distinguishes exact domains, omits unsafe links and never treats Markdown URLs as evidence',()=>{
 const response=answerResponse('example.com.attacker.test has [link](https://example.com/).',[
  {type:'url_citation',url:'javascript:alert(1)'},{type:'url_citation',url:'https://example.com.attacker.test/a'},
  {type:'url_citation',url:'https://user:pass@example.com/a'},{type:'url_citation',url:'https://sub.competitor.example/a'}
 ]);
 const result=F.responseObservation(response,{question:'Question',model:'x',brandDomain:'example.com',competitors:['competitor.example']});
 assert.equal(result.citations.length,2);assert.equal(result.mentions[0].cited,false);assert.equal(result.mentions[1].cited,true);
 const withoutAnnotations=F.responseObservation(answerResponse('[link](https://example.com/)',[]),{question:'Q',model:'x',brandDomain:'example.com',competitors:[]});assert.equal(withoutAnnotations.citations.length,0);
 const domainOnly=F.responseObservation(answerResponse('example.com.attacker.test',[]),{question:'Q',model:'x',brandDomain:'example.com',competitors:[]});assert.equal(domainOnly.mentions[0].mentioned,false);
});

test('batch validation and pre-aborted runs avoid network requests; partial progress is retained by caller',async()=>{
 let calls=0;const fetchImpl=async()=>{calls++;return calls===1?json(answerResponse()):json({},429);};
 await assert.rejects(F.runVisibilityTest({questions:['1','2','3','4','5','6'],brandDomain:'example.com',apiKey:'x',fetchImpl}),/one and five/);
 const controller=new AbortController();controller.abort();await assert.rejects(F.runVisibilityTest({questions:['Q'],brandDomain:'example.com',apiKey:'x',fetchImpl,signal:controller.signal}),/canceled/);assert.equal(calls,0);
 const retained=[];await assert.rejects(F.runVisibilityTest({questions:['Q1','Q2'],brandDomain:'example.com',apiKey:'x',fetchImpl,onProgress:p=>retained.push(p.observation)}),/rate limit/);assert.equal(retained.length,1);assert.equal(retained[0].question,'Q1');
});

test('response size limits stop oversized provider content',async()=>{
 await assert.rejects(F.inspectUrl({url:'https://example.com/',siteUrl:'sc-domain:example.com',accessToken:'x',fetchImpl:async()=>json({},200,{'content-length':String(3*1024*1024)})}),/size limit/);
 await assert.rejects(F.inspectUrl({url:'https://example.com/',siteUrl:'sc-domain:example.com',accessToken:'x',fetchImpl:async()=>json({data:'x'.repeat(2*1024*1024)})}),/size limit/);
});

test('versioned visibility import strips credentials and supplied metrics while preserving source distinction',()=>{
 const input={version:1,kind:'frog-visibility',observations:[{source:'Consumer observation',provider:'ChatGPT',model:'unspecified',question:'Question',brandDomain:'example.com',competitors:['competitor.example'],observedAt:'2026-12-02T12:00:00Z',answer:'Example answer',citations:[{url:'https://example.com/source',title:'Source'}],apiKey:'do-not-import',mentions:[{domain:'example.com',cited:false}]}]};
 const result=F.importVisibilityResults(JSON.stringify(input));assert.equal(result.observations[0].source,'Consumer observation');assert.equal(result.observations[0].observedBy,'User import');assert.equal(result.observations[0].mentions[0].cited,true);assert.doesNotMatch(JSON.stringify(result),/do-not-import/);
 const bad=structuredClone(input);bad.observations[0].citations[0].url='javascript:alert(1)';assert.throws(()=>F.importVisibilityResults(bad),/HTTP or HTTPS/);
 assert.throws(()=>F.importVisibilityResults({version:2,observations:[]}),/version 1/);
 const invalid=structuredClone(input);invalid.observations[0].source='Verified rank';assert.throws(()=>F.importVisibilityResults(invalid),/source/);
});
