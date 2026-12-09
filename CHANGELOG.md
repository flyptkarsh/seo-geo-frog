# Changelog

## 4.6.0 — source release

### Website investigation and fix verification

- Add the Optimize workspace: saved audit history, fix comparisons, bounded site scans, on-page finding highlights, crawler-policy inspection, and original-versus-rendered page comparisons.
- Add answer-coverage review, structured-data consistency checks, internal-linking suggestions, optional Search Console inspection, and labeled AI-citation observations.
- Preserve the WCAG/contrast, backlink-referrer, metadata, structured-data, preview, speed, JavaScript, and fix-prompt tools.

### Engineering and distribution

- Document explicit permissions, local processing, optional API data flows, scan budgets, and the limits of heuristic grades.
- Run unit regression checks and Chromium integration/layout checks in GitHub Actions on pushes and pull requests.
- Add a deterministic unpacked-extension package command with archive-to-source verification, SHA-256 checksums, and a per-file manifest.
- Put product, installation, and design-decision links at the top of the README; correct the accessibility contribution guidance and link the creator's current project page.

The extension manifest and package version are both **4.6.0**. This source release does not change the existing runtime code or permissions. Optional live services require the user's own authorization and, where applicable, API access and charges.

GitHub source distribution and Chrome Web Store availability are separate. The [store submission record](docs/store/4.6.0/RELEASE.md) preserves what was confirmed on December 2, 2026; consult the store for its current published version.
