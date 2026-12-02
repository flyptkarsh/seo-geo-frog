/* User-started, credential-free tools for the currently authorized origin. */
(() => {
  'use strict';
  const MAX_BYTES = 256 * 1024;
  const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();
  const recognizableRobots = text => { const content = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).map(line => line.replace(/#.*$/, '').trim()).filter(Boolean).join('\n'); return !content || /^(?:user-agent|sitemap)\s*:/im.test(content); };
  const notes = {
    scope: 'Public same-origin HTML only; redirects, query-string discoveries, embedded frames and JavaScript-generated links are not followed. Coverage is partial, not proof that pages are orphaned.',
    policy: 'Rules describe published crawler policy, not verified bot access, indexing or AI inclusion. CDN rules and Search Console settings require separate verification. Search and training permissions are independent.'
  };
  function pageUrl(value, base) {
    try {
      const url = new URL(value, base);
      if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.href.length > 8192) return null;
      url.hash = '';
      return url;
    } catch { return null; }
  }
  function htmlDocument(text, parser) {
    return parser ? parser(text) : new DOMParser().parseFromString(text, 'text/html');
  }
  function normalizePath(value) {
    // Decode unreserved octets only: %2F must remain distinct from a literal slash.
    return value.replace(/[^\x00-\x7F]/gu, c => encodeURIComponent(c)).replace(/%[0-9a-f]{2}/gi, code => {
      const char = String.fromCharCode(parseInt(code.slice(1), 16));
      return /[A-Za-z0-9._~-]/.test(char) ? char : code.toUpperCase();
    });
  }
  function parseRobots(text) {
    const groups = [];
    let current = null;
    let directives = false;
    String(text || '').split(/\r?\n/).forEach((raw, i) => {
      const line = raw.replace(/^\uFEFF/, '').replace(/#.*$/, '').trim();
      const match = /^([^:]+):\s*(.*)$/.exec(line);
      if (!match) return;
      const key = match[1].trim().toLowerCase();
      const value = match[2].trim();
      if (key === 'user-agent') {
        if (!current || directives) { current = {agents: [], rules: []}; groups.push(current); directives = false; }
        if (value) current.agents.push(value.toLowerCase());
      } else if (current && (key === 'allow' || key === 'disallow')) {
        directives = true;
        if (value.startsWith('/') && value.length <= 4096) current.rules.push({allow: key === 'allow', pattern: value, line: i + 1});
      }
    });
    return groups;
  }
  function matchesRule(path, raw) {
    const pattern = normalizePath(raw);
    const exact = pattern.endsWith('$');
    const parts = (exact ? pattern.slice(0, -1) : pattern).split('*');
    if (!path.startsWith(parts[0])) return false;
    let cursor = parts[0].length;
    for (let i = 1; i < parts.length; i++) {
      const last = i === parts.length - 1;
      const at = exact && last ? path.length - parts[i].length : path.indexOf(parts[i], cursor);
      if (at < cursor || (exact && last && !path.endsWith(parts[i]))) return false;
      cursor = at + parts[i].length;
    }
    return !(exact && parts.length === 1 && cursor !== path.length);
  }
  function evaluateRobots(text, urlValue, agent = 'SEO-GEO-Frog') {
    const url = pageUrl(urlValue);
    if (!url) throw new Error('Use an HTTP or HTTPS URL without credentials.');
    const groups = parseRobots(text);
    const product = agent.toLowerCase();
    let best = 0;
    for (const group of groups) for (const token of group.agents) if (token !== '*' && product.includes(token)) best = Math.max(best, token.length);
    const matching = groups.filter(group => group.agents.some(token => best ? token !== '*' && token.length === best && product.includes(token) : token === '*'));
    const path = normalizePath(url.pathname + url.search);
    let winner = null;
    let specificity = -1;
    for (const group of matching) for (const rule of group.rules) {
      if (!matchesRule(path, rule.pattern)) continue;
      const length = new TextEncoder().encode(normalizePath(rule.pattern)).byteLength;
      if (length > specificity || length === specificity && rule.allow) { winner = rule; specificity = length; }
    }
    return {allowed: winner ? winner.allow : true, matchedRule: winner, matchedGroups: [...new Set(matching.flatMap(group => group.agents))]};
  }
  async function read(urlValue, {origin, signal, timeout = 4000, fetchImpl = globalThis.fetch, html = false} = {}) {
    const url = pageUrl(urlValue);
    if (!url || origin && url.origin !== origin) return {url: String(urlValue), state: 'unavailable', reason: 'Outside the authorized origin or invalid URL.'};
    if (signal?.aborted) return {url: url.href, state: 'stopped', reason: 'Stopped.'};
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, {once: true});
    const timer = setTimeout(abort, Math.max(1, timeout));
    let reader;
    try {
      const response = await fetchImpl(url.href, {credentials: 'omit', redirect: 'manual', referrerPolicy: 'no-referrer', signal: controller.signal});
      const result = {url: url.href, status: response.status, xRobotsTag: response.headers.get('x-robots-tag') || '', state: 'retrieved'};
      if (response.type === 'opaqueredirect' || response.status >= 300 && response.status < 400) return {...result, state: 'redirect', reason: 'Redirect not followed.'};
      if (response.url && pageUrl(response.url)?.origin !== url.origin) return {...result, state: 'unavailable', reason: 'Response moved outside the authorized origin.'};
      if (!response.ok) return {...result, state: 'http-error', reason: `HTTP ${response.status}`};
      let text = '';
      let bytes = 0;
      if (response.body) {
        reader = response.body.getReader();
        const decoder = new TextDecoder();
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          bytes += part.value.byteLength;
          if (bytes > MAX_BYTES) return {...result, state: 'unavailable', reason: 'Response exceeds the 256 KiB limit.'};
          text += decoder.decode(part.value, {stream: true});
        }
        text += decoder.decode();
      } else {
        text = await response.text();
        if (new TextEncoder().encode(text).byteLength > MAX_BYTES) return {...result, state: 'unavailable', reason: 'Response exceeds the 256 KiB limit.'};
      }
      if (controller.signal.aborted) return {...result, state: signal?.aborted ? 'stopped' : 'unavailable', reason: 'Stopped or timed out.'};
      const type = response.headers.get('content-type') || '';
      const looksHtml = /^\s*<(?:!doctype\s+html|html|head|body)\b/i.test(text);
      if (html && !/^(?:text\/html|application\/xhtml\+xml)\b/i.test(type) && !(looksHtml && !type)) return {...result, state: 'non-html', reason: 'Non-HTML response.'};
      if (!html && (/text\/html/i.test(type) || looksHtml)) return {...result, state: 'unavailable', reason: 'HTML returned instead of robots.txt.'};
      return {...result, text};
    } catch {
      return {url: url.href, state: signal?.aborted ? 'stopped' : 'unavailable', reason: 'Could not verify (network, permission or timeout).'};
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (reader) await reader.cancel().catch(() => {});
    }
  }
  const agentKinds = [
    ['Googlebot', 'Google Search crawling'], ['Bingbot', 'Bing Search crawling'],
    ['OAI-SearchBot', 'ChatGPT search crawling'], ['GPTBot', 'OpenAI model training'],
    ['Claude-SearchBot', 'Claude search crawling'], ['ClaudeBot', 'Anthropic model training'],
    ['PerplexityBot', 'Perplexity search crawling']
  ];
  async function inspectAccess(value, options = {}) {
    const url = pageUrl(value);
    if (!url) throw new Error('Use an HTTP or HTTPS URL without credentials.');
    const settings = {...options, origin: url.origin};
    const robots = options.robotsText !== undefined ? {state: 'retrieved', status: 200, text: String(options.robotsText)} : await read(new URL('/robots.txt', url).href, settings);
    const page = options.signal?.aborted ? {state: 'stopped'} : await read(url.href, {...settings, html: true});
    const known = robots.text !== undefined || robots.status === 404 || robots.status === 410;
    const result = {url: url.href, state: options.signal?.aborted ? 'stopped' : known ? 'complete' : 'unavailable', robotsStatus: robots.status, httpStatus: page.status, xRobotsTag: page.xRobotsTag || '', agents: [], notes: [notes.policy]};
    for (const [agent, purpose] of agentKinds) result.agents.push({agent, purpose, state: known ? 'evaluated' : 'unknown', ...(known ? evaluateRobots(robots.text || '', url.href, agent) : {allowed: null, matchedRule: null, matchedGroups: []})});
    if (!known) result.notes.push(`robots.txt: ${robots.reason || robots.state}; permission is unknown.`);
    if (robots.status === 404 || robots.status === 410) result.notes.push('No robots.txt was found; no robots.txt restrictions were inferred.');
    if (page.text === undefined) result.notes.push(`Page headers: ${page.reason || page.state}. A missing header observation is inconclusive.`);
    else result.notes.push('X-Robots-Tag shows headers exposed on this credential-free browser fetch. User-agent specific responses may differ.');
    if (robots.text !== undefined && !recognizableRobots(robots.text)) {
      result.state = 'unavailable';
      result.notes.push('Unrecognized robots.txt content; review manually.');
      result.agents.forEach(agent => {agent.state = 'unknown'; agent.allowed = null; agent.matchedRule = null; agent.matchedGroups = [];});
    }
    return result;
  }
  function pageSnapshot(doc, url) {
    const base = pageUrl(doc.querySelector('base[href]')?.getAttribute('href') || url, url)?.href || url;
    const canonicalElements = [...doc.querySelectorAll('link[rel~="canonical"]')];
    const canonicalValues = canonicalElements.map(node => pageUrl(node.getAttribute('href'), base)?.href || node.getAttribute('href') || '');
    const headings = [...doc.querySelectorAll('h1,h2,h3,h4,h5,h6')].map(node => clean(node.textContent)).filter(Boolean).slice(0,50);
    const main = doc.querySelector('main,[role="main"],article') || doc.body;
    const clone = main?.cloneNode(true);
    clone?.querySelectorAll('script,style,noscript,nav,footer,header,aside').forEach(node => node.remove());
    const text = clean(clone?.textContent).slice(0,40000);
    const links = [...doc.querySelectorAll('a[href]')].map(node => {
      const link = pageUrl(node.getAttribute('href'), base);
      return link && {url: link.href, text: clean(node.textContent || node.querySelector('img[alt]')?.getAttribute('alt')).slice(0,160)};
    }).filter(Boolean).slice(0,500);
    return {url, title: clean(doc.title).slice(0,500), description: clean(doc.querySelector('meta[name="description" i]')?.getAttribute('content')).slice(0,1000), canonical: canonicalValues[0] || '', canonicalValues, headings, text, links, incoming: 0};
  }
  async function scanSite(value, options = {}) {
    const target = pageUrl(value);
    if (!target) throw new Error('Use an HTTP or HTTPS URL without credentials.');
    const limit = Math.max(1, Math.min(100, Math.floor(Number(options.maxPages) || 25)));
    const result = {target: target.href, state: 'complete', attempted: 0, checked: 0, skipped: 0, pageLimit: limit, pages: [], failures: [], findings: [], notes: [notes.scope]};
    const deadline = Date.now() + Math.min(60000, Math.max(1000, Number(options.timeout) || 30000));
    const controller = new AbortController();
    const stop = () => controller.abort();
    if (options.signal?.aborted) stop();
    options.signal?.addEventListener('abort', stop, {once:true});
    const timer = setTimeout(stop, Math.max(1, deadline - Date.now()));
    const settings = {...options, origin: target.origin, signal: controller.signal};
    try {
      const robots = options.siteFiles?.robots || await read(new URL('/robots.txt', target).href, settings);
      if (controller.signal.aborted) return {...result, state: options.signal?.aborted ? 'stopped' : 'limited'};
      if (robots.text === undefined && ![404,410].includes(robots.status)) return {...result, state: 'unavailable', notes: [...result.notes, 'Could not read robots.txt; no pages scanned.']};
      const robotsText = robots.text || '';
      if (!recognizableRobots(robotsText)) return {...result, state: 'unavailable', notes: [...result.notes, 'Unrecognized robots.txt content; no pages scanned.']};
      const queue = [];
      const seen = new Set();
      let capped = false;
      function enqueue(value, base, explicit = false) {
        const url = pageUrl(value, base);
        if (!url || url.origin !== target.origin || seen.has(url.href)) return;
        if (/\/(?:logout|signout|log-out|sign-out|delete|remove)(?:\/|$)/i.test(url.pathname)) return;
        if (!explicit && (url.search || /\.(?:xml|json|pdf|png|jpe?g|gif|svg|webp|avif|zip|gz|mp[34]|css|js|txt|woff2?)$/i.test(url.pathname))) return;
        if (seen.size >= 500) { capped = true; return; }
        seen.add(url.href);
        if (!evaluateRobots(robotsText, url.href).allowed) {result.skipped++; return;}
        queue.push(url.href);
      }
      enqueue(target.href, target.href, true);
      enqueue('/', target.href, true);
      for (const file of options.siteFiles?.sitemaps || []) {
        if (!file.text || pageUrl(file.url)?.origin !== target.origin) continue;
        const xml = options.parseXml ? options.parseXml(file.text) : typeof DOMParser !== 'undefined' ? new DOMParser().parseFromString(file.text, 'application/xml') : null;
        if (!xml || xml.documentElement?.localName !== 'urlset' || xml.querySelector('parsererror')) continue;
        for (const node of xml.getElementsByTagNameNS('*','loc')) enqueue(node.textContent.trim(), file.url);
      }
      for (let cursor = 0; cursor < queue.length; cursor++) {
        if (controller.signal.aborted || Date.now() >= deadline) {result.state = options.signal?.aborted ? 'stopped' : 'limited'; break;}
        if (result.attempted >= limit) {result.state = 'limited'; break;}
        const url = queue[cursor];
        result.attempted++;
        const file = await read(url, {...settings, html: true, timeout: Math.min(4000, Math.max(1,deadline-Date.now()))});
        if (controller.signal.aborted) {result.state = options.signal?.aborted ? 'stopped' : 'limited'; break;}
        if (file.text === undefined) result.failures.push({url, status: file.status, state: file.state, reason: file.reason});
        else {
          try {
            const page = pageSnapshot(htmlDocument(file.text, options.parseHtml), url);
            result.pages.push(page);
            result.checked++;
            page.links.forEach(link => enqueue(link.url, url));
          } catch {result.failures.push({url,state:'unavailable',reason:'Could not parse HTML.'});}
        }
        options.onProgress?.({checked:result.checked, attempted:result.attempted, discovered:seen.size, skipped:result.skipped});
      }
      if (capped && result.state === 'complete') result.state = 'limited';
      const indexed = new Map(result.pages.map(page => [page.url,page]));
      for (const page of result.pages) for (const link of new Set(page.links.map(link => link.url))) if (link !== page.url && indexed.has(link)) indexed.get(link).incoming++;
      for (const [field, label] of [['title','title'],['description','meta description']]) {
        const duplicates = new Map();
        result.pages.forEach(page => {const key = clean(page[field]).toLowerCase(); if (key) {if (!duplicates.has(key)) duplicates.set(key, []); duplicates.get(key).push(page.url);}});
        for (const [value, urls] of duplicates) if (urls.length > 1) result.findings.push({kind:'duplicate',title:`Duplicate ${label}`,evidence:value.slice(0,500),urls});
      }
      for (const page of result.pages) {
        if (!page.title) result.findings.push({kind:'missing-title',title:'Missing page title',evidence:page.url,urls:[page.url]});
        const canon = pageUrl(page.canonical, page.url);
        if (page.canonicalValues.length > 1 || page.canonical && (!canon || canon.href !== page.url)) result.findings.push({kind:'canonical',title:'Review canonical destination',evidence:`${page.canonicalValues.length} canonical tag(s): ${page.canonicalValues.join(' | ')}. A different canonical can be intentional.`,urls:[page.url,...(canon ? [canon.href] : [])]});
        if (canon && indexed.has(canon.href) && indexed.get(canon.href).canonical && indexed.get(canon.href).canonical !== canon.href) result.findings.push({kind:'canonical-chain',title:'Canonical target points elsewhere',evidence:`${page.url} → ${canon.href} → ${indexed.get(canon.href).canonical}`,urls:[page.url,canon.href]});
        if (page.url !== target.origin + '/' && page.incoming < 2) result.findings.push({kind:'low-incoming',title:'Few incoming links in scanned pages',evidence:`${page.incoming} other scanned page(s) link here. Partial coverage cannot establish orphan status.`,urls:[page.url]});
      }
      for (const failure of result.failures) if ([404,410].includes(failure.status)) {
        const sources = result.pages.filter(page => page.links.some(link => link.url === failure.url)).map(page => page.url);
        if (sources.length) result.findings.push({kind:'broken-link',title:`Broken internal destination (HTTP ${failure.status})`,evidence:failure.url,urls:[failure.url,...sources]});
      }
      result.notes.push(`${result.attempted} page attempt(s), ${result.checked} HTML page(s), ${result.skipped} excluded by robots.txt. Query strings and trailing slashes remain significant.`);
      return result;
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort',stop);
    }
  }
  async function compareSource(value, rendered = {}, options = {}) {
    const url = pageUrl(value);
    if (!url) throw new Error('Use an HTTP or HTTPS URL without credentials.');
    const file = await read(url.href, {...options, origin:url.origin, html:true});
    const result = {url:url.href,state:file.state,httpStatus:file.status,fields:[],notes:['Source is a new credential-free fetch; it may differ due to cookies, personalization, experiments or changes since the rendered snapshot. This is not a Googlebot rendering simulation.']};
    if (file.text === undefined) {result.notes.push(file.reason || file.state); return result;}
    let doc;
    try { doc = htmlDocument(file.text, options.parseHtml); } catch {return {...result,state:'unavailable',notes:[...result.notes,'Could not parse HTML.']};}
    const source = pageSnapshot(doc,url.href);
    const description = (rendered.meta || []).find(meta => String(meta.name).toLowerCase() === 'description')?.content || rendered.description || '';
    const renderedHeadings = (rendered.headings || []).map(h => typeof h === 'string' ? h : clean(h.text));
    const sourceJson = [...doc.querySelectorAll('script[type="application/ld+json"]')].map(node => {try {return JSON.stringify(JSON.parse(node.textContent));} catch {return clean(node.textContent);}}).sort();
    const renderedJson = (rendered.jsonld || []).map(block => block.valid === false ? clean(block.raw) : JSON.stringify(block.data ?? block)).sort();
    const rows = [
      ['Title',source.title,clean(rendered.title)], ['Description',source.description,clean(description)],
      ['Canonical',source.canonical,rendered.canonical || ''], ['Headings',source.headings,renderedHeadings.slice(0,50)],
      ['JSON-LD',sourceJson,renderedJson]
    ];
    if (typeof rendered.mainText === 'string' || typeof rendered.text === 'string') rows.push(['Main content',source.text,clean(rendered.mainText ?? rendered.text).slice(0,40000)]);
    for (const [field,left,right] of rows) result.fields.push({field,source:left,rendered:right,changed:JSON.stringify(left)!==JSON.stringify(right)});
    result.state = 'complete';
    return result;
  }
  const tokens = text => [...new Set(clean(text).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [])].filter(word => !new Set(['the','and','for','with','this','that','from','your','have','what','how','are','was','our','you']).has(word));
  function suggestInternalLinks(scan, report = {}) {
    const target = pageUrl(report.url || scan?.target);
    if (!target || !Array.isArray(scan?.pages)) return [];
    const headings = (report.headings || []).filter(h => typeof h === 'string' || h.inContent !== false && h.exposed !== false).map(h => typeof h === 'string' ? h : h.text).join(' ');
    const topic = tokens(`${report.title || ''} ${headings}`);
    if (!topic.length) return [];
    const candidates = [];
    for (const page of scan.pages) {
      const url = pageUrl(page.url);
      if (!url || url.origin !== target.origin || url.href === target.href || page.links?.some(link => pageUrl(link.url,page.url)?.href === target.href)) continue;
      const text = `${page.title || ''} ${(page.headings || []).join(' ')} ${page.text || ''}`.slice(0,50000);
      const pageTokens = new Set(tokens(text));
      const matched = topic.filter(word => pageTokens.has(word));
      if (!matched.length) continue;
      const term = matched[0];
      const at = text.toLowerCase().indexOf(term);
      const excerpt = clean(text.slice(Math.max(0,at-70),at+180));
      candidates.push({url:url.href,title:page.title || url.pathname,anchor:clean(report.title || headings || matched.join(' ')).slice(0,100),evidence:`Shared topic terms: ${matched.join(', ')}. Passage: ${excerpt}. Review placement and wording in context.`,score:matched.length});
    }
    return candidates.sort((a,b)=>b.score-a.score || a.url.localeCompare(b.url)).slice(0,15);
  }
  const api = {pageUrl,parseRobots,evaluateRobots,inspectAccess,scanSite,compareSource,suggestInternalLinks};
  globalThis.FrogSiteTools = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
