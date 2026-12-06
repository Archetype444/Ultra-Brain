# Release notes

## 0.1.0 — initial starting point

- Independent MIT-licensed rewrite inspired by Joey Clancy's Simple Flashcards,
  with full original credit and notice.
- Six inline note syntaxes, decks, current-note/whole-scope review, searchable card
  browser, suspension/reset controls and optional SM-2-inspired scheduling.
- Editor inline review uses the same real-note identities as modal review.
- HMAC-SHA-256 identities, minimal strictly validated stored data, serialized saves,
  rename handling and no automatic history pruning. Card edits intentionally create
  a new identity while retaining old opaque history.
- No automatic network requests, telemetry, accounts, remote rendering, note edits
  or bundled third-party runtime packages.
- Manual GitHub release ZIP import with mandatory checksum, strict package/ZIP
  validation, monotonic version checks, confirmation, verified recovery copies,
  rollback/recovery and restart.
- Regression tests, license/capability checks, exact dependency pins, CI, SBOM,
  deterministic packages, hashes and GitHub build provenance.

This is an initial release. Automated tests use host stubs; real Obsidian
desktop/mobile integration and independent security review are not yet complete.
Checksums are not publisher signatures. Obsidian remains a proprietary host with
broad plugin privileges. See SECURITY.md and docs/THREAT-MODEL.md.
