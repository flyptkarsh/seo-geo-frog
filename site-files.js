/* Fetch only public files on the audited origin using the temporary activeTab grant. */
async function readPublicSiteText(url, {signal, timeout = 4000, html = false} = {}) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener('abort', abort, {once: true});
  const timer = setTimeout(abort, timeout);
  let reader;
  try {
    const response = await fetch(url, {
      signal: controller.signal, credentials: 'omit', redirect: 'manual', referrerPolicy: 'no-referrer'
    });
    if (response.type === 'opaqueredirect' || response.status >= 300 && response.status < 400) {
      return {url, state: 'Redirect not followed; verify destination manually'};
    }
    if (!response.ok) return {
      url, status: response.status,
      state: response.status === 404 || response.status === 410 ? 'Not found at this URL' : `Unavailable (HTTP ${response.status})`
    };
    let text = '';
    if (response.body) {
      reader = response.body.getReader();
      const decoder = new TextDecoder();
      let size = 0;
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > 256 * 1024) return {url, status: response.status, state: 'Too large for this check (256 KiB limit); verify manually'};
        text += decoder.decode(part.value, {stream: true});
      }
      text += decoder.decode();
    }
    const contentType = response.headers.get('content-type') || '';
    const looksHtml = /^\s*<(?:!doctype\s+html|html|head|body)\b/i.test(text);
    if (html && !/^(?:text\/html|application\/xhtml\+xml)\b/i.test(contentType) && !(looksHtml && !contentType)) {
      return {url, status: response.status, state: 'Non-HTML response'};
    }
    if (!html && (looksHtml || /text\/html/i.test(contentType))) {
      return {url, status: response.status, state: 'HTML response instead of the requested file'};
    }
    return {url, status: response.status, state: 'Retrieved', text};
  } catch {
    return {url, state: 'Could not verify (network, permission, or timeout)'};
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
    if (reader) await reader.cancel().catch(() => {});
  }
}

