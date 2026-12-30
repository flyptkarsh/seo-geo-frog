const $ = id => document.getElementById(id);
let report;
let activeSection='overview';
const findingFilters = new Map();
let socialPlatform='google';
let auditedTabId=null;
let panelWindowId=null;
let generation=0;
let auditRunning=false;
let autoAuditTimer;
let backlinkController = null;
function stopBacklinkScan() {
  backlinkController?.abort();
}
function activeTabQuery() {
  return chrome.tabs.query(panelWindowId == null ? {active:true,currentWindow:true} : {active:true,windowId:panelWindowId});
}
function scheduleAudit() {
  clearTimeout(autoAuditTimer);
  autoAuditTimer=setTimeout(()=>run(),700);
}
const sectionGroups={seo:['Metadata','Crawl signals','Social','Content','Structured data','GEO signals','AEO signals'],speed:['Speed'],javascript:['JavaScript']};
const relatedAccessibilityChecks = new Set(['Page title','Document language','Heading hierarchy','Image alternatives','Link labels','Native interactive elements']);
function belongsToSection(check, section) {
  if (section === 'wcag') return check.group === 'Accessibility' || relatedAccessibilityChecks.has(check.title);
  return sectionGroups[section]?.includes(check.group) ?? true;
}
function activateSection(key, focus=false) {
  const openingWcag = key === 'wcag' && activeSection !== key;
  activeSection=key;
  for(const tab of document.querySelectorAll('.tabbar [role="tab"]')) {
    const selected=tab.dataset.tab===key;tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1;
    if(selected && focus) tab.focus();
  }
  for(const panel of document.querySelectorAll('[role="tabpanel"][id^="panel-"]')) panel.hidden=panel.id!==`panel-${key}`;
  const host=$(`panel-${key}`)?.querySelector('.finding-host');
  if(host) {host.append($('findings-shell'));$('findings-shell').hidden=false;}
  else $('findings-shell').hidden=true;
  const categories = new Set((report?.checks || []).filter(check => belongsToSection(check, key)).map(check => check.group));
  for(const option of $('category').options) option.hidden=option.value!=='all' && !categories.has(option.value);
  const filters = findingFilters.get(key) || {category:'all',status:'actionable',query:''};
  $('category').value=categories.has(filters.category)?filters.category:'all';
  $('status').value=filters.status;
  $('findings-search').value=filters.query;
  if(report) renderChecks();
  $('concept-links').replaceChildren(...articlesForSection(key).map(articleLink));
  if (openingWcag && document.scrollingElement) document.scrollingElement.scrollTop = 0;
}
// Badge uses the same overall grade displayed in the report.
function updateGradeBadge(tabId, overall = null) {
  if (!Number.isInteger(tabId) || !chrome.action) return;
  const title=overall ? overall.letter ? `SEO/GEO Frog · Overall ${overall.letter} (${overall.score}/100) · ${overall.measured}/${overall.total} categories graded · Last audit` : 'SEO/GEO Frog · Insufficient data for an overall grade' : 'SEO/GEO Frog · Audit this page';
  // Dispatch together without awaiting so navigation can immediately clear stale state.
  for(const [method,details] of [
    ['setBadgeBackgroundColor',{color:({A:'#15803D',B:'#15803D',C:'#A16207',D:'#C2410C',F:'#DC2626'}[overall?.letter] || '#64748B')}],
    ['setBadgeTextColor',{color:'#FFFFFF'}],
    ['setBadgeText',{text:overall ? overall.letter || '?' : ''}],
    ['setTitle',{title}]
  ]) {
    try { chrome.action[method]?.({tabId,...details})?.catch(()=>{}); } catch {}
  }
}
function invalidateReport(message) {
  stopBacklinkScan();
  if (typeof FrogWorkspace !== 'undefined') FrogWorkspace.invalidate();
  clearTimeout(autoAuditTimer);
  generation++;auditRunning=false;report=null;
  findingFilters.clear();
  updateGradeBadge(auditedTabId);
  $('results').hidden=true;$('message').hidden=false;
  $('message').textContent=message;
  $('page-url').textContent='Page changed · audit needed';$('rerun').disabled=false;
}
const labels = {issue:'Issue',review:'Review',pass:'Pass',info:'Info'};
function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function articleLink(article) {
  const [title,publisher,url]=article;
  const link=el('a',`${title} · ${publisher} ↗`,'learn-link');
  link.href=url;link.target='_blank';link.rel='noopener noreferrer';
  return link;
}
function findingGradeBadge(check) {
  const grade=gradeFinding(check);
  const badge=el('span',grade.letter || '—','finding-grade grade-'+(grade.letter || 'none'));
  badge.title=grade.meaning;badge.setAttribute('aria-label',`${grade.letter?'Grade '+grade.letter:'Ungraded'}: ${grade.meaning}`);
  return badge;
}
function renderChecks() {
  if (!report) return;
  const query = $('findings-search').value.trim().toLowerCase();
  findingFilters.set(activeSection, {category:$('category').value,status:$('status').value,query:$('findings-search').value});
  const sectionChecks = report.checks.filter(check => belongsToSection(check, activeSection));
  const category = $('category').value;
  const status = $('status').value;
  const order = {issue:0,review:1,pass:2,info:3};
  const checks = sectionChecks.filter(check => {
    if (category !== 'all' && check.group !== category) return false;
    if (query && ![check.title,check.group,check.evidence,check.advice].some(value => String(value || '').toLowerCase().includes(query))) return false;
    if (status === 'actionable') return check.status === 'issue' || check.status === 'review';
    return status === 'all' || check.status === status;
  }).sort((a,b) => order[a.status] - order[b.status]);
  $('checks').replaceChildren();
  $('clear-finding-filters').disabled = !query && category === 'all' && status === 'all';
  $('count').textContent = `${checks.length} of ${sectionChecks.length} checks shown · expand a finding for evidence and guidance`;
  for (const c of checks) {
    const card = el('details',undefined,'check');
    if (c.title === 'Text contrast') card.id = 'text-contrast-finding';
    const summary = el('summary');
    summary.append(findingGradeBadge(c),el('span',labels[c.status],'badge '+c.status),el('span',c.title),el('span',c.group,'category'));
    const body = el('div',undefined,'detail');
    body.append(el('p',`${gradeFinding(c).letter || 'Ungraded'} · ${gradeFinding(c).meaning}. Finding grades describe status; category grades use weighted checks.`,'finding-grade-note'),el('div',c.evidence,'evidence'),el('p',c.advice,'advice'));
    const articles=articlesForCheck(c);
    if(articles.length) {const links=el('div',undefined,'finding-learning');links.append(el('span','Learn more','learn-label'),...articles.map(articleLink));body.append(links);}
    if(c.status==='review' || c.status==='issue') {
      const generate=el('button','Generate fix prompt','generate-fix');
      generate.type='button';generate.prepend(iconNode('sparkles'));
      const panel=el('div',undefined,'finding-prompt');panel.hidden=true;
      const text=el('textarea');text.setAttribute('aria-label',`Fix prompt for ${c.title}`);text.spellcheck=false;
      const copy=el('button','Copy prompt','copy-finding');copy.type='button';copy.prepend(iconNode('copy'));
      const status=el('p',undefined,'muted');status.setAttribute('role','status');
      panel.append(el('p','Paste into your coding tool with the repository. Edit or remove private details before sharing.','muted'),text,copy,status);
      generate.addEventListener('click',()=>{
        text.value=buildFixPrompt(report,{findings:[c]});panel.hidden=false;generate.hidden=true;text.focus();
      });
      copy.addEventListener('click',()=>copyPrompt(text,status));
      if (typeof FrogWorkspace !== 'undefined') body.append(FrogWorkspace.highlightControl(c));
      body.append(generate,panel);
    }
    card.append(summary,body);
    $('checks').append(card);
  }
  if (!checks.length) $('checks').append(el('p',sectionChecks.length?'No findings match. Clear filters to see every check in this tab.':'No checks are available for this tab yet.','findings-empty'));
}
function render() {
  $('page-url').textContent = report.url;
  $('page-url').title = report.url;
  const d=report.diagnostics;
  const ms=value=>value==null?'—':value>=1000?`${(value/1000).toFixed(2)} s`:`${Math.round(value)} ms`;
  $('metric-ttfb').textContent=ms(d?.metrics.ttfb);
  $('metric-fcp').textContent=ms(d?.metrics.fcp);
  $('metric-lcp').textContent=ms(d?.metrics.lcp);
  $('metric-js').textContent=d?`${(d.metrics.jsBytes/1024).toFixed(0)} KiB`:'—';
  $('monitor').disabled=!d;
  $('monitor').replaceChildren(iconNode(d?.active?'pause':'play'),document.createTextNode(d?.active?'Stop monitoring':'Start monitoring'));
  $('monitor-status').textContent=d ? `${d.active?'Monitoring':'Stopped'} since ${new Date(d.startedAt).toLocaleTimeString()} · ${d.errors.length} captured error(s). Interact, then Reaudit to refresh. Resets on navigation.` : 'Runtime diagnostics unavailable. SEO audit remains available.';
  $('resources').replaceChildren();
  for(const r of d?.heavy || []) {
    const row=el('div',undefined,'resource');
    row.append(el('strong',`${(r.decodedBytes/1024).toFixed(1)} KiB decoded · ${(r.transferBytes/1024).toFixed(1)} KiB transfer · ${r.durationMs} ms`),el('span',r.url));
    $('resources').append(row);
  }
  if(!d?.heavy.length) $('resources').textContent='No exposed resource sizes available.';
  report.checks.forEach(check=>{check.grade=gradeFinding(check);});
  report.grades=gradeReport(report);
  const overall=report.grades.overall;
  $('overall-grade').textContent=overall.letter ? `Overall ${overall.letter} · ${overall.score}/100` : 'Overall · Insufficient data';
  $('overall-coverage').textContent=`${overall.measured}/${overall.total} categories graded${overall.measured<overall.total?' · Provisional':''}`;
  report.improvements=buildImprovementSummary(report);
  $('improvements').replaceChildren();
  $('improvement-count').textContent=report.improvements.total?`${report.improvements.items.length} of ${report.improvements.total} items`:'';
  for(const item of report.improvements.items) {
    const bullet=el('li');
    const heading=el('div',undefined,'improvement-heading');
    heading.append(findingGradeBadge(item),el('strong',item.title));
    bullet.append(heading,el('span',item.action));
    $('improvements').append(bullet);
  }
  if(!report.improvements.items.length) $('improvements').append(el('li','No actionable findings in the checks available for this page.','summary-empty'));
  $('grades').replaceChildren();
  $('grade-breakdown').replaceChildren();
  $('grade-method').textContent=report.grades.overall.method+' '+report.grades.method;
  for(const g of report.grades.categories) {
    const card=el('button',undefined,'grade-card grade-card-'+(g.letter || 'none'));
    card.type='button';
    card.addEventListener('click',()=>activateSection(({schema:'seo',geo:'seo',aeo:'seo'}[g.key] || g.key),true));
    const letter=el('strong',g.letter || '—','grade-letter grade-'+(g.letter || 'none'));
    letter.setAttribute('aria-label',g.letter?`Grade ${g.letter}`:'Insufficient data');
    card.append(el('span',({schema:'Schema',geo:'GEO',javascript:'JS'}[g.key] || g.name),'grade-name'),letter,el('span',g.score===null?'Insufficient data':`${g.score} / 100`,'grade-score'),el('span',`${g.coverage}% checked`,'grade-coverage'));
    const meter=el('span',undefined,'grade-meter');meter.setAttribute('aria-hidden','true');
    const fill=el('span');fill.style.width=`${g.score || 0}%`;meter.append(fill);card.append(meter);
    card.title=`${g.name}: ${g.score===null?'Insufficient data':g.letter+' · '+g.score+'/100'}. ${g.coverage}% measurement coverage. ${g.note}`;
    $('grades').append(card);
    const section=el('details');section.append(el('summary',`${g.name} · ${g.letter || 'Insufficient data'}${g.score===null?'':` (${g.score}/100)`}`),el('p',g.note),el('p',g.reason));
    const list=el('ul');
    for(const item of g.items) {
      const deduction=item.status==='unavailable'?'Unmeasured':g.score===null?labels[item.status]:item.pointsLost?`−${item.pointsLost} points`:'Full credit';
      const row=el('li');row.append(el('strong',`${item.title}: ${deduction}`),el('p',`${item.evidence}${item.lostWeight?' '+item.advice:''}`));list.append(row);
    }
    section.append(list);$('grade-breakdown').append(section);
  }
  updatePrompt();
  renderSocial();
  for (const [id,status] of [['issues','issue'],['reviews','review'],['passes','pass'],['observations','info']]) $(''+id).textContent = report.checks.filter(c=>c.status===status).length;
  const attention=report.checks.filter(c=>['issue','review'].includes(c.status)).length;
  $('attention-title').textContent=attention?`${attention} item${attention===1?'':'s'} need${attention===1?'s':''} attention`:'No actionable findings';
  $('attention-description').textContent=attention?'Get an evidence-backed prompt to tackle the next fix.':'Explore the observations and measurement coverage.';
  $('category').replaceChildren(el('option','All categories'));
  $('category').firstChild.value='all';
  for (const group of new Set(report.checks.map(c=>c.group))) { const option = el('option',group);option.value=group;$('category').append(option); }
  $('status').value='actionable';
  $('meta-count').textContent=`(${report.meta.length})`;
  $('meta').replaceChildren();
  for (const m of report.meta) { const row=el('div',undefined,'meta-row');row.append(el('strong',m.name || '(unnamed)'),el('span',m.content));$('meta').append(row); }
  $('headings').replaceChildren();
  for (const h of report.headings) {
    const note=h.exposed===false?' · Hidden or inactive':h.inContent===false?' · Outside audited content':'';
    const row=el('div',`H${h.level} · ${h.text || '(empty)'}${note}`,'outline');
    row.style.marginLeft=`${(h.level-1)*14}px`;
    $('headings').append(row);
  }
  if (!report.headings.length) $('headings').textContent='No headings found.';
  $('schema-count').textContent=`(${report.jsonld.length})`;
  $('jsonld').replaceChildren();
  for (const block of report.jsonld) {const box=el('details');box.append(el('summary',`Block ${block.index} · ${block.valid ? 'Valid JSON' : 'Parse error'}`),el('pre',block.valid ? JSON.stringify(block.data,null,2) : `${block.error}\n\n${block.raw}`));$('jsonld').append(box);}
  if (!report.jsonld.length) $('jsonld').textContent='No JSON-LD found.';
  $('limits').replaceChildren(...report.limitations.map(l=>el('li',l)));
  $('timestamp').textContent=`Snapshot: ${new Date(report.auditedAt).toLocaleString()} · Auto-reaudit on page navigation · Reaudit to refresh interactions.`;
  for (const key of ['measured', 'below', 'manual']) {
    $(`contrast-${key}`).textContent = report.contrast?.[key] ?? '—';
  }
  $('contrast-note').textContent = !report.contrast ? 'Rendered text measurements are unavailable for this report.' :
    `Minimum contrast is 4.5:1 for regular text and 3:1 for large text.${report.contrast.capped ? ' The audit sampled the first 1,000 text runs.' : ''}`;
  $('show-contrast').disabled = !report.checks.some(check => check.title === 'Text contrast');
  const inspectors = [
    ['site-files-summary', report.checks.filter(check => ['robots.txt availability','Sitemap discovery','llms.txt availability'].includes(check.title))],
    ['semantics-summary', report.checks.filter(check => ['Primary heading (H1)','Section headings (H2)','Heading hierarchy','Semantic main landmark','Duplicate element IDs','Semantic navigation labels','Native interactive elements','Semantic HTML inventory'].includes(check.title))]
  ];
  for (const [id, rows] of inspectors) {
    $(id).replaceChildren();
    for(const check of rows) {
      const detail=el('details',undefined,'inventory-row');
      const file=check.title==='robots.txt availability'?report.siteFiles?.robots:check.title==='llms.txt availability'?report.siteFiles?.llms:null;
      const state=file ? file.state : labels[check.status];
      detail.append(el('summary',`${check.title} · ${state}`),el('pre',check.evidence),el('p',check.advice,'muted'));
      $(id).append(detail);
    }
    if(!rows.length) $(id).textContent='No results available. Reaudit to refresh.';
  }
  renderExplorer();
  renderBacklinks();
  if (typeof FrogWorkspace !== 'undefined') FrogWorkspace.onReport(report);
  activateSection(activeSection);
}
async function run(monitorAction = false) {
  clearTimeout(autoAuditTimer);
  if(auditRunning) return;
  stopBacklinkScan();
  if (typeof FrogWorkspace !== 'undefined') FrogWorkspace.invalidate();
  auditRunning=true;
  const current=++generation;
  $('rerun').disabled=true;
  $('results').hidden=true;
  $('message').hidden=false;
  $('message').textContent='Inspecting the rendered page…';
  try {
    const [tab] = await activeTabQuery();
    if(current!==generation) return;
    if (tab?.id) {auditedTabId=tab.id;panelWindowId=tab.windowId;updateGradeBadge(tab.id);}
    if (!tab?.url) throw new Error('Click the frog toolbar icon to allow auditing this site. Automatic reauditing resumes after access is granted.');
    if (!tab?.id || !/^https?:\/\//i.test(tab.url || '')) throw new Error('Open a regular HTTP or HTTPS website, then click SEO/GEO Frog. Chrome internal pages, the Chrome Web Store, PDFs, and other protected pages cannot be audited.');
    auditedTabId=tab.id;panelWindowId=tab.windowId;
    const [result] = await chrome.scripting.executeScript({target:{tabId:tab.id},func:auditPage});
    if (!result?.result) throw new Error('No page data returned. Reload the website and try again.');
    if(current!==generation) return;
    report=result.result;
    try {
      const [runtime]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:'MAIN',func:collectDiagnostics,args:[monitorAction]});
      if(current!==generation) return;
      const d=runtime?.result;
      if (!d || d.url !== report.url || !Array.isArray(d.checks)) throw new Error('Page changed or diagnostics unavailable. Reaudit.');
      report.diagnostics=d;
      report.checks.push(...d.checks);
    } catch(error) {
      if(current!==generation) return;
      report.checks.push({group:'JavaScript',status:'info',title:'Runtime diagnostics unavailable',evidence:String(error.message || error),advice:'Reload a regular website and retry. SEO checks are still included.'});
    }
    if(current!==generation) return;
    const [latest]=await activeTabQuery();
    if(current!==generation) return;
    if(latest?.id!==tab.id || (latest.url && latest.url!==report.url)) {invalidateReport('The page changed during the audit. Click the frog toolbar icon on the page you want to inspect.');return;}
    if(typeof checkSiteFiles==='function') {
      const files=await checkSiteFiles(report.url);
      if(current!==generation) return;
      report.siteFiles=files.files;
      report.checks.push(...files.checks);
    }
    report.version=4;
    report.tool={name:'SEO/GEO Frog',version:chrome.runtime?.getManifest?.().version || 'development'};
    report.limitations=report.limitations.filter(l=>!l.includes('field Core Web Vitals'));
    report.limitations.push('Speed metrics reflect one local navigation and available browser buffers, not field Core Web Vitals. Cross-origin restrictions can hide sizes/statuses; zero bytes does not prove zero cost.', 'Runtime errors are captured only after monitoring starts in the top-level page. Earlier console history, console.error calls, caught errors, and cross-origin iframe errors are not captured. Monitoring resets on navigation.', 'Public site-file checks use credential-free requests on the audited origin, a 4-second timeout and a 256 KiB file limit. Redirects and other origins are not followed. No full site crawl, robots policy evaluation, sitemap URL validation, HTTP indexing-header inspection, or index verification is performed.');
    render();
    updateGradeBadge(tab.id,report.grades.overall);
    $('message').hidden=true;
    $('results').hidden=false;
  } catch(error) {
    if(current!==generation) return;
    $('page-url').textContent='This page could not be audited';
    $('message').textContent=error.message || String(error);
  } finally { if(current===generation) {auditRunning=false;$('rerun').disabled=false;} }
}
$('rerun').addEventListener('click',()=>run());
$('scan-backlinks').addEventListener('click', async () => {
  if (!report || auditRunning || backlinkController || typeof scanInternalBacklinks !== 'function') return;
  const snapshot = report;
  const token = generation;
  const tabId = auditedTabId;
  const controller = new AbortController();
  backlinkController = controller;
  renderBacklinks();
  try {
    const result = await scanInternalBacklinks(snapshot.url, {
      siteFiles: snapshot.siteFiles, signal: controller.signal,
      onProgress: progress => {
        if (report === snapshot && generation === token) {
          $('backlink-status').textContent = `Scanning · ${progress.checked} pages checked · ${progress.linkingPages} linking page${progress.linkingPages === 1 ? '' : 's'} found`;
        }
      }
    });
    const [tab] = await activeTabQuery();
    if (report !== snapshot || token !== generation) return;
    if (tab?.id !== tabId || (tab.url && tab.url !== snapshot.url)) {
      invalidateReport('The page changed during the scan. Audit the page you want to inspect.');
      return;
    }
    snapshot.backlinks = result;
  } catch {
    if (report === snapshot && token === generation) {
      snapshot.backlinks = {state: 'unavailable', notes: ['The scan could not finish. Reaudit the page and try again.']};
    }
  } finally {
    if (backlinkController === controller) backlinkController = null;
    if (report) renderBacklinks();
  }
});
$('stop-backlinks').addEventListener('click', stopBacklinkScan);
window.addEventListener('pagehide', stopBacklinkScan);
$('copy-backlink-target').addEventListener('click', async () => {
  const input = $('backlink-target');
  const value = input.value;
  try {
    await navigator.clipboard.writeText(value);
    if (input.value === value) $('backlink-copy-status').textContent = 'Page URL copied.';
  } catch {
    input.focus();
    input.select();
    $('backlink-copy-status').textContent = 'Press Ctrl+C or ⌘C to copy the selected URL.';
  }
});
function clearFindingFilters() {
  $('category').value='all';
  $('status').value='all';
  $('findings-search').value='';
  renderChecks();
}
$('findings-search').addEventListener('input',renderChecks);
$('findings-search').addEventListener('keydown',event=>{
  if(event.key==='Escape') { event.preventDefault(); $('findings-search').value=''; renderChecks(); }
});
$('clear-finding-filters').addEventListener('click',clearFindingFilters);
$('category').addEventListener('change',renderChecks);
$('status').addEventListener('change',renderChecks);
$('show-contrast').addEventListener('click', () => {
  if (!$('text-contrast-finding')) {
    clearFindingFilters();
  }
  const finding = $('text-contrast-finding');
  if (finding) {
    finding.open = true;
    finding.querySelector('summary').focus();
  }
});
$('export').addEventListener('click',()=>{
  if (!report) return;
  const blob = new Blob([JSON.stringify(report,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const link=el('a');link.href=url;link.download=`seo-geo-frog-${new URL(report.url).hostname}-${report.auditedAt.slice(0,10)}.json`;
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
});
run();

$('monitor').addEventListener('click',()=>run(report?.diagnostics?.active ? true : 'start'));
function updatePrompt() {
  if(!report) return;
  const scope=$('prompt-scope').value;
  const count=report.checks.filter(c=>scope==='review'?c.status==='review':scope==='issue'?c.status==='issue':c.status==='issue' || c.status==='review').length;
  $('prompt').value=buildFixPrompt(report,{scope});
  $('prompt-scope-count').textContent=`${count} finding${count===1?'':'s'} included · review items are verified before changes are made.`;
  $('copy-status').textContent='';
  $('copy-prompt').disabled=count===0;
  $('download-prompt').disabled=count===0;
}
async function copyPrompt(text,status) {
  try {
    await navigator.clipboard.writeText(text.value);
    status.textContent='Copied. Paste into Claude or another coding tool with your repository.';
  } catch {
    const details=text.closest('details');if(details) details.open=true;
    text.focus();text.select();
    status.textContent='Clipboard unavailable. The prompt is selected; press Ctrl+C or ⌘C to copy.';
  }
}
$('prompt-scope').addEventListener('change',updatePrompt);
$('copy-prompt').addEventListener('click',()=>copyPrompt($('prompt'),$('copy-status')));
$('download-prompt').addEventListener('click',()=>{
  const url=URL.createObjectURL(new Blob([$('prompt').value],{type:'text/markdown'}));
  const a=el('a');a.href=url;a.download=`seo-geo-frog-${$('prompt-scope').value}-fixes.md`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
});

for(const tab of document.querySelectorAll('.tabbar [role="tab"]')) {
  tab.addEventListener('click',()=>activateSection(tab.dataset.tab));
  tab.addEventListener('keydown',event=>{
    const tabs=[...document.querySelectorAll('.tabbar [role="tab"]')];const index=tabs.indexOf(tab);
    let next;
    if(event.key==='ArrowRight') next=(index+1)%tabs.length;
    if(event.key==='ArrowLeft') next=(index+tabs.length-1)%tabs.length;
    if(event.key==='Home') next=0;
    if(event.key==='End') next=tabs.length-1;
    if(next!==undefined){event.preventDefault();activateSection(tabs[next].dataset.tab,true);}
  });
}
for(const button of document.querySelectorAll('[data-go]')) button.addEventListener('click',()=>activateSection(button.dataset.go,true));
chrome.runtime?.onMessage?.addListener(message=>{if(message.type==='frog-audit-active-tab' && (panelWindowId===null || message.windowId===panelWindowId)) run();});
chrome.tabs.onActivated?.addListener(info=>{if(panelWindowId==null || info.windowId===panelWindowId) {auditedTabId=info.tabId;invalidateReport('Switched tabs · checking page access…');scheduleAudit();}});
chrome.tabs.onUpdated?.addListener((tabId,change,tab)=>{
  if(tabId!==auditedTabId) return;
  if(change.status==='loading' || change.url) {
    invalidateReport('Page changed · waiting to reaudit…');
    // Full navigations wait for completion; History API and hash routes debounce.
    if(change.status!=='loading' && tab?.status!=='loading') scheduleAudit();
  }
  if(change.status==='complete') scheduleAudit();
});

function renderSocial() {
  if(!report) return;
  const platform=socialPlatform;
  if(['google','bing'].includes(platform)) {
    const description=report.meta.find(m=>m.name.toLowerCase()==='description' && m.content.trim())?.content.trim() || '';
    const url=new URL(report.url);
    const card=el('article',undefined,'search-card search-'+platform);
    card.append(el('div',url.hostname,'search-site'),el('div',url.origin+url.pathname,'search-url'),el('strong',report.title || 'Missing page title','search-title'),el('p',description || 'No meta description. The search engine may generate a snippet from page content.','search-description'));
    $('social-card').replaceChildren(card);
    $('social-sources').textContent='Title: <title> · Snippet: '+(description?'meta description':'not provided')+' · URL: current page. Display length varies by device and query.';
    return;
  }
  const data=socialPreview(report,platform);
  const card=el('article',undefined,'social-card social-'+platform+(data.compact?' social-compact':''));
  const media=el('div',undefined,'social-media');
  if(data.imageUrl) {
    const load=el('button','Load image');
    load.type='button';
    load.addEventListener('click',()=>{
      const img=el('img');img.alt='Social preview image';img.referrerPolicy='no-referrer';
      img.addEventListener('error',()=>media.replaceChildren(el('span','Image unavailable · blocked or failed to load')));
      media.replaceChildren(img);img.src=data.imageUrl;
    });
    media.append(load);
  } else media.append(el('span',data.image.value?'Invalid image URL':'No social image tag'));
  const body=el('div',undefined,'social-body');
  body.append(el('span',data.domain,'social-domain'),el('strong',data.title.value || 'Missing social title','social-title'),el('p',data.description.value || 'Missing social description','social-description'));
  card.append(media,body);$('social-card').replaceChildren(card);
  $('social-sources').textContent='Title: '+data.title.source+' · Description: '+data.description.source+' · Image: '+data.image.source+(platform==='x'?' · Card: '+(data.card || 'not declared'):'');
  if(platform==='x' && !['summary','summary_large_image'].includes(data.card)) $('social-sources').textContent+=' · Summary mockup only; this card type is missing or unsupported.';
}
for(const button of document.querySelectorAll('[data-social]')) {
  button.addEventListener('click',()=>{
    socialPlatform=button.dataset.social;
    for(const tab of document.querySelectorAll('[data-social]')) {
      const selected=tab===button;
      tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1;
    }
    $('social-card').setAttribute('aria-labelledby',button.id);
    renderSocial();
  });
  button.addEventListener('keydown',event=>{
    const tabs=[...document.querySelectorAll('[data-social]')];
    const index=tabs.indexOf(button);
    const next=event.key==='ArrowRight'?(index+1)%tabs.length:event.key==='ArrowLeft'?(index+tabs.length-1)%tabs.length:event.key==='Home'?0:event.key==='End'?tabs.length-1:null;
    if(next!==null){event.preventDefault();tabs[next].click();tabs[next].focus();}
  });
}

function renderExplorer() {
  const inventory = report?.inventory;
  const host = $('explore-results');
  host.replaceChildren();
  if (!inventory) { $('explore-count').textContent = 'Inventory unavailable. Reaudit this page.'; return; }
  const query = $('explore-search').value.trim().toLowerCase();
  const kind = $('explore-kind').value;
  let total = 0;
  for (const [key, title] of [['tags', 'Meta tags'], ['libraries', 'Detected libraries'], ['scripts', 'Scripts']]) {
    if (kind !== 'all' && kind !== key) continue;
    const all = inventory[key] || [];
    const rows = all.filter(row => JSON.stringify(row).toLowerCase().includes(query));
    total += rows.length;
    const section = el('section', undefined, 'inventory-section');
    section.append(el('h3', `${title} · ${rows.length} / ${all.length}`));
    if (!rows.length) section.append(el('p', query ? 'No matches.' : key === 'libraries' ? 'No supported library signatures found. Libraries may still be present in bundles.' : 'None found.', 'muted'));
    for (const row of rows) {
      const detail = el('details', undefined, 'inventory-row');
      if (key === 'tags') {
        const a = row.attributes;
        detail.append(el('summary', `${a.name || a.property || a['http-equiv'] || (a.charset !== undefined ? 'charset' : '(unnamed)')} · ${a.content ?? a.charset ?? '(no content)'}`), el('pre', row.html));
      } else if (key === 'libraries') {
        detail.append(el('summary', row.name), el('p', row.signal, 'muted'), el('pre', row.evidence.join('\n')));
      } else {
        detail.append(el('summary', `${row.index}. ${row.src || 'Inline script'} · ${row.type}`), el('pre', JSON.stringify({source: row.src || 'Inline', type: row.type, async: row.async, defer: row.defer, inlineCharacters: row.characters, attributes: row.attributes}, null, 2)));
      }
      section.append(detail);
    }
    host.append(section);
  }
  $('explore-count').textContent = `${total} matching items`;
}
$('explore-search').addEventListener('input', renderExplorer);
$('explore-kind').addEventListener('change', renderExplorer);

function renderBacklinks() {
  const scanning = Boolean(backlinkController);
  $('backlink-target').value = report?.url || '';
  $('scan-backlinks').disabled = scanning || typeof scanInternalBacklinks !== 'function';
  $('stop-backlinks').hidden = !scanning;
  $('backlink-copy-status').textContent = '';
  const host = $('backlink-results');
  host.replaceChildren();
  if (scanning) {
    $('backlink-status').textContent = 'Scanning public pages on this site…';
    return;
  }
  const result = report?.backlinks;
  if (!result) { $('backlink-status').textContent = 'Ready to scan.'; return; }
  const state = {complete: 'Scan finished', stopped: 'Scan stopped', limited: 'Scan limit reached', unavailable: 'Scan unavailable'}[result.state];
  const sourceCount = result.sources?.length || 0;
  $('backlink-status').textContent = `${state || 'Scan finished'} · ${sourceCount} linking page${sourceCount === 1 ? '' : 's'} found among ${result.checked || 0} pages checked.`;
  if (result.linkCount) host.append(el('p', result.linkCount === 1 ? 'One link to this page was found.' : `${result.linkCount} links to this page were found.`));
  for (const source of result.sources || []) {
    const row = el('details', undefined, 'inventory-row');
    const link = el('a', source.url);
    link.href = source.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    row.append(el('summary', source.title || source.url), link);
    const anchors = el('ul');
    for (const anchor of source.links) anchors.append(el('li', `${anchor.text || '(no anchor text)'}${anchor.rel ? ' · rel=' + anchor.rel : ''}`));
    row.append(anchors);
    if (source.linkCount > source.links.length) row.append(el('p', `Showing ${source.links.length} of ${source.linkCount} link labels from this page.`, 'muted'));
    host.append(row);
  }
  for (const note of result.notes || []) host.append(el('p', note, 'muted'));
  if (result.failures?.length) {
    const failures = el('details', undefined, 'inventory-row');
    failures.append(el('summary', `${result.failures.length} pages could not be checked`));
    for (const failure of result.failures) failures.append(el('p', `${failure.url} · ${failure.state}`, 'muted'));
    host.append(failures);
  }
}

if (typeof FrogWorkspace !== 'undefined') FrogWorkspace.bind({getReport:()=>report,getTab:()=>auditedTabId,getGeneration:()=>generation,activeTabQuery});
