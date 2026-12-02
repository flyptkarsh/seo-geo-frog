(function (root) {
  'use strict';

  const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();
  const stopWords = new Set(('a an and are as at be been being by can could did do does for from had has have how i if in into is it its may me my of on or our should that the their them there these they this those to was we were what when where which who why will with would you your').split(' '));
  const tokens = value => [...new Set((clean(value).toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(word => word.length > 1 && !stopWords.has(word)))];

  // This function is also passed directly to chrome.scripting.executeScript.
  // Keep every DOM helper inside it so the injected copy has no dependencies.
  function collectPageContext() {
    const tidy = value => String(value ?? '').replace(/\s+/g, ' ').trim();
    const ignored = 'script,style,template,noscript,nav,aside,footer,dialog,[role="navigation"],[role="complementary"],[role="contentinfo"],[role="dialog"],input,select,textarea';
    const visible = node => {
      if (!node || node.closest('[hidden],[inert],[aria-hidden="true" i]') || node.closest(ignored)) return false;
      for (let parent = node; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || style.contentVisibility === 'hidden') return false;
        if (parent.localName === 'details' && !parent.open && !parent.querySelector(':scope > summary')?.contains(node)) return false;
      }
      return true;
    };
    const region = [...document.querySelectorAll('main:not([role]),[role="main"]')].find(visible)
      || [...document.querySelectorAll('article')].find(visible) || document.body;
    let truncated = false;
    const textOf = element => {
      if (!element) return '';
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const pieces = [];
      let length = 0;
      let node;
      while ((node = walker.nextNode())) {
        if (!visible(node.parentElement)) continue;
        const text = tidy(node.textContent);
        if (!text) continue;
        const remaining = 200000 - length;
        if (remaining <= 0) { truncated = true; break; }
        pieces.push(text.slice(0, remaining));
        length += text.length + 1;
        if (text.length > remaining) { truncated = true; break; }
      }
      return pieces.join(' ');
    };
    const mainText = textOf(region);
    const headings = [];
    const passages = [];
    let heading = '';
    for (const node of region?.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,dt,dd,blockquote,td,th,figcaption') || []) {
      if (!visible(node)) continue;
      const text = textOf(node);
      if (/^H[1-6]$/.test(node.tagName)) {
        heading = text.slice(0,500);
        headings.push({level: Number(node.tagName[1]), text: heading});
      } else {
        // Read the smallest paragraph-like unit once rather than repeating nested lists.
        if (node.querySelector('p,li,dt,dd,blockquote,td,th')) continue;
        if (text && passages.length < 300) passages.push({text: text.slice(0,3000), heading});
        if (passages.length === 300 || text.length > 3000) truncated = true;
      }
    }
    if (!passages.length && mainText) passages.push({text: mainText.slice(0,3000), heading: headings[0]?.text || ''});
    const visibleDates = [...(region?.querySelectorAll('time[datetime],[itemprop="datePublished"],[itemprop="dateModified"]') || [])]
      .filter(visible).slice(0,100).map(node => ({
        value: tidy(node.getAttribute('datetime') || node.textContent).slice(0,100),
        text: tidy(node.textContent).slice(0,300),
        kind: node.getAttribute('itemprop') || 'time'
      }));
    for (const match of mainText.matchAll(/\b(\d{4}-\d{2}-\d{2})\b/g)) {
      if (visibleDates.length >= 100) break;
      if (!visibleDates.some(date => date.value === match[1])) visibleDates.push({value: match[1], text: match[1], kind: 'text'});
    }
    const visiblePrices = [];
    const pricePattern = /(?:\b(USD|EUR|GBP|CAD|AUD)\s*|([$€£])\s*)(\d+(?:[.,]\d{3})*(?:[.,]\d{1,2})?)(?!\d)|\b(\d+(?:[.,]\d{3})*(?:[.,]\d{1,2})?)\s*(USD|EUR|GBP|CAD|AUD)\b/g;
    for (const match of mainText.matchAll(pricePattern)) {
      if (visiblePrices.length >= 100) break;
      const raw = match[3] || match[4];
      const commaDecimal = /,\d{1,2}$/.test(raw) && !/\.\d{1,2}$/.test(raw);
      const value = Number(commaDecimal ? raw.replace(/\./g,'').replace(',','.') : raw.replace(/,/g,''));
      const symbol = match[2];
      const currency = match[1] || match[5] || ({'€':'EUR','£':'GBP'}[symbol] || '');
      visiblePrices.push({value, currency, symbol: symbol || '', text: match[0]});
    }
    return {
      url: location.href, title: tidy(document.title), mainText, passages, headings,
      visibleDates, visiblePrices,
      meta: [...document.querySelectorAll('meta[name],meta[property]')].slice(0,200).map(node => ({name: node.getAttribute('name') || node.getAttribute('property'), content: node.content})),
      truncated
    };
  }

  function analyzeAnswers(context, questions) {
    const list = (Array.isArray(questions) ? questions : String(questions || '').split(/\r?\n/))
      .map(value => clean(value).slice(0,2000)).filter(Boolean).slice(0,30);
    const passages = (context?.passages || []).slice(0,300).filter(passage => clean(passage.text));
    const results = list.map(question => {
      const terms = tokens(question);
      const ranked = passages.map(passage => {
        // Heading overlap provides context but cannot turn an unrelated paragraph into an answer.
        const words = new Set(tokens(passage.text));
        const matchedTerms = terms.filter(term => words.has(term));
        const coverage = terms.length ? matchedTerms.length / terms.length : 0;
        const headingMatches = tokens(passage.heading).filter(term => terms.includes(term)).length;
        return {text: clean(passage.text).slice(0,1200), heading: clean(passage.heading), matchedTerms, coverage, headingMatches};
      }).filter(passage => passage.matchedTerms.length >= Math.min(2, terms.length) && terms.length > 0)
        .sort((a,b) => b.coverage - a.coverage || b.headingMatches - a.headingMatches);
      const best = ranked[0];
      const coverage = Math.round((best?.coverage || 0) * 100);
      return {
        question, state: !best ? 'missing' : coverage >= 65 ? 'matched' : 'review', coverage,
        passages: ranked.slice(0,3).map(({headingMatches, ...passage}) => passage),
        missingTerms: terms.filter(term => !best?.matchedTerms.includes(term)),
        note: terms.length ? 'Word overlap identifies passages to review; it does not establish that the question is answered correctly.' : 'Add a specific topic or subject to this question so a passage can be matched.'
      };
    });
    return {
      method: 'Local word-overlap matching against visible content passages; headings provide context only.', results,
      limitations: ['Matches require editorial review for relevance, accuracy, intent, synonyms, and completeness.', 'Missing means no passage matched this heuristic, not proof that the page lacks an answer.', ...(context?.truncated ? ['Page context was sampled; some passages were omitted.'] : [])]
    };
  }

  function checkSchemaConsistency(report, context) {
    const findings = [];
    const nodes = [];
    let capped = false;
    const visit = (value, depth = 0) => {
      if (depth > 32 || nodes.length >= 2000) { capped = true; return; }
      if (Array.isArray(value)) { for (const item of value) { visit(item, depth + 1); if (nodes.length >= 2000) { capped = true; break; } } return; }
      if (!value || typeof value !== 'object') return;
      nodes.push(value);
      for (const [key, item] of Object.entries(value)) if (key !== '@context') visit(item, depth + 1);
    };
    for (const block of report?.jsonld || []) if (block.valid && block.data) visit(block.data);
    const add = (status, title, evidence, advice) => {
      if (findings.length >= 300) { capped = true; return; }
      findings.push({status, title, evidence, advice});
    };
    let pageUrl;
    try { pageUrl = new URL(report.url || context.url); pageUrl.hash = ''; } catch {}
    const resolveId = id => {
      try { return new URL(id, pageUrl?.href).href; } catch { return null; }
    };
    const definitions = new Set();
    for (const node of nodes) {
      if (typeof node['@id'] === 'string' && Object.keys(node).some(key => !['@id','@type','@context'].includes(key))) {
        const id = resolveId(node['@id']);
        if (id) definitions.add(id);
      }
    }
    const seenReferences = new Set();
    for (const node of nodes) {
      const id = typeof node['@id'] === 'string' ? resolveId(node['@id']) : null;
      if (!id || definitions.has(id) || seenReferences.has(id) || Object.keys(node).some(key => !['@id','@type','@context'].includes(key))) continue;
      seenReferences.add(id);
      let internal = false;
      try { const reference = new URL(id); reference.hash = ''; internal = reference.href === pageUrl?.href; } catch {}
      add(internal ? 'review' : 'info', internal ? 'Unresolved local schema reference' : 'External schema reference', id,
        internal ? 'No entity definition for this ID was found across the page’s JSON-LD blocks. Check the intended relationship and definition.' : 'This reference points beyond this page. Its target was not fetched or validated.');
    }
    const visibleText = clean(context?.mainText).toLocaleLowerCase();
    const containsPhrase = value => {
      const phrase = clean(value).toLocaleLowerCase();
      return phrase.length > 0 && visibleText.includes(phrase);
    };
    const compared = new Set();
    for (const node of nodes) {
      const type = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
      const headline = typeof node.headline === 'string' ? clean(node.headline) : '';
      const name = type.some(value => /(?:^|[/#])(Product|Service|LocalBusiness|Organization)$/.test(String(value))) && typeof node.name === 'string' ? clean(node.name) : '';
      for (const [label, value] of [['headline',headline],['name',name]]) {
        if (!value || compared.has(label + value)) continue;
        compared.add(label + value);
        const matches = containsPhrase(value);
        add(matches ? 'pass' : 'review', `Structured ${label} and visible content`, value,
          matches ? 'The same text was found in sampled visible content. Meaning and relevance still require review.' : 'This exact wording was not found in sampled visible content. Check for a real disagreement, alternate wording, or omitted content before changing it.');
      }
      for (const property of ['datePublished','dateModified']) {
        if (typeof node[property] !== 'string') continue;
        const value = node[property].match(/^\d{4}-\d{2}-\d{2}/)?.[0];
        if (!value || compared.has(property + value)) continue;
        compared.add(property + value);
        const dates = (context?.visibleDates || []).filter(date => date.kind === property);
        const candidates = dates.length ? dates : (context?.visibleDates || []).filter(date => !['datePublished','dateModified'].includes(date.kind));
        const matches = candidates.some(date => {
          // A machine-readable datetime attribute alone is not visible date evidence.
          // Direct callers may supply already-normalized date records without text.
          if (!Object.hasOwn(date,'text')) return String(date.value).startsWith(value);
          const text = clean(date.text);
          if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0,10) === value;
          if (!/[A-Za-z]{3}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4}/.test(text)) return false;
          const parsed = Date.parse(text);
          if (!Number.isFinite(parsed)) return false;
          const dateValue = new Date(parsed);
          const normalized = `${dateValue.getFullYear()}-${String(dateValue.getMonth()+1).padStart(2,'0')}-${String(dateValue.getDate()).padStart(2,'0')}`;
          return normalized === value;
        });
        add(matches ? 'pass' : 'review', `Structured ${property} and visible dates`, `${property}: ${value}${candidates.length ? ` · Visible: ${candidates.map(date => date.value).join(', ')}` : ' · No comparable visible date was detected.'}`,
          matches ? 'A corresponding visible date was found. Confirm the date describes the same event.' : 'Compare the publication or update event manually. Different date formats, hidden content, and multiple entities can require context.');
      }
      for (const property of ['price','lowPrice','highPrice']) {
        const raw = node[property];
        if (!['number','string'].includes(typeof raw) || !/^\d+(?:\.\d+)?$/.test(String(raw))) continue;
        const amount = Number(raw);
        const currency = clean(node.priceCurrency).toUpperCase();
        const key = `${property}:${amount}:${currency}`;
        if (compared.has(key)) continue;
        compared.add(key);
        const prices = context?.visiblePrices || [];
        // A bare dollar symbol does not identify USD, CAD, AUD, or another dollar currency.
        const compatible = prices.filter(price => !currency || currency === price.currency);
        const matches = compatible.some(price => Math.abs(Number(price.value) - amount) < 0.00001);
        add(matches ? 'pass' : 'review', `Structured ${property} and visible prices`, `${currency ? currency + ' ' : ''}${amount}${prices.length ? ` · Visible: ${prices.map(price => price.text || `${price.currency} ${price.value}`).join(', ')}` : ' · No visible price was detected.'}`,
          matches ? 'The amount was found in visible content. Confirm currency, product variant, taxes, and availability manually.' : 'Check the amount against the same offer or variant. This local comparison cannot determine which visible price belongs to each offer.');
      }
    }
    if (!nodes.length) add('info', 'No comparable structured data', 'No valid JSON-LD objects were available.', 'Add structured data only when it accurately describes the page and serves a relevant use case.');
    if (nodes.length && !findings.length) add('info', 'No supported comparisons', 'Valid JSON-LD was found, but no supported headline, entity name, price, date, or reference comparison was available.', 'Inspect the JSON-LD manually or use the appropriate schema validator.');
    return {
      findings, counts: {pass: findings.filter(item => item.status === 'pass').length, review: findings.filter(item => item.status === 'review').length, info: findings.filter(item => item.status === 'info').length},
      limitations: ['Local comparisons are heuristics, not full schema.org validation or rich-result eligibility checks.', 'Visible text matches do not establish factual accuracy or that two values describe the same entity.', 'External references are not fetched.', ...(capped || context?.truncated ? ['Input was sampled; some entities or visible content were omitted.'] : [])]
    };
  }

  // Standalone injection: overlays never change the target element’s attributes or styles.
  function highlightFinding(finding) {
    const key = '__seoGeoFrogHighlightCleanup';
    if (typeof globalThis[key] === 'function') globalThis[key]();
    if (!finding) return {state:'cleared', count:0, message:'Page highlights cleared.'};
    const tidy = value => String(value ?? '').replace(/\s+/g, ' ').trim();
    const visible = node => {
      if (node.closest('[hidden],[inert],[aria-hidden="true" i],script,style,template')) return false;
      for (let parent = node; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || style.contentVisibility === 'hidden') return false;
        if (parent.localName === 'details' && !parent.open && !parent.querySelector(':scope > summary')?.contains(node)) return false;
      }
      return true;
    };
    const all = selector => [...document.querySelectorAll(selector)];
    const hasLabelContent = (node, includeHidden = false) => {
      if (!node) return false;
      if (tidy(node.getAttribute('aria-label')) || tidy(node.getAttribute('title'))) return true;
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      let text;
      while ((text = walker.nextNode())) if (tidy(text.textContent) && !text.parentElement.closest('script,style,template') && (includeHidden || visible(text.parentElement))) return true;
      return [...node.querySelectorAll('img[alt],svg')].some(child => (includeHidden || visible(child)) && tidy(child.localName === 'img' ? child.alt : child.querySelector(':scope > title')?.textContent));
    };
    const hasName = node => tidy(node.getAttribute('aria-label')) || tidy(node.getAttribute('title'))
      || tidy(node.getAttribute('aria-labelledby')).split(' ').filter(Boolean).some(id => hasLabelContent(document.getElementById(id), true));
    const contentRegion = all('main:not([role]),[role="main"]').find(visible) || document.body;
    const auxiliary = 'nav,aside,footer,dialog,[role="navigation"],[role="complementary"],[role="contentinfo"],[role="dialog"]';
    const contentHeadings = all('h1,h2,h3,h4,h5,h6').filter(node => visible(node) && !node.closest(auxiliary) && (node.localName === 'h1' || contentRegion?.contains(node)));
    let candidates;
    switch (finding.title) {
      case 'Primary heading (H1)': candidates = contentHeadings.filter(node => node.localName === 'h1'); break;
      case 'Section headings (H2)': candidates = contentHeadings.filter(node => node.localName === 'h2'); break;
      case 'Heading hierarchy': {
        let previous = 1;
        candidates = contentHeadings.filter(node => {
          const level = Number(node.localName[1]);
          const issue = !tidy(node.textContent) || level > previous + 1;
          if (tidy(node.textContent)) previous = level;
          return issue;
        });
        break;
      }
      case 'Image alternatives': candidates = all('img:not([alt])'); break;
      case 'Link labels': candidates = all('a[href]:not([role="button"])').filter(node => !hasName(node) && !hasLabelContent(node)); break;
      case 'Form field labels': candidates = all('input,select,textarea').filter(node => !['hidden','button','submit','reset','image'].includes(node.type) && !hasName(node) && ![...(node.labels || [])].some(label => hasLabelContent(label, true))); break;
      case 'Button names': candidates = all('button,input[type="button"],input[type="submit"],input[type="reset"],input[type="image"],[role="button"]').filter(node => {
        if (hasName(node) || [...(node.labels || [])].some(label => hasLabelContent(label, true))) return false;
        if (node.localName !== 'input') return !hasLabelContent(node);
        if (node.type === 'image') return !tidy(node.alt);
        if (['submit','reset'].includes(node.type) && !node.hasAttribute('value')) return false;
        return !tidy(node.value);
      }); break;
      case 'Embedded frame names': candidates = all('iframe').filter(node => !hasName(node)); break;
      case 'Duplicate element IDs': {
        const groups = new Map();
        for (const node of all('[id]')) if (node.id) groups.set(node.id, [...(groups.get(node.id) || []), node]);
        candidates = [...groups.values()].filter(group => group.length > 1).flat();
        break;
      }
      case 'Semantic main landmark': candidates = all('main:not([role]),[role="main"]'); break;
      case 'Semantic navigation labels': candidates = all('nav:not([role]),[role="navigation"]').filter(node => !tidy(node.getAttribute('aria-label')) && !tidy(node.getAttribute('aria-labelledby')).split(' ').filter(Boolean).some(id => tidy(document.getElementById(id)?.textContent))); break;
      case 'Native interactive elements': candidates = all('div[onclick],span[onclick]'); break;
      case 'Broken loaded images': candidates = all('img').filter(node => node.complete && node.currentSrc && node.naturalWidth === 0); break;
      case 'Answer snippet restrictions': candidates = all('[data-nosnippet]').filter(node => contentRegion?.contains(node)); break;
      default: return {state:'unsupported', count:0, message:'This finding has no reliable visible element to highlight. Review its evidence in the panel.'};
    }
    const targets = [...new Set(candidates)].filter(node => node !== document.body && node !== document.documentElement && visible(node)).slice(0,40);
    if (!targets.length) return {state:'not-found', count:0, message:'No affected visible element was found. Missing markup and page-level findings may have no element to outline.'};
    const host = document.createElement('div');
    host.setAttribute('aria-hidden','true');
    host.dataset.seoGeoFrogHighlight = 'true';
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;contain:strict;';
    const shadow = host.attachShadow({mode:'closed'});
    const outlines = targets.map(() => {
      const outline = document.createElement('div');
      outline.style.cssText = 'position:absolute;box-sizing:border-box;border:3px solid #e11d48;background:rgba(225,29,72,.08);border-radius:3px;pointer-events:none;';
      shadow.append(outline);
      return outline;
    });
    document.documentElement.append(host);
    const position = () => targets.forEach((node,index) => {
      const rect = node.getBoundingClientRect();
      const outline = outlines[index];
      outline.style.display = node.isConnected && visible(node) && rect.width > 0 && rect.height > 0 ? 'block' : 'none';
      outline.style.left = `${rect.left - 3}px`; outline.style.top = `${rect.top - 3}px`;
      outline.style.width = `${rect.width + 6}px`; outline.style.height = `${rect.height + 6}px`;
    });
    let timer;
    const cleanup = () => {
      clearTimeout(timer); window.removeEventListener('scroll',position,true); window.removeEventListener('resize',position);
      host.remove(); if (globalThis[key] === cleanup) delete globalThis[key];
    };
    globalThis[key] = cleanup;
    window.addEventListener('scroll',position,true); window.addEventListener('resize',position);
    timer = setTimeout(cleanup,12000);
    if (typeof targets[0].scrollIntoView === 'function') targets[0].scrollIntoView({block:'center',behavior:'instant'});
    position();
    return {state:'highlighted', count:targets.length, message:`${targets.length} affected element${targets.length === 1 ? '' : 's'} outlined for 12 seconds.`};
  }

  const api = {collectPageContext, analyzeAnswers, checkSchemaConsistency, highlightFinding};
  root.FrogContentTools = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
