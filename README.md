# SEO/GEO Frog

A Chrome side-panel auditor for developers, publishers, and founders improving a website. Inspect the page, find the evidence behind an SEO or accessibility issue, and turn it into a fix you can verify. Core audits run locally, with no account or runtime dependency.

[Product overview](https://6767publishing.com/seo-geo-frog) · [Install locally](#install-locally) · [Audit guide](docs/AUDIT-DETAILS.md) · [Releases](https://github.com/flyptkarsh/seo-geo-frog/releases) · [Contribute](CONTRIBUTING.md)

[![Unit and Chromium checks](https://github.com/flyptkarsh/seo-geo-frog/actions/workflows/test.yml/badge.svg)](https://github.com/flyptkarsh/seo-geo-frog/actions/workflows/test.yml)

![SEO/GEO Frog side-panel overview using an example website](docs/overview.png)

## What you can finish with it

- **Investigate a page before changing it.** Review metadata, structured data, headings, accessibility checks, search and social previews, performance observations, and JavaScript errors in one panel.
- **Check whether a fix helped.** Save a local audit baseline, make the change in your website, then compare fixed, new, unresolved, and unmeasured findings.
- **Move from diagnosis to implementation.** Copy an editable, evidence-backed fix prompt into Claude, Codex, Cursor, or another coding tool with your repository. Review the change and run the audit again.

For a quick first session, [load the extension](#install-locally), open a page you own, and click the frog toolbar icon to authorize that origin. Pick one finding, inspect its evidence, and verify the result after fixing it. The screenshot above uses a controlled example.

## Why it is designed this way

1. **Access should be explicit.** Core audits inspect the authorized page locally. Optional Search Console and OpenAI connections are user-started, request their own host permissions, and explain what they send. See [connection setup and data flow](docs/CONNECTIONS.md).
2. **A useful scan needs a budget.** Site scans stay on the audited origin, omit credentials, and attempt at most 25 pages within 30 seconds. Per-response size and timeout limits keep partial results useful without pretending to establish whole-site health.
3. **Evidence comes before the grade.** Missing measurements stay visible. A category grade summarizes disclosed local checks; it is not a search-ranking prediction, an accessibility certification, or a promise of AI citations. [The audit guide](docs/AUDIT-DETAILS.md) explains the checks and their limits.

## Features

The **Optimize** workspace adds these workflows (see [tool details](docs/OPTIMIZE.md)):

- **Audit history and fix verification:** explicitly save up to 20 local baselines and compare fixed, new, unresolved, and unmeasured findings.
- **Sitewide SEO scan:** user-started, bounded same-origin crawling for duplicate metadata, broken internal HTML destinations, canonical conflicts, and incoming links.
- **On-page highlights:** outline affected visible elements from a finding without changing their styles; clear them manually or let them expire.
- **Crawler policy debugger:** show the robots.txt rule applying to named search and training crawlers, alongside exposed HTTP X-Robots-Tag headers.
- **Original versus rendered HTML:** compare a fresh public response with the current page's metadata, headings, main text, and JSON-LD.
- **Answer coverage:** match audience questions to visible passage evidence for editorial review, without generating answers or changing grades.
- **Structured data consistency:** review visible names, headlines, prices, and dates against schema and resolve local references across blocks.
- **Internal linking suggestions:** find relevant scanned pages that do not already link to the audited page, with topic evidence and an anchor to review.
- **Search Console:** inspect Google's indexed version using a short-lived session token or publisher-configured Google sign-in.
- **AI citation tracking:** run optional OpenAI web-search API tests or import labeled consumer observations; retain actual citations, competitor domains, timestamps, model, and provenance.

Existing audit tools:

- **SEO and structured data:** inspect titles, meta descriptions, canonical and robots tags, headings, images, links, and JSON-LD syntax and basic fields.
- **GEO signals:** review content structure, attribution, and dates where relevant.
- **Site files:** retrieve root robots.txt and llms.txt plus up to three sitemap candidates from robots.txt and common root paths. Responses include HTTP status, format observations, and honest missing/blocked states. Requests omit credentials, stay on the audited origin, and do not follow redirects. llms.txt is optional.
- **Backlinks** includes a user-started internal site scan and a button for the free external backlink checker. The internal scan checks up to 25 public HTML pages on the audited origin, starting at the homepage and using discovered links and already retrieved sitemap URLs. Results include referring pages, anchor text, and rel attributes. The external button opens Ahrefs, where you can paste the audited URL.
- **Semantic HTML:** check for a descriptive H1 and H2s, spot empty headings and skipped levels, and inspect the native H1–H6 outline. Hidden headings and headings in navigation, sidebars, or footers do not satisfy the main-content checks. Also check main landmarks, navigation labels, duplicate IDs, and inline click handlers on div/span elements. A short page with no distinct sections may not need an H2. These checks inspect the rendered page; use a markup validator to check the source HTML.
- The **WCAG** tab checks text contrast over solid backgrounds and lists common accessibility issues with labels, links, iframes, zoom settings, image alt attributes, headings, and page language. Review complex backgrounds, keyboard access, and visible focus manually. [W3C accessibility checklist](https://www.w3.org/WAI/test-evaluate/preliminary/)
- **AEO checks and tips:** Review unanswered question headings, publisher snippet controls, and the basic shape of existing optional Q&A markup. Recommendations prioritize useful, accurate answers and preserve intentional restrictions. FAQ and community Q&A have different requirements; unanswered QAPage questions and unresolved references require context, not fabricated content. No mandatory FAQs, word quotas, special AI schema, or citation guarantees. The AEO grade measures local heuristics, not answer quality or search eligibility.
- **Overall grade badge:** Shows the page’s A–F grade, averaging available category scores with at least three graded categories. Green A/B, amber C, orange D, red F; `?` means insufficient data. The overview and tooltip disclose coverage. Clears on navigation or audit failure and refreshes on Reaudit. Pin Frog to see it; auditing still requires site access and the side panel.
- **Report cards:** A–F category grades with a disclosed rubric and prioritized improvement bullets.
- **Previews:** dedicated icon tabs for approximate Google, Bing, Facebook, LinkedIn, and X cards.
- **Speed:** available navigation timings, resource sizes, blocking-script candidates, and image sizing.
- **Explore:** search every rendered meta tag, detected JavaScript library, and script element. Expand tags for complete attributes and scripts for loading details. Library matches show URL or DOM evidence; bundled dependencies and exact versions may be unavailable. This is a top-level page snapshot, refreshed with Reaudit.
- **JavaScript:** observe new runtime errors, unhandled rejections, resource failures, and long tasks after monitoring starts.
- **Fix prompts:** generate editable prompts for individual findings or a collection of actionable items. Copy them into Claude, Codex, Cursor, or another coding tool with your repository.
- **Search findings:** filter by title, category, evidence, or fix advice. Each audit tab remembers its own filters during the current page session; Escape clears the search and Clear filters shows all checks. WCAG categories include both accessibility checks and related SEO observations.
- **Learn as you audit:** each finding links to explanatory documentation, with a compact concept guide for every tab.
- **Native side panel:** compact glass styling, manual reaudit, and automatic refresh on authorized page navigation while the panel is open.

## Install locally

Requires **Chrome 116+**. There is no build step and no runtime package dependency.

1. Clone this repository or download and extract its source ZIP.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Choose **Load unpacked** and select the repository folder containing `manifest.json`.
4. Open a website and click the frog toolbar icon. Pin it for easy access.

Click the extension reload button on `chrome://extensions` after editing source files. Click the frog icon on a new origin to grant temporary access. Chrome-protected pages cannot be audited.

## Development

Use Node.js 24.15+ (24.x LTS or 26+) and npm:

```sh
git clone https://github.com/flyptkarsh/seo-geo-frog.git
cd seo-geo-frog
npm ci
npm test
```

Run the Chromium integration and layout checks as well:

```sh
npx playwright install chromium
npm run test:browser
```

Both suites run in GitHub Actions on pushes and pull requests. The automated tests cover audit data, grades, prompt scope and clipboard fallback, export versioning, unsafe preview URLs, optional images, documentation links, navigation races, and retry recovery. Browser checks exercise real audit functions on a controlled page, confirm native side-panel opening, and check all tabs at 320, 390, and 600 pixel widths.

The browser audit fixture bridges Chrome APIs to a controlled test page; it does not simulate every real site's behavior or fully automate toolbar permission grants. Tests use jsdom and mocked Chrome APIs. Also load the extension in Chrome to verify actual side-panel behavior, navigation, permissions, previews, and reaudit.

### Package an unpacked extension release

After running both test suites, use Python 3.9+ to package the reviewed runtime source:

```sh
npm run package:release -- --output-dir /tmp/seo-geo-frog-release
```

The script checks that the package and manifest versions match, creates a deterministic extension ZIP, verifies every archived file against the source, and writes SHA-256 checksums plus a file manifest. It excludes development dependencies, tests, store screenshots, and local configuration. Extract the ZIP and use **Load unpacked** as described above; a source ZIP is not an automatic Chrome Web Store installation.

See the [changelog](CHANGELOG.md) for the source-release notes. [Chrome Web Store submission records](docs/store/4.6.0/RELEASE.md) describe their recorded review state separately from GitHub releases.

| Files | Responsibility |
| --- | --- |
| `audit.js` | Rendered-page SEO, GEO, and structured-data checks |
| `diagnostics.js` | Performance observations and runtime monitoring |
| `grades.js`, `summary.js` | Category scoring and prioritized improvements |
| `social.js` | Search and social preview data and rendering |
| `prompt.js` | Coding-tool fix prompts |
| `popup.js`, `popup.html`, `popup.css`, `glass.css`, `icons.js` | Side-panel interface |
| `background.js` | Toolbar action and panel opening |
| `tests/audit.test.cjs` | Automated regression tests |

## Privacy and limitations

Page audits run locally. There is no developer analytics service, automatic AI upload, background crawler, or mandatory account. Base permissions are `activeTab`, `scripting`, `sidePanel`, and `storage`. New origins require another toolbar click. Explicitly saved audit baselines and visibility observations stay in `chrome.storage.local`; the Optimize workspace can delete individual baselines or clear all its saved data. Page URLs and excerpts may be sensitive: review reports before saving or sharing them.

Public site-file checks and optional scans omit credentials and referrers, stay on the audited origin, and do not follow redirects. Each response is limited to 256 KiB with a 4-second request timeout. The user-started site scan attempts at most 25 pages within 30 seconds, observes published Frog/wildcard robots policy, and excludes discovered query strings. Partial scans cannot establish whole-site health or orphan status. Crawler policies and exposed headers do not prove a real crawler can pass a CDN or that a page is indexed.

Search Console and OpenAI connections request only their respective API host permissions when used. Google sign-in additionally requests optional `identity` access and requires publisher OAuth configuration. A short-lived Search Console token works without that configuration. Tokens and API keys stay in the panel session and are excluded from saved data and exports. API visibility tests send the entered questions to OpenAI, may incur API charges, and are labeled separately from consumer search observations. Imported observations remain labeled as unverified. See [connection setup and data flow](docs/CONNECTIONS.md).

Preview images contact their host only after **Load image**. Runtime monitoring remains in the page until stopped or navigation. Reports and prompts can contain page URLs, metadata, structured data, excerpts, and error details.

Grades remain local diagnostic heuristics, not ranking predictions, AI citation guarantees, Lighthouse scores, or field Core Web Vitals. Question matching and schema comparisons require human review. Source comparison uses a fresh credential-free response; timing, authentication, and personalization can also explain differences. Google URL Inspection reports its indexed version, not a live test.

See [audit details and scoring](docs/AUDIT-DETAILS.md), [extension privacy notice](docs/PRIVACY.md), and [terms](https://www.loungefrog.com/terms).

## Contributing

**Anyone can propose a change through a pull request.** Fork the repository, create a branch, make a focused change, run the tests, and open a PR explaining what changed and how you verified it. For larger features, open an issue first to discuss scope. Bug reports, documentation fixes, and thoughtful check improvements are welcome too.

See the [contribution guide](CONTRIBUTING.md). Please use synthetic examples instead of publishing private page content or browsing data.

## License and credits

Project code is available under the [MIT license](LICENSE). Bundled Lucide icons retain their [ISC license](icons/lucide/LICENSE); Simple Icons retain their [CC0 notice](icons/SIMPLE-ICONS-LICENSE.md). Brand names and logos remain subject to their owners’ trademark rights; the license does not grant trademark rights or imply endorsement.

Created by [Patrick Karsh](https://www.linkedin.com/in/patrickarsh/) · [Projects and writing](https://67lnk.com/6767link/patrick-karsh) · [GitHub](https://github.com/flyptkarsh) · [Lounge Frog](https://www.loungefrog.com)

### AEO recommendation sources

Reviewed October 26, 2026 against [Google AI feature guidance](https://developers.google.com/search/docs/appearance/ai-features), [generative AI search best practices](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide), [snippet controls](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag), [QAPage requirements](https://developers.google.com/search/docs/appearance/structured-data/qapage), and [Schema.org FAQPage](https://schema.org/FAQPage). Google [retired FAQ rich results](https://developers.google.com/search/updates) in May 2026; existing truthful FAQ markup is not a reason to promise rich results or to remove it automatically.

Local checks cannot establish answer accuracy, complete schema or rich-result validation, CDN bot access, or Search Console publishing controls. The optional Optimize tools add bounded local-reference resolution, published crawler-policy evaluation, exposed header observations, and authorized indexed-version inspection. Confirm the publisher's intent and current platform documentation before changing access or excerpt restrictions. Google guidance does not establish how every answer engine behaves.
