# SEO/GEO Frog 4.6.0

Prepared December 2, 2026 for Chrome Web Store item gelomjchfbcdggifnmebalieefihegcp.

Adds the Optimize workspace and finding highlights from PR #3, preserving the already-published 4.5.3 WCAG/contrast and backlink-referrer tools. The published 4.5.3 ZIP was verified byte-for-byte against the pre-change source before carrying these features forward.

The release includes a 110-character package summary, updated listing description, five 1280 × 800 RGB screenshots of actual extension UI, permission explanations, and a dedicated product privacy notice. Screenshots use controlled examples; the API example is labeled as a demo. Regenerate with `node tests/browser/store-screenshots-4.6.cjs /path/to/release-source`.

Validation: 106 automated tests, the native unpacked-extension smoke check, Reaudit/retry checks, existing UI and WCAG/backlink workflows, all nine Optimize modes, and 320/390/600-pixel layout checks passed. Optional live services were exercised with controlled API responses and no real credentials. Stock Google sign-in explains required publisher OAuth setup before requesting permissions; a short-lived Search Console token remains supported.

The ZIP contains 46 files, including bundled runtime assets and local connection/privacy documentation. Every archived byte was verified against the tested runtime source. Development dependencies, tests, store assets, and credentials are excluded.

ZIP SHA-256: 3d0d416af9e2fec3abba5a0e8c4a567310a7478c89531bac644677f2cac3ef52

Submission status: Chrome Web Store confirmed “Your extension was submitted for review” on December 2, 2026. The item status is Pending review. Automatic publication after approval was selected. The draft package is 4.6.0; the published package remains 4.5.3 until approval. The new summary, 7,637-character description, all five replacement screenshots, permission/data-use disclosures, and reviewer instructions were saved before submission.

Store privacy URL: https://raw.githubusercontent.com/flyptkarsh/seo-geo-frog/main/docs/PRIVACY.md . The direct public document passed Chrome’s reachability check; the GitHub-rendered policy remains linked from the repository and description.
