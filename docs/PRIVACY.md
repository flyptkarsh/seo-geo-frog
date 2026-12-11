# SEO/GEO Frog privacy notice

Last updated: December 10, 2026. Applies to SEO/GEO Frog 4.7.0 and its Chrome Web Store listing, item `gelomjchfbcdggifnmebalieefihegcp`.

SEO/GEO Frog is operated by Travel Frog AI LLC, the operator of 6767 Publishing and Lounge Frog. This product-specific notice describes the extension. Account, advertising, and analytics features on our separate websites do not apply to the extension.

## Local page analysis

After you click the toolbar frog, the extension reads the authorized top-level page's URL, title, metadata, headings, visible content, links, image attributes, structured data, and available browser performance and runtime-error observations. It uses this information to provide SEO, AEO, GEO, accessibility, performance, and JavaScript findings, previews, and editable repair prompts. With the panel open, navigation on an authorized site can refresh the audit. A new site requires another toolbar click.

The extension does not read your browser history database, passwords, cookies, or typed form values. It does not crawl background tabs. There is no extension advertising, developer analytics service, tracking service, mandatory account, or developer server receiving audit reports.

Public site-file requests, source comparisons, and user-started site/link scans contact the audited origin directly. They omit credentials and referrers. Public file retrieval and source comparisons do not follow redirects. The explicit site scan can inspect up to five same-origin redirect hops within its existing page-request budget; other origins and unavailable redirect locations remain unverified. The site receives the requested URL and standard connection information, including your IP address. Responses are bounded; site scans are partial and user-controlled. Social preview images contact the page-specified image host only after you choose **Load image**. The external backlink checker opens its website only when selected and follows that service's own policies.

## What stays on your device

The current report stays in the panel's memory. Runtime monitoring remains in the inspected page until stopped or the page navigates. Closing the panel discards its current report; it does not delete snapshots you explicitly saved.

**Save current audit** stores a bounded snapshot in `chrome.storage.local`: page URL, title, audit time, category grades, and finding excerpts. The latest 20 snapshots across pages are retained. Saving is explicit, not automatic.

**Save latest observations locally** stores AI visibility questions, answer excerpts, target and competitor domains, provider/model, observation time, source/provenance, and citation URLs on your device. The latest 50 observations are retained. Imported observations are labeled as user-supplied and unverified. Repeated saves of identical observations are deduplicated.

Saved extension data is not sent to our servers or synchronized by the extension to a developer account. Use **Delete baseline** to remove a selected audit or **Clear saved data** to remove saved audits and visibility observations. Uninstalling the extension removes its local extension storage. Exported files and copies you shared elsewhere remain under your control and the receiving service's policies.

## Optional Google Search Console connection

When you explicitly choose **Inspect indexed URL** and authorize the connection, the extension sends the inspected page URL, the Search Console property identifier you entered, a language setting, and your access token directly to Google's Search Console API. Google receives standard connection information and returns the indexed-version inspection result. We do not receive that request, token, or response on our servers. Google verifies the account's property access. The extension makes read-only inspection requests to searchconsole.googleapis.com. **Load AI-search performance** additionally sends the chosen property, date range, surface and grouping, together with the session token, directly to www.googleapis.com. Google returns AI-only performance rows; the extension does not receive an average AI position or query-level AI breakdown. These requests require a separate optional API-host permission and an explicit click.

The stock extension accepts a short-lived access token for the open panel session. Native Google sign-in requires the publisher to configure a genuine extension OAuth client. When configured, Google and Chrome process sign-in and consent; the extension requests read-only Search Console access. Chrome may separately cache tokens issued through its identity service. **Disconnect** clears the panel token and removes the current identity token from Chrome's cache where applicable; it does not revoke the Google account's authorization grant. You can manage that grant in your Google account.

Your use of Google is also governed by [Google's privacy policy](https://policies.google.com/privacy). The extension's use and transfer of information received from Google APIs follows the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data), including its Limited Use requirements. Google data is used to provide the inspection or performance report you requested, not for advertising, sale, or unrelated profiling.

## Local report imports and account observations

Bing AI Performance CSV/TSV/JSON reports and CrUX field-data JSON imports are read locally in the panel, not uploaded to Bing, Google or our servers. They may contain URLs, queries, topics and metrics. Imports remain labeled user-supplied and are not independently checked against an account. They stay in the report session unless you explicitly export a report or save a bounded audit baseline; finding excerpts from completed tools are included in saved audit baselines. Full imported performance datasets are not put into local audit history. Navigation/reaudit clears page-specific imports. **Clear imported reports** removes current Bing imports; closing the panel clears session reports.

The Search generative AI dropdown records only the account setting you say you verified. It does not read or change Search Console settings. Inclusion is the default, and inherited settings require checking the effective parent control.

## Optional OpenAI web-search tests

When you explicitly choose **Run API visibility test** and allow the API host permission, the extension sends each entered question, an instruction to answer with web sources, the selected model/settings, and your API credential directly to OpenAI's Responses API. It sends `store:false` with the request. Full audited page content and target/competitor domains are not added to the prompt; domain matching happens locally after the response. OpenAI receives standard connection information and processes the question under its own [privacy policy](https://openai.com/policies/privacy-policy/) and applicable API data policies. `store:false` is not a promise of zero provider retention.

These optional requests may incur charges to your OpenAI account. We do not receive your questions, API key, or returned answers on our servers. Tests report the specific API response and its returned citation annotations; they do not measure consumer ChatGPT rankings. Importing observations is local and does not contact the named provider.

## Credentials, sharing, and your choices

Access tokens and API keys stay in the open panel session and are excluded from saved snapshots, reports, and visibility exports. Closing the panel clears its entered credentials; **Forget API key** clears the entered OpenAI key. Chrome's separate identity-token cache is described above. No client secrets or refresh tokens are required by these tools.

Reports, citations, prompts, and saved excerpts can contain page URLs, query parameters, page content, and diagnostic details. Review them before saving, exporting, copying, or sending them to a coding tool or another person. The extension does not automatically upload an audit or run a connected test. You can use the local tools without enabling either connection.

We do not sell extension user data, use it for advertising, or use it for purposes unrelated to the extension's page-analysis and inspection features. If you contact us for support, we process the contact details and information you choose to send so we can respond; avoid including credentials or unnecessary private page content.

## Contact and updates

Contact [founder@loungefrog.com](mailto:founder@loungefrog.com) with privacy questions, identifying SEO/GEO Frog. We update this notice when the extension's data handling changes. A policy update does not itself authorize new use of previously collected information.
