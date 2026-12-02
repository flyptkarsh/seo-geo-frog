# Optimize workspace

Open **Optimize**, choose a tool, and start its action. Reaudit or navigation cancels outstanding work and clears page-specific results. Optional observations are included in the current JSON report after an action completes; visibility observations have their own export.

## Audit history and fix verification

Choose **Save current audit** to store a baseline locally. Saving is explicit, never automatic. Up to 20 snapshots across all pages retain the URL, time, title, category scores, and bounded finding evidence. They exclude raw page inventories, runtime stacks, credentials, and complete document text. Oldest snapshots are removed when the limit is reached.

After updating the page, choose **Reaudit**, select a saved baseline for the same URL, and compare. Query strings remain significant; fragments are ignored. A previous issue or review is fixed only when the current check passes. A missing or informational check is **no longer measured**, rather than fixed. Repeated titles are matched in order within their group. Changed finding text is useful evidence but is not proof of a ranking or traffic effect. Delete a selected baseline or clear all workspace data at any time.

## Site scan and internal links

The explicit scan starts with the current page, homepage, and URLs from already retrieved same-origin URL-set sitemaps. It attempts at most 25 pages in 30 seconds, obeys the most specific published Frog/wildcard robots rules, and fetches credential-free HTML. Requests time out after four seconds and stop reading after 256 KiB. Redirects, external origins, child sitemaps, discovered query strings, likely non-HTML files, and obvious logout/delete routes are excluded. Stop retains completed pages as partial results.

Findings cover duplicate titles/descriptions, missing titles, canonical conflicts or chains among scanned pages, observed 404/410 internal HTML destinations, and incoming links from scanned pages. Canonical differences can be intentional. Low incoming counts cannot prove a page is orphaned. The scan does not discover every page, evaluate JavaScript-generated links, or check every asset.

Internal link suggestions use shared topic words from the audited title/headings and candidate content. Already-linking pages and external origins are excluded. Each suggestion shows matching terms, an excerpt, and an anchor to review. Suggestions do not edit pages.

## Crawler policy and source comparison

The policy debugger evaluates the current path against named search and training crawler groups. It shows the matching robots.txt rule and exposed X-Robots-Tag header. Unavailable or malformed policy stays unknown. No policy changes are made. Published rules, generic browser responses, HTTP indexing headers, Search Console controls, and actual CDN bot access are different observations; this tool does not prove indexing or AI inclusion.

Source comparison fetches a fresh public response and compares its title, description, canonical, headings, JSON-LD, and main text with the rendered document. It never executes the fetched HTML or loads its images. Authentication, personalization, timing, and experiments may explain differences as well as JavaScript rendering. A blocked, oversized, or non-HTML response is unavailable rather than evidence that tags are missing.

## Answers, structured data, and highlights

Answer coverage accepts up to 30 questions and matches significant words against up to 300 visible passages. Navigation, hidden content, closed disclosures, and form values are excluded. This heuristic highlights evidence for editorial review; synonyms, intent, factual accuracy, and answer completeness require judgment. It never fabricates answers or grades citation likelihood.

Schema consistency resolves local IDs across JSON-LD blocks and compares selected names, headlines, prices, and dates with visible context. External references stay unverified. Bare currency symbols and machine-only date attributes cannot establish visible agreement. Sampling and contextual uncertainty are disclosed; this is not a complete schema or rich-result validator.

Use **Show on page** on actionable findings to outline affected visible headings, images, links, controls, and landmarks where reliable targeting is possible. The overlay leaves original element styles untouched, does not intercept pointer input, follows scrolling, and expires after 12 seconds. **Clear highlight** removes it immediately. Missing markup and metadata may have no visible element to outline.

## Connections and saved visibility

See [connection setup](CONNECTIONS.md) for Search Console authorization and optional OpenAI web-search tests. No credentials are stored in local history or exports. Questions and domains are entered explicitly; full page content is never uploaded by these tools.

Each saved observation retains source, provider, model, time, target/competitor domains, answer excerpts, actual citation links, and import provenance. Latest 50 observations are kept locally. **Load saved observations** restores up to five unique questions for the current domain for another API batch. **Export saved results** produces the versioned import format. Imported observations remain unverified even if their source label is API test. Comparing repeated observations requires consistent questions, source, model, and context; there is no universal AI rank.
