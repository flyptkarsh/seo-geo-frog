# SEO/GEO Frog 4.6.1

Improves finding navigation with search across titles, categories, evidence, and advice; independent filters for each audit tab; Escape to clear the query; and one-click recovery from empty results. Filters survive Reaudit and reset on page navigation.

Fixes the hidden WCAG category dropdown and populates it from the actual checks in that tab. The contrast shortcut clears incompatible category, status, and search filters before opening its evidence.

The store description includes the new controls and preserves the existing feature and privacy disclosures. Existing screenshots remain applicable. Review screenshot: ../../improvements/finding-search.png. Extension permissions and optional connections are unchanged.

Validation: 108 automated tests passed. Native Chromium side-panel/badge checks, Reaudit/retry checks, finding search and filter checks, existing WCAG/backlink workflows, all nine Optimize modes, and narrow layouts passed. No dependency updates or new runtime dependencies were introduced.

Packaging uses scripts/package_release.py to verify every archived byte against runtime source, with a checksummed file inventory. Development dependencies, tests, screenshots, and credentials are excluded from the upload.

Chrome Web Store confirmed: "Your extension was submitted for review." Version 4.6.1 is awaiting Google review, with automatic publication enabled after approval. The updated feature description was saved before submission.

Uploaded archive SHA-256: `48eeb3b4d591d739c5d3387cffa9002e8707c12b32e02563ad7ee6cfd866f0aa` (47 files, built from commit `e6d303e`).
