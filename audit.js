/* Self-contained: executed in the isolated world of the current top-level page. */
function auditPage() {

  function collectPageInventory() {
    const attributes = node => Object.fromEntries([...node.attributes].map(a => [a.name, a.value]));
    const tags = [...document.querySelectorAll('meta')].map(node => ({attributes: attributes(node), html: node.outerHTML}));
    const scripts = [...document.scripts].map((node, index) => ({index: index + 1, src: node.getAttribute('src') ? node.src : '', type: node.type || 'classic', async: node.async, defer: node.defer, attributes: attributes(node), characters: node.textContent.length}));
    const rules = [
      ['jQuery', /(?:^|[/@])jquery(?:[.@/-]|$)/i], ['React', /(?:^|[/@])react(?:-dom)?(?:[.@/-]|$)/i],
      ['Vue', /(?:^|[/@])vue(?:[.@/-]|$)/i], ['Angular', /(?:^|[/@])(?:angular|@angular)(?:[.@/-]|$)/i],
      ['Next.js', /\/_next\//i], ['Nuxt', /\/_nuxt\//i], ['Svelte', /(?:^|[/@])svelte(?:[.@/-]|$)/i],
      ['Alpine.js', /(?:^|[/@])alpinejs(?:[.@/-]|$)/i], ['Bootstrap', /(?:^|[/@])bootstrap(?:[.@/-]|$)/i],
      ['Lodash', /(?:^|[/@])lodash(?:[.@/-]|$)/i], ['D3', /(?:^|[/@])d3(?:[.@/-]|$)/i],
      ['Three.js', /(?:^|[/@])three(?:[.@/-]|$)/i], ['GSAP', /(?:^|[/@])gsap(?:[.@/-]|$)/i],
      ['HTMX', /(?:^|[/@])htmx(?:[.@/-]|$)/i], ['Chart.js', /(?:^|[/@])chart(?:\.js|js)(?:[.@/-]|$)/i]
    ];
    const libraries = rules.flatMap(([name, pattern]) => {
      const evidence = scripts.filter(s => {try {const u = new URL(s.src); return s.src && pattern.test(u.hostname + u.pathname);} catch {return false;}}).map(s => s.src);
      return evidence.length ? [{name, evidence, signal: 'Script URL match'}] : [];
    });
    for (const [name, selector] of [['Next.js', 'script#__NEXT_DATA__'], ['Nuxt', '#__nuxt'], ['Angular', '[ng-version]']]) {
      if (document.querySelector(selector)) {
        const match = libraries.find(l => l.name === name);
        if (match) match.evidence.push(selector); else libraries.push({name, evidence: [selector], signal: 'DOM marker'});
      }
    }
    return {tags, scripts, libraries};
  }
  const all = (s) => [...document.querySelectorAll(s)];
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const meta = all('meta').map(e => ({name: e.getAttribute('name') || e.getAttribute('property') || e.getAttribute('http-equiv') || (e.hasAttribute('charset') ? 'charset' : ''), content: e.getAttribute('content') || e.getAttribute('charset') || ''}));
  const values = name => meta.filter(m => m.name.toLowerCase() === name).map(m => m.content);
  const checks = [];
  const add = (group, status, title, evidence, advice) => checks.push({group, status, title, evidence, advice});
  const presence = (group, title, value, advice) => add(group, value ? 'pass' : 'review', title, value || 'Not found in the rendered document.', advice);
  const titles = Array.from(document.head?.children || []).filter(node => node instanceof HTMLTitleElement);
  const title = clean(document.title);
  add('Metadata', titles.length === 1 && title ? 'pass' : 'issue', 'Page title', `${titles.length} title element(s); ${title.length} characters: ${title || '(empty)'}`, 'Use one descriptive, unique title.');
  if (title) add('Metadata', title.length < 20 || title.length > 65 ? 'review' : 'pass', 'Title length heuristic', `${title.length} characters. Search snippets vary by device and pixel width.`, 'Review whether the title communicates the topic concisely; these are guidelines, not ranking thresholds.');
  const descriptions = values('description');
  add('Metadata', descriptions.length === 1 && clean(descriptions[0]) ? 'pass' : 'review', 'Meta description', descriptions.join(' | ') || 'Missing', 'Write one useful page summary. Search engines may choose a different snippet.');
  if (descriptions[0]) add('Metadata', descriptions[0].length < 70 || descriptions[0].length > 170 ? 'review' : 'pass', 'Description length heuristic', `${descriptions[0].length} characters`, 'Check for a concise, informative summary; length alone does not determine quality.');
  const canonicals = all('link[rel~="canonical"]');
  let canonical = canonicals[0]?.href || '';
  let canonicalValid = false;
  try { canonicalValid = /^https?:$/.test(new URL(canonical).protocol); } catch {}
  add('Crawl signals', canonicals.length === 1 && canonicalValid ? 'pass' : 'review', 'Canonical URL', canonicals.map(e => e.href).join(' | ') || 'Missing', 'Use one valid canonical when appropriate. This audit cannot verify the destination or Google-selected canonical.');
  const robots = meta.filter(m => /^(robots|googlebot|bingbot|gptbot|chatgpt-user|oai-searchbot)$/i.test(m.name));
  const restricted = robots.some(m => /\b(noindex|none|nosnippet)\b/i.test(m.content));
  add('Crawl signals', restricted ? 'review' : 'pass', 'Robots meta directives', robots.map(m => `${m.name}: ${m.content}`).join('\n') || 'No supported robots meta directives found.', 'Confirm restrictions are intentional. robots.txt policy, HTTP X-Robots-Tag, and crawler-specific interpretation are not evaluated by this DOM check.');
  presence('Metadata', 'Document language', clean(document.documentElement.lang), 'Set the lang attribute on the html element to the page’s primary language, for example en or fr-CA. Verify that it matches the content.');
  presence('Metadata', 'Viewport', values('viewport').join(' | '), 'Use a mobile-friendly viewport and verify the page on mobile.');
  for (const name of ['og:title', 'og:description', 'og:image', 'og:url', 'twitter:card']) presence('Social', name, values(name).join(' | '), 'Provide relevant social preview metadata; this is not a ranking requirement.');
  const dupes = [...new Set(meta.map(m => m.name.toLowerCase()).filter(Boolean))].filter(n => values(n).length > 1 && !['og:image','og:video','og:audio'].includes(n));
  add('Metadata', dupes.length ? 'review' : 'pass', 'Repeated meta keys', dupes.join(', ') || 'No repeated singleton-style keys found.', 'Review repeated keys for conflicts; some metadata legitimately supports multiple values.');
  // Lightweight exposure check shared by the outline, landmarks, and AEO checks.
  const exposed = (e, disclosure = null) => {
    if (e.closest('[hidden],[aria-hidden="true" i],[inert],template')) return false;
    for (let node = e; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.contentVisibility === 'hidden') return false;
      if (node === e && (style.visibility === 'hidden' || style.visibility === 'collapse')) return false;
      if (node !== e && node !== disclosure && node.localName === 'details' && !node.open &&
          !node.querySelector(':scope > summary')?.contains(e)) return false;
    }
    return true;
  };

  // Look for common name sources without reading form values or claiming to compute the accessibility tree.
  function hasLabelContent(root, referenced = false) {
    const includeHidden = referenced && !exposed(root);
    const pending = [root];
    while (pending.length) {
      const node = pending.pop();
      if (node.nodeType === Node.TEXT_NODE && clean(node.textContent)) return true;
      if (node.nodeType !== Node.ELEMENT_NODE || node.matches('script,style,template,input,select,textarea')) continue;
      if (node !== root && !includeHidden && !exposed(node)) continue;
      if (clean(node.getAttribute('aria-label')) || clean(node.getAttribute('title'))) return true;
      if (node.localName === 'img' && clean(node.getAttribute('alt'))) return true;
      if (node.localName === 'svg') {
        if (clean(node.querySelector(':scope > title')?.textContent)) return true;
        continue;
      }
      for (const child of node.childNodes) pending.push(child);
    }
    return false;
  }
  function hasNameAttribute(node) {
    const ids = clean(node.getAttribute('aria-labelledby')).split(' ').filter(Boolean);
    return ids.some(id => {
      const label = document.getElementById(id);
      return label && label !== node && hasLabelContent(label, true);
    }) || Boolean(clean(node.getAttribute('aria-label')) || clean(node.getAttribute('title')));
  }
  const hasAssociatedLabel = node => Array.from(node.labels || []).some(label => hasLabelContent(label, true));

  function checkLabels(group, title, nodes, getProblem, advice) {
    const inspected = nodes.filter(node => exposed(node));
    const problems = [];
    inspected.forEach((node, index) => {
      const problem = getProblem(node);
      if (!problem) return;
      const type = node.localName === 'input' ? `[type=${node.type}]` : '';
      const id = node.id ? ` id=${JSON.stringify(node.id.slice(0,100))}` : '';
      problems.push(`#${index + 1} ${node.localName}${type}${id} · ${problem}`);
    });
    add(group, problems.length ? 'review' : 'pass', title,
      [`${problems.length} of ${inspected.length} exposed elements to review.`, ...problems.slice(0,8)].join('\n'), advice);
  }
  const buttonInputTypes = new Set(['button', 'submit', 'reset', 'image']);
  const isInput = node => node.localName === 'input';
  const fields = all('input,select,textarea').filter(node => !isInput(node) || (node.type !== 'hidden' && !buttonInputTypes.has(node.type)));
  checkLabels('Accessibility', 'Form field labels', fields, node => {
    if (hasNameAttribute(node) || hasAssociatedLabel(node)) return '';
    if (clean(node.getAttribute('placeholder'))) return 'Placeholder found without a persistent label.';
    return 'No associated label or accessible name detected.';
  }, 'Give each field a persistent, descriptive label. Prefer a visible label element linked by for and id, or wrap the field in the label. Use aria-labelledby when reusing visible text. Verify names in the accessibility tree.');

  const buttons = all('button,input,[role="button"]').filter(node => !isInput(node) || buttonInputTypes.has(node.type));
  checkLabels('Accessibility', 'Button names', buttons, node => {
    if (hasNameAttribute(node) || hasAssociatedLabel(node)) return '';
    if (isInput(node)) {
      if (node.type === 'image' && clean(node.getAttribute('alt'))) return '';
      if (node.type !== 'image' && clean(node.getAttribute('value'))) return '';
      if ((node.type === 'submit' || node.type === 'reset') && !node.hasAttribute('value')) return '';
    } else if (hasLabelContent(node)) return '';
    return 'No accessible name detected.';
  }, 'Use clear button text or give an icon-only button a descriptive accessible name. Use alt text that describes the action for image submit buttons. Verify names in the accessibility tree.');

  checkLabels('Accessibility', 'Embedded frame names', all('iframe'), node =>
    hasNameAttribute(node) ? '' : 'No descriptive title or accessible name detected.',
    'Give each embedded frame a descriptive title that identifies its contents. Review accessibility inside the embedded page separately.');

  const zoomRestrictions = [];
  for (const viewport of all('meta[name="viewport" i][content]')) {
    const directives = viewport.content.matchAll(/(?:^|[\s,;])(user-scalable|maximum-scale)\s*=\s*([^\s,;]+)/gi);
    for (const [, key, value] of directives) {
      const setting = key.toLowerCase();
      const limit = value.toLowerCase();
      if (setting === 'user-scalable' && ['no', '0'].includes(limit)) zoomRestrictions.push(`${setting}=${limit}`);
      if (setting === 'maximum-scale' && (limit === 'yes' || (Number(limit) >= 0 && Number(limit) < 2))) {
        zoomRestrictions.push(`${setting}=${limit.slice(0,80)}`);
      }
    }
  }
  add('Accessibility', zoomRestrictions.length ? 'review' : 'pass', 'Viewport zoom',
    zoomRestrictions.length ? `Settings that may restrict zoom: ${[...new Set(zoomRestrictions)].slice(0,8).join(', ')}.` : 'No recognized viewport settings limiting zoom below 200%.',
    'Remove viewport settings that disable or cap zoom. Test at 200% to make sure content and controls still work.');

  function auditTextContrast() {
    const counts = {measured: 0, below: 0, manual: 0, capped: false};
    const range = document.createRange();
    const advice = 'Use at least 4.5:1 for regular text and 3:1 for large text. Check any complex backgrounds, interactive states, form values and placeholders, and graphics separately.';
    if (!document.body || !range.getClientRects) {
      add('Accessibility', 'info', 'Text contrast', 'Rendered text measurements are unavailable.', advice);
      return null;
    }

    const styles = new WeakMap();
    function styleFor(element) {
      if (!styles.has(element)) styles.set(element, getComputedStyle(element));
      return styles.get(element);
    }
    function srgb(value) {
      const rgb = /^rgba?\(([\d.,\s]+)\)$/.exec(value);
      const modern = /^color\(srgb ([\d.\s/]+)\)$/.exec(value);
      if (!rgb && !modern) return null;
      const channels = (rgb || modern)[1].trim().split(/[,/\s]+/).map(Number);
      if (rgb) for (let i = 0; i < 3; i++) channels[i] /= 255;
      if (channels.length === 3) channels.push(1);
      return channels.length === 4 && channels.every(n => n >= 0 && n <= 1) ? channels : null;
    }
    const over = ([r,g,b,alpha], background) =>
      [r,g,b].map((channel, i) => channel * alpha + background[i] * (1 - alpha));
    const linear = channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    const luminance = ([r,g,b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
    const rgbText = color => `rgb(${color.map(channel => Math.round(channel * 25500) / 100).join(', ')})`;
    const ratioText = ratio => (Math.floor(ratio * 1000) / 1000).toFixed(3);
    const root = document.documentElement;
    const canvasUsesDark = styleFor(root).colorScheme?.includes('dark') &&
      (!styleFor(root).colorScheme.includes('light') || matchMedia('(prefers-color-scheme: dark)').matches);
    const forcedColors = matchMedia('(forced-colors: active)').matches;

    function measure(element, rects) {
      const style = styleFor(element);
      if (style.visibility !== 'visible') return null;
      const layers = [];
      let backdrop = null;
      let reason = forcedColors ? 'Forced colors are active.' : '';
      for (let node = element; node; node = node.parentElement) {
        const paint = styleFor(node);
        if (paint.opacity === '0' || paint.contentVisibility === 'hidden') return null;
        if (Number(paint.opacity) < 1 || paint.filter !== 'none' || paint.backdropFilter !== 'none' ||
            paint.mixBlendMode !== 'normal' || paint.transform !== 'none' || paint.scale !== 'none') {
          reason ||= 'Opacity, blending, filters, or transforms affect the colors or size.';
        }
        if (paint.clipPath !== 'none' || paint.clip !== 'auto' || (paint.maskImage && paint.maskImage !== 'none')) {
          reason ||= 'Clipping or masking affects the rendered text.';
        }
        if (backdrop || paint.display === 'contents') continue;
        if (paint.backgroundImage !== 'none' || paint.backgroundClip.includes('text')) {
          reason ||= 'Text over an image, gradient, or clipped background.';
        }
        const layer = srgb(paint.backgroundColor);
        if (!layer) reason ||= 'Background color is outside the supported sRGB formats.';
        else if (layer[3] === 1) backdrop = {node, color: layer};
        else if (layer[3] > 0) layers.push(layer);
        if (!backdrop && ['absolute', 'fixed'].includes(paint.position)) {
          reason ||= 'Positioned text may be over a different background.';
        }
      }
      if (!backdrop && canvasUsesDark) reason ||= 'The dark browser canvas has no explicit background color.';
      if (style.textShadow !== 'none' || Number.parseFloat(style.webkitTextStrokeWidth) > 0) {
        reason ||= 'Text shadow or outline affects the visible colors.';
      }
      const foreground = srgb(style.webkitTextFillColor || style.color);
      if (!foreground) reason ||= 'Text color is outside the supported sRGB formats.';
      if (reason) return {reason};
      if (foreground[3] === 0) return null;

      const rect = rects.find(box => box.left < innerWidth && box.right > 0 && box.top < innerHeight && box.bottom > 0);
      if (rect) {
        const x = (Math.max(rect.left, 0) + Math.min(rect.right, innerWidth)) / 2;
        const y = (Math.max(rect.top, 0) + Math.min(rect.bottom, innerHeight)) / 2;
        for (const hit of document.elementsFromPoint(x, y)) {
          if (hit === backdrop?.node) break;
          if (!hit.contains(element)) return {reason: 'Another element overlaps the sampled text.'};
        }
      }

      let background = backdrop ? backdrop.color.slice(0, 3) : [1, 1, 1];
      for (const layer of layers.reverse()) background = over(layer, background);
      const textColor = over(foreground, background);
      const lightness = [luminance(textColor), luminance(background)];
      const ratio = (Math.max(...lightness) + 0.05) / (Math.min(...lightness) + 0.05);
      const size = Number.parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 14 * 96 / 72 && Number(style.fontWeight) >= 700);
      return {ratio, minimum: large ? 3 : 4.5, textColor, background};
    }

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const failures = [];
    const manual = [];
    const maxSamples = 1000;
    let text;
    while ((text = walker.nextNode())) {
      const element = text.parentElement;
      if (!clean(text.textContent) || !element || !(element instanceof HTMLElement) ||
          element.closest('script,style,noscript,textarea,select,[hidden],[inert],[aria-hidden="true" i],:disabled,[aria-disabled="true" i]')) continue;
      range.selectNodeContents(text);
      const rects = [...range.getClientRects()].filter(rect => rect.width > 0 && rect.height > 0);
      if (!rects.length) continue;
      const result = measure(element, rects);
      if (!result) continue;
      if (counts.measured + counts.manual >= maxSamples) {
        counts.capped = true;
        break;
      }
      const location = element.id ? `${element.localName} id=${JSON.stringify(element.id.slice(0,80))}` : element.localName;
      const excerpt = `${location} · ${JSON.stringify(clean(text.textContent).slice(0,80))}`;
      if (result.reason) {
        counts.manual++;
        if (manual.length < 5) manual.push(`${excerpt}\n  ${result.reason}`);
      } else {
        counts.measured++;
        if (result.ratio < result.minimum) {
          counts.below++;
          if (failures.length < 8) failures.push(`${excerpt}\n  ${ratioText(result.ratio)}:1 · needs ${result.minimum}:1 · ${rgbText(result.textColor)} on ${rgbText(result.background)}`);
        }
      }
    }
    const evidence = [
      `${counts.measured} text samples measured. ${counts.below} below the WCAG AA minimum. ${counts.manual} need manual review.`,
      counts.capped ? `Sampling stopped after ${maxSamples} text samples. More text may remain.` : '',
      failures.length ? `Below minimum\n${failures.join('\n')}` : '',
      manual.length ? `Review manually\n${manual.join('\n')}` : ''
    ].filter(Boolean).join('\n\n');
    add('Accessibility', counts.below ? 'issue' : counts.manual || counts.capped ? 'review' : counts.measured ? 'pass' : 'info',
      'Text contrast', evidence, advice);
    return counts;
  }
  const contrast = auditTextContrast();

  const mains = all('main:not([role]),[role="main"]').filter(node => exposed(node));
  const main = mains[0] || document.body;
  const auxiliary = 'nav,aside,footer,dialog,[role="navigation"],[role="complementary"],[role="contentinfo"],[role="dialog"]';
  const inMainContent = node => !!main?.contains(node) && !node.closest(auxiliary);
  const headingEntries = [...(document.body?.querySelectorAll('h1,h2,h3,h4,h5,h6') || [])]
    .filter(node => node instanceof HTMLElement).map(node => {
      const level = Number(node.localName[1]);
      const isExposed = exposed(node);
      // A page title can sit in a hero/header outside the main landmark.
      const inContent = level === 1 ? !node.closest(auxiliary) : inMainContent(node);
      let text = clean(node.innerText ?? node.textContent);
      if (!text && isExposed) text = clean([...node.querySelectorAll('img[alt]')].filter(img => exposed(img)).map(img => img.alt).join(' '));
      return {node, level, text, exposed: isExposed, inContent};
    });
  const headings = headingEntries.map(({node, ...heading}) => heading);
  const contentHeadings = headingEntries.filter(h => h.exposed && h.inContent);
  const headingLabel = h => `H${h.level}: ${h.text.slice(0,160) || '(empty)'}`;
  function describeHeadingLevel(level) {
    const tags = headings.filter(h => h.level === level);
    const candidates = contentHeadings.filter(h => h.level === level);
    const labeled = candidates.filter(h => h.text);
    const hidden = tags.filter(h => !h.exposed).length;
    const outside = tags.length - hidden - candidates.length;
    const evidence = `${tags.length} <h${level}> tag(s) on the page; ${labeled.length} with text in the audited content, ${candidates.length - labeled.length} empty, ${hidden} hidden or inactive, ${outside} outside the audited content.`;
    return {candidates, labeled, evidence: [evidence, ...labeled.slice(0,8).map(headingLabel)].join('\n')};
  }
  const h1 = describeHeadingLevel(1);
  add('Content', h1.candidates.length === 1 && h1.labeled.length === 1 ? 'pass' : 'review',
    'Primary heading (H1)', h1.evidence,
    'Use a descriptive H1 for the page’s main topic. Check whether multiple exposed H1s make the main topic unclear; they are not automatically an SEO error.');
  const h2 = describeHeadingLevel(2);
  add('Content', h2.labeled.length && h2.labeled.length === h2.candidates.length ? 'pass' : 'review',
    'Section headings (H2)', h2.evidence,
    'Use descriptive H2s for the main sections and H3s for their subsections. A short page with no distinct sections may not need an H2. Remove empty headings or replace them with meaningful section titles.');
  const labeledHeadings = contentHeadings.filter(h => h.text);
  const emptyHeadings = contentHeadings.filter(h => !h.text);
  const skipped = labeledHeadings.flatMap((h, i) => {
    const prev = labeledHeadings[i - 1];
    if (h.level <= (prev ? prev.level + 1 : 2)) return [];
    return [prev ? `H${prev.level} → ${headingLabel(h)}` : `Outline starts at ${headingLabel(h)}`];
  });
  const outlineIssues = [...skipped, ...emptyHeadings.map(h => `Empty H${h.level}`)];
  add('Content', outlineIssues.length ? 'review' : labeledHeadings.length ? 'pass' : 'info', 'Heading hierarchy',
    outlineIssues.slice(0,10).join('\n') || (labeledHeadings.length ? 'No skipped levels or empty headings in the audited content.' : 'No exposed native headings in the audited content.'),
    'Nest headings one level at a time when starting a subsection. Returning to a higher level to start a new section is normal. Choose the level for its role in the outline and use CSS for its appearance.');
  const images = all('img');
  const missingAlt = images.filter(e => !e.hasAttribute('alt'));
  add('Content', missingAlt.length ? 'review' : 'pass', 'Image alternatives', `${missingAlt.length} of ${images.length} images lack alt attributes.\n${missingAlt.slice(0,8).map(e=>e.currentSrc || e.src).join('\n')}`, 'Add descriptive alt text to meaningful images; use alt="" for decorative images. Empty alt is not treated as missing.');
  const links = all('a[href]');
  checkLabels('Content', 'Link labels', links.filter(node => node.getAttribute('role') !== 'button'), node =>
    hasNameAttribute(node) || hasLabelContent(node) ? '' : 'No accessible name detected.',
    'Use descriptive link text or an accessible name that identifies the destination. Verify names in the accessibility tree.');
  const text = clean(main?.innerText);
  const words = text ? text.split(/\s+/).length : 0;
  add('Content', words < 100 ? 'review' : 'pass', 'Readable page text', `Approximately ${words} whitespace-separated words in ${mains.length ? 'the main landmark' : 'the page body'}.`, 'Ensure the page answers its intended question. Word count is a diagnostic, not a ranking target; segmentation varies by language.');
  const jsonld = all('script[type]').filter(e => e.type.toLowerCase().split(';')[0].trim() === 'application/ld+json').map((e,i) => {
    const raw = e.textContent;
    try { return {index:i+1, valid:true, data:JSON.parse(raw), raw}; }
    catch(error) { return {index:i+1, valid:false, error:error.message, raw}; }
  });
  const nodes = [];
  function walk(value, depth=0) {
    if (!value || typeof value !== 'object' || depth > 80) return;
    if (Array.isArray(value)) { value.forEach(v=>walk(v,depth+1)); return; }
    if (value['@type']) nodes.push(value);
    Object.values(value).forEach(v=>walk(v,depth+1));
  }
  jsonld.filter(b=>b.valid).forEach(b=>walk(b.data));
  const types = [...new Set(nodes.flatMap(n=>[n['@type']].flat()).map(String))];
  add('Structured data', !jsonld.length ? 'review' : jsonld.some(b=>!b.valid) ? 'issue' : 'pass', 'JSON-LD syntax', jsonld.length ? jsonld.map(b=>`Block ${b.index}: ${b.valid ? 'valid JSON' : b.error}`).join('\n') : 'No JSON-LD blocks found.', 'Fix JSON parse errors. Valid JSON is not schema validation or confirmation of rich-result eligibility.');
  presence('Structured data', 'Typed schema entities', types.join(', '), 'Use relevant schema.org types where they accurately describe visible content. Schema is not required for AI inclusion.');
  const noContext = jsonld.filter(b=> b.valid && !(Array.isArray(b.data) ? b.data.length > 0 && b.data.every(n=>n && n['@context']) : b.data && b.data['@context']));
  if (jsonld.some(b=>b.valid)) add('Structured data', noContext.length ? 'review' : 'pass', 'JSON-LD context', noContext.length ? `Review @context in block(s): ${noContext.map(b=>b.index).join(', ')}` : 'Top-level context found.', 'A schema.org context normally belongs at the document or graph root. Contexts are not remotely resolved by this audit.');
  const articleNodes = nodes.filter(n => [n['@type']].flat().some(t => /(^|\/)(Article|NewsArticle|BlogPosting|TechArticle)$/.test(String(t))));
  articleNodes.forEach((n,i) => {
    const missing = ['headline','author','datePublished'].filter(k=>!n[k]);
    add('Structured data', missing.length ? 'review' : 'pass', `Article details ${i+1}`, missing.length ? `Not found: ${missing.join(', ')}` : 'Headline, author, and publication date found.', 'Review type-specific requirements in Google Rich Results Test; verify facts against visible content.');
  });
  presence('GEO signals', 'Author attribution signal', values('author').join(', ') || (nodes.some(n=>n.author) ? 'Author property in structured data' : ''), 'For content that benefits from attribution, show who created it and their relevant expertise. Presence does not establish trust.');
  presence('GEO signals', 'Dates and freshness signals', all('time[datetime]').map(e=>e.dateTime).join(', ') || (nodes.some(n=>n.datePublished || n.dateModified) ? 'Dates in structured data' : ''), 'Use accurate visible dates where relevant. Freshness is topic-dependent.');
  const external = links.filter(e => {try {return /^https?:$/.test(new URL(e.href).protocol) && new URL(e.href).hostname !== location.hostname;}catch{return false;}});
  add('GEO signals', 'info', 'References and outbound links', `${external.length} external HTTP(S) links found. Their credibility and relevance were not assessed.`, 'Support factual claims with relevant primary sources where useful. Link count is not a quality score.');
  add('GEO signals', 'info', 'Content structure', `${all('main').length} main region(s), ${all('article').length} article(s), ${all('ul,ol').length} lists, ${all('table').length} tables.`, 'Make information easy to understand and quote. Semantic elements do not guarantee AI citations.');
  // Lightweight DOM semantics checks; this is not an accessibility conformance audit.
  add('Content',mains.length===1?'pass':'review','Semantic main landmark',
    `${mains.length} exposed main landmark(s) detected. Hidden, inert, and aria-hidden regions are excluded; complex ARIA role fallback and shadow DOM are not evaluated.`,
    'Identify the primary page content with one exposed main element, or a valid role="main" equivalent. Keep repeated navigation outside it. Hide inactive alternative layouts. Review nested documents and dialogs before changing landmarks; article and section are not substitutes for the main landmark.');
  const idCounts = new Map();
  for (const node of all('[id]')) {
    const id = node.getAttribute('id');
    if (id) idCounts.set(id, (idCounts.get(id) || 0) + 1);
  }
  const repeatedIds = [...idCounts].filter(([, count]) => count > 1);
  add('Content', repeatedIds.length ? 'issue' : 'pass', 'Duplicate element IDs',
    repeatedIds.length ? [`${repeatedIds.length} ID value(s) reused in the document.`, ...repeatedIds.slice(0,10).map(([id, count]) => `${JSON.stringify(id.slice(0,160))}: ${count} elements`)].join('\n') : 'No duplicate nonempty IDs found in the rendered document.',
    'Give each element a unique ID. When renaming IDs, update links to page sections, form labels, ARIA references, and CSS or JavaScript selectors that depend on them.');
  const navigation=all('nav:not([role]),[role="navigation"]').filter(node => exposed(node));
  const regionName=node=>{
    const ids=clean(node.getAttribute('aria-labelledby')).split(' ').filter(Boolean);
    const labelled=ids.map(id=>clean(document.getElementById(id)?.textContent)).filter(Boolean).join(' ');
    return labelled || clean(node.getAttribute('aria-label'));
  };
  const unnamedNav=navigation.filter(node=>!regionName(node));
  add('Content',navigation.length>1 && unnamedNav.length?'review':navigation.length?'pass':'info','Semantic navigation labels',
    `${navigation.length} exposed navigation landmark(s); ${unnamedNav.length} without a detected aria-label or resolved aria-labelledby text. Label uniqueness and equivalent navigation content need manual review.`,
    'Use nav for major navigation blocks, not every link group. When multiple navigation landmarks exist, label their purpose, such as Primary or Footer. Identical navigation can share a label; different navigation should have distinct names. A single navigation landmark does not require an explicit label. Do not add navigation where the page does not need it.');
  const customClicks=all('div[onclick],span[onclick]').filter(node => exposed(node));
  add('Content',customClicks.length?'review':'info','Native interactive elements',
    `${customClicks.length} exposed div/span element(s) with inline onclick handlers. Delegated event listeners, custom elements, keyboard behavior, and accessible names are not fully inspected.`,
    'Check what each control does before editing. Prefer button for actions and a with href for navigation; preserve styling, focus, keyboard behavior, and form semantics. Custom controls can be valid when their roles, names, states, and keyboard support are implemented correctly. Do not mechanically replace layout containers or treat this heuristic as proof of a WCAG failure.');
  const semanticTags=['header','nav','main','article','section','aside','footer','search','figure','figcaption','time','dl','ul','ol','table'];
  add('Content','info','Semantic HTML inventory',
    semanticTags.map(tag=>`${tag}: ${all(tag).filter(node => exposed(node)).length}`).join(' · '),
    'Use elements for their meaning: article for self-contained content, section for a thematic group, aside for complementary content, lists for related items, and tables for tabular data. Header and footer inside sections are not necessarily page landmarks. Generic div/span containers remain appropriate for layout. Presence or tag count does not prove correct semantics, accessibility, or improved search rankings. Inspect the accessibility tree and test keyboard and assistive-technology navigation.');
  // AEO checks inspect local signals, never predict answer-engine selection.
  const mainHeadings = contentHeadings.filter(h => inMainContent(h.node));
  const headingBoundaries = new Set(mainHeadings.map(h => h.node));
  const questionHeadings = mainHeadings.filter(h => /[?？]$/.test(h.text));
  const unanswered = questionHeadings.filter(({node: heading})=>{
    // Wrapped answers are supported; hidden and auxiliary headings do not end an answer.
    const details = heading.closest('details');
    const disclosure = details?.querySelector(':scope > summary')?.contains(heading) ? details : null;
    const walker=document.createTreeWalker(main,NodeFilter.SHOW_ELEMENT);
    walker.currentNode=heading;
    let next;
    while ((next=walker.nextNode())) {
      if (headingBoundaries.has(next) || (disclosure && !disclosure.contains(next))) break;
      if (next.matches('p,li,dd,td,blockquote') && inMainContent(next) && exposed(next, disclosure) && clean(next.innerText ?? next.textContent)) return false;
    }
    return true;
  });
  add('AEO signals', questionHeadings.length ? unanswered.length ? 'review' : 'pass' : 'info', 'Answers after question headings',
    questionHeadings.length ? `${unanswered.length} of ${questionHeadings.length} question headings have no detected answer paragraph, list item, definition, table cell, or quote before the next heading.\n${unanswered.slice(0,8).map(headingLabel).join('\n')}` : 'No headings ending in a question mark found in the main content. Question headings are optional; other languages and layouts may not be recognized.',
    'Where a heading asks a question, follow it with a direct, useful answer, then supporting detail. Verify relevance manually: text presence does not prove it answers the question. Do not add artificial FAQs to pages that do not need them.');
  const snippetMeta=meta.filter(m=>/^(robots|googlebot)$/i.test(m.name) && /(?:\b(?:noindex|none|nosnippet)\b|\bmax-snippet\s*:\s*0(?:\s|,|;|$))/i.test(m.content));
  const excluded=[...(main?.querySelectorAll('[data-nosnippet]') || [])];
  if(main?.hasAttribute('data-nosnippet')) excluded.push(main);
  const unsupportedExclusions=excluded.filter(e=>!e.matches('span,div,section'));
  add('AEO signals',snippetMeta.length || excluded.length ? 'review' : 'pass','Answer snippet restrictions',
    `${snippetMeta.map(m=>`${m.name}: ${m.content}`).join(' | ') || 'No restricting Google/general robots meta found.'} ${excluded.length} data-nosnippet region(s) in main content; ${unsupportedExclusions.length} on unsupported elements (Google supports span, div, and section). HTTP headers, robots.txt, and Search Console controls are not checked.`,
    'Confirm the publisher wants this content indexed or excerpted before changing controls. Keep intentional restrictions. If data-nosnippet is needed, use span, div, or section; its value is ignored, including false. Check HTTP X-Robots-Tag, robots.txt, CDN access, and Search Console separately. These Google controls do not establish access or inclusion for other answer engines.');
  const typed=(node,type)=>node && typeof node==='object' && [node['@type']].flat().some(t=>new RegExp('(^|/)'+type+'$').test(String(t)));
  const qaPages=nodes.filter(n=>typed(n,'FAQPage') || typed(n,'QAPage'));
  const qaProblems=[];
  const qaNotes=[];
  const hasText=v=>typeof v==='string' && clean(v);
  const reference=v=>v && typeof v==='object' && v['@id'] && !v['@type'];
  qaPages.forEach((page,i)=>{
    const label=`Q&A entity ${i+1}`;
    const isQA=typed(page,'QAPage');
    const questions=[page.mainEntity].flat().filter(Boolean);
    if(!questions.length) qaProblems.push(`${label}: missing mainEntity.`);
    if(isQA && questions.length>1) qaProblems.push(`${label}: QAPage should focus on one question, not an FAQ list.`);
    questions.forEach(q=>{
      if(reference(q)) {qaNotes.push(`${label}: Question reference needs manual resolution.`);return;}
      if(!typed(q,'Question') || !hasText(q.name)) qaProblems.push(`${label}: missing Question type or question name.`);
      const answers=(isQA ? [q.acceptedAnswer,q.suggestedAnswer] : [q.acceptedAnswer]).flat().filter(Boolean);
      if(isQA && q.answerCount===0 && !answers.length) {
        qaNotes.push(`${label}: unanswered question (answerCount: 0); do not invent an answer. Not eligible for a Google Q&A rich result.`);
        return;
      }
      if(isQA && (!Number.isInteger(q.answerCount) || q.answerCount<0)) qaProblems.push(`${label}: verify a nonnegative integer answerCount against the actual total answers.`);
      if(!answers.length) qaProblems.push(`${label}: missing ${isQA?'acceptedAnswer or suggestedAnswer':'acceptedAnswer'} text.`);
      for(const answer of answers) {
        if(reference(answer)) qaNotes.push(`${label}: Answer reference needs manual resolution.`);
        else if(!typed(answer,'Answer') || !hasText(answer.text)) qaProblems.push(`${label}: incomplete Answer type or text.`);
      }
    });
  });
  add('AEO signals',qaPages.length ? qaProblems.length ? 'review' : qaNotes.length ? 'info' : 'pass' : 'info','Q&A markup completeness',
    qaPages.length ? [...qaProblems,...qaNotes].join('\n') || `${qaPages.length} Q&A entities contain named questions and answer text. This is a basic shape check, not full validation or confirmation that content matches the page.` : 'No FAQPage or QAPage markup found. These are optional and are not required for AEO.',
    'Only repair markup that fits the actual page and matches reader-accessible content, including answers in expandable sections. FAQPage describes publisher-authored FAQs; Google has retired FAQ rich results. For Google QAPage, use one question where users can submit answers, subject to its documented exceptions; verify answerCount and required properties. An unanswered question may truthfully use answerCount: 0. Resolve references and validate with Schema.org and the current Google type guide where applicable. Never fabricate answers, authors, or eligibility; missing optional markup is not a fix request.');
  add('AEO signals','info','AEO writing tips',
    `${questionHeadings.length} question headings; ${main?.querySelectorAll('dl').length || 0} definition lists. Structure alone does not establish answer quality.`,
    'Answer the reader’s main question early. Define unfamiliar terms on first use. Use numbered steps for procedures and tables for meaningful comparisons. Support factual claims with primary sources and show relevant authorship. Keep dates accurate where freshness matters. These are editorial suggestions, not ranking requirements: use them only when they help the reader. No fixed answer length, keyword density, question-heading format, FAQ section, or special AI schema is required. Do not mass-produce repetitive answers or change dates without substantive updates; manually verify accuracy and usefulness.');
  add('Crawl signals', location.protocol === 'https:' ? 'pass' : 'review', 'HTTPS', location.protocol, 'Serve public pages over HTTPS.');
  const hreflang = all('link[rel~="alternate"][hreflang]').map(e=>({language:e.hreflang,url:e.href}));
  add('Metadata','info','Language alternatives', hreflang.length ? hreflang.map(e=>`${e.language}: ${e.url}`).join('\n') : 'No hreflang links found (optional for single-language pages).', 'For localized sites, verify valid language codes and reciprocal links separately.');
  return {inventory: collectPageInventory(), version:1, url:location.href, title, auditedAt:new Date().toISOString(), checks, contrast, meta, headings, jsonld, types, canonical, stats:{words, images:images.length, links:links.length, externalLinks:external.length}, limitations:['Rendered top-level DOM only; page scripts may add or change content after this snapshot.','DOM-only audit: public site-file retrieval is reported separately by the panel. No full site crawl, robots policy evaluation, link destination checks, field Core Web Vitals, or search index verification.','WCAG checks cover common markup and rendered HTML text over simple backgrounds. Verify complex backgrounds, interactive states, keyboard use, focus, non-text contrast, and text resizing separately.','JSON-LD is parsed locally; schema.org vocabulary, rich-result requirements, and visible-content consistency need separate validation.','AEO and GEO observations are heuristics, not predictions of rankings, citations, or AI inclusion. No special AI schema or llms.txt is required by this audit.']};
}
if (typeof module !== 'undefined') module.exports = {auditPage};