async function checkSiteFiles(pageUrl) {
  const origin=new URL(pageUrl).origin;
  async function read(path) {
    const url=new URL(path,origin);
    if(url.origin!==origin || !/^https?:$/.test(url.protocol) || url.username || url.password) return {url:url.href,state:'Not fetched (outside audited origin)'};
    return readPublicSiteText(url.href);
  }
  const [robots,llms]=await Promise.all([read('/robots.txt'),read('/llms.txt')]);
  const declarations=robots.text?.split(/\r?\n/).map(line=>line.replace(/#.*$/,'').match(/^\s*sitemap\s*:\s*(\S+)\s*$/i)?.[1]).filter(Boolean) || [];
  const candidates=[];
  for(const value of [...declarations,'/sitemap.xml','/sitemap_index.xml']) {
    try {const url=new URL(value,origin);if(!candidates.includes(url.href))candidates.push(url.href);}catch{/* invalid directive is retained in robots evidence */}
  }
  const sitemaps=await Promise.all(candidates.slice(0,3).map(read));
  for(const file of sitemaps) {
    if(!file.text) continue;
    const xml=new DOMParser().parseFromString(file.text,'application/xml');
    const root=xml.documentElement;
    const xmlMatch=!xml.querySelector('parsererror') && ['urlset','sitemapindex','rss','feed'].includes(root?.localName);
    const lines=file.text.trim().split(/\r?\n/).filter(Boolean);
    const textMatch=lines.length>0 && lines.every(line=>{try {return /^https?:$/.test(new URL(line.trim()).protocol);}catch{return false;}});
    file.recognized=xmlMatch || textMatch;
    file.state=file.recognized?'Recognized sitemap format (not fully validated)':'Unrecognized or malformed sitemap content; verify manually';
  }
  const robotsRecognized=robots.text!==undefined && (!robots.text.trim() || /^\s*(?:user-agent|sitemap)\s*:/im.test(robots.text));
  const describe=file=>`${file.url}\n${file.status ? `HTTP ${file.status} · `:''}${file.state}`;
  const checks=[
    {group:'Crawl signals',status:robotsRecognized?'pass':'info',title:'robots.txt availability',evidence:describe(robots)+(robots.text!==undefined?`\n${robots.text.slice(0,3000)}${robots.text.length>3000?'\n[Preview truncated]':''}`:''),advice:'Review crawler-specific groups and intended Allow/Disallow rules. Retrieval is not a robots policy evaluation or proof the page can be crawled. Missing robots.txt does not itself block crawling. Preserve intentional restrictions.'},
    {group:'Crawl signals',status:sitemaps.some(f=>f.recognized)?'pass':'info',title:'Sitemap discovery',evidence:sitemaps.map(describe).join('\n\n')+`\nrobots.txt declares ${declarations.length} sitemap URL(s). Checked up to 3 candidates; other locations, gzip files, and child sitemap indexes are not crawled.`,advice:'If a sitemap is useful for this site, publish canonical, indexable URLs and declare its absolute URL in robots.txt or submit it in Search Console. Missing default paths does not prove no sitemap exists. A sitemap is a discovery hint, not a guarantee of indexing; validate contents separately.'},
    {group:'Crawl signals',status:'info',title:'llms.txt availability',evidence:describe(llms)+(llms.text!==undefined?`\n${/^#\s+\S/m.test(llms.text)?'Markdown title found; proposal format is not fully validated.':'No Markdown H1 found; review the proposed format.'}\n${llms.text.slice(0,3000)}${llms.text.length>3000?'\n[Preview truncated]':''}`:''),advice:'llms.txt is an optional proposal for agent-friendly site guidance, not an access-control file or a Google Search requirement. Keep it accurate if you use it. Its presence does not guarantee crawling, ranking, or AI citations. Only the root path is checked; scoped files may exist elsewhere.'}
  ];
  return {checks,files:{robots,llms,sitemaps}};
}
function publicPageUrl(value, base) {
  try {
    const url = new URL(value, base);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
    url.hash = '';
    return url;
  } catch { return null; }
}

// Apply the wildcard user-agent groups to this bounded, user-started scan.
function wildcardRobotsRules(text) {
  const rules = [];
  let agents = [];
  let directivesStarted = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const match = /^([^:]+):\s*(.*)$/.exec(line);
    if (!match) continue;
    const key = match[1].trim().toLowerCase();
    const value = match[2].trim();
    if (key === 'user-agent') {
      if (directivesStarted) { agents = []; directivesStarted = false; }
      agents.push(value.toLowerCase());
    } else {
      directivesStarted = true;
      if (agents.includes('*') && ['allow', 'disallow'].includes(key) && value) {
        rules.push({allow: key === 'allow', pattern: value});
      }
    }
  }
  return rules;
}

function allowedByWildcardRobots(url, rules) {
  const path = (url.pathname + url.search).replace(/%[\da-f]{2}/gi, value => value.toUpperCase());
  let bestLength = -1;
  let allowed = true;
  for (const rule of rules) {
    const pattern = rule.pattern.replace(/%[\da-f]{2}/gi, value => value.toUpperCase());
    const exact = pattern.endsWith('$');
    const parts = (exact ? pattern.slice(0, -1) : pattern).split('*');
    if (!path.startsWith(parts[0])) continue;
    let cursor = parts[0].length;
    let matches = true;
    for (let i = 1; i < parts.length; i++) {
      const last = i === parts.length - 1;
      const position = exact && last ? path.length - parts[i].length : path.indexOf(parts[i], cursor);
      if (position < cursor || (exact && last && !path.endsWith(parts[i]))) { matches = false; break; }
      cursor = position + parts[i].length;
    }
    if (!matches || (exact && parts.length === 1 && cursor !== path.length)) continue;
    const length = pattern.replace(/[*$]/g, '').length;
    if (length > bestLength || length === bestLength && rule.allow) {
      bestLength = length;
      allowed = rule.allow;
    }
  }
  return allowed;
}

async function scanInternalBacklinks(pageUrl, {siteFiles, signal, onProgress = () => {}} = {}) {
  const target = publicPageUrl(pageUrl);
  if (!target) throw new Error('Open an HTTP or HTTPS page before scanning.');
  const result = {
    target: target.href, state: 'complete', checked: 0, attempted: 0,
    skipped: 0, failures: [], sources: [], linkCount: 0, pageLimit: 25, notes: []
  };
  const deadline = Date.now() + 30000;
  const robots = siteFiles?.robots || await readPublicSiteText(new URL('/robots.txt', target).href, {signal});
  if (signal?.aborted) return {...result, state: 'stopped'};
  if (robots.text === undefined && ![404, 410].includes(robots.status)) {
    return {...result, state: 'unavailable', notes: ['Could not read robots.txt. Retry when the site is available.']};
  }
  const rules = wildcardRobotsRules(robots.text || '');
  const queue = [];
  const seen = new Set();
  let discoveryCapped = false;
  function enqueue(value, base, explicit = false) {
    const url = publicPageUrl(value, base);
    if (!url || url.origin !== target.origin || seen.has(url.href)) return;
    if (!explicit && (url.search || /\.(?:xml|json|pdf|png|jpe?g|gif|svg|webp|avif|zip|gz|mp[34]|css|js|txt)$/i.test(url.pathname))) return;
    if (/\/(?:logout|signout|log-out|sign-out)(?:\/|$)/i.test(url.pathname)) return;
    if (seen.size >= 100) { discoveryCapped = true; return; }
    seen.add(url.href);
    if (!allowedByWildcardRobots(url, rules)) { result.skipped++; return; }
    queue.push(url.href);
  }
  enqueue('/', target.href, true);
  enqueue(target.href, target.href, true);
  for (const file of siteFiles?.sitemaps || []) {
    if (!file.text || publicPageUrl(file.url, target.href)?.origin !== target.origin) continue;
    const xml = new DOMParser().parseFromString(file.text, 'application/xml');
    if (xml.documentElement?.localName !== 'urlset' || xml.querySelector('parsererror')) continue;
    for (const node of xml.getElementsByTagNameNS('*', 'loc')) enqueue(node.textContent.trim(), file.url);
  }
  for (let cursor = 0; cursor < queue.length; cursor++) {
    if (signal?.aborted) { result.state = 'stopped'; break; }
    if (result.attempted >= result.pageLimit || Date.now() >= deadline) { result.state = 'limited'; break; }
    const url = queue[cursor];
    result.attempted++;
    const file = await readPublicSiteText(url, {signal, html: true, timeout: Math.min(4000, deadline - Date.now())});
    if (signal?.aborted) { result.state = 'stopped'; break; }
    if (file.text === undefined) {
      result.failures.push({url, state: file.state});
    } else {
      result.checked++;
      const doc = new DOMParser().parseFromString(file.text, 'text/html');
      const base = publicPageUrl(doc.querySelector('base[href]')?.getAttribute('href') || url, url)?.href || url;
      const backlinks = [];
      for (const anchor of doc.querySelectorAll('a[href]')) {
        const href = publicPageUrl(anchor.getAttribute('href'), base);
        if (!href) continue;
        if (url !== target.href && href.href === target.href) {
          const label = anchor.textContent.replace(/\s+/g, ' ').trim() || anchor.querySelector('img[alt]')?.getAttribute('alt') || '';
          backlinks.push({
            text: label.replace(/\s+/g, ' ').trim().slice(0,160),
            rel: (anchor.getAttribute('rel') || '').slice(0,120)
          });
        }
        enqueue(href.href, base);
      }
      if (backlinks.length) {
        result.sources.push({url, title: doc.title.slice(0,160), links: backlinks.slice(0,20), linkCount: backlinks.length});
        result.linkCount += backlinks.length;
      }
    }
    onProgress({checked: result.checked, attempted: result.attempted, linkingPages: result.sources.length});
  }
  if (discoveryCapped && result.state === 'complete') result.state = 'limited';
  result.notes.push('Exact page URL matched, ignoring fragments. Query strings and trailing slashes remain significant.',
    'Public HTML only. JavaScript-generated links and pages beyond this bounded scan need separate review.');
  if (result.skipped) result.notes.push(`${result.skipped} discovered URL(s) excluded by wildcard robots.txt rules.`);
  return result;
}
if(typeof module!=='undefined')module.exports={checkSiteFiles,scanInternalBacklinks};
