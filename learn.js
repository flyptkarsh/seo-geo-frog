// Curated documentation only. URLs never come from the audited page.
const learningArticles = {
 semantics:['Semantic page regions','W3C WAI','https://www.w3.org/WAI/tutorials/page-structure/regions/'],
 landmarks:['Landmark region practices','W3C WAI','https://www.w3.org/WAI/ARIA/apg/practices/landmark-regions/'],
 buttons:['Button pattern and keyboard behavior','W3C WAI','https://www.w3.org/WAI/ARIA/apg/patterns/button/'],
 buttonNames:['Button names · WCAG 4.1.2','W3C WAI','https://www.w3.org/WAI/standards-guidelines/act/rules/97a4e1/'],
 formLabels:['Labeling form controls','W3C WAI','https://www.w3.org/WAI/tutorials/forms/labels/'],
 frameTitle:['Descriptive iframe titles','W3C WAI','https://www.w3.org/WAI/WCAG22/Techniques/html/H64'],
 zoom:['Viewport zoom · WCAG 1.4.4','W3C WAI','https://www.w3.org/WAI/standards-guidelines/act/rules/b4f0c3/'],
 contrast:['Minimum text contrast · WCAG 1.4.3','W3C WAI','https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html'],
 wcagBasics:['First review of accessibility','W3C WAI','https://www.w3.org/WAI/test-evaluate/preliminary/'],
 linkNames:['Accessible link names','W3C WAI','https://www.w3.org/WAI/standards-guidelines/act/rules/c487ae/'],
 elementIds:['Unique element IDs','WHATWG','https://html.spec.whatwg.org/multipage/dom.html#the-id-attribute'],
 htmlChecker:['HTML conformance checker','W3C','https://validator.w3.org/nu/'],
 sitemap:['Build and submit a sitemap','Google Search Central','https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap'],
 llms:['llms.txt proposal','llmstxt.org','https://llmstxt.org/'],
 title:['Titles in search results','Google Search Central','https://developers.google.com/search/docs/appearance/title-link'],
 description:['Meta descriptions and snippets','Google Search Central','https://developers.google.com/search/docs/appearance/snippet'],
 canonical:['Canonical URLs','Google Search Central','https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls'],
 robots:['Robots meta directives','Google Search Central','https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag'],
 language:['Document language · WCAG 3.1.1','W3C WAI','https://www.w3.org/WAI/WCAG22/Techniques/html/H57'],
 viewport:['Mobile viewport','MDN','https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/meta/name/viewport'],
 meta:['Metadata and social cards','MDN','https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Structuring_content/Webpage_metadata'],
 og:['Open Graph social previews','Open Graph','https://ogp.me/'],
 headings:['Headings and document structure','W3C WAI','https://www.w3.org/WAI/tutorials/page-structure/headings/'],
 alt:['Image alternative text','W3C WAI','https://www.w3.org/WAI/tutorials/images/'],
 links:['Link text and crawlable links','Google Search Central','https://developers.google.com/search/docs/crawling-indexing/links-crawlable'],
 content:['Helpful content and attribution','Google Search Central','https://developers.google.com/search/docs/fundamentals/creating-helpful-content'],
 qa:['Google QAPage requirements','Google Search Central','https://developers.google.com/search/docs/appearance/structured-data/qapage'],
 faq:['FAQPage vocabulary','Schema.org','https://schema.org/FAQPage'],
 aiGuide:['Generative AI search best practices','Google Search Central','https://developers.google.com/search/docs/fundamentals/ai-optimization-guide'],
 schema:['Structured data and JSON-LD','Google Search Central','https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data'],
 context:['JSON-LD contexts','W3C','https://www.w3.org/TR/json-ld11/#the-context'],
 article:['Article structured data','Google Search Central','https://developers.google.com/search/docs/appearance/structured-data/article'],
 dates:['Publication and update dates','Google Search Central','https://developers.google.com/search/docs/appearance/publication-dates'],
 geo:['AI search features and your website','Google Search Central','https://developers.google.com/search/docs/appearance/ai-features'],
 https:['HTTPS and TLS','MDN','https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Transport_Layer_Security'],
 hreflang:['Language alternatives and hreflang','Google Search Central','https://developers.google.com/search/docs/specialty/international/localized-versions'],
 ttfb:['Time to first byte (TTFB)','web.dev','https://web.dev/articles/ttfb'],
 fcp:['First contentful paint (FCP)','web.dev','https://web.dev/articles/fcp'],
 lcp:['Largest contentful paint (LCP)','web.dev','https://web.dev/articles/lcp'],
 cls:['Layout shifts and CLS','web.dev','https://web.dev/articles/cls'],
 tasks:['Long tasks and main-thread work','web.dev','https://web.dev/articles/optimize-long-tasks'],
 scripts:['Script loading, async and defer','MDN','https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/script'],
 resources:['Resource timing and byte sizes','MDN','https://developer.mozilla.org/en-US/docs/Web/API/PerformanceResourceTiming'],
 network:['Debug slow or failed requests','Chrome DevTools','https://developer.chrome.com/docs/devtools/network/'],
 images:['Responsive images and sizes','web.dev','https://web.dev/learn/images/responsive-images'],
 errors:['Debug JavaScript errors','Chrome DevTools','https://developer.chrome.com/docs/devtools/javascript/'],
 grades:['How Frog grades work','Project guide','https://github.com/flyptkarsh/seo-geo-frog/blob/main/docs/AUDIT-DETAILS.md#category-report-card-version-3'],
 prompts:['Using evidence-based fix prompts','Project guide','https://github.com/flyptkarsh/seo-geo-frog/blob/main/docs/AUDIT-DETAILS.md#finding-level-fix-prompts-version-32']
};
const learningCheckKeys = {
 'Semantic main landmark':['semantics','landmarks'], 'Semantic navigation labels':['landmarks'], 'Native interactive elements':['buttons'], 'Semantic HTML inventory':['semantics','htmlChecker'], 'Duplicate element IDs':['elementIds','htmlChecker'],
 'Form field labels':['formLabels'],'Button names':['buttonNames','buttons'],'Embedded frame names':['frameTitle'],'Viewport zoom':['zoom'],'Text contrast':['contrast'],
 'robots.txt availability':['robots'], 'Sitemap discovery':['sitemap'], 'llms.txt availability':['llms','geo'],
 'Answers after question headings':['content','headings'],'Answer snippet restrictions':['robots','geo'],'Q&A markup completeness':['qa','faq','schema'],'AEO writing tips':['content','aiGuide','geo'],
 'Page title':['title'],'Title length heuristic':['title'],'Meta description':['description'],'Description length heuristic':['description'],
 'Canonical URL':['canonical'],'Robots meta directives':['robots'],'Document language':['language'],'Viewport':['viewport'],
 'og:title':['og'],'og:description':['og'],'og:image':['og'],'og:url':['og'],'twitter:card':['meta'],
 'Repeated meta keys':['meta'],'Primary heading (H1)':['headings'],'Section headings (H2)':['headings'],'Heading hierarchy':['headings'],'Image alternatives':['alt'],
 'Link labels':['links','linkNames'],'Readable page text':['content'],'JSON-LD syntax':['schema'],'Typed schema entities':['schema'],'JSON-LD context':['context'],
 'Author attribution signal':['content','geo'],'Dates and freshness signals':['dates'],'References and outbound links':['links','content'],
 'Content structure':['headings','geo'],'HTTPS':['https'],'Language alternatives':['hreflang'],
 'Document TTFB':['ttfb'],'First contentful paint':['fcp'],'Observed LCP candidate':['lcp'],'Observed layout movement':['cls'],
 'Main-thread long tasks':['tasks'],'Potentially parser-blocking scripts':['scripts'],'Observed JavaScript payload':['resources','tasks'],
 'Resource budget':['resources'],'Slow recorded resources':['network'],'Exposed HTTP resource errors':['network'],
 'Broken loaded images':['network'],'Oversized image candidates':['images'],'Captured runtime and load errors':['errors'],
 'Runtime diagnostics unavailable':['errors']
};
function articlesForCheck(check) {
 return (learningCheckKeys[check.title] || (/^Article details \d+$/.test(check.title)?['article']:[])).map(key=>learningArticles[key]);
}
function articlesForSection(section) {
 const keys={overview:['grades','geo','schema','ttfb','errors'],seo:['title','description','canonical','robots','headings','alt','schema','context','article','geo','content','dates','language','hreflang','viewport','links','https','meta','og'],wcag:['wcagBasics','contrast','formLabels','buttonNames','linkNames','alt','headings','language','frameTitle','zoom'],previews:['title','description','og','meta'],speed:['ttfb','fcp','lcp','cls','resources','network','images'],javascript:['errors','tasks','scripts','resources','network'],explore:['meta','scripts','resources'],fixes:['prompts']}[section] || [];
 return keys.map(key=>learningArticles[key]);
}
if(typeof module!=='undefined')module.exports={learningArticles,learningCheckKeys,articlesForCheck,articlesForSection};
