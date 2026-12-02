/* Optional, user-started connections. No credentials or results are persisted here. */
(function(root) {
  'use strict';
  const SEARCH_SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';
  const DEFAULT_MODEL = 'gpt-6.2-astra';
  const endpoints = Object.freeze({inspection:'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',responses:'https://api.openai.com/v1/responses'});
  const expectedPermissions = Object.freeze({google:{permissions:['identity'],origins:['https://searchconsole.googleapis.com/*']},openai:{origins:['https://api.openai.com/*']}});
  const bounded = (value,max=1000) => typeof value === 'string' ? value.slice(0,max) : '';
  function webURL(value) {
    try { const url=new URL(value); return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url : null; } catch { return null; }
  }
  function domain(value) {
    const input=bounded(value,500).trim();
    const url=webURL(input.includes('://')?input:`https://${input}`);
    if(!url || !url.hostname || url.port || (url.pathname!=='/' && !input.includes('://'))) throw new Error('Enter a valid domain, such as example.com.');
    return url.hostname.toLowerCase().replace(/^www\./,'').replace(/\.$/,'');
  }
  function credential(value,label) {
    if(typeof value!=='string' || !value.trim() || value.length>8192 || /[\r\n]/.test(value)) throw new Error(`Enter a valid ${label}.`);
    return value.trim();
  }
  function propertyForURL(value,siteUrl) {
    const url=webURL(value);
    if(!url) throw new Error('Inspect a regular HTTP or HTTPS page URL.');
    const property=bounded(siteUrl,2000).trim();
    if(property.startsWith('sc-domain:')) {
      const host=domain(property.slice(10));
      if(property.slice(10).toLowerCase()!==host && property.slice(10).toLowerCase()!==`www.${host}`) throw new Error('Use the exact Search Console domain property, such as sc-domain:example.com.');
      const hostname=url.hostname.toLowerCase().replace(/\.$/,'');
      const requested=property.slice(10).toLowerCase();
      if(hostname!==requested && !hostname.endsWith(`.${requested}`)) throw new Error('The audited URL is outside this Search Console property.');
    } else {
      const prefix=webURL(property);
      if(!prefix || prefix.search || prefix.hash || !property.endsWith('/')) throw new Error('Enter an exact URL-prefix property ending in /, or sc-domain:example.com.');
      if(url.origin!==prefix.origin || !url.pathname.startsWith(prefix.pathname)) throw new Error('The audited URL is outside this Search Console property.');
    }
    url.hash='';
    return {url:url.href,siteUrl:property};
  }
  class ConnectionError extends Error {}
  async function requestJSON(endpoint,{token,body,signal,fetchImpl=root.fetch,timeoutMs=45000,maxBytes=2*1024*1024,service='Service'}={}) {
    if(!Object.values(endpoints).includes(endpoint)) throw new Error('Unsupported connection endpoint.');
    if(typeof fetchImpl!=='function') throw new Error('Network requests are unavailable.');
    const controller=new AbortController();
    const cancel=()=>controller.abort();
    if(signal?.aborted) throw new Error('Connection request canceled.');
    signal?.addEventListener('abort',cancel,{once:true});
    const timer=setTimeout(cancel,Math.min(Math.max(timeoutMs,1000),60000));
    try {
      const response=await fetchImpl(endpoint,{method:'POST',headers:{'Content-Type':'application/json','Authorization':`Bearer ${token}`},body:JSON.stringify(body),credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal});
      if(response.status===401) throw new ConnectionError(`${service} authorization expired or was rejected. Reconnect or enter a new credential.`);
      if(response.status===403) throw new ConnectionError(`${service} denied this request. Check account access, API enablement, and permissions.`);
      if(response.status===429) throw new ConnectionError(`${service} quota or rate limit reached. Try again later.`);
      if(!response.ok) throw new ConnectionError(`${service} request failed (HTTP ${Number(response.status)||'unknown'}).`);
      const declared=Number(response.headers?.get?.('content-length'));
      if(declared>maxBytes) throw new ConnectionError(`${service} response exceeded the size limit.`);
      let text='';
      if(response.body?.getReader) {
        const reader=response.body.getReader(); const decoder=new TextDecoder(); let size=0;
        try {
          while(true) { const part=await reader.read(); if(part.done) break; size+=part.value.byteLength; if(size>maxBytes) {await reader.cancel();throw new ConnectionError(`${service} response exceeded the size limit.`);} text+=decoder.decode(part.value,{stream:true}); }
          text+=decoder.decode();
        } finally { reader.releaseLock?.(); }
      } else {
        text=await response.text();
        if(new TextEncoder().encode(text).length>maxBytes) throw new ConnectionError(`${service} response exceeded the size limit.`);
      }
      try { return JSON.parse(text); } catch { throw new ConnectionError(`${service} returned an unreadable response.`); }
    } catch(error) {
      if(signal?.aborted) throw new Error('Connection request canceled.');
      if(controller.signal.aborted) throw new ConnectionError(`${service} request timed out.`);
      // Never surface server bodies or fetch errors; they may contain credentials.
      if(error instanceof ConnectionError) throw error;
      throw new ConnectionError(`${service} could not be reached. Check connectivity and extension site permissions.`);
    } finally { clearTimeout(timer);signal?.removeEventListener('abort',cancel); }
  }
  async function connectSearchConsole({chromeApi=root.chrome}={}) {
    const configured=chromeApi?.runtime?.getManifest?.().oauth2?.client_id;
    if(!configured || !/^[A-Za-z0-9._-]+\.apps\.googleusercontent\.com$/.test(configured)) throw new Error('Google sign-in needs this extension’s OAuth client ID configured in manifest.json. Follow docs/CONNECTIONS.md, or use a short-lived access token for this session.');
    if(!chromeApi?.identity?.getAuthToken) throw new Error('Allow the optional identity permission to sign in with Google.');
    let result;
    try { result=await chromeApi.identity.getAuthToken({interactive:true,scopes:[SEARCH_SCOPE],enableGranularPermissions:true}); }
    catch { throw new Error('Google sign-in did not finish. Check the extension OAuth setup and try again, or use a short-lived access token.'); }
    const token=typeof result==='string'?result:result?.token;
    if(!token || (Array.isArray(result?.grantedScopes) && !result.grantedScopes.includes(SEARCH_SCOPE))) throw new Error('Google did not grant read-only Search Console access.');
    return {accessToken:credential(token,'access token'),source:'Chrome identity',scope:SEARCH_SCOPE};
  }
  async function disconnectSearchConsole(accessToken,{chromeApi=root.chrome}={}) {
    if(accessToken && chromeApi?.identity?.removeCachedAuthToken) {
      try { await chromeApi.identity.removeCachedAuthToken({token:accessToken}); } catch { /* The caller still clears its session token. */ }
    }
  }
  async function inspectUrl({url,siteUrl,accessToken,signal,fetchImpl}={}) {
    const target=propertyForURL(url,siteUrl);
    const result=await requestJSON(endpoints.inspection,{token:credential(accessToken,'Search Console access token'),body:{inspectionUrl:target.url,siteUrl:target.siteUrl,languageCode:'en-US'},signal,fetchImpl,service:'Search Console',timeoutMs:20000});
    const inspection=result?.inspectionResult;
    if(!inspection || typeof inspection!=='object') throw new Error('Search Console returned no inspection result.');
    const status=inspection.indexStatusResult||{};
    const fields=['verdict','coverageState','robotsTxtState','indexingState','lastCrawlTime','pageFetchState','googleCanonical','userCanonical','crawledAs'];
    const indexStatus={}; for(const field of fields) if(typeof status[field]==='string') indexStatus[field]=bounded(status[field],2000);
    for(const field of ['sitemap','referringUrls']) if(Array.isArray(status[field])) indexStatus[field]=status[field].slice(0,25).map(value=>webURL(value)?.href).filter(Boolean);
    return {version:1,source:'Google Search Console',url:target.url,siteUrl:target.siteUrl,checkedAt:new Date().toISOString(),indexedVersion:true,indexStatus,inspectionResultLink:webURL(inspection.inspectionResultLink)?.href||'',note:'Google’s indexed version. This API does not run a live indexability test.'};
  }
  function normalizeQuestions(questions) {
    const items=typeof questions==='string'?questions.split(/\r?\n/):questions;
    if(!Array.isArray(items)) throw new Error('Enter one question per line.');
    const cleaned=[...new Set(items.map(item=>bounded(item,2000).trim()).filter(Boolean))];
    if(!cleaned.length || cleaned.length>5) throw new Error('Run between one and five questions at a time.');
    return cleaned;
  }
  function normalizeCompetitors(competitors=[]) {
    const items=typeof competitors==='string'?competitors.split(/[\n,]/):competitors;
    if(!Array.isArray(items) || items.length>10) throw new Error('Enter up to ten competitor domains.');
    return [...new Set(items.filter(item=>typeof item==='string'&&item.trim()).map(domain))];
  }
  function matchesDomain(url,host) { const found=webURL(url)?.hostname.toLowerCase().replace(/\.$/,'');return Boolean(found&&(found===host||found.endsWith(`.${host}`))); }
  function mentionsFor(answer,citations,brandDomain,competitors) {
    return [brandDomain,...competitors].filter(Boolean).map(host=>({domain:host,mentioned:new RegExp(`(^|[^a-z0-9.-])(?:[a-z0-9-]+\\.)*${host.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?=$|[^a-z0-9.-]|\\.(?=$|\\s|[),;!?:]))`,'i').test(answer),cited:citations.some(citation=>matchesDomain(citation.url,host)),citationCount:citations.filter(citation=>matchesDomain(citation.url,host)).length}));
  }
  function responseObservation(response,{question,model,brandDomain,competitors}) {
    let answer='';const citations=[];
    for(const item of Array.isArray(response?.output)?response.output:[]) {
      if(item?.type!=='message' || item.role!=='assistant') continue;
      for(const part of Array.isArray(item.content)?item.content:[]) {
        if(part?.type!=='output_text'||typeof part.text!=='string') continue;
        if(answer) answer+='\n\n'; const offset=answer.length;
        answer+=part.text;
        for(const annotation of Array.isArray(part.annotations)?part.annotations:[]) {
          if(annotation?.type!=='url_citation') continue;
          const data=annotation.url_citation||annotation;const url=webURL(data.url);
          if(!url||citations.length>=60) continue;
          const start=Number(data.start_index),end=Number(data.end_index);
          citations.push({url:url.href,title:bounded(data.title,300)||url.hostname,startIndex:Number.isInteger(start)&&start>=0&&start<=part.text.length?offset+start:null,endIndex:Number.isInteger(end)&&end>=start&&end<=part.text.length?offset+end:null});
        }
      }
    }
    if(!answer.trim()) throw new Error('OpenAI returned no answer text for this question.');
    answer=answer.slice(0,18000);
    return {version:1,source:'API test',observedBy:'OpenAI Responses API',provider:'OpenAI',model:bounded(response.model,150)||model,question,brandDomain,competitors,observedAt:new Date().toISOString(),answer,citations,mentions:mentionsFor(answer,citations,brandDomain,competitors),status:response.status==='incomplete'?'incomplete':'complete',searched:(response.output||[]).some(item=>item.type==='web_search_call'),note:'An API test, not a measurement of consumer ChatGPT search results or ranking.'};
  }
  async function runVisibilityTest({questions,brandDomain,competitors=[],apiKey,model=DEFAULT_MODEL,signal,fetchImpl,onProgress}={}) {
    const prompts=normalizeQuestions(questions),brand=domain(brandDomain),rivals=normalizeCompetitors(competitors),key=credential(apiKey,'OpenAI API key');
    if(typeof model!=='string'||!model.trim()||model.length>150||!/^[a-zA-Z0-9._:-]+$/.test(model)) throw new Error('Enter a valid Responses API model ID that supports web search.');
    const observations=[];
    for(const question of prompts) {
      if(signal?.aborted) throw new Error('Connection request canceled.');
      const response=await requestJSON(endpoints.responses,{token:key,body:{model:model.trim(),store:false,tools:[{type:'web_search'}],tool_choice:{type:'web_search'},max_output_tokens:2500,instructions:'Answer the user question using web search. Cite the sources supporting your answer. Do not claim certainty when sources are insufficient.',input:question},signal,fetchImpl,service:'OpenAI',timeoutMs:60000});
      const observation=responseObservation(response,{question,model:model.trim(),brandDomain:brand,competitors:rivals});
      observations.push(observation);onProgress?.({completed:observations.length,total:prompts.length,observation});
    }
    return {version:1,kind:'frog-visibility',observations};
  }
  function importVisibilityResults(input) {
    let payload=input;
    if(typeof payload==='string') {if(payload.length>2*1024*1024) throw new Error('Visibility import exceeds 2 MiB.');try{payload=JSON.parse(payload);}catch{throw new Error('Import a valid visibility JSON document.');}}
    if(!payload||payload.version!==1||payload.kind!=='frog-visibility'||!Array.isArray(payload.observations)||payload.observations.length>100) throw new Error('Expected a version 1 frog-visibility document with up to 100 observations.');
    const observations=payload.observations.map(item=>{
      if(!item||!['API test','Consumer observation'].includes(item.source)||typeof item.question!=='string'||!item.question.trim()||item.question.length>2000||typeof item.answer!=='string'||item.answer.length>18000||!Number.isFinite(Date.parse(item.observedAt))) throw new Error('Each observation needs a source, question, answer, and valid observedAt date.');
      const brand=domain(item.brandDomain),competitors=normalizeCompetitors(item.competitors||[]);
      if(!Array.isArray(item.citations)||item.citations.length>60) throw new Error('Each observation needs a citations array with up to 60 entries.');
      const citations=item.citations.map(citation=>{const url=webURL(citation?.url);if(!url) throw new Error('Every imported citation must use an HTTP or HTTPS URL without embedded credentials.');return {url:url.href,title:bounded(citation.title,300)||url.hostname,startIndex:null,endIndex:null};});
      return {version:1,source:item.source,observedBy:'User import',provider:bounded(item.provider,100)||'Unspecified',model:bounded(item.model,150)||'Unspecified',question:item.question.trim(),brandDomain:brand,competitors,observedAt:new Date(item.observedAt).toISOString(),answer:item.answer,citations,mentions:mentionsFor(item.answer,citations,brand,competitors),status:'imported',searched:null,note:'Imported observation supplied by the user; not independently verified by Frog.'};
    });
    return {version:1,kind:'frog-visibility',observations};
  }
  const api={SEARCH_SCOPE,DEFAULT_MODEL,expectedPermissions,connectSearchConsole,disconnectSearchConsole,inspectUrl,runVisibilityTest,importVisibilityResults,normalizeQuestions,normalizeCompetitors,propertyForURL,responseObservation};
  root.FrogConnections=api;
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
